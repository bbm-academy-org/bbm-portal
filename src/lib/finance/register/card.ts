/**
 * The card of one operation — spec 736 EARS-911 and 958 (issue #737): everything
 * its row says, and what a row has no room for. It only reads; the acts on an
 * operation are #389's.
 *
 * Two readers may be told different things: the note goes to its author and the
 * finance roles, the documents to those spec 339 EARS-523 admits. Everyone else
 * is told that they exist.
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

import { assertFinancePlatformMember, holdsFinanceFlowRole, type FinanceActor } from '../core/actor'
import { listFinanceDocumentsByItems, type FinanceDocumentView } from '../documents/documents'
import type { RegisterKind, RegisterSource } from './address'
import { operationFacts } from './facts'
import { readerMemberId, withRegisterValues } from './register'
import { ref, rowFacts, type NamedRef, type OwnAmount, type RowFacts } from './rows'
import { SUMS, valuedFrom } from './sums'
import type { RegisterValuation } from './valuation'
import { cellOf, feeValueOf, type RegisterCell, type RegisterSum, type SumBodies } from './values'

export type OperationCardStep = {
  stepNo: number
  from: OwnAmount
  to: OwnAmount
  /** As recorded: units of `to` per one of `from`. */
  rate: string
}

/** One operation of the reversal chain, the first recorded one first. */
export type OperationCardLink = {
  operationId: number
  occurredOn: string
  source: RegisterSource
  reverses: number | null
}

export type OperationCard = RowFacts & {
  reversed: boolean
  ahead: boolean
  value: RegisterCell
  feeValue: RegisterSum | null
  steps: OperationCardStep[]
  postedBy: NamedRef | null
  postedAt: Date
  /** The request it pays, or the one a reimbursement settles. */
  requestId: number | null
  /** EARS-958: it belongs to a request's payment that is no longer in force. */
  requestPaymentReversed: boolean
  note: string | null
  /** There is a note this reader may not open. */
  noteHidden: boolean
  /** `files` is null for a reader who may only know that the documents exist. */
  documents: { count: number; files: FinanceDocumentView[] | null }
  history: OperationCardLink[]
}

type CardWithoutFiles = Omit<OperationCard, 'documents'> & { documentCount: number }
type Json = Record<string, unknown>

/** The card of operation `id`, or null where there is none. */
export async function getOperationCard(
  actor: FinanceActor,
  id: number,
): Promise<OperationCard | null> {
  assertFinancePlatformMember(actor)
  const read = await withRegisterValues(actor, (tx, valuation, today) =>
    readCard(tx, actor, id, valuation, today),
  )
  if (read === null) return null
  const { documentCount: count, ...card } = read
  if (count === 0 || card.itemId === null) return { ...card, documents: { count, files: [] } }
  const admitted = await listFinanceDocumentsByItems(actor, [card.itemId])
  return { ...card, documents: { count, files: admitted.get(card.itemId) ?? null } }
}

async function readCard(
  tx: PlatformTx,
  actor: FinanceActor,
  id: number,
  valuation: RegisterValuation | null,
  today: string,
): Promise<CardWithoutFiles | null> {
  const roots = await tx.execute(sql`
    with recursive up as (
      select id, reverses from core.finance_operation where id = ${id}
      union all
      select o.id, o.reverses from up join core.finance_operation o on o.id = up.reverses
    )
    select id from up where reverses is null`)
  const root = (roots.rows[0] as { id: number } | undefined)?.id
  if (root === undefined) return null

  const result = await tx.execute(sql`
    with recursive ${operationFacts(today, Number(root))},
    ${valuedFrom('ops', valuation)}
    select ops.id, ops.kind, ops.active, ops.ahead, ops.source, ops.reverses,
           ops.occurred_on::text as occurred_on, ops.currencies = array['RUB'] as roubles,
           (select ${SUMS} from valued where o = ops.id) as sums
      from ops join standing s on s.id = ops.id
     order by s.depth`)
  const chain = result.rows as Json[]
  const mine = chain.find((row) => Number(row.id) === id)
  if (mine === undefined) throw new Error(`Operation #${id} is not in its own chain.`)
  const kind = mine.kind as RegisterKind
  const facts = (await rowFacts(tx, new Map([[id, kind]]))).get(id)
  if (facts === undefined) throw new Error(`Operation #${id} is not in its own snapshot.`)

  const details = await tx.execute(sql`
    select coalesce(posted.id, author.id) as author_id, coalesce(posted.name, author.name) as author,
           coalesce(own.posted_at, o.created_at) as posted_at,
           i.source as item_source, i.created_by as item_author, nullif(trim(i.note), '') as note,
           coalesce(i.settles_item_id, case when i.source = 'request' then i.id end) as request_id,
           (select count(*)::int from core.finance_document_link dl
              join core.finance_document d on d.id = dl.document_id and d.storage_state = 'ready'
             where dl.intake_item_id = i.id) as documents
      from core.finance_operation o
      left join core.finance_intake_item own on own.operation_id = o.id
      left join core.member posted on posted.id = own.posted_by
      left join core.member author on author.id = o.created_by
      left join core.finance_intake_item i on i.operation_id = ${root}
     where o.id = ${id}`)
  const detail = details.rows[0] as Json
  // A reversal names the steps of the conversion it reverses, so they are read through the postings.
  const steps = await tx.execute(sql`
    select cs.step_no, cs.from_currency, cs.to_currency, cs.rate,
           abs(sum(p.amount) filter (where p.currency = cs.from_currency))::text as from_amount,
           abs(sum(p.amount) filter (where p.currency = cs.to_currency))::text as to_amount
      from core.finance_posting p
      join core.finance_account a on a.id = p.account_id and a.kind = 'conversion'
      join core.finance_conversion_step cs on cs.id = p.conversion_step_id
     where p.operation_id = ${id}
     group by cs.id order by cs.step_no`)

  const standing = { active: mine.active === true, ahead: mine.ahead === true }
  const sums = mine.sums as SumBodies
  const mayRead =
    holdsFinanceFlowRole(actor) ||
    (detail.item_author !== null &&
      (await readerMemberId(tx, actor)) === Number(detail.item_author))
  const note = detail.note === null ? null : String(detail.note)
  return {
    ...facts,
    reversed: !standing.active && !standing.ahead,
    ahead: standing.ahead,
    value: cellOf(kind, mine.roubles === true, standing, sums, valuation),
    feeValue: feeValueOf(facts, standing, sums, valuation),
    steps: (steps.rows as Json[]).map((step) => ({
      stepNo: Number(step.step_no),
      from: { currency: String(step.from_currency), amount: BigInt(String(step.from_amount)) },
      to: { currency: String(step.to_currency), amount: BigInt(String(step.to_amount)) },
      rate: String(step.rate),
    })),
    postedBy: ref(detail.author_id, detail.author),
    postedAt: new Date(detail.posted_at as string | Date),
    requestId: detail.request_id === null ? null : Number(detail.request_id),
    requestPaymentReversed:
      detail.item_source === 'request' &&
      chain.some((row) => row.ahead !== true) &&
      !chain.some((row) => row.active === true),
    note: mayRead ? note : null,
    noteHidden: note !== null && !mayRead,
    documentCount: Number(detail.documents),
    history: chain.map((row) => ({
      operationId: Number(row.id),
      occurredOn: String(row.occurred_on),
      source: String(row.source) as RegisterSource,
      reverses: row.reverses === null ? null : Number(row.reverses),
    })),
  }
}
