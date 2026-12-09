// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml, stringify } from 'yaml'

import {
  buildScene,
  CASTLE_CELL,
  currentStatuses,
  distanceToSegment,
  footprintOf,
  parseWorld,
  REGION_PX,
  REGION_SIZE,
  sceneryBox,
  boxesOverlap,
  SQUARE_CELL,
  type SceneBox,
  type SceneModel,
  type World,
  type WorldLayout,
} from '@/lib/world'
import { CAPITAL_SQUARE, CASTLE_BOX, SCENERY_EDGE } from '@/lib/world/scene'

import { revealEverything } from './fixtures/world-reveal'
import { scenario10Before } from './fixtures/world-scenario-10'

/**
 * Compact regions with the castle at the capital's centre (#713, spec 633
 * EARS-821, 824, 831): the #699 stable placement kept — every cell has one
 * fixed place on the scene — but on a grid sized to real worlds, the capital's
 * town standing round a castle in its middle, and trees along the regions'
 * edges rather than filling them. Read over the public example, the stand
 * worlds, the production copy and scenario 10.
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const EXAMPLE = read('content/world/example.yaml')
const WORLDS: Record<string, string> = {
  example: EXAMPLE,
  'stand-roads': read('tests/fixtures/world/stand-roads.yaml'),
  'stand-acceptance': read('tests/fixtures/world/stand-acceptance.yaml'),
  'bbm-production': read('tests/fixtures/world/bbm-production.yaml'),
  'scenario 10 before': scenario10Before(EXAMPLE),
}
const NOW = new Date('2026-12-01T12:00:00Z')

function load(source: string): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}
/** The scene on ground revealed everywhere, so every tree the file can grow is in it. */
function scene(source: string): SceneModel {
  const { world, layout } = load(source)
  return buildScene(world, layout, currentStatuses(world, new Map()), NOW, revealEverything(layout))
}
const chebyshev = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
const boundsOf = (boxes: readonly SceneBox[]): SceneBox => ({
  left: Math.min(...boxes.map((b) => b.left)),
  right: Math.max(...boxes.map((b) => b.right)),
  top: Math.min(...boxes.map((b) => b.top)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
})
/** How far a point lies inside a box from its nearest edge. */
const depthIn = (p: { x: number; y: number }, b: SceneBox) =>
  Math.min(p.x - b.left, b.right - p.x, p.y - b.top, b.bottom - p.y)

describe('EARS-821: the castle at the capital’s centre, its town round it (#713)', () => {
  it('the grid has a middle cell, and that cell is the castle’s', () => {
    expect(REGION_SIZE % 2).toBe(1)
    const middle = (REGION_SIZE - 1) / 2
    expect(CASTLE_CELL).toEqual({ x: middle, y: middle })
  })

  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: every capital object without a pin stands within two cells of the castle`, () => {
      const { world, layout } = load(source)
      const pinned = new Set(
        [...world.places, ...world.obstacles, ...world.goals].filter((o) => o.pin).map((o) => o.id),
      )
      for (const [id, o] of Object.entries(layout.objects)) {
        if (o.region !== world.regions.find((r) => r.capital)!.id || pinned.has(id)) continue
        expect(chebyshev(o.local, CASTLE_CELL), id).toBeLessThanOrEqual(2)
      }
    })
  }
})

describe('the capital on the scene: the castle in the middle of its streets (#713)', () => {
  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: the castle stands at the capital’s centre, a street in front of it, no way across it`, () => {
      const model = scene(source)
      const capital = model.regions.find((r) => r.capital)!
      const castle = capital.landmark!
      expect(castle.x).toBeCloseTo(capital.x + capital.width / 2)
      // On its row, its foot a little below the line (it is taller than a building).
      expect(castle.y - capital.cy).toBeGreaterThanOrEqual(0)
      expect(castle.y - capital.cy).toBeLessThanOrEqual(100)
      const streets = model.streets.filter((st) => st.region === capital.id)
      const inFront = streets.some(
        (st) =>
          Math.abs(st.from.y - st.to.y) < 0.5 &&
          st.from.y > castle.y &&
          st.from.y - castle.y < 200 &&
          Math.min(st.from.x, st.to.x) <= castle.x &&
          castle.x <= Math.max(st.from.x, st.to.x),
      )
      expect(inFront).toBe(true)
      // No street or road runs over the castle: they go round it.
      const body: SceneBox = {
        left: castle.x + CASTLE_BOX.left,
        right: castle.x + CASTLE_BOX.right,
        top: castle.y + CASTLE_BOX.top,
        bottom: castle.y - 20,
      }
      const segments = [
        ...streets.map((st) => [st.from, st.to] as const),
        ...model.roads.flatMap((r) => r.points.slice(1).map((p, i) => [r.points[i], p] as const)),
      ]
      for (const [a, b] of segments) {
        const crosses =
          Math.max(a.x, b.x) > body.left &&
          Math.min(a.x, b.x) < body.right &&
          Math.max(a.y, b.y) > body.top &&
          Math.min(a.y, b.y) < body.bottom
        expect(crosses, `${a.x},${a.y} → ${b.x},${b.y}`).toBe(false)
      }
    })
  }
})

