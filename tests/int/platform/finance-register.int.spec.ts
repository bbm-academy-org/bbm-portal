// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  getBudgetDashboard,
  listAccounts,
  reverseOperation,
  type BudgetFigure,
} from '@/lib/finance'
import { getBudgetDisplayReading } from '@/lib/finance/budget/reading'
import { activeOperations } from '@/lib/finance/current-money'
import {
  DEFAULT_REGISTER_ADDRESS,
  EMPTY_REGISTER_FILTERS,
  parseRegisterAddress,
  REGISTER_GROUPS,
  REGISTER_KINDS,
  type RegisterAddress,
  type RegisterFilters,
} from '@/lib/finance/register/address'
import {
  getOperationsRegister,
  type OperationsRegister,
  type RegisterRow,
} from '@/lib/finance/register/register'
import type { OwnAmount } from '@/lib/finance/register/rows'
import type { RegisterSum } from '@/lib/finance/register/values'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import { APPROVER, ENTRY, MEMBER } from './finance-helpers'
import {
  cloneOperations,
  direct,
  ledgerIds,
  NEXT_WEEK,
  pinMoscowDay,
  repayPart,
  resetRegisterLedger,
  seedRegisterRefs,
  seedRichLedger,
  TODAY,
  type Told,
} from './finance-register-fixture'

/**
 * The operations register against a real database — spec 736 §A, «Required
 * proof» (issue #737). The dashboard is asked through its own door, and what an
 * operation is comes from the fixture that recorded it, so neither side of a
 * comparison is the register's own reading.
 */
const at = (
  filters: Partial<RegisterFilters> = {},
  view: Partial<Omit<RegisterAddress, 'filters'>> = {},
): RegisterAddress => ({
  ...DEFAULT_REGISTER_ADDRESS,
  group: 'none',
  ...view,
  filters: { ...EMPTY_REGISTER_FILTERS, ...filters },
})

const read = (address: RegisterAddress, actor = MEMBER) => getOperationsRegister(actor, address)
const ids = (register: OperationsRegister) => register.rows.map((row) => row.operationId)

/** What a person sees of a sum: the amount, or nothing; and the reason's currencies. */
const shown = (sum: RegisterSum | null) =>
  sum === null
    ? null
    : sum.status === 'known'
      ? { amount: sum.amount }
      : { withheld: sum.reason === 'unknown' ? [sum.currencies, sum.noRateOn] : sum.reason }
const dashed = (figure: BudgetFigure) =>
  figure.status === 'known'
    ? { amount: figure.amount }
    : { withheld: [figure.currencies, figure.noRateOn ?? []] }

const sumRows = (rows: RegisterRow[]) =>
  rows.reduce((total, row) => {
    if (row.value.status !== 'known') throw new Error(`#${row.operationId} has no value`)
    return total + row.value.amount
  }, 0n)

const addOwn = (lists: OwnAmount[][]): OwnAmount[] => {
  const sums = new Map<string, bigint>()
  for (const { currency, amount } of lists.flat()) {
    sums.set(currency, (sums.get(currency) ?? 0n) + amount)
  }
  return [...sums]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([currency, amount]) => ({ currency, amount }))
}

afterEach(() => vi.useRealTimers())
afterAll(async () => {
  await closePlatformDb()
})

async function dashboard(currency = 'RUB') {
  const view = await getBudgetDashboard(MEMBER, { period: 'all', currency })
  if (view === null) throw new Error('no live budget')
  return view
}

