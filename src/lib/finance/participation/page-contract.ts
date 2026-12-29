/**
 * What the address of «Роли в проектах» takes and answers with (spec 748 §F, issue #760). Pure:
 * the route checks its answer against it and the page reads the answer with it.
 */
import { z } from 'zod'

import type { FinanceParticipationKind } from '@/lib/platform/db/schema/finance/finance-participation'

import { FINANCE_PARTICIPATION_LABELS } from './kinds'

export const PARTICIPATION_KINDS = Object.keys(FINANCE_PARTICIPATION_LABELS) as [
  FinanceParticipationKind,
  ...FinanceParticipationKind[],
]

const id = z.number().int().positive()
const moment = z.iso.datetime()

export const participationRecordSchema = z.strictObject({
  id,
  /**
   * `active` is the member's own state today; an inactive one does not vote (EARS-1132). The
   * address tells people with the same name apart and goes to `platform-admin` alone (EARS-1140).
   */
  member: z.strictObject({ name: z.string(), email: z.string(), active: z.boolean() }),
  kind: z.enum(PARTICIPATION_KINDS),
  startsOn: z.iso.date(),
  endsOn: z.iso.date().nullable(),
  basis: z.string(),
  /** Null when the registry no longer knows the author. */
  entered: z.strictObject({ by: z.string().nullable(), at: moment }),
  /** Null while nobody has touched the record since it was entered. */
  changed: z.strictObject({ by: z.string().nullable(), at: moment }).nullable(),
  /** The reason, once the record is cancelled. */
  cancelled: z.string().nullable(),
})
export type ParticipationRecord = z.infer<typeof participationRecordSchema>

/** The names of those who may vote today, by the one rule of EARS-1130…1133. */
const voters = z.array(z.string())

export const participationPageSchema = z.strictObject({
  /** Today in Moscow: the day the voters and the state of each record are told for. */
  day: z.iso.date(),
  /** The setting of spec 746 EARS-1047. */
  minVoters: z.number().int().positive(),
  whole: z.strictObject({ voters }),
  projects: z.array(
    z.strictObject({
      id,
      name: z.string(),
      retired: z.boolean(),
      voters,
      records: z.array(participationRecordSchema),
    }),
  ),
  /** Whom a role can be given to: the active members. */
  members: z.array(z.strictObject({ name: z.string(), email: z.string() })),
})
export type ParticipationPage = z.infer<typeof participationPageSchema>
export type ParticipationProject = ParticipationPage['projects'][number]

export const participationChangedSchema = z.strictObject({
  page: participationPageSchema,
  /** The record added says again what another one says in full (EARS-1104). */
  repeated: z.boolean(),
})
export type ParticipationChanged = z.infer<typeof participationChangedSchema>
