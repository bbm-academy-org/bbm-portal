import { enterOperation } from '@/lib/finance'

import { enterOperationSchema, type EnteredBody } from './operation-contract'
import { itemStatusOf, operationCall, operationFields, readBody } from './operation-utils'

export const dynamic = 'force-dynamic'

/** «Новая операция» (spec 736 §B): filed, and posted where the person and the document allow. */
export async function POST(request: Request): Promise<Response> {
  return operationCall(async (actor): Promise<EnteredBody> => {
    const { values, counterpartyName, ...entry } = await readBody(request, enterOperationSchema)
    const outcome = await enterOperation(actor, {
      ...entry,
      ...(await operationFields(actor, values, counterpartyName)),
    })
    if (outcome.status === 'similar') {
      return {
        status: 'similar',
        similar: outcome.similar.map(({ amount, paidAmount, ...one }) => ({
          ...one,
          amount: amount.toString(),
          paidAmount: paidAmount?.toString() ?? null,
        })),
      }
    }
    const { item, waitsFor, repeated, changed } = outcome
    return {
      status: 'recorded',
      itemId: item.id,
      itemStatus: itemStatusOf(item),
      record: {
        occurredOn: item.occurredOn,
        amount: item.amount.toString(),
        currency: item.currency,
        paidAmount: item.paidAmount?.toString() ?? null,
        paidCurrency: item.paidCurrency,
      },
      operationId: item.operationId,
      waitsFor,
      repeated,
      changed,
    }
  })
}
