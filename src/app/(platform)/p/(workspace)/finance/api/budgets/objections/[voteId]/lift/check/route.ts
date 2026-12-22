import { checkObjectionLift } from '@/lib/finance'

import { budgetCall, OBJECTION_MISSING } from '../../../../budget-utils'

/** `POST /p/finance/api/budgets/objections/<voteId>/lift/check` — the articles that would pass with it; writes nothing (EARS-1029). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ voteId: string }> },
): Promise<Response> {
  return budgetCall((await params).voteId, OBJECTION_MISSING, checkObjectionLift)
}
