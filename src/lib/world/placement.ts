import { PLACEABLE_LISTS, type Placeable, type PlaceableList, type World } from './schema'

/**
 * The deterministic placement engine (spec 633 §C, EARS-820–824, #638).
 *
 * The file carries no coordinates beyond an optional `pin`. Every region is a
 * square of `REGION_SIZE × REGION_SIZE` cells whose top-left corner is fixed by
 * the region's own `cell` on the region grid (`cell × REGION_STRIDE`), so a
 * region never moves when others are added or removed. Each region is placed
 * on its own, from its own objects only — which is what makes EARS-824 hold by
 * construction: nothing outside a region can change where its objects stand.
 *
 * Inside a region:
 *   1. pinned objects take their pin cells (EARS-822);
 *   2. the rest are placed anchors-first (an object after the one it is `near`),
 *      in file order within the same `near` depth; each takes the free cell
 *      nearest its anchor — the anchor object's cell, or the region's centre
 *      when it has no `near` — scanning cells in a fixed order (Manhattan
 *      distance, then Chebyshev, then row, then column), so it goes around
 *      pinned and earlier objects (EARS-821/823) and the result is a pure
 *      function of the file (EARS-820).
 *
 * The engine assumes a world whose references already resolve (`./parse.ts`
 * checks `region`/`near` existence, same-region `near` and loops first). What
 * it rejects itself is EARS-818: overlapping pins, a pin outside the region,
 * and objects that do not fit.
 */

/** Cells per region side. Every region has this size (spec: «one size for every region»). */
export const REGION_SIZE = 8
/** Empty cells between neighbouring regions — room for roads and the region border. */
export const REGION_GAP = 2
export const REGION_STRIDE = REGION_SIZE + REGION_GAP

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

export interface WorldLayout {
  regions: Record<string, PlacedRegion>
  objects: Record<string, PlacedObject>
}

export type PlacementResult = { ok: true; layout: WorldLayout } | { ok: false; errors: string[] }

interface Item {
  id: string
  list: PlaceableList
  object: Placeable
}

const CENTER = Math.floor((REGION_SIZE - 1) / 2)

function cellKey(x: number, y: number): string {
  return `${x},${y}`
}

/** All cells of a region ordered by closeness to (ax, ay) — the fixed scan order. */
function cellsAround(ax: number, ay: number): Array<{ x: number; y: number }> {
  const cells: Array<{ x: number; y: number; d: number; c: number }> = []
  for (let y = 0; y < REGION_SIZE; y++) {
    for (let x = 0; x < REGION_SIZE; x++) {
      const dx = Math.abs(x - ax)
      const dy = Math.abs(y - ay)
      cells.push({ x, y, d: dx + dy, c: Math.max(dx, dy) })
    }
  }
  cells.sort((a, b) => a.d - b.d || a.c - b.c || a.y - b.y || a.x - b.x)
  return cells
}

function insideRegion(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < REGION_SIZE && y < REGION_SIZE
}

/** `near` depth inside the region: 0 for an object with no (resolvable) anchor. */
function depthOf(item: Item, byId: Map<string, Item>, memo: Map<string, number>): number {
  const known = memo.get(item.id)
  if (known !== undefined) return known
  memo.set(item.id, 0) // loop guard — loops are rejected by parse before we get here
  const anchor = item.object.near ? byId.get(item.object.near) : undefined
  const depth = anchor ? depthOf(anchor, byId, memo) + 1 : 0
  memo.set(item.id, depth)
  return depth
}

function placeRegion(
  regionId: string,
  origin: PlacedRegion,
  items: Item[],
  objects: Record<string, PlacedObject>,
  errors: string[],
): void {
  const taken = new Map<string, string>()
  const local = new Map<string, { x: number; y: number }>()
  const put = (item: Item, x: number, y: number, pinned: boolean) => {
    taken.set(cellKey(x, y), item.id)
    local.set(item.id, { x, y })
    objects[item.id] = {
      region: regionId,
      list: item.list,
      x: origin.x + x,
      y: origin.y + y,
      local: { x, y },
      pinned,
    }
  }

  // 1. Pins.
  for (const item of items) {
    const pin = item.object.pin
    if (!pin) continue
    const [x, y] = pin
    if (!insideRegion(x, y)) {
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
    put(item, x, y, true)
  }

  // 2. Auto-placement, anchors first, file order within one depth.
  const byId = new Map(items.map((i) => [i.id, i]))
  const memo = new Map<string, number>()
  const order = items
    .map((item, index) => ({ item, index, depth: depthOf(item, byId, memo) }))
    .filter(({ item }) => !item.object.pin)
    .sort((a, b) => a.depth - b.depth || a.index - b.index)

  const unplaced: string[] = []
  for (const { item } of order) {
    const anchor = item.object.near ? local.get(item.object.near) : undefined
    const from = anchor ?? { x: CENTER, y: CENTER }
    const free = cellsAround(from.x, from.y).find((c) => !taken.has(cellKey(c.x, c.y)))
    if (!free) {
      unplaced.push(item.id)
      continue
    }
    put(item, free.x, free.y, false)
  }
  if (unplaced.length > 0) {
    errors.push(
      `в регион «${regionId}» не помещаются объекты (${items.length} при вместимости ${REGION_SIZE * REGION_SIZE}): ${unplaced.map((id) => `«${id}»`).join(', ')} — перенесите часть в другой регион`,
    )
  }
}

/** Place every region and every placeable object of a reference-checked world. */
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

  const perRegion = new Map<string, Item[]>()
  for (const list of PLACEABLE_LISTS) {
    for (const object of world[list] as Placeable[]) {
      const items = perRegion.get(object.region) ?? []
      items.push({ id: object.id, list, object })
      perRegion.set(object.region, items)
    }
  }

  const errors: string[] = []
  const objects: Record<string, PlacedObject> = {}
  for (const region of world.regions) {
    placeRegion(region.id, regions[region.id], perRegion.get(region.id) ?? [], objects, errors)
  }
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, layout: { regions, objects } }
}
