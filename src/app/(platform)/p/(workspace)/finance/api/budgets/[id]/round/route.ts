import { openBudgetRound, type OpenBudgetRoundInput } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, BUDGET_MISSING } from '../../budget-utils'

/** `POST /p/finance/api/budgets/<id>/round` — `{ version, deadlineOn? }`, by the author (EARS-1015). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return budgetCall(
    (await params).id,
    BUDGET_MISSING,
    async (actor, id) =>
      asRound(openBudgetRound(actor, id, (await bodyOf(request)) as OpenBudgetRoundInput)),
    201,
  )
}
