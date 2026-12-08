// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildScene,
  sceneryBox,
  growForest,
  clipToFog,
  currentStatuses,
  FOG_EDGE,
  spriteBox,
  spriteOnRevealed,
  standsOnRevealed,
  drawnOnRevealed,
  placeWorld,
  tagBox,
  parseWorld,
  personState,
  REVEAL_GOAL_RADIUS,
  REVEAL_WORK_RADIUS,
  revealedGround,
  waitTarget,
  worldPanels,
  worldProblems,
  type Cell,
  type CurrentStatuses,
  type PanelStatus,
  type SceneModel,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'

import { fogViolations } from './fixtures/world-fog-invariant'
import { revealEverything } from './fixtures/world-reveal'
import { planStatuses } from '../../tools/platform/world-acceptance-seed'

/**
 * The derived fog of spec 633 slice 10d (#671; «Terms», EARS-834/835/808/868/882):
 * the revealed ground as a pure function of the file, its layout and the
 * statuses — the capital, a patch of `REVEAL_WORK_RADIUS` around every started
 * current work's place and the obstacle it opens or waits on, each goal's 3×3
 * patch, and each road up to its walked frontier — with fog over everything
 * else and nothing of the scene on it. The stand's geometry is
 * `tests/fixtures/world/stand-roads.yaml` (a copy of path-maps#4's
 * `worlds/stand.yaml` with invented titles and works).
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const STAND = read('tests/fixtures/world/stand-roads.yaml')
const EXAMPLE = read('content/world/example.yaml')
const NOW = new Date('2026-12-02T12:00:00Z')

function load(source: string): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}

type Seed = Record<string, WorkStatus | [WorkStatus, number]>

function statusesOf(world: World, seed: Seed): CurrentStatuses {
  const saved = new Map<string, StatusRecord>(
    Object.entries(seed).map(([id, value]) => {
      const [status, days] = Array.isArray(value) ? value : [value, 0]
      return [id, { status, changedAt: new Date(NOW.getTime() - days * 86_400_000) }]
    }),
  )
  return currentStatuses(world, saved)
}

const key = (c: Cell) => `${c.x},${c.y}`
const sorted = (keys: Iterable<string>) => [...keys].sort()

/** The ground within `radius` of `at`, written out from the spec's words (Euclidean, centre to centre). */
function disc(at: Cell, radius: number): string[] {
  const out: string[] = []
  for (let y = at.y - 4; y <= at.y + 4; y += 1) {
    for (let x = at.x - 4; x <= at.x + 4; x += 1) {
      if (Math.hypot(x - at.x, y - at.y) <= radius) out.push(key({ x, y }))
    }
  }
  return out
}

function capitalCells(world: World, layout: WorldLayout): string[] {
  const capital = layout.regions[world.regions.find((r) => r.capital)!.id]
  const out: string[] = []
  for (let y = 0; y < capital.size; y += 1) {
    for (let x = 0; x < capital.size; x += 1) out.push(key({ x: capital.x + x, y: capital.y + y }))
  }
  return out
}

const cellOf = (layout: WorldLayout, id: string): Cell => ({
  x: layout.objects[id].x,
  y: layout.objects[id].y,
})
const roadOf = (layout: WorldLayout, id: string) => layout.roads.find((r) => r.id === id)!

/** The fog invariant's road lines at each run's ENDS into fog: its first and last segment there (#687). */
function endViolations(model: SceneModel, layout: WorldLayout): string[] {
  const ends = model.roads.flatMap((run) => {
    const path = roadOf(layout, run.id).path
    const from = path.findIndex((c) => key(c) === key(run.cells[0]))
    const to = from + run.cells.length - 1
    const p = run.points
    return [
      ...(from > 0 ? [{ ...run, points: p.slice(0, 2) }] : []),
      ...(to < path.length - 1 ? [{ ...run, points: p.slice(-2) }] : []),
    ]
  })
  return fogViolations({ ...model, sprites: [], scenery: [], streets: [], roads: ends }).filter(
    (v) => v.startsWith('road'),
  )
}
const stopIndex = (layout: WorldLayout, road: string, stop: string) =>
  roadOf(layout, road).stops.find((s) => s.id === stop)!.index

