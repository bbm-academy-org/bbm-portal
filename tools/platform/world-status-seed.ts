#!/usr/bin/env node
/**
 * The one-time initial status seed of a team world (#732, spec 633 «The
 * initial statuses of the team world»).
 *
 * Statuses live in the portal (`core.world_work_status`), not in the world file,
 * so a world rebuilt with new work ids starts with every work «не начато»
 * (EARS-859). This command puts the state the team's own evidence shows —
 * meetings, chat, the tracker — in place ONCE, from a committed plan file, so
 * the world opens on the real state; from then on people keep it current in the
 * game. Dry run by default; `--apply` writes:
 *
 *   pnpm platform:world:status-seed docs/world-seeds/2026-12-11-bbm.json
 *   pnpm platform:world:status-seed docs/world-seeds/2026-12-11-bbm.json --apply
 *
 * Refuses a plan whose ids are not all works of the loaded world file, the
 * public example, an invalid file and a loaded file other than the plan's.
 * Writes go through `@/lib/world` (`seedWorkStatuses`) in one attributed
 * transaction whose author is the service member «BBMka (по встречам)» — a
 * registry row that is not a person — so the card shows who set the status and
 * the edit journal records every write (EARS-864). A status somebody else set is
 * never overwritten, and a rerun writes nothing.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { z } from 'zod'

import { closePlatformDb } from '@/lib/platform/db/client'
import {
  getWorld,
  seedWorkStatuses,
  WORK_STATUS_LABELS,
  WORK_STATUSES,
  type ProposedWorkStatus,
  type SeedAuthor,
  type SeedRunResult,
  type World,
} from '@/lib/world'

import { loadPlatformToolEnv } from './load-env.mjs'

const TAG = 'platform:world:status-seed'
const SOURCE = 'cli:world-status-seed'

/**
 * The service member every seeded status is attributed to. The `.invalid`
 * domain (RFC 2606) can never be anybody's sign-in address, so no person can
 * ever act as it; the registry keeps it inactive.
 */
export const SEED_AUTHOR: SeedAuthor = {
  email: 'world-status-seed@bbmka.invalid',
  name: 'BBMka (по встречам)',
  slug: 'bbmka-world-status-seed',
  role: 'Служебная запись, не человек: начальные статусы игрового мира по встречам команды (#732)',
}

export class WorldStatusSeedRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorldStatusSeedRefusal'
  }
}

