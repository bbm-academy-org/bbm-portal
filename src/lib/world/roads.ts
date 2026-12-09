import type { PlaceableList, Road, World } from './schema'

/**
 * Road geometry of the placement engine (spec 633 §C, EARS-827–829, #669):
 * which side a road enters a region by, where it leaves the capital, the
 * cell-path search, and the whole-map «only way through» check. The per-region
 * placement of a road's stops lives in `./placement.ts`; this module holds the
 * pieces that are pure geometry.
 */

/**
 * Cells per region side. Every region has this size (spec: «one size for every
 * region»). Odd, so the capital has a middle cell for its castle (#713); seven
 * lines hold the real worlds' regions (at most seven objects each) with room
 * to grow, and a side still takes four road exits two cells apart (0, 2, 4, 6).
 */
export const REGION_SIZE = 7
/**
 * Empty cells between neighbouring regions: a road running along a gap takes
 * its middle line, one cell clear of the regions on both sides (EARS-829). An
 * engine constant, never grown for a file — so adding a road moves no region.
 */
export const REGION_GAP = 3
export const REGION_STRIDE = REGION_SIZE + REGION_GAP
/** The furthest (Chebyshev) a later stop stands from the previous one (EARS-827). */
export const STOP_STEP = 2
/** The middle cell of a region side, `0…6` (EARS-827). */
export const SIDE_MIDDLE = (REGION_SIZE - 1) / 2
/** At most this many roads leave the capital through one side (EARS-806). */
export const MAX_EXITS_PER_SIDE = 4

export type Side = 'west' | 'east' | 'north' | 'south'

export interface Cell {
  x: number
  y: number
}

export const cellKey = (x: number, y: number): string => `${x},${y}`
export const keyOf = (c: Cell): string => cellKey(c.x, c.y)
export const sameCell = (a: Cell, b: Cell): boolean => a.x === b.x && a.y === b.y

const OPPOSITE: Record<Side, Side> = { west: 'east', east: 'west', north: 'south', south: 'north' }

/**
 * The side of the region at `from` that faces the region at `to`, by the
 * difference of their `cell`s: west/east WHERE |dx| ≥ |dy| (a diagonal
 * neighbour included), otherwise north/south (EARS-827).
 */
export function sideToward(from: readonly [number, number], to: readonly [number, number]): Side {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'east' : 'west'
  return dy > 0 ? 'south' : 'north'
}

/** The side of the region at `to` a road coming from `from` enters by. */
export function entrySide(from: readonly [number, number], to: readonly [number, number]): Side {
  return OPPOSITE[sideToward(from, to)]
}

/** Whether a side runs north–south (its cells are numbered by y). */
export const verticalSide = (side: Side): boolean => side === 'west' || side === 'east'

/**
 * A region-local cell by its depth `a` from `side` (0 on that side's edge,
 * −1 the ground just outside it) and its place `b` along the side (0…6, north
 * to south or west to east).
 */
export function cellAt(side: Side, a: number, b: number): Cell {
  const far = REGION_SIZE - 1
  switch (side) {
    case 'west':
      return { x: a, y: b }
    case 'east':
      return { x: far - a, y: b }
    case 'north':
      return { x: b, y: a }
    case 'south':
      return { x: b, y: far - a }
  }
}

/** The inverse of `cellAt`: a region-local cell's depth and place relative to `side`. */
export function depthOf(side: Side, c: Cell): { a: number; b: number } {
  const far = REGION_SIZE - 1
  switch (side) {
    case 'west':
      return { a: c.x, b: c.y }
    case 'east':
      return { a: far - c.x, b: c.y }
    case 'north':
      return { a: c.y, b: c.x }
    case 'south':
      return { a: far - c.y, b: c.x }
  }
}

export const chebyshev = (a: Cell, b: Cell): number =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))

export const insideRegion = (c: Cell): boolean =>
  c.x >= 0 && c.y >= 0 && c.x < REGION_SIZE && c.y < REGION_SIZE

const STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

export const neighbours = (c: Cell): Cell[] =>
  STEPS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }))

/** All cells of a region ordered by closeness to (ax, ay) — the engine's fixed scan order. */
export function cellsAround(ax: number, ay: number): Cell[] {
  const cells: Array<Cell & { d: number; c: number }> = []
  for (let y = 0; y < REGION_SIZE; y++) {
    for (let x = 0; x < REGION_SIZE; x++) {
      const dx = Math.abs(x - ax)
      const dy = Math.abs(y - ay)
      cells.push({ x, y, d: dx + dy, c: Math.max(dx, dy) })
    }
  }
  cells.sort((a, b) => a.d - b.d || a.c - b.c || a.y - b.y || a.x - b.x)
  return cells.map(({ x, y }) => ({ x, y }))
}

/**
 * The cheapest 4-connected path from `start` to a cell `isTarget` accepts, over
 * cells `passable` accepts (the start need not be). A step costs `stepCost` of
 * the cell stepped onto, a turn one more — so routes run straight where they
 * can. Ties are broken by a fixed neighbour order: a pure function of its
 * inputs (EARS-820). Returns the cells from `start` to the target, both included.
 */
export function cheapestPath(
  start: Cell,
  isTarget: (c: Cell) => boolean,
  passable: (c: Cell) => boolean,
  stepCost: (c: Cell) => number = () => 2,
): Cell[] | null {
  if (isTarget(start)) return [start]
  interface State {
    cell: Cell
    dir: number
    cost: number
    prev: number
  }
  const states: State[] = [{ cell: start, dir: -1, cost: 0, prev: -1 }]
  const best = new Map<string, number>([[`${keyOf(start)}|-1`, 0]])
  const heap = new MinHeap()
  heap.push(0, 0)
  const done = new Set<number>()
  while (heap.size > 0) {
    const index = heap.pop()
    if (done.has(index)) continue
    done.add(index)
    const state = states[index]
    if (isTarget(state.cell)) {
      const path: Cell[] = []
      for (let i = index; i >= 0; i = states[i].prev) path.push(states[i].cell)
      return path.reverse()
    }
    STEPS.forEach(([dx, dy], dir) => {
      const cell = { x: state.cell.x + dx, y: state.cell.y + dy }
      if (!passable(cell)) return
      const cost = state.cost + stepCost(cell) + (state.dir !== -1 && state.dir !== dir ? 1 : 0)
      const key = `${keyOf(cell)}|${dir}`
      const known = best.get(key)
      if (known !== undefined && known <= cost) return
      best.set(key, cost)
      states.push({ cell, dir, cost, prev: index })
      heap.push(cost, states.length - 1)
    })
  }
  return null
}

/** A binary min-heap of state indices by cost; equal costs pop in insertion order. */
class MinHeap {
  private items: Array<[number, number]> = []
  get size(): number {
    return this.items.length
  }
  push(cost: number, index: number): void {
    const items = this.items
    items.push([cost, index])
    let i = items.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (!less(items[i], items[parent])) break
      ;[items[i], items[parent]] = [items[parent], items[i]]
      i = parent
    }
  }
  pop(): number {
    const items = this.items
    const top = items[0]
    const last = items.pop()!
    if (items.length > 0) {
      items[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < items.length && less(items[l], items[m])) m = l
        if (r < items.length && less(items[r], items[m])) m = r
        if (m === i) break
        ;[items[i], items[m]] = [items[m], items[i]]
        i = m
      }
    }
    return top[1]
  }
}

const less = (a: [number, number], b: [number, number]) =>
  a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])

// ── a road's course through the regions ──────────────────────────────────────

export interface RoadStop {
  id: string
  list: PlaceableList
}

