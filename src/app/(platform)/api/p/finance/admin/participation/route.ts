import { z } from 'zod'

import {
  changeParticipationOnPage,
  FinanceAccessRefusal,
  FinanceRefusal,
  getParticipationPage,
  participationChangedSchema,
  participationPageSchema,
  type ParticipationChanged,
  type ParticipationPage,
} from '@/lib/finance'
import { adminRoute, ModuleApiError } from '@/lib/platform/api'

import { actor } from '../references'

/**
 * «Роли в проектах» (spec 748 EARS-1140, #760): the one web address that changes a participation.
 * `platform-admin` alone, without the claims the finance section adds; the module refuses the
 * same sessions again.
 */
async function inWords<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof FinanceAccessRefusal) throw new ModuleApiError('forbidden', error.message)
    if (error instanceof FinanceRefusal) throw new ModuleApiError('bad-request', error.message)
    throw error
  }
}

export const GET = adminRoute<undefined, ParticipationPage>({
  output: participationPageSchema,
  handler: (ctx) => inWords(() => getParticipationPage(actor(ctx))),
})

/** One act, `add`, `end` or `cancel`, in the shape the command takes; the module checks it. */
export const POST = adminRoute<unknown, ParticipationChanged>({
  input: z.unknown(),
  output: participationChangedSchema,
  handler: (ctx) => inWords(() => changeParticipationOnPage(actor(ctx), ctx.body)),
})
