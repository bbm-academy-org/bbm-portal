// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  branchStreets,
  buildScene,
  cellBox as sceneCellBox,
  currentStatuses,
  distanceToSegment,
  DRIVE_SIDE,
  driveTo,
  GLUE_GAP,
  GLUE_RUN,
  growForest,
  lanesGlued,
  parseWorld,
  plantForest,
  REGION_GAP,
  REGION_SIZE,
  ROAD_CLEARANCE,
  ROAD_HALF,
  roadToScene,
  type Cell,
  type RevealedGround,
  type SceneBox,
  type SceneModel,
  type SceneRegion,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'
import {
  barrierArm,
  barrierFoot,
  endOn,
  WING_REACH,
  wingRuns,
} from '@/modules/world/view/obstacle-lines'
import { ROAD_BEND, ROAD_DAB, roundedPath } from '@/modules/world/view/road-path'

import { fogViolations } from './fixtures/world-fog-invariant'
import { revealEverything } from './fixtures/world-reveal'

/**
 * The scene's roads, obstacles and forest of slice 10c (spec 633 §C/§D/§E,
 * #670): one drawn road per `roads` entry along its routed path (EARS-836),
 * every obstacle across its road (EARS-841/842) with dense forest on its band
 * from region edge to region edge (EARS-828), the ground between regions the
 * same forest except the roads' cells, and a region's streets branching off
 * its road before the region's first obstacle — never across a band. Read
 * against the spec's clauses on the stand's geometry
 * (`tests/fixtures/world/stand-roads.yaml`), the public example and the
 * three-road fixture (roads leaving north, east and south).
 *
 * The drawing rules apply on revealed ground (#671): the scenes are built on
 * ground revealed everywhere (`revealEverything`), and one case reads the
 * forest under the derived fog.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const SOURCES = {
  stand: read('tests/fixtures/world/stand-roads.yaml'),
  example: read('content/world/example.yaml'),
  'three-road fixture': read('tests/fixtures/world/three-roads.yaml'),
}
type Source = keyof typeof SOURCES
const NAMES = Object.keys(SOURCES) as Source[]
const NOW = new Date('2026-12-02T12:00:00Z')

function load(name: Source): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(SOURCES[name])
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}

function sceneOf(
  name: Source,
  statuses: Record<string, WorkStatus> = {},
  ground: (layout: WorldLayout) => RevealedGround | undefined = revealEverything,
) {
  const { world, layout } = load(name)
  const saved = new Map<string, StatusRecord>(
    Object.entries(statuses).map(([id, status]) => [id, { status, changedAt: NOW }]),
  )
  const model = buildScene(world, layout, currentStatuses(world, saved), NOW, ground(layout))
  return { world, layout, model }
}

/** The forest the painter grows from the model (#670): the bands' and the wild wood's trees. */
const forestOf = (model: SceneModel) => growForest(model.forest, model.revealed)
/**
 * The same wood before the fog clips it: where EARS-828 plants it. Fog is the
 * last case below — and even «everything revealed» leaves notches beside a
 * road whose cells lean on another region (#671), where no tree may stand.
 */
const plantedOf = (model: SceneModel) => plantForest(model.forest)

/** Every key work of every obstacle «готово»: each obstacle open (EARS-842). */
function allOpen(world: World): Record<string, WorkStatus> {
  return Object.fromEntries(world.works.filter((w) => w.opens).map((w) => [w.id, 'done']))
}

const key = (c: Cell) => `${c.x},${c.y}`

/** A world cell's box on the scene plane: the scene's own (`cellBox`; gap cells lean, as #671 has them). */
const cellBox = (model: SceneModel, c: Cell): SceneBox => sceneCellBox(model.grid, c)

const inBox = (p: { x: number; y: number }, b: SceneBox) =>
  p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom

/**
 * A cell carries forest when a tree stands on it: its trunk within half a
 * crown (60 px) of the cell — a gap cell is narrower (133 px) than one crown.
 */
const onCell = (p: { x: number; y: number }, b: SceneBox) =>
  inBox(p, { left: b.left - 60, right: b.right + 60, top: b.top - 60, bottom: b.bottom + 60 })

function regionAt(layout: WorldLayout, c: Cell): string | undefined {
  return Object.entries(layout.regions).find(
    ([, r]) => c.x >= r.x && c.y >= r.y && c.x < r.x + r.size && c.y < r.y + r.size,
  )?.[0]
}