describe('the revealed ground (spec 633 «Terms», #671)', () => {
  const { world, layout } = load(STAND)
  const ground = (seed: Seed) => revealedGround(world, layout, statusesOf(world, seed))
  const baseline = [
    ...capitalCells(world, layout),
    ...world.goals.flatMap((g) => disc(cellOf(layout, g.id), REVEAL_GOAL_RADIUS)),
  ]

  it('EARS-834: the radii are the spec constants — a goal patch is 3×3, a work patch 29 cells', () => {
    expect(REVEAL_WORK_RADIUS).toBe(3)
    expect(REVEAL_GOAL_RADIUS).toBe(1.5)
    expect(disc({ x: 0, y: 0 }, REVEAL_GOAL_RADIUS)).toHaveLength(9)
    expect(disc({ x: 0, y: 0 }, REVEAL_WORK_RADIUS)).toHaveLength(29)
  })

  it('EARS-834/835: with no work started, only the capital and the goal patches are revealed', () => {
    expect(sorted(ground({}).keys)).toEqual(sorted(new Set(baseline)))
  })

  it('EARS-835: for fixed statuses the revealed ground is exactly the expected cell set', () => {
    // The platform site (a stop of the pilot road) under construction: its patch
    // and the pilot road from its capital exit up to the stop's road cell.
    const seed: Seed = { 'platform-work': 'in_progress', 'wall-key': 'waiting' }
    const pilot = roadOf(layout, 'pilot-road')
    const pharma = roadOf(layout, 'pharma-road')
    const expected = new Set([
      ...baseline,
      ...disc(cellOf(layout, 'platform-site'), REVEAL_WORK_RADIUS),
      ...pilot.path.slice(0, stopIndex(layout, 'pilot-road', 'platform-site') + 1).map(key),
      // «жду другую сторону» on the pharma wall's key: its place (the pharma
      // hall) and the wall it opens, and the pharma road up to the wall.
      ...disc(cellOf(layout, 'pharma-hall'), REVEAL_WORK_RADIUS),
      ...disc(cellOf(layout, 'pharma-wall'), REVEAL_WORK_RADIUS),
      ...pharma.path.slice(0, stopIndex(layout, 'pharma-road', 'pharma-wall') + 1).map(key),
    ])
    expect(sorted(ground(seed).keys)).toEqual(sorted(expected))
  })

  it('EARS-835: a work set back to «не начато» shrinks the revealed ground again — nothing is stored', () => {
    const started = ground({ 'platform-work': 'in_progress' })
    expect(started.keys.size).toBeGreaterThan(new Set(baseline).size)
    expect(sorted(ground({ 'platform-work': 'not_started' }).keys)).toEqual(
      sorted(new Set(baseline)),
    )
    // «готово» is still started: the ground it revealed stays revealed.
    expect(sorted(ground({ 'platform-work': 'done' }).keys)).toEqual(sorted(started.keys))
  })

  it('EARS-834: the capital is always fully revealed and each goal shows its 3×3 patch, whatever the statuses', () => {
    for (const seed of [{}, { 'fence-key': 'done' }, { 'barrier-key': 'waiting' }] as Seed[]) {
      const g = ground(seed)
      for (const c of capitalCells(world, layout)) expect(g.keys.has(c)).toBe(true)
      for (const goal of world.goals) {
        for (const c of disc(cellOf(layout, goal.id), REVEAL_GOAL_RADIUS)) {
          expect(g.keys.has(c), `${goal.id} ${c}`).toBe(true)
        }
      }
    }
  })

  it('EARS-834: a goal patch never reveals the obstacle right before it (EARS-827 puts it two cells away)', () => {
    // The pharma goal stands two cells beyond the pharma wall.
    const wall = cellOf(layout, 'pharma-wall')
    const goal = cellOf(layout, 'pharma-sponsorship')
    expect(Math.hypot(wall.x - goal.x, wall.y - goal.y)).toBeGreaterThan(REVEAL_GOAL_RADIUS)
    expect(ground({}).has(wall)).toBe(false)
    // Neither the road towards the goal: nobody has walked it.
    const pharma = roadOf(layout, 'pharma-road')
    const fogged = pharma.path.filter((c) => !ground({}).has(c))
    expect(fogged.length).toBeGreaterThan(pharma.path.length / 2)
  })
})

describe('the walked frontier (EARS-808)', () => {
  const { world, layout } = load(STAND)
  const ground = (seed: Seed) => revealedGround(world, layout, statusesOf(world, seed))
  const pilot = roadOf(layout, 'pilot-road')
  const barrier = stopIndex(layout, 'pilot-road', 'nmo-barrier')
  const fence = stopIndex(layout, 'pilot-road', 'doctors-fence')
  /** Every work at a stop of the pilot road up to the НМО barrier (its key included). */
  const upToBarrier: Seed = {
    'conveyor-part': 'in_progress',
    'platform-work': 'in_progress',
    'barrier-key': 'in_progress',
  }
  /** The longest run of revealed cells from the capital exit. */
  const walked = (seed: Seed) => {
    const g = ground(seed)
    const first = pilot.path.findIndex((c) => !g.has(c))
    return first === -1 ? pilot.path.length : first
  }

  it('EARS-808: with every work up to the НМО barrier started, the pilot road is one revealed run from the capital exit to the barrier', () => {
    expect(ground(upToBarrier).frontiers.get('pilot-road')).toBe(barrier)
    expect(walked(upToBarrier)).toBeGreaterThan(barrier)
    // The scene draws that run as one road from the capital exit to the barrier's patch.
    const model = scene(world, layout, upToBarrier)
    const runs = model.roads.filter((r) => r.id === 'pilot-road')
    expect(runs[0].cells.slice(0, barrier + 1).map(key)).toEqual(
      pilot.path.slice(0, barrier + 1).map(key),
    )
    expect(runs[0].stops.map((s) => s.id)).toContain('nmo-barrier')
    // Beyond the barrier's patch the road is under fog, and the doctors' fence with it.
    expect(ground(upToBarrier).has(cellOf(layout, 'doctors-fence'))).toBe(false)
    expect(model.sprites.some((s) => s.objectId === 'doctors-fence')).toBe(false)
  })

  it("EARS-808: starting the doctors' fence key extends the walked road to the fence", () => {
    const seed: Seed = { ...upToBarrier, 'fence-key': 'in_progress' }
    expect(ground(seed).frontiers.get('pilot-road')).toBe(fence)
    expect(walked(seed)).toBeGreaterThan(fence)
    const model = scene(world, layout, seed)
    const run = model.roads.find((r) => r.id === 'pilot-road')!
    expect(run.cells.slice(0, fence + 1).map(key)).toEqual(pilot.path.slice(0, fence + 1).map(key))
    expect(model.sprites.find((s) => s.objectId === 'doctors-fence')?.state).toBe('closed')
  })

  it('EARS-808: the furthest started stop is the frontier — an earlier stop with nothing started is walked past', () => {
    expect(ground({ 'fence-key': 'in_progress' }).frontiers.get('pilot-road')).toBe(fence)
    expect(walked({ 'fence-key': 'in_progress' })).toBeGreaterThan(fence)
  })

  it('EARS-808: setting those works back to «не начато» fogs the road again', () => {
    const reset: Seed = {
      'conveyor-part': 'not_started',
      'platform-work': 'not_started',
      'barrier-key': 'not_started',
      'fence-key': 'not_started',
    }
    const g = ground(reset)
    expect(g.frontiers.has('pilot-road')).toBe(false)
    // Only the stretch inside the capital stays: the first cell past it is fogged.
    const capital = new Set(capitalCells(world, layout))
    const outside = pilot.path.findIndex((c) => !capital.has(key(c)))
    expect(g.has(pilot.path[outside])).toBe(false)
    const model = scene(world, layout, reset)
    for (const road of model.roads) {
      for (const c of road.cells) expect(g.has(c)).toBe(true)
    }
  })

  it('EARS-808: a goal stop never counts as walked', () => {
    // A recipe input of the pharma goal at the pharma hall reveals the hall's
    // patch and walks the road to the hall, not to the goal.
    const g = ground({ 'pharma-input': 'in_progress' })
    expect(g.frontiers.get('pharma-road')).toBe(stopIndex(layout, 'pharma-road', 'pharma-hall'))
  })
})

