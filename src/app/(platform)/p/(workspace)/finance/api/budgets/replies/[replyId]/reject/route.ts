import { rejectReply } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, REPLY_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/replies/<replyId>/reject` — `{ endingAccepted? }`: «Ответ не снимает возражение» (EARS-1027). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ replyId: string }> },
): Promise<Response> {
  return budgetCall((await params).replyId, REPLY_MISSING, async (actor, id) =>
    asRound(rejectReply(actor, id, await bodyOf(request))),
  )
}
