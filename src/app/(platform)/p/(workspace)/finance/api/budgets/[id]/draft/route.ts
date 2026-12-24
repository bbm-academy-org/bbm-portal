import { startBudgetOver } from '@/lib/finance'

import { budgetCall, BUDGET_MISSING } from '../../budget-utils'

/** `POST /p/finance/api/budgets/<id>/draft` — a new draft after a vote cancelled with nothing in force, by the author (EARS-1004). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return budgetCall(
    (await params).id,
    BUDGET_MISSING,
    async (actor, id) => ({ budget: await startBudgetOver(actor, id) }),
    201,
  )
}