/** One region a road passes through: its stops there, in road order. */
export interface RoadVisit {
  road: string
  region: string
  stops: RoadStop[]
  /** The road ends here (its `to` region, or the region of its `to` goal). */
  ends: boolean
  /** The side the road enters by (EARS-827). */
  entry: Side
  /** The side it leaves by, towards its next region; null where it ends. */
  exit: Side | null
  /** The next region's `cell` minus this one's; null where the road ends. */
  toward: readonly [number, number] | null
  /**
   * Where along the entry side (region-local, 0…6) the road comes from: the
   * capital exit's cell when the capital's exit lines up with this region,
   * else null — then `fromLow` says from which end of the side it comes.
   */
  approach: number | null
  fromLow: boolean
}

export interface RoadCourse {
  road: Road
  visits: RoadVisit[]
  /** The capital side the road leaves by, and the cell of that side (0…6). */
  exit: { side: Side; cell: number }
}

/** A world-grid cell's region, by the regions' fixed grid cells. */
export function regionGrid(world: World) {
  const at = new Map<string, string>()
  const cellOf = new Map<string, [number, number]>()
  for (const r of world.regions) {
    at.set(cellKey(r.cell[0], r.cell[1]), r.id)
    cellOf.set(r.id, [r.cell[0], r.cell[1]])
  }
  /** The region a world cell lies in, if any. */
  const regionAt = (c: Cell): string | undefined => {
    const gx = Math.floor(c.x / REGION_STRIDE)
    const gy = Math.floor(c.y / REGION_STRIDE)
    if (c.x - gx * REGION_STRIDE >= REGION_SIZE || c.y - gy * REGION_STRIDE >= REGION_SIZE) {
      return undefined
    }
    return at.get(cellKey(gx, gy))
  }
  return { regionAt, cellOf }
}

/**
 * Each road's course: its regions in order with their stops, the sides it
 * enters and leaves by, and its exit from the capital — the exits on one side
 * ordered by the first region's `cell` along that side, ties by file order,
 * the i-th of k taking the side's cell `3 − (k − 1) + 2i` (EARS-827). More than
 * four exits on one side cannot be routed (EARS-806).
 */
