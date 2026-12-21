import { moveRoundDeadline } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, ROUND_MISSING } from '../../../budget-utils'

/** `PUT /p/finance/api/budgets/rounds/<roundId>/deadline` — `{ deadlineOn }`, a later day (EARS-1017). */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ roundId: string }> },
): Promise<Response> {
  return budgetCall((await params).roundId, ROUND_MISSING, async (actor, id) =>
    asRound(moveRoundDeadline(actor, id, (await bodyOf(request)).deadlineOn as string)),
  )
}
