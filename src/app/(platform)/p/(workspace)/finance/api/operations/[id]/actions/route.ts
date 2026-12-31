import { closeReversedOperation, correctOperation, reverseOperation } from '@/lib/finance'

import { operationActSchema } from '../../operation-contract'
import { idOf, operationCall, operationFields, readBody } from '../../operation-utils'

export const dynamic = 'force-dynamic'

/** «Исправить», «Сторнировать» and the closing of EARS-944; the answer is the card to open. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return operationCall(async (actor) => {
    const id = idOf((await params).id)
    const body = await readBody(request, operationActSchema)
    switch (body.act) {
      case 'correct': {
        const changes = await operationFields(actor, body.changes, body.counterpartyName)
        const { replacementId } = await correctOperation(actor, id, {
          reason: body.reason,
          changes,
        })
        return { operationId: replacementId }
      }
      case 'cancel':
        await reverseOperation(actor, id, { reason: body.reason })
        return { operationId: id }
      case 'close':
        await closeReversedOperation(actor, id, { reason: body.reason })
        return { operationId: id }
    }
  })
}
