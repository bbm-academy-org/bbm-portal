import { castBudgetVotes, type BudgetBallotInput } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, ROUND_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/rounds/<roundId>/votes` — `{ whole?, answers?, endingAccepted? }` (EARS-1018, 1019). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roundId: string }> },
): Promise<Response> {
  return budgetCall((await params).roundId, ROUND_MISSING, async (actor, id) =>
    asRound(castBudgetVotes(actor, id, (await bodyOf(request)) as BudgetBallotInput)),
  )
}