/** How far in from a region's edge its trees grow (the edge strip). */
const EDGE = SCENERY_EDGE
/** How far the capital's wood keeps off its town's block (#719). */
const CLEARING = 120

describe('scenery: trees along the regions’ edges, not filling them (#713)', () => {
  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: no tree in the capital’s built area or the clearing round it (#719: the wood grows up to it)`, () => {
      const model = scene(source)
      const capital = model.regions.find((r) => r.capital)!
      const ground: SceneBox = {
        left: capital.x,
        right: capital.x + capital.width,
        top: capital.y,
        bottom: capital.y + capital.height,
      }
      const castle = capital.landmark!
      const built = boundsOf([
        {
          left: castle.x + CASTLE_BOX.left,
          right: castle.x + CASTLE_BOX.right,
          top: castle.y + CASTLE_BOX.top,
          bottom: castle.y + CASTLE_BOX.bottom,
        },
        ...model.streets
          .filter((st) => st.region === capital.id)
          .map((st) => ({
            left: Math.min(st.from.x, st.to.x),
            right: Math.max(st.from.x, st.to.x),
            top: Math.min(st.from.y, st.to.y),
            bottom: Math.max(st.from.y, st.to.y),
          })),
        ...model.sprites
          .filter((s) => s.kind === 'place' || s.kind === 'conveyor')
          .filter((s) => depthIn(s, ground) >= 0)
          .map(footprintOf),
      ])
      const trees = model.scenery.filter((t) => depthIn(t, ground) >= 0)
      const clearing = {
        left: built.left - CLEARING,
        right: built.right + CLEARING,
        top: built.top - CLEARING,
        bottom: built.bottom + CLEARING,
      }
      for (const t of trees) {
        expect(boxesOverlap(sceneryBox(t), clearing), `${t.kind} at ${t.x},${t.y}`).toBe(false)
      }
    })

    it(`${name}: in any other region, only a few trees inside, on free ground`, () => {
      const model = scene(source)
      for (const region of model.regions.filter((r) => !r.capital)) {
        const ground: SceneBox = {
          left: region.x,
          right: region.x + region.width,
          top: region.y,
          bottom: region.y + region.height,
        }
        const inner = model.scenery.filter((t) => depthIn(t, ground) >= EDGE)
        const area = ((region.width - 2 * EDGE) * (region.height - 2 * EDGE)) / 1e6
        // Sparse: at most four trees or bushes per million square pixels of the interior.
        expect(inner.length / area, region.id).toBeLessThanOrEqual(4)
        // And on free ground: well clear of every object and of every way.
        const ways = [
          ...model.streets.map((st) => [st.from, st.to] as const),
          ...model.roads.flatMap((r) => r.points.slice(1).map((p, i) => [r.points[i], p] as const)),
        ]
        for (const t of inner) {
          for (const s of model.sprites.filter((x) =>
            ['place', 'conveyor', 'obstacle', 'goal'].includes(x.kind),
          )) {
            const f = footprintOf(s)
            const grown = {
              left: f.left - 60,
              right: f.right + 60,
              top: f.top - 60,
              bottom: f.bottom + 60,
            }
            expect(boxesOverlap(sceneryBox(t), grown), `${t.x},${t.y} × ${s.key}`).toBe(false)
          }
          for (const [a, b] of ways) expect(distanceToSegment(t, a, b)).toBeGreaterThan(160)
        }
      }
    })
  }
})

