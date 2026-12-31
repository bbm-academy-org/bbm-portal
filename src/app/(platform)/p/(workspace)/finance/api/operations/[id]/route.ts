import { getOperationCard } from '@/lib/finance'
import { findMemberByEmail } from '@/lib/member'

import { budgetIdOf } from '../../budgets/budget-utils'
import type { OperationStateBody } from '../operation-contract'
import { missing, operationCall } from '../operation-utils'

export const dynamic = 'force-dynamic'

/** What became of an operation: read again where the answer to an act was lost. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return operationCall(async (actor): Promise<OperationStateBody> => {
    const { id: segment } = await params
    const id = budgetIdOf(segment)
    const card = id === null ? null : await getOperationCard(actor, id)
    if (card === null) throw missing(`Операции № ${segment}`)
    const replacement = card.history.find(({ replaces }) => replaces === id) ?? null
    const reader = replacement === null ? null : await findMemberByEmail(actor.email)
    return {
      reversed: card.history.some(({ reverses }) => reverses === id),
      replacedBy: replacement?.operationId ?? null,
      byReader: reader !== null && replacement?.author?.id === reader.id,
      closed: card.closed !== null,
    }
  })
}
