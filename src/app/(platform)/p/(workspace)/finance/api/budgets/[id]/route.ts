import {
  deleteBudgetDraft,
  getBudgetSpending,
  getVotedBudget,
  saveBudgetDraft,
} from '@/lib/finance'

import { financeRequestActor, jsonResponse } from '../../requests/request-utils'
import { toWire } from '../budget-contract'
import { budgetApiError, budgetIdOf, budgetNotFound } from '../budget-utils'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

/** `GET /p/finance/api/budgets/<id>` — the budget, its draft and its spending (EARS-1012, 1044). */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  const id = budgetIdOf((await params).id)
  if (id === null) return budgetNotFound()
  try {
    const budget = await getVotedBudget(gate.actor, id)
    const spending = budget === null ? null : await getBudgetSpending(gate.actor, id)
    if (budget === null || spending === null) return budgetNotFound()
    return jsonResponse(toWire({ budget, spending }))
  } catch (cause) {
    return budgetApiError(cause)
  }
}

/** `PUT /p/finance/api/budgets/<id>` — save the whole draft over the version it was opened from. */
export async function PUT(request: Request, { params }: Context): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  const id = budgetIdOf((await params).id)
  if (id === null) return budgetNotFound()
  try {
    const draft = await request.json().catch(() => ({}))
    return jsonResponse(toWire({ budget: await saveBudgetDraft(gate.actor, id, draft) }))
  } catch (cause) {
    return budgetApiError(cause)
  }
}

/** `DELETE /p/finance/api/budgets/<id>` — a draft that never opened a round (EARS-1042). */
export async function DELETE(_request: Request, { params }: Context): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  const id = budgetIdOf((await params).id)
  if (id === null) return budgetNotFound()
  try {
    await deleteBudgetDraft(gate.actor, id)
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
  } catch (cause) {
    return budgetApiError(cause)
  }
}
