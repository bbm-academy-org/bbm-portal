import type { BudgetRoundView, FinanceActor } from '@/lib/finance'

import {
  financeRequestActor,
  jsonResponse,
  requestApiError,
  textResponse,
} from '../requests/request-utils'
import { toWire } from './budget-contract'

/** The largest id a budget can have: beyond it the database would fail, not miss. */
const MAX_ID = 2_147_483_647

export function budgetIdOf(segment: string): number | null {
  const id = /^\d+$/.test(segment) ? Number(segment) : 0
  return id > 0 && id <= MAX_ID ? id : null
}

export const BUDGET_MISSING = 'Бюджет не найден.'
export const budgetNotFound = () => textResponse(404, BUDGET_MISSING)

/**
 * The refusals of the module in its own words. A 409 is one the person can settle on the
 * spot, and no address has two of them: on a draft it is a newer version, so what was typed
 * is kept and a reload offered (spec 746 EARS-1011); on votes it is an answer, or a word
 * on an objection, that would end the round, so it is sent again once confirmed (EARS-1029).
 */
const CONFLICTS = ['FinanceStaleDraftRefusal', 'FinanceRoundEndingRefusal']

export function budgetApiError(cause: unknown): Response {
  if (cause instanceof Error && CONFLICTS.includes(cause.name)) {
    return textResponse(409, cause.message)
  }
  return requestApiError(cause)
}

/** A question or an act of whoever is signed in, on the thing the segment numbers. */
export async function budgetCall<T>(
  segment: string,
  missing: string,
  run: (actor: FinanceActor, id: number) => Promise<T>,
  status = 200,
): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  const id = budgetIdOf(segment)
  if (id === null) return textResponse(404, missing)
  try {
    return jsonResponse(toWire(await run(gate.actor, id)), status)
  } catch (cause) {
    return budgetApiError(cause)
  }
}

/** The answer of every act on a round. */
export const asRound = async (round: Promise<BudgetRoundView>) => ({ round: await round })

/** The body as sent; the module refuses in words whatever is not in it. */
export async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
}

export const ROUND_MISSING = 'Голосование не найдено.'
export const OBJECTION_MISSING = 'Возражение не найдено.'
export const REPLY_MISSING = 'Ответ автора не найден.'
