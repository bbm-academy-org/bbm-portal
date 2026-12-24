import { changeOpenAmount, type ChangeOpenAmountInput } from '@/lib/finance'

import { asRound, bodyOf, budgetCall, ROUND_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/rounds/<roundId>/amounts` — `{ lineId, amount, reason }`, by the author; zero takes the article out (EARS-1022). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roundId: string }> },
): Promise<Response> {
  return budgetCall(
    (await params).roundId,
    ROUND_MISSING,
    async (actor, id) =>
      asRound(changeOpenAmount(actor, id, (await bodyOf(request)) as ChangeOpenAmountInput)),
    201,
  )
}
