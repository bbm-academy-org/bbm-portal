import { requestApiError, textResponse } from '../requests/request-utils'

/** The largest id a budget can have: beyond it the database would fail, not miss. */
const MAX_ID = 2_147_483_647

export function budgetIdOf(segment: string): number | null {
  const id = /^\d+$/.test(segment) ? Number(segment) : 0
  return id > 0 && id <= MAX_ID ? id : null
}

export const budgetNotFound = () => textResponse(404, 'Бюджет не найден.')

/**
 * The refusals of the module in its own words. A stale draft is the only 409 here, so
 * the board knows when to keep what was typed and offer to reload (spec 746 EARS-1011).
 */
export function budgetApiError(cause: unknown): Response {
  if (cause instanceof Error && cause.name === 'FinanceStaleDraftRefusal') {
    return textResponse(409, cause.message)
  }
  return requestApiError(cause)
}
