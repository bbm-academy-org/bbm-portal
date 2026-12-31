/**
 * Entering an operation that has no request — spec 736 §B (issue #389).
 *
 * An operation entered here is an ordinary intake item with the source `manual`, posted
 * through the one door of `./posting.ts`. This file owns what is particular to entry:
 * one act for a holder of both roles, the entry key, and the search for an operation
 * that looks like the same one.
 */
import { and, eq, sql } from 'drizzle-orm'

import { financeDocument } from '@/lib/platform/db/schema/finance/finance-document'
import { financeDocumentLink } from '@/lib/platform/db/schema/finance/finance-document-link'
import {
  financeIntakeItem,
  FINANCE_INTAKE_KINDS,
  type FinanceIntakeKind,
} from '@/lib/platform/db/schema/finance/finance-intake-item'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import {
  assertFinanceIntakeAccess,
  assertFinanceLedgerAccess,
  financeAuditContext,
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  holdsFinanceEntryRole,
  holdsFinanceFlowRole,
  holdsFinanceLedgerRole,
  type FinanceActor,
} from '../core/actor'
import { FinanceAccessRefusal, FinanceRefusal } from '../core/errors'
import { linkReadyDocumentsInTransaction } from '../documents/documents'
import { assertRealizedFxWriteOrder, lockRealizedFxPools } from '../fx-pool-locks'
import { lockLedgerForPosting } from '../ledger-lock'
import type { RegisterKind } from '../register/address'
import { operationFacts } from '../register/facts'
import { rowFacts } from '../register/rows'
import { checkOperationValues } from './entry-rules'
import {
  assertFieldOfKind,
  FIELDS_OF_KIND,
  isCalendarDate,
  normalizeValues,
  OPERATION_FIELDS,
  shapeFaults,
  type GivenValues,
  type OperationField,
  type OperationValues,
} from './entry-shape'
import {
  createIntakeItemInTransaction,
  FinanceIntakeDuplicate,
  intakeItemToView,
  lockIntakeItem,
  type FinanceIntakeItemView,
} from './items'
import { postIntakeItemInTransaction, requireActorMemberId } from './posting'

/** What a person or an agent says about an operation; a field left out is null. */
export type EnterOperationInput = Partial<OperationValues> & {
  kind: FinanceIntakeKind
  /** Generated when the form is opened; the same key again records nothing (EARS-927). */
  entryKey: string
  /** Stored documents that confirm it; without one the operation waits (EARS-925). */
  documentIds?: readonly number[]
  note?: string | null
  /** The link to where it came from, if there is one. */
  sourceRef?: string | null
  /** The person has seen the similar operations and enters this one as well (EARS-928). */
  confirmSimilar?: boolean
}

/** What an unposted operation is still waiting for (EARS-925). */
export type EntryWait = 'document' | 'approval' | 'posting'

/** An operation, recorded or waiting, that may be the one being entered (EARS-928). */
export type SimilarOperation = {
  /** Null for an operation recorded without an intake item. */
  itemId: number | null
  operationId: number | null
  source: string
  occurredOn: string
  amount: bigint
  currency: string
  paidAmount: bigint | null
  paidCurrency: string | null
  counterparty: string | null
  note: string | null
}

export type EnterOperationOutcome =
  /** Nothing was recorded: these look like the same operation, and the person has to say. */
  | { status: 'similar'; similar: SimilarOperation[] }
  | {
      status: 'recorded'
      item: FinanceIntakeItemView
      /** Empty once it is posted. */
      waitsFor: EntryWait[]
      /** The key had been used: this is the item it created then. */
      repeated: boolean
      /** What came this time differs from that item, and the difference is NOT recorded. */
      changed: boolean
    }

const ENTRY_KEY_MAX = 200
const OTHER_KEYS = new Set([
  'kind',
  'entryKey',
  'documentIds',
  'note',
  'sourceRef',
  'confirmSimilar',
])

type ParsedEntry = Omit<EnterOperationInput, OperationField> & { values: OperationValues }