/** The region a sprite stands in. */
const regionOfStop = (model: SceneModel, p: { x: number; y: number }) =>
  model.regions.find(
    (r) => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height,
  )?.id

/** The scene road's line as segments. */
const segmentsOf = (points: ReadonlyArray<{ x: number; y: number }>) =>
  points.slice(1).map((p, i) => [points[i], p] as const)

/** A segment's distance to a box (0 when it crosses it), by sampling every 5 px. */
function segmentMeetsBox(
  a: { x: number; y: number },
  b: { x: number; y: number },
  box: SceneBox,
  pad: number,
): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5))
  for (let i = 0; i <= n; i++) {
    const p = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }
    if (
      p.x > box.left - pad &&
      p.x < box.right + pad &&
      p.y > box.top - pad &&
      p.y < box.bottom + pad
    ) {
      return true
    }
  }
  return false
}

describe('EARS-836: one drawn road per roads entry, along its routed path', () => {
  for (const name of NAMES) {
    it(`${name}: every roads entry is drawn — as one road, or as several runs of the same id where fog clips it (#671) — along its #669 path; no two roads share a point outside the capital`, () => {
      const { world, layout, model } = sceneOf(name)
      // Each entry by its own id, in file order; nothing drawn that is not an entry.
      expect([...new Set(model.roads.map((r) => r.id))]).toEqual(world.roads.map((r) => r.id))
      for (const road of model.roads) {
        const routed = layout.roads.find((r) => r.id === road.id)!
        const plain = roadToScene(model.grid, routed.path, routed.stops)
        const legs = segmentsOf(plain.points)
        // Every drawn point lies on the routed path's line (the first one moved
        // along its exit axis onto the capital street, a run's end onto its cell's edge).
        for (const p of road.points.slice(1)) {
          expect(
            Math.min(...legs.map(([a, b]) => distanceToSegment(p, a, b))),
            road.id,
          ).toBeLessThan(1)
        }
        // Each stop drawn on this road is the routed road's stop.
        for (const stop of road.stops) {
          expect(plain.stops.map((s) => s.id)).toContain(stop.id)
        }
      }
      // On ground revealed everywhere: one road per entry, every cell of its path.
      for (const road of model.roads) {
        const routed = layout.roads.find((r) => r.id === road.id)!
        expect(model.roads.filter((r) => r.id === road.id)).toHaveLength(1)
        expect(road.cells).toHaveLength(routed.path.length)
        expect(road.points.length).toBe(roadToScene(model.grid, routed.path).points.length)
      }
      const capital = model.regions.find((r) => r.capital)!
      const inCapital = (p: { x: number; y: number }) =>
        p.x >= capital.x &&
        p.x <= capital.x + capital.width &&
        p.y >= capital.y &&
        p.y <= capital.y + capital.height
      for (const a of model.roads) {
        for (const b of model.roads) {
          if (a === b) continue
          for (const [p, q] of segmentsOf(a.points)) {
            for (let t = 0; t <= 1; t += 0.1) {
              const s = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
              if (inCapital(s)) continue
              for (const [u, v] of segmentsOf(b.points)) {
                // Wider apart than a road is wide (66 px): the two never touch.
                expect(distanceToSegment(s, u, v), `${a.id} × ${b.id}`).toBeGreaterThan(66)
              }
            }
          }
        }
      }
    })
  }

  it('EARS-837: the stand road to the later-stage schools is drawn grey, the others are not', () => {
    const { model } = sceneOf('stand')
    const later = Object.fromEntries(model.roads.map((r) => [r.id, r.later]))
    expect(later).toEqual({ 'pilot-road': false, 'pharma-road': false, 'schools-road': true })
  })
})

