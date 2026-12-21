import { liftObjection } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, OBJECTION_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/objections/<voteId>/lift` — `{ endingAccepted? }`: «Снимаю возражение», by the objector (EARS-1027). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ voteId: string }> },
): Promise<Response> {
  return budgetCall((await params).voteId, OBJECTION_MISSING, async (actor, id) =>
    asRound(liftObjection(actor, id, await bodyOf(request))),
  )
}