function parseEntry(input: EnterOperationInput): ParsedEntry {
  if (!(FINANCE_INTAKE_KINDS as readonly unknown[]).includes(input?.kind)) {
    throw new FinanceRefusal(
      `Вид операции «${String(input?.kind)}» не вводится. Есть расход, доход, перевод, обмен валюты ` +
        'и взнос; оплата заявки и возврат сотруднику отмечаются на странице заявок (EARS-921/959).',
      { field: 'kind' },
    )
  }
  const values = Object.fromEntries(OPERATION_FIELDS.map((field) => [field, null])) as Record<
    OperationField,
    unknown
  >
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue
    if (key in values) {
      assertFieldOfKind(input.kind, key as OperationField)
      values[key as OperationField] = value
    } else if (!OTHER_KEYS.has(key)) {
      throw new FinanceRefusal(
        key === 'personalFunds'
          ? 'Расход, который сотрудник оплатил сам, подаётся заявкой на странице заявок (EARS-959).'
          : `Поле «${key}» при вводе операции не заполняется.`,
        { field: key },
      )
    }
  }
  const entryKey = typeof input.entryKey === 'string' ? input.entryKey.trim() : ''
  if (entryKey === '' || entryKey.length > ENTRY_KEY_MAX) {
    throw new FinanceRefusal(
      'Ввод не назвал свой ключ: по нему повторная отправка не создаёт вторую операцию (EARS-927).',
      { field: 'entryKey' },
    )
  }
  // What the similar search and the exchange order need too; the rest is judged by
  // `checkOperationValues`.
  const missing = shapeFaults(input.kind, values as GivenValues).find(
    ({ field }) => ['amount', 'currency', 'occurredOn'].includes(field) && values[field] === null,
  )
  if (missing !== undefined) throw new FinanceRefusal(missing.message, { field: missing.field })
  const { kind, documentIds, note, sourceRef, confirmSimilar } = input
  return {
    kind,
    entryKey,
    documentIds,
    note,
    sourceRef,
    confirmSimilar,
    values: values as OperationValues,
  }
}

/**
 * «Новая операция» (EARS-921…928, 930): file it and, where the person holds both roles
 * and a document is there, approve and post it in the same act.
 */
export async function enterOperation(
  actor: FinanceActor,
  input: EnterOperationInput,
): Promise<EnterOperationOutcome> {
  assertMayEnter(actor)
  const entry = parseEntry(input)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    await lockLedgerForPosting(tx)
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`finance:entry-key:${entry.entryKey}`}, 0))`,
    )
    const [known] = await tx
      .select()
      .from(financeIntakeItem)
      .where(eq(financeIntakeItem.entryKey, entry.entryKey))
    if (known !== undefined) {
      const item = intakeItemToView(known)
      const waitsFor = waitsOf(item.status, await hasReadyDocument(tx, item.id))
      const changed = await differsFrom(tx, entry, item)
      return { status: 'recorded', item, waitsFor, repeated: true, changed }
    }

    const memberId = await requireActorMemberId(tx, actor)
    const values = await checkOperationValues(tx, entry.kind, entry.values)
    await assertNotBeforeItsPair(tx, entry.kind, values)
    if (entry.confirmSimilar !== true) {
      const similar = await similarTo(tx, entry.kind, values)
      if (similar.length > 0) return { status: 'similar', similar }
    }

    const filed = await fileEntry(tx, entry, values, memberId)
    await linkDocuments(tx, entry.documentIds ?? [], filed.id, memberId)
    const documented = await hasReadyDocument(tx, filed.id)
    const item =
      documented && holdsFinanceLedgerRole(actor)
        ? await postIntakeItemInTransaction(tx, actor, filed.id, { approveSubmittedEntry: true })
        : filed
    return {
      status: 'recorded',
      item,
      waitsFor: waitsOf(item.status, documented),
      repeated: false,
      changed: false,
    }
  })
}

/**
 * Post an operation that waited (EARS-924/925): one that was approved, or, for a person
 * holding both roles, one still to be approved, in the same act.
 */
export async function postEnteredOperation(
  actor: FinanceActor,
  itemId: number,
): Promise<FinanceIntakeItemView> {
  assertFinanceLedgerAccess(actor)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    await lockLedgerForPosting(tx)
    const item = await lockIntakeItem(tx, itemId)
    if (item.source === 'request') {
      throw new FinanceRefusal(
        `Запись #${itemId} — заявка: её оплата отмечается на странице заявок (EARS-959).`,
      )
    }
    const approve = item.status === 'submitted' && item.source === 'manual'
    if (approve && !holdsFinanceEntryRole(actor)) {
      throw new FinanceRefusal(
        'Согласовать и провести одним действием может тот, у кого обе роли, ' +
          `«${FINANCE_ENTRY_ROLE}» и «${FINANCE_APPROVE_ROLE}». Сначала согласуйте запись ` +
          '(EARS-924).',
      )
    }
    return postIntakeItemInTransaction(tx, actor, itemId, { approveSubmittedEntry: approve })
  })
}

/** The operations that may be the one a form is filled with, before it is sent (EARS-928). */
export async function findSimilarOperations(
  actor: FinanceActor,
  input: Pick<EnterOperationInput, 'kind'> & Partial<OperationValues>,
): Promise<SimilarOperation[]> {
  assertMayEnter(actor)
  const { values, kind } = parseEntry({ ...input, entryKey: 'search' })
  if (!isCalendarDate(values.occurredOn)) return []
  return platformReadTransaction((tx) => similarTo(tx, kind, values))
}