const planSchema = z
  .object({
    world_file: z.string().trim().min(1),
    as_of: z.iso.date(),
    note: z.string().optional(),
    works: z
      .array(
        z
          .object({
            id: z.string().trim().min(1),
            status: z.enum(WORK_STATUSES),
            changed_at: z.iso.datetime({ offset: true }).nullable(),
            reason: z.string().trim().min(1),
            source: z.string().trim().min(1),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()

export type WorldStatusPlan = z.infer<typeof planSchema>

/** Parse and check a plan file's content; every problem is named. */
export function parsePlan(text: string, now: Date): WorldStatusPlan {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    throw new WorldStatusSeedRefusal(`the plan is not JSON: ${(error as Error).message}`)
  }
  const parsed = planSchema.safeParse(json)
  if (!parsed.success) {
    throw new WorldStatusSeedRefusal(
      `the plan is malformed:\n  ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ')}`,
    )
  }
  const plan = parsed.data
  const problems: string[] = []
  const seen = new Set<string>()
  for (const work of plan.works) {
    if (seen.has(work.id)) problems.push(`${work.id}: listed twice`)
    seen.add(work.id)
    if (work.status === 'not_started' && work.changed_at !== null)
      problems.push(`${work.id}: «не начато» carries no change time (changed_at: null)`)
    if (work.status !== 'not_started' && work.changed_at === null)
      problems.push(`${work.id}: a started status needs the date of its evidence (changed_at)`)
    if (work.changed_at !== null && new Date(work.changed_at).getTime() > now.getTime())
      problems.push(`${work.id}: changed_at ${work.changed_at} is in the future`)
  }
  if (problems.length > 0) {
    throw new WorldStatusSeedRefusal(`the plan is inconsistent:\n  ${problems.join('\n  ')}`)
  }
  return plan
}

/** The plan as store rows — refused unless every id is a work of the loaded world. */
export function proposedStatuses(plan: WorldStatusPlan, world: World): ProposedWorkStatus[] {
  const ids = new Set(world.works.map((w) => w.id))
  const unknown = plan.works.filter((w) => !ids.has(w.id)).map((w) => w.id)
  if (unknown.length > 0) {
    throw new WorldStatusSeedRefusal(
      `the plan names works that are not in ${plan.world_file}: ${unknown.join(', ')} — nothing was written.`,
    )
  }
  return plan.works.map((w) => ({
    workId: w.id,
    status: w.status,
    statusChangedAt: w.changed_at === null ? null : new Date(w.changed_at),
  }))
}

export type WorldStatusSeedApi = {
  loadWorld: () => Promise<{
    world: World | null
    file: string
    example: boolean
    failure?: unknown
  }>
  seedWorkStatuses: typeof seedWorkStatuses
}

const PUBLIC_WORLD_API: WorldStatusSeedApi = {
  loadWorld: () => getWorld({ bypass: true }),
  seedWorkStatuses,
}

export type WorldStatusSeedReport = {
  file: string
  result: SeedRunResult
  /** Works of the file the plan does not name — left as they are. */
  unplanned: string[]
}

/** Load the world, check the plan against it, and run the seed (dry unless `apply`). */
export async function seedWorldStatuses(
  plan: WorldStatusPlan,
  options: { apply: boolean },
  api: WorldStatusSeedApi = PUBLIC_WORLD_API,
): Promise<WorldStatusSeedReport> {
  const load = await api.loadWorld()
  if (load.example) {
    throw new WorldStatusSeedRefusal(
      'the portal shows the public example (no PATH_MAPS_GITHUB_TOKEN) — nothing to seed.',
    )
  }
  if (!load.file.endsWith(`· ${plan.world_file}`)) {
    throw new WorldStatusSeedRefusal(
      `the loaded world is ${load.file}, the plan is for ${plan.world_file} — nothing was written.`,
    )
  }
  if (!load.world || load.failure !== undefined) {
    throw new WorldStatusSeedRefusal(
      `${load.file} is not readable as a valid world now — fix the file first.`,
    )
  }
  const rows = proposedStatuses(plan, load.world)
  const planned = new Set(rows.map((r) => r.workId))
  const result = await api.seedWorkStatuses({
    worldKey: load.file,
    author: SEED_AUTHOR,
    source: SOURCE,
    rows,
    apply: options.apply,
  })
  return {
    file: load.file,
    result,
    unplanned: load.world.works.filter((w) => !planned.has(w.id)).map((w) => w.id),
  }
}

const DECISION_LABEL = {
  insert: 'write (new)',
  update: 'write (the seed’s own earlier status)',
  in_place: 'in place',
  kept: 'KEPT — set by a person, not touched',
} as const

/** The plan diff, one line per work, then the counts. */
export function formatReport(report: WorldStatusSeedReport): string {
  const { result } = report
  const lines = [
    `world: ${report.file}`,
    `mode: ${result.applied ? 'APPLIED' : 'dry run (rolled back, nothing written)'}`,
    `author: ${SEED_AUTHOR.name} <${SEED_AUTHOR.email}>${result.author.created ? ' — new registry row' : ''}`,
    '',
  ]
  for (const row of result.rows) {
    const b = row.before
    const was =
      b.version === 0
        ? 'не начато (never changed)'
        : `${WORK_STATUS_LABELS[b.status]} v${b.version} by ${b.changedBy ?? 'unknown'} at ${b.changedAt?.toISOString() ?? '—'}`
    const to = `${WORK_STATUS_LABELS[row.planned.status]}${row.planned.statusChangedAt ? ` at ${row.planned.statusChangedAt.toISOString()}` : ''}`
    lines.push(`  ${row.planned.workId}: ${was} → ${to} · ${DECISION_LABEL[row.decision]}`)
  }
  const count = (d: keyof typeof DECISION_LABEL) =>
    result.rows.filter((r) => r.decision === d).length
  lines.push(
    '',
    `written ${count('insert') + count('update')} (new ${count('insert')}, updated ${count('update')}) · in place ${count('in_place')} · kept ${count('kept')}`,
  )
  if (report.unplanned.length > 0)
    lines.push(`not in the plan, left as they are: ${report.unplanned.join(', ')}`)
  return lines.join('\n')
}

export function parseArgs(argv: readonly string[]): { planPath: string; apply: boolean } {
  const apply = argv.includes('--apply')
  const rest = argv.filter((a) => a !== '--apply')
  const unknownFlag = rest.find((a) => a.startsWith('--'))
  if (unknownFlag) throw new WorldStatusSeedRefusal(`unknown flag ${unknownFlag}`)
  if (rest.length !== 1) {
    throw new WorldStatusSeedRefusal(`usage: pnpm ${TAG} <plan.json> [--apply]`)
  }
  return { planPath: rest[0], apply }
}

async function main(): Promise<void> {
  loadPlatformToolEnv()
  const { planPath, apply } = parseArgs(process.argv.slice(2))
  const plan = parsePlan(readFileSync(resolve(planPath), 'utf8'), new Date())
  const report = await seedWorldStatuses(plan, { apply })
  console.log(`\n▶ ${TAG}\n${formatReport(report)}\n`)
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
