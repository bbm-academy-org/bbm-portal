import { deleteBudgetDraft, getBudgetBoard, saveBudgetDraft } from '@/lib/finance'

import { financeRequestActor, jsonResponse } from '../../requests/request-utils'
import { toWire } from '../budget-contract'
import { budgetApiError, budgetIdOf, budgetNotFound } from '../budget-utils'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

/** `GET /p/finance/api/budgets/<id>` — everything the page of it shows (EARS-1041, 1044). */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  const id = budgetIdOf((await params).id)
  if (id === null) return budgetNotFound()
  try {
    const board = await getBudgetBoard(gate.actor, id)
    return board === null ? budgetNotFound() : jsonResponse(toWire(board))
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
