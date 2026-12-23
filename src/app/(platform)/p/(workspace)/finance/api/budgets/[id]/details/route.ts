import { changeBudgetDetails, type BudgetDetailsInput } from '@/lib/finance'

import { bodyOf, budgetCall, BUDGET_MISSING } from '../../budget-utils'

/** `PUT /p/finance/api/budgets/<id>/details` — `{ version, name, projectId, startsOn, endsOn, currency }`, by the author while there is a draft (EARS-1004). */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return budgetCall((await params).id, BUDGET_MISSING, async (actor, id) => ({
    budget: await changeBudgetDetails(actor, id, (await bodyOf(request)) as BudgetDetailsInput),
  }))
}
