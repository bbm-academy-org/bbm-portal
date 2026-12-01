#!/usr/bin/env node
/**
 * Seeded work statuses for the game world's acceptance stand (spec 633 slice 7, #644).
 *
 * The stand reads the stand-only world file `worlds/stand.yaml` of the private
 * maps repo (`WORLD_FILE` in the stand's `.env`); this command puts the statuses
 * that make acceptance scenarios 1, 4 and 6 reproducible into the stand's
 * platform DB. It is opt-in and refuses production and every world file but the
 * stand's:
 *
 *   WORLD_ACCEPTANCE_SEED=1 WORLD_FILE=worlds/stand.yaml \
 *     WORLD_ACCEPTANCE_ACTOR_EMAIL=owner@example.com pnpm platform:world:acceptance-seed
 *
 * Reruns are idempotent and restore the acceptance state: a work whose status
 * already matches the plan is left alone (a «fresh» or «stale» one only while it
 * still is), every other current work of the stand file goes back to its planned
 * status or to «не начато», and a row whose work is no longer in the file is
 * kept (EARS-867). Staleness is seeded through the domain column
 * `status_changed_at`, never `updated_at`. Reads and writes go through
 * `@/lib/world`; the seed holds no SQL of its own.
 */
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { closePlatformDb } from '@/lib/platform/db/client'
import type { AuditContext } from '@/lib/platform/db/transaction'
import {
  conveyorParts,
  currentStatuses,
  getWorld,
  isActive,
  isStale,
  isStarted,
  keyWorks,
  materialOf,
  overwriteWorkStatuses,
  personState,
  readSavedStatuses,
  worksAt,
  type CurrentStatuses,
  type SavedWorkStatus,
  type SeededWorkStatus,
  type StatusRecord,
  type World,
  type WorkStatus,
} from '@/lib/world'

import { loadPlatformToolEnv } from './load-env.mjs'

export type { SeededWorkStatus }

const TAG = 'platform:world:acceptance-seed'
const SOURCE = 'cli:world-acceptance-seed'

/** The only world file this seed writes statuses for (spec 633: the stand never reads the team's file). */
export const STAND_WORLD_FILE = 'worlds/stand.yaml'

/** How far past the file's `stale_days` a «stale» work is placed. */
const STALE_MARGIN_DAYS = 16
const DAY_MS = 86_400_000
const MINUTE_MS = 60_000

type Age = 'fresh' | 'stale'
type PlannedStatus = { workId: string; status: Exclude<WorkStatus, 'not_started'>; age: Age }

/**
 * The acceptance state, by work id of `worlds/stand.yaml`. Every current work
 * not named here is «не начато» — the doctors' fence key, the fortress key and
 * the work that waits on it, the barrier key and the podcast studio's works are
 * left for the tester to change in scenario 4. File order is change order: a
 * later entry is the more recent change (a person's shown work is their newest).
 */
const PLAN: readonly PlannedStatus[] = [
  // Scenario 1: the capital building under construction is being built.
  { workId: 'world-game', status: 'in_progress', age: 'fresh' },
  // Scenario 1/4: the conveyor is partly assembled; the rest is the tester's to finish.
  { workId: 'lesson-1-prologue', status: 'done', age: 'fresh' },
  { workId: 'lesson-inserts', status: 'done', age: 'fresh' },
  { workId: 'lesson-acceptance-criteria', status: 'done', age: 'fresh' },
  // Scenario 6: one active work changed longer ago than the threshold → asleep on a sofa.
  { workId: 'stand-sleeper', status: 'in_progress', age: 'stale' },
  // Scenario 6: a fresh work and a stale one → works at the fresh one.
  { workId: 'stand-stale', status: 'in_progress', age: 'stale' },
  // Scenario 6: four active works at the factory → buried under parts.
  { workId: 'stand-factory-1', status: 'in_progress', age: 'fresh' },
  { workId: 'stand-factory-2', status: 'delivering', age: 'fresh' },
  { workId: 'stand-factory-3', status: 'waiting', age: 'fresh' },
  { workId: 'stand-factory-4', status: 'in_progress', age: 'fresh' },
  // Scenario 6: six active works at the studio → a taller pile of papers.
  ...[1, 2, 3, 4, 5, 6].map((n): PlannedStatus => ({
    workId: `stand-studio-${n}`,
    status: 'in_progress',
    age: 'fresh',
  })),
  { workId: 'stand-fresh', status: 'in_progress', age: 'fresh' },
  // Scenario 1: a second person working at the factory, beside the buried one.
  { workId: 'lesson-1-media', status: 'in_progress', age: 'fresh' },
]

