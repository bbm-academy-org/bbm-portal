import {
  cellAt,
  cellKey,
  cellsAround,
  chebyshev,
  cheapestPath,
  depthOf,
  exitOrder,
  insideRegion,
  keyOf,
  neighbours,
  onGapMiddle,
  REGION_GAP,
  REGION_SIZE,
  REGION_STRIDE,
  regionGrid,
  roadCourses,
  sameCell,
  SIDE_MIDDLE,
  STOP_STEP,
  type Cell,
  type RoadCourse,
  type RoadVisit,
  type Side,
} from './roads'
import { PLACEABLE_LISTS, type Placeable, type PlaceableList, type World } from './schema'

export { REGION_GAP, REGION_SIZE, REGION_STRIDE, STOP_STEP, type Cell, type Side } from './roads'

/**
 * The deterministic placement engine (spec 633 §C, EARS-820–829, #638, #669).
 *
 * The file carries no coordinates beyond an optional `pin`. Every region is a
 * square of `REGION_SIZE × REGION_SIZE` cells whose top-left corner is fixed by
 * the region's own `cell` on the region grid (`cell × REGION_STRIDE`), so a
 * region never moves when others are added or removed. Each region's objects
 * are placed from the region's own file content and the course of the one road
 * through it (its sides, from the regions' `cell`s) — which is what keeps
 * EARS-824: an object added elsewhere changes nothing a region is placed from.
 *
 * Inside a region:
 *   1. pinned objects take their pin cells (EARS-822);
 *   2. the road's stops, in its `via` order (EARS-827): the first on the free
 *      cell nearest the middle of the entry side, each later one within
 *      `STOP_STEP` cells of the previous and no closer to the entry side, the
 *      stop right after an obstacle two cells beyond it, level with it; each
 *      obstacle across the road with its band of forest running to the
 *      region's edges (EARS-828); the road's cells inside the region are laid
 *      as the stops are, so a stop is only put where the road can reach it;
 *   3. the rest anchors-first (an object after the one it is `near`), in file
 *      order within one depth, each on the free cell nearest its anchor — the
 *      anchor object's cell, or the region's centre — off the road and the
 *      bands, a place before the region's first obstacle (EARS-821/823/828).
 *
 * Then every road is joined up on the world grid (EARS-829): from its own
 * capital exit, across the ground between regions to each region it passes,
 * sharing and touching no other road's cell outside the capital; and the
 * whole-map flood fill proves each obstacle the only way through (EARS-828).
 *
 * The engine assumes a world whose references already resolve (`./parse.ts`
 * checks them first). What it rejects itself is EARS-818 (pins, bands, stops
 * and objects that do not fit) and the routing clause of EARS-806.
 */

const CENTER = Math.floor((REGION_SIZE - 1) / 2)

export interface PlacedRegion {
  cell: [number, number]
  /** World-grid cell of the region's top-left corner. */
  x: number
  y: number
  size: number
}

export interface PlacedObject {
  region: string
  list: PlaceableList
  /** World-grid cell. */
  x: number
  y: number
  /** Cell inside the region, from its top-left corner. */
  local: { x: number; y: number }
  pinned: boolean
}

/** A road's routed cell path on the world grid (EARS-829). */
export interface RoutedRoad {
  id: string
  /** World-grid cells from the road's capital exit to its end, each four-adjacent to the next. */
  path: Cell[]
  /**
   * Each stop's index on `path`, in `via` order (the `to` goal last): the
   * obstacle's own cell for an obstacle, the road cell beside it for a place or a goal.
   */
  stops: Array<{ id: string; index: number }>
  /** The capital side the road leaves by and that side's cell (0…7). */
  exit: { side: Side; cell: number }
}

export interface WorldLayout {
  regions: Record<string, PlacedRegion>
  objects: Record<string, PlacedObject>
  /** Every road, in file order. */
  roads: RoutedRoad[]
  /** Each road obstacle's band of forest (EARS-828): world-grid cells, the obstacle's own excluded. */
  bands: Record<string, Cell[]>
}

export type PlacementResult = { ok: true; layout: WorldLayout } | { ok: false; errors: string[] }

interface Item {
  id: string
  list: PlaceableList
  object: Placeable
}

