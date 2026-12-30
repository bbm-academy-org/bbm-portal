/**
 * The lock of the whole ledger — spec 736, Data model (issue #389).
 *
 * Every posting takes it shared, a correction or a cancellation exclusive, so the check
 * of EARS-948 compares two states of a ledger nobody else is writing.
 *
 * It is ALWAYS the first lock of its transaction. A posting that locked an intake item
 * before asking for it would wait for a correction that waits for that same item.
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

const KEY = sql`hashtextextended('finance:ledger', 0)`

/** Also taken by archiving and restoring an account: the check reads which are archived. */
export async function lockLedgerForPosting(tx: PlatformTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${KEY})`)
}

export async function lockLedgerForCorrection(tx: PlatformTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${KEY})`)
}
