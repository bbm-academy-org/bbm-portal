/**
 * A recorded operation read along its reversal chain (spec 338 EARS-314/315).
 *
 * «In force» is a property of the whole chain, not of one `reverses` row: a
 * reversal may itself be reversed. The pairing rule stays in `activeOperations`
 * (EARS-325); this file only feeds it the chain.
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

import { activeOperations } from './current-money'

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