describe('EARS-841/842: every obstacle stands across its road', () => {
  for (const name of NAMES) {
    it(`${name}: on its road's point, its line square to the road's run there — closed and open alike`, () => {
      const { world } = sceneOf(name)
      for (const statuses of [{}, allOpen(world)]) {
        const { model } = sceneOf(name, statuses)
        const obstacles = model.sprites.filter((s) => s.kind === 'obstacle')
        expect(obstacles.length).toBeGreaterThan(0)
        for (const o of obstacles) {
          const road = model.roads.find((r) => r.stops.some((s) => s.id === o.objectId))!
          const at = road.stops.find((s) => s.id === o.objectId)!.index
          const p = road.points[at]
          expect({ x: o.x, y: o.y }).toEqual({ x: p.x, y: p.y })
          const before = road.points[at - 1]
          const after = road.points[at + 1]
          // The road runs level (west–east) or upright (north–south) through the obstacle …
          const level = before.y === p.y && after.y === p.y
          const upright = before.x === p.x && after.x === p.x
          expect(level || upright, o.objectId).toBe(true)
          // … and the obstacle's line runs the other way, across it.
          expect(o.across, o.objectId).toBe(level ? 'y' : 'x')
        }
      }
    })
  }

  it('the stand: the НМО barrier stands across the pilot road (a west–east run), its line north–south', () => {
    const { model } = sceneOf('stand')
    expect(model.sprites.find((s) => s.objectId === 'nmo-barrier')!.across).toBe('y')
  })

  it('the three-road fixture: the north and south roads cross their obstacles north–south, so those lines run west–east', () => {
    const { model } = sceneOf('three-road fixture')
    expect(model.sprites.find((s) => s.objectId === 'hill-gate')!.across).toBe('x')
    expect(model.sprites.find((s) => s.objectId === 'low-barrier')!.across).toBe('x')
    expect(model.sprites.find((s) => s.objectId === 'market-wall')!.across).toBe('y')
  })
})

/** The most a step along the band's forest may leave open: well under a crown (~190 px). */
const FOREST_STEP = 150
/**
 * The most the band's forest leaves open, trunk to trunk, where the road runs
 * through the obstacle: the road (66 px) and its clearance — the wood closes
 * in up to the obstacle's posts (the owner's ruling, #670).
 */
const ROAD_OPENING = 300
/** How deep the band's wood stands across its line at least: a wall that reads at zoom 0.3. */
const BAND_DEPTH = 360

describe('EARS-828: dense forest on every band cell, from region edge to region edge', () => {
  for (const name of NAMES) {
    it(`${name}: every band cell carries forest; along the band no opening wider than a tree but the road's own, the forest reaching both region edges; the band stays when the obstacle opens`, () => {
      const { world, layout, model } = sceneOf(name)
      const bands = Object.entries(layout.bands)
      expect(bands.length).toBeGreaterThan(0)
      const forest = plantedOf(model)
      for (const [obstacle, cells] of bands) {
        const trees = forest.filter((t) => t.band === obstacle)
        for (const c of cells) {
          const box = cellBox(model, c)
          expect(
            trees.some((t) => onCell(t, box)),
            `${obstacle}: band cell ${key(c)}`,
          ).toBe(true)
        }
        // Along the band's axis: the band is a column (same x) or a row (same y).
        const column = cells.every((c) => c.x === cells[0].x)
        const region = model.regions.find((r) => r.id === regionAt(layout, cells[0]))!
        const along = trees.map((t) => (column ? t.y : t.x)).sort((a, b) => a - b)
        const low = column ? region.y : region.x
        const high = column ? region.y + region.height : region.x + region.width
        expect(along[0] - low, `${obstacle}: first tree from the region edge`).toBeLessThan(
          FOREST_STEP,
        )
        expect(
          high - along[along.length - 1],
          `${obstacle}: last tree to the region edge`,
        ).toBeLessThan(FOREST_STEP)
        const sprite = model.sprites.find((s) => s.objectId === obstacle)!
        const roadAt = column ? sprite.y : sprite.x
        // The wood stands on the obstacle's own line, not out at the cell's far edge.
        const across = (t: { x: number; y: number }) =>
          column ? t.x - sprite.x : t.y - (sprite.y - 60)
        for (const t of trees) expect(Math.abs(across(t)), obstacle).toBeLessThan(360)
        // Deep across its line all along it, the road's opening aside: a wall, not a row.
        for (let at = low + 150; at < high - 150; at += 200) {
          if (Math.abs(at - roadAt) < ROAD_OPENING) continue
          const near = trees.filter((t) => Math.abs((column ? t.y : t.x) - at) < 100)
          const spread = Math.max(...near.map(across)) - Math.min(...near.map(across))
          expect(spread, `${obstacle}: band depth at ${at}`).toBeGreaterThan(BAND_DEPTH)
        }
        // Trees (not bushes only) close in on both sides of the road through the obstacle.
        for (const side of [-1, 1]) {
          const flank = trees.filter((t) => {
            const d = ((column ? t.y : t.x) - roadAt) * side
            return t.kind === 'tree' && d > 0 && d < 320
          })
          expect(flank.length, `${obstacle}: trees on side ${side}`).toBeGreaterThan(2)
        }
        // South of a west–east road the crowns would cover the road: smaller
        // trees stand there, not a bush hedge (the re-review of #681).
        if (column) {
          const south = trees.filter((t) => t.y - roadAt > 100 && t.y - roadAt <= 215)
          const tall = south.filter((t) => t.kind === 'tree').length
          expect(tall, `${obstacle}: trees, not bushes, south of the road`).toBeGreaterThan(
            south.length - tall,
          )
        }
        for (let i = 1; i < along.length; i++) {
          const gap = along[i] - along[i - 1]
          // The one opening is the road through the obstacle: trunk to trunk at
          // most ROAD_OPENING — the people waiting there stand on the road.
          const acrossRoad = along[i - 1] <= roadAt && along[i] >= roadAt
          expect(gap, `${obstacle}: opening at ${along[i - 1]}`).toBeLessThan(
            acrossRoad ? ROAD_OPENING : FOREST_STEP,
          )
        }
      }
      // The band stays when the obstacle opens: the same forest, tree for tree.
      const open = sceneOf(name, allOpen(world)).model
      expect(open.forest).toEqual(model.forest)
      const openForest = plantedOf(open)
      for (const [obstacle] of bands) {
        expect(openForest.filter((t) => t.band === obstacle)).toEqual(
          forest.filter((t) => t.band === obstacle),
        )
      }
    }, 30_000)
  }
})

