// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml, stringify } from 'yaml'

import {
  buildScene,
  currentStatuses,
  distanceToSegment,
  floodFromCapital,
  parseWorld,
  REGION_GAP,
  REGION_SIZE,
  REGION_STRIDE,
  roadToScene,
  STOP_STEP,
  type Cell,
  type World,
  type WorldLayout,
} from '@/lib/world'

import { revealEverything } from './fixtures/world-reveal'

/**
 * Placement, routing and the road paths of slice 10b (spec 633 §C, #669):
 * stops in road order at the EARS-827 distances, each obstacle across its road
 * with a band of forest cutting its region (EARS-828), every road routed on the
 * world grid from its own capital exit, sharing and touching no other road
 * outside the capital (EARS-829), the routing clause of EARS-806 and the
 * EARS-818 rejections. The stand's geometry is `tests/fixtures/world/stand-roads.yaml`
 * — a copy of the private `worlds/stand.yaml` (`bbm-academy-org/path-maps#4`)
 * with invented titles.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const SOURCES = {
  example: read('content/world/example.yaml'),
  stand: read('tests/fixtures/world/stand-roads.yaml'),
  'three-road fixture': read('tests/fixtures/world/three-roads.yaml'),
}
type Source = keyof typeof SOURCES

function parsed(source: string): { world: World; layout: WorldLayout } {
  const result = parseWorld(source)
  if (!result.ok) throw new Error(result.errors.join('\n'))
  return { world: result.world, layout: result.layout }
}

function errorsOf(source: string): string[] {
  const result = parseWorld(source)
  if (result.ok) throw new Error('expected the file to be rejected')
  return result.errors
}

/** The stand file as data, to grow scenario 7 and 10 out of it. */
const standData = () => parseYaml(SOURCES.stand) as Record<string, Array<Record<string, unknown>>>

const key = (c: Cell) => `${c.x},${c.y}`
const adjacent = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1
const neighbours = (c: Cell): Cell[] => [
  { x: c.x + 1, y: c.y },
  { x: c.x, y: c.y + 1 },
  { x: c.x - 1, y: c.y },
  { x: c.x, y: c.y - 1 },
]

/** The region a world cell lies in, from the layout's region boxes. */
function regionAt(layout: WorldLayout, c: Cell): string | undefined {
  return Object.entries(layout.regions).find(
    ([, r]) => c.x >= r.x && c.y >= r.y && c.x < r.x + r.size && c.y < r.y + r.size,
  )?.[0]
}

type Side = 'west' | 'east' | 'north' | 'south'

/** The side of `to` a road from `from` enters by — recomputed here from the cells (EARS-827). */
function entry(from: [number, number], to: [number, number]): Side {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'west' : 'east'
  return dy > 0 ? 'north' : 'south'
}

/** A region-local cell's depth from the entry side and its place along it. */
function depth(side: Side, c: { x: number; y: number }): { a: number; b: number } {
  const far = REGION_SIZE - 1
  if (side === 'west') return { a: c.x, b: c.y }
  if (side === 'east') return { a: far - c.x, b: c.y }
  if (side === 'north') return { a: c.y, b: c.x }
  return { a: far - c.y, b: c.x }
}

function stopsOf(world: World, roadId: string): string[] {
  const road = world.roads.find((r) => r.id === roadId)!
  return [...road.via, ...(world.goals.some((g) => g.id === road.to) ? [road.to] : [])]
}

const objectOf = (world: World, id: string) =>
  [...world.places, ...world.obstacles, ...world.goals].find((o) => o.id === id)!
const isObstacle = (world: World, id: string) => world.obstacles.some((o) => o.id === id)

