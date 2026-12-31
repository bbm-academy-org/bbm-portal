/**
 * «Ждут проведения» — spec 736 EARS-925 (issue #389): what was filed directly and is
 * not posted yet, with what each is waiting for.
 *
 * These are not operations: they are in no total and no other reader's list. So the
 * read is for the two finance roles only, and requests, which have their own page, are
 * not in it.
 */
import { sql } from 'drizzle-orm'

import type { FinanceIntakeKind } from '@/lib/platform/db/schema/finance/finance-intake-item'
import { platformReadTransaction } from '@/lib/platform/db/transaction'

import {
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  holdsFinanceEntryRole,
  holdsFinanceFlowRole,
  holdsFinanceLedgerRole,
  type FinanceActor,
} from '../core/actor'
import { FinanceAccessRefusal } from '../core/errors'
import { listFinanceDocumentsByItems, type FinanceDocumentView } from '../documents/documents'
import { ref, type NamedRef, type OwnAmount } from '../register/rows'
import { waitsOf, type EntryWait } from './entry'

/** What this reader may do with a waiting item now; the acts refuse by the same rules. */
export type WaitingActs = {
  /** Attach a document: filling the intake is `finance-entry`'s. */
  attach: boolean
  /** Approve it, where the reader may not approve and post in one act (EARS-924). */
  approve: boolean
  /** Post it, approving it in the same act where that is still to be done. */
  post: boolean
  /** Refuse it with a reason: it is not to be posted at all. */
  refuse: boolean
}

export type WaitingOperation = {
  itemId: number
  kind: FinanceIntakeKind | 'reimbursement'
  source: string
  occurredOn: string
  account: NamedRef | null
  /** Where a transfer or a conversion arrives. */
  counterAccount: NamedRef | null
  amount: OwnAmount
  /** The other amount: what was charged, or what a conversion brought. */
  paid: OwnAmount | null
  fee: OwnAmount | null
  purpose: NamedRef | null
  project: NamedRef
  product: NamedRef | null
  counterparty: NamedRef | null
  member: NamedRef | null
  note: string | null
  filedBy: NamedRef
  filedAt: Date
  /** Seen before the item is approved or posted: who confirms it answers for them (EARS-506). */
  documents: FinanceDocumentView[]
  waitsFor: EntryWait[]
  acts: WaitingActs
}

/** The oldest first: the one that has waited longest. */
export async function listWaitingOperations(actor: FinanceActor): Promise<WaitingOperation[]> {
  if (!holdsFinanceFlowRole(actor)) {
    throw new FinanceAccessRefusal(
      `Непроведённые операции видят роли «${FINANCE_ENTRY_ROLE}» и «${FINANCE_APPROVE_ROLE}» ` +
        '(EARS-925).',
    )
  }
  const result = await platformReadTransaction((tx) =>
    tx.execute(sql`
      select i.id, i.kind, i.source, i.status, i.occurred_on::text as occurred_on,
             a.id as account_id, a.name as account, ca.id as counter_id, ca.name as counter,
             coalesce(ca.is_system and ca.kind = 'liability', false) as repays,
             i.amount::text as amount, i.currency, i.paid_amount::text as paid_amount,
             i.paid_currency, i.fee_amount::text as fee_amount, i.fee_currency,
             pu.id as purpose_id, pu.name as purpose, pr.id as project_id, pr.name as project,
             pd.id as product_id, pd.name as product, cp.id as counterparty_id,
             cp.name as counterparty, m.id as member_id, m.name as member, i.note,
             author.id as author_id, author.name as author, i.created_at
        from core.finance_intake_item i
        join core.finance_project pr on pr.id = i.project_id
        join core.member author on author.id = i.created_by
        left join core.finance_account a on a.id = i.account_id
        left join core.finance_account ca on ca.id = i.counter_account_id
        left join core.finance_purpose pu on pu.id = i.purpose_id
        left join core.finance_product pd on pd.id = i.product_id
        left join core.finance_counterparty cp on cp.id = i.counterparty_id
        left join core.member m on m.id = i.member_id
       where i.source <> 'request' and i.status in ('submitted', 'approved')
       order by i.created_at, i.id`),
  )
  const rows = result.rows as Record<string, unknown>[]
  const documents = await listFinanceDocumentsByItems(
    actor,
    rows.map(({ id }) => Number(id)),
  )
  const sum = (amount: unknown, currency: unknown): OwnAmount | null =>
    amount === null ? null : { amount: BigInt(String(amount)), currency: String(currency) }
  return rows.map((row) => {
    // What is shown and what may be done follow from the same files.
    const files = documents.get(Number(row.id)) ?? []
    return {
      itemId: Number(row.id),
      kind: row.repays === true ? 'reimbursement' : (row.kind as FinanceIntakeKind),
      source: String(row.source),
      occurredOn: String(row.occurred_on),
      account: ref(row.account_id, row.account),
      counterAccount: row.repays === true ? null : ref(row.counter_id, row.counter),
      amount: { amount: BigInt(String(row.amount)), currency: String(row.currency) },
      paid: sum(row.paid_amount, row.paid_currency),
      fee: sum(row.fee_amount, row.fee_currency),
      purpose: ref(row.purpose_id, row.purpose),
      project: { id: Number(row.project_id), name: String(row.project) },
      product: ref(row.product_id, row.product),
      counterparty: ref(row.counterparty_id, row.counterparty),
      member: ref(row.member_id, row.member),
      note: row.note === null ? null : String(row.note),
      filedBy: { id: Number(row.author_id), name: String(row.author) },
      filedAt: new Date(row.created_at as string | Date),
      documents: files,
      waitsFor: waitsOf(String(row.status), files.length > 0),
      acts: actsFor(actor, String(row.source), String(row.status), files.length > 0),
    }
  })
}

function actsFor(
  actor: FinanceActor,
  source: string,
  status: string,
  documented: boolean,
): WaitingActs {
  const enters = holdsFinanceEntryRole(actor)
  const posts = holdsFinanceLedgerRole(actor)
  const inOneAct = enters && source === 'manual'
  return {
    attach: enters,
    approve: posts && status === 'submitted' && !inOneAct,
    post: posts && documented && (status === 'approved' || inOneAct),
    refuse: posts,
  }
}
