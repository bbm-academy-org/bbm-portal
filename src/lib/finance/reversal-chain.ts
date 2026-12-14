/**
 * A recorded operation read along its reversal chain (spec 338 EARS-314/315).
 *
 * «In force» is a property of the whole chain, not of one `reverses` row: a
 * reversal may itself be reversed. The pairing rule stays in `activeOperations`
 * (EARS-325); this file only feeds it the chain.
 */
import { eq, sql } from 'drizzle-orm'

import { financeIntakeItem } from '@/lib/platform/db/schema/finance/finance-intake-item'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { activeOperations } from './current-money'
import { reversalChain } from './fx-pool-locks'

/** The reversal that keeps this root operation out of force; null while it is in force. */
export async function standingReversalOf(
  tx: PlatformTx,
  rootOperationId: number,
): Promise<number | null> {
  const result = await tx.execute(sql`
    with recursive chain as (
      select o.id, o.occurred_on, o.reverses, 0 as depth
        from core.finance_operation o
       where o.id = ${rootOperationId}
      union all
      select child.id, child.occurred_on, child.reverses, chain.depth + 1
        from chain
        join core.finance_operation child on child.reverses = chain.id
    )
    select id, occurred_on::text as occurred_on, reverses from chain order by depth
  `)
  const chain = (result.rows as { id: number; occurred_on: string; reverses: number | null }[]).map(
    (row) => ({
      operationId: Number(row.id),
      occurredOn: row.occurred_on,
      reverses: row.reverses === null ? null : Number(row.reverses),
    }),
  )
  const inForce = activeOperations(chain).some(
    (operation) => operation.operationId === rootOperationId,
  )
  return inForce ? null : chain[chain.length - 1].operationId
}

/**
 * Lock the intake item that recorded the operation at the root of this chain,
 * if one did. A reimbursement holds the same row while it decides whether the
 * debt is in force, so a reversal of that debt and its repayment serialise here.
 *
 * Call it BEFORE any FX lock: every intake act locks its item first and the
 * currency pairs after, and the opposite order would deadlock against them.
 * Reading the root unlocked is safe — `reverses` is never updated (EARS-313).
 */
export async function lockReversalRootIntakeItem(
  tx: PlatformTx,
  operationId: number,
): Promise<void> {
  const { root } = await reversalChain(tx, operationId)
  await tx
    .select({ id: financeIntakeItem.id })
    .from(financeIntakeItem)
    .where(eq(financeIntakeItem.operationId, root.id))
    .for('update')
}
