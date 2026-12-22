import { withdrawBudgetRound } from '@/lib/finance'

import { asRound, budgetCall, ROUND_MISSING } from '../../../budget-utils'

/** `POST /p/finance/api/budgets/rounds/<roundId>/withdraw` — by the author while something is open, by an administrator once the usual term has run (EARS-1021). */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ roundId: string }> },
): Promise<Response> {
  return budgetCall((await params).roundId, ROUND_MISSING, (actor, id) =>
    asRound(withdrawBudgetRound(actor, id)),
  )
}