type SeedEnvironment = Record<string, string | undefined>

export class WorldAcceptanceSeedRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorldAcceptanceSeedRefusal'
  }
}

/** Three locks: not production, a conscious opt-in, and the stand's own world file. */
export function assertWorldAcceptanceSeedAllowed(env: SeedEnvironment): void {
  const productionMarker = [env.NODE_ENV, env.VERCEL_ENV, env.APP_ENV, env.DEPLOY_ENV].find(
    (value) => value?.trim().toLowerCase() === 'production',
  )
  if (productionMarker !== undefined) {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG} refuses production. Acceptance statuses belong only on the dev/acceptance stand.`,
    )
  }
  if (env.WORLD_ACCEPTANCE_SEED !== '1') {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG} is opt-in. Set WORLD_ACCEPTANCE_SEED=1 only for the intended stand database.`,
    )
  }
  if (env.WORLD_FILE?.trim() !== STAND_WORLD_FILE) {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG} seeds only the stand world: set WORLD_FILE=${STAND_WORLD_FILE} (the stand never reads the team's world file).`,
    )
  }
}

/**
 * The planned status of every current work of the stand file, with the change
 * time it should carry at `now`. Refuses a file that lacks a planned work.
 */
export function planStatuses(world: World, now: Date): Map<string, StatusRecord> {
  const ids = new Set(world.works.map((w) => w.id))
  const missing = PLAN.filter((p) => !ids.has(p.workId)).map((p) => p.workId)
  if (missing.length > 0) {
    throw new WorldAcceptanceSeedRefusal(
      `${STAND_WORLD_FILE} lacks the planned works ${missing.join(', ')} — restore them in the maps repo or update the seed plan.`,
    )
  }
  const staleAt = now.getTime() - (world.settings.stale_days + STALE_MARGIN_DAYS) * DAY_MS
  const plan = new Map<string, StatusRecord>()
  PLAN.forEach((p, i) => {
    // A minute apart, in plan order, so the newest change is the last entry.
    const base = p.age === 'stale' ? staleAt : now.getTime() - PLAN.length * MINUTE_MS
    plan.set(p.workId, { status: p.status, changedAt: new Date(base + i * MINUTE_MS) })
  })
  for (const work of world.works) {
    if (!plan.has(work.id)) plan.set(work.id, { status: 'not_started', changedAt: null })
  }
  return plan
}

/**
 * The scenario preconditions the seeded statuses must set up on the stand
 * world (spec 633 «Acceptance scenarios» 1, 4, 6), checked with the scene's own
 * derivations. Returns the problems; empty when all three are reproducible.
 */
