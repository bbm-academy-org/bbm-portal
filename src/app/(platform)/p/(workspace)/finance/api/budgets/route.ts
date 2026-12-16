import { createVotedBudget, listVotedBudgets } from '@/lib/finance'

import { financeRequestActor, jsonResponse } from '../requests/request-utils'
import { toWire } from './budget-contract'
import { budgetApiError } from './budget-utils'

export const dynamic = 'force-dynamic'

/** `GET /p/finance/api/budgets` — every budget approved by vote (spec 746 EARS-1044). */
export async function GET(): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  try {
    return jsonResponse(toWire({ budgets: await listVotedBudgets(gate.actor) }))
  } catch (cause) {
    return budgetApiError(cause)
  }
}

/** `POST /p/finance/api/budgets` — create one with an empty draft (spec 746 EARS-1042). */
export async function POST(request: Request): Promise<Response> {
  const gate = await financeRequestActor()
  if (gate.refusal !== null) return gate.refusal
  try {
    const budget = await createVotedBudget(gate.actor, await request.json().catch(() => ({})))
    return jsonResponse(toWire({ budget }), 201)
  } catch (cause) {
    return budgetApiError(cause)
  }
}