describe('the register over a ledger with every kind of operation', () => {
  let ledger: Awaited<ReturnType<typeof seedRichLedger>>
  beforeAll(async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    ledger = await seedRichLedger()
  }, 120_000)

  const each = async (check: (register: OperationsRegister) => void, address = at()) => {
    pinMoscowDay(TODAY)
    check(await read(address))
  }

  it('EARS-902: lists every operation once, reversals and operations dated ahead included', async () => {
    pinMoscowDay(TODAY)
    const register = await read(at())
    expect([...ids(register)].sort((a, b) => a - b)).toEqual(
      ledger.told.map(({ id }) => id).sort((a, b) => a - b),
    )
    expect(register.totals.operations).toBe(ledger.told.length)
    expect(register.notFound).toEqual([])
    const order = register.rows.map(
      (row) => `${row.occurredOn}#${String(row.operationId).padStart(6, '0')}`,
    )
    expect(order).toEqual([...order].sort().reverse())
  })

  it('EARS-903: the kind is read from the postings, and a reversal shows its original’s', async () => {
    await each((register) => {
      const kinds = new Map(register.rows.map((row) => [row.operationId, row.kind]))
      expect(kinds).toEqual(new Map(ledger.told.map(({ id, kind }) => [id, kind])))
    })
  })

  it('EARS-904: the amount is what left or reached the account, fee included, beside the document’s own', async () => {
    pinMoscowDay(TODAY)
    const { ops, refs } = ledger
    const rows = new Map((await read(at())).rows.map((row) => [row.operationId, row]))
    const row = (id: number) => rows.get(id) as RegisterRow
    expect(row(ops.banner)).toMatchObject({
      amounts: [{ currency: 'RUB', amount: 31_000n }],
      fee: { currency: 'RUB', amount: 1_000n },
      document: null,
      purpose: { name: 'Баннеры' },
      article: { name: 'Реклама' },
      project: { name: 'Медиа' },
      counterparty: { name: 'Агентство' },
    })
    expect(row(ops.billed.operation)).toMatchObject({
      amounts: [{ currency: 'RUB', amount: 95_000n }],
      document: { currency: 'USD', amount: 1_000n },
    })
    // «откуда → куда»
    expect(row(ops.transfer)).toMatchObject({
      accounts: [
        { accountId: refs.rub, amount: -101_500n },
        { accountId: refs.reserve, amount: 100_000n },
      ],
      amounts: [{ currency: 'RUB', amount: 101_500n }],
      fee: { currency: 'RUB', amount: 1_500n },
    })
    expect(row(ops.bought)).toMatchObject({
      accounts: [{ accountId: refs.rub }, { accountId: refs.usd }],
      amounts: [
        { currency: 'RUB', amount: 905_000n },
        { currency: 'USD', amount: 10_000n },
      ],
      fee: { currency: 'RUB', amount: 5_000n },
    })
    expect(row(ops.ownUsd.operation)).toMatchObject({
      accounts: [],
      debt: { member: { name: 'Plain Member' }, currency: 'USD', amount: 3_000n },
      amounts: [{ currency: 'USD', amount: 3_000n }],
    })
    expect(row(ops.repaidWhole)).toMatchObject({
      accounts: [{ accountId: refs.rub, amount: -5_000n }],
      debt: { member: { name: 'Plain Member' }, amount: 5_000n },
    })
    const contributions = [...rows.values()].filter(({ kind }) => kind === 'contribution')
    expect(contributions.length).toBeGreaterThan(0)
    for (const one of contributions) {
      expect(one).toMatchObject({ contributor: { name: 'Plain Member' }, counterparty: null })
    }
    expect(row(ops.banner).contributor).toBeNull()
    expect(row(ops.cancelled.id)).toMatchObject({
      reversedBy: ops.cancelled.reversal,
      reversed: true,
    })
    expect(row(ops.cancelled.reversal)).toMatchObject({
      reverses: ops.cancelled.id,
      reversed: true,
      source: 'reversal',
      amounts: [{ currency: 'RUB', amount: 11_100n }],
    })
    expect(row(ops.restored.id).reversed).toBe(false)
    expect(row(ops.again)).toMatchObject({ reversed: true, reverses: ops.restored.reversal })
    expect(row(ops.ahead).ahead).toBe(true)
  })

  it('EARS-909: every figure of the dashboard is the sum of the rows it opens, in every currency', async () => {
    pinMoscowDay(TODAY)
    const first = await dashboard()
    const currencies = first.candidates.filter((one) => !one.disabled).map((one) => one.code)
    expect(currencies).toEqual(expect.arrayContaining(['RUB', 'USD', 'EUR']))
    let links = 0
    for (const cur of currencies) {
      const view = await dashboard(cur)
      const opens = async (
        figure: NonNullable<RegisterAddress['figure']>,
        filters: Partial<RegisterFilters>,
        expected: BudgetFigure,
      ) => {
        links += 1
        const name = `${cur} ${figure} ${JSON.stringify(filters)}`
        for (const group of REGISTER_GROUPS) {
          const register = await read(at(filters, { figure, cur, group }))
          expect(register.figure, name).toEqual({ status: 'open', figure, currency: cur })
          expect(shown(register.totals.figure), name).toEqual(dashed(expected))
          expect({ amount: sumRows(register.rows) }, name).toEqual(dashed(expected))
          expect(
            register.groups.reduce(
              (sum, { figure: part }) => sum + (part?.status === 'known' ? part.amount : 0n),
              0n,
            ),
            name,
          ).toBe(group === 'none' ? 0n : sumRows(register.rows))
        }
      }
      await opens('spent', {}, view.glass.spent)
      await opens('income', {}, view.money.income)
      await opens('contributed', {}, view.money.contributed)
      expect(view.glass.provisional).not.toBeNull()
      await opens('provisional', {}, view.glass.provisional!.amount)
      for (const { month, gross, income } of view.months) {
        const period = { from: `${month}-01`, to: `${month}-31` }
        period.to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0))
          .toISOString()
          .slice(0, 10)
        await opens('spent', period, gross)
        await opens('income', period, income)
      }
      for (const [param, grouping] of [
        ['project', view.breakdown.project],
        ['article', view.breakdown.category],
        ['counterparty', view.breakdown.counterparty],
      ] as const) {
        expect(grouping.lines.length).toBeGreaterThan(2)
        for (const line of grouping.lines) {
          if (line.exchange) await opens('fx-result', {}, line.value)
          else {
            const id = Number(line.key.slice(1))
            await opens('expenses', { [param]: id === 0 ? 'none' : id }, line.value)
          }
        }
      }
    }
    expect(links).toBeGreaterThan(60)
  }, 120_000)

  it('EARS-912: each operation is worth in roubles what the dashboard counts for it', async () => {
    pinMoscowDay(TODAY)
    const loaded = (await getBudgetDisplayReading(MEMBER, 'RUB'))!
    const register = await read(at())
    const { ops } = ledger
    const value = (id: number) => register.rows.find((row) => row.operationId === id)!.value
    for (const row of register.rows) {
      const mine = loaded.reading.items.filter(
        (item) => item.operationId === row.operationId && item.kind !== 'exchangeResult',
      )
      if (!['expense', 'income', 'contribution'].includes(row.kind) || mine.length === 0) continue
      const total = mine.reduce(
        (sum, item) => sum + (item.value.status === 'known' ? item.value.amount : 0n),
        0n,
      )
      if (row.value.status === 'own') expect(row.amounts[0].amount).toBe(total)
      else expect(row.value).toMatchObject({ status: 'known', amount: total })
    }
    // What the dollars had cost, not the day’s rate.
    expect(value(ops.subscription.operation)).toMatchObject({ amount: 90_000n, provisional: false })
    expect(value(ops.ownUsd.operation)).toMatchObject({ amount: 270_000n, provisional: true })
    expect(value(ops.banner)).toEqual({ status: 'own' })
    expect(value(ops.sold)).toMatchObject({ status: 'withheld', reason: 'no-own-value' })
    const fee = register.rows.find((row) => row.operationId === ops.bought)!.feeValue
    expect(fee).toMatchObject({ status: 'known', amount: 5_000n })
  })

  it('EARS-907: within the budget, expenses plus the exchange result are «Потрачено»', async () => {
    pinMoscowDay(TODAY)
    const view = await dashboard()
    const { totals } = await read(at({ from: view.startsOn, to: TODAY }))
    const amount = (sum: RegisterSum) => {
      if (sum.status !== 'known') throw new Error('withheld')
      return sum.amount
    }
    expect({ amount: amount(totals.expenses) + amount(totals.exchangeResult) }).toEqual(
      dashed(view.glass.spent),
    )
    expect(shown(totals.income)).toEqual(dashed(view.money.income))
    expect(shown(totals.contributions)).toEqual(dashed(view.money.contributed))
    expect(amount(totals.exchangeResult)).not.toBe(0n)
    // The whole ledger: the spend before the budget's start is valued as well.
    const whole = (await read(at())).totals
    expect(amount(whole.expenses)).toBe(amount(totals.expenses) + 7_000n)
    expect(whole.ahead).toBe(2)
  })

  it('EARS-907: the totals in their own currencies are exact, fees of every kind among the expenses', async () => {
    pinMoscowDay(TODAY)
    const { totals } = await read(at())
    expect(totals.own).toEqual({
      // 70 + 310 + 205 + 50 + 222 + 40 + 950 + 500 + 500 RUB, and the fees of the exchange and
      // the transfer; 40 USD, 10 for a rouble bill, and the fee of 1 for a repayment.
      expenses: [
        {
          currency: 'RUB',
          amount:
            7_000n + 31_000n + 20_500n + 5_000n + 22_200n + 4_000n + 95_000n + 100_000n + 6_500n,
        },
        { currency: 'USD', amount: 4_000n + 1_000n + 100n },
      ],
      // The same without the fees that have no article; the banner's fee is in its article.
      articleExpenses: [
        {
          currency: 'RUB',
          amount: 7_000n + 31_000n + 20_000n + 5_000n + 22_200n + 4_000n + 95_000n + 100_000n,
        },
        { currency: 'USD', amount: 5_000n },
      ],
      fees: [
        { currency: 'RUB', amount: 500n + 6_500n },
        { currency: 'USD', amount: 100n },
      ],
      income: [{ currency: 'RUB', amount: 123_400n }],
      contributions: [{ currency: 'RUB', amount: 6_000_000n }],
    })
  })

  it('EARS-907: an account filter alone gives its balance, operations dated ahead included', async () => {
    pinMoscowDay(TODAY)
    const balances = await getPlatformDb().execute(sql`
      select account_id, sum(amount)::text as balance from core.finance_posting group by account_id`)
    const balance = new Map(
      (balances.rows as { account_id: number; balance: string }[]).map((row) => [
        Number(row.account_id),
        BigInt(row.balance),
      ]),
    )
    const accounts = (await listAccounts()).filter((account) => !account.isSystem)
    expect(accounts.length).toBe(4)
    for (const account of accounts) {
      const register = await read(at({ account: account.id }))
      expect(register.account).toMatchObject({
        id: account.id,
        currency: account.currency,
        net: balance.get(account.id) ?? 0n,
      })
      expect(register.account!.in - register.account!.out).toBe(register.account!.net)
    }
  })

  /** The filters as a person would apply them to what was recorded. */
  const picks = (one: Told, filters: Partial<RegisterFilters>) =>
    (filters.from === undefined || one.on >= filters.from!) &&
    (filters.to === undefined || one.on <= filters.to!) &&
    (filters.kind === undefined || one.kind === filters.kind) &&
    (filters.article === undefined || one.article === filters.article) &&
    (filters.project === undefined ||
      (filters.project === 'none'
        ? one.project.length === 0
        : one.project.includes(filters.project as number))) &&
    (filters.counterparty === undefined ||
      (filters.counterparty === 'none'
        ? one.counterparty === null
        : one.counterparty === filters.counterparty)) &&
    (filters.account === undefined || one.accounts.includes(filters.account!)) &&
    (filters.currency === undefined || one.currencies.includes(filters.currency!)) &&
    (filters.source === undefined || one.source === filters.source) &&
    (filters.q === undefined || one.words.toLowerCase().includes(filters.q!.toLowerCase()))

  it('EARS-905: page, totals, panel and grouping agree on the same filters', async () => {
    pinMoscowDay(TODAY)
    const { refs, told } = ledger
    const one: Partial<RegisterFilters>[] = [
      {},
      { from: '2026-02-01', to: '2026-03-05' },
      ...REGISTER_KINDS.map((kind) => ({ kind })),
      ...[refs.services, refs.ads, 'none', 'income', 'internal'].map((article) => ({
        article: article as RegisterFilters['article'],
      })),
      { project: refs.media },
      { project: refs.fund },
      { project: 'none' },
      { counterparty: refs.vendor },
      { counterparty: 'none' },
      { account: refs.rub },
      { account: refs.usd },
      { currency: 'USD' },
      { currency: 'THB' },
      ...(['request', 'manual', 'reversal'] as const).map((source) => ({ source })),
      { q: 'хОстинг' },
      { q: 'Реклама' },
      { q: 'агентство' },
      { q: 'фонд' },
      { q: '100%_нет' },
    ]
    const pairs = one.flatMap((a, i) => one.slice(i + 1).map((b) => ({ ...a, ...b })))
    // Every filter alone, and every third pair: enough to catch one lost from a conjunction.
    for (const filters of [...one, ...pairs.filter((_, i) => i % 3 === 0)]) {
      const name = JSON.stringify(filters)
      const expected = told.filter((operation) => picks(operation, filters))
      const want = expected.map(({ id }) => id).sort((a, b) => a - b)
      for (const group of REGISTER_GROUPS) {
        const register = await read(at(filters, { group }))
        expect(
          [...ids(register)].sort((a, b) => a - b),
          `${name} ${group}`,
        ).toEqual(want)
        expect(register.totals.operations, name).toBe(want.length)
        expect(register.totals.ahead, name).toBe(expected.filter((o) => o.on > TODAY).length)
        expect(
          register.groups.reduce((sum, header) => sum + header.operations, 0),
          `${name} ${group}`,
        ).toBe(group === 'none' ? 0 : want.length)
        // The panel: the same set with the article filter taken off.
        const { article: _article, ...rest } = filters
        const around = told.filter((operation) => picks(operation, rest))
        const line = (key: Told['article']) => around.filter((o) => o.article === key).length
        expect(register.panel.none.operations, name).toBe(line('none'))
        expect(register.panel.income.operations, name).toBe(line('income'))
        expect(register.panel.internal.operations, name).toBe(line('internal'))
        for (const { id, operations } of register.panel.articles) {
          expect(operations, `${name} article ${id}`).toBe(line(id))
        }
      }
    }
  }, 300_000)

  it('EARS-917: subtotals add up to the totals, and the tree to the expenses and the dashboard’s lines', async () => {
    pinMoscowDay(TODAY)
    const amount = (sum: RegisterSum) => (sum.status === 'known' ? sum.amount : 0n)
    const view = await dashboard()
    for (const filters of [
      {},
      { from: view.startsOn, to: TODAY },
      { project: ledger.refs.school },
    ]) {
      const whole = await read(at(filters))
      for (const group of ['month', 'article'] as const) {
        const { groups, totals } = await read(at(filters, { group }))
        expect(totals).toEqual(whole.totals)
        for (const part of [
          'expenses',
          'articleExpenses',
          'fees',
          'income',
          'contributions',
          'exchangeResult',
        ] as const) {
          expect(
            groups.reduce((sum, header) => sum + amount(header[part]), 0n),
            `${group} ${part}`,
          ).toBe(amount(totals[part]))
        }
        for (const part of [
          'expenses',
          'articleExpenses',
          'fees',
          'income',
          'contributions',
        ] as const) {
          expect(addOwn(groups.map((header) => header.own[part])), `${group} own ${part}`).toEqual(
            totals.own[part],
          )
        }
      }
      const { panel, totals } = whole
      expect(
        panel.articles.reduce((sum, line) => sum + amount(line.expenses), 0n) +
          amount(panel.none.expenses) +
          amount(panel.fees),
      ).toBe(amount(totals.expenses))
    }
    // EARS-918: the same period gives the dashboard's breakdown by article.
    const { panel } = await read(at({ from: view.startsOn, to: TODAY }))
    const lines = new Map(view.breakdown.category.lines.map((line) => [line.key, line.value]))
    for (const line of panel.articles) {
      expect(shown(line.expenses)).toEqual(dashed(lines.get(`c${line.id}`)!))
    }
    expect({ amount: amount(panel.none.expenses) + amount(panel.fees) }).toEqual(
      dashed(lines.get('c0')!),
    )
    // 200 RUB without an article; fees of 50 (exchange), 15 (transfer), 5 (that expense) and
    // 1 USD that cost 90 RUB (a repayment).
    // The banner's fee of 10 RUB is in its article, as posted.
    expect(shown(panel.none.expenses)).toEqual({ amount: 20_000n })
    expect(shown(panel.fees)).toEqual({ amount: 16_000n })
  })

  it('EARS-905: every project, and none, is what the dashboard counts for it, and no operation is in two', async () => {
    pinMoscowDay(TODAY)
    const amount = (sum: RegisterSum) => {
      if (sum.status !== 'known') throw new Error('withheld')
      return sum.amount
    }
    const view = await dashboard()
    const { items } = (await getBudgetDisplayReading(MEMBER, 'RUB'))!.reading
    const worth = (projectId: number | null, mine: (categoryId: number | null) => boolean) =>
      items.reduce(
        (sum, item) =>
          item.kind === 'expense' &&
          item.value.status === 'known' &&
          item.projectId === projectId &&
          mine(item.categoryId)
            ? sum + item.value.amount
            : sum,
        0n,
      )
    const projects = await getPlatformDb().execute(sql`select id from core.finance_project`)
    const every = [...(projects.rows as { id: number }[]).map((row) => Number(row.id)), 'none']
    expect(every).toHaveLength(4)
    for (const period of [{ from: view.startsOn, to: TODAY }, {}]) {
      const whole = await read(at(period))
      const parts: OperationsRegister[] = []
      for (const project of every as (number | 'none')[]) {
        const register = await read(at({ ...period, project }))
        parts.push(register)
        for (const row of register.rows) {
          expect(row.project?.id ?? 'none', `#${row.operationId}`).toBe(project)
        }
        if (period.from === undefined) continue
        const id = project === 'none' ? null : project
        const line = view.breakdown.project.lines.find(({ key }) => key === `p${id ?? 0}`)
        const name = `project ${project}`
        expect(shown(register.totals.expenses), name).toEqual(
          line === undefined ? { amount: 0n } : dashed(line.value),
        )
        // The very operations of the line, not only their sum.
        const counted = register.rows.filter(
          (row) => !row.reversed && !row.ahead && (row.kind === 'expense' || row.fee !== null),
        )
        expect(counted.map((row) => row.operationId).sort(), name).toEqual(
          (line?.rows ?? []).map((row) => row.operationId).sort(),
        )
        for (const article of register.panel.articles) {
          expect(amount(article.expenses), `${name} article ${article.id}`).toBe(
            worth(id, (categoryId) => categoryId === article.id),
          )
        }
        expect(amount(register.panel.none.expenses) + amount(register.panel.fees), name).toBe(
          worth(id, (categoryId) => categoryId === null),
        )
      }
      const listed = parts.flatMap(ids)
      expect([...listed].sort((a, b) => a - b)).toEqual([...ids(whole)].sort((a, b) => a - b))
      for (const part of ['expenses', 'income', 'contributions', 'exchangeResult'] as const) {
        expect(
          parts.reduce((sum, { totals }) => sum + amount(totals[part]), 0n),
          part,
        ).toBe(amount(whole.totals[part]))
      }
      expect(addOwn(parts.map(({ totals }) => totals.own.expenses))).toEqual(
        whole.totals.own.expenses,
      )
    }
  })

  it('EARS-918: choosing an article does not blank the others', async () => {
    pinMoscowDay(TODAY)
    const open = await read(at())
    const chosen = await read(at({ article: ledger.refs.ads }))
    expect(chosen.panel).toEqual(open.panel)
    expect(chosen.totals.operations).toBeLessThan(open.totals.operations)
  })

  it('EARS-916: months follow the date sorting; articles come first, then the three lines', async () => {
    pinMoscowDay(TODAY)
    const months = (await read(at({}, { group: 'month' }))).groups.map(({ key }) => key)
    expect(months).toEqual([...months].sort().reverse())
    const oldest = await read(at({}, { group: 'month', sort: 'date-asc' }))
    expect(oldest.groups.map(({ key }) => key)).toEqual([...months].reverse())
    const articles = (await read(at({}, { group: 'article' }))).groups
    expect(articles.map(({ key }) => key)).toEqual([
      String(ledger.refs.ads),
      String(ledger.refs.services),
      'none',
      'income',
      'internal',
    ])
    expect(articles[0].name).toBe('Реклама')
    // Each line of the panel, taken as a filter, is the group of the same name.
    const all = await read(at({}, { group: 'article' }))
    for (const { key } of articles) {
      const filtered = await read(parseRegisterAddress({ article: key }))
      expect([...ids(filtered)].sort()).toEqual(
        all.rows
          .filter((row) => row.groupKey === key)
          .map((row) => row.operationId)
          .sort(),
      )
    }
  })

  it('EARS-908: sorting by amount compares roubles, rows without a value last', async () => {
    pinMoscowDay(TODAY)
    const roubles = (row: RegisterRow): bigint | null =>
      row.value.status === 'own'
        ? row.amounts[0].amount
        : row.value.status === 'known'
          ? row.value.amount
          : null
    for (const sort of ['amount-desc', 'amount-asc'] as const) {
      const values = (await read(at({}, { sort }))).rows.map(roubles)
      const known = values.filter((value) => value !== null)
      expect(values.slice(known.length).every((value) => value === null)).toBe(true)
      const sorted = [...known].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      expect(known).toEqual(sort === 'amount-asc' ? sorted : sorted.reverse())
    }
  })

  it('EARS-908: a filter that names nothing is said and lists nothing', async () => {
    pinMoscowDay(TODAY)
    for (const [param, value] of [
      ['account', '9999'],
      ['article', '9999'],
      ['project', '9999'],
      ['product', '9999'],
      ['counterparty', '9999'],
      ['currency', 'XXX'],
      ['kind', 'gift'],
      ['from', '2026-02-31'],
    ]) {
      const register = await read(parseRegisterAddress({ project: 'none', [param]: value }))
      expect(register.notFound).toEqual([{ param, value }])
      expect(register.rows).toEqual([])
      expect(register.totals.operations).toBe(0)
      expect(shown(register.totals.expenses)).toEqual({ amount: 0n })
      expect(register.ledgerEmpty).toBe(false)
    }
    // A system account is not one of the register's.
    const system = await getPlatformDb().execute(
      sql`select id from core.finance_account where is_system limit 1`,
    )
    const id = Number((system.rows[0] as { id: number }).id)
    expect((await read(at({ account: id }))).notFound).toEqual([
      { param: 'account', value: String(id) },
    ])
  })

  it('EARS-908: a character no text can hold is refused by name, not by the database', async () => {
    pinMoscowDay(TODAY)
    for (const param of ['q', 'currency']) {
      const register = await read(parseRegisterAddress({ [param]: 'U\u0000SD' }))
      expect(register.notFound).toEqual([{ param, value: 'U\u0000SD' }])
      expect(register.rows).toEqual([])
    }
  })

  it('EARS-906: the note is searched only for those who may read it', async () => {
    pinMoscowDay(TODAY)
    const found = async (actor: typeof MEMBER) => ids(await read(at({ q: 'секретная' }), actor))
    const { operation } = ledger.ops.subscription
    expect(await found(MEMBER)).toEqual([operation]) // its author
    expect(await found(ENTRY)).toEqual([operation])
    expect(await found(APPROVER)).toEqual([operation])
    expect(await found({ email: 'stranger@bbm.academy', roles: ['platform-user'] })).toEqual([])
    const number = await read(at({ q: `№ ${operation}` }))
    expect(ids(number)).toContain(operation)
  })

  it('EARS-907: «in force» is the dashboard’s rule on every day of the ledger', async () => {
    const result = await getPlatformDb().execute(
      sql`select id, occurred_on::text as occurred_on, reverses from core.finance_operation`,
    )
    const facts = (
      result.rows as { id: number; occurred_on: string; reverses: number | null }[]
    ).map((row) => ({
      operationId: Number(row.id),
      occurredOn: row.occurred_on,
      reverses: row.reverses === null ? null : Number(row.reverses),
    }))
    for (const day of ['2026-04-02', TODAY, NEXT_WEEK]) {
      pinMoscowDay(day)
      const active = activeOperations(facts.filter((fact) => fact.occurredOn <= day))
      const register = await read(at())
      expect(
        register.rows
          .filter((row) => !row.reversed && !row.ahead)
          .map((row) => row.operationId)
          .sort((a, b) => a - b),
        day,
      ).toEqual(active.map((fact) => fact.operationId).sort((a, b) => a - b))
    }
  })

  it('EARS-912: an operation dated ahead enters both screens on its day', async () => {
    const { ops } = ledger
    pinMoscowDay(TODAY)
    const before = await read(at())
    const spentBefore = (await dashboard()).glass.spent
    pinMoscowDay(NEXT_WEEK)
    const after = await read(at())
    const spentAfter = (await dashboard()).glass.spent
    const amount = (figure: BudgetFigure | RegisterSum) =>
      figure.status === 'known' ? figure.amount : null
    // The spend of 77 RUB comes, the one of 40 RUB is reversed that same day.
    expect(amount(spentAfter)! - amount(spentBefore)!).toBe(7_700n - 4_000n)
    expect(amount(after.totals.expenses)! - amount(before.totals.expenses)!).toBe(7_700n - 4_000n)
    expect(after.totals.ahead).toBe(0)
    expect(after.rows.find((row) => row.operationId === ops.cancelledAhead.id)!.reversed).toBe(true)
  })
})

