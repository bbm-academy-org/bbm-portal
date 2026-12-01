import type { World, Work } from './schema'

/**
 * «Current works» derivation helpers (spec 633 «Terms», #638) — pure functions
 * over a parsed world and the saved status records, for the scene, the cards
 * and the problems list. Statuses are stored by slice 3 (#639); this module
 * only names them and reads them.
 *
 * Only CURRENT works count toward anything derived: a work whose id is not in
 * the shown file is left out (its saved status is kept by storage, EARS-867).
 */

/** «не начато», «в работе», «несу результат», «жду другую сторону», «готово». */
export const WORK_STATUSES = [
  'not_started',
  'in_progress',
  'delivering',
  'waiting',
  'done',
] as const
export type WorkStatus = (typeof WORK_STATUSES)[number]

export const WORK_STATUS_LABELS: Record<WorkStatus, string> = {
  not_started: 'не начато',
  in_progress: 'в работе',
  delivering: 'несу результат',
  waiting: 'жду другую сторону',
  done: 'готово',
}

const ACTIVE: ReadonlySet<WorkStatus> = new Set(['in_progress', 'delivering', 'waiting'])

export interface StatusRecord {
  status: WorkStatus
  /** The domain change time (`status_changed_at`); null for a work never changed. */
  changedAt: string | Date | null
}

/** Statuses of the current works only, keyed by work id. */
export type CurrentStatuses = ReadonlyMap<string, StatusRecord>

const NOT_STARTED: StatusRecord = { status: 'not_started', changedAt: null }

/** Every work of the file with its status; a work never changed is «не начато». */
export function currentStatuses(
  world: World,
  saved: ReadonlyMap<string, StatusRecord>,
): CurrentStatuses {
  return new Map(world.works.map((w) => [w.id, saved.get(w.id) ?? NOT_STARTED]))
}

export function isStarted(status: WorkStatus): boolean {
  return status !== 'not_started'
}

export function isActive(status: WorkStatus): boolean {
  return ACTIVE.has(status)
}

function statusOf(statuses: CurrentStatuses, id: string): StatusRecord {
  return statuses.get(id) ?? NOT_STARTED
}

function timeOf(record: StatusRecord): number {
  return record.changedAt === null ? Number.NEGATIVE_INFINITY : new Date(record.changedAt).getTime()
}

/** Active and unchanged for longer than the file's `stale_days`. */
export function isStale(world: World, record: StatusRecord, now: Date): boolean {
  if (!isActive(record.status) || record.changedAt === null) return false
  return now.getTime() - timeOf(record) > world.settings.stale_days * 86_400_000
}

/** The key works of an obstacle, in file order. */
export function keyWorks(world: World, obstacleId: string): Work[] {
  return world.works.filter((w) => w.opens === obstacleId)
}

/** The recipe inputs of a goal, in file order. */
export function recipe(world: World, goalId: string): Work[] {
  return world.works.filter((w) => w.fills === goalId)
}

/** The parts of a conveyor place, in file order. */
export function conveyorParts(world: World, placeId: string): Work[] {
  return world.works.filter((w) => w.part_of === placeId)
}

/** The works that build a construction place. */
export function constructionWorks(world: World, placeId: string): Work[] {
  return world.works.filter((w) => w.builds === placeId)
}

export function worksAt(world: World, placeId: string): Work[] {
  return world.works.filter((w) => w.place === placeId)
}

export function worksOf(world: World, personId: string): Work[] {
  return world.works.filter((w) => w.person === personId)
}

/** Where a work's person stands while «жду другую сторону». */
export function waitTarget(work: Work): { kind: 'obstacle' | 'place'; id: string } {
  if (work.waits_on) return { kind: 'obstacle', id: work.waits_on }
  if (work.opens) return { kind: 'obstacle', id: work.opens }
  return { kind: 'place', id: work.place }
}

/** Open WHILE all current key works are «готово» (and there is at least one). */
export function obstacleOpen(world: World, obstacleId: string, statuses: CurrentStatuses): boolean {
  const keys = keyWorks(world, obstacleId)
  return keys.length > 0 && keys.every((w) => statusOf(statuses, w.id).status === 'done')
}

/** «k/n» of a goal. */
export function goalProgress(
  world: World,
  goalId: string,
  statuses: CurrentStatuses,
): { done: number; total: number } {
  const inputs = recipe(world, goalId)
  return {
    done: inputs.filter((w) => statusOf(statuses, w.id).status === 'done').length,
    total: inputs.length,
  }
}

export interface PersonState {
  /** The person's active current works, most recently changed first. */
  activeWorks: Work[]
  /** The most recently changed active current work; null → stands in the capital. */
  shownWork: Work | null
  /** More active current works than the file's overload threshold. */
  overloaded: boolean
  /** How far over the threshold (0 when not overloaded) — the pile height. */
  overBy: number
  /** The shown work is stale. */
  stale: boolean
  /** Stale active works other than the shown one — the problems list only. */
  staleWorks: Work[]
}

export function personState(
  world: World,
  personId: string,
  statuses: CurrentStatuses,
  now: Date,
): PersonState {
  const activeWorks = worksOf(world, personId)
    .map((work, index) => ({ work, index, record: statusOf(statuses, work.id) }))
    .filter(({ record }) => isActive(record.status))
    // Newest change first; equal times keep file order, so the choice is deterministic.
    .sort((a, b) => timeOf(b.record) - timeOf(a.record) || a.index - b.index)
  const shown = activeWorks[0] ?? null
  const over = activeWorks.length - world.settings.overload_threshold
  return {
    activeWorks: activeWorks.map((a) => a.work),
    shownWork: shown?.work ?? null,
    overloaded: over > 0,
    overBy: Math.max(0, over),
    stale: shown ? isStale(world, shown.record, now) : false,
    staleWorks: activeWorks
      .slice(1)
      .filter(({ record }) => isStale(world, record, now))
      .map((a) => a.work),
  }
}