describe('EARS-828: the ground between regions is the same wild forest, road cells excepted', () => {
  for (const name of NAMES) {
    it(`${name}: every gap cell of the routing grid that no road takes carries forest, and no forest stands on a road`, () => {
      const { layout, model } = sceneOf(name)
      const road = new Set(layout.roads.flatMap((r) => r.path.map(key)))
      const lines = model.roads.flatMap((r) => segmentsOf(r.points))
      const placed = Object.values(layout.regions)
      const minX = Math.min(...placed.map((r) => r.x)) - REGION_GAP
      const minY = Math.min(...placed.map((r) => r.y)) - REGION_GAP
      const maxX = Math.max(...placed.map((r) => r.x + REGION_SIZE)) + REGION_GAP
      const maxY = Math.max(...placed.map((r) => r.y + REGION_SIZE)) + REGION_GAP
      const forest = plantedOf(model)
      const wild = forest.filter((t) => t.wild)
      let checked = 0
      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
          const c = { x, y }
          if (regionAt(layout, c) || road.has(key(c))) continue
          const box = cellBox(model, c)
          const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
          // A cell beside a road keeps the road's clearance free: only its far part is wood.
          const reach = Math.min(...lines.map(([a, b]) => distanceToSegment(middle, a, b)))
          if (reach < ROAD_CLEARANCE + 100) continue
          checked += 1
          expect(
            wild.some((t) => onCell(t, box)),
            `gap cell ${key(c)}`,
          ).toBe(true)
        }
      }
      expect(checked).toBeGreaterThan(50)
      for (const t of [...model.scenery, ...forest]) {
        for (const [a, b] of lines) {
          // A band's wood closes in to the road's edge; any other keeps its clearance.
          expect(distanceToSegment(t, a, b)).toBeGreaterThan(
            t.band ? ROAD_HALF + 14 : ROAD_CLEARANCE,
          )
        }
      }
    }, 30_000)
  }
})

