/**
 * The rows of one page, by id — spec 736 EARS-902…904. The kind is decided once,
 * by `./facts.ts`, and handed in; this file only names what the postings point at.
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

import type { RegisterKind, RegisterSource } from './address'
import { PROJECT_OF_POSTING } from './facts'

export type OwnAmount = { currency: string; amount: bigint }
export type NamedRef = { id: number; name: string }

export type RegisterSide = {
  accountId: number
  account: string
  currency: string
  /** Signed as recorded: money out is negative. */
  amount: bigint
}

export type RowFacts = {
  operationId: number
  /** The first operation of its reversal chain; itself where it reverses nothing. */
  rootId: number
  /** The intake item behind the chain, if any. */
  itemId: number | null
  occurredOn: string
  kind: RegisterKind
  source: RegisterSource
  purpose: NamedRef | null
  article: NamedRef | null
  project: NamedRef | null
  product: NamedRef | null
  counterparty: NamedRef | null
  /** The company accounts, the one the money left first. */
  accounts: RegisterSide[]
  /** The debt to a member this operation created (own funds) or repaid. */
  debt: { member: NamedRef | null; currency: string; amount: bigint } | null
  /** The member behind a contribution; a contributor outside the platform is the counterparty. */
  contributor: NamedRef | null
  /** What left or reached the account, fee included, unsigned; both sides of a conversion. */
  amounts: OwnAmount[]
  /** The document's amount, where it differs from what was paid. */
  document: OwnAmount | null
  fee: OwnAmount | null
  reverses: number | null
  reversedBy: number | null
  /** The operation this one corrects, and the one that corrects it (EARS-949). */
  replaces: number | null
  replacedBy: number | null
  noReceipt: boolean
  /** A stored document stands behind it; its content is the card's question. */
  documented: boolean
  /** It turns another operation back, so its money moved the other way. */
  turned: boolean
}

type Json = Record<string, unknown>

export const ref = (id: unknown, name: unknown): NamedRef | null =>
  id === null || id === undefined ? null : { id: Number(id), name: String(name) }

/** The facts of a bounded set of operations whose kinds are known. */
export async function rowFacts(
  tx: PlatformTx,
  kinds: ReadonlyMap<number, RegisterKind>,
): Promise<Map<number, RowFacts>> {
  const rows = new Map<number, RowFacts>()
  if (kinds.size === 0) return rows
  const ids = sql.join(
    [...kinds.keys()].map((id) => sql`${id}`),
    sql`, `,
  )
  const heads = await tx.execute(sql`
    with recursive up as (
      select id, id as at, reverses, 0 as depth from core.finance_operation where id in (${ids})
      union all
      select up.id, o.id, o.reverses, up.depth + 1
        from up join core.finance_operation o on o.id = up.reverses
    )
    select o.id, o.occurred_on::text as occurred_on, o.source, o.reverses, up.at as root_id, up.depth,
           (select r.id from core.finance_operation r where r.reverses = o.id) as reversed_by,
           pu.id as purpose_id, pu.name as purpose, i.id as item_id,
           cp.id as counterparty_id, cp.name as counterparty,
           o.replaces, (select n.id from core.finance_operation n where n.replaces = o.id) as replaced_by,
           (i.source = 'request' or i.settles_item_id is not null) as owes_receipt,
           exists (
             select 1 from core.finance_document_link dl
               join core.finance_document d on d.id = dl.document_id and d.storage_state = 'ready'
              where dl.intake_item_id = i.id) as documented
      from up
      join core.finance_operation o on o.id = up.id
      join core.finance_operation first on first.id = up.at
      left join core.finance_purpose pu on pu.id = coalesce(o.purpose_id, first.purpose_id)
      left join core.finance_intake_operation io on io.operation_id = up.at
      left join core.finance_intake_item i on i.id = io.intake_item_id
      left join core.finance_counterparty cp on cp.id = io.counterparty_id
     where up.reverses is null
  `)
  const postings = await tx.execute(sql`
    select p.operation_id, p.account_id, a.name as account, a.kind, a.is_system, p.currency,
           p.amount::text as amount, p.category_id, c.name as category,
           pr.id as project_id, pr.name as project, p.product_id, pd.name as product,
           p.member_id, mb.name as member
      from core.finance_posting p
      join core.finance_account a on a.id = p.account_id
      left join core.finance_category c on c.id = p.category_id
      left join core.finance_project pr on pr.id = ${PROJECT_OF_POSTING}
      left join core.finance_product pd on pd.id = p.product_id
      left join core.member mb on mb.id = p.member_id
     where p.operation_id in (${ids})
     order by p.operation_id, p.id
  `)
  const legs = new Map<number, Json[]>()
  for (const leg of postings.rows as Json[]) {
    const id = Number(leg.operation_id)
    const list = legs.get(id) ?? []
    list.push(leg)
    legs.set(id, list)
  }
  for (const head of heads.rows as Json[]) {
    const id = Number(head.id)
    rows.set(id, factsOf(head, legs.get(id) ?? [], kinds.get(id) as RegisterKind))
  }
  return rows
}