// ── the parts ────────────────────────────────────────────────────────────────

function assertMayEnter(actor: FinanceActor): void {
  if (!holdsFinanceFlowRole(actor)) {
    throw new FinanceAccessRefusal(
      `Операции вводит роль «${FINANCE_ENTRY_ROLE}» (EARS-501/921). У ${actor.email} её нет.`,
    )
  }
  assertFinanceIntakeAccess(actor)
}

/** EARS-930 said before anything is filed: posting would refuse it all the same. */
async function assertNotBeforeItsPair(
  tx: PlatformTx,
  kind: FinanceIntakeKind,
  values: OperationValues,
): Promise<void> {
  const { currency, paidCurrency, occurredOn } = values
  if (paidCurrency === null || (kind !== 'expense' && kind !== 'conversion')) return
  const pair = [{ fromCurrency: paidCurrency, toCurrency: currency }]
  const locks = await lockRealizedFxPools(tx, pair)
  await assertRealizedFxWriteOrder(tx, pair, locks, occurredOn, 'manual')
}

/** Whether a repeated key brought anything but what its item holds: a retry may have been edited. */
async function differsFrom(
  tx: PlatformTx,
  entry: ParsedEntry,
  item: FinanceIntakeItemView,
): Promise<boolean> {
  if (entry.kind !== item.kind || (entry.note?.trim() || null) !== item.note) return true
  if ((entry.sourceRef?.trim() || null) !== item.sourceRef) return true
  const values = normalizeValues(entry.values)
  if (FIELDS_OF_KIND[entry.kind].some((field) => values[field] !== item[field])) return true
  const linked = await tx
    .select({ id: financeDocumentLink.documentId })
    .from(financeDocumentLink)
    .where(eq(financeDocumentLink.intakeItemId, item.id))
  const sent = new Set(entry.documentIds ?? [])
  return linked.length !== sent.size || linked.some(({ id }) => !sent.has(id))
}

async function fileEntry(
  tx: PlatformTx,
  entry: ParsedEntry,
  values: OperationValues & { projectId: number },
  memberId: number,
): Promise<FinanceIntakeItemView> {
  try {
    return await createIntakeItemInTransaction(
      tx,
      {
        ...values,
        source: 'manual',
        kind: entry.kind,
        note: entry.note?.trim() || null,
        sourceRef: entry.sourceRef ?? null,
      },
      memberId,
      { status: 'submitted', entryKey: entry.entryKey },
    )
  } catch (error) {
    if (!(error instanceof FinanceIntakeDuplicate)) throw error
    throw new FinanceRefusal(
      `Эта ссылка уже указана в записи #${error.existing.id}: одна ссылка — одна операция (EARS-504).`,
      { field: 'sourceRef' },
    )
  }
}

async function linkDocuments(
  tx: PlatformTx,
  documentIds: readonly number[],
  itemId: number,
  memberId: number,
): Promise<void> {
  try {
    await linkReadyDocumentsInTransaction(tx, documentIds, itemId, memberId)
  } catch (error) {
    if (!(error instanceof FinanceRefusal)) throw error
    throw new FinanceRefusal(error.message, { field: 'documentIds' })
  }
}

async function hasReadyDocument(tx: PlatformTx, itemId: number): Promise<boolean> {
  const rows = await tx
    .select({ id: financeDocument.id })
    .from(financeDocumentLink)
    .innerJoin(financeDocument, eq(financeDocument.id, financeDocumentLink.documentId))
    .where(
      and(eq(financeDocumentLink.intakeItemId, itemId), eq(financeDocument.storageState, 'ready')),
    )
    .limit(1)
  return rows.length > 0
}

export function waitsOf(status: string, documented: boolean): EntryWait[] {
  if (status !== 'submitted' && status !== 'approved') return []
  return [
    ...(documented ? [] : (['document'] as const)),
    status === 'submitted' ? 'approval' : 'posting',
  ]
}

const SIMILAR_DAYS = 3
const SIMILAR_LIMIT = 10

/**
 * The same kind, account, currency and amount within three days, recorded or waiting,
 * payments of requests included. The amount is compared as the document says it and as
 * the account was charged: a dollar bill a request paid in roubles is usually entered
 * again by the roubles of the bank statement.
 */
