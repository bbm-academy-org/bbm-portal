/**
 * The game world's member read/write operations on work statuses (spec 633
 * slice 3, #639), each gated on the session it is handed — the same shape as
 * `src/lib/vote/service.ts`: the gate lives next to the operation and holds for
 * every caller, and the author is ALWAYS the session member.
 *
 * The shown world is an INPUT here (`StatusWorld`, the fields of `WorldLoad`
 * the checks need): the caller passes the world it shows, and a write is
 * refused — before storage — when that world is the public example or
 * unavailable, or when the work id is not one of its works (EARS-869). The
 * storage outcomes (saved / unchanged / conflict) come from `./status-store.ts`.
 */
import {
  hasClaim,
  PLATFORM_USER_ROLE,
  sessionActorEmail,
  type SessionLike,
} from '@/lib/platform/authGate'
import type { AuditContext } from '@/lib/platform/db/transaction'

import { WORK_STATUS_LABELS, WORK_STATUSES, type WorkStatus } from './derive'
import type { WorldLoad } from './load'
import { readSavedStatuses, writeWorkStatus, type SavedWorkStatus } from './status-store'

type Session = SessionLike | null | undefined

/** What the checks need of the shown world. */
export type StatusWorld = Pick<WorldLoad, 'world' | 'example' | 'file'>

export type WorkStatusView = SavedWorkStatus

export type WorldStatusResult<T> = { ok: true; value: T } | { ok: false; error: string }

/** A change: saved or (EARS-866) unchanged; a refusal may carry the current status (EARS-865). */
export type WorkStatusChangeResult =
  | { ok: true; outcome: 'saved' | 'unchanged'; current: WorkStatusView }
  | { ok: false; error: string; current?: WorkStatusView }

type Gate = { ok: true; ctx: AuditContext } | { ok: false; error: string }

function gate(session: Session): Gate {
  const email = sessionActorEmail(session)
  if (!email) return { ok: false, error: 'Сессия истекла — войдите заново.' }
  if (!hasClaim(session, PLATFORM_USER_ROLE)) return { ok: false, error: 'Недостаточно прав.' }
  return { ok: true, ctx: { actorEmail: email, source: 'portal' } }
}

function isWorkStatus(value: unknown): value is WorkStatus {
  return typeof value === 'string' && (WORK_STATUSES as readonly string[]).includes(value)
}

function isVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

const NEVER_CHANGED = (workId: string): WorkStatusView => ({
  workId,
  status: 'not_started',
  changedAt: null,
  version: 0,
  changedBy: null,
})

const MOSCOW_TIME = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** «Статус уже изменил(а) Антон 30.11.2026, 12:15 — сейчас «в работе». …» */
export function conflictMessage(current: WorkStatusView): string {
  const who = current.changedBy ?? 'другой участник'
  const when = current.changedAt ? ` ${MOSCOW_TIME.format(current.changedAt)}` : ''
  return (
    `Статус уже изменил(а) ${who}${when} — сейчас «${WORK_STATUS_LABELS[current.status]}». ` +
    'Выберите статус ещё раз.'
  )
}

/**
 * The status of every work of the shown world, in file order; a work with no
 * saved status is «не начато» at version 0 (EARS-859). Saved rows of ids that
 * left the file are kept by storage and left out here (EARS-867).
 */
export async function workStatuses(
  session: Session,
  shown: StatusWorld,
): Promise<WorldStatusResult<Map<string, WorkStatusView>>> {
  const g = gate(session)
  if (!g.ok) return g
  if (!shown.world) return { ok: true, value: new Map() }
  const saved = shown.example
    ? new Map<string, SavedWorkStatus>()
    : await readSavedStatuses(shown.file)
  return {
    ok: true,
    value: new Map(shown.world.works.map((w) => [w.id, saved.get(w.id) ?? NEVER_CHANGED(w.id)])),
  }
}

/** Untrusted input: the author is the session, never a submitted field. */
export interface WorkStatusInput {
  [field: string]: unknown
  workId: unknown
  status: unknown
  version: unknown
}

/** EARS-862/865/866/869: one member's status change of one work of the shown world. */
export async function changeWorkStatus(
  session: Session,
  shown: StatusWorld,
  input: WorkStatusInput,
): Promise<WorkStatusChangeResult> {
  const g = gate(session)
  if (!g.ok) return g
  if (!shown.world) return { ok: false, error: 'Мир сейчас недоступен — статус не сохранён.' }
  if (shown.example) {
    return { ok: false, error: 'Показан пример мира — статусы в нём не сохраняются.' }
  }
  const workId = input.workId
  if (typeof workId !== 'string' || !shown.world.works.some((w) => w.id === workId)) {
    return { ok: false, error: 'Этой работы нет в показанном мире — статус не сохранён.' }
  }
  if (!isWorkStatus(input.status)) return { ok: false, error: 'Неизвестный статус.' }
  if (!isVersion(input.version)) {
    return { ok: false, error: 'Карточка устарела — обновите страницу.' }
  }

  const outcome = await writeWorkStatus(g.ctx, {
    worldKey: shown.file,
    workId,
    status: input.status,
    expectedVersion: input.version,
  })
  if (outcome.kind === 'conflict') {
    return { ok: false, error: conflictMessage(outcome.current), current: outcome.current }
  }
  return { ok: true, outcome: outcome.kind, current: outcome.current }
}
