/**
 * What the address of the settings answers with (spec 746 EARS-1047, issue #771). Pure: the
 * route checks its answer against it and the form reads the answer with it.
 */
import { z } from 'zod'

import { APPROVAL_SETTINGS, type ApprovalSettingName } from './settings'

const setting = (name: ApprovalSettingName) =>
  z.number().int().min(APPROVAL_SETTINGS[name].min).max(APPROVAL_SETTINGS[name].max)

export const approvalSettingsRecordSchema = z.strictObject({
  values: z.strictObject({
    votingDays: setting('votingDays'),
    minVotingDays: setting('minVotingDays'),
    maxVotingDays: setting('maxVotingDays'),
    reactionDays: setting('reactionDays'),
    minVoters: setting('minVoters'),
  }),
  /** What a save sends back, so that nobody else's save is overwritten. */
  version: z.string(),
  /** Null while the row is as a migration left it, or its last author is not in the registry. */
  changed: z.strictObject({ by: z.string(), at: z.iso.datetime() }).nullable(),
  /** BBM as a whole, then every project with a budget in force, with its voters today. */
  places: z.array(z.strictObject({ name: z.string(), voters: z.number().int().min(0) })),
})
export type ApprovalSettingsRecord = z.infer<typeof approvalSettingsRecordSchema>