/** A road's part inside one region, region-local. */
interface RegionRoad {
  road: string
  cells: Cell[]
  /** Index into `cells` of each stop (see `RoutedRoad.stops`). */
  stops: Array<{ id: string; index: number }>
  /** The side the road leaves by; null where it ends. */
  exit: Side | null
  entry: Side
}

/** `near` depth inside the region: 0 for an object with no (resolvable) anchor. */
function nearDepth(item: Item, byId: Map<string, Item>, memo: Map<string, number>): number {
  const known = memo.get(item.id)
  if (known !== undefined) return known
  memo.set(item.id, 0) // loop guard — loops are rejected by parse before we get here
  const anchor = item.object.near ? byId.get(item.object.near) : undefined
  const depth = anchor ? nearDepth(anchor, byId, memo) + 1 : 0
  memo.set(item.id, depth)
  return depth
}

const quote = (ids: readonly string[]) => ids.map((id) => `«${id}»`).join(', ')

interface RegionInput {
  regionId: string
  origin: PlacedRegion
  items: Item[]
  /** The road through this region, if one enters it (EARS-806: at most one). */
  visit?: RoadVisit
  /** Cells kept free for the capital's road exits. */
  reserved: Cell[]
}

function placeRegion(
  input: RegionInput,
  objects: Record<string, PlacedObject>,
  bandsOut: Record<string, Cell[]>,
  errors: string[],
): RegionRoad | null {
  const { regionId, origin, items, visit } = input
  const taken = new Map<string, string>()
  const local = new Map<string, Cell>()
  const bands = new Set<string>()
  const road: Cell[] = []
  const onRoad = new Set<string>()
  const put = (item: Item, c: Cell, pinned: boolean) => {
    taken.set(keyOf(c), item.id)
    local.set(item.id, c)
    objects[item.id] = {
      region: regionId,
      list: item.list,
      x: origin.x + c.x,
      y: origin.y + c.y,
      local: { x: c.x, y: c.y },
      pinned,
    }
  }
  const free = (c: Cell) =>
    insideRegion(c) && !taken.has(keyOf(c)) && !bands.has(keyOf(c)) && !onRoad.has(keyOf(c))

  // 1. Pins.
  for (const item of items) {
    const pin = item.object.pin
    if (!pin) continue
    const [x, y] = pin
    if (!insideRegion({ x, y })) {
      errors.push(
        `«${item.id}»: pin [${x}, ${y}] вне региона «${regionId}» — допускается от 0 до ${REGION_SIZE - 1} по каждой оси`,
      )
      continue
    }
    const other = taken.get(cellKey(x, y))
    if (other) {
      errors.push(
        `«${item.id}» и «${other}» закреплены (pin) в одной клетке [${x}, ${y}] региона «${regionId}»`,
      )
      continue
    }
    put(item, { x, y }, true)
  }
  for (const c of input.reserved) {
    const other = taken.get(keyOf(c))
    if (other) {
      errors.push(
        `«${other}»: закреплён (pin) в клетке [${c.x}, ${c.y}] — через неё дорога выходит из столицы «${regionId}»; перенесите pin`,
      )
    }
    onRoad.add(keyOf(c))
  }

  // 2. The road's stops and its cells inside the region.
  const byId = new Map(items.map((i) => [i.id, i]))
  const stopIds = new Set(visit?.stops.map((s) => s.id) ?? [])
  let regionRoad: RegionRoad | null = null
  let firstObstacleDepth: number | null = null
  if (visit) {
    const laid = layRoad(visit, regionId, byId, { taken, local, bands, road, onRoad, put, free })
    if ('error' in laid) {
      errors.push(laid.error)
    } else {
      regionRoad = laid.road
      firstObstacleDepth = laid.firstObstacleDepth
      for (const [id, cells] of laid.bands) {
        bandsOut[id] = cells.map((c) => ({ x: origin.x + c.x, y: origin.y + c.y }))
      }
    }
  }
  const nearPart = (item: Item, c: Cell) =>
    item.list !== 'places' ||
    firstObstacleDepth === null ||
    depthOf(visit!.entry, c).a < firstObstacleDepth

  // A pinned place that is not a stop stands before the region's first obstacle (EARS-828).
  for (const item of items) {
    if (!item.object.pin || stopIds.has(item.id)) continue
    const at = local.get(item.id)
    if (at && regionRoad && !nearPart(item, at)) {
      errors.push(
        `«${item.id}»: закреплён (pin) за первым препятствием дороги «${visit!.road}» в регионе «${regionId}» — места, которые не остановки, стоят до препятствия`,
      )
    }
  }

  // 3. Everything else: anchors first, file order within one depth.
  const memo = new Map<string, number>()
  const order = items
    .map((item, index) => ({ item, index, depth: nearDepth(item, byId, memo) }))
    .filter(({ item }) => !item.object.pin && !local.has(item.id))
    .sort((a, b) => a.depth - b.depth || a.index - b.index)

  const unplaced: string[] = []
  for (const { item } of order) {
    const anchor = item.object.near ? local.get(item.object.near) : undefined
    const from = anchor ?? { x: CENTER, y: CENTER }
    const spot = cellsAround(from.x, from.y).find((c) => free(c) && nearPart(item, c))
    if (!spot) {
      unplaced.push(item.id)
      continue
    }
    put(item, spot, false)
  }
  if (unplaced.length > 0) {
    errors.push(
      `в регион «${regionId}» не помещаются объекты (${items.length} при вместимости ${REGION_SIZE * REGION_SIZE}, без клеток дороги и полос леса): ${quote(unplaced)} — перенесите часть в другой регион`,
    )
  }
  return regionRoad
}

