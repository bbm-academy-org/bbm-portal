import { appointBudgetAuthor } from '@/lib/finance'

import { financeRequestActor, jsonResponse } from '../../../requests/request-utils'
import { toWire } from '../../budget-contract'
import { budgetApiError, budgetIdOf, budgetNotFound } from '../../budget-utils'

/** `PUT /p/finance/api/budgets/<id>/author` — `{ memberId }`, by `platform-admin` (EARS-1042). */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  const id = budgetIdOf((await params).id)
  if (id === null) return budgetNotFound()
  try {
    const body = (await request.json().catch(() => null)) as { memberId?: unknown } | null
    // The module checks the number and refuses anything else in words.
    const budget = await appointBudgetAuthor(gate.actor, id, body?.memberId as number)
    return jsonResponse(toWire({ budget }))
  } catch (cause) {
    return budgetApiError(cause)
  }
}
