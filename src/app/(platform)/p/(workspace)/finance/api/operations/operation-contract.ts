import { z } from 'zod'

import type { EntryWait, FinanceIntakeStatus, LedgerBreach } from '@/lib/finance'
import { REGISTER_ENTRY_KINDS } from '@/lib/finance/register/address'

/**
 * What the screens of an operation send and are answered with — spec 736 §B/§C (issue
 * #389). Only the types of the fields are read here: a sum travels as minor units in a
 * string. What the values may be is the finance module's to say, and it says it in words.
 */
export const OPERATIONS_API = '/p/finance/api/operations'

/** The largest id a row can have: beyond it the database would fail, not miss. */
const positiveId = z.number().int().positive().max(2_147_483_647)
const id = positiveId.nullable()
const sum = z.string().regex(/^\d{1,18}$/)
const code = z.string().max(12).nullable()

/** The fields of an operation; one left out is not touched, and null is an empty one. */
export const operationFieldsSchema = z
  .object({
    occurredOn: z.string().max(10).nullable(),
    accountId: id,
    counterAccountId: id,
    amount: sum.nullable(),
    currency: code,
    paidAmount: sum.nullable(),
    paidCurrency: code,
    feeAmount: sum.nullable(),
    feeCurrency: code,
    purposeId: id,
    projectId: id,
    productId: id,
    counterpartyId: id,
    memberId: id,
  })
  .partial()
  .strict()
export type OperationFieldsBody = z.infer<typeof operationFieldsSchema>

/** A payee typed in, not picked: it joins the directory with the operation (EARS-971). */
const counterpartyName = z.string().trim().min(1).max(200).optional()
const reason = z.string().max(2_000)

export const enterOperationSchema = z
  .object({
    kind: z.enum(REGISTER_ENTRY_KINDS),
    entryKey: z.string().max(200),
    values: operationFieldsSchema,
    counterpartyName,
    documentIds: z.array(positiveId).max(20),
    note: z.string().max(4_000).nullable(),
    confirmSimilar: z.boolean(),
  })
  .strict()
export type EnterOperationBody = z.infer<typeof enterOperationSchema>

export const operationActSchema = z.discriminatedUnion('act', [
  z
    .object({
      act: z.literal('correct'),
      reason,
      changes: operationFieldsSchema,
      counterpartyName,
    })
    .strict(),
  z.object({ act: z.literal('cancel'), reason }).strict(),
  z.object({ act: z.literal('close'), reason }).strict(),
])
export type OperationActBody = z.infer<typeof operationActSchema>

export const waitingActSchema = z.discriminatedUnion('act', [
  z.object({ act: z.literal('approve') }).strict(),
  z.object({ act: z.literal('post') }).strict(),
  z.object({ act: z.literal('refuse'), reason }).strict(),
])
export type WaitingActBody = z.infer<typeof waitingActSchema>

export type SimilarBody = {
  itemId: number | null
  operationId: number | null
  source: string
  occurredOn: string
  amount: string
  currency: string
  paidAmount: string | null
  paidCurrency: string | null
  counterparty: string | null
  note: string | null
}

/** `reversed`: closed because its operation was, which is never to read as refused (EARS-944). */
export type ItemStatusBody = FinanceIntakeStatus | 'reversed'
/** The recorded facts a person compares the form with. */
export type RecordBody = {
  occurredOn: string | null
  amount: string
  currency: string
  /** What an exchange brought, or what a bill in another currency took from the account. */
  paidAmount: string | null
  paidCurrency: string | null
}

export type EnteredBody =
  | { status: 'similar'; similar: SimilarBody[] }
  | {
      status: 'recorded'
      itemId: number
      /** What the record is by now: a repeated key may find it refused or cancelled. */
      itemStatus: ItemStatusBody
      record: RecordBody
      operationId: number | null
      waitsFor: EntryWait[]
      repeated: boolean
      /** The key was used, and what came now is not what it had recorded. */
      changed: boolean
    }

/** What became of an operation: read again where the answer to an act was lost. */
export type OperationStateBody = {
  reversed: boolean
  replacedBy: number | null
  /** The replacement is this reader's own, and not a colleague's of the same time. */
  byReader: boolean
  closed: boolean
}

/** What became of a waiting item, and the files it has: read again for the same reason. */
export type WaitingStateBody = {
  status: ItemStatusBody
  operationId: number | null
  documents: { id: number; name: string; size: number; kind: string }[]
}

export type LastOperationBody = {
  operationId: number
  occurredOn: string
  values: {
    accountId: number | null
    purposeId: number | null
    projectId: number | null
    productId: number | null
  }
} | null

/** A refusal of the module: its words, the field at fault, and what the act would break. */
export type RefusalBody = {
  message: string
  field: string | null
  breach: LedgerBreach | null
}