interface Board {
  taken: Map<string, string>
  local: Map<string, Cell>
  bands: Set<string>
  road: Cell[]
  onRoad: Set<string>
  put: (item: Item, c: Cell, pinned: boolean) => void
  free: (c: Cell) => boolean
}

type Laid =
  | { road: RegionRoad; bands: Map<string, Cell[]>; firstObstacleDepth: number | null }
  | { error: string }

/**
 * Lay a road through one region (EARS-827, 828): its stops in `via` order and
 * the road's own cells between them, region-local. The road enters on its
 * entry side's edge — on the edge cell nearest where it comes from — passes in
 * front of each place and goal (a road cell beside it) and through each
 * obstacle along the entry axis, and ends here or walks on to the side it
 * leaves by.
 */
function layRoad(visit: RoadVisit, regionId: string, byId: Map<string, Item>, board: Board): Laid {
  const { taken, local, bands, road, onRoad, put, free } = board
  const side = visit.entry
  const ab = (c: Cell) => depthOf(side, c)
  const at = (a: number, b: number) => cellAt(side, a, b)
  const bandCells = new Map<string, Cell[]>()
  const stopIndex: Array<{ id: string; index: number }> = []
  let firstObstacleDepth: number | null = null
  const extend = (cells: Cell[]) => {
    for (const c of cells) {
      if (road.length > 0 && sameCell(road[road.length - 1], c)) continue
      road.push(c)
      onRoad.add(keyOf(c))
    }
  }
  const head = () => road[road.length - 1] as Cell | undefined

  /** A path inside the region from `start` to a cell `isTarget` accepts, off objects, bands and the road. */
  const walk = (start: Cell, isTarget: (c: Cell) => boolean, avoid?: Set<string>) =>
    cheapestPath(start, isTarget, (c) => free(c) && !avoid?.has(keyOf(c)))

  /**
   * Into the region: from the entry edge cell nearest where the road comes from
   * (`b*`: the capital exit's own line when it lines up, else the cell just
   * before `refB` on the side the road comes from), on to a target.
   */
  const enter = (isTarget: (c: Cell) => boolean, refB: number, avoid?: Set<string>) => {
    const want =
      visit.approach ?? Math.min(REGION_SIZE - 1, Math.max(0, visit.fromLow ? refB - 1 : refB + 1))
    const edge = Array.from({ length: REGION_SIZE }, (_, b) => b)
      .sort((p, q) => Math.abs(p - want) - Math.abs(q - want) || p - q)
      .map((b) => at(0, b))
      .filter((c) => free(c) && !avoid?.has(keyOf(c)))
    for (const e of edge) {
      const path = walk(e, isTarget, avoid)
      if (path) return path
    }
    return null
  }

  const beside = (c: Cell) => (n: Cell) =>
    Math.abs(n.x - c.x) + Math.abs(n.y - c.y) === 1 && insideRegion(n)

  let prev: { cell: Cell; obstacle: boolean } | null = null
  for (let k = 0; k < visit.stops.length; k++) {
    const stop = visit.stops[k]
    const item = byId.get(stop.id)
    if (!item) continue
    const next = visit.stops[k + 1] ? byId.get(visit.stops[k + 1].id) : undefined
    const nextAuto = !!next && !next.object.pin && !next.object.near
    const pinned = item.object.pin ? local.get(item.id) : undefined
    if (item.object.pin && !pinned)
      return { error: `«${item.id}»: остановка дороги «${visit.road}» не размещена` }
    const anchor = item.object.near ? local.get(item.object.near) : undefined
    const auto = !item.object.pin && !anchor

    if (item.list === 'obstacles') {
      // The obstacle stands off the far edge: two lines beyond it when a stop of
      // this region follows, one when it is the region's last stop (EARS-827).
      const deepest = REGION_SIZE - (next ? 3 : 2)
      const candidates: Cell[] = pinned
        ? [pinned]
        : prev === null
          ? cellsAround(...xy(at(0, SIDE_MIDDLE))).filter((c) => ab(c).a === 0)
          : anchor
            ? cellsAround(anchor.x, anchor.y)
            : cellsAround(prev.cell.x, prev.cell.y).filter(
                (c) => chebyshev(c, prev!.cell) <= STOP_STEP && ab(c).a >= ab(prev!.cell).a,
              )
      let crossing: [string, string] | null = null
      let chosen: { cell: Cell; path: Cell[]; band: Cell[] } | null = null
      for (const c of candidates) {
        const { a, b } = ab(c)
        if (!pinned && !free(c)) continue
        if (a > deepest) continue
        const far = at(a + 1, b)
        if (!free(far)) continue
        if (next && nextAuto && !free(at(a + 2, b))) continue
        const band = Array.from({ length: REGION_SIZE }, (_, i) => i)
          .filter((i) => i !== b)
          .map((i) => at(a, i))
        const blocker = band.find((x) => taken.has(keyOf(x)) || onRoad.has(keyOf(x)))
        if (blocker) {
          const id = taken.get(keyOf(blocker))
          if (id && byId.get(id)?.object.pin) crossing ??= [item.id, id]
          continue
        }
        const avoid = new Set([...band.map(keyOf), keyOf(c)])
        let path: Cell[] | null = null
        if (prev === null && a === 0) path = [c, far]
        else {
          const approach = at(a - 1, b)
          const h = head()
          const reach =
            h && sameCell(h, approach)
              ? [h]
              : h
                ? free(approach)
                  ? walk(h, (x) => sameCell(x, approach), avoid)
                  : null
                : free(approach)
                  ? enter((x) => sameCell(x, approach), b, avoid)
                  : null
          if (reach) path = [...reach, c, far]
        }
        if (!path) continue
        chosen = { cell: c, path, band }
        break
      }
      if (!chosen) {
        return {
          error: crossing
            ? `«${crossing[0]}»: полоса леса от препятствия поперёк региона «${regionId}» проходит через закреплённый (pin) объект «${crossing[1]}» — перенесите pin`
            : `«${item.id}»: препятствие дороги «${visit.road}» не помещается в регион «${regionId}» — ему нужна своя линия поперёк дороги и клетки дороги до и после него`,
        }
      }
      if (!pinned) put(item, chosen.cell, false)
      extend(chosen.path)
      stopIndex.push({ id: item.id, index: road.findIndex((c) => sameCell(c, chosen!.cell)) })
      for (const c of chosen.band) bands.add(keyOf(c))
      bandCells.set(item.id, chosen.band)
      firstObstacleDepth ??= ab(chosen.cell).a
      prev = { cell: chosen.cell, obstacle: true }
      continue
    }

    // A place or a goal: the road passes in front of it, on a cell beside it.
    let candidates: Cell[]
    if (pinned) candidates = [pinned]
    else if (prev?.obstacle && auto) {
      const { a, b } = ab(prev.cell)
      candidates = [at(a + 2, b)]
    } else if (anchor) candidates = cellsAround(anchor.x, anchor.y)
    else if (prev === null) candidates = cellsAround(...xy(at(0, SIDE_MIDDLE)))
    else {
      const p = prev.cell
      candidates = cellsAround(p.x, p.y).filter(
        (c) => chebyshev(c, p) <= STOP_STEP && ab(c).a >= ab(p).a,
      )
    }
    let chosen: { cell: Cell; path: Cell[] } | null = null
    for (const c of candidates) {
      if (!pinned && !free(c)) continue
      const isTarget = beside(c)
      const avoid = new Set([keyOf(c)])
      const h = head()
      const path = h ? walk(h, isTarget, avoid) : enter(isTarget, ab(c).b, avoid)
      if (!path) continue
      chosen = { cell: c, path }
      break
    }
    if (!chosen) {
      return {
        error: `«${item.id}»: остановку дороги «${visit.road}» не поставить в регион «${regionId}» — ${pinned ? 'к закреплённой (pin) клетке не подвести дорогу' : 'рядом с предыдущей остановкой нет свободной клетки, к которой подходит дорога'}`,
      }
    }
    if (!pinned) put(item, chosen.cell, false)
    extend(chosen.path)
    stopIndex.push({ id: item.id, index: road.length - 1 })
    prev = { cell: chosen.cell, obstacle: false }
  }

  if (visit.stops.length === 0) {
    // A road to a region it has no stop in ends at the middle of its entry side (EARS-827).
    const end = cellsAround(...xy(at(0, SIDE_MIDDLE))).find((c) => ab(c).a === 0 && free(c))
    const path = end ? enter((c) => sameCell(c, end), ab(end).b) : null
    if (!path)
      return {
        error: `«${visit.road}»: дорогу не завести в регион «${regionId}» — край региона занят`,
      }
    extend(path)
  }
  let exitSide: Side | null = visit.ends ? null : visit.exit
  if (exitSide) {
    // The side facing the next region first; when that edge is cut off — it is
    // the entry side, in the near part, behind a band — the far part's other
    // sides, the one turned toward the next region first (EARS-806: reject only
    // what cannot be routed).
    const h = head()!
    let path: Cell[] | null = null
    for (const side of exitOrder(exitSide, visit.toward)) {
      path = walk(h, (c) => depthOf(side, c).a === 0)
      if (path) {
        exitSide = side
        break
      }
    }
    if (!path) {
      return {
        error: `«${visit.road}»: дороге не выйти из региона «${regionId}» к следующему — путь закрыт объектами или полосой леса`,
      }
    }
    extend(path)
  }
  return {
    road: {
      road: visit.road,
      cells: [...road],
      stops: stopIndex,
      exit: exitSide,
      entry: side,
    },
    bands: bandCells,
    firstObstacleDepth,
  }
}