export function roadCourses(world: World): { courses: RoadCourse[]; errors: string[] } {
  const errors: string[] = []
  const capital = world.regions.find((r) => r.capital) ?? world.regions[0]
  if (!capital) return { courses: [], errors }
  const cellOf = new Map(world.regions.map((r) => [r.id, r.cell as [number, number]]))
  const objects = new Map<string, { region: string; list: PlaceableList }>()
  for (const list of ['places', 'obstacles', 'goals'] as const) {
    for (const o of world[list]) objects.set(o.id, { region: o.region, list })
  }

  const drafts: Array<{ road: Road; visits: RoadVisit[]; side: Side }> = []
  for (const road of world.roads) {
    const stops: Array<RoadStop & { region: string }> = []
    for (const id of road.via) {
      const o = objects.get(id)
      if (o && !stops.some((s) => s.id === id)) stops.push({ id, ...o })
    }
    const end = objects.get(road.to)
    if (end?.list === 'goals') stops.push({ id: road.to, ...end })
    const visits: RoadVisit[] = []
    for (const stop of stops) {
      const last = visits[visits.length - 1]
      if (last && last.region === stop.region) last.stops.push({ id: stop.id, list: stop.list })
      else visits.push(blankVisit(road.id, stop.region, [{ id: stop.id, list: stop.list }]))
    }
    const endRegion = end ? end.region : cellOf.has(road.to) ? road.to : undefined
    if (!endRegion || endRegion === capital.id) continue
    if (visits[visits.length - 1]?.region !== endRegion) {
      visits.push(blankVisit(road.id, endRegion, []))
    }
    visits[visits.length - 1].ends = true
    if (visits.some((v) => v.region === capital.id || !cellOf.has(v.region))) continue
    visits.forEach((visit, i) => {
      const from = i === 0 ? capital.cell : cellOf.get(visits[i - 1].region)!
      const here = cellOf.get(visit.region)!
      visit.entry = entrySide(from, here)
      const next = visits[i + 1]
      const there = next ? cellOf.get(next.region)! : null
      visit.exit = there ? sideToward(here, there) : null
      visit.toward = there ? [there[0] - here[0], there[1] - here[1]] : null
      const along = verticalSide(visit.entry) ? 1 : 0
      visit.fromLow = from[along] <= here[along]
    })
    drafts.push({ road, visits, side: sideToward(capital.cell, cellOf.get(visits[0].region)!) })
  }

  const exits = new Map<RoadCourse['road'], { side: Side; cell: number }>()
  for (const side of ['north', 'east', 'south', 'west'] as const) {
    const on = drafts
      .map((d, index) => ({ d, index }))
      .filter(({ d }) => d.side === side)
      .sort((a, b) => {
        const along = verticalSide(side) ? 1 : 0
        const ca = cellOf.get(a.d.visits[0].region)![along]
        const cb = cellOf.get(b.d.visits[0].region)![along]
        return ca - cb || a.index - b.index
      })
    if (on.length > MAX_EXITS_PER_SIDE) {
      errors.push(
        `дороги ${on.map(({ d }) => `«${d.road.id}»`).join(', ')} выходят из столицы «${capital.id}» с одной стороны (${SIDE_RU[side]}) — с одной стороны помещается не больше ${MAX_EXITS_PER_SIDE} дорог; перенесите регион (cell) на другую сторону от столицы`,
      )
      continue
    }
    on.forEach(({ d }, i) => {
      exits.set(d.road, { side, cell: SIDE_MIDDLE - (on.length - 1) + 2 * i })
    })
  }

  const courses: RoadCourse[] = []
  for (const d of drafts) {
    const exit = exits.get(d.road)
    if (!exit) continue
    // The capital exit's own place along the first region's entry side, when it lines up.
    const first = d.visits[0]
    const door = cellAt(exit.side, -1, exit.cell)
    const capitalOrigin = capital.cell.map((v) => v * REGION_STRIDE)
    const regionOrigin = cellOf.get(first.region)!.map((v) => v * REGION_STRIDE)
    const along = verticalSide(first.entry) ? 1 : 0
    const p = capitalOrigin[along] + (along === 1 ? door.y : door.x) - regionOrigin[along]
    if (p >= 0 && p < REGION_SIZE) first.approach = p
    else first.fromLow = p < 0
    courses.push({ road: d.road, visits: d.visits, exit })
  }
  return { courses, errors }
}

function blankVisit(road: string, region: string, stops: RoadStop[]): RoadVisit {
  return {
    road,
    region,
    stops,
    ends: false,
    entry: 'west',
    exit: null,
    toward: null,
    approach: null,
    fromLow: true,
  }
}

/**
 * The sides a road may leave a region by, in the order tried: the side facing
 * the next region, then the side across it turned toward the next region (by
 * the sign of the cross-axis difference, north/west on a tie), the opposite
 * side, and the last side.
 */
export function exitOrder(exit: Side, toward: readonly [number, number] | null): Side[] {
  const cross = verticalSide(exit) ? (toward?.[1] ?? 0) : (toward?.[0] ?? 0)
  const [low, high]: [Side, Side] = verticalSide(exit) ? ['north', 'south'] : ['west', 'east']
  const turn = cross > 0 ? high : low
  return [exit, turn, OPPOSITE[exit], OPPOSITE[turn]]
}

export const SIDE_RU: Record<Side, string> = {
  north: 'север',
  east: 'восток',
  south: 'юг',
  west: 'запад',
}

/** Whether a world cell lies on a gap's middle line (EARS-829). */
export function onGapMiddle(c: Cell): boolean {
  const mid = REGION_SIZE + Math.floor(REGION_GAP / 2)
  const mod = (v: number) => ((v % REGION_STRIDE) + REGION_STRIDE) % REGION_STRIDE
  return mod(c.x) === mid || mod(c.y) === mid
}