const magnitude = (value: bigint) => (value < 0n ? -value : value)

function factsOf(head: Json, legs: readonly Json[], kind: RegisterKind): RowFacts {
  const turned = Number(head.depth) % 2 === 1
  /** The amount with a reversal's sign turned back, as `legs.n` in `./facts.ts`. */
  const n = (leg: Json) => (turned ? -1n : 1n) * BigInt(String(leg.amount))
  const on = (accountKind: string) => legs.filter((leg) => leg.kind === accountKind)

  const sides = new Map<number, RegisterSide & { net: bigint }>()
  for (const leg of legs) {
    if (leg.is_system === true) continue
    const accountId = Number(leg.account_id)
    const side = sides.get(accountId) ?? {
      accountId,
      account: String(leg.account),
      currency: String(leg.currency),
      amount: 0n,
      net: 0n,
    }
    side.amount += BigInt(String(leg.amount))
    side.net += n(leg)
    sides.set(accountId, side)
  }
  const ordered = [...sides.values()].sort((a, b) => (a.net < b.net ? -1 : a.net > b.net ? 1 : 0))
  const debts = on('liability')
  const contributed = on('equity').find((leg) => leg.member_id !== null)

  const main =
    kind === 'expense'
      ? (on('expense').find((leg) => leg.category_id !== null) ?? on('expense')[0])
      : undefined

  const totals = new Map<string, bigint>()
  const add = (currency: string, amount: bigint) =>
    totals.set(currency, (totals.get(currency) ?? 0n) + amount)
  if (kind === 'transfer' || kind === 'conversion') {
    for (const side of ordered) {
      if (side.net < 0n || kind === 'conversion') add(side.currency, side.net)
    }
  } else {
    for (const side of ordered) add(side.currency, side.net)
    if (kind === 'expense') for (const leg of debts) add(String(leg.currency), n(leg))
  }
  const amounts = [...totals].map(([currency, amount]) => ({ currency, amount: magnitude(amount) }))

  // Read from the postings: the item names the fee of the operation it stands for now,
  // and this may be one it stood for before a correction. What an intake item posts has at
  // most two expense legs, the second one the fee, under the article of the purpose; in an
  // operation recorded without an item only a leg without an article is one.
  const feeLeg = on('expense').find(
    (leg) => leg !== main && (head.item_id !== null || leg.category_id === null),
  )
  const fee = feeLeg === undefined ? null : { currency: String(feeLeg.currency), amount: n(feeLeg) }

  let document: OwnAmount | null = null
  if (main !== undefined) {
    const billed = { currency: String(main.currency), amount: n(main) }
    const paid = amounts.length === 1 ? amounts[0] : undefined
    // The fee alone does not make it another amount.
    const bare =
      paid === undefined ? null : paid.amount - (fee?.currency === paid.currency ? fee.amount : 0n)
    if (paid?.currency !== billed.currency || bare !== billed.amount) document = billed
  }

  const named = (field: 'project' | 'product') => {
    const leg = [...(main === undefined ? [] : [main]), ...legs].find(
      (candidate) => candidate[`${field}_id`] !== null,
    )
    return leg === undefined ? null : ref(leg[`${field}_id`], leg[field])
  }
  const nullableId = (value: unknown) => (value === null ? null : Number(value))
  return {
    operationId: Number(head.id),
    rootId: Number(head.root_id),
    itemId: nullableId(head.item_id),
    occurredOn: String(head.occurred_on),
    kind,
    source: String(head.source) as RegisterSource,
    purpose: ref(head.purpose_id, head.purpose),
    article: main === undefined ? null : ref(main.category_id, main.category),
    project: named('project'),
    product: named('product'),
    counterparty: ref(head.counterparty_id, head.counterparty),
    accounts: ordered.map(({ accountId, account, currency, amount }) => ({
      accountId,
      account,
      currency,
      amount,
    })),
    debt:
      debts.length === 0
        ? null
        : {
            member: ref(debts[0].member_id, debts[0].member),
            currency: String(debts[0].currency),
            amount: magnitude(debts.reduce((total, leg) => total + n(leg), 0n)),
          },
    contributor: contributed === undefined ? null : ref(contributed.member_id, contributed.member),
    amounts,
    document,
    fee,
    reverses: nullableId(head.reverses),
    reversedBy: nullableId(head.reversed_by),
    replaces: nullableId(head.replaces),
    replacedBy: nullableId(head.replaced_by),
    noReceipt: head.owes_receipt === true && head.documented !== true,
    documented: head.documented === true,
    turned,
  }
}