const xy = (c: Cell): [number, number] => [c.x, c.y]

/** Place every region and every placeable object of a reference-checked world, and route its roads. */
export function placeWorld(world: World): PlacementResult {
  const regions: Record<string, PlacedRegion> = {}
  for (const region of world.regions) {
    const [cx, cy] = region.cell
    regions[region.id] = {
      cell: [cx, cy],
      x: cx * REGION_STRIDE,
      y: cy * REGION_STRIDE,
      size: REGION_SIZE,
    }
  }
  const errors: string[] = []
  const capital = world.regions.find((r) => r.capital)?.id

  const { courses, errors: courseErrors } = roadCourses(world)
  errors.push(...courseErrors)
  const visitIn = new Map<string, RoadVisit>()
  for (const course of courses) {
    for (const visit of course.visits)
      if (!visitIn.has(visit.region)) visitIn.set(visit.region, visit)
  }
  const exitCells = courses.map((c) => cellAt(c.exit.side, 0, c.exit.cell))

  const perRegion = new Map<string, Item[]>()
  for (const list of PLACEABLE_LISTS) {
    for (const object of world[list] as Placeable[]) {
      const items = perRegion.get(object.region) ?? []
      items.push({ id: object.id, list, object })
      perRegion.set(object.region, items)
    }
  }

  // EARS-818: a region whose first road stop is an obstacle has no near part for its other places.
  for (const visit of visitIn.values()) {
    const first = visit.stops[0]
    if (first?.list !== 'obstacles') continue
    const stops = new Set(visit.stops.map((s) => s.id))
    const others = (perRegion.get(visit.region) ?? [])
      .filter((i) => i.list === 'places' && !stops.has(i.id))
      .map((i) => i.id)
    if (others.length === 0) continue
    errors.push(
      `«${first.id}»: препятствие — первая остановка дороги «${visit.road}» в регионе «${visit.region}», а в регионе есть места не на дороге: ${quote(others)} — им негде стоять до препятствия; сделайте их остановками дороги до препятствия или перенесите в другой регион`,
    )
  }

  const objects: Record<string, PlacedObject> = {}
  const bands: Record<string, Cell[]> = {}
  const inRegion = new Map<string, RegionRoad | null>()
  for (const region of world.regions) {
    inRegion.set(
      region.id,
      placeRegion(
        {
          regionId: region.id,
          origin: regions[region.id],
          items: perRegion.get(region.id) ?? [],
          visit: region.id === capital ? undefined : visitIn.get(region.id),
          reserved: region.id === capital ? exitCells : [],
        },
        objects,
        bands,
        errors,
      ),
    )
  }
  if (errors.length > 0) return { ok: false, errors }

  const routed = routeRoads(world, regions, courses, inRegion, errors)
  if (errors.length > 0) return { ok: false, errors }
  const layout: WorldLayout = { regions, objects, roads: routed, bands }
  errors.push(...onlyWayChecks(world, layout))
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, layout }
}