export function checkAcceptanceScenarios(
  world: World,
  saved: ReadonlyMap<string, StatusRecord>,
  now: Date,
): string[] {
  const statuses: CurrentStatuses = currentStatuses(world, saved)
  const problems: string[] = []
  const status = (id: string) => statuses.get(id)?.status ?? 'not_started'
  const people = world.people.map((p) => ({ p, s: personState(world, p.id, statuses, now) }))
  const placeOf = new Map(world.places.map((p) => [p.id, p]))
  const regionOf = new Map(world.regions.map((r) => [r.id, r]))

  // Scenario 1.
  const capital = world.regions.find((r) => r.capital)
  if (!world.places.some((p) => p.region === capital?.id && p.construction))
    problems.push('scenario 1: no building under construction in the capital')
  const conveyors = world.places.filter((p) => p.kind === 'conveyor')
  if (!conveyors.some((c) => conveyorParts(world, c.id).some((w) => status(w.id) !== 'done')))
    problems.push('scenario 1: no conveyor lies in loose parts')
  if (
    !world.obstacles.some(
      (o) => o.kind === 'fence' && keyWorks(world, o.id).every((w) => !isStarted(status(w.id))),
    )
  )
    problems.push('scenario 1: no locked fence whose keys nobody has started')
  const fogged = world.regions.filter((r) => r.fog)
  const startedIn = (regionId: string) =>
    world.works.some((w) => placeOf.get(w.place)?.region === regionId && isStarted(status(w.id)))
  if (
    !world.obstacles.some(
      (o) => o.kind === 'wall' && regionOf.get(o.region)?.fog && !startedIn(o.region),
    )
  )
    problems.push('scenario 1: no wall stands in a fogged region with nothing started')
  if (fogged.length === 0 || !world.regions.some((r) => r.stage === 'later'))
    problems.push('scenario 1: no fogged or later-stage region')
  if (
    !world.places.some(
      (p) =>
        p.kind === 'studio' &&
        worksAt(world, p.id).some((w) => w.person === undefined) &&
        worksAt(world, p.id).every((w) => !isActive(status(w.id))),
    )
  )
    problems.push('scenario 1: no unlit studio with an empty chair')
  const atFactory = new Set(
    people
      .filter(({ s }) => s.shownWork && placeOf.get(s.shownWork.place)?.kind === 'factory')
      .map(({ p }) => p.id),
  )
  if (atFactory.size < 2) problems.push('scenario 1: fewer than two people working at the factory')

  // Scenario 4.
  for (const kind of ['wall', 'barrier', 'fence'] as const) {
    if (
      !world.obstacles.some(
        (o) =>
          o.kind === kind &&
          keyWorks(world, o.id).length > 0 &&
          keyWorks(world, o.id).some((w) => status(w.id) !== 'done'),
      )
    )
      problems.push(`scenario 4: no closed ${kind} with a key left to finish`)
  }
  const walls = new Set(world.obstacles.filter((o) => o.kind === 'wall').map((o) => o.id))
  if (!world.works.some((w) => w.waits_on !== undefined && walls.has(w.waits_on)))
    problems.push('scenario 4: no work waits on a fortress wall')

  // Scenario 6.
  if (!people.some(({ s }) => s.stale && s.activeWorks.length === 1))
    problems.push('scenario 6: nobody sleeps on a sofa (one active work, stale)')
  const pile = (material: 'parts' | 'papers') =>
    people
      .filter(({ s }) => s.overloaded && s.shownWork)
      .filter(({ s }) => {
        const place = placeOf.get(s.shownWork!.place)
        return place !== undefined && materialOf(place) === material
      })
      .map(({ s }) => s)
  const parts = pile('parts').filter((s) => s.activeWorks.length === 4)
  const papers = pile('papers').filter((s) => s.activeWorks.length === 6)
  if (parts.length === 0) problems.push('scenario 6: nobody is buried under parts with four works')
  if (papers.length === 0) problems.push('scenario 6: nobody is buried under papers with six works')
  if (
    !people.some(
      ({ s }) => s.shownWork && !s.stale && s.staleWorks.length > 0 && s.activeWorks.length === 2,
    )
  )
    problems.push('scenario 6: nobody works at a fresh work while a stale one waits')
  return problems
}

export type WorldAcceptanceSeedApi = {
  loadWorld: () => Promise<{
    world: World | null
    file: string
    example: boolean
    failure?: unknown
  }>
  readSavedStatuses: (worldKey: string) => Promise<Map<string, SavedWorkStatus>>
  overwriteWorkStatuses: (
    ctx: AuditContext,
    worldKey: string,
    rows: readonly SeededWorkStatus[],
  ) => Promise<void>
}

