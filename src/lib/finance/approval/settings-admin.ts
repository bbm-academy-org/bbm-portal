/**
 * Reading and changing the settings of the vote — spec 746 EARS-1047 (issue #771). The form is
 * for `platform-admin` alone; every member reads the values in the rules (EARS-1046). An open vote never notices: it keeps its own copy (EARS-1048).
 */
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'

import { getMembersByIds } from '@/lib/member'
import {
  financeApprovalSettings,
  type FinanceApprovalSettingsRow,
} from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import {
  assertFinanceApprovalSettingsAccess,
  assertVotedBudgetReadAccess,
  financeAuditContext,
  type FinanceActor,
} from '../core/actor'
import { FinanceRefusal } from '../core/errors'
import { eligibleVoters } from '../participation/voters'
import { parseOrRefuse } from './input'
import { requireMember } from './locks'
import { moscowDayOf } from './result'
import { readSettings, settingsOf } from './rounds'
import {
  APPROVAL_SETTING_NAMES,
  settingsProblems,
  type ApprovalSettings,
  type VotingPlace,
} from './settings'
import type { ApprovalSettingsRecord } from './settings-contract'
import { readViews } from './views'

/** Somebody else saved the settings after they were opened: reload, nothing is merged. */
export class FinanceStaleSettingsRefusal extends FinanceRefusal {
  constructor(message: string) {
    super(message)
    this.name = 'FinanceStaleSettingsRefusal'
  }
}

const REFUSED = 'Настройки не сохранены'

/** The values themselves are judged by `settingsProblems`, as in the form. */
const saveSchema = z.strictObject({
  version: z.string({ error: 'Не указано, какая версия настроек была открыта.' }),
  votingDays: z.unknown().optional(),
  minVotingDays: z.unknown().optional(),
  maxVotingDays: z.unknown().optional(),
  reactionDays: z.unknown().optional(),
  minVoters: z.unknown().optional(),
})
export type SaveApprovalSettingsInput = ApprovalSettings & { version: string }

export async function getApprovalSettings(actor: FinanceActor): Promise<ApprovalSettingsRecord> {
  assertFinanceApprovalSettingsAccess(actor)
  return platformReadTransaction(readRecord)
}

/** The five values the next vote would open with, and nothing of who set them. */
export async function getApprovalSettingsInForce(actor: FinanceActor): Promise<ApprovalSettings> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(readSettings)
}

/** All five at once, or none (EARS-1047 item 2). The same values again are not a change. */
export async function saveApprovalSettings(
  actor: FinanceActor,
  input: unknown,
): Promise<ApprovalSettingsRecord> {
  assertFinanceApprovalSettingsAccess(actor)
  const { version, ...given } = parseOrRefuse(saveSchema, input, REFUSED)
  const problems = settingsProblems(given)
  if (problems.length > 0) {
    throw new FinanceRefusal(`${REFUSED}. ${problems.map(({ text }) => text).join(' ')}`)
  }
  const values = given as ApprovalSettings

  return platformTransaction(financeAuditContext(actor), async (tx) => {
    await requireMember(tx, actor, 'настройки согласования меняет участник')
    // An opening under way holds the row shared: it takes the values from before this save.
    await tx.select().from(financeApprovalSettings).for('update')
    const { row, version: stored } = await readRow(tx)
    if (version !== stored) {
      const changed = await changeOf(tx, row)
      throw new FinanceStaleSettingsRefusal(
        `${REFUSED}: после того как вы открыли форму, их изменили` +
          `${changed === null ? '' : ` (${changed.by})`}. Загрузите настройки заново.`,
      )
    }
    const kept = settingsOf(row)
    if (APPROVAL_SETTING_NAMES.some((name) => kept[name] !== values[name])) {
      await tx
        .update(financeApprovalSettings)
        .set(values)
        .where(eq(financeApprovalSettings.id, row.id))
    }
    return readRecord(tx)
  })
}

async function readRecord(tx: PlatformTx): Promise<ApprovalSettingsRecord> {
  const { row, version } = await readRow(tx)
  return {
    values: settingsOf(row),
    version,
    changed: await changeOf(tx, row),
    places: await votingPlaces(tx, new Date()),
  }
}

/** The version is the moment of the last write in digits of SQL, as that of a draft. */
async function readRow(tx: PlatformTx) {
  const [read] = await tx
    .select({
      row: financeApprovalSettings,
      version: sql<string>`(extract(epoch from ${financeApprovalSettings.updatedAt}) * 1000000)::bigint::text`,
    })
    .from(financeApprovalSettings)
  settingsOf(read?.row)
  return read
}

/** Who saved the settings last; the audit columns say it, a migration leaves nobody there. */
async function changeOf(
  tx: PlatformTx,
  { updatedBy, updatedAt }: FinanceApprovalSettingsRow,
): Promise<ApprovalSettingsRecord['changed']> {
  if (updatedBy === null) return null
  const [member] = await getMembersByIds([updatedBy], { db: tx })
  return member === undefined ? null : { by: member.name, at: updatedAt.toISOString() }
}

/** Where too few voters would be told about (EARS-1047 item 3), with the voters of today. */
async function votingPlaces(tx: PlatformTx, now: Date): Promise<VotingPlace[]> {
  const day = moscowDayOf(now)
  const votersOf = async (projectId: number) =>
    (await eligibleVoters({ projectId, day }, { db: tx })).length

  const [fund] = await tx
    .select({ id: financeProject.id })
    .from(financeProject)
    .where(eq(financeProject.isFund, true))
  const projects = new Map<number, string>()
  for (const { view } of await readViews(tx, now)) {
    const inForce = view.state !== 'closed' && view.limit !== null
    if (inForce && !view.project.isFund) projects.set(view.project.id, view.project.name)
  }
  const places = [{ name: 'BBM в целом', voters: await votersOf(fund.id) }]
  for (const [id, name] of [...projects].sort(([, a], [, b]) => a.localeCompare(b, 'ru'))) {
    places.push({ name: `проект «${name}»`, voters: await votersOf(id) })
  }
  return places
}