function scene(world: World, layout: WorldLayout, seed: Seed): SceneModel {
  return buildScene(world, layout, statusesOf(world, seed), NOW)
}

describe('nothing is drawn on fogged ground (EARS-835)', () => {
  const SEEDS: Seed[] = [
    {},
    { 'platform-work': 'in_progress', 'barrier-key': 'waiting' },
    { 'fence-key': 'delivering', 'wall-key': 'done', 'pilot-input': 'in_progress' },
    { 'portal-work': ['in_progress', 30], 'conveyor-part': 'done' },
  ]

  for (const [name, source] of [
    ['stand', STAND],
    ['example', EXAMPLE],
  ] as const) {
    it(`EARS-835: ${name} — no sprite of the scene model lies on a fogged cell`, () => {
      const { world, layout } = load(source)
      const seeds = name === 'stand' ? SEEDS : ([{}, { 'town-key': 'waiting' }] as Seed[])
      for (const seed of seeds) {
        const g = revealedGround(world, layout, statusesOf(world, seed))
        const model = scene(world, layout, seed)
        for (const s of model.sprites) expect(g.has(s.cell), s.key).toBe(true)
        // Every object on revealed ground is drawn: fog hides, it never thins.
        for (const id of [...world.places, ...world.obstacles, ...world.goals].map((o) => o.id)) {
          if (!g.has(cellOf(layout, id))) continue
          expect(
            model.sprites.some((s) => s.objectId === id),
            id,
          ).toBe(true)
        }
      }
    })

    it(`EARS-808: ${name} — the scene model's road cells are exactly the revealed cells of the routed paths`, () => {
      const { world, layout } = load(source)
      const seeds = name === 'stand' ? SEEDS : ([{}, { 'town-key': 'waiting' }] as Seed[])
      for (const seed of seeds) {
        const g = revealedGround(world, layout, statusesOf(world, seed))
        const model = scene(world, layout, seed)
        for (const road of layout.roads) {
          const drawn = model.roads.filter((r) => r.id === road.id).flatMap((r) => r.cells)
          expect(drawn.map(key), road.id).toEqual(road.path.filter((c) => g.has(c)).map(key))
        }
      }
    })
  }

  it('EARS-835: a sprite drawn away from its spot (a crowd overflowing the capital square) never stands out in the fog', () => {
    // Twelve people with nothing active all stand in the capital: more than its
    // square holds, so the rest take further rows inside the capital (#679).
    const people = Array.from(
      { length: 12 },
      (_, i) => `  - { id: p${i}, name: Человек ${i}, look: a }`,
    )
    const crowded = load(
      STAND.replace(
        '  - { id: boris, name: Борис, look: b }',
        ['  - { id: boris, name: Борис, look: b }', ...people].join('\n'),
      ),
    )
    const model = scene(crowded.world, crowded.layout, {})
    const onGround = (p: { x: number; y: number }) =>
      model.revealed.some(
        ({ box }) => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom,
      )
    for (const s of model.sprites) expect(onGround(s), s.key).toBe(true)
    for (const seed of SEEDS) {
      const m = scene(crowded.world, crowded.layout, seed)
      for (const s of m.sprites) {
        expect(
          m.revealed.some(
            ({ box }) => s.x >= box.left && s.x <= box.right && s.y >= box.top && s.y <= box.bottom,
          ),
          s.key,
        ).toBe(true)
      }
    }
  })

  for (const extra of [12, 40]) {
    it(`EARS-820/835: ${extra} more people idle in the capital than its square holds all stand inside the capital's region and are drawn (#679)`, () => {
      // More people with nothing active than the square around the castle holds:
      // the overflow stays on the capital's own ground, never inside another
      // region and never past the capital's revealed ground.
      const people = Array.from(
        { length: extra },
        (_, i) => `  - { id: p${i}, name: Человек ${i}, look: ${i % 2 ? 'a' : 'b'} }`,
      )
      const crowded = load(
        STAND.replace(
          '  - { id: boris, name: Борис, look: b }',
          ['  - { id: boris, name: Борис, look: b }', ...people].join('\n'),
        ),
      )
      const statuses = statusesOf(crowded.world, {})
      const model = buildScene(crowded.world, crowded.layout, statuses, NOW)
      const capitalId = crowded.world.regions.find((r) => r.capital)!.id
      const region = model.regions.find((r) => r.id === capitalId)!
      const inside = (b: { left: number; right: number; top: number; bottom: number }) =>
        b.left >= region.x &&
        b.right <= region.x + region.width &&
        b.top >= region.y &&
        b.bottom <= region.y + region.height
      const others = model.regions.filter((r) => r.id !== capitalId)
      const idle = crowded.world.people
      expect(idle.length).toBeGreaterThan(extra)
      for (const person of idle) {
        const s = model.sprites.find((x) => x.key === `character:${person.id}`)
        // Drawn: the capital is always revealed.
        expect(s, person.id).toBeDefined()
        expect(inside(spriteBox(s!)), `${person.id} body`).toBe(true)
        expect(inside(tagBox(s!.label!, s!.x, s!.labelY ?? s!.y + 10)), `${person.id} tag`).toBe(
          true,
        )
        for (const r of others) {
          const inOther =
            s!.x >= r.x && s!.x <= r.x + r.width && s!.y >= r.y && s!.y <= r.y + r.height
          expect(inOther, `${person.id} in ${r.id}`).toBe(false)
        }
      }
      // Pure function of the file and statuses (EARS-820): the same twice.
      const again = buildScene(crowded.world, crowded.layout, statuses, NOW)
      expect(again.sprites.map((s) => [s.key, s.x, s.y])).toEqual(
        model.sprites.map((s) => [s.key, s.x, s.y]),
      )
      expect(fogViolations(model).filter((v) => v.startsWith('sprite'))).toEqual([])
    })
  }

  it('EARS-835: a sprite whose drawn point is revealed but whose body or tag hangs over fog is not drawn', () => {
    const { world, layout } = load(STAND)
    const statuses = statusesOf(world, {})
    const open = buildScene(world, layout, statuses, NOW, revealEverything(layout))
    const portal = open.sprites.find((s) => s.key === 'place:portal')!
    // A revealed «cell» holding the house's feet and tag, its roof rising past
    // the cell's top edge into the fog.
    const feet = [
      {
        x: portal.cell.x,
        y: portal.cell.y,
        box: {
          left: portal.x - 200,
          right: portal.x + 200,
          top: portal.y - 60,
          bottom: portal.y + 60,
        },
      },
    ]
    expect(spriteBox(portal).top).toBeLessThan(feet[0].box.top)
    expect(drawnOnRevealed(feet, portal)).toBe(false)
    // With only its own cell revealed, nothing of the scene model lies on fog.
    const keys = new Set([key(cellOf(layout, 'portal'))])
    const ground = {
      keys,
      has: (c: Cell) => keys.has(key(c)),
      frontiers: new Map(layout.roads.map((r) => [r.id, -1])),
    }
    expect(fogViolations(buildScene(world, layout, statuses, NOW, ground))).toEqual([])
    // The same check covers the tag alone: feet and body inside, tag past the bottom edge.
    const revealed = [{ x: 0, y: 0, box: { left: 0, right: 400, top: 0, bottom: 300 } }]
    const person = { x: 200, y: 200, width: 60, kind: 'character' as const, art: 'person/a' }
    expect(spriteOnRevealed(revealed, person)).toBe(true)
    expect(tagBox('Полина', 200, 290).bottom).toBeGreaterThan(300)
    expect(spriteOnRevealed(revealed, { ...person, y: 280, label: 'Полина' })).toBe(false)
  })

  it('EARS-835: nothing in the scene model lies on fogged ground — sprites, tags, plates, trees, streets, roads (#670 extends `fogViolations`)', () => {
    for (const [name, source, seeds] of [
      ['stand', STAND, SEEDS],
      ['example', EXAMPLE, [{}, { 'town-key': 'waiting' }]],
    ] as const) {
      const { world, layout } = load(source)
      for (const seed of seeds as readonly Seed[]) {
        expect(
          fogViolations(scene(world, layout, seed)),
          `${name} ${JSON.stringify(seed)}`,
        ).toEqual([])
      }
    }
  })

  /** Trees, bushes and forest whose box crosses fog, read on a 41 × 41 grid of points — independent of `fogViolations`. */
  function denseSceneryOnFog(model: SceneModel): string[] {
    const on = (x: number, y: number) =>
      model.revealed.some(
        ({ box }) =>
          x >= box.left - 1 && x <= box.right + 1 && y >= box.top - 1 && y <= box.bottom + 1,
      )
    const trees = [
      ...model.scenery.map((t) => ({ t, what: t.kind })),
      ...growForest(model.forest, model.revealed).map((t) => ({
        t,
        what: t.band ? `band ${t.band} ${t.kind}` : `wild ${t.kind}`,
      })),
    ]
    return trees.flatMap(({ t, what }) => {
      const b = sceneryBox(t)
      for (let i = 0; i <= 40; i += 1) {
        for (let j = 0; j <= 40; j += 1) {
          const x = b.left + ((b.right - b.left) * i) / 40
          const y = b.top + ((b.bottom - b.top) * j) / 40
          if (!on(x, y)) return [`${what} at ${t.x},${t.y} on fog`]
        }
      }
      return []
    })
  }
  const isScenery = (v: string) => /^(tree|bush|band|wild) /.test(v)

  it.each([
    // #693: a tree's box spans three cells, the middle one fogged — its
    // corners and middle on revealed ground, its bottom edge on fog.
    ['stand-roads', { 'platform-work': 'in_progress', 'fence-key': 'in_progress' }],
    // The #693 review: a fogged column narrower than half a tree (103–135 px
    // columns), and fogged strips 8 px and 15 px tall between revealed rows.
    ['stand-acceptance', { 'world-game': 'in_progress', 'ds-new-version-prod': 'in_progress' }],
    ['three-roads', { 'gate-key': 'in_progress', 'wall-key': 'in_progress' }],
  ] as Array<[string, Seed]>)(
    'EARS-835: no tree, bush or forest tree stands over a fogged strip of any width — %s %j (#693)',
    (name, seed) => {
      const { world, layout } = load(read(`tests/fixtures/world/${name}.yaml`))
      const model = scene(world, layout, seed)
      expect(denseSceneryOnFog(model)).toEqual([])
      expect(fogViolations(model).filter(isScenery)).toEqual([])
    },
  )

  it.each(['stand-roads', 'stand-acceptance', 'stand-mini', 'three-roads', 'bbm-production'])(
    'EARS-835: on %s no tree, bush or forest tree lies on fog for any one or two works started or done (#693)',
    (name) => {
      const { world, layout } = load(read(`tests/fixtures/world/${name}.yaml`))
      const ids = world.works.map((w) => w.id)
      const started: WorkStatus[] = ['in_progress', 'done']
      const seeds: Seed[] = [
        Object.fromEntries(ids.map((id) => [id, 'in_progress'])),
        Object.fromEntries(ids.map((id) => [id, 'done'])),
      ]
      ids.forEach((a, i) => {
        for (const sa of started) {
          seeds.push({ [a]: sa })
          for (const b of ids.slice(i + 1)) {
            for (const sb of started) seeds.push({ [a]: sa, [b]: sb })
          }
        }
      })
      // Trees go on fog only through the clip against the revealed ground, so
      // one scene per distinct revealed ground covers the sweep.
      const seen = new Set<string>()
      const distinct = seeds.filter((seed) => {
        const g = revealedGround(world, layout, statusesOf(world, seed))
        const sig = sorted(g.keys).join(' ') + JSON.stringify([...g.frontiers])
        if (seen.has(sig)) return false
        seen.add(sig)
        return true
      })
      const bad = distinct.flatMap((seed) =>
        fogViolations(scene(world, layout, seed))
          .filter(isScenery)
          .map((v) => `${JSON.stringify(seed)}: ${v}`),
      )
      expect(bad).toEqual([])
    },
    300_000,
  )

  it(`EARS-808: a road run that runs into fog ends ${FOG_EDGE} px short of it, so its rounded end never lies on the fog's soft edge`, () => {
    const { world, layout } = load(STAND)
    for (const seed of SEEDS) {
      const model = scene(world, layout, seed)
      const g = revealedGround(world, layout, statusesOf(world, seed))
      // The runs that end at a fogged neighbour are there to check.
      const intoFog = layout.roads.filter((road) =>
        road.path.some((c, i) => g.has(c) && i + 1 < road.path.length && !g.has(road.path[i + 1])),
      )
      expect(intoFog.length).toBeGreaterThan(0)
      const roadViolations = fogViolations(model).filter((v) => v.startsWith('road'))
      expect(roadViolations, JSON.stringify(seed)).toEqual([])
    }
  })

  it(`EARS-808: long people's names widening the yards never bring a road within ${FOG_EDGE} px of fog (#687)`, () => {
    // The stand-acceptance world with long names (and, the #684 case, the long
    // barrier title): the yards along the pilot road grow, the columns between
    // them shrink, and a revealed road cell can be narrower than its fogged
    // neighbour — the road's end keeps off that neighbour's real box. Statuses:
    // the plan, and each work alone in progress (one frontier per stop).
    const parsed = parseWorld(read('tests/fixtures/world/stand-acceptance.yaml'))
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
    const seeds: Array<[string, Map<string, StatusRecord>]> = [
      ['plan', planStatuses(parsed.world, NOW)],
      ...parsed.world.works.map((w): [string, Map<string, StatusRecord>] => [
        w.id,
        new Map([[w.id, { status: 'in_progress', changedAt: NOW }]]),
      ]),
    ]
    for (const title of [undefined, 'Шлагбаум аккредитации НМО']) {
      const world: World = {
        ...parsed.world,
        obstacles: parsed.world.obstacles.map((o) =>
          title && o.id === 'nmo-barrier' ? { ...o, title } : o,
        ),
        people: parsed.world.people.map((p) => ({
          ...p,
          name: `${p.name} Длинноименная Стендовая`,
        })),
      }
      const placed = placeWorld(world)
      if (!placed.ok) throw new Error(placed.errors.join('\n'))
      for (const [name, saved] of seeds) {
        const statuses = currentStatuses(world, saved)
        const g = revealedGround(world, placed.layout, statuses)
        const model = buildScene(world, placed.layout, statuses, NOW, g)
        const roads = fogViolations(model).filter((v) => v.startsWith('road'))
        const label = `${title ?? 'file title'} · ${name}`
        // The issue's case, the plan: no road point at all within FOG_EDGE of fog.
        if (name === 'plan') expect(roads, label).toEqual([])
        // Every seed: no run's END into fog within FOG_EDGE of it. (A seam
        // between two road cells' boxes inside a run — an elbow corner left by
        // `widenRoadGround` — is a separate gap, out of this issue's scope.)
        expect(endViolations(model, placed.layout), label).toEqual([])
      }
    }
  }, 60_000)

  it(`EARS-808: on the stand, no road point lies within ${FOG_EDGE} px of fog — the plan and each work alone, short and long names (#687, #689)`, () => {
    // The whole invariant for roads: run ends (clipToFog, #687) and the drawn
    // line inside a run (widenRoadGround, #689: the seams between two road
    // cells' boxes at (3067,960) and (6200,1305) on a vertical leg).
    const parsed = parseWorld(read('tests/fixtures/world/stand-acceptance.yaml'))
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
    for (const long of [false, true]) {
      const world: World = long
        ? {
            ...parsed.world,
            people: parsed.world.people.map((p) => ({
              ...p,
              name: `${p.name} Длинноименная Стендовая`,
            })),
          }
        : parsed.world
      const placed = placeWorld(world)
      if (!placed.ok) throw new Error(placed.errors.join('\n'))
      const seeds: Array<[string, Map<string, StatusRecord>]> = [
        ['plan', planStatuses(world, NOW)],
        ...world.works.map((w): [string, Map<string, StatusRecord>] => [
          w.id,
          new Map([[w.id, { status: 'in_progress', changedAt: NOW }]]),
        ]),
      ]
      for (const [name, saved] of seeds) {
        const statuses = currentStatuses(world, saved)
        const g = revealedGround(world, placed.layout, statuses)
        const model = buildScene(world, placed.layout, statuses, NOW, g)
        expect(
          fogViolations(model).filter((v) => v.startsWith('road')),
          `${long ? 'long' : 'short'} names · ${name}`,
        ).toEqual([])
      }
    }
  }, 60_000)

  it(`EARS-808: a run's end keeps ${FOG_EDGE} px off every fog around it, not only its fogged next cell (#687 re-review)`, () => {
    // stand-mini with long names: road-doctor-school's run starting at its
    // elbow (3067,710) is clear of the next cell's leaned box, but the ground
    // beside that box, left of the elbow, is fog. Statuses: each prefix of the
    // works in progress, and each work alone.
    const parsed = parseWorld(read('tests/fixtures/world/stand-mini.yaml'))
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
    const world: World = {
      ...parsed.world,
      people: parsed.world.people.map((p) => ({ ...p, name: `${p.name} Длинноименная Стендовая` })),
    }
    const placed = placeWorld(world)
    if (!placed.ok) throw new Error(placed.errors.join('\n'))
    const ids = world.works.map((w) => w.id)
    const inProgress = (some: string[]) =>
      new Map<string, StatusRecord>(
        some.map((id) => [id, { status: 'in_progress', changedAt: NOW }]),
      )
    const seeds: Array<[string, Map<string, StatusRecord>]> = [
      ...ids.map((_, i): [string, Map<string, StatusRecord>] => [
        `first ${i + 1}`,
        inProgress(ids.slice(0, i + 1)),
      ]),
      ...ids.map((id): [string, Map<string, StatusRecord>] => [id, inProgress([id])]),
    ]
    for (const [name, saved] of seeds) {
      const statuses = currentStatuses(world, saved)
      const g = revealedGround(world, placed.layout, statuses)
      const model = buildScene(world, placed.layout, statuses, NOW, g)
      expect(endViolations(model, placed.layout), name).toEqual([])
    }
  }, 60_000)

  it(`EARS-808: a run that turns into fog in a narrow last cell keeps its straight stretch before the turn, ${FOG_EDGE} px clear of the fogged box (#687)`, () => {
    // Down a column, then a turn east into a fogged cell whose box starts 30 px
    // right of the column: the turn's own stretch is too close, the stretch
    // down the column is cut where it comes within FOG_EDGE of the box's top.
    const fog = { left: 130, right: 230, top: 170, bottom: 230 }
    // The revealed ground: everything around the fogged box (a pixel short of
    // it — the painter's seam tolerance reads a box a pixel wider).
    const revealed = [
      { left: -1000, right: fog.left - 1, top: -1000, bottom: 1000 },
      { left: fog.right + 1, right: 1000, top: -1000, bottom: 1000 },
      { left: -1000, right: 1000, top: -1000, bottom: fog.top - 1 },
      { left: -1000, right: 1000, top: fog.bottom + 1, bottom: 1000 },
    ]
    const line = [
      { x: 100, y: 0 },
      { x: 100, y: 200 },
      { x: 130, y: 200 },
    ]
    const cut = clipToFog(line, revealed)
    expect(cut).toHaveLength(2)
    expect(cut[0]).toEqual({ x: 100, y: 0 })
    expect(cut[1].x).toBe(100)
    expect(cut[1].y).toBeCloseTo(fog.top - FOG_EDGE, 6)
    // Straight into the fog: cut FOG_EDGE short of the box's real edge, wherever the halfway point is.
    const straight = clipToFog(
      [
        { x: 0, y: 200 },
        { x: 100, y: 200 },
        { x: 140, y: 200 },
      ],
      revealed,
    )
    expect(straight.at(-1)!.x).toBeCloseTo(fog.left - FOG_EDGE, 6)
    // Never empty while some point of the run is clear; empty only when none is.
    expect(
      clipToFog(
        [
          { x: 100, y: 200 },
          { x: 130, y: 200 },
        ],
        revealed,
      ),
    ).toEqual([])
    // Fog beside the end, not ahead on the line (#687 re-review): a run east
    // along y = 100 towards a fogged corner above-right of it is cut where its
    // cap, FOG_EDGE to either side, stops reaching that corner.
    const corner = { left: 300, right: 400, top: 0, bottom: 70 }
    const besides = [
      { left: -1000, right: 1000, top: 71, bottom: 1000 },
      { left: -1000, right: corner.left - 1, top: -1000, bottom: 1000 },
    ]
    const beside = clipToFog(
      [
        { x: 0, y: 100 },
        { x: 400, y: 100 },
      ],
      besides,
    )
    expect(beside.at(-1)!.x).toBeCloseTo(corner.left - FOG_EDGE, 1)
  })

  it('EARS-835: the model carries the revealed cells, each with its ground on the scene plane', () => {
    const { world, layout } = load(STAND)
    const seed: Seed = { 'barrier-key': 'in_progress' }
    const g = revealedGround(world, layout, statusesOf(world, seed))
    const model = scene(world, layout, seed)
    expect(sorted(model.revealed.map(key))).toEqual(sorted(g.keys))
    for (const c of model.revealed) {
      expect(c.box.right).toBeGreaterThan(c.box.left)
      expect(c.box.bottom).toBeGreaterThan(c.box.top)
    }
    // A road cell's ground is around the road's own point (the shared #669 mapping).
    const inside = (p: { x: number; y: number }) =>
      model.revealed.some(
        ({ box }) => p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom,
      )
    for (const road of model.roads) {
      for (const p of road.points.slice(1)) expect(inside(p), road.id).toBe(true)
    }
  })

  it('EARS-835: streets, trees and region plates stand only on revealed ground', () => {
    const { world, layout } = load(STAND)
    for (const seed of SEEDS) {
      const model = scene(world, layout, seed)
      const inside = (p: { x: number; y: number }) =>
        model.revealed.some(
          ({ box }) =>
            p.x >= box.left - 0.01 &&
            p.x <= box.right + 0.01 &&
            p.y >= box.top - 0.01 &&
            p.y <= box.bottom + 0.01,
        )
      for (const st of model.streets) {
        for (const t of [0, 0.25, 0.5, 0.75, 1]) {
          const p = {
            x: st.from.x + (st.to.x - st.from.x) * t,
            y: st.from.y + (st.to.y - st.from.y) * t,
          }
          expect(inside(p), `${st.region} street`).toBe(true)
        }
      }
      for (const tree of model.scenery) expect(inside(tree)).toBe(true)
      for (const region of model.regions) {
        if (region.plateRevealed) expect(inside(region.plate)).toBe(true)
      }
    }
    // With nothing started, Doctor.School's streets and its name are under fog.
    const closed = scene(world, layout, {})
    expect(closed.streets.some((st) => st.region === 'doctor-school')).toBe(false)
    expect(closed.regions.find((r) => r.id === 'doctor-school')!.plateRevealed).toBe(false)
  })

  it('EARS-841: a closed obstacle is drawn as soon as its cell is revealed — by a started work nearby, not only by its key', () => {
    const { world, layout } = load(STAND)
    // The podcast studio's key work is not started; the platform site's work
    // beside the barrier reveals it: the barrier stands closed across the road.
    const at = cellOf(layout, 'nmo-barrier')
    const site = cellOf(layout, 'platform-site')
    expect(Math.hypot(at.x - site.x, at.y - site.y)).toBeLessThanOrEqual(REVEAL_WORK_RADIUS)
    const model = scene(world, layout, { 'platform-work': 'in_progress' })
    expect(model.sprites.find((s) => s.objectId === 'nmo-barrier')?.state).toBe('closed')
  })

  it('EARS-841: the НМО barrier at the fog frontier is drawn with its long title and long names around it — its tag may run over the fog edge (#684)', () => {
    // Spec 633 scenario 1 on the stand-acceptance world (tests/unit/world-acceptance-seed.spec.ts):
    // the original long title and long people's names push the barrier's tag
    // past its revealed cells; the barrier's cell and body are revealed.
    const parsed = parseWorld(read('tests/fixtures/world/stand-acceptance.yaml'))
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
    const world: World = {
      ...parsed.world,
      obstacles: parsed.world.obstacles.map((o) =>
        o.id === 'nmo-barrier' ? { ...o, title: 'Шлагбаум аккредитации НМО' } : o,
      ),
      people: parsed.world.people.map((p) => ({ ...p, name: `${p.name} Длинноименная Стендовая` })),
    }
    const placed = placeWorld(world)
    if (!placed.ok) throw new Error(placed.errors.join('\n'))
    const statuses = currentStatuses(world, planStatuses(world, NOW))
    const g = revealedGround(world, placed.layout, statuses)
    expect(g.has(cellOf(placed.layout, 'nmo-barrier'))).toBe(true)
    const model = buildScene(world, placed.layout, statuses, NOW, g)
    const barrier = model.sprites.find((s) => s.key === 'obstacle:nmo-barrier')
    expect(barrier?.state).toBe('closed')
    expect(barrier?.label).toBe('Шлагбаум аккредитации НМО')
    expect(standsOnRevealed(model.revealed, spriteBox(barrier!))).toBe(true)
    // Every other sprite keeps the whole-footprint rule.
    expect(fogViolations(model).filter((v) => v.startsWith('sprite'))).toEqual([])
    // The case #684 reports — the tag running past the revealed ground while the
    // barrier's cell and body are revealed — still draws the barrier.
    const t = tagBox(barrier!.label!, barrier!.x, barrier!.labelY ?? barrier!.y + 10)
    const body = spriteBox(barrier!)
    const tight = [
      { x: barrier!.cell.x, y: barrier!.cell.y, box: { ...body, bottom: body.bottom + 2 } },
    ]
    expect(standsOnRevealed(tight, t)).toBe(false)
    expect(drawnOnRevealed(tight, barrier!)).toBe(true)
  })

  it('EARS-834: a goal at the fog frontier with a long title is drawn — its plate may run over the fog edge (#684)', () => {
    const { world: base, layout } = load(STAND)
    const goal = base.goals[0]
    const world: World = {
      ...base,
      goals: base.goals.map((g) =>
        g.id === goal.id ? { ...g, title: 'Пилотный запуск школы с аккредитацией НМО' } : g,
      ),
    }
    // Only the goal's own cell is revealed: its body stands on it, its plate is wider.
    const keys = new Set([key(cellOf(layout, goal.id))])
    const ground = {
      keys,
      has: (c: Cell) => keys.has(key(c)),
      frontiers: new Map(layout.roads.map((r) => [r.id, -1])),
    }
    const model = buildScene(world, layout, statusesOf(world, {}), NOW, ground)
    const drawn = model.sprites.find((s) => s.key === `goal:${goal.id}`)
    expect(drawn).toBeDefined()
    expect(fogViolations(model)).toEqual([])
    // Revealed ground as wide as the goal's body only: its plate runs past it,
    // and the goal is still drawn.
    const body = spriteBox(drawn!)
    const tight = [
      { x: drawn!.cell.x, y: drawn!.cell.y, box: { ...body, bottom: body.bottom + 2 } },
    ]
    expect(
      standsOnRevealed(tight, tagBox(drawn!.label!, drawn!.x, drawn!.labelY ?? drawn!.y + 10)),
    ).toBe(false)
    expect(drawnOnRevealed(tight, drawn!)).toBe(true)
  })

  it('EARS-835: an obstacle whose cell is revealed but whose body hangs over fog is still not drawn (#684 frees the tag only)', () => {
    const { world, layout } = load(STAND)
    const statuses = statusesOf(world, {})
    const open = buildScene(world, layout, statuses, NOW, revealEverything(layout))
    const barrier = open.sprites.find((s) => s.key === 'obstacle:nmo-barrier')!
    // A revealed «cell» smaller than the barrier's body, around its foot.
    const revealed = [
      {
        x: barrier.cell.x,
        y: barrier.cell.y,
        box: {
          left: barrier.x - 5,
          right: barrier.x + 5,
          top: barrier.y - 5,
          bottom: barrier.y + 5,
        },
      },
    ]
    expect(drawnOnRevealed(revealed, barrier)).toBe(false)
    expect(spriteOnRevealed(revealed, barrier)).toBe(false)
  })

  it('a later-stage road leaves the capital and runs into the fog', () => {
    const { world, layout } = load(STAND)
    const model = scene(world, layout, {})
    const schools = model.roads.filter((r) => r.id === 'schools-road')
    expect(schools).toHaveLength(1)
    expect(schools[0].later).toBe(true)
    expect(schools[0].cells.length).toBeLessThan(roadOf(layout, 'schools-road').path.length)
  })
})

