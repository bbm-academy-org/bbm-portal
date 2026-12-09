import { isStarted, type CurrentStatuses } from './derive'
import { cellKey, REGION_SIZE, type Cell } from './roads'
import type { WorldLayout } from './placement'
import type { World } from './schema'

/**
 * How far the fog's soft edge reaches into the revealed ground, in scene px
 * (#671): half its blur (`FOG_SOFT` of the view is twice this). A road run that
 * runs into fog ends this far short of the fogged cell's edge.
 */
export const FOG_EDGE = 45

/**
 * The derived fog of spec 633 («Terms», EARS-834/835/808, #671): which world-grid
 * cells are revealed, as a pure function of the shown file, its layout and the
 * current statuses. There is no stored «revealed» flag (CRUD check): set the
 * works that revealed a stretch back to «не начато» and the fog closes over it.
 *
 * Ground is revealed WHILE it lies
 *   - in the capital region;
 *   - within `REVEAL_WORK_RADIUS` of a started current work's place, or of the
 *     obstacle that work `opens` or `waits_on`;
 *   - within `REVEAL_GOAL_RADIUS` of a goal (its cell and the eight around it);
 *   - on a road, from its capital exit up to and including its cell at its
 *     walked frontier — its furthest stop, in `via` order, that has a started
 *     work (a goal stop never counts).
 * Distances are Euclidean between cell centres, measured from the object's own cell.
 */

export const REVEAL_WORK_RADIUS = 3
export const REVEAL_GOAL_RADIUS = 1.5

export interface RevealedGround {
  /** Every revealed cell, as `cellKey(x, y)`. */
  readonly keys: ReadonlySet<string>
  /** Whether a world-grid cell is revealed. */
  has(cell: Cell): boolean
  /** Each road's walked frontier: the index on its path of its furthest started stop. */
  readonly frontiers: ReadonlyMap<string, number>
  /**
   * The cells revealed by goals' patches alone (no other rule reveals them),
   * each with the cells of the goals whose patch it lies in: the scene draws
   * such a patch as a square clearing (#719).
   */
  readonly patches?: ReadonlyMap<string, readonly Cell[]>
}

/** The cells within `radius` (Euclidean, centre to centre) of `at`. */
export function cellsWithin(at: Cell, radius: number): Cell[] {
  const out: Cell[] = []
  const r = Math.floor(radius)
  for (let dy = -r; dy <= r; dy += 1) {
    for (let dx = -r; dx <= r; dx += 1) {
      if (dx * dx + dy * dy <= radius * radius) out.push({ x: at.x + dx, y: at.y + dy })
    }
  }
  return out
}

/** The stops of every road that have a started current work (spec «Terms»). */
function startedStops(world: World, statuses: CurrentStatuses): Set<string> {
  const started = new Set<string>()
  for (const work of world.works) {
    if (!isStarted(statuses.get(work.id)?.status ?? 'not_started')) continue
    started.add(work.place)
    if (work.opens) started.add(work.opens)
    if (work.waits_on) started.add(work.waits_on)
  }
  return started
}

/** Each road's walked frontier: road id → index on its path (absent: none walked). */
export function walkedFrontiers(
  world: World,
  layout: WorldLayout,
  statuses: CurrentStatuses,
): Map<string, number> {
  const started = startedStops(world, statuses)
  const goals = new Set(world.goals.map((g) => g.id))
  const out = new Map<string, number>()
  for (const road of layout.roads) {
    // `stops` are in `via` order; the furthest started one wins.
    let frontier: number | undefined
    for (const stop of road.stops) {
      if (!goals.has(stop.id) && started.has(stop.id)) frontier = stop.index
    }
    if (frontier !== undefined) out.set(road.id, frontier)
  }
  return out
}

export function revealedGround(
  world: World,
  layout: WorldLayout,
  statuses: CurrentStatuses,
): RevealedGround {
  const keys = new Set<string>()
  const reveal = (c: Cell) => keys.add(cellKey(c.x, c.y))
  const cellOf = (id: string): Cell | undefined => {
    const o = layout.objects[id]
    return o ? { x: o.x, y: o.y } : undefined
  }

  // The capital, in full (EARS-834).
  for (const region of world.regions) {
    if (region.capital !== true) continue
    const placed = layout.regions[region.id]
    if (!placed) continue
    for (let y = 0; y < REGION_SIZE; y += 1) {
      for (let x = 0; x < REGION_SIZE; x += 1) reveal({ x: placed.x + x, y: placed.y + y })
    }
  }

  // Around every started current work's place and the obstacle it opens or waits on.
  for (const work of world.works) {
    if (!isStarted(statuses.get(work.id)?.status ?? 'not_started')) continue
    for (const id of [work.place, work.opens, work.waits_on]) {
      const at = id ? cellOf(id) : undefined
      if (at) cellsWithin(at, REVEAL_WORK_RADIUS).forEach(reveal)
    }
  }

  // Each road up to and including its walked frontier (EARS-808).
  const frontiers = walkedFrontiers(world, layout, statuses)
  for (const road of layout.roads) {
    const frontier = frontiers.get(road.id)
    if (frontier === undefined) continue
    road.path.slice(0, frontier + 1).forEach(reveal)
  }

  // Every goal's patch, whatever the statuses (EARS-834) — last, so the
  // cells only a patch reveals are known.
  const patches = new Map<string, Cell[]>()
  for (const goal of world.goals) {
    const at = cellOf(goal.id)
    if (!at) continue
    for (const c of cellsWithin(at, REVEAL_GOAL_RADIUS)) {
      const key = cellKey(c.x, c.y)
      if (keys.has(key) && !patches.has(key)) continue
      keys.add(key)
      patches.set(key, [...(patches.get(key) ?? []), at])
    }
  }

  return { keys, has: (c) => keys.has(cellKey(c.x, c.y)), frontiers, patches }
}