async function similarTo(
  tx: PlatformTx,
  kind: FinanceIntakeKind,
  values: OperationValues,
): Promise<SimilarOperation[]> {
  const { occurredOn, accountId, amount, currency, paidAmount, paidCurrency } = values
  const charged =
    kind === 'expense' && paidAmount !== null
      ? { amount: paidAmount, currency: paidCurrency }
      : { amount, currency }
  const sameSum = sql`(
    (i.amount = ${amount}::bigint and i.currency = ${currency})
    or (i.kind = 'expense'
        and coalesce(i.paid_amount, i.amount) = ${charged.amount}::bigint
        and coalesce(i.paid_currency, i.currency) = ${charged.currency}))`
  const result = await tx.execute(sql`
    select i.id, i.operation_id, i.source, i.occurred_on::text as occurred_on,
           i.amount::text as amount, i.currency, i.paid_amount::text as paid_amount,
           i.paid_currency, cp.name as counterparty, i.note
      from core.finance_intake_item i
      left join core.finance_counterparty cp on cp.id = i.counterparty_id
     where i.kind = ${kind}
       and i.account_id = ${accountId}
       and i.occurred_on between ${occurredOn}::date - ${SIMILAR_DAYS}::int
                             and ${occurredOn}::date + ${SIMILAR_DAYS}::int
       and ${sameSum}
       and (i.status in ('submitted', 'approved')
            or (i.status = 'posted' and core.finance_operation_in_force(i.operation_id)))
     order by abs(i.occurred_on - ${occurredOn}::date), i.id desc
     limit ${SIMILAR_LIMIT}`)
  const filed = (result.rows as Record<string, unknown>[]).map((row) => ({
    itemId: Number(row.id),
    operationId: row.operation_id === null ? null : Number(row.operation_id),
    source: String(row.source),
    occurredOn: String(row.occurred_on),
    amount: BigInt(String(row.amount)),
    currency: String(row.currency),
    paidAmount: row.paid_amount === null ? null : BigInt(String(row.paid_amount)),
    paidCurrency: row.paid_currency === null ? null : String(row.paid_currency),
    counterparty: row.counterparty === null ? null : String(row.counterparty),
    note: row.note === null ? null : String(row.note),
  }))
  return [...filed, ...(await similarWithoutItem(tx, kind, values, charged))]
    .sort((a, b) => daysApart(a.occurredOn, occurredOn) - daysApart(b.occurredOn, occurredOn))
    .slice(0, SIMILAR_LIMIT)
}

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

/**
 * The same among the operations recorded without an intake item. Their kind and sums are
 * read from the postings, by the register's own rule (EARS-903/904).
 */
async function similarWithoutItem(
  tx: PlatformTx,
  kind: FinanceIntakeKind,
  { occurredOn, accountId, amount, currency }: OperationValues,
  charged: { amount: bigint; currency: string | null },
): Promise<SimilarOperation[]> {
  const candidates = await tx.execute(sql`
    select o.id from core.finance_operation o
     where o.reverses is null
       and o.occurred_on between ${occurredOn}::date - ${SIMILAR_DAYS}::int
                             and ${occurredOn}::date + ${SIMILAR_DAYS}::int
       and exists (select 1 from core.finance_posting p
                    where p.operation_id = o.id and p.account_id = ${accountId})
       and not exists (select 1 from core.finance_intake_operation io where io.operation_id = o.id)
       and core.finance_operation_in_force(o.id)
     order by o.id desc`)
  const found: SimilarOperation[] = []
  for (const { id } of candidates.rows as { id: number }[]) {
    const kinds = await tx.execute(sql`
      with recursive ${operationFacts(occurredOn, Number(id))}
      select kind from ops where id = ${id}`)
    const itsKind = (kinds.rows[0] as { kind: RegisterKind }).kind
    if (itsKind !== kind) continue
    const facts = (await rowFacts(tx, new Map([[Number(id), itsKind]]))).get(Number(id))
    // The money leaves the account first named, or reaches it.
    const comesIn = kind === 'income' || kind === 'contribution'
    const side = facts?.accounts.find(
      (one) => one.accountId === accountId && one.amount > 0n === comesIn,
    )
    if (facts === undefined || side === undefined) continue
    const fee = facts.fee?.currency === side.currency ? facts.fee.amount : 0n
    const moved = comesIn ? side.amount + fee : -side.amount - fee
    const { document } = facts
    const same =
      (moved === charged.amount && side.currency === charged.currency) ||
      (document?.amount === amount && document.currency === currency)
    if (!same) continue
    const arrived =
      kind === 'conversion' ? facts.accounts.find((one) => one.accountId !== accountId) : undefined
    const paid = document !== null ? { amount: moved, currency: side.currency } : (arrived ?? null)
    found.push({
      itemId: null,
      operationId: Number(id),
      source: facts.source,
      occurredOn: facts.occurredOn,
      amount: document?.amount ?? moved,
      currency: document?.currency ?? side.currency,
      paidAmount: paid?.amount ?? null,
      paidCurrency: paid?.currency ?? null,
      counterparty: null,
      note: null,
    })
  }
  return found
}