describe("EARS-828: a region's streets branch off its road before the first obstacle, never across a band", () => {
  for (const name of NAMES) {
    it(`${name}: no street crosses a band cell; each non-capital region's streets meet its road on the stretch before the region's first obstacle; every place that is not a stop stands on a street`, () => {
      const { world, layout, model } = sceneOf(name)
      for (const [obstacle, cells] of Object.entries(layout.bands)) {
        for (const c of cells) {
          const box = cellBox(model, c)
          for (const st of model.streets) {
            expect(
              segmentMeetsBox(st.from, st.to, box, 27),
              `street of ${st.region} × band of ${obstacle} at ${key(c)}`,
            ).toBe(false)
          }
        }
      }
      const stops = new Set(world.roads.flatMap((r) => [...r.via, r.to]))
      for (const region of model.regions) {
        if (region.capital) continue
        // A stop's drive (EARS-827) is not one of the region's streets.
        const streets = model.streets.filter((s) => s.region === region.id && s.minor !== 'drive')
        const loose = world.places.filter((p) => p.region === region.id && !stops.has(p.id))
        if (loose.length === 0) {
          // Every place is on the road: the region needs no street.
          expect(streets, region.id).toEqual([])
          continue
        }
        const road = model.roads.find((r) =>
          r.points.some(
            (p) =>
              p.x > region.x &&
              p.x < region.x + region.width &&
              p.y > region.y &&
              p.y < region.y + region.height,
          ),
        )
        if (!road) continue
        const first = road.stops
          .filter((s) => world.obstacles.some((o) => o.id === s.id && o.region === region.id))
          .map((s) => s.index)
        const end = first.length > 0 ? Math.min(...first) : road.points.length
        const before = segmentsOf(road.points.slice(0, end))
        const onBefore = (p: { x: number; y: number }) =>
          before.some(([a, b]) => distanceToSegment(p, a, b) < 1)
        // Straight onto the road, or onto the foot of a stop's drive that
        // meets it there (one shared lane, the re-review of #681).
        const drives = model.streets.filter((s) => s.region === region.id && s.minor === 'drive')
        const same = (a: { x: number; y: number }, b: { x: number; y: number }) =>
          Math.hypot(a.x - b.x, a.y - b.y) < 1
        /** The far ends of the drive legs that touch `p` (either way round). */
        const across = (p: { x: number; y: number }) =>
          drives.flatMap((d) => (same(d.from, p) ? [d.to] : same(d.to, p) ? [d.from] : []))
        // A drive is one leg, or two with an elbow between.
        const viaDrive = (p: { x: number; y: number }) =>
          across(p).some((o) => onBefore(o) || across(o).some(onBefore))
        const meets = streets.some((st) => [st.from, st.to].some((p) => onBefore(p) || viaDrive(p)))
        expect(meets, `${region.id}: a street meets ${road.id} before its first obstacle`).toBe(
          true,
        )
        for (const place of loose) {
          const s = model.sprites.find((x) => x.objectId === place.id)
          if (!s) continue
          expect(
            streets.some((st) => distanceToSegment(s, st.from, st.to) < 300),
            `${place.id} on a street`,
          ).toBe(true)
        }
      }
    })
  }
})

