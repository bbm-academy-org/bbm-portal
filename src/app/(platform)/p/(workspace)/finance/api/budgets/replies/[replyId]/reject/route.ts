import { rejectReply } from '@/lib/finance'

import { asRound, budgetCall, REPLY_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/replies/<replyId>/reject` — «Ответ не снимает возражение» (EARS-1027). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ replyId: string }> },
): Promise<Response> {
  return budgetCall((await params).replyId, REPLY_MISSING, (actor, id) =>
    asRound(rejectReply(actor, id)),
  )
}
