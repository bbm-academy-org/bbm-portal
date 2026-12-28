import { z } from 'zod'

import {
  approvalSettingsRecordSchema,
  FinanceAccessRefusal,
  FinanceRefusal,
  FinanceStaleSettingsRefusal,
  getApprovalSettings,
  saveApprovalSettings,
  type ApprovalSettingsRecord,
} from '@/lib/finance'
import { adminRoute, ModuleApiError } from '@/lib/platform/api'

import { actor } from '../references'

/**
 * The settings of the vote (spec 746 EARS-1047, #771). `platform-admin` alone: unlike the
 * reference catalogues beside it, this address does not take the claims the finance section
 * adds, and the module refuses the same sessions again.
 */
async function inWords<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof FinanceAccessRefusal) throw new ModuleApiError('forbidden', error.message)
    if (error instanceof FinanceStaleSettingsRefusal) {
      throw new ModuleApiError('conflict', error.message)
    }
    if (error instanceof FinanceRefusal) throw new ModuleApiError('bad-request', error.message)
    throw error
  }
}

export const GET = adminRoute<undefined, ApprovalSettingsRecord>({
  output: approvalSettingsRecordSchema,
  handler: (ctx) => inWords(() => getApprovalSettings(actor(ctx))),
})

/** The whole set with the version it was opened at; the module checks it and answers in words. */
export const PUT = adminRoute<unknown, ApprovalSettingsRecord>({
  input: z.unknown(),
  output: approvalSettingsRecordSchema,
  handler: (ctx) => inWords(() => saveApprovalSettings(actor(ctx), ctx.body)),
})
