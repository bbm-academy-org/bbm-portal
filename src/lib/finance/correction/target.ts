/**
 * What may be done with one operation — spec 736 EARS-941, 944, 951, 956 (issue #389).
 *
 * The card shows it and the acts refuse by it, from the same facts.
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

import { FinanceRefusal } from '../core/errors'

/** EARS-956, until #742: the words the card and both refusals say. */
export const REQUEST_ACTS_NONE =
  'Оплату заявки и возврат сотруднику пока нельзя ни исправить, ни сторнировать: такого действия ' +
  'в портале нет.'

export type OperationTarget = {
  operationId: number
  occurredOn: string
  reverses: number | null
  /** The reversal of this very operation, if there is one. */
  reversedBy: number | null
  inForce: boolean
  dayOrderOf: number | null
  /** The intake item that produced the operation at the root of its reversal chain. */
  item: { id: number; status: string; standsForThis: boolean } | null
  /** It pays a request or reimburses a member (EARS-956). */
  boundary: boolean
}

export async function findOperationTarget(
  tx: PlatformTx,
  operationId: number,
): Promise<OperationTarget | null> {
  const result = await tx.execute(sql`
    with recursive up as (
      select id, reverses from core.finance_operation where id = ${operationId}
      union all
      select o.id, o.reverses from up join core.finance_operation o on o.id = up.reverses
    )
    select o.id, o.occurred_on::text as occurred_on, o.reverses, o.day_order_of,
           (select r.id from core.finance_operation r where r.reverses = o.id) as reversed_by,
           core.finance_operation_in_force(o.id) as in_force,
           i.id as item_id, i.status, i.operation_id = o.id as stands_for_this,
           coalesce(i.source = 'request', false) or exists (
             select 1 from core.finance_posting p
               join core.finance_account a on a.id = p.account_id
              where p.operation_id = root.id and a.kind = 'liability' and p.amount > 0
           ) as boundary
      from core.finance_operation o
      join up root on root.reverses is null
      left join core.finance_intake_operation io on io.operation_id = root.id
      left join core.finance_intake_item i on i.id = io.intake_item_id
     where o.id = ${operationId}
  `)
  const row = result.rows[0] as Record<string, unknown> | undefined
  if (row === undefined) return null
  const nullable = (value: unknown) => (value === null ? null : Number(value))
  return {
    operationId: Number(row.id),
    occurredOn: String(row.occurred_on),
    reverses: nullable(row.reverses),
    reversedBy: nullable(row.reversed_by),
    inForce: row.in_force === true,
    dayOrderOf: nullable(row.day_order_of),
    item:
      row.item_id === null
        ? null
        : {
            id: Number(row.item_id),
            status: String(row.status),
            standsForThis: row.stands_for_this === true,
          },
    boundary: row.boundary === true,
  }
}

export async function requireOperationTarget(
  tx: PlatformTx,
  operationId: number,
): Promise<OperationTarget> {
  const target = await findOperationTarget(tx, operationId)
  if (target === null) {
    throw new FinanceRefusal(`Операции #${operationId} нет в леджере.`, { field: 'operationId' })
  }
  return target
}

export type OperationActs = {
  /** «Исправить»: the money moved, something was recorded wrongly. */
  correct: boolean
  /** «Сторнировать»: it did not happen, or was entered twice. */
  cancel: boolean
  /** Its operation was reversed before cancelling closed the item: only the closing is left (EARS-944). */
  close: boolean
  /** Why neither act is offered, where that has to be said (EARS-956). */
  unavailable: string | null
}

export const NO_ACTS: OperationActs = {
  correct: false,
  cancel: false,
  close: false,
  unavailable: null,
}

/** The acts for a holder of `finance-approve`; nobody else is offered any. */
export function actsOf(target: OperationTarget): OperationActs {
  if (target.boundary) return { ...NO_ACTS, unavailable: REQUEST_ACTS_NONE }
  if (target.reverses !== null) return NO_ACTS
  if (target.reversedBy !== null) {
    const { item } = target
    const open = item !== null && item.status === 'posted' && item.standsForThis
    return { ...NO_ACTS, close: open && !target.inForce }
  }
  // Without an intake item there is nowhere to keep a payee, so such an operation is
  // cancelled and entered again.
  return { ...NO_ACTS, correct: target.item !== null, cancel: true }
}