/**
 * Join every road up on the world grid (EARS-829), in file order: its capital
 * exit, then for each region it passes the ground between regions from where
 * it left the last one to where it enters this one, then its cells inside.
 * Across that ground a road keeps to cells touching no region (save the cell
 * right outside where it enters or leaves one), no other road's cell or the
 * cell beside one, inside the regions' bounding box grown by `REGION_GAP`; it
 * prefers the gaps' middle lines.
 */
function routeRoads(
  world: World,
  regions: Record<string, PlacedRegion>,
  courses: RoadCourse[],
  inRegion: Map<string, RegionRoad | null>,
  errors: string[],
): RoutedRoad[] {
  const { regionAt } = regionGrid(world)
  const boxes = Object.values(regions)
  const minX = Math.min(...boxes.map((r) => r.x)) - REGION_GAP
  const minY = Math.min(...boxes.map((r) => r.y)) - REGION_GAP
  const maxX = Math.max(...boxes.map((r) => r.x + REGION_SIZE - 1)) + REGION_GAP
  const maxY = Math.max(...boxes.map((r) => r.y + REGION_SIZE - 1)) + REGION_GAP
  const inBox = (c: Cell) => c.x >= minX && c.y >= minY && c.x <= maxX && c.y <= maxY
  const touchesRegion = (c: Cell) => neighbours(c).some((n) => regionAt(n) !== undefined)
  const capital = world.regions.find((r) => r.capital)?.id ?? world.regions[0]?.id
  const toWorld = (region: string, c: Cell): Cell => ({
    x: regions[region].x + c.x,
    y: regions[region].y + c.y,
  })

  // Each road's fixed pieces: its exit and its cells inside the regions, with
  // the doors — the ground cell right outside where it leaves or enters a region.
  interface Plan {
    course: RoadCourse
    pieces: Array<{
      cells: Cell[]
      stops: Array<{ id: string; index: number }>
      inDoor: Cell
      outDoor: Cell | null
      region: string
    }>
    fixed: Cell[]
  }
  const plans: Plan[] = []
  for (const course of courses) {
    const capitalExit = toWorld(capital!, cellAt(course.exit.side, 0, course.exit.cell))
    const capitalDoor = toWorld(capital!, cellAt(course.exit.side, -1, course.exit.cell))
    const pieces: Plan['pieces'] = [
      {
        cells: [capitalExit],
        stops: [],
        inDoor: capitalDoor,
        outDoor: capitalDoor,
        region: capital!,
      },
    ]
    let whole = true
    for (const visit of course.visits) {
      const part = inRegion.get(visit.region)
      if (!part || part.road !== course.road.id) {
        if (part) {
          errors.push(
            `в регион «${visit.region}» входят две дороги и более — «${part.road}», «${course.road.id}»; в регион ведёт только одна дорога`,
          )
        }
        whole = false
        break
      }
      const cells = part.cells.map((c) => toWorld(visit.region, c))
      const first = part.cells[0]
      const last = part.cells[part.cells.length - 1]
      const inDoor = toWorld(visit.region, cellAt(part.entry, -1, depthOf(part.entry, first).b))
      const outDoor = part.exit
        ? toWorld(visit.region, cellAt(part.exit, -1, depthOf(part.exit, last).b))
        : null
      pieces.push({ cells, stops: part.stops, inDoor, outDoor, region: visit.region })
    }
    if (!whole) continue
    const fixed = pieces.flatMap((p) => [...p.cells, p.inDoor, ...(p.outDoor ? [p.outDoor] : [])])
    plans.push({ course, pieces, fixed })
  }

  const routed = new Map<string, Cell[]>()
  const out: RoutedRoad[] = []
  /** The ground a road's cells take: the cells and the ground beside them, by road. */
  const claim = (claimed: Map<string, string>, roadId: string, cells: readonly Cell[]) => {
    for (const c of cells) {
      for (const n of [c, ...neighbours(c)]) {
        if (regionAt(n) !== undefined) continue
        if (!claimed.has(keyOf(n))) claimed.set(keyOf(n), roadId)
      }
    }
  }

  type Attempt =
    { path: Cell[]; stops: RoutedRoad['stops'] } | { region: string; blockers: string[] }

  /** One road's whole path, keeping off the `claimed` ground of the others. */
  const attempt = (plan: Plan, claimed: Map<string, string>): Attempt => {
    const path: Cell[] = []
    const stops: RoutedRoad['stops'] = []
    const own = new Set<string>()
    /** The ground beside the road's earlier stretches: a later stretch never touches them. */
    const ownHalo = new Set<string>()
    for (let i = 0; i < plan.pieces.length; i++) {
      const piece = plan.pieces[i]
      if (i > 0) {
        const from = plan.pieces[i - 1].outDoor!
        const to = piece.inDoor
        const passable = (c: Cell, ignoreOthers: boolean) =>
          inBox(c) &&
          regionAt(c) === undefined &&
          (!touchesRegion(c) || sameCell(c, to)) &&
          !own.has(keyOf(c)) &&
          !ownHalo.has(keyOf(c)) &&
          (ignoreOthers || !claimed.has(keyOf(c)))
        const atDoor = [from, to].map((d) => claimed.get(keyOf(d))).filter((x): x is string => !!x)
        const gap =
          atDoor.length === 0
            ? cheapestPath(
                from,
                (c) => sameCell(c, to),
                (c) => passable(c, false),
                (c) => (onGapMiddle(c) ? 2 : 3),
              )
            : null
        if (!gap) {
          const free = cheapestPath(
            from,
            (c) => sameCell(c, to),
            (c) => passable(c, true),
          )
          const across = (free ?? [])
            .map((c) => claimed.get(keyOf(c)))
            .filter((x): x is string => !!x)
          return { region: piece.region, blockers: [...new Set([...atDoor, ...across])] }
        }
        for (const c of gap) {
          own.add(keyOf(c))
          for (const n of neighbours(c)) if (regionAt(n) === undefined) ownHalo.add(keyOf(n))
        }
        path.push(...gap)
      }
      const offset = path.length
      for (const c of piece.cells) own.add(keyOf(c))
      path.push(...piece.cells)
      for (const s of piece.stops) stops.push({ id: s.id, index: offset + s.index })
    }
    return { path, stops }
  }

  for (const plan of plans) {
    const id = plan.course.road.id
    // First keeping off every other road — routed ones by their cells, the rest
    // by their fixed pieces (exit, doors, cells in regions) — so an earlier road
    // leaves a later one its way out; failing that, off the routed ones only, so
    // a road that cannot be routed is the one listed later.
    const routedOnly = new Map<string, string>()
    for (const [other, cells] of routed) claim(routedOnly, other, cells)
    const everyone = new Map(routedOnly)
    for (const other of plans) {
      if (other !== plan && !routed.has(other.course.road.id)) {
        claim(everyone, other.course.road.id, other.fixed)
      }
    }
    let result = attempt(plan, everyone)
    if ('blockers' in result) result = attempt(plan, routedOnly)
    if ('blockers' in result) {
      const { region, blockers } = result
      errors.push(
        blockers.length > 0
          ? `«${id}»: дорогу не провести к региону «${region}» — на земле между регионами она встретилась бы с дорогой ${quote(blockers)}, а дороги сходятся только в столице; дороги «${id}» и ${quote(blockers)}: перенесите регион (cell) или поменяйте порядок дорог в списке roads`
          : `«${id}»: дорогу не провести к региону «${region}» в обход других регионов — перенесите регион (cell)`,
      )
      continue
    }
    const { path, stops } = result
    // Drop consecutive repeats (a door is both a gap's end and the region's neighbour).
    const clean = path.filter((c, i) => i === 0 || !sameCell(c, path[i - 1]))
    const shift = (index: number) => clean.findIndex((c) => sameCell(c, path[index]))
    routed.set(id, clean)
    out.push({
      id,
      path: clean,
      stops: stops.map((s) => ({ id: s.id, index: shift(s.index) })),
      exit: plan.course.exit,
    })
  }
  return out
}

