/**
 * The operations register — spec 736 §A (issue #737): one page of operations with
 * the totals, the subtotals of its groups and the article panel of the WHOLE
 * filtered set.
 *
 * Filtering, sorting, paging and every sum are the database's (EARS-913): one
 * statement reads the facts once and answers a page of rows, the subtotals of the
 * groups on that page, one line per article and the totals — never the ledger.
 * The dashboard's values come from `./valuation.ts` and enter that statement as a
 * parameter, so a total and a row cannot disagree on them; they are written
 * nowhere. Values and rows belong to one snapshot.
 *
 * Reading is open to every platform member (EARS-901).
 */
import { sql, type SQL } from 'drizzle-orm'

import { findMemberByEmail } from '@/lib/member'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertFinancePlatformMember, holdsFinanceFlowRole, type FinanceActor } from '../core/actor'
import { moscowToday } from '../fx/rates'
import type {
  RegisterAddress,
  RegisterFigure,
  RegisterFilters,
  RegisterInvalidParam,
  RegisterKind,
} from './address'
import { operationFacts } from './facts'
import { rowFacts, type NamedRef, type OwnAmount, type RowFacts } from './rows'
import {
  heldValuation,
  refreshValuation,
  valuationFingerprint,
  type RegisterValuation,
} from './valuation'
import {
  cellOf,
  feeValueOf,
  sumOf,
  type RegisterCell,
  type RegisterSum,
  type SumBodies,
  type SumBody,
} from './values'

// ── what a screen reads ──────────────────────────────────────────────────────

/** The sums of one set: the whole filtered set, or one of its groups. */
export type RegisterTotals = {
  /** Every operation listed in the set, counted in the sums or not. */
  operations: number
  /** Of them, dated ahead and so in no sum. */
  ahead: number
  /** Fees of every kind included: what «Потрачено» counts as expense. */
  expenses: RegisterSum
  /** The part of `expenses` that falls on an article or on «Без статьи». */
  articleExpenses: RegisterSum
  /** The rest of it: the fees that carry no article. */
  fees: RegisterSum
  income: RegisterSum
  contributions: RegisterSum
  /** «Курсовой результат», a loss positive. */
  exchangeResult: RegisterSum
  own: Record<'expenses' | 'articleExpenses' | 'fees' | 'income' | 'contributions', OwnAmount[]>
  /** Figure mode: the part of the figure these operations make; null outside it. */
  figure: RegisterSum | null
}

/** `key`: `YYYY-MM`, or an article id as text, `none`, `income`, `internal`. */
export type RegisterGroupHeader = { key: string; name: string | null } & RegisterTotals

export type RegisterRow = RowFacts & {
  /** The group the row stands in; '' when the list is not grouped. */
  groupKey: string
  /** Not in force today: one of a fully reversed pair. */
  reversed: boolean
  ahead: boolean
  /** The column beside the amount: roubles, or the figure's contribution in figure mode. */
  value: RegisterCell
  /** The fee of an operation that is no expense itself, in roubles («комиссия»). */
  feeValue: RegisterSum | null
}

export type RegisterPanel = {
  articles: (NamedRef & { retired: boolean; operations: number; expenses: RegisterSum })[]
  /** «Без статьи» — expenses only. */
  none: { operations: number; expenses: RegisterSum }
  income: { operations: number }
  internal: { operations: number }
  /** «Комиссии к операциям»; with «Без статьи» it makes the dashboard's «без категории». */
  fees: RegisterSum
}

export type OperationsRegister = {
  today: string
  /** No operation is recorded at all. */
  ledgerEmpty: boolean
  /** Filters that name nothing; the list is empty then (EARS-908). */
  notFound: RegisterInvalidParam[]
  /** Figure mode as it is in force; null outside it. */
  figure: { figure: RegisterFigure; currency: string } | null
  /** False when the replay failed: no rouble value, no figure, no sorting by amount. */
  valuesAvailable: boolean
  page: number
  pages: number
  rows: RegisterRow[]
  /** The groups with a row on this page, in the order of the list. */
  groups: RegisterGroupHeader[]
  totals: RegisterTotals
  panel: RegisterPanel
  /** With an account filter: its movement, operations dated ahead and reversed ones included. */
  account: (NamedRef & { currency: string; in: bigint; out: bigint; net: bigint }) | null
  precisions: ReadonlyMap<string, number>
}

// ── one snapshot for the values and the rows ─────────────────────────────────

