/**
 * The page «Роли в проектах» — spec 748 §F (issue #760), for `platform-admin` alone. It reads
 * and changes through the functions of this directory and has no rule of its own.
 */
import { listMembers } from '@/lib/member'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { moscowDayOf } from '../approval/result'
import { settingsOf } from '../approval/rounds'
import { assertFinanceParticipationAccess, type FinanceActor } from '../core/actor'
import type { ParticipationChanged, ParticipationPage, ParticipationRecord } from './page-contract'
import { changeParticipations, listParticipations, type ParticipationView } from './participations'
import { eligibleVoters } from './voters'

export async function getParticipationPage(actor: FinanceActor): Promise<ParticipationPage> {
  assertFinanceParticipationAccess(actor)
  return platformReadTransaction(readPage)
}

/** One act of the page, then the page as it is after it (EARS-1146). */
export async function changeParticipationOnPage(
  actor: FinanceActor,
  change: unknown,
): Promise<ParticipationChanged> {
  const [outcome] = await changeParticipations(actor, [change], { source: 'portal', apply: true })
  return { page: await platformReadTransaction(readPage), repeated: outcome.sameAs !== null }
}

async function readPage(tx: PlatformTx): Promise<ParticipationPage> {
  const day = moscowDayOf(new Date())
  const [settings] = await tx.select().from(financeApprovalSettings)
  const { minVoters } = settingsOf(settings)
  const views = await listParticipations({}, { db: tx })
  const votersOf = async (projectId: number) =>
    (await eligibleVoters({ projectId, day }, { db: tx })).map(({ name }) => name)

  const page: ParticipationPage = {
    day,
    minVoters,
    whole: { voters: [] },
    projects: [],
    members: [],
  }
  const rows = await tx.select().from(financeProject)
  for (const row of rows.sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.id - b.id)) {
    if (row.isFund) {
      page.whole.voters = await votersOf(row.id)
      continue
    }
    const records = views.filter(({ project }) => project.id === row.id).map(recordOf)
    if (row.retiredAt !== null && records.length === 0) continue
    page.projects.push({
      id: row.id,
      name: row.name,
      retired: row.retiredAt !== null,
      voters: await votersOf(row.id),
      records,
    })
  }
  page.members = (await listMembers({ db: tx }))
    .filter(({ status }) => status === 'active')
    .map(({ name, email }) => ({ name, email }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.email.localeCompare(b.email))
  return page
}

function recordOf(view: ParticipationView): ParticipationRecord {
  const untouched = view.changedAt.getTime() === view.enteredAt.getTime()
  return {
    id: view.id,
    member: { name: view.member.name, email: view.member.email, active: view.member.active },
    kind: view.kind,
    startsOn: view.startsOn,
    endsOn: view.endsOn,
    basis: view.basis,
    entered: { by: view.enteredBy, at: view.enteredAt.toISOString() },
    changed: untouched ? null : { by: view.changedBy, at: view.changedAt.toISOString() },
    // The reason is required by the act and by a CHECK, so it stands for the mark.
    cancelled: view.cancelledAt === null ? null : (view.cancelReason ?? ''),
  }
}
