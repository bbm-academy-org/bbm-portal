/**
 * Participations: who takes part in which project, as what and when — spec 748
 * §A–§C (issue #748).
 *
 * Three acts exist and nothing else edits a row: add, end (the missing last day,
 * once) and cancel (with a reason, never undone). Only a `platform-admin` decides
 * them (EARS-1120). A batch is one transaction, whole or nothing; without `apply`
 * the same statements run and are rolled back, so a dry run refuses exactly what
 * the real run would (EARS-1126).
 *
 * Reading takes no actor, like the reference lists: every signed-in member may
 * read it and the surface holds the sign-in gate (EARS-1121).
 */
import { and, asc, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'

import { findMemberByEmail, getMembersByIds, type MemberDb } from '@/lib/member'
import { getPlatformDb } from '@/lib/platform/db/client'
import {
  FINANCE_PARTICIPATION_KINDS,
  financeParticipation,
  type FinanceParticipationKind,
  type FinanceParticipationRow,
} from '@/lib/platform/db/schema/finance/finance-participation'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import {
  platformTransaction,
  type AuditSource,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import { assertFinanceParticipationAccess, type FinanceActor } from '../core/actor'
import { FinanceRefusal } from '../core/errors'
import { FINANCE_PARTICIPATION_LABELS } from './kinds'

export type ParticipationView = {
  /** The number the list shows and an «end» or a «cancel» names. */
  id: number
  member: { id: number; name: string; email: string; active: boolean }
  project: { id: number; name: string }
  kind: FinanceParticipationKind
  startsOn: string
  endsOn: string | null
  basis: string
  cancelledAt: Date | null
  cancelReason: string | null
  /** Null when the registry no longer knows the author. */
  enteredBy: string | null
  enteredAt: Date
  changedBy: string | null
  changedAt: Date
}

export type ParticipationOutcome = {
  act: 'add' | 'end' | 'cancel'
  participation: ParticipationView
  /**
   * The number of a record an «add» repeats in full — the same member, project,
   * role and days. Accepted all the same (EARS-1104); it is here to be shown.
   */
  sameAs: number | null
}

/** One change of a batch was refused; `changeIndex` says which (EARS-1126). */
export class FinanceParticipationRefusal extends FinanceRefusal {
  constructor(
    message: string,
    readonly changeIndex: number,
  ) {
    super(message)
    this.name = 'FinanceParticipationRefusal'
  }
}

// ── the shape of a change ────────────────────────────────────────────────────

const words = (message: string) => z.string({ error: message }).trim().min(1, message)

/** Far wider than any real role; a year outside it is a slip of the keyboard. */
const EARLIEST_DAY = '2000-01-01'
const LATEST_DAY = '2100-12-31'
const day = (field: string) => {
  const error = `«${field}» — существующий календарный день в виде ГГГГ-ММ-ДД, с ${EARLIEST_DAY} по ${LATEST_DAY} (EARS-1103).`
  return z.iso
    .date({ error })
    .refine((value) => value >= EARLIEST_DAY && value <= LATEST_DAY, { error })
}

/** The largest value of the `integer` the record number is kept in. */
const MAX_RECORD_NUMBER = 2_147_483_647
const NUMBER_ERROR = '«number» — номер записи из --list (EARS-1125).'
const number = z
  .number({ error: NUMBER_ERROR })
  .int(NUMBER_ERROR)
  .positive(NUMBER_ERROR)
  .max(MAX_RECORD_NUMBER, NUMBER_ERROR)

const kindList = FINANCE_PARTICIPATION_KINDS.map(
  (kind) => `${kind} («${FINANCE_PARTICIPATION_LABELS[kind]}»)`,
).join(', ')

const changeSchema = z.discriminatedUnion(
  'act',
  [
    z.strictObject({
      act: z.literal('add'),
      member: words('«member» — адрес входа участника (EARS-1125).'),
      project: words('«project» — название проекта (EARS-1125).'),
      role: z.enum(FINANCE_PARTICIPATION_KINDS, {
        error: `«role» — одна из: ${kindList} (EARS-1101).`,
      }),
      from: day('from'),
      to: day('to').nullish(),
      basis: words('«basis» — основание: кто и когда решил (EARS-1127).'),
    }),
    z.strictObject({ act: z.literal('end'), number, lastDay: day('lastDay') }),
    z.strictObject({
      act: z.literal('cancel'),
      number,
      reason: words('«reason» — причина отмены (EARS-1127).'),
    }),
  ],
  {
    error: (issue) =>
      issue.code === 'invalid_union' ? '«act» — одно из: add, end, cancel (EARS-1125).' : undefined,
  },
)
type ParticipationChange = z.output<typeof changeSchema>

function parseChange(raw: unknown): ParticipationChange {
  const parsed = changeSchema.safeParse(raw)
  if (parsed.success) return parsed.data
  const reasons = parsed.error.issues.map((issue) =>
    issue.code === 'unrecognized_keys' ? `лишние поля: ${issue.keys.join(', ')}.` : issue.message,
  )
  throw new FinanceRefusal([...new Set(reasons)].join(' '))
}

// ── the acts ─────────────────────────────────────────────────────────────────

class DryRunRollback extends Error {
  constructor(readonly outcomes: ParticipationOutcome[]) {
    super('dry run')
  }
}

/**
 * Make every change, or none (EARS-1126).
 *
 * `actor` is the member on whose word the changes are made and the author the
 * edit audit records; `source` names the way in (EARS-1127). The changes are
 * `unknown` because they come from outside: they are checked here, once, and a
 * refusal names the change it is about.
 */
export async function changeParticipations(
  actor: FinanceActor,
  changes: readonly unknown[],
  options: { source: AuditSource; apply: boolean },
): Promise<ParticipationOutcome[]> {
  assertFinanceParticipationAccess(actor)
  try {
    return await platformTransaction(
      { actorEmail: actor.email, source: options.source },
      async (tx) => {
        await requireActiveDecider(tx, actor.email)
        const outcomes: ParticipationOutcome[] = []
        for (const [index, raw] of changes.entries()) {
          try {
            outcomes.push(await applyChange(tx, parseChange(raw)))
          } catch (error) {
            if (!(error instanceof FinanceRefusal)) throw error
            throw new FinanceParticipationRefusal(error.message, index)
          }
        }
        if (!options.apply) throw new DryRunRollback(outcomes)
        return outcomes
      },
    )
  } catch (error) {
    if (error instanceof DryRunRollback) return error.outcomes
    throw error
  }
}

async function requireActiveDecider(tx: PlatformTx, email: string): Promise<void> {
  const decider = await findMemberByEmail(email, { db: tx })
  if (decider?.status !== 'active') {
    throw new FinanceRefusal(
      `Изменение делается по слову действующего участника, а ${email} — ` +
        `${decider === null ? 'не в реестре участников' : 'больше не действующий участник'} ` +
        '(EARS-1127).',
    )
  }
}

async function applyChange(
  tx: PlatformTx,
  change: ParticipationChange,
): Promise<ParticipationOutcome> {
  const { id, sameAs } =
    change.act === 'add'
      ? await add(tx, change)
      : {
          id: change.act === 'end' ? await end(tx, change) : await cancel(tx, change),
          sameAs: null,
        }
  const [participation] = await readViews(tx, { id })
  return { act: change.act, participation, sameAs }
}

async function add(
  tx: PlatformTx,
  change: Extract<ParticipationChange, { act: 'add' }>,
): Promise<{ id: number; sameAs: number | null }> {
  const member = await findMemberByEmail(change.member, { db: tx })
  if (member === null) {
    throw new FinanceRefusal(
      `Участника с адресом входа «${change.member}» нет в реестре (EARS-1125).`,
    )
  }
  const project = await requireProjectByName(tx, change.project)
  if (project.isFund) {
    throw new FinanceRefusal(
      `«${project.name}» — это BBM в целом, а не проект: роль назначается на проекте (EARS-1105).`,
    )
  }
  const endsOn = change.to ?? null
  if (endsOn !== null) assertPeriodOrdered(change.from, endsOn)
  const [same] = await tx
    .select({ id: financeParticipation.id })
    .from(financeParticipation)
    .where(
      and(
        eq(financeParticipation.memberId, member.id),
        eq(financeParticipation.projectId, project.id),
        eq(financeParticipation.kind, change.role),
        eq(financeParticipation.startsOn, change.from),
        endsOn === null
          ? isNull(financeParticipation.endsOn)
          : eq(financeParticipation.endsOn, endsOn),
        isNull(financeParticipation.cancelledAt),
      ),
    )
    .orderBy(asc(financeParticipation.id))
    .limit(1)
  const [row] = await tx
    .insert(financeParticipation)
    .values({
      memberId: member.id,
      projectId: project.id,
      kind: change.role,
      startsOn: change.from,
      endsOn,
      basis: change.basis,
    })
    .returning({ id: financeParticipation.id })
  return { id: row.id, sameAs: same?.id ?? null }
}

async function end(
  tx: PlatformTx,
  change: Extract<ParticipationChange, { act: 'end' }>,
): Promise<number> {
  const current = await requireOpenRecord(tx, change.number)
  if (current.endsOn !== null) {
    throw new FinanceRefusal(
      `У записи №${current.id} последний день уже стоит — ${current.endsOn}. Он ставится один раз; ` +
        'если он неверен, отмените запись и внесите её заново (EARS-1110).',
    )
  }
  assertPeriodOrdered(current.startsOn, change.lastDay)
  await tx
    .update(financeParticipation)
    .set({ endsOn: change.lastDay })
    .where(eq(financeParticipation.id, current.id))
  return current.id
}

async function cancel(
  tx: PlatformTx,
  change: Extract<ParticipationChange, { act: 'cancel' }>,
): Promise<number> {
  const current = await requireOpenRecord(tx, change.number)
  await tx
    .update(financeParticipation)
    .set({ cancelledAt: new Date(), cancelReason: change.reason })
    .where(eq(financeParticipation.id, current.id))
  return current.id
}

function assertPeriodOrdered(startsOn: string, endsOn: string): void {
  if (endsOn < startsOn) {
    throw new FinanceRefusal(
      `Последний день ${endsOn} раньше первого ${startsOn} — такого периода нет (EARS-1103).`,
    )
  }
}

/** The record, locked, unless it is cancelled: a cancelled one changes no more. */
async function requireOpenRecord(tx: PlatformTx, id: number): Promise<FinanceParticipationRow> {
  const [row] = await tx
    .select()
    .from(financeParticipation)
    .where(eq(financeParticipation.id, id))
    .for('update')
  if (row === undefined) throw new FinanceRefusal(`Записи №${id} нет (EARS-1125).`)
  if (row.cancelledAt !== null) {
    throw new FinanceRefusal(
      `Запись №${id} отменена и больше не меняется; верную внесите заново (EARS-1112).`,
    )
  }
  return row
}

async function requireProjectByName(tx: PlatformTx, name: string) {
  const rows = await tx.select().from(financeProject).where(eq(financeProject.name, name))
  if (rows.length === 0) {
    throw new FinanceRefusal(
      `Проекта с названием «${name}» нет; оно пишется точно как в справочнике (EARS-1125).`,
    )
  }
  if (rows.length > 1) {
    throw new FinanceRefusal(
      `Название «${name}» носят ${rows.length} проекта: сначала переименуйте лишние (EARS-1125).`,
    )
  }
  return rows[0]
}

// ── the read ─────────────────────────────────────────────────────────────────

/**
 * Every participation, the ended and the cancelled included, in the order they
 * were entered (EARS-1113) — of one project, or of all.
 */
export async function listParticipations(
  filter: { projectId?: number } = {},
  options: { db?: MemberDb } = {},
): Promise<ParticipationView[]> {
  return readViews(options.db ?? getPlatformDb(), filter)
}

async function readViews(
  db: MemberDb,
  filter: { id?: number; projectId?: number },
): Promise<ParticipationView[]> {
  const rows = await db
    .select({ row: financeParticipation, projectName: financeProject.name })
    .from(financeParticipation)
    .innerJoin(financeProject, eq(financeProject.id, financeParticipation.projectId))
    .where(
      filter.id !== undefined
        ? eq(financeParticipation.id, filter.id)
        : filter.projectId !== undefined
          ? eq(financeParticipation.projectId, filter.projectId)
          : undefined,
    )
    .orderBy(asc(financeParticipation.id))
  const ids = rows.flatMap(({ row }) =>
    [row.memberId, row.createdBy, row.updatedBy].filter((id): id is number => id !== null),
  )
  const members = new Map(
    (await getMembersByIds([...new Set(ids)], { db })).map((member) => [member.id, member]),
  )
  const nameOf = (id: number | null) => (id === null ? null : (members.get(id)?.name ?? null))
  return rows.map(({ row, projectName }) => {
    const member = members.get(row.memberId)!
    return {
      id: row.id,
      member: {
        id: member.id,
        name: member.name,
        email: member.email,
        active: member.status === 'active',
      },
      project: { id: row.projectId, name: projectName },
      kind: row.kind,
      startsOn: row.startsOn,
      endsOn: row.endsOn,
      basis: row.basis,
      cancelledAt: row.cancelledAt,
      cancelReason: row.cancelReason,
      enteredBy: nameOf(row.createdBy),
      enteredAt: row.createdAt,
      changedBy: nameOf(row.updatedBy),
      changedAt: row.updatedAt,
    }
  })
}
