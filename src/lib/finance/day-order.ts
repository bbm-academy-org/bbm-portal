/**
 * The place of an operation among those of its day — spec 736 EARS-947 (issue #389).
 *
 * Every reading and guard that takes operations in order takes them by this one: the
 * budget replay, current money, the exchange result of the next conversion, the
 * currency-pair guards, the register. A corrected operation stands where the first
 * operation of its chain of corrections stood; every other one where its number puts it.
 */
import { sql, type SQL } from 'drizzle-orm'

export type DayPlaced = {
  operationId: number
  /** `YYYY-MM-DD`. */
  occurredOn: string
  /** `finance_operation.day_order_of`; absent or null where the operation corrects nothing. */
  dayOrderOf?: number | null
}

export const dayPlaceOf = (operation: DayPlaced): number =>
  operation.dayOrderOf ?? operation.operationId

/** By day, then by place; the number tells apart the two that share a place. */
export function compareDayPlaces(a: DayPlaced, b: DayPlaced): number {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? -1 : 1
  return dayPlaceOf(a) - dayPlaceOf(b) || a.operationId - b.operationId
}

/** `dayPlaceOf` of the `finance_operation` row that `alias` names. */
export const dayPlaceSql = (alias: string): SQL =>
  sql.raw(`coalesce(${alias}.day_order_of, ${alias}.id)`)
