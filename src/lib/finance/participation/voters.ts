/**
 * Who may vote on project X on day D — spec 748 §E (issue #748).
 *
 * One rule for both questions: asked about a project it looks at that project's
 * roles, asked about the fund row — BBM as a whole — at the roles on every project
 * (EARS-1133). One person is one voter however many roles they hold (EARS-1130).
 *
 * The answer is for opening a vote: pass the caller's transaction in `db`, so the
 * vote and its list are taken together, and keep the list (EARS-1134).
 */
import { and, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm'
import { z } from 'zod'

import { getMembersByIds, type MemberDb } from '@/lib/member'
import {
  FINANCE_PARTICIPATION_KINDS,
  financeParticipation,
  type FinanceParticipationKind,
} from '@/lib/platform/db/schema/finance/finance-participation'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { platformReadTransaction } from '@/lib/platform/db/transaction'

import { FinanceRefusal } from '../core/errors'
import { FINANCE_VOTING_KINDS } from './kinds'

export type VotingRole = {
  kind: FinanceParticipationKind
  projectId: number
  projectName: string
}

export type EligibleVoter = { memberId: number; name: string; roles: VotingRole[] }

const isoDay = z.iso.date()

/**
 * The active members with a voting role in force on `day`, a Moscow calendar day
 * the caller always names (EARS-1132), ordered by name. Nobody is an empty list.
 */
export async function eligibleVoters(
  question: { projectId: number; day: string },
  options: { db?: MemberDb } = {},
): Promise<EligibleVoter[]> {
  if (!isoDay.safeParse(question.day).success) {
    throw new FinanceRefusal(
      `День голосования «${question.day}» — не календарный день вида ГГГГ-ММ-ДД (EARS-1132).`,
    )
  }
  return options.db === undefined
    ? platformReadTransaction((tx) => readVoters(tx, question))
    : readVoters(options.db, question)
}

async function readVoters(
  db: MemberDb,
  { projectId, day }: { projectId: number; day: string },
): Promise<EligibleVoter[]> {
  const [project] = await db.select().from(financeProject).where(eq(financeProject.id, projectId))
  if (project === undefined) throw new FinanceRefusal(`Проекта #${projectId} нет в справочнике.`)

  const roles = await db
    .select({
      memberId: financeParticipation.memberId,
      kind: financeParticipation.kind,
      projectId: financeProject.id,
      projectName: financeProject.name,
    })
    .from(financeParticipation)
    .innerJoin(financeProject, eq(financeProject.id, financeParticipation.projectId))
    .where(
      and(
        project.isFund ? eq(financeProject.isFund, false) : eq(financeProject.id, project.id),
        inArray(financeParticipation.kind, [...FINANCE_VOTING_KINDS]),
        isNull(financeParticipation.cancelledAt),
        lte(financeParticipation.startsOn, day),
        or(isNull(financeParticipation.endsOn), gte(financeParticipation.endsOn, day)),
      ),
    )
    // The same role twice over the same days is one role (EARS-1104).
    .groupBy(
      financeParticipation.memberId,
      financeParticipation.kind,
      financeProject.id,
      financeProject.name,
    )

  const members = await getMembersByIds([...new Set(roles.map((role) => role.memberId))], { db })
  return members
    .filter((member) => member.status === 'active')
    .map((member) => ({
      memberId: member.id,
      name: member.name,
      roles: roles
        .filter((role) => role.memberId === member.id)
        .map(({ kind, projectId, projectName }) => ({ kind, projectId, projectName }))
        .sort(
          (a, b) =>
            a.projectName.localeCompare(b.projectName, 'ru') ||
            a.projectId - b.projectId ||
            FINANCE_PARTICIPATION_KINDS.indexOf(a.kind) -
              FINANCE_PARTICIPATION_KINDS.indexOf(b.kind),
        ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.memberId - b.memberId)
}
