import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { currentStatuses, parseWorld, personState, type World } from '@/lib/world'
import type { SavedWorkStatus } from '@/lib/world'

import {
  assertWorldAcceptanceSeedAllowed,
  checkAcceptanceScenarios,
  planStatuses,
  seedWorldAcceptance,
  STAND_WORLD_FILE,
  WorldAcceptanceSeedRefusal,
  type SeededWorkStatus,
  type WorldAcceptanceSeedApi,
} from '../../tools/platform/world-acceptance-seed'

/**
 * The stand status seed for the game world's acceptance scenarios 1, 4 and 6
 * (spec 633 slice 7, #644). The fixture is a minimal stand world carrying every
 * planned work id; the real stand file lives in the private maps repo.
 */

const NOW = new Date('2026-12-01T12:00:00Z')
const DAY = 86_400_000
const STAND_LABEL = `bbm-academy-org/path-maps@main · ${STAND_WORLD_FILE}`
const ACTOR = 'acceptance-owner@bbm.academy'

function fixtureWorld(): World {
  const source = readFileSync(resolve(__dirname, '../fixtures/world/stand-mini.yaml'), 'utf8')
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return parsed.world
}

/** An in-memory status table behind the seed's three doors. */
function fakeApi(world: World, file = STAND_LABEL, example = false) {
  const rows = new Map<string, SavedWorkStatus>()
  const writes: Array<{ ctx: unknown; worldKey: string; rows: SeededWorkStatus[] }> = []
  const api: WorldAcceptanceSeedApi = {
    loadWorld: vi.fn(async () => ({ world, file, example })),
    readSavedStatuses: vi.fn(async () => new Map(rows)),
    overwriteWorkStatuses: vi.fn(async (ctx, worldKey, seeded) => {
      writes.push({ ctx, worldKey, rows: seeded })
      for (const r of seeded) {
        rows.set(r.workId, {
          workId: r.workId,
          status: r.status,
          changedAt: r.statusChangedAt,
          version: (rows.get(r.workId)?.version ?? 0) + 1,
          changedBy: ACTOR,
        })
      }
    }),
  }
  return { api, rows, writes }
}

describe('world acceptance seed — locks', () => {
  const allowed = { WORLD_ACCEPTANCE_SEED: '1', WORLD_FILE: STAND_WORLD_FILE }

  it('refuses a production environment even with the opt-in', () => {
    expect(() => assertWorldAcceptanceSeedAllowed({ ...allowed, NODE_ENV: 'production' })).toThrow(
      WorldAcceptanceSeedRefusal,
    )
    expect(() => assertWorldAcceptanceSeedAllowed({ ...allowed, APP_ENV: 'Production' })).toThrow(
      /production/,
    )
  })

  it('is opt-in', () => {
    expect(() => assertWorldAcceptanceSeedAllowed({ WORLD_FILE: STAND_WORLD_FILE })).toThrow(
      /WORLD_ACCEPTANCE_SEED=1/,
    )
  })

  it('EARS-811: the seed works only against the stand file, never the team’s world', () => {
    expect(() => assertWorldAcceptanceSeedAllowed({ WORLD_ACCEPTANCE_SEED: '1' })).toThrow(
      /worlds\/stand\.yaml/,
    )
    expect(() =>
      assertWorldAcceptanceSeedAllowed({
        WORLD_ACCEPTANCE_SEED: '1',
        WORLD_FILE: 'worlds/bbm.yaml',
      }),
    ).toThrow(/worlds\/stand\.yaml/)
    expect(() => assertWorldAcceptanceSeedAllowed(allowed)).not.toThrow()
  })
})

