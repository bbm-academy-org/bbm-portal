/**
 * The reversal itself — сторно (spec 338 EARS-314, as amended by spec 736 EARS-947).
 *
 * The mirror is EXACT: same accounts, currencies, project, category, product, member and
 * conversion step, amounts negated, and the same day. So the pair is zero in every cut,
 * a month included, whenever it was made. The step link is copied, never re-created: a
 * conversion and its reversal name the same steps, and no rate is restated (EARS-319).
 */
import { asc, eq } from 'drizzle-orm'

import { financeOperation } from '@/lib/platform/db/schema/finance/finance-operation'
import { financePosting } from '@/lib/platform/db/schema/finance/finance-posting'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { insertOperation, type RecordedOperation } from '../operations'

/** Module-private: `./acts.ts` has decided that this operation may be reversed. */
export async function insertReversal(
  tx: PlatformTx,
  operationId: number,
  reason: string,
): Promise<RecordedOperation> {
  const [original] = await tx
    .select()
    .from(financeOperation)
    .where(eq(financeOperation.id, operationId))
  const postings = await tx
    .select()
    .from(financePosting)
    .where(eq(financePosting.operationId, operationId))
    .orderBy(asc(financePosting.id))
  return insertOperation(tx, {
    occurredOn: original.occurredOn,
    source: 'reversal',
    purposeId: original.purposeId,
    sourceRef: original.sourceRef,
    backdated: original.backdated,
    reverses: operationId,
    reason,
    postings: postings.map((posting) => ({
      accountId: posting.accountId,
      amount: -posting.amount,
      currency: posting.currency,
      projectId: posting.projectId,
      categoryId: posting.categoryId,
      productId: posting.productId,
      memberId: posting.memberId,
      conversionStepId: posting.conversionStepId,
    })),
  })
}