describe('EARS-827: every stop place has a drive to its own road', () => {
  for (const name of NAMES) {
    it(`${name}: a stop's drive leaves its base and meets its own road square on; never across a band`, () => {
      const { world, layout, model } = sceneOf(name)
      const places = new Set(world.places.map((p) => p.id))
      for (const road of model.roads) {
        for (const stop of road.stops) {
          if (!places.has(stop.id)) continue
          const s = model.sprites.find((x) => x.key === `place:${stop.id}`)
          if (!s) continue
          const line = segmentsOf(road.points)
          const onRoad = (p: { x: number; y: number }) =>
            Math.min(...line.map(([a, b]) => distanceToSegment(p, a, b))) < 1
          const atDoor = Math.min(...line.map(([a, b]) => distanceToSegment(s, a, b))) < 120
          // From its base: under it, or beside it at its foot (DRIVE_SIDE).
          const drive = model.streets.filter(
            (st) =>
              st.minor === 'drive' &&
              [st.from, st.to].some(
                (p) => Math.abs(p.x - s.x) <= DRIVE_SIDE + 1 && Math.abs(p.y - s.y) <= 40,
              ),
          )
          if (atDoor) continue
          // A stop in the row of a street's places stands on that street (a
          // level street in front of its foot), which meets the road.
          const onStreet = model.streets.some(
            (st) =>
              st.minor === 'street' &&
              st.region === regionOfStop(model, s) &&
              Math.abs(st.from.y - st.to.y) < 0.5 &&
              st.from.y > s.y &&
              distanceToSegment(s, st.from, st.to) < GLUE_GAP,
          )
          if (drive.length === 0 && onStreet) continue
          expect(drive.length, `${stop.id}: a drive from its base`).toBeGreaterThan(0)
          // The drive's far end is on the stop's own road (an elbow at most between).
          const ends = model.streets
            .filter((st) => st.minor === 'drive' && st.region === drive[0].region)
            .flatMap((st) => [st.from, st.to])
          expect(ends.some(onRoad), `${stop.id}: its drive meets ${road.id}`).toBe(true)
        }
      }
      for (const [obstacle, cells] of Object.entries(layout.bands)) {
        for (const c of cells) {
          for (const st of model.streets.filter((x) => x.minor)) {
            expect(
              segmentMeetsBox(st.from, st.to, cellBox(model, c), 18),
              `lane of ${st.region} × band of ${obstacle}`,
            ).toBe(false)
          }
        }
      }
    })
  }

  it('a drive to a road behind the roof leaves beside the building at its foot, on the side the road comes from, and meets the road square on; none is drawn where the road passes the door', () => {
    const road = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 2000, y: 0 },
    ]
    expect(driveTo({ x: 800, y: 360 }, road, 1)).toEqual([
      [
        { x: 800 - DRIVE_SIDE, y: 336 },
        { x: 800 - DRIVE_SIDE, y: 0 },
      ],
    ])
    // That side blocked (another object): the other side.
    const blocked = [{ left: 560, right: 640, top: 100, bottom: 300 }]
    expect(driveTo({ x: 800, y: 360 }, road, 1, blocked)).toEqual([
      [
        { x: 800 + DRIVE_SIDE, y: 336 },
        { x: 800 + DRIVE_SIDE, y: 0 },
      ],
    ])
    // Its lane never runs under the drawing: it starts at the foot, beside it.
    for (const [from] of driveTo({ x: 800, y: 360 }, road, 1)) {
      expect(Math.abs(from.x - 800)).toBeGreaterThanOrEqual(DRIVE_SIDE)
      expect(from.y).toBeGreaterThan(360 - 30)
    }
    expect(driveTo({ x: 800, y: 90 }, road, 1)).toEqual([])
  })
})

describe('EARS-828/852: the people waiting at an obstacle stand on its road, in front of it', () => {
  for (const name of NAMES) {
    it(`${name}: each waiting person's feet are on the road, on the side it comes from`, () => {
      const { world } = sceneOf(name)
      const keys = world.works.filter((w) => w.opens && w.person)
      expect(keys.length).toBeGreaterThan(0)
      for (const work of keys) {
        const { model } = sceneOf(name, { [work.id]: 'waiting' })
        const obstacle = model.sprites.find((s) => s.objectId === work.opens)!
        const road = model.roads.find((r) => r.stops.some((s) => s.id === work.opens))!
        const at = road.stops.find((s) => s.id === work.opens)!.index
        const person = model.sprites.find(
          (s) => s.kind === 'character' && s.objectId === work.person,
        )!
        expect(person.pose, work.id).toBe('wait')
        const before = segmentsOf(road.points.slice(0, at + 1))
        expect(
          Math.min(...before.map(([a, b]) => distanceToSegment(person, a, b))),
          `${work.person} waiting at ${work.opens}`,
        ).toBeLessThanOrEqual(ROAD_HALF)
        // Not on the obstacle itself: in front of it.
        expect(Math.hypot(person.x - obstacle.x, person.y - obstacle.y)).toBeGreaterThan(80)
      }
    })
  }
})

