import { lastOperationWith } from '@/lib/finance'
import { REGISTER_ENTRY_KINDS } from '@/lib/finance/register/address'

import type { LastOperationBody } from '../operation-contract'
import { idOf, malformed, operationCall } from '../operation-utils'

export const dynamic = 'force-dynamic'

/** What the form may fill its empty fields from (spec 736 EARS-932). */
export async function GET(request: Request): Promise<Response> {
  return operationCall(async (actor): Promise<LastOperationBody> => {
    const query = new URL(request.url).searchParams
    const kind = REGISTER_ENTRY_KINDS.find((one) => one === query.get('kind'))
    if (kind === undefined) throw malformed()
    return lastOperationWith(actor, {
      kind,
      counterpartyId: idOf(query.get('counterparty') ?? ''),
    })
  })
}
