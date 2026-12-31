import { getIntakeItem, listFinanceDocuments } from '@/lib/finance'

import { budgetIdOf } from '../../../budgets/budget-utils'
import type { WaitingStateBody } from '../../operation-contract'
import { itemStatusOf, missing, operationCall } from '../../operation-utils'

export const dynamic = 'force-dynamic'

/** What became of a waiting item: read again where the answer to an act was lost. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ itemId: string }> },
): Promise<Response> {
  return operationCall(async (actor): Promise<WaitingStateBody> => {
    const { itemId } = await params
    const id = budgetIdOf(itemId)
    const item = id === null ? null : await getIntakeItem(actor, id)
    if (id === null || item === null) throw missing(`Записи № ${itemId}`)
    const documents = await listFinanceDocuments(actor, { intakeItemId: id })
    return {
      status: itemStatusOf(item),
      operationId: item.operationId,
      documents: documents.map(({ id, filename, size, kind }) => ({
        id,
        name: filename,
        size,
        kind,
      })),
    }
  })
}