describe("the painter's obstacle lines close the road and run into the band's wood (#670)", () => {
  for (const name of NAMES) {
    it(`${name}: a closed barrier's arm spans the whole road; a fence's or wall's line runs unbroken from the wood across the road into the wood`, () => {
      const { model } = sceneOf(name)
      const forest = forestOf(model)
      const edge = ROAD_HALF + 7
      for (const o of model.sprites.filter((s) => s.kind === 'obstacle' && s.across === 'y')) {
        if (o.art.startsWith('obstacle/barrier/')) {
          // The barrier art's housing stands ~100 px tall at its display width,
          // its foot past the road's south edge: the arm runs from past the
          // north edge down onto the housing, so arm and housing close the road.
          const housing = 100
          const arm = barrierArm(o, housing)!
          expect(arm, o.objectId).not.toBeNull()
          expect(arm.top, o.objectId).toBeLessThan(o.y - edge)
          expect(barrierFoot(o), o.objectId).toBeGreaterThan(o.y + edge)
          expect(arm.bottom, o.objectId).toBeGreaterThan(barrierFoot(o) - housing)
          expect(barrierArm({ ...o, state: 'open' }, 100)).toBeNull()
          continue
        }
        expect(endOn(o), o.objectId).toBe(true)
        // The gate stands on the road from its south edge, at least the road's width tall.
        const gateTop = o.y + ROAD_HALF - 2 * edge
        const runs = wingRuns(o, gateTop)
        const spans = [...runs.map((r) => [r.from, r.to]), [gateTop, o.y + ROAD_HALF]].sort(
          (a, b) => a[0] - b[0],
        )
        for (let i = 1; i < spans.length; i++) {
          expect(spans[i][0], `${o.objectId}: no gap in the line`).toBeLessThanOrEqual(
            spans[i - 1][1],
          )
        }
        const north = Math.min(...runs.map((r) => r.from))
        const south = Math.max(...runs.map((r) => r.to))
        expect(north).toBe(o.y - WING_REACH)
        expect(south - (o.y + edge), o.objectId).toBeGreaterThan(150)
        // Each end of the line is in the band's wood: a tree within reach of it.
        const band = forest.filter((t) => t.band === o.objectId && t.kind === 'tree')
        for (const end of [north, south]) {
          expect(
            band.some((t) => Math.hypot(t.x - o.x, t.y - end) < 200),
            `${o.objectId}: wood at the line's end ${end}`,
          ).toBe(true)
        }
      }
    })
  }
})

describe('EARS-828/827: no lane reads as a branch road glued to another (the re-review of #681)', () => {
  for (const name of NAMES) {
    it(`${name}: no two lanes (streets, drives), and no lane and a road, run side by side within ${GLUE_GAP} px centre to centre over more than ${GLUE_RUN} px`, () => {
      const { model } = sceneOf(name)
      const lanes = model.streets.filter((s) => s.minor)
      for (const [i, a] of lanes.entries()) {
        for (const b of lanes.slice(i + 1)) {
          expect(
            lanesGlued([a.from, a.to], [b.from, b.to]),
            `${a.minor} ${JSON.stringify([a.from, a.to])} x ${b.minor} ${JSON.stringify([b.from, b.to])}`,
          ).toBe(false)
        }
        for (const road of model.roads) {
          for (const [p, q] of segmentsOf(road.points)) {
            expect(
              lanesGlued([a.from, a.to], [p, q]),
              `${a.minor} ${JSON.stringify([a.from, a.to])} x ${road.id}`,
            ).toBe(false)
          }
        }
      }
    })
  }

  it("branchStreets: a join that would cross an object or run beside a drive ends on that drive's foot instead", () => {
    const region: SceneRegion = {
      id: 'r',
      title: 'R',
      x: 0,
      y: 0,
      width: 2800,
      height: 2400,
      cx: 1400,
      cy: 1200,
      plate: { x: 0, y: 0 },
      capital: false,
      plateRevealed: true,
      later: false,
    }
    const drive = [
      [
        { x: 780, y: 700 },
        { x: 780, y: 100 },
      ],
    ] as const
    const streets = branchStreets({
      region,
      loose: [{ x: 1000, y: 1000 }],
      lane: { left: 230, right: 230 },
      streetY: (y) => y + 84,
      road: [
        { x: 100, y: 100 },
        { x: 2000, y: 100 },
      ],
      bands: [],
      // The place itself, straight above the street's left end.
      objects: [{ left: 870, right: 1130, top: 750, bottom: 1040 }],
      drives: [{ legs: drive, joins: true }],
    })
    expect(streets.some((st) => st.to.x === 780 && st.to.y === 700)).toBe(true)
    for (const st of streets) {
      expect(lanesGlued([st.from, st.to], drive[0]), JSON.stringify(st)).toBe(false)
      expect(
        segmentMeetsBox(st.from, st.to, { left: 870, right: 1130, top: 750, bottom: 1040 }, 0),
        JSON.stringify(st),
      ).toBe(false)
    }
  })

  it('lanesGlued: side by side within the gap is glued; one going on from the other, crossing it, or far apart is not', () => {
    const at = (x1: number, y1: number, x2: number, y2: number) =>
      [
        { x: x1, y: y1 },
        { x: x2, y: y2 },
      ] as const
    // The stand's old Doctor.School join beside the podcast studio's drive: 70 px apart over 330 px.
    expect(lanesGlued(at(4530, 872, 4530, 1862), at(4600, 872, 4600, 1202))).toBe(true)
    expect(lanesGlued(at(0, 0, 0, 500), at(0, 500, 0, 900))).toBe(false)
    expect(lanesGlued(at(0, 0, 0, 500), at(-200, 250, 200, 250))).toBe(false)
    expect(lanesGlued(at(0, 0, 0, 500), at(GLUE_GAP, 0, GLUE_GAP, 500))).toBe(false)
    expect(lanesGlued(at(0, 0, 0, 500), at(100, 450, 100, 900))).toBe(false)
  })
})

