import { checkObjectionReply } from '@/lib/finance'

import { budgetCall, OBJECTION_MISSING } from '../../../../budget-utils'

/** `POST /p/finance/api/budgets/objections/<voteId>/replies/check` — the articles a reply would make pass at once; writes nothing (EARS-1029). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ voteId: string }> },
): Promise<Response> {
  return budgetCall((await params).voteId, OBJECTION_MISSING, checkObjectionReply)
}
