import { replyToObjection } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, OBJECTION_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/objections/<voteId>/replies` — `{ body }`, by the author (EARS-1027). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ voteId: string }> },
): Promise<Response> {
  return budgetCall(
    (await params).voteId,
    OBJECTION_MISSING,
    async (actor, id) =>
      asRound(replyToObjection(actor, id, (await bodyOf(request)).body as string)),
    201,
  )
}
