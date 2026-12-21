import { checkBudgetVotes, type BudgetBallotInput } from '@/lib/finance'

import { bodyOf, budgetCall, ROUND_MISSING } from '../../../../budget-utils'

/** `POST /p/finance/api/budgets/rounds/<roundId>/votes/check` — what that ballot would do; writes nothing (EARS-1029). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roundId: string }> },
): Promise<Response> {
  return budgetCall((await params).roundId, ROUND_MISSING, async (actor, id) =>
    checkBudgetVotes(actor, id, (await bodyOf(request)) as BudgetBallotInput),
  )
}