const SNAPSHOT_ATTEMPTS = 3

/**
 * Run `read` in one snapshot with the values that belong to exactly that
 * snapshot, or with none when the replay failed. A posting between the replay and
 * the rows sends it round again: an operation is never listed as if it were worth
 * nothing.
 */
export async function withRegisterValues<T>(
  actor: FinanceActor,
  read: (tx: PlatformTx, valuation: RegisterValuation | null, today: string) => Promise<T>,
): Promise<T> {
  let failed = false
  for (let attempt = 0; ; attempt += 1) {
    const today = moscowToday()
    const giveUp = failed || attempt >= SNAPSHOT_ATTEMPTS
    const outcome = await platformReadTransaction(
      async (tx): Promise<{ done: T } | { stale: string }> => {
        // Compiling the register's statement costs seconds and running it milliseconds;
        // the planner, which cannot estimate the recursive chain, would compile it.
        await tx.execute(sql`set local jit = off`)
        const fingerprint = await valuationFingerprint(tx)
        const valuation = heldValuation(fingerprint, today)
        if (valuation === null && !giveUp) return { stale: fingerprint }
        return { done: await read(tx, valuation, today) }
      },
    )
    if ('done' in outcome) return outcome.done
    try {
      await refreshValuation(actor, outcome.stale)
    } catch (error) {
      // EARS-913: the rows stand without the values; the failure belongs in the log.
      console.error('[finance/register] the rouble values are withheld', error)
      failed = true
    }
  }
}

export async function getOperationsRegister(
  actor: FinanceActor,
  address: RegisterAddress,
): Promise<OperationsRegister> {
  assertFinancePlatformMember(actor)
  return withRegisterValues(actor, (tx, valuation, today) =>
    readRegister(tx, actor, address, valuation, today),
  )
}

/** The member behind a session, for the note's author rule (EARS-911). */
export async function readerMemberId(tx: PlatformTx, actor: FinanceActor): Promise<number | null> {
  if (actor.email.trim() === '') return null
  return (await findMemberByEmail(actor.email, { db: tx }))?.id ?? null
}

// ── the filters as conditions ────────────────────────────────────────────────

type Json = Record<string, unknown>

async function missingRecords(
  tx: PlatformTx,
  filters: RegisterFilters,
): Promise<RegisterInvalidParam[]> {
  const checks: (RegisterInvalidParam & { from: SQL })[] = []
  const record = (param: keyof RegisterFilters, table: string) => {
    const id = filters[param]
    if (typeof id !== 'number') return
    const company = param === 'account' ? sql` and not is_system` : sql``
    checks.push({
      param,
      value: String(id),
      from: sql`${sql.raw(`core.${table}`)} where id = ${id}${company}`,
    })
  }
  record('article', 'finance_category')
  record('project', 'finance_project')
  record('product', 'finance_product')
  record('counterparty', 'finance_counterparty')
  record('account', 'finance_account')
  if (filters.currency !== null) {
    checks.push({
      param: 'currency',
      value: filters.currency,
      from: sql`core.finance_currency where code = ${filters.currency}`,
    })
  }
  if (checks.length === 0) return []
  const result = await tx.execute(
    sql`select ${sql.join(
      checks.map(({ from }, i) => sql`exists (select 1 from ${from}) as ${sql.raw(`c${i}`)}`),
      sql`, `,
    )}`,
  )
  const row = result.rows[0] as Json
  return checks
    .filter((_, i) => row[`c${i}`] !== true)
    .map(({ param, value }) => ({ param, value }))
}

const all = (conditions: readonly SQL[]): SQL =>
  conditions.length === 0 ? sql`true` : sql.join([...conditions], sql` and `)
const any = (conditions: readonly SQL[]): SQL => sql`(${sql.join([...conditions], sql` or `)})`

