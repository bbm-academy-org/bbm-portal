import { checkOpenAmount, type CheckOpenAmountInput } from '@/lib/finance'

import { bodyOf, budgetCall, ROUND_MISSING } from '../../../../budget-utils'

/** `POST /p/finance/api/budgets/rounds/<roundId>/amounts/check` — `{ lineId, amount? }`: what is free, the term and what would be refused; writes nothing (EARS-1022). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ roundId: string }> },
): Promise<Response> {
  return budgetCall((await params).roundId, ROUND_MISSING, async (actor, id) =>
    checkOpenAmount(actor, id, (await bodyOf(request)) as CheckOpenAmountInput),
  )
}
