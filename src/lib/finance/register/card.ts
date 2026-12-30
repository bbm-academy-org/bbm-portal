/**
 * The card of one operation — spec 736 EARS-911 and 958 (issue #737): everything
 * its row says, and what a row has no room for. It only reads: which acts it may offer
 * comes as data (EARS-941), and the acts themselves are `../correction/acts.ts`.
 *
 * Two readers may be told different things: the note goes to its author and the
 * finance roles, the documents to those spec 339 EARS-523 admits. Everyone else
 * is told that they exist.
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

import {
  assertFinancePlatformMember,
  holdsFinanceFlowRole,
  holdsFinanceLedgerRole,
  type FinanceActor,
} from '../core/actor'
import { actsOf, findOperationTarget, NO_ACTS, type OperationActs } from '../correction/target'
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

/**
 * One operation of the correction history, the first recorded one first: every
 * operation the item has produced, and every reversal of one (EARS-949).
 */
export type OperationCardLink = {
  operationId: number
  occurredOn: string
  source: RegisterSource
  reverses: number | null
  replaces: number | null
  replacedBy: number | null
  /** Why the correction or cancellation was made. */
  reason: string | null
  author: NamedRef | null
  /** When it was recorded: its date says only which day it corrects. */
  recordedAt: Date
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
  /** The item behind it was closed by a reversal: «закрыта после сторно» (EARS-944). */
  closed: { reason: string; by: NamedRef | null; at: Date } | null
  /** What this reader may do with it. */
  acts: OperationActs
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
    select ops.id, ops.kind, ops.active, ops.ahead, ops.currencies = array['RUB'] as roubles,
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
           i.closed_by_reversal, i.refusal_reason, i.decided_at, i.decided_by, closer.name as closer,
           coalesce(i.settles_item_id, case when i.source = 'request' then i.id end) as request_id,
           (select count(*)::int from core.finance_document_link dl
              join core.finance_document d on d.id = dl.document_id and d.storage_state = 'ready'
             where dl.intake_item_id = i.id) as documents
      from core.finance_operation o
      left join core.finance_intake_item own on own.operation_id = o.id
      left join core.member posted on posted.id = own.posted_by
      left join core.member author on author.id = o.created_by
      left join core.finance_intake_operation io on io.operation_id = ${root}
      left join core.finance_intake_item i on i.id = io.intake_item_id
      left join core.member closer on closer.id = i.decided_by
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

  const history = await tx.execute(sql`
    with recursive family as (
      select o.id from core.finance_operation o
       where coalesce(o.day_order_of, o.id) =
             (select coalesce(r.day_order_of, r.id) from core.finance_operation r where r.id = ${root})
      union all
      select o.id from family f join core.finance_operation o on o.reverses = f.id
    )
    select o.id, o.occurred_on::text as occurred_on, o.source, o.reverses, o.replaces, o.reason,
           (select n.id from core.finance_operation n where n.replaces = o.id) as replaced_by,
           m.id as author_id, m.name as author, o.created_at
      from family f
      join core.finance_operation o on o.id = f.id
      left join core.member m on m.id = o.created_by
     order by o.id`)

  const standing = { active: mine.active === true, ahead: mine.ahead === true }
  const sums = mine.sums as SumBodies
  const mayRead =
    holdsFinanceFlowRole(actor) ||
    (detail.item_author !== null &&
      (await readerMemberId(tx, actor)) === Number(detail.item_author))
  const nullableId = (value: unknown) => (value === null ? null : Number(value))
  const target = await findOperationTarget(tx, id)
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
    history: (history.rows as Json[]).map((row) => ({
      operationId: Number(row.id),
      occurredOn: String(row.occurred_on),
      source: String(row.source) as RegisterSource,
      reverses: nullableId(row.reverses),
      replaces: nullableId(row.replaces),
      replacedBy: nullableId(row.replaced_by),
      reason: row.reason === null ? null : String(row.reason),
      author: ref(row.author_id, row.author),
      recordedAt: new Date(row.created_at as string | Date),
    })),
    closed:
      detail.closed_by_reversal === true
        ? {
            reason: String(detail.refusal_reason),
            by: ref(detail.decided_by, detail.closer),
            at: new Date(detail.decided_at as string | Date),
          }
        : null,
    acts: target === null || !holdsFinanceLedgerRole(actor) ? NO_ACTS : actsOf(target),
  }
}