/**
 * The cells a four-connected flood fill from the capital reaches over the
 * whole world grid (EARS-828): the passable cells are every region's cells
 * outside the bands and every road's cells; the obstacles in `closed` are shut.
 */
export function floodFromCapital(
  world: World,
  layout: WorldLayout,
  closed: ReadonlySet<string>,
): Set<string> {
  const { regionAt } = regionGrid(world)
  const band = new Set(Object.values(layout.bands).flatMap((cells) => cells.map(keyOf)))
  const roadCells = new Set(layout.roads.flatMap((r) => r.path.map(keyOf)))
  const shut = new Set(
    [...closed]
      .map((id) => layout.objects[id])
      .filter(Boolean)
      .map((o) => cellKey(o.x, o.y)),
  )
  const passable = (c: Cell) => {
    const key = keyOf(c)
    if (shut.has(key) || band.has(key)) return false
    return roadCells.has(key) || regionAt(c) !== undefined
  }
  const capital = world.regions.find((r) => r.capital) ?? world.regions[0]
  const seen = new Set<string>()
  if (!capital) return seen
  const start = layout.regions[capital.id]
  const queue: Cell[] = [{ x: start.x, y: start.y }]
  seen.add(keyOf(queue[0]))
  while (queue.length > 0) {
    const c = queue.shift()!
    for (const n of neighbours(c)) {
      const key = keyOf(n)
      if (seen.has(key) || !passable(n)) continue
      seen.add(key)
      queue.push(n)
    }
  }
  return seen
}

/**
 * EARS-828's «only way through», over the whole world grid: with one obstacle
 * shut, the flood fill from the capital reaches none of its road's later stops
 * and not the road's end.
 */
function onlyWayChecks(world: World, layout: WorldLayout): string[] {
  const errors: string[] = []
  const obstacles = new Set(world.obstacles.map((o) => o.id))
  for (const road of layout.roads) {
    road.stops.forEach((stop, i) => {
      if (!obstacles.has(stop.id)) return
      const reached = floodFromCapital(world, layout, new Set([stop.id]))
      const behind = road.stops.slice(i + 1).map((s) => s.id)
      const leaks = behind.filter((id) => {
        const o = layout.objects[id]
        return o && reached.has(cellKey(o.x, o.y))
      })
      const end = road.path[road.path.length - 1]
      if (reached.has(keyOf(end)) && !leaks.length) leaks.push(`конец дороги`)
      if (leaks.length === 0) return
      errors.push(
        `«${stop.id}»: препятствие не перекрывает дорогу «${road.id}» — к ${quote(leaks)} можно пройти в обход; остановки после препятствия стоят за его полосой леса`,
      )
    })
  }
  return errors
}