describe('EARS-827: stops in road order at the stated cell distances', () => {
  for (const name of Object.keys(SOURCES) as Source[]) {
    it(`${name}: every road's stops lie along its path in via order — first nearest the entry side's middle, later ones ≤ ${STOP_STEP} cells on and never back, two cells beyond an obstacle`, () => {
      const { world, layout } = parsed(SOURCES[name])
      const capital = world.regions.find((r) => r.capital)!
      const cellOf = new Map(world.regions.map((r) => [r.id, r.cell as [number, number]]))
      const counted = { first: 0, later: 0, afterObstacle: 0 }
      expect(layout.roads.map((r) => r.id)).toEqual(world.roads.map((r) => r.id))
      for (const road of layout.roads) {
        const ids = stopsOf(world, road.id)
        expect(
          road.stops.map((s) => s.id),
          road.id,
        ).toEqual(ids)
        // Along the path in order: each stop's index is exposed and grows.
        road.stops.forEach((s, i) => {
          if (i > 0) expect(s.index, s.id).toBeGreaterThan(road.stops[i - 1].index)
          const placed = layout.objects[s.id]
          const at = road.path[s.index]
          if (isObstacle(world, s.id))
            expect(at, `${s.id} on its road`).toEqual({ x: placed.x, y: placed.y })
          else expect(adjacent(at, placed), `${s.id} beside its road`).toBe(true)
        })
        // The region the road came from into the current one, and the previous stop there.
        let region = capital.id
        let cameFrom = capital.id
        let prev: { id: string; local: { x: number; y: number } } | null = null
        for (const id of ids) {
          const placed = layout.objects[id]
          if (placed.region !== region) {
            cameFrom = region
            region = placed.region
            prev = null
          }
          const side = entry(cellOf.get(cameFrom)!, cellOf.get(region)!)
          const object = objectOf(world, id)
          const auto = !object.pin && !object.near
          const here = depth(side, placed.local)
          if (auto && !prev) {
            // The first stop in a region: the middle cell of the entry side, unless a pin holds it.
            const pinnedThere = Object.entries(layout.objects).some(
              ([other, o]) =>
                other !== id &&
                o.region === region &&
                o.pinned &&
                depth(side, o.local).a === 0 &&
                depth(side, o.local).b === 3,
            )
            if (!pinnedThere) expect(here, id).toEqual({ a: 0, b: 3 })
            counted.first++
          } else if (auto && prev) {
            const before = depth(side, prev.local)
            if (isObstacle(world, prev.id)) {
              // Exactly two cells beyond the obstacle, level with it; the cell between is road.
              expect(here, id).toEqual({ a: before.a + 2, b: before.b })
              const origin = layout.regions[region]
              const between = road.path.some((c) => {
                if (regionAt(layout, c) !== region) return false
                const d = depth(side, { x: c.x - origin.x, y: c.y - origin.y })
                return d.a === before.a + 1 && d.b === before.b
              })
              expect(between, `${id}: the cell between it and the obstacle is road`).toBe(true)
              counted.afterObstacle++
            } else {
              const cheb = Math.max(
                Math.abs(placed.local.x - prev.local.x),
                Math.abs(placed.local.y - prev.local.y),
              )
              expect(cheb, id).toBeLessThanOrEqual(STOP_STEP)
              expect(here.a, `${id} no closer to the entry side`).toBeGreaterThanOrEqual(before.a)
              counted.later++
            }
          }
          prev = { id, local: placed.local }
        }
      }
      expect(counted.first + counted.later + counted.afterObstacle).toBeGreaterThan(0)
      expect(counted.afterObstacle, 'a stop right after an obstacle').toBeGreaterThan(0)
    })
  }

  it('a diagonal region ([1, 1] from the capital [0, 0]) is entered through its west side', () => {
    const { layout } = parsed(SOURCES.stand)
    const road = layout.roads.find((r) => r.id === 'pharma-road')!
    const i = road.path.findIndex((c) => regionAt(layout, c) === 'pharma-land')
    const region = layout.regions['pharma-land']
    expect(layout.regions['pharma-land'].cell).toEqual([1, 1])
    expect(road.path[i].x).toBe(region.x)
    expect(road.path[i - 1]).toEqual({ x: region.x - 1, y: road.path[i].y })
  })

  it("an obstacle that is its region's last stop stands off the far edge, the road leaves from its far part, and the next region's first stop is at that region's entry-side middle", () => {
    const { layout } = parsed(SOURCES.stand)
    const pilot = layout.roads.find((r) => r.id === 'pilot-road')!
    const barrier = layout.objects['nmo-barrier']
    expect(barrier.region).toBe('doctor-school')
    const { a } = depth('west', barrier.local)
    // At least one line of the region beyond it (the stand's doctor-school is entered from the west).
    expect(a).toBeLessThanOrEqual(REGION_SIZE - 2)
    const inSchool = pilot.path.filter((c) => regionAt(layout, c) === 'doctor-school')
    const leaving = inSchool[inSchool.length - 1]
    expect(leaving.x - layout.regions['doctor-school'].x).toBeGreaterThan(a)
    // The fence of the next region is its first stop: the middle of its west side,
    // not two cells beyond the barrier.
    const fence = layout.objects['doctors-fence']
    expect(fence.region).toBe('doctors-land')
    expect(fence.local).toEqual({ x: 0, y: 3 })
  })

  it('the capital exits on the stand: pilot east 2, pharma east 4, schools south 3', () => {
    const { layout } = parsed(SOURCES.stand)
    const exits = Object.fromEntries(layout.roads.map((r) => [r.id, r.exit]))
    expect(exits).toEqual({
      'pilot-road': { side: 'east', cell: 2 },
      'pharma-road': { side: 'east', cell: 4 },
      'schools-road': { side: 'south', cell: 3 },
    })
    const first = Object.fromEntries(layout.roads.map((r) => [r.id, r.path[0]]))
    expect(first).toEqual({
      'pilot-road': { x: REGION_SIZE - 1, y: 2 },
      'pharma-road': { x: REGION_SIZE - 1, y: 4 },
      'schools-road': { x: 3, y: REGION_SIZE - 1 },
    })
  })

  it('EARS-806: five roads leaving the capital by one side are rejected, naming the roads', () => {
    const regions = [
      { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
      ...[-2, -1, 0, 1, 2].map((y, i) => ({ id: `land-${i}`, title: `Земля ${i}`, cell: [2, y] })),
    ]
    const roads = regions.slice(1).map((r) => ({ id: `road-to-${r.id}`, to: r.id }))
    const errors = errorsOf(stringify({ regions, roads })).join('\n')
    for (const road of roads) expect(errors).toContain(`«${road.id}»`)
    expect(errors).toMatch(/с одной стороны.*не больше 4 дорог/)
  })

  it("the exits on one side follow the first region's cell along that side, not file order: roads to [1, 1] then [1, 0] give [1, 0] east 2 and [1, 1] east 4", () => {
    const source = stringify({
      regions: [
        { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
        { id: 'low-land', title: 'Низ', cell: [1, 1] },
        { id: 'high-land', title: 'Верх', cell: [1, 0] },
      ],
      roads: [
        { id: 'to-low', to: 'low-land' },
        { id: 'to-high', to: 'high-land' },
      ],
    })
    const { layout } = parsed(source)
    expect(Object.fromEntries(layout.roads.map((r) => [r.id, r.exit]))).toEqual({
      'to-low': { side: 'east', cell: 4 },
      'to-high': { side: 'east', cell: 2 },
    })
  })

  it('an obstacle never stands on the far side of its region: pushed past depth 5 by a pinned previous stop, with a pinned stop after it, it is rejected (EARS-818), not put on depth 6', () => {
    // land is entered from the west: the depth is the local x. inn at depth 5
    // leaves the gate depth 5 (its band would cross inn) or depth 6, which is
    // one line short of the two the next stop needs beyond it.
    const source = stringify({
      regions: [
        { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
        { id: 'land', title: 'Земля', cell: [1, 0] },
      ],
      places: [
        { id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' },
        { id: 'inn', title: 'Двор', kind: 'building', region: 'land', pin: [5, 3] },
        { id: 'mine', title: 'Шахта', kind: 'factory', region: 'land', pin: [7, 5] },
      ],
      obstacles: [{ id: 'gate', title: 'Ворота', kind: 'fence', region: 'land' }],
      works: [{ id: 'key', title: 'Ключ', place: 'hall', opens: 'gate' }],
      roads: [{ id: 'gate-road', to: 'land', via: ['inn', 'gate', 'mine'] }],
    })
    const errors = errorsOf(source).join('\n')
    expect(errors).toMatch(/строка \d+, «gate»: .*регион/)
  })

  it("a road whose next region lies on the obstacle region's entry side leaves the far part by another side (capital [0, 0], obstacle in [1, 0], goal in [0, 1])", () => {
    const source = stringify({
      regions: [
        { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
        { id: 'a', title: 'А', cell: [1, 0] },
        { id: 'b', title: 'Б', cell: [0, 1] },
      ],
      places: [{ id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' }],
      obstacles: [{ id: 'gate', title: 'Ворота', kind: 'fence', region: 'a' }],
      goals: [{ id: 'prize', title: 'Приз', region: 'b' }],
      works: [
        { id: 'key', title: 'Ключ', place: 'hall', opens: 'gate' },
        { id: 'fill', title: 'Взнос', place: 'hall', fills: 'prize' },
      ],
      roads: [{ id: 'r', to: 'prize', via: ['gate'] }],
    })
    const { layout } = parsed(source)
    const road = layout.roads[0]
    const a = layout.regions.a
    const b = layout.regions.b
    const inA = road.path.filter((c) => regionAt(layout, c) === 'a')
    // It leaves a by its south edge, beyond the gate's band.
    const leaving = inA[inA.length - 1]
    expect(leaving.y).toBe(a.y + REGION_SIZE - 1)
    expect(leaving.x).toBeGreaterThan(layout.objects.gate.x)
    // And enters b by its east side, as EARS-827 says for a road from [1, 0].
    const entering = road.path.find((c) => regionAt(layout, c) === 'b')!
    expect(entering.x).toBe(b.x + REGION_SIZE - 1)
    for (let i = 1; i < road.path.length; i++) {
      expect(adjacent(road.path[i - 1], road.path[i])).toBe(true)
    }
  })
})

describe('EARS-828: each obstacle across its road, its band cutting the region in two', () => {
  for (const name of Object.keys(SOURCES) as Source[]) {
    it(`${name}: a band is the obstacle's whole column or row, crossed by no road or object; with the obstacle shut the flood fill over the whole map reaches nothing behind it`, () => {
      const { world, layout } = parsed(SOURCES[name])
      const roadCells = new Set(layout.roads.flatMap((r) => r.path.map(key)))
      const objectCells = new Set(Object.values(layout.objects).map(key))
      let checked = 0
      for (const road of layout.roads) {
        road.stops.forEach((stop, i) => {
          if (!isObstacle(world, stop.id)) return
          const o = layout.objects[stop.id]
          const band = layout.bands[stop.id]
          expect(band, stop.id).toHaveLength(REGION_SIZE - 1)
          const before = road.path[stop.index - 1]
          const alongX = before.y === o.y // the road crosses the obstacle west–east
          for (const c of band) {
            expect(regionAt(layout, c), stop.id).toBe(o.region)
            if (alongX) expect(c.x, stop.id).toBe(o.x)
            else expect(c.y, stop.id).toBe(o.y)
            expect(roadCells.has(key(c)), `${stop.id}: a road on its band`).toBe(false)
            expect(objectCells.has(key(c)), `${stop.id}: an object on its band`).toBe(false)
          }
          expect(band.some((c) => c.x === o.x && c.y === o.y)).toBe(false)

          const behind = road.stops.slice(i + 1).map((s) => layout.objects[s.id])
          const end = road.path[road.path.length - 1]
          const open = floodFromCapital(world, layout, new Set())
          for (const s of behind) expect(open.has(key(s)), 'reachable while open').toBe(true)
          expect(open.has(key(end))).toBe(true)
          const shut = floodFromCapital(world, layout, new Set([stop.id]))
          for (const s of behind) expect(shut.has(key(s)), `${stop.id} shut`).toBe(false)
          expect(shut.has(key(end)), `${stop.id} shut: the road's end`).toBe(false)
          checked++
        })
      }
      expect(checked).toBe(world.obstacles.length)
    })
  }

  it('the gap ground is closed: no flood fill steps off a road between regions', () => {
    const { world, layout } = parsed(SOURCES.stand)
    const roadCells = new Set(layout.roads.flatMap((r) => r.path.map(key)))
    for (const c of floodFromCapital(world, layout, new Set())) {
      const [x, y] = c.split(',').map(Number)
      if (regionAt(layout, { x, y }) === undefined) expect(roadCells.has(c), c).toBe(true)
    }
  })

  it('EARS-818: a band crossing a pinned object is rejected, naming the obstacle and the pinned object', () => {
    // The lowland's first stop is its barrier on the entry (north) edge: its band is that whole row.
    const source = SOURCES['three-road fixture']
      .replace(
        '  - { id: cure, title: Лекарство, region: lowland }',
        '  - { id: cure, title: Лекарство, region: lowland }\n  - { id: flag, title: Флаг, region: lowland, pin: [6, 0] }',
      )
      .replace(
        '  - { id: cure-input, title: Опыт, place: lab, fills: cure }',
        '  - { id: cure-input, title: Опыт, place: lab, fills: cure }\n  - { id: flag-input, title: Флаг, place: lab, fills: flag }',
      )
    const errors = errorsOf(source).join('\n')
    expect(errors).toMatch(/строка \d+, «low-barrier».*полоса леса.*«flag»/)
  })

  it("EARS-818: a region whose first road stop is an obstacle while it has a place that is not a stop is rejected, naming the obstacle's line, the obstacle and the place", () => {
    const source = SOURCES['three-road fixture'].replace(
      '  - { id: lab, title: Лаборатория, kind: studio, region: lowland }',
      '  - { id: lab, title: Лаборатория, kind: studio, region: lowland }\n  - { id: shed, title: Сарай, kind: building, region: lowland }',
    )
    const line = source.split('\n').findIndex((l) => l.includes('id: low-barrier')) + 1
    const errors = errorsOf(source)
    const error = errors.find((e) => e.includes('«shed»'))
    expect(error, errors.join('\n')).toBeDefined()
    expect(error).toMatch(
      new RegExp(`^строка ${line}, «low-barrier»: препятствие — первая остановка`),
    )
    expect(error).toContain('«south-road»')
  })
})

describe('EARS-829: every road routed from its own capital exit, sharing and touching no other', () => {
  for (const name of Object.keys(SOURCES) as Source[]) {
    it(`${name}: one continuous path per road, its own exit, no shared or touching cell outside the capital, no region it has no stop in`, () => {
      const { world, layout } = parsed(SOURCES[name])
      const capital = world.regions.find((r) => r.capital)!.id
      const owner = new Map<string, string>()
      const exits = new Set<string>()
      for (const road of layout.roads) {
        // Continuous, no cell twice.
        road.path.forEach((c, i) => {
          if (i > 0) expect(adjacent(road.path[i - 1], c), `${road.id} @${i}`).toBe(true)
        })
        expect(new Set(road.path.map(key)).size).toBe(road.path.length)
        // Its own exit: the first cell, in the capital, and only that cell there.
        expect(regionAt(layout, road.path[0])).toBe(capital)
        expect(
          road.path.slice(1).some((c) => regionAt(layout, c) === capital),
          road.id,
        ).toBe(false)
        exits.add(key(road.path[0]))
        // Only the regions where it has a stop or ends.
        const allowed = new Set([
          capital,
          ...stopsOf(world, road.id).map((id) => layout.objects[id].region),
          ...world.regions
            .filter((r) => r.id === world.roads.find((x) => x.id === road.id)!.to)
            .map((r) => r.id),
        ])
        for (const c of road.path) {
          const region = regionAt(layout, c)
          if (region) expect(allowed.has(region), `${road.id} in ${region}`).toBe(true)
        }
        for (const c of road.path) {
          if (regionAt(layout, c) === capital) continue
          expect(owner.get(key(c)), `${key(c)} on two roads`).toBeUndefined()
          owner.set(key(c), road.id)
        }
      }
      expect(exits.size).toBe(layout.roads.length)
      for (const road of layout.roads) {
        road.path.forEach((c, i) => {
          if (regionAt(layout, c) !== undefined) return
          for (const n of neighbours(c)) {
            // Outside the regions it touches a region only where it enters or leaves it …
            if (regionAt(layout, n) !== undefined) {
              const onPath =
                key(n) === key(road.path[i - 1] ?? c) || key(n) === key(road.path[i + 1] ?? c)
              expect(onPath, `${road.id} touches ${regionAt(layout, n)} at ${key(c)}`).toBe(true)
            }
            // … and never another road.
            const other = owner.get(key(n))
            if (other) expect(other, `${road.id} beside ${other} at ${key(c)}`).toBe(road.id)
          }
        })
      }
    })
  }

  it('the same file always gives the same layout (EARS-820)', () => {
    for (const source of Object.values(SOURCES)) {
      expect(parsed(source).layout).toEqual(parsed(source).layout)
    }
  })

  it('adding an object in one region moves nothing in another (EARS-824)', () => {
    const before = parsed(SOURCES.stand).layout
    for (const region of [
      'capital',
      'doctor-school',
      'doctors-land',
      'pharma-land',
      'other-schools',
    ]) {
      const data = standData()
      data.goals.push({ id: 'new-goal', title: 'Новая', region })
      data.works.push({ id: 'new-input', title: 'Вход', place: 'treasury', fills: 'new-goal' })
      const after = parsed(stringify(data)).layout
      for (const [id, o] of Object.entries(before.objects)) {
        if (o.region !== region)
          expect(after.objects[id], `${id} after adding in ${region}`).toEqual(o)
      }
      expect(after.regions).toEqual(before.regions)
    }
  })

  it(`REGION_GAP = ${REGION_GAP}: the pharma road runs from the capital's east cell 4 down the vertical gap's middle line to pharma-land's west entry, clear of the capital, doctor-school, other-schools and the pilot road`, () => {
    expect(REGION_GAP).toBe(3)
    expect(REGION_STRIDE).toBe(REGION_SIZE + 3)
    const { layout } = parsed(SOURCES.stand)
    const pharma = layout.roads.find((r) => r.id === 'pharma-road')!
    const pilot = layout.roads.find((r) => r.id === 'pilot-road')!
    const middle = REGION_SIZE + 1 // the gap between the capital column and the next
    expect(pharma.path[0]).toEqual({ x: REGION_SIZE - 1, y: 4 })
    const land = layout.regions['pharma-land']
    const down = pharma.path.filter((c) => c.x === middle).map((c) => c.y)
    expect(Math.min(...down)).toBe(4)
    expect(Math.max(...down)).toBeGreaterThanOrEqual(land.y)
    // Every cell between the capital and pharma-land's west edge is on that line, save the doors.
    const gap = pharma.path.filter((c) => regionAt(layout, c) === undefined)
    for (const c of gap) expect([middle - 1, middle, middle + 1], key(c)).toContain(c.x)
    expect(gap.filter((c) => c.x !== middle)).toHaveLength(2)
    const enter = pharma.path.find((c) => regionAt(layout, c) === 'pharma-land')!
    expect(enter.x).toBe(land.x)
    for (const c of pharma.path.slice(1)) {
      expect(['capital', 'doctor-school', 'other-schools']).not.toContain(regionAt(layout, c))
    }
    const pilotCells = pilot.path.filter((c) => regionAt(layout, c) !== 'capital')
    for (const c of pharma.path.slice(1)) {
      for (const p of pilotCells) expect(key(c) === key(p) || adjacent(c, p), key(c)).toBe(false)
    }
  })

  it("the stand and the team's world (the stand without its stand-only objects) are not rejected under EARS-806", () => {
    expect(parseWorld(SOURCES.stand).ok).toBe(true)
    const data = standData()
    // `worlds/bbm.yaml` is the stand minus the objects marked «Только стенд».
    data.places = data.places.filter((p) => p.id !== 'stand-studio')
    data.obstacles = data.obstacles.filter((o) => o.id !== 'nmo-barrier')
    data.works = data.works.filter((w) => w.opens !== 'nmo-barrier')
    data.roads[0].via = (data.roads[0].via as string[]).filter((id) => id !== 'nmo-barrier')
    const result = parseWorld(stringify(data))
    expect(result.ok ? [] : result.errors).toEqual([])
  })

  /** Scenario 7's region west of the capital (or scenario 10's north of it), with a fortress on its road. */
  function withRegion(data: ReturnType<typeof standData>, id: string, cell: [number, number]) {
    data.regions.push({ id, title: id, cell })
    data.obstacles.push({ id: `${id}-fortress`, title: 'Крепость', kind: 'wall', region: id })
    data.goals.push({ id: `${id}-goal`, title: 'Цель', region: id })
    data.works.push({
      id: `${id}-key`,
      title: 'Письмо',
      place: 'treasury',
      opens: `${id}-fortress`,
    })
    data.works.push({ id: `${id}-input`, title: 'Вход', place: 'treasury', fills: `${id}-goal` })
    data.roads.push({ id: `${id}-road`, to: `${id}-goal`, via: [`${id}-fortress`] })
    return data
  }

  it('region cells may be negative: scenario 7 (a road to [-1, 0] with a fortress) leaves by the west cell 3 straight across the gap, the stand roads keep their exits; scenario 10 adds a road to [0, -1] by the north cell 3; routing stays inside the bounding box grown by REGION_GAP', () => {
    const stand = parsed(SOURCES.stand).layout
    const exitsOf = (layout: WorldLayout) =>
      Object.fromEntries(layout.roads.map((r) => [r.id, r.exit]))
    const seven = parsed(stringify(withRegion(standData(), 'west-land', [-1, 0]))).layout
    const west = seven.roads.find((r) => r.id === 'west-land-road')!
    expect(west.exit).toEqual({ side: 'west', cell: 3 })
    const fortress = seven.objects['west-land-fortress']
    const toFortress = west.path.slice(0, west.stops[0].index + 1)
    for (const c of toFortress) expect(c.y, key(c)).toBe(3)
    expect(toFortress[toFortress.length - 1]).toEqual({ x: fortress.x, y: fortress.y })
    for (const road of stand.roads) expect(exitsOf(seven)[road.id]).toEqual(road.exit)

    const ten = parsed(
      stringify(withRegion(withRegion(standData(), 'west-land', [-1, 0]), 'north-land', [0, -1])),
    ).layout
    expect(exitsOf(ten)['north-land-road']).toEqual({ side: 'north', cell: 3 })
    for (const road of stand.roads) expect(exitsOf(ten)[road.id]).toEqual(road.exit)

    for (const layout of [seven, ten]) {
      const boxes = Object.values(layout.regions)
      const min = (axis: 'x' | 'y') => Math.min(...boxes.map((r) => r[axis])) - REGION_GAP
      const max = (axis: 'x' | 'y') =>
        Math.max(...boxes.map((r) => r[axis] + r.size - 1)) + REGION_GAP
      for (const road of layout.roads) {
        for (const c of road.path) {
          expect(c.x).toBeGreaterThanOrEqual(min('x'))
          expect(c.x).toBeLessThanOrEqual(max('x'))
          expect(c.y).toBeGreaterThanOrEqual(min('y'))
          expect(c.y).toBeLessThanOrEqual(max('y'))
        }
      }
    }
  })

  it('EARS-806: a road to [2, 1] listed after the pharma road cannot be routed and is rejected, naming both roads', () => {
    const data = withRegion(standData(), 'south-east', [2, 1])
    const errors = errorsOf(stringify(data))
    const error = errors.find((e) => e.includes('«south-east-road»'))
    expect(error, errors.join('\n')).toBeDefined()
    expect(error).toContain('«pharma-road»')
    expect(error).toMatch(
      /^строка \d+, «south-east-road»: дорогу не провести к региону «south-east»/,
    )
    expect(error).toContain('дороги сходятся только в столице')
  })
})

describe('the scene paints each road as its cell path (#669)', () => {
  it("a scene road carries the road's id, its stops by point index and a point per path cell, from inside the capital, each road from its own exit", () => {
    const { world, layout } = parsed(SOURCES.stand)
    const model = buildScene(
      world,
      layout,
      currentStatuses(world, new Map()),
      new Date('2026-12-02T12:00:00Z'),
      revealEverything(layout),
    )
    expect(model.roads.map((r) => r.id)).toEqual(['pilot-road', 'pharma-road', 'schools-road'])
    expect(model.roads.map((r) => r.region)).toEqual([
      'doctors-land',
      'pharma-land',
      'other-schools',
    ])
    const capital = model.regions.find((r) => r.capital)!
    model.roads.forEach((road, i) => {
      expect(road.points.length).toBeGreaterThanOrEqual(layout.roads[i].path.length)
      expect(road.stops.map((st) => st.id)).toEqual(layout.roads[i].stops.map((st) => st.id))
      // Each scene stop is the point of its path cell: the shared mapping, leaned as the road leans.
      const { points } = roadToScene(model.grid, layout.roads[i].path, layout.roads[i].stops)
      for (const st of road.stops) expect(road.points[st.index]).toEqual(points[st.index])
      const [p] = road.points
      expect(
        p.x >= capital.x &&
          p.x <= capital.x + capital.width &&
          p.y >= capital.y &&
          p.y <= capital.y + capital.height,
      ).toBe(true)
    })
    expect(new Set(model.roads.map((r) => `${r.points[0].x},${r.points[0].y}`)).size).toBe(3)
    // The road passes its place stops: the point at a stop's index is near the place's sprite.
    for (const [i, road] of layout.roads.entries()) {
      for (const stop of road.stops) {
        const sprite = model.sprites.find(
          (s) =>
            s.objectId === stop.id &&
            (s.kind === 'place' || s.kind === 'obstacle' || s.kind === 'conveyor'),
        )
        if (!sprite) continue
        const at = model.roads[i].stops.find((st) => st.id === stop.id)!.index
        const p = model.roads[i].points[at]
        expect(Math.hypot(p.x - sprite.x, p.y - sprite.y), stop.id).toBeLessThan(700)
      }
    }
  })

  for (const name of Object.keys(SOURCES) as Source[]) {
    it(`${name}: every road starts on a capital street and runs only level or upright — no grid step becomes a diagonal`, () => {
      const { world, layout } = parsed(SOURCES[name])
      const model = buildScene(
        world,
        layout,
        currentStatuses(world, new Map()),
        new Date('2026-12-02T12:00:00Z'),
        revealEverything(layout),
      )
      const capital = model.regions.find((r) => r.capital)!
      const streets = model.streets.filter((st) => st.region === capital.id)
      for (const road of model.roads) {
        const [start] = road.points
        const onStreet = streets.some((st) => distanceToSegment(start, st.from, st.to) < 1)
        expect(onStreet, road.id).toBe(true)
        for (let i = 1; i < road.points.length; i++) {
          const p = road.points[i - 1]
          const q = road.points[i]
          const level = Math.abs(q.y - p.y) < 0.5
          const upright = Math.abs(q.x - p.x) < 0.5
          expect(level || upright, `${road.id} step ${i}`).toBe(true)
        }
      }
      // A road runs straight on through a region's door: the step between a
      // cell between regions and a region's cell never needs an elbow.
      for (const road of layout.roads) {
        const every = road.path.map((_, i) => ({ id: String(i), index: i }))
        const at = roadToScene(model.grid, road.path, every).stops.map((st) => st.index)
        for (let i = 1; i < road.path.length; i++) {
          const door = !!regionAt(layout, road.path[i]) !== !!regionAt(layout, road.path[i - 1])
          if (door) expect(at[i] - at[i - 1], `${road.id} door at ${i}`).toBe(1)
        }
      }
      // The capital's street network is one piece: every street touches another.
      for (const st of streets) {
        const touches = streets.some(
          (o) =>
            o !== st &&
            (distanceToSegment(st.from, o.from, o.to) < 1 ||
              distanceToSegment(st.to, o.from, o.to) < 1 ||
              distanceToSegment(o.from, st.from, st.to) < 1),
        )
        expect(touches || streets.length === 1).toBe(true)
      }
    })
  }
})