/** Every filter but the article: the panel is computed under these (EARS-918). */
function filterConditions(
  filters: RegisterFilters,
  reader: { seesNotes: boolean; memberId: number | null },
): SQL[] {
  const out: SQL[] = []
  const leg = (condition: SQL) =>
    sql`exists (select 1 from legs l where l.operation_id = ops.id and ${condition})`
  if (filters.from !== null) out.push(sql`ops.occurred_on >= ${filters.from}::date`)
  if (filters.to !== null) out.push(sql`ops.occurred_on <= ${filters.to}::date`)
  if (filters.kind !== null) out.push(sql`ops.kind = ${filters.kind}`)
  if (filters.project === 'none') out.push(sql`not ${leg(sql`l.project_id is not null`)}`)
  else if (filters.project !== null) out.push(leg(sql`l.project_id = ${filters.project}`))
  if (filters.product !== null) out.push(leg(sql`l.product_id = ${filters.product}`))
  if (filters.counterparty === 'none') out.push(sql`ops.counterparty_id is null`)
  else if (filters.counterparty !== null) {
    out.push(sql`ops.counterparty_id = ${filters.counterparty}`)
  }
  if (filters.account !== null) out.push(leg(sql`l.money and l.account_id = ${filters.account}`))
  if (filters.currency !== null) out.push(sql`${filters.currency} = any(ops.currencies)`)
  if (filters.source !== null) out.push(sql`ops.source = ${filters.source}`)
  if (filters.q !== null) {
    const pattern = `%${filters.q.replace(/[\\%_]/g, (match) => `\\${match}`)}%`
    const number = /^[№#]?\s*(\d{1,10})$/.exec(filters.q)?.[1]
    const named = (table: string, id: string) =>
      sql`exists (select 1 from ${sql.raw(`core.${table}`)} t where t.id = ${sql.raw(id)} and t.name ilike ${pattern})`
    const noteMatches = sql`coalesce(ops.note ilike ${pattern}, false)`
    out.push(
      any([
        ...(number === undefined ? [] : [sql`ops.id = ${number}::bigint`]),
        named('finance_purpose', 'ops.purpose_id'),
        named('finance_counterparty', 'ops.counterparty_id'),
        leg(
          any([
            named('finance_category', 'l.category_id'),
            named('finance_project', 'l.project_id'),
            named('finance_product', 'l.product_id'),
          ]),
        ),
        // EARS-906: a match must not reveal a note its reader cannot open.
        ...(reader.seesNotes
          ? [noteMatches]
          : reader.memberId === null
            ? []
            : [sql`(ops.item_author = ${reader.memberId} and ${noteMatches})`]),
      ]),
    )
  }
  return out
}

/** The items each figure is the sum of (EARS-909), in the letters of `./valuation.ts`. */
const FIGURE_ITEMS: Record<RegisterFigure, string> = {
  spent: 'ex',
  expenses: 'e',
  'fx-result': 'x',
  provisional: 'p',
  income: 'i',
  contributed: 'c',
}

/** The cuts are the dashboard's own, posting by posting, so a split cost stays a part (#708). */
function figureConditions(
  figure: RegisterFigure,
  filters: RegisterFilters,
  startsOn: string,
): SQL[] {
  const out = [
    sql`position(v.k in ${FIGURE_ITEMS[figure]}) > 0`,
    sql`o.occurred_on >= ${startsOn}::date`,
  ]
  const cut = (value: number | string | null, column: SQL) => {
    if (value === 'none') out.push(sql`${column} is null`)
    else if (typeof value === 'number') out.push(sql`${column} = ${value}`)
    else if (value !== null) out.push(sql`false`)
  }
  if (filters.from !== null) out.push(sql`o.occurred_on >= ${filters.from}::date`)
  if (filters.to !== null) out.push(sql`o.occurred_on <= ${filters.to}::date`)
  cut(filters.article, sql`l.category_id`)
  cut(filters.project, sql`l.project_id`)
  cut(filters.counterparty, sql`o.counterparty_id`)
  return out
}

// ── the statement ────────────────────────────────────────────────────────────

const VALUES_AS = sql.raw(
  'as v (o int, p int, k text, a numeric, v boolean, b boolean, w jsonb, d jsonb)',
)

/** One sum over the entries of `slots`, in the shape of `SumBody`. */
const sumJson = (slots: string): SQL => {
  const mine = `slot in (${slots
    .split(' ')
    .map((slot) => `'${slot}'`)
    .join(', ')})`
  return sql.raw(`jsonb_build_object(
    'a', coalesce(sum(a) filter (where ${mine}), 0)::text,
    'u', count(*) filter (where ${mine} and a is null),
    'v', coalesce(bool_or(v) filter (where ${mine}), false),
    'b', coalesce(bool_or(b) filter (where ${mine}), false),
    'w', coalesce(jsonb_agg(distinct w) filter (where ${mine} and a is null), '[]'::jsonb),
    'd', coalesce(jsonb_agg(distinct d) filter (where ${mine} and a is null), '[]'::jsonb))`)
}

const SUMS = sql`jsonb_build_object(
  'expenses', ${sumJson('article fee')}, 'articleExpenses', ${sumJson('article')},
  'fees', ${sumJson('fee')}, 'income', ${sumJson('i')}, 'contributions', ${sumJson('c')},
  'exchangeResult', ${sumJson('x')}, 'figure', ${sumJson('figure')})`

/** One row for the whole set, and one for each group standing on the page. */
const ALL_OR_SHOWN = sql.raw(
  `having grouping(t.group_key) = 1 or t.group_key in (select group_key from paged)`,
)

async function readRegister(
  tx: PlatformTx,
  actor: FinanceActor,
  address: RegisterAddress,
  valuation: RegisterValuation | null,
  today: string,
): Promise<OperationsRegister> {
  const { filters } = address
  const seesNotes = holdsFinanceFlowRole(actor)
  const reader = { seesNotes, memberId: seesNotes ? null : await readerMemberId(tx, actor) }

  const notFound = [...address.invalid, ...(await missingRecords(tx, filters))]
  let figure: OperationsRegister['figure'] = null
  if (address.figure !== null && valuation !== null) {
    const currency = address.cur ?? valuation.defaultCurrency
    if (valuation.startsOn === null) notFound.push({ param: 'figure', value: address.figure })
    else if (!valuation.candidates.some((one) => one.code === currency && !one.disabled)) {
      notFound.push({ param: 'cur', value: currency })
    } else figure = { figure: address.figure, currency }
  }
  const nothing = notFound.length > 0 ? [sql`false`] : []

  const figureWhere =
    figure === null || valuation === null || valuation.startsOn === null
      ? sql`false`
      : all([...figureConditions(figure.figure, filters, valuation.startsOn), ...nothing])
  const listed =
    figure !== null
      ? sql`ops m where m.id in (select o from part)`
      : filters.article === null
        ? sql`matched m`
        : sql`matched m where m.article_key = ${String(filters.article)}`
  const groupKey = {
    none: sql`''::text`,
    month: sql`to_char(m.occurred_on, 'YYYY-MM')`,
    article: sql`m.article_key`,
  }[address.group]

  const oldestFirst = address.sort === 'date-asc'
  const byAmount = valuation !== null && address.sort.startsWith('amount')
  const order = sql.raw(
    [
      ...{
        none: [],
        month: [`t.group_key ${oldestFirst ? 'asc' : 'desc'}`],
        article: [
          `array_position(array['none', 'income', 'internal'], t.group_key) nulls first`,
          'lower(c.name)',
          't.article_id',
        ],
      }[address.group],
      ...(byAmount
        ? [`t.sort_value ${address.sort === 'amount-asc' ? 'asc' : 'desc'} nulls last`]
        : []),
      ...(oldestFirst ? ['t.occurred_on', 't.id'] : ['t.occurred_on desc', 't.id desc']),
    ].join(', '),
  )

  const result = await tx.execute(sql`
    with recursive ${operationFacts(today)},
    matched as materialized (
      select ops.* from ops where ${all([...filterConditions(filters, reader), ...nothing])}
    ),
    valued as materialized (
      select v.*, l.category_id,
             case when v.k <> 'e' then v.k
                  when l.category_id is null and v.p is distinct from m.main_posting then 'fee'
                  else 'article' end as slot
        from jsonb_to_recordset(${valuation?.valuesIn('RUB') ?? '[]'}::jsonb) ${VALUES_AS}
        join matched m on m.id = v.o
        left join legs l on l.id = v.p
       where v.k <> 'p'
    ),
    part as materialized (
      select v.*
        from jsonb_to_recordset(${
          figure === null ? '[]' : (valuation?.valuesIn(figure.currency) ?? '[]')
        }::jsonb) ${VALUES_AS}
        join ops o on o.id = v.o
        left join legs l on l.id = v.p
       where ${figureWhere}
    ),
    listed as materialized (select m.*, ${groupKey} as group_key from ${listed}),
    entries as materialized (
      select o, slot, a, v, b, w, d from valued
      union all
      select o, 'figure', a, v, b, w, d from part
    ),
    worth as (
      select t.id, case when bool_or(e.a is null) then null else sum(e.a) end as a
        from listed t
        join entries e on e.o = t.id
       where ${
         figure === null
           ? sql`(t.kind = 'expense' and e.slot in ('article', 'fee'))
              or (t.kind = 'income' and e.slot = 'i')
              or (t.kind = 'contribution' and e.slot = 'c')`
           : sql`e.slot = 'figure'`
       }
       group by t.id
    ),
    numbered as (
      select t.*, count(*) over () as listed_count, row_number() over (order by ${order}) as place
        from (
          select listed.*,
                 ${figure === null ? sql`coalesce(listed.roubles, worth.a)` : sql`worth.a`} as sort_value
            from listed left join worth on worth.id = listed.id
        ) t
        left join core.finance_category c on c.id = t.article_id
    ),
    paged as materialized (
      select * from numbered
       where place > ${address.size}::bigint
             * (least(${address.page}::bigint, greatest(1, ceil(listed_count / ${address.size}::numeric)::bigint)) - 1)
       order by place limit ${address.size}
    ),
    own_entries as (
      select t.group_key, 'spent' as slot, a.currency, -a.amount as amount
        from listed t join amounts a on a.operation_id = t.id
       where t.active and t.kind = 'expense'
      union all
      select t.group_key,
             case when l.account_kind = 'income' then 'income'
                  when l.account_kind = 'equity' then 'contributions'
                  when t.kind = 'expense' then 'fee_within'
                  else 'fee_apart' end,
             l.currency, case when l.account_kind = 'expense' then l.n else -l.n end
        from listed t join legs l on l.operation_id = t.id
       where t.active
         and (l.account_kind in ('income', 'equity')
              or (l.account_kind = 'expense' and l.category_id is null
                  and l.id is distinct from t.main_posting))
    )
    select 'row' as part, place, jsonb_build_object(
             'id', p.id, 'key', p.group_key, 'active', p.active, 'ahead', p.ahead, 'kind', p.kind,
             'roubles', p.currencies = array['RUB'],
             'sums', (select ${SUMS} from entries where o = p.id)) as body
      from paged p
    union all
    select 'sums', 0, jsonb_build_object('key', t.group_key, 'sums', ${SUMS})
      from listed t join entries e on e.o = t.id
     group by grouping sets ((), (t.group_key)) ${ALL_OR_SHOWN}
    union all
    select 'count', 0, jsonb_build_object('key', t.group_key,
             'operations', count(*), 'ahead', count(*) filter (where t.ahead))
      from listed t
     group by grouping sets ((), (t.group_key)) ${ALL_OR_SHOWN}
    union all
    select 'own', 0, jsonb_build_object('key', t.group_key,
             'slot', t.slot, 'currency', t.currency, 'amount', sum(t.amount)::text)
      from own_entries t
     group by grouping sets ((t.slot, t.currency), (t.group_key, t.slot, t.currency)) ${ALL_OR_SHOWN}
    union all
    select 'panel', 0, jsonb_build_object('key', coalesce(category_id::text, slot),
             'sum', ${sumJson('article fee')})
      from valued where slot in ('article', 'fee') group by slot, category_id
    union all
    select 'line', 0, jsonb_build_object('key', article_key, 'operations', count(*))
      from matched group by article_key
    union all
    select 'account', 0, jsonb_build_object(
             'in', coalesce(sum(net) filter (where net > 0), 0)::text,
             'out', coalesce(-sum(net) filter (where net < 0), 0)::text)
      from (select sum(l.raw) as net
              from legs l join listed t on t.id = l.operation_id
             where l.money and l.account_id = ${filters.account}::int
             group by l.operation_id) moves
    union all
    select 'ledger', 0, jsonb_build_object('any', exists (select 1 from core.finance_operation))
     order by part, place
  `)

  // ── the answer, put together ───────────────────────────────────────────────

  const parts = new Map<string, Json[]>()
  for (const row of result.rows as { part: string; body: Json }[]) {
    const list = parts.get(row.part) ?? []
    list.push(row.body)
    parts.set(row.part, list)
  }
  const of = (part: string): Json[] => parts.get(part) ?? []

  /** `null` — the whole set. */
  const totalsOf = (key: string | null): RegisterTotals => {
    const mine = (body: Json) => body.key === key
    const count = of('count').find(mine)
    const sums = (of('sums').find(mine)?.sums ?? {}) as SumBodies
    const sum = (slot: string) => sumOf(sums[slot], valuation)
    const own = of('own').filter(mine)
    const combine = (signs: Record<string, bigint>): OwnAmount[] => {
      const byCurrency = new Map<string, bigint>()
      for (const body of own) {
        const sign = signs[String(body.slot)]
        if (sign === undefined) continue
        const currency = String(body.currency)
        const amount = sign * BigInt(String(body.amount))
        byCurrency.set(currency, (byCurrency.get(currency) ?? 0n) + amount)
      }
      return [...byCurrency]
        .filter(([, amount]) => amount !== 0n)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([currency, amount]) => ({ currency, amount }))
    }
    return {
      operations: Number(count?.operations ?? 0),
      ahead: Number(count?.ahead ?? 0),
      expenses: sum('expenses'),
      articleExpenses: sum('articleExpenses'),
      fees: sum('fees'),
      income: sum('income'),
      contributions: sum('contributions'),
      exchangeResult: sum('exchangeResult'),
      own: {
        // What left the account holds an expense's own fee already.
        expenses: combine({ spent: 1n, fee_apart: 1n }),
        articleExpenses: combine({ spent: 1n, fee_within: -1n }),
        fees: combine({ fee_within: 1n, fee_apart: 1n }),
        income: combine({ income: 1n }),
        contributions: combine({ contributions: 1n }),
      },
      figure: figure === null ? null : sum('figure'),
    }
  }

  const bodies = of('row')
  const facts = await rowFacts(
    tx,
    new Map(bodies.map((body) => [Number(body.id), body.kind as RegisterKind])),
  )
  const rows = bodies.map((body): RegisterRow => {
    const fact = facts.get(Number(body.id))
    if (fact === undefined) throw new Error(`Operation #${body.id} is not in its own snapshot.`)
    const standing = { active: body.active === true, ahead: body.ahead === true }
    const sums = body.sums as SumBodies
    return {
      ...fact,
      groupKey: String(body.key),
      reversed: !standing.active && !standing.ahead,
      ahead: standing.ahead,
      value:
        figure === null
          ? cellOf(fact.kind, body.roubles === true, standing, sums, valuation)
          : sumOf(sums.figure, valuation, true),
      feeValue: feeValueOf(fact, standing, sums, valuation),
    }
  })

  const references = await tx.execute(sql`
    select 'article' as part, id, name, retired_at is not null as retired, null as currency,
           null::int as precision, row_number() over (order by lower(name), id) as place
      from core.finance_category
    union all
    select 'account', id, name, null, currency, null, 0 from core.finance_account
     where id = ${filters.account}::int and not is_system
    union all
    select 'currency', 0, code, null, code, precision, 0 from core.finance_currency
     order by part, place
  `)
  const named = (part: string) => (references.rows as Json[]).filter((row) => row.part === part)
  const names = new Map(named('article').map((row) => [String(row.id), String(row.name)]))

  const panelSum = (key: string) =>
    sumOf(of('panel').find((body) => body.key === key)?.sum as SumBody | undefined, valuation)
  const lineCount = (key: string) =>
    Number(of('line').find((body) => body.key === key)?.operations ?? 0)

  const held = named('account')[0]
  const moneyIn = BigInt(String(of('account')[0]?.in ?? 0))
  const moneyOut = BigInt(String(of('account')[0]?.out ?? 0))
  const totals = totalsOf(null)
  const pages = Math.max(1, Math.ceil(totals.operations / address.size))
  return {
    today,
    ledgerEmpty: of('ledger')[0]?.any !== true,
    notFound,
    figure,
    valuesAvailable: valuation !== null,
    page: Math.min(address.page, pages),
    pages,
    rows,
    groups:
      address.group === 'none'
        ? []
        : [...new Set(rows.map((row) => row.groupKey))].map((key) => ({
            key,
            name: names.get(key) ?? null,
            ...totalsOf(key),
          })),
    totals,
    panel: {
      articles: named('article')
        .map((row) => ({
          id: Number(row.id),
          name: String(row.name),
          retired: row.retired === true,
          operations: lineCount(String(row.id)),
          expenses: panelSum(String(row.id)),
        }))
        // An archived article stays while the set still holds something of it.
        .filter((row) => !row.retired || row.operations > 0),
      none: { operations: lineCount('none'), expenses: panelSum('article') },
      income: { operations: lineCount('income') },
      internal: { operations: lineCount('internal') },
      fees: panelSum('fee'),
    },
    account:
      held === undefined
        ? null
        : {
            id: Number(held.id),
            name: String(held.name),
            currency: String(held.currency),
            in: moneyIn,
            out: moneyOut,
            net: moneyIn - moneyOut,
          },
    precisions: new Map(
      named('currency').map((row) => [String(row.currency), Number(row.precision)]),
    ),
  }
}