describe('paging', () => {
  it('EARS-913: pages are stable when every operation has one date and one amount', async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    const refs = await seedRegisterRefs()
    const first = await direct(refs, {
      kind: 'expense',
      amount: 100n,
      purposeId: refs.hosting,
      projectId: refs.school,
    })
    await cloneOperations([first], 174, 0)
    const every = await ledgerIds()
    expect(every).toHaveLength(175)
    for (const sort of ['date-desc', 'date-asc', 'amount-desc', 'amount-asc'] as const) {
      for (const group of REGISTER_GROUPS) {
        const seen: number[] = []
        for (let page = 1; page <= 4; page += 1) {
          const register = await read(at({}, { sort, group, page }))
          expect(register.pages).toBe(4)
          expect(register.rows).toHaveLength(page === 4 ? 25 : 50)
          seen.push(...ids(register))
          // A group that goes on repeats its header with the same subtotal.
          if (group !== 'none') {
            expect(register.groups).toHaveLength(1)
            expect(register.groups[0].operations).toBe(175)
            expect(register.groups[0].before).toBe((page - 1) * 50)
            expect(shown(register.groups[0].expenses)).toEqual({ amount: 17_500n })
          }
        }
        expect(
          [...seen].sort((a, b) => a - b),
          `${sort} ${group}`,
        ).toEqual(every)
        // EARS-908: equal dates and amounts fall back to the number.
        expect(seen).toEqual(sort === 'date-asc' ? every : [...every].reverse())
      }
    }
    const past = await read(at({}, { page: 99 }))
    expect(past.page).toBe(4)
    expect(past.rows).toHaveLength(25)
  }, 60_000)
})