describe('compact regions (#713)', () => {
  it('a region’s ground is smaller than the #699 one (3400 × 4770) on both axes', () => {
    expect(REGION_PX.width).toBeLessThanOrEqual(3000)
    expect(REGION_PX.height).toBeLessThanOrEqual(4210)
  })

  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: a region’s objects gather in its middle — none of a region with few objects on its outer ring unless the road puts it there`, () => {
      const { world, layout } = load(source)
      const stops = new Set(world.roads.flatMap((r) => [...r.via, r.to]))
      const pinned = new Set(
        [...world.places, ...world.obstacles, ...world.goals].filter((o) => o.pin).map((o) => o.id),
      )
      for (const [id, o] of Object.entries(layout.objects)) {
        if (stops.has(id) || pinned.has(id)) continue
        const ring = Math.min(
          o.local.x,
          o.local.y,
          REGION_SIZE - 1 - o.local.x,
          REGION_SIZE - 1 - o.local.y,
        )
        expect(ring, `${id} at ${o.local.x},${o.local.y}`).toBeGreaterThan(0)
      }
    })
  }

  it('EARS-853: a crowded place beside the castle never pushes its row’s street onto the square', () => {
    const data = parseYaml(EXAMPLE) as Record<string, Array<Record<string, unknown>>>
    data.places.push({
      id: 'crowded',
      title: 'Людная',
      kind: 'building',
      region: 'capital',
      pin: [CASTLE_CELL.x - 1, CASTLE_CELL.y],
    })
    for (let i = 0; i < 10; i += 1) {
      data.people.push({ id: `p${i}`, name: `Человек ${i}`, look: i % 2 ? 'a' : 'b' })
      data.works.push({ id: `w${i}`, title: `Работа ${i}`, place: 'crowded', person: `p${i}` })
    }
    const model = scene(stringify(data))
    const capital = model.regions.find((r) => r.capital)!
    const castle = capital.landmark!
    const inFront = model.streets.filter(
      (st) =>
        st.region === capital.id &&
        Math.abs(st.from.y - st.to.y) < 0.5 &&
        st.from.y > castle.y &&
        st.from.y < castle.y + CAPITAL_SQUARE.bottom,
    )
    expect(inFront.length).toBeGreaterThan(0)
    for (const st of inFront) {
      // The street's edge stays above the square's ground.
      expect(st.from.y + 27).toBeLessThanOrEqual(castle.y + CAPITAL_SQUARE.top)
    }
  })

  it('EARS-853: the capital’s people stand on its square in front of the castle, nothing else there', () => {
    const model = scene(EXAMPLE)
    const capital = model.regions.find((r) => r.capital)!
    const castle = capital.landmark!
    const people = model.sprites.filter(
      (s) => s.kind === 'character' && s.cell.x === SQUARE_CELL.x && s.cell.y === SQUARE_CELL.y,
    )
    expect(people.length).toBeGreaterThan(0)
    for (const p of people) {
      expect(Math.abs(p.x - castle.x), p.key).toBeLessThanOrEqual(220)
      expect(p.y, p.key).toBeGreaterThan(castle.y)
    }
  })
})