describe('world acceptance seed — the plan', () => {
  it('makes scenarios 1, 4 and 6 hold on the stand world', () => {
    const world = fixtureWorld()
    const statuses = planStatuses(world, NOW)
    expect(checkAcceptanceScenarios(world, statuses, NOW)).toEqual([])

    const current = currentStatuses(world, statuses)
    // Scenario 6: asleep on a sofa (one stale active work).
    const sonya = personState(world, 'stand-sonya', current, NOW)
    expect(sonya.shownWork?.id).toBe('stand-sleeper')
    expect(sonya.stale).toBe(true)
    // Four active works at the factory → buried under parts; six at the studio → a taller pile.
    const fedor = personState(world, 'stand-fedor', current, NOW)
    const polina = personState(world, 'stand-polina', current, NOW)
    expect(fedor.activeWorks).toHaveLength(4)
    expect(fedor.overloaded && polina.overloaded).toBe(true)
    expect(polina.activeWorks).toHaveLength(6)
    expect(polina.overBy).toBeGreaterThan(fedor.overBy)
    // A fresh work and a stale one: works at the fresh one, the stale one only in problems.
    const dima = personState(world, 'stand-dima', current, NOW)
    expect(dima.shownWork?.id).toBe('stand-fresh')
    expect(dima.stale).toBe(false)
    expect(dima.staleWorks.map((w) => w.id)).toEqual(['stand-stale'])
  })

  it('reports the broken scenario when the statuses do not set it up', () => {
    const world = fixtureWorld()
    const nothing = currentStatuses(world, new Map())
    const problems = checkAcceptanceScenarios(world, nothing, NOW)
    expect(problems.join('\n')).toMatch(/scenario 6/)
    expect(problems.join('\n')).toMatch(/scenario 1/)
  })

  it('refuses a stand world that lacks a planned work, naming the missing ids', () => {
    const world = fixtureWorld()
    const without = { ...world, works: world.works.filter((w) => w.id !== 'stand-sleeper') }
    expect(() => planStatuses(without, NOW)).toThrow(/stand-sleeper/)
  })
})

describe('world acceptance seed — applying it', () => {
  it('writes every planned status under the stand file key, stale ones older than the threshold', async () => {
    const world = fixtureWorld()
    const { api, writes } = fakeApi(world)
    const summary = await seedWorldAcceptance(ACTOR, api, NOW)

    expect(writes).toHaveLength(1)
    expect(writes[0].worldKey).toBe(STAND_LABEL)
    expect(writes[0].ctx).toEqual({ actorEmail: ACTOR, source: 'cli:world-acceptance-seed' })
    const byId = new Map(writes[0].rows.map((r) => [r.workId, r]))
    const ageDays = (id: string) => (NOW.getTime() - byId.get(id)!.statusChangedAt.getTime()) / DAY
    expect(byId.get('stand-sleeper')?.status).toBe('in_progress')
    expect(ageDays('stand-sleeper')).toBeGreaterThan(world.settings.stale_days)
    expect(ageDays('stand-fresh')).toBeLessThan(1)
    // Works the plan leaves alone and that have no row are not written (no row = «не начато»).
    expect(byId.has('ds-new-version-prod')).toBe(false)
    expect(summary.written).toBe(writes[0].rows.length)
  })

  it('is idempotent: a second run writes nothing', async () => {
    const world = fixtureWorld()
    const { api, writes } = fakeApi(world)
    await seedWorldAcceptance(ACTOR, api, NOW)
    const second = await seedWorldAcceptance(ACTOR, api, new Date(NOW.getTime() + 60_000))
    expect(second.written).toBe(0)
    expect(writes).toHaveLength(1)
  })

  it('restores the acceptance state after a run: a tester-changed work goes back, a removed work is kept', async () => {
    const world = fixtureWorld()
    const { api, rows } = fakeApi(world)
    await seedWorldAcceptance(ACTOR, api, NOW)
    const later = new Date(NOW.getTime() + DAY)
    rows.set('biotechnos-meeting', {
      workId: 'biotechnos-meeting',
      status: 'done',
      changedAt: later,
      version: 1,
      changedBy: ACTOR,
    })
    rows.set('gone-from-file', {
      workId: 'gone-from-file',
      status: 'done',
      changedAt: later,
      version: 1,
      changedBy: ACTOR,
    })

    const rerun = await seedWorldAcceptance(ACTOR, api, later)
    expect(rerun.written).toBe(1)
    expect(rows.get('biotechnos-meeting')?.status).toBe('not_started')
    expect(rows.get('gone-from-file')?.status).toBe('done')
  })

  it('refuses the public example and any file other than the stand file', async () => {
    const world = fixtureWorld()
    await expect(
      seedWorldAcceptance(ACTOR, fakeApi(world, 'content/world/example.yaml', true).api, NOW),
    ).rejects.toThrow(/example/)
    await expect(
      seedWorldAcceptance(
        ACTOR,
        fakeApi(world, 'bbm-academy-org/path-maps@main · worlds/bbm.yaml').api,
        NOW,
      ),
    ).rejects.toThrow(/worlds\/stand\.yaml/)
  })
})
