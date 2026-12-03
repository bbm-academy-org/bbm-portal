import { ROAD_HALF, type SceneSprite } from '@/lib/world/scene'

/**
 * Where the painter draws an obstacle's line across its road (spec 633
 * EARS-828/841/842, #670): a barrier's arm, and a fence's or a wall's gate
 * with its wings into the wood. Pure: no Phaser — `phaser-scene.ts` paints
 * these spans, and the unit tests read them against the road and the forest.
 */

/** How far a fence's or wall's line runs past its gate into the wood, each side. */
export const WING_REACH = 230
/** How far a closed barrier's arm reaches past the road's far edge. */
export const ARM_OVERHANG = 110
/** A gate across a west–east road is narrowed to this share, as a face seen at a slant. */
export const TURNED = 0.45

type Obstacle = Pick<SceneSprite, 'kind' | 'art' | 'across' | 'x' | 'y' | 'state'>

/** A fence or a wall across a west–east road: its gate on the road, its line north and south. */
export function endOn(s: Obstacle): boolean {
  return s.kind === 'obstacle' && s.across === 'y' && !s.art.startsWith('obstacle/barrier/')
}

/** Where a barrier across a west–east road stands its housing: below the road's south edge. */
export function barrierFoot(s: Obstacle): number {
  return s.y + ROAD_HALF + 44
}

/**
 * A closed barrier's arm across a west–east road: from its pivot on the
 * housing (`housingHeight` display px tall, standing on `barrierFoot`) north
 * over the whole road and past its far edge. Null when there is no arm to draw
 * (open, or across a north–south road, where the art's own arm lies over it).
 */
export function barrierArm(
  s: Obstacle,
  housingHeight: number,
): { x: number; top: number; bottom: number } | null {
  if (s.across !== 'y' || s.state === 'open') return null
  return {
    x: s.x + 4,
    top: s.y - ROAD_HALF - ARM_OVERHANG,
    bottom: barrierFoot(s) - housingHeight * 0.5,
  }
}

/**
 * A fence's or a wall's line across a west–east road, either side of its gate
 * (whose top edge is `gateTop`; the gate stands on the road's south edge): the
 * north run from the wood down to the gate, the south run from the road's edge
 * into the wood. `depth` is relative to the obstacle's own.
 */
export function wingRuns(
  s: Obstacle,
  gateTop: number,
): Array<{ from: number; to: number; depth: number }> {
  return [
    { from: s.y - WING_REACH, to: gateTop + 12, depth: -1 },
    { from: s.y + ROAD_HALF - 4, to: s.y + ROAD_HALF + WING_REACH - 40, depth: WING_REACH },
  ]
}
