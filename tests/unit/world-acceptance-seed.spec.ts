import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  currentStatuses,
  parseWorld,
  personState,
  placeWorld,
  revealedGround,
  WORLD_STAND_FIXTURE_FILE,
  type World,
} from '@/lib/world'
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
 * (spec 633 slice 7, #644; roads, derived fog and obstacles across roads, #672).
 * The fixture is the stand world in the new format — the stand file's geometry
 * and every planned work id; the real stand file lives in the private maps repo.
 */

const NOW = new Date('2026-12-01T12:00:00Z')
const DAY = 86_400_000
const STAND_LABEL = `bbm-academy-org/path-maps@main · ${STAND_WORLD_FILE}`
const ACTOR = 'acceptance-owner@bbm.academy'

function fixtureWorld(): World {
  const source = readFileSync(resolve(__dirname, '../fixtures/world/stand-acceptance.yaml'), 'utf8')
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

  describe('the committed stand world through its switch (#812)', () => {
    const fixture = { WORLD_ACCEPTANCE_SEED: '1', WORLD_SOURCE: 'stand-fixture' }

    it('is accepted with the opt-in', () => {
      expect(() => assertWorldAcceptanceSeedAllowed(fixture)).not.toThrow()
    })

    it.each([
      ['production', { ...fixture, NODE_ENV: 'production' }, /refuses production/],
      ['production by a deploy marker', { ...fixture, DEPLOY_ENV: 'production' }, /production/],
      ['a missing opt-in', { WORLD_SOURCE: 'stand-fixture' }, /WORLD_ACCEPTANCE_SEED=1/],
      ['another value of the switch', { ...fixture, WORLD_SOURCE: 'example' }, /WORLD_FILE=/],
      [
        'a repository token, which makes the team’s world the shown one',
        { ...fixture, PATH_MAPS_GITHUB_TOKEN: 'x' },
        /WORLD_FILE=/,
      ],
    ])('still refuses %s', (_case, env, message) => {
      expect(() => assertWorldAcceptanceSeedAllowed(env)).toThrow(message)
    })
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

  it('scenario 1 (#672): the pilot road walked to the platform site, the barrier in its patch, the rest under fog', () => {
    const world = fixtureWorld()
    const placed = placeWorld(world)
    if (!placed.ok) throw new Error(placed.errors.join('\n'))
    const { layout } = placed
    const ground = revealedGround(world, layout, currentStatuses(world, planStatuses(world, NOW)))
    const cell = (id: string) => ({ x: layout.objects[id].x, y: layout.objects[id].y })
    const pilot = layout.roads.find((r) => r.id === 'pilot-road')!
    const stopAt = (id: string) => pilot.stops.find((s) => s.id === id)!.index
    // The pilot road is the only walked road, up to the platform site.
    expect([...ground.frontiers]).toEqual([['pilot-road', stopAt('platform-site')]])
    expect(pilot.path.slice(0, stopAt('platform-site') + 1).every((c) => ground.has(c))).toBe(true)
    // Three roads, three separate exits.
    expect(new Set(layout.roads.map((r) => `${r.exit.side}:${r.exit.cell}`)).size).toBe(3)
    expect(ground.has(cell('nmo-barrier'))).toBe(true)
    expect(ground.has(cell('podcast-studio'))).toBe(true)
    expect(ground.has(cell('doctors-fence'))).toBe(false)
    expect(ground.has(cell('pharma-wall'))).toBe(false)
    expect(ground.has(cell('pharma-hall'))).toBe(false)
  })

  it('refuses a stand whose barrier sits under fog, naming scenario 1', async () => {
    // The barrier moved off the walked stretch: across the pilot road beyond the
    // doctors' fence, in the doctors' land where nothing is started.
    const world = fixtureWorld()
    const moved: World = {
      ...world,
      obstacles: world.obstacles.map((o) =>
        o.id === 'nmo-barrier' ? { ...o, region: 'doctors-land' } : o,
      ),
      roads: world.roads.map((r) =>
        r.id === 'pilot-road'
          ? { ...r, via: [...r.via.filter((id) => id !== 'nmo-barrier'), 'nmo-barrier'] }
          : r,
      ),
    }
    const placed = placeWorld(moved)
    expect(placed.ok ? [] : placed.errors).toEqual([])
    const problems = checkAcceptanceScenarios(moved, planStatuses(moved, NOW), NOW)
    expect(problems.join('\n')).toMatch(/scenario 1: .*barrier.*fog/)
    await expect(seedWorldAcceptance(ACTOR, fakeApi(moved).api, NOW)).rejects.toThrow(
      /scenario 1: .*barrier/,
    )
  })

  it('accepts a stand whose barrier name tag reaches into the fog: the barrier is still drawn (EARS-841, #684)', async () => {
    // On the stand the barrier stands near the fog edge, the yards of the people
    // beside it push its column out, and the original long title runs its tag
    // past the revealed ground. The scene draws an obstacle whenever its cell and
    // body are revealed; its tag may run over the fog's soft edge (#684).
    const world = fixtureWorld()
    const long: World = {
      ...world,
      obstacles: world.obstacles.map((o) =>
        o.id === 'nmo-barrier' ? { ...o, title: 'Шлагбаум аккредитации НМО' } : o,
      ),
      people: world.people.map((p) => ({ ...p, name: `${p.name} Длинноименная Стендовая` })),
    }
    expect(checkAcceptanceScenarios(long, planStatuses(long, NOW), NOW)).toEqual([])
    await expect(seedWorldAcceptance(ACTOR, fakeApi(long).api, NOW)).resolves.toBeDefined()
  })

  it('refuses a stand whose pharma fortress is revealed, naming scenario 1', async () => {
    // A planned started work that waits on the fortress reveals it.
    const world = fixtureWorld()
    const revealing: World = {
      ...world,
      works: world.works.map((w) =>
        w.id === 'stand-fresh' ? { ...w, waits_on: 'pharma-wall' } : w,
      ),
    }
    const problems = checkAcceptanceScenarios(revealing, planStatuses(revealing, NOW), NOW)
    expect(problems.join('\n')).toMatch(/scenario 1: .*fortress/)
    await expect(seedWorldAcceptance(ACTOR, fakeApi(revealing).api, NOW)).rejects.toThrow(
      /scenario 1: .*fortress/,
    )
  })

  it('refuses a stand whose pilot road is not walked up to the platform site, naming scenario 1', () => {
    // Without a started work at the platform site the walked frontier stops short of it.
    const world = fixtureWorld()
    const plan = planStatuses(world, NOW)
    for (const w of world.works) {
      if (w.place === 'platform-site') plan.set(w.id, { status: 'not_started', changedAt: null })
    }
    expect(checkAcceptanceScenarios(world, plan, NOW).join('\n')).toMatch(
      /scenario 1: .*pilot road.*platform site/,
    )
  })

  it('scenario 4: the fortress waiter and the doctors’ fence key are left not started', () => {
    const world = fixtureWorld()
    const plan = planStatuses(world, NOW)
    expect(plan.get('promomed-podcast')?.status).toBe('not_started')
    expect(plan.get('ds-new-version-prod')?.status).toBe('not_started')
    const started = new Map(plan)
    started.set('ds-new-version-prod', { status: 'in_progress', changedAt: NOW })
    expect(checkAcceptanceScenarios(world, started, NOW).join('\n')).toMatch(/scenario 4: .*fence/)
  })

  it('refuses a stand world that lacks a planned work, naming the missing ids', () => {
    const world = fixtureWorld()
    const without = { ...world, works: world.works.filter((w) => w.id !== 'stand-sleeper') }
    expect(() => planStatuses(without, NOW)).toThrow(/stand-sleeper/)
  })

  it.each([STAND_LABEL, WORLD_STAND_FIXTURE_FILE])(
    'names the loaded file %s when it lacks a planned work',
    async (file) => {
      const world = fixtureWorld()
      const without = { ...world, works: world.works.filter((w) => w.id !== 'stand-sleeper') }
      const { api, writes } = fakeApi(without, file)
      const refusal = await seedWorldAcceptance(ACTOR, api, NOW).catch((e: Error) => e.message)
      expect(refusal).toContain(`${file} lacks the planned works stand-sleeper`)
      expect(writes).toEqual([])
    },
  )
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

  it('seeds the committed stand world under its own label (#812)', async () => {
    const { api, writes } = fakeApi(fixtureWorld(), WORLD_STAND_FIXTURE_FILE)
    await seedWorldAcceptance(ACTOR, api, NOW)
    expect(writes.map((w) => w.worldKey)).toEqual([WORLD_STAND_FIXTURE_FILE])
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
    for (const file of [
      'tests/fixtures/world/stand-mini.yaml',
      `bbm-academy-org/path-maps@main · ${WORLD_STAND_FIXTURE_FILE}`,
    ])
      await expect(seedWorldAcceptance(ACTOR, fakeApi(world, file).api, NOW)).rejects.toThrow(
        /the loaded world is/,
      )
  })
})
