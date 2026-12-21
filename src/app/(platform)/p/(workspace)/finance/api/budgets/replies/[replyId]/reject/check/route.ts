import { checkReplyRejection } from '@/lib/finance'

import { budgetCall, REPLY_MISSING } from '../../../../budget-utils'

/** `POST /p/finance/api/budgets/replies/<replyId>/reject/check` — whether that would end the vote; writes nothing (EARS-1029). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ replyId: string }> },
): Promise<Response> {
  return budgetCall((await params).replyId, REPLY_MISSING, checkReplyRejection)
}