describe('the atlas and the problems on revealed ground (EARS-868, EARS-882)', () => {
  const { world, layout } = load(STAND)
  const panelStatuses = (seed: Seed) =>
    new Map<string, PanelStatus>(
      Object.entries(seed).map(([id, value]) => [
        id,
        {
          status: Array.isArray(value) ? value[0] : value,
          version: 1,
          changedBy: null,
          changedAt: NOW,
        },
      ]),
    )

  it('EARS-868: the atlas lists only the obstacles on revealed ground; goals and people always', () => {
    for (const seed of [
      {},
      { 'barrier-key': 'in_progress' },
      { 'barrier-key': 'in_progress', 'fence-key': 'waiting' },
    ] as Seed[]) {
      const g = revealedGround(world, layout, statusesOf(world, seed))
      const atlas = worldPanels(world, panelStatuses(seed), { example: false, layout }).atlas
      const listed = atlas.obstacles.map((o) => o.id).sort()
      const expected = world.obstacles
        .filter((o) => g.has(cellOf(layout, o.id)))
        .map((o) => o.id)
        .sort()
      expect(listed).toEqual(expected)
      // The atlas and the scene agree: every listed obstacle is drawn (#678 review P3).
      const drawn = buildScene(world, layout, statusesOf(world, seed), NOW).sprites
      for (const id of listed) {
        expect(
          drawn.some((s) => s.objectId === id),
          id,
        ).toBe(true)
      }
      expect(atlas.goals).toHaveLength(world.goals.length)
      expect(atlas.people).toHaveLength(world.people.length)
    }
    const none = worldPanels(world, panelStatuses({}), { example: false, layout }).atlas
    expect(none.obstacles).toEqual([])
    const barrier = worldPanels(world, panelStatuses({ 'barrier-key': 'in_progress' }), {
      example: false,
      layout,
    }).atlas
    expect(barrier.obstacles.map((o) => o.id)).toContain('nmo-barrier')
    expect(barrier.obstacles.map((o) => o.id)).not.toContain('pharma-wall')
  })

  it('EARS-882: every row of the problems list points at an object or place on revealed ground', () => {
    const seeds: Seed[] = [
      // locked (a started key), waiting on an obstacle, stale, overloaded.
      { 'barrier-key': 'in_progress', 'wall-key': 'waiting', 'portal-work': ['in_progress', 40] },
      {
        'fence-key': 'in_progress',
        'conveyor-part': ['in_progress', 20],
        'platform-work': 'waiting',
        'pilot-input': ['delivering', 30],
      },
      {
        // Boris overloaded (threshold 3): four active works.
        'fence-key': 'in_progress',
      },
    ]
    const overloaded = parseWorld(
      STAND.replace(
        '  - { id: wall-key, title: Письмо, place: pharma-hall, opens: pharma-wall }',
        [
          '  - { id: wall-key, title: Письмо, place: pharma-hall, opens: pharma-wall, person: boris }',
          '  - { id: extra-1, title: Ещё 1, place: platform-site, person: boris }',
          '  - { id: extra-2, title: Ещё 2, place: podcast-studio, person: boris }',
        ].join('\n'),
      ),
    )
    if (!overloaded.ok) throw new Error(overloaded.errors.join('\n'))
    const cases: Array<[World, WorldLayout, Seed]> = [
      ...seeds.map((seed): [World, WorldLayout, Seed] => [world, layout, seed]),
      [
        overloaded.world,
        overloaded.layout,
        {
          'fence-key': 'in_progress',
          'wall-key': 'in_progress',
          'extra-1': 'delivering',
          'extra-2': ['in_progress', 30],
        },
      ],
    ]
    let rows = 0
    for (const [w, l, seed] of cases) {
      const statuses = statusesOf(w, seed)
      const g = revealedGround(w, l, statuses)
      const capital = l.regions[w.regions.find((r) => r.capital)!.id]
      for (const problem of worldProblems(w, statuses, NOW)) {
        rows += 1
        const t = problem.target
        let at: Cell
        if (t.kind === 'obstacle') at = cellOf(l, t.id)
        else if (t.kind === 'work') at = cellOf(l, t.placeId)
        else {
          // A person stands at their shown work (at what it waits on), or in the capital.
          const shown = personState(w, t.id, statuses, NOW).shownWork
          if (!shown) at = { x: capital.x, y: capital.y }
          else {
            const status = statuses.get(shown.id)?.status
            at = cellOf(l, status === 'waiting' ? waitTarget(shown).id : shown.place)
          }
        }
        expect(g.has(at), problem.id).toBe(true)
      }
    }
    expect(rows).toBeGreaterThanOrEqual(6)
  })
})