describe('EARS-828: a straight join from the streets to the road never crosses a band', () => {
  it('takes no join through a band, even when the road is straight ahead', () => {
    const region: SceneRegion = {
      id: 'r',
      title: 'R',
      x: 0,
      y: 0,
      width: 2800,
      height: 2400,
      cx: 1400,
      cy: 1200,
      plate: { x: 0, y: 0 },
      capital: false,
      plateRevealed: true,
      later: false,
    }
    const band: SceneBox = { left: 0, right: 2800, top: 600, bottom: 700 }
    const streets = branchStreets({
      region,
      loose: [{ x: 1000, y: 1000 }],
      lane: { left: 230, right: 230 },
      streetY: (y) => y + 84,
      // The road runs straight above the street's left end, the band between.
      road: [
        { x: 930, y: 100 },
        { x: 930, y: 500 },
      ],
      bands: [band],
      objects: [],
    })
    expect(streets.length).toBeGreaterThan(0)
    for (const st of streets) {
      expect(segmentMeetsBox(st.from, st.to, band, 0), JSON.stringify(st)).toBe(false)
    }
  })
})

describe('EARS-835/828: the forest under the fog (#671)', () => {
  it('the stand under its derived fog: the same recipe, no band or wild tree on a fogged cell, and on revealed ground the same trees as with everything revealed', () => {
    const statuses: Record<string, WorkStatus> = {
      'fence-key': 'in_progress',
      'barrier-key': 'in_progress',
    }
    const all = sceneOf('stand', statuses).model
    const fogged = sceneOf('stand', statuses, () => undefined).model
    expect(fogged.forest).toEqual(all.forest)
    const everywhere = forestOf(all)
    const shown = forestOf(fogged)
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.length).toBeLessThan(everywhere.length)
    expect(shown.some((t) => t.band)).toBe(true)
    // Exactly the everywhere-trees that stand on the fogged scene's revealed ground.
    expect(growForest(all.forest, fogged.revealed)).toEqual(shown)
    expect(
      fogViolations(fogged).filter((v) => v.startsWith('band') || v.startsWith('wild')),
    ).toEqual([])
  })
})

describe("EARS-836: the road's line as the brush follows it", () => {
  it('starts and ends on the road, never leaves a gap for the brush, and rounds each corner within its bend', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 60 },
      { x: 460, y: 60 },
      { x: 460, y: 500 },
    ]
    const line = roundedPath(points)
    expect(line[0]).toEqual(points[0])
    expect(line[line.length - 1]).toEqual(points[points.length - 1])
    for (let i = 1; i < line.length; i++) {
      expect(Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y)).toBeLessThanOrEqual(
        ROAD_DAB + 1e-6,
      )
    }
    // Every drawn point stays within a bend's reach of the road's own line.
    const legs = segmentsOf(points)
    for (const p of line) {
      expect(Math.min(...legs.map(([a, b]) => distanceToSegment(p, a, b)))).toBeLessThan(
        ROAD_BEND / 2,
      )
    }
    // A corner is cut, not drawn square: no drawn point at the first corner.
    expect(line.some((p) => p.x === 400 && p.y === 0)).toBe(false)
  })

  it('a straight road is drawn straight', () => {
    const line = roundedPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 300, y: 0 },
    ])
    expect(line.every((p) => p.y === 0)).toBe(true)
  })
})
