import { postEnteredOperation, transitionIntakeItem } from '@/lib/finance'

import { waitingActSchema } from '../../../operation-contract'
import { idOf, operationCall, readBody } from '../../../operation-utils'

export const dynamic = 'force-dynamic'

/** The acts of «Ждут проведения» (spec 736 EARS-924/925). */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ itemId: string }> },
): Promise<Response> {
  return operationCall(async (actor) => {
    const id = idOf((await params).itemId)
    const body = await readBody(request, waitingActSchema)
    if (body.act === 'post') {
      return { operationId: (await postEnteredOperation(actor, id)).operationId }
    }
    await transitionIntakeItem(
      actor,
      id,
      body.act,
      body.act === 'refuse' ? { reason: body.reason } : {},
    )
    return { operationId: null }
  })
}