const PUBLIC_WORLD_API: WorldAcceptanceSeedApi = {
  loadWorld: () => getWorld({ bypass: true }),
  readSavedStatuses,
  overwriteWorkStatuses,
}

export type WorldAcceptanceSeedSummary = { file: string; written: number; reused: number }

/** Does the saved status already stand for the planned one (same status, same freshness)? */
function matches(
  world: World,
  saved: SavedWorkStatus | undefined,
  planned: StatusRecord,
  now: Date,
) {
  const status = saved?.status ?? 'not_started'
  if (status !== planned.status) return false
  if (!isActive(planned.status) || !saved) return true
  return isStale(world, saved, now) === isStale(world, planned, now)
}

/** Apply the plan to the stand world's statuses; a second run writes nothing. */
export async function seedWorldAcceptance(
  actorEmail: string,
  api: WorldAcceptanceSeedApi = PUBLIC_WORLD_API,
  now: Date = new Date(),
): Promise<WorldAcceptanceSeedSummary> {
  const load = await api.loadWorld()
  if (load.example) {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG}: the portal shows the public example (no PATH_MAPS_GITHUB_TOKEN) — nothing to seed.`,
    )
  }
  if (!load.file.endsWith(`· ${STAND_WORLD_FILE}`)) {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG}: the loaded world is ${load.file}, not ${STAND_WORLD_FILE}.`,
    )
  }
  if (!load.world || load.failure !== undefined) {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG}: ${load.file} is not readable as a valid world now — fix the file first.`,
    )
  }
  const world = load.world
  const plan = planStatuses(world, now)
  const problems = checkAcceptanceScenarios(world, plan, now)
  if (problems.length > 0) {
    throw new WorldAcceptanceSeedRefusal(
      `${TAG}: the plan does not set up the scenarios on ${load.file}:\n  ${problems.join('\n  ')}`,
    )
  }

  const saved = await api.readSavedStatuses(load.file)
  const rows: SeededWorkStatus[] = []
  for (const [workId, planned] of plan) {
    const current = saved.get(workId)
    if (matches(world, current, planned, now)) continue
    rows.push({
      workId,
      status: planned.status,
      statusChangedAt: planned.changedAt ? new Date(planned.changedAt) : now,
    })
  }
  const ctx: AuditContext = { actorEmail, source: SOURCE }
  if (rows.length > 0) await api.overwriteWorkStatuses(ctx, load.file, rows)
  return { file: load.file, written: rows.length, reused: plan.size - rows.length }
}

function actorFromEnv(env: SeedEnvironment): string {
  const email = (env.WORLD_ACCEPTANCE_ACTOR_EMAIL ?? env.E2E_ADMIN_USERNAME)?.trim()
  if (!email) {
    throw new WorldAcceptanceSeedRefusal(
      'Set WORLD_ACCEPTANCE_ACTOR_EMAIL (or E2E_ADMIN_USERNAME) so every seeded write has a readable audit actor.',
    )
  }
  return email
}

async function main(): Promise<void> {
  loadPlatformToolEnv()
  assertWorldAcceptanceSeedAllowed(process.env)
  const summary = await seedWorldAcceptance(actorFromEnv(process.env))
  console.log(`\n▶ ${TAG}`)
  console.log(`  world: ${summary.file}`)
  console.log(`  statuses: ${summary.written} written · ${summary.reused} already in place\n`)
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : ''
const selfPath = resolve(fileURLToPath(import.meta.url))
if (
  invokedPath &&
  invokedPath === selfPath &&
  import.meta.url === pathToFileURL(invokedPath).href
) {
  main()
    .then(() => closePlatformDb())
    .catch(async (error: unknown) => {
      console.error(`\n✗ ${TAG} FAILED: ${(error as Error)?.message ?? String(error)}`)
      await closePlatformDb().catch(() => undefined)
      process.exit(1)
    })
}
