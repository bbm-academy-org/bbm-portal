import type { z } from 'zod'

import {
  FinanceAccessRefusal,
  FinanceLedgerCheckRefusal,
  FinanceRefusal,
  type FinanceActor,
  type FinanceIntakeItemView,
  type OperationChanges,
} from '@/lib/finance'

import { budgetIdOf } from '../budgets/budget-utils'
import {
  financeRequestActor,
  jsonResponse,
  resolveRequestCounterpartyId,
} from '../requests/request-utils'
import type { ItemStatusBody, OperationFieldsBody, RefusalBody } from './operation-contract'

const refused = (
  status: number,
  message: string,
  field: string | null = null,
  breach: RefusalBody['breach'] = null,
): Response => jsonResponse({ message, field, breach } satisfies RefusalBody, status)

/** Nothing stands at this address. */
class Missing extends Error {}
export const missing = (what: string): Error => new Missing(`${what} не существует.`)

/**
 * One act of whoever is signed in. Whether they may, and whether the values are right, the
 * module decides; its refusal goes back whole, with the field it names (spec 736 EARS-931).
 */
export async function operationCall(
  run: (actor: FinanceActor) => Promise<unknown>,
): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  try {
    return jsonResponse(await run(gate.actor))
  } catch (cause) {
    if (cause instanceof Missing) return refused(404, cause.message)
    if (cause instanceof FinanceAccessRefusal) return refused(403, cause.message)
    if (cause instanceof FinanceLedgerCheckRefusal) {
      return refused(422, cause.message, null, cause.breach)
    }
    if (cause instanceof FinanceRefusal) return refused(422, cause.message, cause.field)
    throw cause
  }
}

export const itemStatusOf = (item: FinanceIntakeItemView): ItemStatusBody =>
  item.closedByReversal ? 'reversed' : item.status

/** A body or a segment the screens never send. */
export function malformed(): FinanceRefusal {
  return new FinanceRefusal('Запрос не прочитан. Обновите страницу и повторите.')
}

export async function readBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T>> {
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) throw malformed()
  return parsed.data
}

export function idOf(segment: string): number {
  const id = budgetIdOf(segment)
  if (id === null) throw malformed()
  return id
}

const minor = (value: string | null) => (value === null ? null : BigInt(value))

/** The fields in the module's types, with a payee typed by name found or added. */
export async function operationFields(
  actor: FinanceActor,
  body: OperationFieldsBody,
  counterpartyName: string | undefined,
): Promise<OperationChanges> {
  const { amount, paidAmount, feeAmount, ...rest } = body
  return {
    ...rest,
    ...(amount === undefined ? {} : { amount: minor(amount) }),
    ...(paidAmount === undefined ? {} : { paidAmount: minor(paidAmount) }),
    ...(feeAmount === undefined ? {} : { feeAmount: minor(feeAmount) }),
    ...(counterpartyName === undefined
      ? {}
      : { counterpartyId: await resolveRequestCounterpartyId(actor, { counterpartyName }) }),
    // An empty field is the module's to refuse, by its name.
  } as OperationChanges
}