describe('reversal chains', () => {
  it('EARS-909: a reversal in force beside its original stands on the dashboard’s counterparty line', async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    const refs = await seedRegisterRefs()
    const paid = await direct(refs, {
      kind: 'expense',
      amount: 10_000n,
      purposeId: refs.hosting,
      projectId: refs.school,
      counterpartyId: refs.vendor,
      occurredOn: '2026-12-01',
    })
    // Reversed as of next week, and that reversal reversed as of last week: until next week
    // the dashboard counts the spend twice, the second time without an intake item.
    const ahead = await reverseOperation(APPROVER, paid, { occurredOn: NEXT_WEEK })
    const again = await reverseOperation(APPROVER, ahead.id, { occurredOn: '2026-12-05' })
    const { lines } = (await dashboard()).breakdown.counterparty
    expect(lines.map((line) => line.key).sort()).toEqual(['k0', `k${refs.vendor}`])
    for (const [counterparty, key, id] of [
      [refs.vendor, `k${refs.vendor}`, paid],
      ['none', 'k0', again.id],
    ] as const) {
      const opened = await read(at({ counterparty }, { figure: 'expenses', cur: 'RUB' }))
      expect(shown(opened.totals.figure), key).toEqual(
        dashed(lines.find((line) => line.key === key)!.value),
      )
      expect(ids(opened), key).toEqual([id])
    }
  })

  it('EARS-907: the early reversal of a transfer or a repayment without a fee changes no total', async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    const refs = await seedRegisterRefs()
    await direct(refs, {
      kind: 'expense',
      amount: 10_000n,
      purposeId: refs.hosting,
      projectId: refs.school,
    })
    const before = (await read(at())).totals
    const moved = async (feeAmount?: bigint) =>
      direct(refs, {
        kind: 'transfer',
        amount: 5_000n,
        counterAccountId: refs.reserve,
        occurredOn: NEXT_WEEK,
        ...(feeAmount === undefined ? {} : { feeAmount, feeCurrency: 'RUB' }),
      })
    for (const id of [await moved(), await repayPart(refs, NEXT_WEEK, refs.rub, 'RUB', 1_000n)]) {
      await reverseOperation(APPROVER, id, { occurredOn: TODAY })
      const { totals } = await read(at())
      expect(totals.own).toEqual(before.own)
      expect(shown(totals.expenses)).toEqual({ amount: 10_000n })
      expect(dashed((await dashboard()).glass.spent)).toEqual({ amount: 10_000n })
    }
    // Where two currencies meet there is no such reversal: the ledger refuses it.
    const exchanged = await direct(refs, {
      kind: 'conversion',
      amount: 900_000n,
      paidAmount: 10_000n,
      paidCurrency: 'USD',
      counterAccountId: refs.usd,
      occurredOn: NEXT_WEEK,
    })
    await expect(reverseOperation(APPROVER, exchanged, { occurredOn: TODAY })).rejects.toThrow(
      'не может предшествовать',
    )
    // With a fee it gives the fee back, and the dashboard withholds its own sums.
    await reverseOperation(APPROVER, await moved(300n), { occurredOn: TODAY })
    const { totals } = await read(at())
    expect(totals.own.expenses).toEqual([{ currency: 'RUB', amount: 9_700n }])
    expect(shown(totals.expenses)).toEqual(dashed((await dashboard()).glass.spent))
    expect(totals.expenses.status).toBe('withheld')
  })

  it('EARS-907: the account line leaves out a reversed pair and keeps what is dated ahead', async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    const refs = await seedRegisterRefs()
    const EARLIER = '2026-02-10'
    const spend = (amount: bigint, occurredOn = EARLIER) =>
      direct(refs, {
        kind: 'expense',
        amount,
        occurredOn,
        purposeId: refs.hosting,
        projectId: refs.school,
      })
    await spend(10_000n)
    await reverseOperation(APPROVER, await spend(4_000n), { occurredOn: TODAY })
    await reverseOperation(APPROVER, await spend(3_000n), { occurredOn: NEXT_WEEK })
    await reverseOperation(APPROVER, await spend(2_000n, NEXT_WEEK), { occurredOn: TODAY })

    const line = async (filters: Partial<RegisterFilters> = {}) => {
      const { account, totals } = await read(at({ account: refs.rub, ...filters }))
      const { in: cameIn, out, net } = account!
      return { in: cameIn, out, net, spent: totals.own.expenses[0]?.amount }
    }
    // With no other filter the net is the balance, whichever of a pair comes first.
    const balance = await getPlatformDb().execute(sql`
      select sum(amount)::text as balance from core.finance_posting where account_id = ${refs.rub}`)
    expect((balance.rows as { balance: string }[])[0]?.balance).toBe('-10000')
    expect(await line()).toEqual({ in: 5_000n, out: 15_000n, net: -10_000n, spent: 11_000n })
    // A filter that hides the reversal does not bring back the operation it reversed.
    expect(await line({ to: EARLIER })).toEqual({
      in: 0n,
      out: 13_000n,
      net: -13_000n,
      spent: 13_000n,
    })
    expect(await line({ source: 'manual' })).toEqual({
      in: 0n,
      out: 15_000n,
      net: -15_000n,
      spent: 13_000n,
    })
    // Up to today the line and the expenses beside it say the same.
    expect(await line({ to: TODAY })).toEqual({
      in: 2_000n,
      out: 13_000n,
      net: -11_000n,
      spent: 11_000n,
    })
    // On the day the last of them comes, every pair is out of the line.
    pinMoscowDay(NEXT_WEEK)
    expect(await line()).toEqual({ in: 0n, out: 10_000n, net: -10_000n, spent: 10_000n })
  })

  it('EARS-907: any chain, dated in any order, counts as the dashboard’s replay counts it', async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    const refs = await seedRegisterRefs()
    // A fixed seed: the same chains on every run.
    let state = 737
    const random = (below: number) => {
      state = (state * 48_271) % 2_147_483_647
      return state % below
    }
    const day = () => `2026-12-${String(10 + random(9)).padStart(2, '0')}`
    // `amount` is what the operation takes out of the account: a reversal gives it back.
    const facts: {
      operationId: number
      occurredOn: string
      reverses: number | null
      amount: bigint
    }[] = []
    for (let chain = 0; chain < 30; chain += 1) {
      let occurredOn = day()
      let reverses: number | null = null
      let amount = BigInt(1_000 + random(9_000))
      let id = await direct(refs, {
        kind: 'expense',
        amount,
        purposeId: refs.hosting,
        projectId: refs.school,
        occurredOn,
      })
      facts.push({ operationId: id, occurredOn, reverses, amount })
      for (let length = random(6); length > 0; length -= 1) {
        reverses = id
        amount = -amount
        occurredOn = day()
        id = (await reverseOperation(APPROVER, id, { occurredOn })).id
        facts.push({ operationId: id, occurredOn, reverses, amount })
      }
    }
    const verdicts = new Set<boolean>()
    for (let date = 9; date <= 18; date += 1) {
      const today = `2026-12-${String(date).padStart(2, '0')}`
      pinMoscowDay(today)
      const register = await read(at({}, { size: 200 }))
      expect(register.rows).toHaveLength(facts.length)
      const active = activeOperations(facts.filter((fact) => fact.occurredOn <= today))
      const inForce = register.rows.filter((row) => !row.reversed && !row.ahead)
      expect(
        inForce.map((row) => row.operationId).sort((a, b) => a - b),
        today,
      ).toEqual(active.map((fact) => fact.operationId).sort((a, b) => a - b))
      const total = active.reduce((sum, fact) => sum + fact.amount, 0n)
      expect(register.totals.own.expenses, today).toEqual(
        total === 0n ? [] : [{ currency: 'RUB', amount: total }],
      )
      // The balance does not depend on the day, nor does the account line alone.
      const { account } = await read(at({ account: refs.rub }))
      expect(account!.net, today).toBe(-facts.reduce((sum, fact) => sum + fact.amount, 0n))
      const spent = dashed((await dashboard()).glass.spent)
      expect(shown(register.totals.expenses), today).toEqual(spent)
      const figure = await read(at({}, { size: 200, figure: 'spent', cur: 'RUB' }))
      expect(shown(figure.totals.figure), today).toEqual(spent)
      // A reversal in force before its original is a credit the dashboard does not model.
      const modelled = active.every((fact) => fact.amount > 0n)
      expect('amount' in spent, today).toBe(modelled)
      if (modelled) expect({ amount: sumRows(figure.rows) }, today).toEqual(spent)
      verdicts.add(modelled)
    }
    expect(verdicts).toEqual(new Set([true, false]))
  }, 120_000)
})
