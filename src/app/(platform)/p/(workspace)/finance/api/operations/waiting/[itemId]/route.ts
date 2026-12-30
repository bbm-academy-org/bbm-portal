import { getIntakeItem, listFinanceDocuments } from '@/lib/finance'

import type { WaitingStateBody } from '../../operation-contract'
import { idOf, malformed, operationCall } from '../../operation-utils'

export const dynamic = 'force-dynamic'

/** What became of a waiting item: read again where the answer to an act was lost. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ itemId: string }> },
): Promise<Response> {
  return operationCall(async (actor): Promise<WaitingStateBody> => {
    const id = idOf((await params).itemId)
    const item = await getIntakeItem(actor, id)
    if (item === null) throw malformed()
    const documents = await listFinanceDocuments(actor, { intakeItemId: id })
    return {
      status: item.status,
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
