import ART_SIZES from './art-sizes.json'
import {
  CONVEYOR_PART_IDS,
  meaningKey,
  type ConveyorPart,
  type Look,
  meaningOfPlace,
  type Obstacle,
  type Pose,
  SPRITES,
  spriteFor,
  spriteNameOf,
  type Meaning,
  type PlaceState,
} from './catalogue'
import {
  conveyorParts,
  constructionWorks,
  isActive,
  keyWorks,
  obstacleOpen,
  goalProgress,
  worksOf,
  type CurrentStatuses,
} from './derive'
import {
  characterPlans,
  possibleCrowds,
  type CharacterAction,
  type CharacterPlan,
} from './characters'
import { FOG_EDGE, revealedGround, type RevealedGround } from './fog'
import {
  CASTLE_CELL,
  REGION_SIZE,
  SQUARE_CELL,
  REGION_STRIDE,
  type Cell,
  type RoutedRoad,
  type WorldLayout,
} from './placement'
import { worldProblems } from './problems'
import type { World } from './schema'

/**
 * The world → scene mapping of slice 6a (spec 633 §D/§E, #640): WHAT the scene
 * draws, as plain serialisable data, computed on the server from the shown world
 * and the current statuses. The Phaser scene (`src/modules/world/view`) only
 * paints this model, so the drawing rules live — and are tested — here.
 *
 * Deliberately absent (EARS-830): any status, colour or marker. The scene shows
 * state through the objects themselves (a locked gate, an unlit house, loose
 * parts, a key lying on the ground); status colours belong to the game's panels.
 */

/**
 * The pitch of the world grid on the scene plane: neighbouring columns of a
 * region stand this many scene pixels apart. It is wider than any object, so
 * objects in neighbouring cells never cover each other (EARS-823).
 */
export const SCENE_CELL = 400
/** «Top-down with a slight tilt» (EARS-831): the things lying at a place are foreshortened. */
export const SCENE_TILT = 0.9
/** How tall an object stands above its anchor at most — the room labels and scenery keep clear of. */
const OBJECT_HEIGHT = 250
/**
 * How far apart a region's rows stand: an object's height, the yard in front
 * of it where its people stand, and the street in front of that yard. Rows are
 * further apart than columns because a row holds all three.
 */
export const ROW_PITCH = 560
/** Free ground kept between a region's edge and its outermost objects. */
const REGION_PAD = 200

/**
 * A region's patch of ground on the scene plane — room for every line of its
 * grid (`REGION_SIZE` × `REGION_SIZE`) at its fixed place — and the gap between
 * neighbouring regions.
 */
export const REGION_PX = {
  width: (REGION_SIZE - 1) * SCENE_CELL + 2 * REGION_PAD,
  height: (REGION_SIZE - 1) * ROW_PITCH + OBJECT_HEIGHT + 2 * REGION_PAD,
  gapX: 400,
  gapY: 400,
} as const

/**
 * Where line `line` (0…6) of a region's placement grid stands on one scene
 * axis, from the region's middle. Every line has its fixed place, `pitch`
 * apart, whether an object stands on it or not: an object's own cell alone
 * decides where it is drawn, so nothing added to or removed from its region
 * moves it (spec 633 §C, #699).
 */
export function lineOffset(line: number, pitch: number): number {
  return (line - (REGION_SIZE - 1) / 2) * pitch
}

export interface SceneRegion {
  id: string
  title: string
  /** Top-left corner and size of the region's ground on the scene plane. */
  x: number
  y: number
  width: number
  height: number
  /** The hub — the middle of the region's objects, where its streets meet. */
  cx: number
  cy: number
  /** Where the region's name plate stands (under the landmark in the capital). */
  plate: { x: number; y: number }
  /** The capital's landmark — the castle the roads leave from (scenery, not an object). */
  landmark?: { x: number; y: number }
  capital: boolean
  /** The name plate stands on revealed ground (EARS-835: nothing is drawn on fogged ground). */
  plateRevealed: boolean
  /** Marked as a later stage (EARS-837): drawn grey. */
  later: boolean
}

/**
 * A road (EARS-836): its routed cell path (`WorldLayout.roads`, EARS-829) as
 * scene points — one per cell, the cell's centre — clipped to revealed ground
 * (EARS-808, #671): one entry per revealed run of the path, so a road walked
 * to its frontier is one entry from its capital exit, and a revealed patch
 * further along that crosses it is an entry of its own. A run's ends reach
 * its outer cells' edges, where the fog begins.
 */
export interface SceneRoad {
  /** The road's id in the file. */
  id: string
  /** The road's end region: its `to` region, or the region of its `to` goal. */
  region: string
  later: boolean
  /**
   * The road's line on the scene plane: a point per path cell and, where one
   * grid step would change both coordinates, an elbow of two more, so the road
   * only ever runs level or upright.
   */
  points: Array<{ x: number; y: number }>
  /**
   * Each stop of the road on this run (`WorldLayout.roads[].stops`), by its index in `points`;
   * a stop whose point the fog cut off (`clipToFog`, #687) is not listed.
   */
  stops: Array<{ id: string; index: number }>
  /** The revealed path cells this run draws, in path order (#671). */
  cells: Cell[]
}

/**
 * A revealed world-grid cell and the ground it takes on the scene plane — the
 * fog's holes (EARS-835, #671). A road cell takes the box its road maps it to.
 */
export interface SceneRevealedCell extends Cell {
  box: SceneBox
}

/** A street inside a region: the places stand along it (scenery, not an object). */
export interface SceneStreet {
  region: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  later: boolean
  /**
   * A lane off a road (#670): a road region's street or a stop's drive. Drawn
   * narrower than a road and without its dashed middle, so it never reads as
   * a road of its own.
   */
  minor?: 'street' | 'drive'
}

/** A tree or a bush on free ground between places. */
export interface SceneScenery {
  kind: 'tree' | 'bush'
  /** Which of the style's greens (2 = autumn). */
  tone: 0 | 1 | 2
  x: number
  y: number
  scale: number
  /**
   * Forest of an obstacle's band (EARS-828): the obstacle's id. The band's wood
   * is drawn from the file alone, so it stays when the obstacle opens (EARS-842).
   */
  band?: string
  /** The wild forest of the ground between regions (EARS-828): roads cross it, nothing else. */
  wild?: boolean
}

/**
 * How a sprite is painted: in full colour, grey in a later stage (EARS-837),
 * or dimmed as an unlit place (EARS-838). Fogged ground has no sprites at all
 * (EARS-835), so there is no fog look.
 */
export type SceneLook = 'full' | 'grey' | 'unlit'

export interface SceneSprite {
  /** Stable, unique within the scene. */
  key: string
  /** The world-file object this sprite belongs to (a place, obstacle, goal or work). */
  objectId: string
  kind: 'place' | 'conveyor' | 'part' | 'obstacle' | 'goal' | 'key' | 'chair' | 'character' | 'pile'
  /** The image (style-B sprite or its placeholder); empty for a goal, which is a flag drawn by code. */
  src: string
  placeholder: boolean
  /**
   * The catalogue meaning drawn (`meaningKey`, e.g. `place/factory/unlit`): with
   * no art yet the scene paints its category's placeholder (EARS-832).
   */
  art: string
  /** Bottom-centre anchor on the scene plane. */
  x: number
  y: number
  /** Display width in scene pixels. */
  width: number
  /** Draw order: further down the map is in front. */
  depth: number
  look: SceneLook
  /** The world-grid cell of the object it stands at — always revealed (EARS-835, #671). */
  cell: Cell
  /** Object state the sprite shows (lit/unlit/construction, closed/open, loose/assembled/in-place). */
  state?: string
  /** The name plate, drawn by code in the style's lettering. */
  label?: string
  /** A goal's «k/n» (EARS-844). */
  progress?: { done: number; total: number }
  /** A character's action (EARS-852/857): what the character is seen doing. */
  pose?: CharacterAction
  /**
   * Turned by this many degrees (a piece spilled off a buried person's pile).
   * A rotated sprite's (x, y) is its CENTRE, not its bottom-centre.
   */
  rotation?: number
  /** A character's movement: working at its place, or shifting impatiently at an obstacle. */
  motion?: 'working' | 'impatient'
  /** Which way a character looks: −1 left, 1 right — towards its place or obstacle. */
  toward?: -1 | 1
  /** Where the name tag hangs when not under (x, y) — a buried person's, under the spill. */
  labelY?: number
  /**
   * An obstacle on its road (EARS-828, 841): the scene axis its line runs
   * along — square to the road's run through it. `y` across a west–east road,
   * `x` across a north–south one.
   */
  across?: 'x' | 'y'
}

export interface SceneModel {
  width: number
  height: number
  regions: SceneRegion[]
  roads: SceneRoad[]
  /** The world grid on the scene plane — `gridToScene` maps a cell through it. */
  grid: SceneGrid
  /**
   * The revealed ground (spec 633 «Terms», #671): every other cell is fogged,
   * covered by the fog with nothing drawn on it (EARS-835).
   */
  revealed: SceneRevealedCell[]
  streets: SceneStreet[]
  /** The sparse trees and bushes inside the regions. */
  scenery: SceneScenery[]
  /**
   * The forest of the bands and between the regions (EARS-828, #670): not the
   * trees themselves but what grows them, from the file alone, so a status
   * change never touches it. `growForest(forest, revealed)` grows the trees.
   */
  forest: SceneForest
  sprites: SceneSprite[]
  /** What the camera frames first: the capital and the start of its first road. */
  frame: { x: number; y: number; width: number; height: number }
  /** Where the camera starts: the frame's centre. */
  start: { x: number; y: number }
}

/** Display widths, at the scale of the approved design (`design-source/world/page.html`). */
const PLACE_WIDTH: Record<string, number> = {
  factory: 300,
  studio: 230,
  building: 210,
  town: 290,
  gate: 230,
  construction: 250,
}
const OBSTACLE_WIDTH: Record<string, number> = { barrier: 150, fence: 260, wall: 280 }
const WIDTH = { conveyor: 240, goal: 120, key: 50, chair: 68 }
/** Loose conveyor parts at the design's scale (cut width × 0.42). */
const PART_WIDTH: Record<string, number> = {
  belt: 154,
  'panel-1': 92,
  'panel-2': 87,
  'panel-3': 92,
  'panel-gear': 90,
  'crossbar-1': 92,
  'crossbar-2': 87,
  'roller-1': 57,
  'roller-2': 40,
  'leg-1': 26,
  'leg-2': 26,
  gear: 34,
  screws: 42,
}
/**
 * The name tag hangs under the anchor; the street runs in front of the row below
 * the tags — at least this far, further when the row's yards hold a crowd.
 */
const STREET_OFFSET = 84
/** Half a street's width, its edge included. */
const STREET_EDGE = 27

/**
 * Where the things lying at a place go (keys, documents, empty chairs), in
 * fractions of the column and row pitch: beside the place, between it and its
 * neighbours, never on it, its tag, or the row in front.
 */
const ITEM_SLOTS: ReadonlyArray<readonly [number, number]> = [
  // Beside the place, never on its yard in front where its characters stand
  // (#641): in the gap to the LEFT of the place first, on the ground by its
  // base, then a level higher; never up onto the street of the row behind (the
  // free band above a base holds two items' height — `lieAt` keeps them under
  // that street). A place's right slot and its right neighbour's left slots
  // share one gap: it stands higher and a little apart across it.
  [-0.5, -0.05],
  [-0.5, -0.36],
  [0.38, -0.47],
]

/** The tallest thing that lies at a place (the empty chair with its dashed figure). */
const ITEM_HEIGHT = 100

/** A building's height over its width (the building art, 300 × 260), and the assembled conveyor's (401 × 259). */
const BUILDING_ASPECT = 260 / 300
const CONVEYOR_ASPECT = 259 / 401

/** How many rings of slots around a place a lying thing may take (#690). */
const LYING_RINGS = 6
/** How far a slot may be nudged when its spot is taken: up to 144 px, eight ways (#690). */
const LYING_NUDGES: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0, y: 0 },
  ...[24, 48, 72, 96, 120, 144].flatMap((d) =>
    [
      [0, -1],
      [1, 0],
      [-1, 0],
      [0, 1],
      [1, -1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => ({ x: x * d, y: y * d })),
  ),
]

/**
 * The ground a thing lying at this spot covers, with a little room around it:
 * the empty chair's box, the largest of the lying things, for a key and a
 * document too (#690).
 */
function lyingBox(spot: { x: number; y: number }): SceneBox {
  const box = spriteBox({ ...spot, kind: 'chair', art: 'item/empty-chair', width: WIDTH.chair })
  return {
    left: box.left - LYING_GAP,
    right: box.right + LYING_GAP,
    top: box.top - LYING_GAP,
    bottom: box.bottom + LYING_GAP,
  }
}
const LYING_GAP = 4

/**
 * EARS-846: where each of a conveyor's parts (its works, in file order) stands
 * once «готово» — in a row on the conveyor's line — and where it lies while
 * loose: scattered in front of it on two lines, every other part on the back
 * line, each line's parts side by side with a gap, so no loose part ever covers
 * another (#690). From the file only.
 */
function conveyorPartSpots(
  at: { x: number; y: number },
  parts: ReadonlyArray<unknown>,
): Array<{
  part: (typeof CONVEYOR_PART_IDS)[number]
  kind: 'part'
  art: string
  width: number
  inRow: { x: number; y: number }
  loose: { x: number; y: number }
}> {
  const n = parts.length
  const shape = parts.map((_, i) => {
    const part = CONVEYOR_PART_IDS[i % CONVEYOR_PART_IDS.length]
    const art = `conveyor-part/${part}`
    const width = PART_WIDTH[part] ?? 60
    return { part, kind: 'part' as const, art, width, height: width * (ART_ASPECT[art] ?? 1) }
  })
  const step = Math.min(72, 320 / Math.max(1, n))
  // Neighbours on one line are two parts apart: wide enough for the widest pair.
  const pairs = shape.slice(2).map((s, i) => (s.width + shape[i].width) / 2 + PART_GAP)
  const spread = Math.max(step + 8, ...pairs.map((p) => p / 2))
  const tallest = (line: number) =>
    Math.max(0, ...shape.filter((_, i) => i % 2 === line).map((s) => s.height))
  // The back line starts where the front line's tallest part ends.
  const back = tallest(0) + PART_GAP
  // The row stands above the back line's tallest part, so an assembled part
  // never covers a loose one whatever the mix of statuses (#695) — a pixel
  // clear of it, so the two never meet by a rounding error wherever they stand.
  const row = Math.max(100, 15 + back + tallest(1))
  return shape.map(({ height: _height, ...s }, i) => ({
    ...s,
    inRow: { x: at.x + (i - (n - 1) / 2) * step, y: at.y - row },
    loose: {
      x: at.x + (i - (n - 1) / 2) * spread + (i % 2 === 0 ? -10 : 10),
      y: at.y - 14 - (i % 2) * back,
    },
  }))
}
/** Room kept between loose conveyor parts. */
const PART_GAP = 8

/**
 * The capital's castle stands this far below its row's line (#713): it is
 * taller than a building (`CASTLE_BOX`), so its top stays lower than a
 * building's, clear of the street of the row behind it.
 */
const CASTLE_DROP = 80
/** The capital's plate hangs this far under the castle's foot. */
const CASTLE_PLATE = 24
/**
 * The street of the castle's row runs this far below the row's line: in front
 * of the castle and clear of its plate (`plateBox`), a little to spare.
 */
const CASTLE_STREET = CASTLE_DROP + CASTLE_PLATE + 90 + STREET_EDGE + 4

/** A deterministic 0..1 hash, so the same file always grows the same trees. */
function hash(a: number, b: number, salt: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453
  return n - Math.floor(n)
}

/**
 * @param ground the revealed ground; derived from the statuses unless given —
 *   a test of a drawing rule (which applies on revealed ground) hands in
 *   ground that reveals the objects it reads.
 */
export function buildScene(
  world: World,
  layout: WorldLayout,
  statuses: CurrentStatuses,
  now: Date,
  ground: RevealedGround = revealedGround(world, layout, statuses),
): SceneModel {
  const statusOf = (id: string) => statuses.get(id)?.status ?? 'not_started'
  const regionOf = new Map<string, string>()
  for (const [id, placed] of Object.entries(layout.objects)) regionOf.set(id, placed.region)

  // EARS-835/834/808 (#671): the revealed ground (`ground`) is derived, never stored.
  const cellOf = (objectId: string): Cell => {
    const o = layout.objects[objectId]
    return { x: o.x, y: o.y }
  }

  // ── who stands where (EARS-852): each spot's crowd is packed on its yard ──
  // The yard is the ground in front of a place or obstacle, between its base
  // and the street in front. It is sized from the FILE (EARS-820): for everyone
  // who can ever stand there, at their widest shape — so a status change or a
  // passing day never moves a building or a street, and people stand on the
  // ground and never on a building (EARS-825, #641).
  const possible = possibleCrowds(world)
  const peopleById = new Map(world.people.map((p) => [p.id, p]))
  const plans = characterPlans(world, statuses, now)
  const crowds = new Map<string, CharacterPlan[]>()
  for (const plan of plans) {
    const key = plan.spot.kind === 'capital' ? '' : plan.spot.id
    crowds.set(key, [...(crowds.get(key) ?? []), plan])
  }
  const yardTitles = new Map<string, string>()
  for (const p of world.places) yardTitles.set(p.id, p.title)
  for (const o of world.obstacles) yardTitles.set(o.id, o.title)
  const yards = new Map<string, Yard>()
  /** Each object's body (width, height above its anchor) and its name tag's text. */
  const footprints = new Map<string, { width: number; height: number; title: string }>()
  for (const p of world.places) {
    const width = p.kind === 'conveyor' ? WIDTH.conveyor : (PLACE_WIDTH[p.kind] ?? 220)
    const aspect = p.kind === 'conveyor' ? CONVEYOR_ASPECT : BUILDING_ASPECT
    footprints.set(p.id, { width, height: width * aspect, title: p.title })
  }
  for (const o of world.obstacles) {
    footprints.set(o.id, {
      width: OBSTACLE_WIDTH[o.kind] ?? 220,
      height: OBJECT_HEIGHT,
      title: o.title,
    })
  }
  for (const g of world.goals)
    footprints.set(g.id, { width: WIDTH.goal, height: OBJECT_HEIGHT, title: g.title })
  // How many things can lie at each place (every key work's key, every empty
  // chair) — the lane down a region's left side passes beyond the first
  // column's. Counted from the file, so the lane never moves (EARS-820).
  const lyingCount = new Map<string, number>()
  /** Every thing that can lie at a place, by its sprite key, in the file's order (#690). */
  const lying: Array<{ key: string; place: string }> = []
  const lies = (key: string, placeId: string) => {
    lying.push({ key, place: placeId })
    lyingCount.set(placeId, (lyingCount.get(placeId) ?? 0) + 1)
  }
  for (const obstacle of world.obstacles) {
    for (const work of keyWorks(world, obstacle.id)) lies(`key:${work.id}`, work.place)
  }
  for (const work of world.works) if (!work.person) lies(`chair:${work.id}`, work.place)

  // ── the grid → scene pixels, region by region ─────────────────────────────
  const anchors = new Map<string, { x: number; y: number }>()
  /** Each region's grid lines on the scene plane, for the road cells (#669). */
  const linesOf = new Map<
    string,
    { hub: { x: number; y: number }; columns: Map<number, number>; rows: Map<number, number> }
  >()
  const pitchOf = new Map<string, { x: number; y: number }>()
  /** How far the lane runs left of a region's first column, and its streets past the last. */
  const laneOf = new Map<string, { left: number; right: number }>()
  /** How far below a row's anchors its street runs, by `${region}:${anchor y}`. */
  const streetOffsetOf = new Map<string, number>()
  const regions: SceneRegion[] = world.regions.map((region) => {
    const placed = layout.regions[region.id]
    const [col, row] = placed.cell
    const x = col * (REGION_PX.width + REGION_PX.gapX)
    const y = row * (REGION_PX.height + REGION_PX.gapY)
    const own = Object.entries(layout.objects).filter(([, o]) => o.region === region.id)
    const objects = own.map(([, o]) => o.local)
    const pitch = { x: SCENE_CELL, y: SCENE_CELL * SCENE_TILT }
    pitchOf.set(region.id, pitch)

    // Each spot's yard, from the file: wide enough for up to four of the people
    // who can stand there to stand side by side; how wide each column's widest
    // yard is, and how deep each row's deepest.
    const baseHalf = pitch.x / 2 - 12
    const yardHalf = new Map<number, number>()
    const yardDepth = new Map<number, number>()
    for (const [id, o] of own) {
      const who = possible.get(id)
      if (!who || who.length === 0) continue
      const title = yardTitles.get(id)
      // The grid lines never widen for a crowd (#699): the crowd keeps off the
      // objects and name tags of the cells beside it and below instead.
      const beside = own.flatMap(([otherId, q]) => {
        const dx = q.local.x - o.local.x
        const dy = q.local.y - o.local.y
        if (otherId === id || Math.abs(dx) > 2 || dy < 0 || dy > 1) return []
        const f = footprints.get(otherId)
        if (!f) return []
        const x = dx * SCENE_CELL
        const y = dy * ROW_PITCH
        return [
          { left: x - f.width / 2, right: x + f.width / 2, top: y - f.height, bottom: y },
          tagBox(f.title, x, y + 10),
        ]
      })
      // The capital's castle and its plate, where they stand beside or below (#713).
      const dx = CASTLE_CELL.x - o.local.x
      const dy = CASTLE_CELL.y - o.local.y
      const castle =
        region.capital === true && Math.abs(dx) <= 2 && dy >= 0 && dy <= 1
          ? [
              shift(CASTLE_BOX, dx * SCENE_CELL, dy * ROW_PITCH + CASTLE_DROP),
              shift(
                plateBox({ x: 0, y: CASTLE_DROP + CASTLE_PLATE }),
                dx * SCENE_CELL,
                dy * ROW_PITCH,
              ),
            ]
          : []
      // The row behind the castle: its street runs across the town above the
      // castle's top, so every yard of that row ends a street's width above it.
      // The castle's own row: its street runs in front of the castle and above
      // the square, so a crowded neighbour never pushes it onto the square,
      // where the capital's people stand (#713 review).
      const floor =
        dy === 1
          ? ROW_PITCH + CASTLE_DROP + CASTLE_BOX.top - 2 * STREET_EDGE - 14
          : CASTLE_DROP + CAPITAL_SQUARE.top - 2 * STREET_EDGE - 14
      if (region.capital === true && (dy === 0 || dy === 1)) {
        castle.push({
          left: -YARD_MAX_HALF,
          right: YARD_MAX_HALF,
          top: floor,
          bottom: YARD_MAX_DEPTH,
        })
      }
      const yard = sizeYard(
        who.map((p) => peopleById.get(p)!),
        world,
        baseHalf,
        [...(title ? [tagBox(title, 0, 10)] : []), ...beside, ...castle],
      )
      yards.set(id, yard)
      yardHalf.set(o.local.x, Math.max(yardHalf.get(o.local.x) ?? baseHalf, yard.half))
      yardDepth.set(o.local.y, Math.max(yardDepth.get(o.local.y) ?? 0, yard.depth))
    }
    // Every grid line stands at its fixed place (`lineOffset`), whatever else
    // the region holds (#699); `columns` and `rows` name the lines in use.
    const colLines = [...new Set(objects.map((o) => o.x))].sort((a, b) => a - b)
    const columns = new Map(colLines.map((line) => [line, lineOffset(line, SCENE_CELL)]))
    // The lane down the left (and the streets' ends) keep clear of the outer
    // yards and of what lies left of the first column.
    const firstLying = Math.max(
      0,
      ...own.filter(([, o]) => o.local.x === colLines[0]).map(([id]) => lyingCount.get(id) ?? 0),
    )
    const rings = Math.max(0, Math.ceil(firstLying / ITEM_SLOTS.length) - 1)
    laneOf.set(region.id, {
      left: Math.max(
        230,
        (yardHalf.get(colLines[0]) ?? 0) + STREET_EDGE + 33,
        firstLying > 0 ? (0.5 + rings * 0.18) * pitch.x + ITEM_HEIGHT / 2 + STREET_EDGE + 6 : 0,
      ),
      right: Math.max(230, (yardHalf.get(colLines[colLines.length - 1]) ?? 0) + 30),
    })
    // A row's street runs under its yard. The capital's castle stands on a row
    // of its own town (#713): a street runs in front of it, clear of its plate,
    // and another in front of the square below it.
    const capital = region.capital === true
    const lines = [
      ...new Set([...objects.map((o) => o.y), ...(capital ? [CASTLE_CELL.y, SQUARE_CELL.y] : [])]),
    ].sort((a, b) => a - b)
    const offsets = lines.map((line) =>
      Math.max(
        STREET_OFFSET,
        (yardDepth.get(line) ?? 0) + STREET_EDGE + 10,
        capital && line === CASTLE_CELL.y ? CASTLE_STREET : 0,
      ),
    )
    const rows = new Map(lines.map((line) => [line, lineOffset(line, ROW_PITCH)]))
    // The hub (the middle of the region's grid) sits at the region's centre;
    // anchors are bottom-centres, so the grid is shifted down by half an
    // object, which keeps the top row's roofs on the region's own ground.
    const hub = { x: x + REGION_PX.width / 2, y: y + REGION_PX.height / 2 + OBJECT_HEIGHT / 2 }
    for (const [id, o] of own) {
      anchors.set(id, { x: hub.x + columns.get(o.local.x)!, y: hub.y + rows.get(o.local.y)! })
    }
    linesOf.set(region.id, { hub, columns, rows })
    lines.forEach((line, i) => {
      streetOffsetOf.set(`${region.id}:${hub.y + rows.get(line)!}`, offsets[i])
    })
    // The castle stands on the capital's middle cell (`CASTLE_CELL`), which no
    // object, pin or road exit takes (#699, #713) — so it never moves.
    const landmark = capital
      ? {
          x: hub.x + lineOffset(CASTLE_CELL.x, SCENE_CELL),
          y: hub.y + lineOffset(CASTLE_CELL.y, ROW_PITCH) + CASTLE_DROP,
        }
      : undefined
    return {
      id: region.id,
      title: region.title,
      x,
      y,
      width: REGION_PX.width,
      height: REGION_PX.height,
      cx: hub.x,
      cy: hub.y,
      // The capital's plate hangs under its castle; any other region's stands
      // above the top-left of its grid, clear of the first column — a fixed
      // place, so it never moves with the objects (#699).
      plate: landmark
        ? { x: landmark.x, y: landmark.y + CASTLE_PLATE }
        : {
            x: hub.x + lineOffset(0, SCENE_CELL) - 250,
            y: hub.y + lineOffset(0, ROW_PITCH) - OBJECT_HEIGHT - 70,
          },
      ...(landmark ? { landmark } : {}),
      capital,
      plateRevealed: false,
      later: region.stage === 'later',
    }
  })
  const regionById = new Map(regions.map((r) => [r.id, r]))
  const capital = regions.find((r) => r.capital) ?? regions[0]

  // ── streets: one in front of each row of places, joined down the left ──────
  // A region a road runs into gets its streets from the road later (EARS-828,
  // #670): only for its places that are not stops, branching off the road
  // before the region's first obstacle. Here: the capital and the regions no
  // road enters.
  const roadInto = new Map<string, RoutedRoad>()
  for (const road of layout.roads) {
    for (const c of road.path) {
      const at = regionAtCell(layout, c)
      if (at && !roadInto.has(at)) roadInto.set(at, road)
    }
  }
  const streets: SceneStreet[] = []
  const edges = new Map<string, { left: number; right: number; top: number; bottom: number }>()
  for (const region of regions) {
    if (!region.capital && roadInto.has(region.id)) continue
    const own = [...anchors.entries()]
      .filter(([id]) => regionOf.get(id) === region.id)
      .map(([, a]) => a)
    // The castle stands in the middle of the capital's town (#713): its streets
    // always frame the town's middle block — the castle's row and the square's,
    // a column either side — so the castle and its square stand inside them.
    if (region.landmark) {
      const lines = linesOf.get(region.id)!
      const castleRow = lines.hub.y + lineOffset(CASTLE_CELL.y, ROW_PITCH)
      const squareRow = lines.hub.y + lineOffset(SQUARE_CELL.y, ROW_PITCH)
      own.push(
        { x: region.landmark.x - SCENE_CELL, y: castleRow },
        { x: region.landmark.x + SCENE_CELL, y: squareRow },
      )
    }
    if (own.length === 0) continue
    const rowYs = [...new Set(own.map((a) => a.y))].sort((a, b) => a - b)
    const lane = laneOf.get(region.id) ?? { left: 230, right: 230 }
    const left = Math.min(...own.map((a) => a.x)) - lane.left
    const right = Math.max(...own.map((a) => a.x)) + lane.right
    const streetY = (rowY: number) =>
      rowY + (streetOffsetOf.get(`${region.id}:${rowY}`) ?? STREET_OFFSET)
    const top = streetY(rowYs[0])
    const bottom = streetY(rowYs[rowYs.length - 1])
    edges.set(region.id, { left, right, top, bottom })
    const street = (from: { x: number; y: number }, to: { x: number; y: number }) =>
      streets.push({ region: region.id, from, to, later: region.later })
    for (const rowY of rowYs) {
      street({ x: left, y: streetY(rowY) }, { x: right, y: streetY(rowY) })
    }
    // One lane down the left joins the rows; the roads meet the streets' ends.
    if (bottom > top) street({ x: left, y: top }, { x: left, y: bottom })
  }

  // ── roads (EARS-836): the routed cell path on the scene plane ─────────────
  // The mapping is `gridToScene` over `grid` (exported, on the model, for #670
  // and #671). Each road starts on the capital's street network: its first
  // point moves along its exit axis onto the street end it faces, and a lane
  // joins the street ends where the road meets none.
  const grid: SceneGrid = {
    regions: world.regions.flatMap((region) => {
      const lines = linesOf.get(region.id)
      const box = regionById.get(region.id)
      if (!lines || !box) return []
      // Every line at its fixed place, so a road cell on an empty line never moves (#699).
      const abs = (hub: number, pitch: number) =>
        Array.from({ length: REGION_SIZE }, (_, line): [number, number] => [
          line,
          hub + lineOffset(line, pitch),
        ])
      return [
        {
          id: region.id,
          cell: [region.cell[0], region.cell[1]] as [number, number],
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          columns: abs(lines.hub.x, SCENE_CELL),
          rows: abs(lines.hub.y, ROW_PITCH),
        },
      ]
    }),
  }
  const goalRegion = new Map(world.goals.map((g) => [g.id, g.region]))
  const endOf = new Map(world.roads.map((r) => [r.id, goalRegion.get(r.to) ?? r.to]))
  const capitalEdges = capital ? edges.get(capital.id) : undefined
  // A road north runs from a street behind the top row's roofs, so it never
  // climbs through a place of that row — or through the castle (#713).
  const capitalTop = Math.min(
    ...[...anchors].filter(([id]) => regionOf.get(id) === capital?.id).map(([, a]) => a.y),
    ...(capital?.landmark ? [capital.landmark.y + CASTLE_BOX.top + OBJECT_HEIGHT] : []),
  )
  const behind = capitalTop - OBJECT_HEIGHT - 40
  /** Where the capital's roads meet its street ends, per side: the lanes to add. */
  const exitAt: Record<'north' | 'east' | 'south' | 'west', number[]> = {
    north: [],
    east: [],
    south: [],
    west: [],
  }
  /** A road cell's box follows its road's lean (#671): the fog's hole is where the road is drawn. */
  const roadCellBoxes = new Map<string, SceneBox>()
  /** Every road's whole line, fogged stretches too: the scenery keeps off it, so trees never move with the fog. */
  const wholeRoads: SceneRoad[] = []
  /** Cells an object stands on: a goal's patch keeps them whole (#719). */
  const objectCells = new Set(Object.values(layout.objects).map((o) => `${o.x},${o.y}`))
  /** A revealed cell's ground: its box, a goal patch's outer rows cut to the square clearing. */
  const revealedBox = (c: Cell, box: SceneBox) => {
    const goals = ground.patches?.get(`${c.x},${c.y}`)
    return goals && !objectCells.has(`${c.x},${c.y}`) ? patchBox(grid, c, box, goals) : box
  }
  const mapped = layout.roads.map((road) => {
    const scene = roadToScene(grid, road.path, road.stops)
    road.path.forEach((c, i) => {
      if (ground.has(c)) {
        roadCellBoxes.set(`${c.x},${c.y}`, revealedBox(c, cellBox(grid, c, scene.leans[i])))
      }
    })
    return scene
  })
  /** The revealed ground before the roads widen it (#687 re-review): what a run's end must keep on. */
  const ground0: SceneBox[] = [...ground.keys].map((key) => {
    const [x, y] = key.split(',').map(Number)
    return roadCellBoxes.get(key) ?? revealedBox({ x, y }, cellBox(grid, { x, y }))
  })
  const roads: SceneRoad[] = layout.roads.flatMap((road, r) => {
    const region = endOf.get(road.id) ?? ''
    const { points, at, stops } = mapped[r]
    if (capitalEdges && points.length > 0) {
      const p = points[0]
      const side = road.exit.side
      if (side === 'east') points[0] = { x: capitalEdges.right, y: p.y }
      else if (side === 'west') points[0] = { x: capitalEdges.left, y: p.y }
      else if (side === 'north') points[0] = { x: p.x, y: behind }
      else points[0] = { x: p.x, y: capitalEdges.bottom }
      exitAt[side].push(side === 'east' || side === 'west' ? p.y : p.x)
    }
    const later = regionById.get(region)?.later === true
    wholeRoads.push({
      id: road.id,
      region,
      later,
      points,
      stops,
      cells: road.path.map((c) => ({ x: c.x, y: c.y })),
    })
    // EARS-808: only the road's revealed cells, run by run.
    return revealedRuns(road.path, (c) => ground.has(c)).flatMap(([a, b]) => {
      // A run reaches its outer cells' edges: the elbow on that edge, or halfway to the next cell.
      // An end that runs into fog is then cut back until the ground `FOG_EDGE`
      // ahead of it, `FOG_EDGE` to either side, is all revealed — the fogged
      // next cell's real box and any other fog around the end (#687 and its
      // re-review: long names widen the yards and squeeze the cells between,
      // and a leaned cell can leave fog beside the elbow) — so no part of it,
      // its rounded cap included, lies on the fog's soft edge.
      const intoFogFirst = a > 0
      const intoFogLast = b < road.path.length - 1
      let line = [
        ...(intoFogFirst ? [edgePoint(points, at[a], at[a - 1])] : []),
        ...points.slice(at[a], at[b] + 1),
        ...(intoFogLast ? [edgePoint(points, at[b], at[b + 1])] : []),
      ]
      if (intoFogLast) line = clipToFog(line, ground0)
      if (intoFogFirst) line = clipToFog(line.reverse(), ground0).reverse()
      // A run with no room to keep off the fog on its ends is not drawn.
      if (line.length < 2) return []
      return [
        {
          id: road.id,
          region,
          later,
          points: line,
          stops: road.stops
            .filter((st) => st.index >= a && st.index <= b)
            .map((st) => ({ id: st.id, index: line.indexOf(points[at[st.index]]) }))
            .filter((st) => st.index >= 0),
          cells: road.path.slice(a, b + 1).map((c) => ({ x: c.x, y: c.y })),
        },
      ]
    })
  })
  // A road's elbow sits on its cells' shared edge, where the two boxes can
  // leave a fogged corner beside it: each revealed road cell's ground also
  // takes in its stretch of the drawn line, `FOG_EDGE` either side, so no part
  // of a road lies on the fog's soft edge (#678 review).
  for (const run of roads) widenRoadGround(run, roadCellBoxes)
  const revealed: SceneRevealedCell[] = [...ground.keys].map((key) => {
    const [x, y] = key.split(',').map(Number)
    return { x, y, box: roadCellBoxes.get(key) ?? revealedBox({ x, y }, cellBox(grid, { x, y })) }
  })
  for (const region of regions) {
    region.plateRevealed = standsOnRevealed(revealed, plateBox(region.plate))
  }
  if (capital && capitalEdges) {
    const { left, right, top, bottom } = capitalEdges
    const lane = (from: { x: number; y: number }, to: { x: number; y: number }) =>
      streets.push({ region: capital.id, from, to, later: capital.later })
    const span = (at: number[], low: number, high: number) =>
      [Math.min(low, ...at), Math.max(high, ...at)] as const
    if (exitAt.east.length > 0) {
      const [a, b] = span(exitAt.east, top, bottom)
      if (b > a) lane({ x: right, y: a }, { x: right, y: b })
    }
    const [wa, wb] = span(exitAt.west, top, bottom)
    if (wa < top) lane({ x: left, y: wa }, { x: left, y: top })
    if (wb > bottom) lane({ x: left, y: bottom }, { x: left, y: wb })
    if (exitAt.north.length > 0) {
      lane({ x: left, y: behind }, { x: left, y: top })
      const [a, b] = span(exitAt.north, left, left)
      lane({ x: a, y: behind }, { x: b, y: behind })
    }
    const [sa, sb] = span(exitAt.south, left, right)
    if (sa < left) lane({ x: sa, y: bottom }, { x: left, y: bottom })
    if (sb > right) lane({ x: right, y: bottom }, { x: sb, y: bottom })
  }

  // ── the bands (EARS-828) and the ways off each road (#670) ───────────────
  // All from the whole roads (fogged stretches too) and the file: nothing here
  // moves with the fog or a status.
  const bands = bandBoxes(grid, layout)
  const wholeById = new Map(wholeRoads.map((r) => [r.id, r]))
  const stopIds = new Set(world.roads.flatMap((r) => [...r.via, r.to]))
  const obstacleIds = new Set(world.obstacles.map((o) => o.id))
  // Each stop place's drive to its own road (EARS-827, #670): a stop stands by
  // its road, and a short way from its base meets the road square on. Built
  // before the streets, so a street's join can keep off them or end on one
  // (the re-review of #681): two lanes side by side read as a branch road.
  const objectBox = (a: { x: number; y: number }): SceneBox => ({
    left: a.x - 130,
    right: a.x + 130,
    top: a.y - OBJECT_HEIGHT,
    bottom: a.y + 40,
  })
  const drives: Drive[] = []
  for (const road of wholeRoads) {
    for (const stop of road.stops) {
      const a = anchors.get(stop.id)
      if (!a || obstacleIds.has(stop.id) || !world.places.some((p) => p.id === stop.id)) continue
      const region = regionById.get(regionOf.get(stop.id) ?? '')
      if (!region) continue
      const blocked = [
        ...[...anchors.entries()].filter(([id]) => id !== stop.id).map(([, b]) => objectBox(b)),
        // Another place's yard, where its people stand.
        ...[...yards.entries()]
          .filter(([id, y]) => id !== stop.id && !y.area && anchors.has(id))
          .map(([id, y]) => {
            const b = anchors.get(id)!
            return { left: b.x - y.half, right: b.x + y.half, top: b.y, bottom: b.y + y.depth }
          }),
        ...bands.map((b) => b.box),
        ...drives.flatMap((d) => d.legs.map(([p, q]) => laneZone(p, q))),
      ]
      const legs = driveTo(a, road.points, stop.index, blocked)
      if (legs.length === 0) continue
      drives.push({ region: region.id, stop: stop.id, road: road.id, index: stop.index, legs })
    }
  }
  for (const region of regions) {
    const routed = roadInto.get(region.id)
    const road = routed && wholeById.get(routed.id)
    if (region.capital || !road) continue
    const loose = world.places
      .filter((p) => p.region === region.id && !stopIds.has(p.id) && anchors.has(p.id))
      .map((p) => ({ ...anchors.get(p.id)!, yard: yards.get(p.id)?.half ?? 0 }))
    const firstObstacle = Math.min(
      road.points.length,
      ...road.stops
        .filter((s) => world.obstacles.some((o) => o.id === s.id && o.region === region.id))
        .map((s) => s.index),
    )
    streets.push(
      ...branchStreets({
        region,
        loose,
        lane: laneOf.get(region.id) ?? { left: 230, right: 230 },
        streetY: (rowY) => rowY + (streetOffsetOf.get(`${region.id}:${rowY}`) ?? STREET_OFFSET),
        road: road.points.slice(0, firstObstacle),
        bands: bands.filter((b) => b.region === region.id && !b.gate).map((b) => b.cell),
        // Its objects and their yards, where people stand.
        objects: [...anchors.entries()]
          .filter(([id]) => regionOf.get(id) === region.id)
          .flatMap(([id, a]) => {
            const y = yards.get(id)
            const yard =
              y && !y.area
                ? [{ left: a.x - y.half, right: a.x + y.half, top: a.y, bottom: a.y + y.depth }]
                : []
            return [objectBox(a), ...yard]
          }),
        // A drive meeting the road before the first obstacle may take the join.
        drives: drives
          .filter((d) => d.region === region.id)
          .map((d) => ({
            legs: d.legs,
            joins: d.road === road.id && d.index < firstObstacle,
          })),
      }),
    )
  }
  // A drive a street already runs beside (a stop in the row of a street's
  // places) is that street's: the stop is on a lane to its road without it.
  for (const d of drives) {
    const glued = d.legs.some(([p, q]) =>
      streets.some((st) => st.minor === 'street' && lanesGlued([p, q], [st.from, st.to])),
    )
    const a = anchors.get(d.stop)!
    // Served: a level street runs in front of the stop's foot.
    const served = streets.some(
      (st) =>
        st.minor === 'street' &&
        Math.abs(st.from.y - st.to.y) < 0.5 &&
        st.from.y > a.y &&
        distanceToSegment(a, st.from, st.to) < GLUE_GAP,
    )
    if (glued && served) continue
    for (const [from, to] of d.legs) {
      streets.push({
        region: d.region,
        from,
        to,
        later: regionById.get(d.region)!.later,
        minor: 'drive',
      })
    }
  }
  /** Each obstacle's line on its road: square to the road's run through it (EARS-828). */
  const acrossOf = new Map<string, 'x' | 'y'>()
  /** Where an obstacle's road comes from (−1: from the west or the north; 1: the east or the south). */
  const approachOf = new Map<string, { side: -1 | 1; run: number }>()
  for (const road of wholeRoads) {
    for (const stop of road.stops) {
      if (!obstacleIds.has(stop.id)) continue
      const p = road.points[stop.index]
      const a = road.points[stop.index - 1] ?? p
      const b = road.points[stop.index + 1] ?? p
      const across = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? 'y' : 'x'
      acrossOf.set(stop.id, across)
      // The straight run of road before the obstacle, back towards the capital.
      const axis = across === 'y' ? 'x' : 'y'
      const other = across === 'y' ? 'y' : 'x'
      let run = 0
      for (let i = stop.index - 1; i >= 0; i -= 1) {
        const q = road.points[i]
        if (Math.abs(q[other] - p[other]) > 1) break
        run = Math.abs(q[axis] - p[axis])
      }
      approachOf.set(stop.id, { side: a[axis] < p[axis] ? -1 : 1, run })
    }
  }
  // EARS-828/852 (#670): the people waiting at an obstacle across its road stand
  // ON the road in front of it, never beside it, so the forest closes up to the
  // obstacle on both sides. Sized from the file like any yard (EARS-820).
  for (const [id, approach] of approachOf) {
    const who = possible.get(id)
    const a = anchors.get(id)
    // Nobody can ever wait there: no yard beside it either, so the band's
    // trees close up to it there too (the re-review of #681: the fence's
    // south side was a bush hedge on that empty yard).
    if (!who || who.length === 0) yards.delete(id)
    if (!who || who.length === 0 || !a) continue
    const across = acrossOf.get(id)!
    const length = Math.min(ROAD_YARD_MAX, approach.run - 40)
    const obstacle = world.obstacles.find((o) => o.id === id)!
    const drop = across === 'y' ? acrossTagDrop(obstacle.kind) : 10
    const onRoad = sizeRoadYard(
      who.map((p) => peopleById.get(p)!),
      world,
      (run, head) =>
        roadYardArea(across, approach.side, run, head, obstacleBody(obstacle.kind).right + 10),
      length,
      [
        tagBox(obstacle.title, 0, drop),
        obstacleBody(obstacle.kind),
        // Off every street and drive that joins the road here.
        ...streets.map((st) => ({
          left: Math.min(st.from.x, st.to.x) - STREET_EDGE - a.x,
          right: Math.max(st.from.x, st.to.x) + STREET_EDGE - a.x,
          top: Math.min(st.from.y, st.to.y) - STREET_EDGE - a.y,
          bottom: Math.max(st.from.y, st.to.y) + STREET_EDGE - a.y,
        })),
      ],
    )
    if (onRoad) yards.set(id, onRoad)
  }

  const sprites: SceneSprite[] = []
  /** Every sprite, fogged ones too: the scenery keeps off them, so trees never move with the fog. */
  const everySprite: SceneSprite[] = []
  const anchorOf = (objectId: string) => anchors.get(objectId)!
  const laterOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.later === true

  // EARS-835: a sprite is drawn only when the object it stands at is on
  // revealed ground, and only when everything it draws — its whole body and
  // its name tag — lies on revealed ground too (a crowd that overflows its
  // square never stands out in the fog, #679) — fog overrides every other
  // drawing rule. An obstacle or a goal needs only its body there: its tag may
  // run over the fog's soft edge, so the lock never vanishes with a long title
  // or a wide crowd beside it (EARS-841, EARS-834, #684; `drawnOnRevealed`).
  const push = (sprite: SpriteInput, cell: Cell) => {
    const { meaning, depth, ...rest } = sprite
    const resolved = meaning ? spriteFor(meaning) : { src: '', placeholder: false }
    const out: SceneSprite = {
      ...rest,
      src: resolved.src,
      placeholder: resolved.placeholder,
      art: meaning ? meaningKey(meaning) : rest.kind,
      depth: depth ?? rest.y,
      look: sprite.look ?? 'full',
      cell: { x: cell.x, y: cell.y },
    }
    everySprite.push(out)
    if (ground.has(cell) && drawnOnRevealed(revealed, out)) sprites.push(out)
  }

  /** The n-th spot where things lie at a place, moved by `nudge` before it is kept off the streets. */
  const slotAt = (placeId: string, n: number, nudge = { x: 0, y: 0 }) => {
    const [dx, dy] = ITEM_SLOTS[n % ITEM_SLOTS.length]
    const ring = Math.floor(n / ITEM_SLOTS.length) * 0.18
    const base = anchorOf(placeId)
    const pitch = pitchOf.get(regionOf.get(placeId) ?? '') ?? {
      x: SCENE_CELL,
      y: SCENE_CELL * SCENE_TILT,
    }
    const at = {
      x: base.x + (dx + Math.sign(dx) * ring) * pitch.x + nudge.x,
      y: base.y + dy * pitch.y + nudge.y,
    }
    // Never on the street of the row behind: under its edge by an item's height.
    const behind = streets
      .filter(
        (st) =>
          st.from.y === st.to.y &&
          st.from.y < base.y &&
          Math.min(st.from.x, st.to.x) <= at.x &&
          at.x <= Math.max(st.from.x, st.to.x),
      )
      .map((st) => st.from.y)
    const street = Math.max(-Infinity, ...behind)
    // Nor on the lane down the region's left side, beside the first column.
    const lane = streets
      .filter(
        (st) =>
          st.from.x === st.to.x &&
          st.from.x < base.x &&
          Math.min(st.from.y, st.to.y) - ITEM_HEIGHT <= at.y &&
          at.y <= Math.max(st.from.y, st.to.y) + ITEM_HEIGHT,
      )
      .map((st) => st.from.x)
    const x = Math.max(at.x, ...lane.map((lx) => lx + STREET_EDGE + ITEM_HEIGHT / 2 + 6))
    return { x, y: Math.max(at.y, street + STREET_EDGE + ITEM_HEIGHT + 6) }
  }

  // EARS-820 (#690): every thing that can ever lie at a place (a key, a
  // document, an empty chair) has its own spot, chosen from the FILE in the
  // file's order: the nearest of its place's spots — the slots, their further
  // rings, each slot nudged a little way — whose ground nothing taken covers:
  // another lying thing, a conveyor's part wherever it can lie or stand, a yard
  // where people stand, a street. A slot pulled in off a street or a lane
  // can fall on an earlier slot's spot (a road-stop place's drive beside it,
  // #690); a nudged one beside it is taken instead. So nothing lies on
  // anything else, and a key turning «готово» moves nothing.
  const lyingSpot = new Map<string, { x: number; y: number }>()
  {
    const taken: SceneBox[] = [
      ...world.places
        .filter((p) => p.kind === 'conveyor' && anchors.has(p.id))
        .flatMap((p) =>
          conveyorPartSpots(anchorOf(p.id), conveyorParts(world, p.id)).flatMap((spot) => [
            spriteBox({ ...spot.loose, ...spot }),
            spriteBox({ ...spot.inRow, ...spot }),
          ]),
        ),
      ...[...yards.entries()]
        .filter(([id, y]) => !y.area && anchors.has(id))
        .map(([id, y]) => {
          const a = anchorOf(id)
          return { left: a.x - y.half, right: a.x + y.half, top: a.y, bottom: a.y + y.depth }
        }),
    ]
    // Nor on a road, a street, a lane or a drive (EARS-825).
    const band = (from: Point, to: Point, half: number): SceneBox => ({
      left: Math.min(from.x, to.x) - half,
      right: Math.max(from.x, to.x) + half,
      top: Math.min(from.y, to.y) - half,
      bottom: Math.max(from.y, to.y) + half,
    })
    const ways = [
      ...streets.map((st) => band(st.from, st.to, STREET_EDGE)),
      ...wholeRoads.flatMap((r) =>
        r.points.slice(1).map((to, i) => band(r.points[i], to, ROAD_HALF)),
      ),
    ]
    // A nudged spot keeps off the places' bodies too — behind a building it would
    // be hidden. The plain slots are laid out beside them already.
    const bodies = world.places
      .filter((p) => anchors.has(p.id))
      .map((p) => {
        const a = anchorOf(p.id)
        const w = p.kind === 'conveyor' ? WIDTH.conveyor : (PLACE_WIDTH[p.kind] ?? 220)
        const h = w * (p.kind === 'conveyor' ? CONVEYOR_ASPECT : BUILDING_ASPECT)
        return { left: a.x - w / 2, right: a.x + w / 2, top: a.y - h, bottom: a.y }
      })
    const free = ({ spot, nudged }: { spot: { x: number; y: number }; nudged: boolean }) => {
      const box = lyingBox(spot)
      return (
        !taken.some((b) => boxesOverlap(b, box)) &&
        !ways.some((b) => boxesOverlap(b, box)) &&
        !(nudged && bodies.some((b) => boxesOverlap(b, box)))
      )
    }
    type Candidate = { spot: { x: number; y: number }; nudged: boolean }
    const candidates = new Map<string, Candidate[]>()
    const spotsOf = (place: string) => {
      const known = candidates.get(place)
      if (known) return known
      const ring = 0.18 * (pitchOf.get(regionOf.get(place) ?? '')?.x ?? SCENE_CELL)
      const all = Array.from({ length: LYING_RINGS * ITEM_SLOTS.length }, (_, n) =>
        LYING_NUDGES.map((nudge, k) => ({
          // Further out by a ring or by a nudge, whichever is less far; the
          // plain slot first on a tie, so an unblocked place keeps its slots.
          cost: Math.floor(n / ITEM_SLOTS.length) * ring + Math.hypot(nudge.x, nudge.y),
          order: n * LYING_NUDGES.length + k,
          spot: slotAt(place, n, nudge),
          nudged: k > 0,
        })),
      )
        .flat()
        .sort((a, b) => a.cost - b.cost || a.order - b.order)
        .map(({ spot, nudged }) => ({ spot, nudged }))
      candidates.set(place, all)
      return all
    }
    for (const { key, place } of lying) {
      const all = spotsOf(place)
      // Never expected on a real file: every spot near the place taken — the last one then.
      const { spot } = all.find(free) ?? all[all.length - 1]
      taken.push(lyingBox(spot))
      lyingSpot.set(key, spot)
    }
  }

  // ── places ────────────────────────────────────────────────────────────────
  for (const place of world.places) {
    const at = anchorOf(place.id)
    const cell = cellOf(place.id)
    const later = laterOf(place.id)
    const lit = world.works.some((w) => w.place === place.id && isActive(statusOf(w.id)))
    const building =
      place.construction === true &&
      constructionWorks(world, place.id).some((w) => statusOf(w.id) !== 'done')
    const state: PlaceState = building ? 'construction' : lit ? 'lit' : 'unlit'
    const look: SceneLook = later ? 'grey' : state === 'unlit' ? 'unlit' : 'full'

    if (place.kind === 'conveyor') {
      const parts = conveyorParts(world, place.id)
      const assembled = parts.length > 0 && parts.every((w) => statusOf(w.id) === 'done')
      push(
        {
          key: `place:${place.id}`,
          objectId: place.id,
          kind: 'conveyor',
          // Assembled (EARS-826): the whole conveyor. Loose (EARS-846): no image —
          // only its parts are drawn — and this entry carries the name plate.
          meaning: assembled ? meaningOfPlace('conveyor', state) : null,
          ...at,
          width: WIDTH.conveyor,
          look,
          state: assembled ? 'assembled' : 'loose',
          label: place.title,
        },
        cell,
      )
      if (!assembled) {
        const spots = conveyorPartSpots(at, parts)
        parts.forEach((work, i) => {
          const done = statusOf(work.id) === 'done'
          const { part, inRow, loose, width } = spots[i]
          push(
            {
              key: `part:${work.id}`,
              objectId: place.id,
              kind: 'part',
              meaning: { kind: 'conveyor-part', part },
              ...(done ? inRow : loose),
              width,
              look: later ? 'grey' : 'full',
              state: done ? 'in-place' : 'loose',
            },
            cell,
          )
        })
      }
      continue
    }

    push(
      {
        key: `place:${place.id}`,
        objectId: place.id,
        kind: 'place',
        meaning: meaningOfPlace(place.kind, state),
        ...at,
        width: placeWidth(
          meaningOfPlace(place.kind, state),
          PLACE_WIDTH[state === 'construction' ? 'construction' : place.kind] ?? 220,
        ),
        look,
        state,
        label: place.title,
      },
      cell,
    )
  }

  // ── obstacles and their keys ──────────────────────────────────────────────
  for (const obstacle of world.obstacles) {
    const open = obstacleOpen(world, obstacle.id, statuses)
    const state = open ? 'open' : 'closed'
    push(
      {
        key: `obstacle:${obstacle.id}`,
        objectId: obstacle.id,
        kind: 'obstacle',
        meaning: { kind: 'obstacle', obstacle: obstacle.kind, state },
        ...anchorOf(obstacle.id),
        width: obstacleWidth(obstacle.kind, state),
        // EARS-841: drawn, closed or open, as soon as its cell is revealed.
        look: laterOf(obstacle.id) ? 'grey' : 'full',
        state,
        label: obstacle.title,
        ...(acrossOf.has(obstacle.id) ? { across: acrossOf.get(obstacle.id) } : {}),
        ...(acrossOf.get(obstacle.id) === 'y'
          ? { labelY: anchorOf(obstacle.id).y + acrossTagDrop(obstacle.kind) }
          : {}),
      },
      cellOf(obstacle.id),
    )
    // EARS-848: each key work lies at its place until «готово».
    for (const work of keyWorks(world, obstacle.id)) {
      if (statusOf(work.id) === 'done') continue
      push(
        {
          key: `key:${work.id}`,
          objectId: work.id,
          kind: 'key',
          // A wall is opened by a letter to the other side; a gate or a barrier by a key.
          meaning: { kind: 'item', item: obstacle.kind === 'wall' ? 'document' : 'key' },
          ...lyingSpot.get(`key:${work.id}`)!,
          width: WIDTH.key,
          look: laterOf(work.place) ? 'grey' : 'full',
        },
        cellOf(work.place),
      )
    }
  }

  // ── empty chairs (EARS-847) ───────────────────────────────────────────────
  for (const work of world.works) {
    if (work.person) continue
    push(
      {
        key: `chair:${work.id}`,
        objectId: work.id,
        kind: 'chair',
        meaning: { kind: 'item', item: 'empty-chair' },
        ...lyingSpot.get(`chair:${work.id}`)!,
        width: WIDTH.chair,
        look: laterOf(work.place) ? 'grey' : 'full',
      },
      cellOf(work.place),
    )
  }

  // ── characters (EARS-825, EARS-850, EARS-852–857) ─────────────────────────
  drawCrowds(world, crowds, yards, {
    push,
    // The capital's people stand on its square, which is always revealed.
    cellOf: (spot) =>
      spot === '' && capital
        ? {
            x: layout.regions[capital.id].x + SQUARE_CELL.x,
            y: layout.regions[capital.id].y + SQUARE_CELL.y,
          }
        : cellOf(spot),
    anchorOf: (id) => anchors.get(id),
    laterOf,
    // A street is 54 wide with its edge; a little more keeps feet off it.
    streets: streets.map((st) => ({
      left: Math.min(st.from.x, st.to.x) - STREET_EDGE - 30,
      right: Math.max(st.from.x, st.to.x) + STREET_EDGE + 30,
      top: Math.min(st.from.y, st.to.y) - STREET_EDGE - 3,
      bottom: Math.max(st.from.y, st.to.y) + STREET_EDGE + 3,
    })),
    capital,
  })

  // ── goals (EARS-834, EARS-844) ────────────────────────────────────────────
  for (const goal of world.goals) {
    push(
      {
        key: `goal:${goal.id}`,
        objectId: goal.id,
        kind: 'goal',
        meaning: null,
        ...anchorOf(goal.id),
        width: WIDTH.goal,
        // A goal is always shown in full on its patch (EARS-834) — never greyed.
        look: 'full',
        label: goal.title,
        progress: goalProgress(world, goal.id, statuses),
      },
      cellOf(goal.id),
    )
  }

  sprites.sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key))

  // The forest's recipe (EARS-828, #670): every input from the file — whole
  // roads, unclipped streets, every sprite fogged or not — so trees never move
  // with the fog or a status.
  const keepOut = forestKeepOut(everySprite, yards, anchors, [
    // Every spot where a key or an empty chair can ever lie (from the file),
    // so no bush ever covers one whatever is «готово».
    ...[...lyingSpot.values()].map((spot) =>
      footprintOf({ kind: 'chair', ...spot, width: WIDTH.chair }),
    ),
  ])
  const forest = forestRecipe(regions, bands, wholeRoads, streets, keepOut)

  const width = Math.max(0, ...regions.map((r) => r.x + r.width))
  const height = Math.max(0, ...regions.map((r) => r.y + r.height))

  // The first view: the capital with its castle and the start of its first road
  // — the way to Doctor.School in the team's world — at the design's zoom.
  const capitalAnchors = [...anchors.entries()]
    .filter(([id]) => regionOf.get(id) === capital?.id)
    .map(([, a]) => a)
  const framePoints = [
    ...capitalAnchors.flatMap((a) => [
      { x: a.x - 160, y: a.y - OBJECT_HEIGHT },
      { x: a.x + 160, y: a.y + 60 },
    ]),
    ...(capital?.landmark
      ? [
          { x: capital.landmark.x - 220, y: capital.landmark.y - 300 },
          // Its square in front, where the capital's people stand (#713).
          { x: capital.landmark.x + 220, y: capital.landmark.y + CAPITAL_SQUARE.bottom },
        ]
      : []),
    // Where the first road leaves the capital's streets.
    ...(roads[0] ? [roads[0].points[0]] : []),
  ]
  const frame =
    framePoints.length > 0
      ? boundsOf(framePoints)
      : capital
        ? { x: capital.x, y: capital.y, width: capital.width, height: capital.height }
        : { x: 0, y: 0, width, height }

  return {
    width,
    height,
    regions,
    roads,
    grid,
    revealed,
    // EARS-835: a street is drawn only on revealed ground.
    streets: clipStreets(streets, revealed),
    // Inside a region: its trees along its edges, off its bands, which carry forest (#713).
    scenery: keepRegionScenery(
      growScenery(regions, wholeRoads, streets, everySprite, width, height, revealed),
      regions,
      bands,
      streets,
      wholeRoads,
      everySprite,
    ),
    forest,
    sprites,
    frame,
    start: { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 },
  }
}

/** A region's grid lines on the scene plane: its used columns' x and rows' y. */
export interface SceneGridRegion {
  id: string
  cell: [number, number]
  x: number
  y: number
  width: number
  height: number
  columns: Array<[line: number, x: number]>
  rows: Array<[line: number, y: number]>
}

/** The world grid on the scene plane (#669): plain data, so it travels with the model. */
export interface SceneGrid {
  regions: SceneGridRegion[]
}

/**
 * A world-grid cell on the scene plane: the one mapping the scene, the road
 * art (#670) and the fog's road reveal (#671) share. A cell inside a region
 * lands on that region's own columns and rows, between them where a line is
 * unused; a cell between regions is spread evenly over the gap. Along a
 * region's band of rows (or columns) a cell between regions may `lean` on a
 * region of that band: it then takes that region's rows (columns), so a road
 * runs straight on into the region it leaves or enters.
 */
export function gridToScene(
  grid: SceneGrid,
  cell: Cell,
  lean: { x?: string; y?: string } = {},
): { x: number; y: number } {
  const gx = Math.floor(cell.x / REGION_STRIDE)
  const gy = Math.floor(cell.y / REGION_STRIDE)
  const lx = cell.x - gx * REGION_STRIDE
  const ly = cell.y - gy * REGION_STRIDE
  const home =
    lx < REGION_SIZE && ly < REGION_SIZE
      ? grid.regions.find((r) => r.cell[0] === gx && r.cell[1] === gy)
      : undefined
  const byId = (id?: string) => (id ? grid.regions.find((r) => r.id === id) : undefined)
  const xr = home ?? (lx < REGION_SIZE ? byId(lean.x) : undefined)
  const yr = home ?? (ly < REGION_SIZE ? byId(lean.y) : undefined)
  return {
    x:
      xr && xr.cell[0] === gx
        ? alongLines(new Map(xr.columns), 0, xr.x, xr.x + xr.width, lx)
        : acrossGrid(gx, lx, REGION_PX.width, REGION_PX.gapX),
    y:
      yr && yr.cell[1] === gy
        ? alongLines(new Map(yr.rows), 0, yr.y, yr.y + yr.height, ly)
        : acrossGrid(gy, ly, REGION_PX.height, REGION_PX.gapY),
  }
}

type Near = { region: SceneGridRegion; steps: number } | undefined

/**
 * A routed road's cell path on the scene plane. A cell between regions leans
 * on the nearer (by steps along the path; the one it leaves on a tie) of the
 * regions its stretch leaves and enters, where it lies in that region's band;
 * where one grid step still changes both coordinates, two elbow points at the
 * step's middle make it a dog-leg. Stop indices are carried over to the points.
 */
export function roadToScene(
  grid: SceneGrid,
  path: readonly Cell[],
  stops: ReadonlyArray<{ id: string; index: number }> = [],
): {
  points: Array<{ x: number; y: number }>
  stops: Array<{ id: string; index: number }>
  /** Each path cell's index in `points` (#671 clips a road cell by cell). */
  at: number[]
  /** The region each path cell leans on (`gridToScene`'s `lean`), so its box maps like its point. */
  leans: Array<{ x?: string; y?: string }>
} {
  const regionOf = (c: Cell) => {
    const gx = Math.floor(c.x / REGION_STRIDE)
    const gy = Math.floor(c.y / REGION_STRIDE)
    if (c.x - gx * REGION_STRIDE >= REGION_SIZE || c.y - gy * REGION_STRIDE >= REGION_SIZE) {
      return undefined
    }
    return grid.regions.find((r) => r.cell[0] === gx && r.cell[1] === gy)
  }
  const home = path.map(regionOf)
  const before: Near[] = []
  path.forEach((_, i) => {
    const prev = before[i - 1]
    const own = home[i]
    before.push(own ? { region: own, steps: 0 } : prev && { ...prev, steps: prev.steps + 1 })
  })
  const after: Near[] = new Array<Near>(path.length)
  for (let i = path.length - 1; i >= 0; i--) {
    const next = after[i + 1]
    const own = home[i]
    after[i] = own ? { region: own, steps: 0 } : next && { ...next, steps: next.steps + 1 }
  }
  const leans = path.map((c, i): { x?: string; y?: string } => {
    if (home[i]) return {}
    const gx = Math.floor(c.x / REGION_STRIDE)
    const gy = Math.floor(c.y / REGION_STRIDE)
    const near = [before[i], after[i]]
      .filter((n): n is NonNullable<Near> => !!n)
      .sort((a, b) => a.steps - b.steps)
    return {
      x: near.find((n) => n.region.cell[0] === gx)?.region.id,
      y: near.find((n) => n.region.cell[1] === gy)?.region.id,
    }
  })
  const cellPoints = path.map((c, i) => gridToScene(grid, c, leans[i]))
  const points: Array<{ x: number; y: number }> = []
  const at: number[] = []
  cellPoints.forEach((q, i) => {
    const p = points[points.length - 1]
    if (p && Math.abs(q.x - p.x) > 0.5 && Math.abs(q.y - p.y) > 0.5) {
      if (path[i].x !== path[i - 1].x) {
        const mx = (p.x + q.x) / 2
        points.push({ x: mx, y: p.y }, { x: mx, y: q.y })
      } else {
        const my = (p.y + q.y) / 2
        points.push({ x: p.x, y: my }, { x: q.x, y: my })
      }
    }
    at.push(points.length)
    points.push(q)
  })
  return { points, stops: stops.map((s) => ({ id: s.id, index: at[s.index] })), at, leans }
}

/** The runs `[first, last]` of consecutive path cells `keep` accepts, in path order. */
export function revealedRuns(
  path: readonly Cell[],
  keep: (c: Cell) => boolean,
): Array<[number, number]> {
  const runs: Array<[number, number]> = []
  path.forEach((c, i) => {
    if (!keep(c)) return
    const run = runs[runs.length - 1]
    if (run && run[1] === i - 1) run[1] = i
    else runs.push([i, i])
  })
  return runs
}

/** Where a road run ends towards a neighbour cell: the elbow on the cells' edge, or halfway. */
function edgePoint(
  points: ReadonlyArray<{ x: number; y: number }>,
  own: number,
  next: number,
): { x: number; y: number } {
  if (Math.abs(next - own) > 1) return points[own + Math.sign(next - own)]
  return { x: (points[own].x + points[next].x) / 2, y: (points[own].y + points[next].y) / 2 }
}

/**
 * A road run cut back from its last point — its end towards fog — to the
 * furthest point of its line whose cap is on revealed ground (#687): the
 * ground `FOG_EDGE` ahead of the point along its segment and `FOG_EDGE` to
 * either side of it lies in the boxes `revealed`. Behind the point the drawn
 * line itself keeps the ground (`widenRoadGround`), so only the cap is
 * checked — against the real boxes, whatever fog is around the end: the next
 * cell's, or a corner a leaned cell leaves beside an elbow (#687 re-review).
 * A run that turns into the fog in a narrow last cell keeps its straight
 * stretch before the turn. Empty only when no point of the run has room.
 */
export function clipToFog(
  line: ReadonlyArray<{ x: number; y: number }>,
  revealed: readonly SceneBox[],
): Array<{ x: number; y: number }> {
  // A seam between neighbouring boxes is closed by the fog painter (a texel
  // over each side): a pixel of tolerance, as the fog invariant reads it.
  const on = (x: number, y: number) =>
    revealed.some((b) => x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1)
  /** The cap ahead of `p` along `d` (a unit step), sampled finer than any cell. */
  const capClear = (p: { x: number; y: number }, d: { x: number; y: number }) => {
    const n = 8
    for (let i = 1; i <= n; i += 1) {
      for (let j = -n; j <= n; j += 1) {
        const ahead = (FOG_EDGE * i) / n
        const aside = (FOG_EDGE * j) / n
        if (!on(p.x + d.x * ahead - d.y * aside, p.y + d.y * ahead + d.x * aside)) return false
      }
    }
    return true
  }
  for (let i = line.length - 1; i > 0; i -= 1) {
    const q = line[i - 1]
    const p = line[i]
    const length = Math.hypot(p.x - q.x, p.y - q.y)
    if (length === 0) continue
    const d = { x: (p.x - q.x) / length, y: (p.y - q.y) / length }
    const at = (k: number) => ({ x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k })
    if (capClear(p, d)) return [...line.slice(0, i + 1)]
    // Back from the end in steps a cap's size can not jump, then to the pixel.
    // At the segment's first point the line turns (its cap is the earlier
    // segment's): no room on this segment sends the cut to the earlier one.
    const steps = Math.ceil(length / 4)
    for (let s = steps - 1; s > 0; s -= 1) {
      if (!capClear(at(s / steps), d)) continue
      let lo = s / steps
      let hi = (s + 1) / steps
      for (let step = 0; step < 20; step += 1) {
        const k = (lo + hi) / 2
        if (capClear(at(k), d)) lo = k
        else hi = k
      }
      return [...line.slice(0, i), at(lo)]
    }
  }
  return []
}

/**
 * Widens a road run's cell boxes to its drawn line: each stretch of the line
 * (a segment cut into pieces no longer than `FOG_EDGE`) widens the nearest of
 * the run's own cell boxes to reach `FOG_EDGE` to either SIDE of that whole
 * stretch — never along the line past its ends, so a run's end towards fog
 * (cut back by `clipToFog`) stays where it is. A stretch, not a point: two
 * neighbouring cells' boxes can leave a seam across the line between two
 * points, which a point never widens into (#689).
 */
function widenRoadGround(run: SceneRoad, boxes: Map<string, SceneBox>): void {
  const keys = run.cells.map((c) => `${c.x},${c.y}`).filter((k) => boxes.has(k))
  if (keys.length === 0) return
  const away = (b: SceneBox, p: { x: number; y: number }) =>
    Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right), Math.max(b.top - p.y, 0, p.y - b.bottom))
  const take = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    side: { x: number; y: number },
  ) => {
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }
    let best = keys[0]
    for (const k of keys) if (away(boxes.get(k)!, mid) < away(boxes.get(best)!, mid)) best = k
    const b = boxes.get(best)!
    boxes.set(best, {
      left: Math.min(b.left, from.x - side.x, to.x - side.x),
      right: Math.max(b.right, from.x + side.x, to.x + side.x),
      top: Math.min(b.top, from.y - side.y, to.y - side.y),
      bottom: Math.max(b.bottom, from.y + side.y, to.y + side.y),
    })
  }
  run.points.forEach((p, i) => {
    const q = run.points[i + 1]
    if (!q) return
    const length = Math.hypot(q.x - p.x, q.y - p.y)
    if (length === 0) return
    // The line's sideways reach: across a level segment up and down, across an upright one left and right.
    const side = {
      x: (FOG_EDGE * Math.abs(q.y - p.y)) / length,
      y: (FOG_EDGE * Math.abs(q.x - p.x)) / length,
    }
    const steps = Math.ceil(length / FOG_EDGE)
    const at = (s: number) => ({
      x: p.x + ((q.x - p.x) * s) / steps,
      y: p.y + ((q.y - p.y) * s) / steps,
    })
    for (let s = 0; s < steps; s += 1) take(at(s), at(s + 1), side)
  })
}

/**
 * A cell of a goal's patch that only the patch reveals, cut to the square
 * clearing round the goal (#719): rows stand `ROW_PITCH` apart and columns
 * `SCENE_CELL`, so the patch's three rows would read as a tall strip. A cell
 * above or below the goal's row keeps the part of its box within the patch's
 * half-width of the goal's row line; a cell level with a goal (of any patch it
 * lies in) stays whole. The cells revealed stay the same (#671) — only how much
 * of their ground the fog uncovers changes, and everything drawn on the ground
 * clips to that (EARS-835).
 */
export function patchBox(
  grid: SceneGrid,
  cell: Cell,
  box: SceneBox,
  goals: readonly Cell[],
): SceneBox {
  let top = Infinity
  let bottom = -Infinity
  for (const goal of goals) {
    if (goal.y === cell.y) return box
    const line = gridToScene(grid, goal).y
    const half =
      (cellBox(grid, { x: goal.x + 1, y: goal.y }).right -
        cellBox(grid, { x: goal.x - 1, y: goal.y }).left) /
      2
    top = Math.min(top, cell.y < goal.y ? Math.max(box.top, line - half) : box.top)
    bottom = Math.max(bottom, cell.y > goal.y ? Math.min(box.bottom, line + half) : box.bottom)
  }
  return { ...box, top, bottom: Math.max(top, bottom) }
}

/**
 * The ground a world-grid cell takes on the scene plane: between its edges
 * (half a cell either side) through `gridToScene`, with the same `lean` its
 * point takes — so a road cell's box is around its road point, and a cell
 * inside a region follows that region's own columns and rows.
 */
export function cellBox(
  grid: SceneGrid,
  cell: Cell,
  lean: { x?: string; y?: string } = gapLean(grid, cell),
): SceneBox {
  const at = (dx: number, dy: number) => gridToScene(grid, { x: cell.x + dx, y: cell.y + dy }, lean)
  return { left: at(-0.5, 0).x, right: at(0.5, 0).x, top: at(0, -0.5).y, bottom: at(0, 0.5).y }
}

/**
 * The region a cell between regions leans on when it is on no road: in a
 * region's band of rows (columns), the nearer of the two regions across the
 * gap — the one before it on a tie — so the ground beside a region follows its
 * rows (columns), as a road cell there does.
 */
export function gapLean(grid: SceneGrid, cell: Cell): { x?: string; y?: string } {
  const gx = Math.floor(cell.x / REGION_STRIDE)
  const gy = Math.floor(cell.y / REGION_STRIDE)
  const lx = cell.x - gx * REGION_STRIDE
  const ly = cell.y - gy * REGION_STRIDE
  const at = (x: number, y: number) =>
    grid.regions.find((r) => r.cell[0] === x && r.cell[1] === y)?.id
  const across = (local: number, low: string | undefined, high: string | undefined) => {
    const toLow = local - (REGION_SIZE - 1)
    const toHigh = REGION_STRIDE - local
    return toLow <= toHigh ? (low ?? high) : (high ?? low)
  }
  if (lx >= REGION_SIZE && ly < REGION_SIZE) return { y: across(lx, at(gx, gy), at(gx + 1, gy)) }
  if (ly >= REGION_SIZE && lx < REGION_SIZE) return { x: across(ly, at(gx, gy), at(gx, gy + 1)) }
  return {}
}

/**
 * A region-local grid line (`0…6`, fractional between lines) on the scene
 * plane: the region's used lines where they are, unused ones in between by
 * straight interpolation, out to the region's edges beyond the outermost.
 */
function alongLines(
  used: ReadonlyMap<number, number>,
  hub: number,
  low: number,
  high: number,
  line: number,
): number {
  const points: Array<[number, number]> = [[-0.5, low]]
  for (const [l, offset] of [...used].sort((a, b) => a[0] - b[0])) {
    const at = hub + offset
    if (at > points[points.length - 1][1]) points.push([l, at])
  }
  if (high > points[points.length - 1][1]) points.push([REGION_SIZE - 0.5, high])
  for (let i = 1; i < points.length; i++) {
    const [l0, v0] = points[i - 1]
    const [l1, v1] = points[i]
    if (line <= l1 || i === points.length - 1) {
      const t = l1 === l0 ? 0 : (line - l0) / (l1 - l0)
      return v0 + Math.max(0, Math.min(1, t)) * (v1 - v0)
    }
  }
  return points[0][1]
}

/** A world-grid line outside any region: regions' ground evenly, a gap's cells evenly over the gap. */
function acrossGrid(grid: number, line: number, size: number, gap: number): number {
  const start = grid * (size + gap)
  if (line < REGION_SIZE) return start + ((line + 0.5) / REGION_SIZE) * size
  return start + size + ((line - REGION_SIZE + 0.5) / (REGION_STRIDE - REGION_SIZE)) * gap
}

// ── bands, streets off the road, forest (slice 10c, #670) ────────────────────

/** The region a world cell lies in, by the layout's region boxes. */
function regionAtCell(layout: WorldLayout, c: Cell): string | undefined {
  for (const [id, r] of Object.entries(layout.regions)) {
    if (c.x >= r.x && c.y >= r.y && c.x < r.x + r.size && c.y < r.y + r.size) return id
  }
  return undefined
}

const regionBox = (r: Pick<SceneRegion, 'x' | 'y' | 'width' | 'height'>): SceneBox => ({
  left: r.x,
  top: r.y,
  right: r.x + r.width,
  bottom: r.y + r.height,
})

const insideBox = (p: { x: number; y: number }, b: SceneBox) =>
  p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom

/** A band cell of an obstacle on the scene plane (the obstacle's own cell included, `gate`). */
interface BandBox {
  obstacle: string
  region: string
  /** Where its wood stands: the strip along the obstacle's line, cut to the cell. */
  box: SceneBox
  /** The whole band cell: no street crosses it. */
  cell: SceneBox
  gate: boolean
}

/** A stop's drive while the scene is built: its legs, and the road point it meets. */
interface Drive {
  region: string
  stop: string
  road: string
  index: number
  legs: Array<[{ x: number; y: number }, { x: number; y: number }]>
}

/**
 * Two lanes closer than this, centre to centre, read as one wide lane or a
 * branch road glued to another (the re-review of #681): two lanes and the
 * grass between.
 */
export const GLUE_GAP = 150
/** How far a lane may run beside another within `GLUE_GAP` (a crossing or a joint is not a run). */
export const GLUE_RUN = 100
/** A lane's drawn width (`phaser-scene.ts`'s `LANE_WIDTH`), its edges included. */
const LANE_DRAWN = 36

/** The ground a lane keeps others off: its line, `LANE_DRAWN + 100` each side. */
function laneZone(a: { x: number; y: number }, b: { x: number; y: number }): SceneBox {
  const pad = LANE_DRAWN + 100
  return {
    left: Math.min(a.x, b.x) - pad,
    right: Math.max(a.x, b.x) + pad,
    top: Math.min(a.y, b.y) - pad,
    bottom: Math.max(a.y, b.y) + pad,
  }
}

/**
 * Whether two straight lanes run side by side: both level or both upright,
 * their lines nearer than `GLUE_GAP`, beside each other for over `GLUE_RUN`.
 * One lane going on from the other's end is not side by side.
 */
export function lanesGlued(
  [a, b]: readonly [{ x: number; y: number }, { x: number; y: number }],
  [c, d]: readonly [{ x: number; y: number }, { x: number; y: number }],
): boolean {
  const level = (p: { x: number; y: number }, q: { x: number; y: number }) =>
    Math.abs(q.y - p.y) < 0.5 && Math.abs(q.x - p.x) >= 0.5
  const upright = (p: { x: number; y: number }, q: { x: number; y: number }) =>
    Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) >= 0.5
  const run = (lo1: number, hi1: number, lo2: number, hi2: number) =>
    Math.min(Math.max(lo1, hi1), Math.max(lo2, hi2)) -
    Math.max(Math.min(lo1, hi1), Math.min(lo2, hi2))
  if (level(a, b) && level(c, d)) {
    return Math.abs(a.y - c.y) < GLUE_GAP && run(a.x, b.x, c.x, d.x) > GLUE_RUN
  }
  if (upright(a, b) && upright(c, d)) {
    return Math.abs(a.x - c.x) < GLUE_GAP && run(a.y, b.y, c.y, d.y) > GLUE_RUN
  }
  return false
}

/**
 * Each obstacle's band (EARS-828) on the scene plane: a box per band cell, and
 * the obstacle's own cell, whose wood closes up to the road through it.
 */
function bandBoxes(grid: SceneGrid, layout: WorldLayout): BandBox[] {
  const out: BandBox[] = []
  for (const [obstacle, cells] of Object.entries(layout.bands)) {
    const own = layout.objects[obstacle]
    if (!own || cells.length === 0) continue
    const region = own.region
    // The band is the obstacle's line across its region: a column when its
    // cells share the obstacle's x, a row otherwise. A region's spread puts
    // its outer cells' edges far from the obstacle's line (an unused line is
    // interpolated out to the region edge), so the wood stands on a strip
    // along that line, BAND_HALF either side, as long as each band cell.
    const line = gridToScene(grid, own)
    const column = cells.every((c) => c.x === own.x)
    const strip = (c: Cell): SceneBox => {
      const box = cellBox(grid, c)
      return column
        ? { ...box, left: line.x - BAND_HALF, right: line.x + BAND_HALF }
        : { ...box, top: line.y - BAND_HALF - 60, bottom: line.y + BAND_HALF - 60 }
    }
    for (const c of cells) {
      out.push({ obstacle, region, box: strip(c), cell: cellBox(grid, c), gate: false })
    }
    out.push({ obstacle, region, box: strip(own), cell: cellBox(grid, own), gate: true })
  }
  return out
}

/**
 * Half the width of a band's strip of forest: three or four trees deep, so the
 * band reads as a wall across its region even from the lowest zoom (0.3).
 */
const BAND_HALF = 320

const segmentHitsBox = (
  a: { x: number; y: number },
  b: { x: number; y: number },
  box: SceneBox,
  pad: number,
) =>
  Math.max(a.x, b.x) > box.left - pad &&
  Math.min(a.x, b.x) < box.right + pad &&
  Math.max(a.y, b.y) > box.top - pad &&
  Math.min(a.y, b.y) < box.bottom + pad

/** The point of a polyline nearest `p`. */
function nearestOn(
  p: { x: number; y: number },
  line: ReadonlyArray<{ x: number; y: number }>,
): { x: number; y: number } {
  if (line.length === 1) return line[0]
  let best = line[0]
  let dist = Infinity
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = dx * dx + dy * dy
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
    const q = { x: a.x + t * dx, y: a.y + t * dy }
    const d = Math.hypot(p.x - q.x, p.y - q.y)
    if (d < dist) {
      dist = d
      best = q
    }
  }
  return best
}

/**
 * A road region's streets (EARS-828, #670): a street in front of each row of
 * its places that are not stops, kept off the region's bands, each joined on
 * its own to the road's stretch before the region's first obstacle — so a
 * street place is never behind a lock, and a row on the far side of the road
 * never sends a lane across it (#699: every grid line has its fixed place, so
 * rows may lie on both sides of the road). A region whose every place is a
 * stop has no street: its places stand on the road.
 */
export function branchStreets(input: BranchInput): SceneStreet[] {
  const out: SceneStreet[] = []
  const rows = [...new Set(input.loose.map((a) => a.y))].sort((a, b) => a - b)
  for (const y of rows) {
    out.push(...branchRow({ ...input, loose: input.loose.filter((a) => a.y === y) }, out))
  }
  return out
}

interface BranchInput {
  region: SceneRegion
  /** The places that are not stops: their anchors and their yards' half-widths. */
  loose: Array<{ x: number; y: number; yard?: number }>
  lane: { left: number; right: number }
  streetY: (rowY: number) => number
  /** The road's points up to (not including) the region's first obstacle. */
  road: Array<{ x: number; y: number }>
  bands: SceneBox[]
  /** The region's objects: a joining street keeps off them where it can. */
  objects: SceneBox[]
  /**
   * The region's stops' drives, built first: the join keeps off them, or ends
   * on the foot of one that meets the road before the first obstacle (`joins`)
   * where it would otherwise run beside one or across an object.
   */
  drives?: Array<{
    legs: ReadonlyArray<readonly [{ x: number; y: number }, { x: number; y: number }]>
    joins: boolean
  }>
}

/** The box a segment spans. */
const boxOf = (a: { x: number; y: number }, b: { x: number; y: number }): SceneBox => ({
  left: Math.min(a.x, b.x),
  right: Math.max(a.x, b.x),
  top: Math.min(a.y, b.y),
  bottom: Math.max(a.y, b.y),
})

/** One row's street and its join to the road, off the streets laid before it (`earlier`). */
function branchRow(input: BranchInput, earlier: readonly SceneStreet[]): SceneStreet[] {
  const { region, loose, lane, streetY, bands, objects } = input
  const drives = input.drives ?? []
  if (loose.length === 0) return []
  const box = regionBox(region)
  const first = input.road.findIndex((p) => insideBox(p, box))
  // Where the road has not reached the region before its first obstacle, it
  // meets the street at the obstacle's near side: the last point before it.
  const stretch = first >= 0 ? input.road.slice(first) : input.road.slice(-1)
  const xs = loose.map((a) => a.x)
  const rowCount = new Set(loose.map((a) => a.y)).size
  // A street ends at its outermost place (no stub into the grass, which reads
  // as a road to nowhere); only the lane joining several rows runs further left.
  // An end the lane or the join may leave from passes beyond the outer
  // columns' yards, where people stand; the ends nothing leaves from are
  // trimmed back to `STREET_STUB` once the join is chosen.
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const yardAt = (x: number) =>
    Math.max(0, ...loose.filter((a) => a.x === x).map((a) => a.yard ?? 0)) + STREET_EDGE + 33
  let left = minX - Math.max(STREET_STUB, yardAt(minX), rowCount > 1 ? lane.left : 0)
  let right = maxX + Math.max(STREET_STUB, Math.min(lane.right, yardAt(maxX)))
  // Off the bands: a band right of the places ends the streets before it, one left of them starts them after it.
  const keep = STREET_EDGE + 2
  for (const b of bands) {
    if (b.left >= Math.max(...xs)) right = Math.min(right, b.left - keep)
    if (b.right <= Math.min(...xs)) left = Math.max(left, b.right + keep)
  }
  const rows = [...new Set(loose.map((a) => a.y))].sort((a, b) => a - b).map(streetY)
  const out: SceneStreet[] = []
  const street = (from: { x: number; y: number }, to: { x: number; y: number }) =>
    out.push({ region: region.id, from, to, later: region.later, minor: 'street' })
  for (const y of rows) street({ x: left, y }, { x: right, y })
  if (rows.length > 1) street({ x: left, y: rows[0] }, { x: left, y: rows[rows.length - 1] })
  /** Trims every row street's end that nothing leaves from (`used`) back to its outer place. */
  const trim = (used?: { x: number; y: number }) => {
    for (const st of out.slice(0, rows.length)) {
      if (st.to !== used) st.to = { x: Math.min(st.to.x, maxX + STREET_STUB), y: st.to.y }
      if (rows.length === 1 && st.from !== used) {
        st.from = { x: Math.max(st.from.x, minX - STREET_STUB), y: st.from.y }
      }
    }
    return out
  }
  if (stretch.length === 0) return trim()

  // The join: from a street end to the road, straight or with one elbow. It
  // keeps off the bands (EARS-828), the objects and the drives' lanes — a join
  // beside a drive reads as a branch road glued to it (the re-review of #681).
  // Where every way to the road meets one of those, it ends on the foot of a
  // drive instead: one shared lane up to the road, not two side by side.
  type P = { x: number; y: number }
  const ends = out.flatMap((s) => [s.from, s.to])
  const cost = (legs: Array<[P, P]>, skip?: number) =>
    legs.reduce(
      (sum, [p, q]) =>
        sum +
        100 * bands.filter((b) => segmentHitsBox(p, q, b, 0)).length +
        10 * objects.filter((o) => segmentHitsBox(p, q, o, 0)).length +
        drives.filter(
          (d, i) => i !== skip && d.legs.some(([c, e]) => segmentHitsBox(p, q, laneZone(c, e), 0)),
        ).length +
        // Across the road: a join meets the road, it never crosses it.
        100 *
          stretch
            .slice(1)
            .filter(
              (r, j) =>
                segmentHitsBox(p, q, boxOf(stretch[j], r), 0) &&
                distanceToSegment(q, stretch[j], r) > 0.5 &&
                distanceToSegment(p, stretch[j], r) > 0.5,
            ).length +
        // Along a drive, the one it ends on included: two lanes side by side.
        drives.filter((d) => d.legs.some(([c, e]) => lanesGlued([p, q], [c, e]))).length +
        // Beside a street (not on it — a leg on a street just runs it on).
        [...earlier, ...out].filter(
          (st) =>
            lanesGlued([p, q], [st.from, st.to]) &&
            !(
              (Math.abs(p.y - q.y) < 0.5 && Math.abs(st.from.y - p.y) < 0.5) ||
              (Math.abs(p.x - q.x) < 0.5 && Math.abs(st.from.x - p.x) < 0.5)
            ),
        ).length,
      0,
    )
  const length = (legs: Array<[P, P]>) =>
    legs.reduce((sum, [p, q]) => sum + Math.abs(q.x - p.x) + Math.abs(q.y - p.y), 0)
  /** Straight when it can be, else each elbow: every way from `from` to `to`. */
  const ways = (from: P, to: P): Array<Array<[P, P]>> =>
    Math.abs(from.x - to.x) < 0.5 || Math.abs(from.y - to.y) < 0.5
      ? [[[from, to]]]
      : [
          [
            [from, { x: from.x, y: to.y }],
            [{ x: from.x, y: to.y }, to],
          ],
          [
            [from, { x: to.x, y: from.y }],
            [{ x: to.x, y: from.y }, to],
          ],
        ]
  type Pick = { from: P; legs: Array<[P, P]>; cost: number; length: number }
  const better = (a: Pick | undefined, b: Pick) =>
    !a || b.cost < a.cost || (b.cost === a.cost && b.length < a.length - 0.5) ? b : a
  // The road: from the nearest street end to its nearest point (ties: the first end).
  let near = { from: ends[0], to: nearestOn(ends[0], stretch), d: Infinity }
  for (const e of ends) {
    const to = nearestOn(e, stretch)
    const d = Math.hypot(e.x - to.x, e.y - to.y)
    if (d < near.d - 0.5) near = { from: e, to, d }
  }
  if (near.d < 0.5) return trim(near.from)
  let pick: Pick | undefined
  for (const legs of ways(near.from, near.to)) {
    pick = better(pick, { from: near.from, legs, cost: cost(legs), length: length(legs) })
  }
  // A drive's foot, from any street end.
  if (pick && pick.cost > 0) {
    drives.forEach((d, i) => {
      if (!d.joins || d.legs.length === 0) return
      const foot = d.legs[0][0]
      for (const e of ends) {
        for (const legs of ways(e, foot)) {
          pick = better(pick, { from: e, legs, cost: cost(legs, i), length: length(legs) })
        }
      }
    })
  }
  // No way round a band: no join (the band test then fails loudly).
  if (!pick || pick.cost >= 100) return trim()
  trim(pick.from)
  for (const [p, q] of pick.legs) {
    // A leg along a street already there is that street, run on as far as the
    // leg goes — never a second lane on top of it.
    const level = Math.abs(p.y - q.y) < 0.5
    const upright = Math.abs(p.x - q.x) < 0.5
    const along = out.find((st) => {
      const lo = (a: number, b: number) => Math.min(a, b)
      const hi = (a: number, b: number) => Math.max(a, b)
      if (level && Math.abs(st.from.y - st.to.y) < 0.5 && Math.abs(st.from.y - p.y) < 0.5)
        return lo(p.x, q.x) <= hi(st.from.x, st.to.x) && hi(p.x, q.x) >= lo(st.from.x, st.to.x)
      if (upright && Math.abs(st.from.x - st.to.x) < 0.5 && Math.abs(st.from.x - p.x) < 0.5)
        return lo(p.y, q.y) <= hi(st.from.y, st.to.y) && hi(p.y, q.y) >= lo(st.from.y, st.to.y)
      return false
    })
    if (!along) {
      street(p, q)
      continue
    }
    const k = level ? 'x' : 'y'
    const [first, last] = [along.from, along.to].sort((m, n) => m[k] - n[k])
    along.from = { ...first, [k]: Math.min(first[k], p[k], q[k]) }
    along.to = { ...last, [k]: Math.max(last[k], p[k], q[k]) }
  }
  return out
}

/** How far a road region's street runs past its outermost place (#670). */
const STREET_STUB = 70

/**
 * What the forest keeps off, from the file alone so a status change never
 * moves a tree (EARS-820): every place, conveyor and goal (their footprint does
 * not change with their state), each obstacle's road through it — the wood
 * closes up to its sides (EARS-828) — and every yard, where people stand: only bushes grow
 * there, low enough to leave a person in sight.
 */
function forestKeepOut(
  sprites: readonly SceneSprite[],
  yards: ReadonlyMap<string, Yard>,
  anchors: ReadonlyMap<string, { x: number; y: number }>,
  lying: readonly SceneBox[],
): { hard: SceneBox[]; yards: SceneBox[] } {
  const out: SceneBox[] = [...lying]
  for (const s of sprites) {
    if (s.kind === 'place' || s.kind === 'conveyor' || s.kind === 'goal') out.push(footprintOf(s))
    if (s.kind !== 'obstacle') continue
    out.push(
      s.across === 'y'
        ? { left: s.x - 60, right: s.x + 60, top: s.y - 110, bottom: s.y + 70 }
        : { left: s.x - 80, right: s.x + 80, top: s.y - 200, bottom: s.y + 50 },
    )
  }
  const low: SceneBox[] = []
  for (const [id, yard] of yards) {
    const a = anchors.get(id)
    // A crowd waiting on the road (#670) stands where no tree grows anyway.
    if (a && !yard.area)
      low.push({
        left: a.x - yard.half,
        right: a.x + yard.half,
        top: a.y,
        bottom: a.y + yard.depth,
      })
  }
  return { hard: out, yards: low }
}

/**
 * The forest of EARS-828 as the file sets it (#670): where it grows and what
 * it keeps off — a few hundred numbers, not the thousands of trees they grow
 * (`growForest`). Built from the file alone (EARS-820): whole roads, unclipped
 * streets and every object fogged or not, so the same file always grows the
 * same wood whatever the statuses and the fog.
 */
export interface SceneForest {
  /** The ground the wild wood may cover: this box less every region. */
  extent: SceneBox
  regions: SceneBox[]
  /** Each band's strip of dense wood, by obstacle. */
  bands: Array<{ obstacle: string; box: SceneBox }>
  /** Nothing grows on these: the objects, the road through each obstacle, every lying spot, the castle. */
  hard: SceneBox[]
  /** Only bushes grow on these: the yards, where people stand. */
  low: SceneBox[]
  /** Every road (whole) and street as a segment `[x1, y1, x2, y2]`: trees keep their clearance. */
  ways: Array<[number, number, number, number]>
}

function forestRecipe(
  regions: readonly SceneRegion[],
  bands: readonly BandBox[],
  roads: readonly SceneRoad[],
  streets: readonly SceneStreet[],
  keepOut: { hard: readonly SceneBox[]; yards: readonly SceneBox[] },
): SceneForest {
  // Whole pixels, rounded outward: a keep-out never shrinks.
  const round = (b: SceneBox): SceneBox => ({
    left: Math.floor(b.left),
    top: Math.floor(b.top),
    right: Math.ceil(b.right),
    bottom: Math.ceil(b.bottom),
  })
  const hard = keepOut.hard.map(round)
  for (const r of regions) {
    if (r.landmark) {
      hard.push({
        left: r.landmark.x - 270,
        right: r.landmark.x + 270,
        top: r.landmark.y - 400,
        bottom: r.landmark.y + 120,
      })
    }
  }
  const MARGIN = 900
  // Region cells may be negative (EARS-829): the wood starts at the first region.
  const extent = {
    left: Math.min(0, ...regions.map((r) => r.x)) - MARGIN,
    top: Math.min(0, ...regions.map((r) => r.y)) - MARGIN,
    right: Math.max(0, ...regions.map((r) => r.x + r.width)) + MARGIN,
    bottom: Math.max(0, ...regions.map((r) => r.y + r.height)) + MARGIN,
  }
  return {
    extent,
    regions: regions.map(regionBox),
    bands: bands.map((b) => ({ obstacle: b.obstacle, box: round(b.box) })),
    hard,
    low: keepOut.yards.map(round),
    ways: wayLines(roads, streets).map(
      ([a, b]) =>
        [Math.round(a.x), Math.round(a.y), Math.round(b.x), Math.round(b.y)] as [
          number,
          number,
          number,
          number,
        ],
    ),
  }
}

/** The wild wood's planting step: a tree is ~190 px wide, so neighbours overlap into one wood. */
const FOREST_STEP = { x: 118, y: 84 }
/** A band tree that does not fit at its size beside a road grows at these scales before it is a bush. */
const BAND_SMALL_TREES = [0.6, 0.45] as const
/** A band's planting step: denser still, so its trees stand shoulder to shoulder. */
const BAND_STEP = { x: 84, y: 60 }

/** Boxes bucketed on a coarse grid, so a lookup reads only its neighbourhood. */
class Buckets<T> {
  private readonly cells = new Map<string, T[]>()
  constructor(private readonly size = 512) {}
  add(box: SceneBox, item: T) {
    const s = this.size
    for (let y = Math.floor(box.top / s); y <= Math.floor(box.bottom / s); y += 1) {
      for (let x = Math.floor(box.left / s); x <= Math.floor(box.right / s); x += 1) {
        const key = `${x},${y}`
        const cell = this.cells.get(key)
        if (cell) cell.push(item)
        else this.cells.set(key, [item])
      }
    }
  }
  near(box: SceneBox): Set<T> {
    const s = this.size
    const out = new Set<T>()
    for (let y = Math.floor(box.top / s); y <= Math.floor(box.bottom / s); y += 1) {
      for (let x = Math.floor(box.left / s); x <= Math.floor(box.right / s); x += 1) {
        for (const item of this.cells.get(`${x},${y}`) ?? []) out.add(item)
      }
    }
    return out
  }
}

/**
 * The impassable forest of EARS-828 (#670), every tree of it, whatever the
 * fog: dense trees on every band (shoulder to shoulder, from one region edge
 * to the other, closing up to the road through the obstacle) and trees and
 * bushes on all the ground between regions, each kept off every road and
 * street by its clearance and off the objects. Deterministic: the same recipe
 * grows the same wood. `growForest` clips it to the revealed ground.
 */
export function plantForest(forest: SceneForest): SceneScenery[] {
  const hard = new Buckets<SceneBox>()
  for (const b of forest.hard) hard.add(b, b)
  const low = new Buckets<SceneBox>()
  for (const b of forest.low) low.add(b, b)
  const ways = new Buckets<SceneForest['ways'][number]>()
  const reachMax = ROAD_CLEARANCE + 40 * 1.25 + 120
  for (const w of forest.ways) {
    ways.add(
      {
        left: Math.min(w[0], w[2]) - reachMax,
        right: Math.max(w[0], w[2]) + reachMax,
        top: Math.min(w[1], w[3]) - reachMax,
        bottom: Math.max(w[1], w[3]) + reachMax,
      },
      w,
    )
  }
  const fits = (it: SceneScenery) => {
    const box = sceneryBox(it)
    for (const b of hard.near(box)) if (boxesOverlap(b, box)) return false
    // A band's wood closes in on its road up to the road's edge (the owner's
    // ruling, #670): its drawing's outline keeps off the road, nothing more.
    // The wild wood keeps the road's whole clearance.
    const k = it.scale
    const probes = it.band
      ? it.kind === 'tree'
        ? [
            [0, 15],
            [-80, -90],
            [80, -90],
            [-60, -150],
            [60, -150],
            [0, -170],
            [-60, -40],
            [60, -40],
          ].map(([dx, dy]) => ({ x: it.x + dx * k, y: it.y + dy * k }))
        : [
            [0, 15],
            [-65, -25],
            [65, -25],
            [0, -55],
          ].map(([dx, dy]) => ({ x: it.x + dx * k, y: it.y + dy * k }))
      : [
          { x: it.x, y: it.y + 20 * k },
          { x: it.x, y: it.y - (it.kind === 'tree' ? 90 : 25) * k },
        ]
    // The road, its edge and a hand's breadth.
    const reach = it.band ? ROAD_HALF + 14 : ROAD_CLEARANCE + (it.kind === 'tree' ? 40 : 30) * k
    for (const w of ways.near(box)) {
      const a = { x: w[0], y: w[1] }
      const b = { x: w[2], y: w[3] }
      if (probes.some((p) => distanceToSegment(p, a, b) < reach)) return false
    }
    return true
  }
  /** Plants one tree (or, where a tree does not fit, a bush) at a lattice point. */
  const plant = (gx: number, gy: number, salt: number, band: string | undefined) => {
    const at = {
      x: Math.round(gx + (hash(gx, gy, salt) - 0.5) * (band ? 36 : 50)),
      y: Math.round(gy + (hash(gx, gy, salt + 1) - 0.5) * (band ? 28 : 40)),
    }
    const pick = hash(gx, gy, salt + 3)
    const item: SceneScenery = {
      // A band is a wall of trees; the wild wood mixes in bushes.
      kind: !band && hash(gx, gy, salt + 2) < 0.28 ? 'bush' : 'tree',
      tone: pick < 0.12 ? 2 : pick < 0.55 ? 1 : 0,
      ...at,
      scale: Math.round((0.95 + hash(gx, gy, salt + 4) * 0.3) * 100) / 100,
      ...(band ? { band } : { wild: true }),
    }
    // On a yard a tree would hide the people standing there: a bush instead.
    if (item.kind === 'tree') {
      const box = sceneryBox(item)
      for (const b of low.near(box)) {
        if (boxesOverlap(b, box)) {
          item.kind = 'bush'
          break
        }
      }
    }
    // Where a tree does not fit (a road's or an obstacle's edge), a smaller
    // band tree or else a bush may: the wood closes right up to them. A band
    // south of a west–east road keeps trees, not a bush hedge, so it reads as
    // wood from the lowest zoom (the re-review of #681): their crowns, smaller,
    // stay off the road.
    if (!fits(item)) {
      if (item.kind === 'bush') return undefined
      const scale = item.scale
      if (band) {
        for (const small of BAND_SMALL_TREES) {
          item.scale = small
          if (fits(item)) return item
        }
        item.scale = scale
      }
      item.kind = 'bush'
      if (!fits(item)) return undefined
    }
    return item
  }

  const out: SceneScenery[] = []
  const { extent } = forest
  // The bands: their own, denser lattice, once per point however many band
  // cells share it.
  const seen = new Set<string>()
  for (const { obstacle, box } of forest.bands) {
    const y0 = Math.ceil(box.top / BAND_STEP.y) * BAND_STEP.y
    for (let gy = y0; gy <= box.bottom; gy += BAND_STEP.y) {
      const row = Math.round(gy / BAND_STEP.y)
      const shift = row % 2 === 0 ? 0 : BAND_STEP.x / 2
      const x0 = Math.ceil((box.left - shift) / BAND_STEP.x) * BAND_STEP.x + shift
      for (let gx = x0; gx <= box.right; gx += BAND_STEP.x) {
        const key = `${gx},${gy}`
        if (seen.has(key)) continue
        seen.add(key)
        const item = plant(gx, gy, 22, obstacle)
        if (item) out.push(item)
      }
    }
  }
  const inBand = (p: { x: number; y: number }) => forest.bands.some((b) => insideBox(p, b.box))
  let row = 0
  for (let gy = extent.top; gy <= extent.bottom; gy += FOREST_STEP.y, row += 1) {
    const shift = row % 2 === 0 ? 0 : FOREST_STEP.x / 2
    for (let gx = extent.left + shift; gx <= extent.right; gx += FOREST_STEP.x) {
      const p = { x: gx, y: gy }
      if (forest.regions.some((r) => insideBox(p, r)) || inBand(p)) continue
      const item = plant(gx, gy, 12, undefined)
      if (item && !forest.regions.some((r) => insideBox(item, r))) out.push(item)
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

/**
 * The forest on the revealed ground (EARS-835, #671/#670): `plantForest`'s
 * trees whose whole box lies on revealed cells (`standsOnRevealed`), exactly;
 * nothing of a tree over the fog.
 */
export function growForest(
  forest: SceneForest,
  revealed: readonly SceneRevealedCell[],
  planted: readonly SceneScenery[] = plantForest(forest),
): SceneScenery[] {
  const cells = new Buckets<SceneBox>()
  for (const { box } of revealed) cells.add(box, box)
  return planted.filter((t) => standsOnRevealed(revealed, sceneryBox(t), (b) => cells.near(b)))
}

function boundsOf(points: ReadonlyArray<{ x: number; y: number }>) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

export interface SceneBox {
  left: number
  right: number
  top: number
  bottom: number
}

/** The ground a sprite and its tag take: scenery keeps off it. */
export function footprintOf(s: Pick<SceneSprite, 'x' | 'y' | 'width' | 'kind'>): SceneBox {
  const small =
    s.kind === 'key' ||
    s.kind === 'chair' ||
    s.kind === 'part' ||
    s.kind === 'character' ||
    s.kind === 'pile'
  const half = small ? s.width / 2 + 30 : Math.max(s.width / 2, 150) + 30
  const tall = small ? 120 : OBJECT_HEIGHT + 30
  return { left: s.x - half, right: s.x + half, top: s.y - tall, bottom: s.y + 70 }
}

/** A tree's or bush's own box around its foot. */
export function sceneryBox(s: Pick<SceneScenery, 'kind' | 'x' | 'y' | 'scale'>): SceneBox {
  const w = (s.kind === 'tree' ? 95 : 70) * s.scale
  const h = (s.kind === 'tree' ? 175 : 60) * s.scale
  return { left: s.x - w, right: s.x + w, top: s.y - h, bottom: s.y + 40 * s.scale }
}

export function boxesOverlap(a: SceneBox, b: SceneBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

/** Distance from a point to a segment. */
export function distanceToSegment(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Clear ground on each side of a road's or street's middle line. */
export const ROAD_CLEARANCE = 80

/** Roads and streets as straight segments (a road cell to the next). */
export function wayLines(
  roads: readonly SceneRoad[],
  streets: readonly SceneStreet[],
): Array<[{ x: number; y: number }, { x: number; y: number }]> {
  const lines: Array<[{ x: number; y: number }, { x: number; y: number }]> = streets.map((s) => [
    s.from,
    s.to,
  ])
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i += 1) lines.push([road.points[i - 1], road.points[i]])
  }
  return lines
}

/**
 * Trees and bushes on the free ground between places (the design's scenery): a
 * jittered grid over the whole world, kept off every drawn object and its tag,
 * every road and street, the region plates and the capital's castle, and out
 * of the fog. Deterministic — the same file always grows the same wood.
 */
export function growScenery(
  regions: readonly SceneRegion[],
  roads: readonly SceneRoad[],
  streets: readonly SceneStreet[],
  sprites: readonly SceneSprite[],
  width: number,
  height: number,
  revealed: readonly SceneRevealedCell[],
): SceneScenery[] {
  const blocked: SceneBox[] = sprites.map(footprintOf)
  for (const r of regions) {
    // Every plate, revealed or not, so trees never move with the fog.
    blocked.push(plateBox(r.plate))
    if (r.landmark) {
      blocked.push({
        left: r.landmark.x - 270,
        right: r.landmark.x + 270,
        top: r.landmark.y - 400,
        bottom: r.landmark.y + 120,
      })
    }
  }
  const lines = wayLines(roads, streets)
  const STEP = 200
  const MARGIN = 900
  const out: SceneScenery[] = []
  for (let gy = -MARGIN; gy <= height + MARGIN; gy += STEP) {
    for (let gx = -MARGIN; gx <= width + MARGIN; gx += STEP) {
      if (hash(gx, gy, 1) > 0.6) continue
      const pick = hash(gx, gy, 5)
      const item: SceneScenery = {
        kind: hash(gx, gy, 4) < 0.3 ? 'bush' : 'tree',
        tone: pick < 0.15 ? 2 : pick < 0.55 ? 1 : 0,
        x: Math.round(gx + (hash(gx, gy, 2) - 0.5) * 150),
        y: Math.round(gy + (hash(gx, gy, 3) - 0.5) * 150),
        scale: Math.round((0.85 + hash(gx, gy, 6) * 0.4) * 100) / 100,
      }
      const { x, y } = item
      const box = sceneryBox(item)
      // EARS-835: the whole tree stands on revealed ground, nothing of it over the fog.
      if (!standsOnRevealed(revealed, box)) continue
      if (blocked.some((b) => boxesOverlap(b, box))) continue
      // Neither the trunk nor the crown on a road.
      const probes = [
        { x, y: y + 20 * item.scale },
        { x, y: y - (item.kind === 'tree' ? 90 : 25) * item.scale },
      ]
      const reach = ROAD_CLEARANCE + (item.kind === 'tree' ? 40 : 30) * item.scale
      if (probes.some((p) => lines.some(([a, b]) => distanceToSegment(p, a, b) < reach))) continue
      out.push(item)
    }
  }
  // Painted back to front, like everything else.
  return out.sort((a, b) => a.y - b.y || a.x - b.x)
}

/** How far in from a region's edge its trees grow freely: its edge strip, the pad round its grid. */
export const SCENERY_EDGE = REGION_PAD
/** How far the capital's wood keeps off its town's block (streets, castle, buildings). */
const CAPITAL_CLEARING = 120
/** The share of the interior's lattice points that may grow a tree outside the capital. */
const INTERIOR_TREES = 0.2
/** How far an interior tree keeps off an object's footprint, and off a road's or street's middle line. */
const INTERIOR_CLEAR = { object: 60, way: 170 }

/**
 * Which of `growScenery`'s trees stand inside a region (#713): a region reads as
 * a settled clearing, its trees along its edges, where it meets the wild wood
 * between regions. On a region's edge strip (`SCENERY_EDGE`) trees grow as
 * `growScenery` plants them — in the capital never on its built area (its
 * streets, its castle and its places). Further in, the capital grows none, and
 * any other region only a sparse few (`INTERIOR_TREES` of the lattice), each
 * well clear of every object and way (`INTERIOR_CLEAR`). Never on a band, which
 * carries its own forest. A pure function of the scene's file-derived inputs,
 * so the same file always keeps the same trees.
 */
function keepRegionScenery(
  trees: readonly SceneScenery[],
  regions: readonly SceneRegion[],
  bands: readonly BandBox[],
  streets: readonly SceneStreet[],
  roads: readonly SceneRoad[],
  sprites: readonly SceneSprite[],
): SceneScenery[] {
  const capital = regions.find((r) => r.capital)
  const capitalBox = capital ? regionBox(capital) : undefined
  const built: SceneBox | undefined =
    capital?.landmark && capitalBox
      ? grow(
          [
            shift(CASTLE_BOX, capital.landmark.x, capital.landmark.y),
            plateBox(capital.plate),
            ...streets
              .filter((st) => st.region === capital.id)
              .map((st) => ({
                left: Math.min(st.from.x, st.to.x),
                right: Math.max(st.from.x, st.to.x),
                top: Math.min(st.from.y, st.to.y),
                bottom: Math.max(st.from.y, st.to.y),
              })),
            ...sprites
              .filter((s) => s.kind === 'place' || s.kind === 'conveyor')
              .filter((s) => insideBox(s, capitalBox))
              .map(footprintOf),
          ].reduce((a, b) => ({
            left: Math.min(a.left, b.left),
            right: Math.max(a.right, b.right),
            top: Math.min(a.top, b.top),
            bottom: Math.max(a.bottom, b.bottom),
          })),
          STREET_EDGE,
        )
      : undefined
  // The objects only — they stand where the file puts them, so no status moves a tree.
  const objects = sprites
    .filter((s) => ['place', 'conveyor', 'obstacle', 'goal'].includes(s.kind))
    .map((s) => grow(footprintOf(s), INTERIOR_CLEAR.object))
  const ways = wayLines(roads, streets)
  const depthIn = (p: { x: number; y: number }, b: SceneBox) =>
    Math.min(p.x - b.left, b.right - p.x, p.y - b.top, b.bottom - p.y)
  return trees.filter((t) => {
    const region = regions.find((r) => insideBox(t, regionBox(r)))
    if (!region || bands.some((b) => insideBox(t, b.box))) return false
    const box = sceneryBox(t)
    // The capital is a clearing round its town (#719): its wood grows up to
    // the town's block, kept a street's width clear of it.
    if (region.capital && built) return !boxesOverlap(box, grow(built, CAPITAL_CLEARING))
    if (depthIn(t, regionBox(region)) < SCENERY_EDGE) return true
    if (region.capital) return false
    return (
      hash(t.x, t.y, 9) < INTERIOR_TREES &&
      !objects.some((b) => boxesOverlap(b, box)) &&
      !ways.some(([a, b]) => distanceToSegment(t, a, b) <= INTERIOR_CLEAR.way)
    )
  })
}

/**
 * The ONE revealed-ground clip of the scene model (#671, EARS-835): whether a
 * point lies on one of the revealed cells' boxes (`SceneModel.revealed`). Every
 * drawer that puts something on the ground — sprites, plates, streets, trees,
 * and #670's forest and obstacle drawings — clips itself with this or
 * `standsOnRevealed`: the fog lies below them all and hides nothing.
 */
export function onRevealedGround(
  revealed: readonly SceneRevealedCell[],
  x: number,
  y: number,
): boolean {
  return revealed.some(
    ({ box }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
  )
}

/** The ground a region's name plate takes around its foot. */
export function plateBox(plate: { x: number; y: number }): SceneBox {
  return { left: plate.x - 200, right: plate.x + 200, top: plate.y - 40, bottom: plate.y + 90 }
}

/**
 * Whether a sprite's whole drawing stands on revealed ground: its body
 * (`spriteBox`) and, when it has one, its name tag (`tagBox`).
 */
export function spriteOnRevealed(
  revealed: readonly SceneRevealedCell[],
  s: Pick<SceneSprite, 'x' | 'y' | 'width' | 'kind' | 'art' | 'label' | 'labelY'> & {
    rotation?: number
  },
): boolean {
  if (!standsOnRevealed(revealed, spriteBox(s))) return false
  return !s.label || standsOnRevealed(revealed, tagBox(s.label, s.x, s.labelY ?? s.y + 10))
}

/**
 * Whether the scene draws a sprite on this revealed ground (EARS-835, #684).
 * Most sprites need their whole drawing on revealed ground (`spriteOnRevealed`).
 * An obstacle or a goal needs only its body there: the lock is visible as soon
 * as the road reaches it (EARS-841, «Terms») and a goal always shows on its
 * patch (EARS-834), so their name tag or plate may run over the fog's soft
 * edge — it never hides them. (The object's own cell being revealed is checked
 * by the caller.)
 */
export function drawnOnRevealed(
  revealed: readonly SceneRevealedCell[],
  s: Pick<SceneSprite, 'x' | 'y' | 'width' | 'kind' | 'art' | 'label' | 'labelY'> & {
    rotation?: number
  },
): boolean {
  if (s.kind === 'obstacle' || s.kind === 'goal') return standsOnRevealed(revealed, spriteBox(s))
  return spriteOnRevealed(revealed, s)
}
/**
 * Revealed boxes closer than this are one ground: neighbouring cells can leave
 * a sub-pixel seam (rows lean on different regions), which the fog painter
 * closes with a texel over each side.
 */
const REVEALED_SEAM = 1

/**
 * Whether the WHOLE box lies on revealed ground — exactly, not at sampled
 * points: a fogged cell or strip narrower than the box would hide between
 * samples (#693). The revealed boxes touching it cut the box into a grid of
 * strips; their union covers the box iff it covers every strip edge and every
 * strip's middle. `near` narrows the revealed boxes to those around the box.
 */
export function standsOnRevealed(
  revealed: readonly SceneRevealedCell[],
  b: SceneBox,
  near: (b: SceneBox) => Iterable<SceneBox> = () => revealed.map((r) => r.box),
): boolean {
  const e = REVEALED_SEAM
  const touching: SceneBox[] = []
  for (const r of near({
    left: b.left - e,
    right: b.right + e,
    top: b.top - e,
    bottom: b.bottom + e,
  })) {
    if (
      r.left - e <= b.right &&
      r.right + e >= b.left &&
      r.top - e <= b.bottom &&
      r.bottom + e >= b.top
    ) {
      touching.push({ left: r.left - e, right: r.right + e, top: r.top - e, bottom: r.bottom + e })
    }
  }
  const cuts = (lo: number, hi: number, edges: number[]) => {
    const at = [lo, hi, ...edges.filter((v) => v > lo && v < hi)].sort((p, q) => p - q)
    return at.flatMap((v, i) => (i === 0 ? [v] : [(at[i - 1] + v) / 2, v]))
  }
  const xs = cuts(
    b.left,
    b.right,
    touching.flatMap((r) => [r.left, r.right]),
  )
  const ys = cuts(
    b.top,
    b.bottom,
    touching.flatMap((r) => [r.top, r.bottom]),
  )
  return xs.every((x) =>
    ys.every((y) =>
      touching.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom),
    ),
  )
}

/**
 * EARS-835: the streets cut to revealed ground. A street is level or upright,
 * the cells' boxes are upright rectangles: each street keeps the stretches of
 * it that lie inside the union of the boxes, exactly.
 */
export function clipStreets(
  streets: readonly SceneStreet[],
  revealed: readonly SceneRevealedCell[],
): SceneStreet[] {
  const out: SceneStreet[] = []
  for (const street of streets) {
    const level = street.from.y === street.to.y
    const at = level ? street.from.y : street.from.x
    const lo = level ? Math.min(street.from.x, street.to.x) : Math.min(street.from.y, street.to.y)
    const hi = level ? Math.max(street.from.x, street.to.x) : Math.max(street.from.y, street.to.y)
    // The stretches of the line the boxes cover, merged.
    const spans = revealed
      .map(({ box }) =>
        level
          ? at >= box.top && at <= box.bottom
            ? ([box.left, box.right] as const)
            : null
          : at >= box.left && at <= box.right
            ? ([box.top, box.bottom] as const)
            : null,
      )
      .filter((s): s is readonly [number, number] => s !== null)
      .map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)] as [number, number])
      .filter(([a, b]) => b > a)
      .sort((p, q) => p[0] - q[0])
    const merged: Array<[number, number]> = []
    for (const span of spans) {
      const last = merged[merged.length - 1]
      if (last && span[0] <= last[1] + 0.5) last[1] = Math.max(last[1], span[1])
      else merged.push([...span])
    }
    for (const [a, b] of merged) {
      out.push({
        ...street,
        from: level ? { x: a, y: at } : { x: at, y: a },
        to: level ? { x: b, y: at } : { x: at, y: b },
      })
    }
  }
  return out
}

/**
 * The number on «Что мешает» (EARS-881): the length of the problems list
 * (`worldProblems`, slice 6d) — one definition for the number and the rows.
 */
export function problemCount(world: World, statuses: CurrentStatuses, now: Date): number {
  return worldProblems(world, statuses, now).length
}

// ── characters (slice 6b, #641) ──────────────────────────────────────────────

/** What `buildScene` hands its sprite list: a sprite before its art is resolved. */
type SpriteInput = Omit<SceneSprite, 'depth' | 'src' | 'placeholder' | 'cell' | 'look' | 'art'> & {
  meaning: Meaning | null
  look?: SceneLook
  /** Draw order when it is not the screen row (a piece spilled in front of its person). */
  depth?: number
}

/** A look's standing width, at the design's scale (`round3/_src/scene.mjs`). */
const STAND_WIDTH: Record<Look, number> = { a: 76, b: 78, doctor: 64 }
/** Sheet B's own kneeling and carrying figures (look A), at the design's scale. */
const SHEET_B_ACTION_WIDTH: Readonly<Record<string, number>> = { 'a/kneel': 100, 'a/carry': 90 }
/** The pose whose art draws an action (a buried person's art is chosen by the pile's material). */
const ART_POSE: Record<Exclude<CharacterAction, 'buried'>, Pose> = {
  asleep: 'asleep',
  kneel: 'kneel',
  carry: 'carry',
  wait: 'wait',
  stand: 'stand',
}

/**
 * EARS-855: what spills off a buried person's pile, one more piece of the
 * material for each work over the threshold past the first (the buried art
 * itself shows the first), with its width; parts in this order.
 */
const SPILL_PARTS: ReadonlyArray<readonly [ConveyorPart | 'crate', number]> = [
  ['gear', 24],
  ['panel-2', 46],
  ['crate', 40],
  ['roller-2', 28],
  ['screws', 28],
  ['panel-gear', 46],
  ['roller-1', 34],
  ['crossbar-2', 46],
]
const SPILL_PAPER_WIDTH = 26
/** Pieces per work over the threshold, the most that spill, and their spacing outwards. */
const SPILL_PER_WORK = 3
const SPILL_MAX = 18
const SPILL_STEP = 18

/** A cut sprite's size in its sheet's pixels (`art-sizes.json`, written by `pnpm world:cut`). */
function cutSize(meaning: Meaning): readonly [number, number] | undefined {
  const name = spriteNameOf(meaning)
  const size = name ? (ART_SIZES as Record<string, number[]>)[name] : undefined
  return size ? [size[0], size[1]] : undefined
}

/**
 * The art's height over its width, per meaning (`meaningKey`), so the scene
 * knows the box a sprite covers without loading it. Read from the cut itself
 * (`art-sizes.json`), so a re-cut sheet resizes the scene with it.
 */
export const ART_ASPECT: Readonly<Record<string, number>> = Object.fromEntries(
  SPRITES.flatMap(({ meaning }) => {
    const size = cutSize(meaning)
    return size ? [[meaningKey(meaning), size[1] / size[0]]] : []
  }),
)

/**
 * The poses of the second sheet (#636) are drawn at their own sheet's scale:
 * a look's figures on 2a/2d take the scale that stands its waiting figure as
 * tall as its standing one (sheet B), and the buried figures of 2c one fixed
 * scale, measured by eye so their heads match sheet B's (2026-12-10).
 */
const BURIED_SCALE = 0.33

/** A character's display width for a pose of its look's art (EARS-852: always at full size). */
export function figureWidth(look: Look, pose: Pose): number {
  if (pose === 'stand' || pose === 'walk') return STAND_WIDTH[look]
  const sheetB = SHEET_B_ACTION_WIDTH[`${look}/${pose}`]
  if (sheetB) return sheetB
  const size = cutSize({ kind: 'character', look, pose })
  if (!size) return STAND_WIDTH[look]
  if (pose === 'buried-parts' || pose === 'buried-papers') return Math.round(size[0] * BURIED_SCALE)
  const wait = cutSize({ kind: 'character', look, pose: 'wait' })
  const stand = STAND_WIDTH[look] * (ART_ASPECT[`character/${look}/stand`] ?? 1)
  return Math.round((size[0] * stand) / (wait?.[1] ?? size[1]))
}

/**
 * How much taller than its footprint (`BUILDING_ASPECT`) a building's art may
 * stand: the code-drawn buildings it replaces rose this far with their roofs
 * and chimneys, so the art keeps their size on the map.
 */
export const BUILDING_RISE = 1.2

/**
 * A building's display width: the kind's width, narrowed only where its art
 * would rise more than `BUILDING_RISE` over the footprint (the tall factory).
 */
export function placeWidth(meaning: Meaning, footprint: number): number {
  const aspect = ART_ASPECT[meaningKey(meaning)]
  if (!aspect) return footprint
  return Math.round(Math.min(footprint, (footprint * BUILDING_ASPECT * BUILDING_RISE) / aspect))
}

/**
 * An obstacle's display width: its art at the scale its kind's sheet-B art is
 * drawn at (`OBSTACLE_WIDTH`) — the closed fence's gate, the open fortress —
 * so the second sheet's open gate and guarded fortress stand at the same
 * scale. A barrier keeps its width in both states.
 */
export function obstacleWidth(kind: Obstacle, state: 'open' | 'closed'): number {
  const width = OBSTACLE_WIDTH[kind] ?? 220
  if (kind === 'barrier') return width
  const reference = cutSize({
    kind: 'obstacle',
    obstacle: kind,
    state: kind === 'fence' ? 'closed' : 'open',
  })
  const own = cutSize({ kind: 'obstacle', obstacle: kind, state })
  if (!reference || !own) return width
  // The fence's open gate (2c) is one gate of the locked fence (sheet B): as
  // tall as it. The guarded fortress (2c) is the open one with its guards: as wide.
  if (kind === 'fence') return Math.round((own[0] * width * reference[1]) / reference[0] / own[1])
  return Math.round((own[0] * width) / reference[0])
}

/**
 * The box a drawn sprite covers on the scene plane: a cut sprite stands on its
 * bottom-centre, a turned one is placed by its centre.
 */
export function spriteBox(
  s: Pick<SceneSprite, 'x' | 'y' | 'width' | 'kind' | 'art'> & { rotation?: number },
): SceneBox {
  const h = s.width * (ART_ASPECT[s.art] ?? 1)
  if (!s.rotation) {
    return { left: s.x - s.width / 2, right: s.x + s.width / 2, top: s.y - h, bottom: s.y }
  }
  const turn = (Math.abs(s.rotation) * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))]
  const hx = (s.width * cos + h * sin) / 2
  const hy = (s.width * sin + h * cos) / 2
  return { left: s.x - hx, right: s.x + hx, top: s.y - hy, bottom: s.y + hy }
}

/** About how wide a name tag of this text is (19 px heavy lettering, padding, ring). */
function tagWidth(text: string): number {
  return Math.min(270, text.length * 10.5) + 28
}

/**
 * The box a name tag hanging at (x, y) covers (`.ntag`: the cream pill with its
 * white ring — 19 px lettering, one line).
 */
export function tagBox(label: string, x: number, y: number): SceneBox {
  const half = tagWidth(label) / 2 + 3
  return { left: x - half, right: x + half, top: y - 3, bottom: y + 38 }
}

const shift = (b: SceneBox, x: number, y: number): SceneBox => ({
  left: b.left + x,
  right: b.right + x,
  top: b.top + y,
  bottom: b.bottom + y,
})

const grow = (b: SceneBox, by: number): SceneBox => ({
  left: b.left - by,
  right: b.right + by,
  top: b.top - by,
  bottom: b.bottom + by,
})

/** A character's shape for packing, relative to its foot. */
export interface CharacterShape {
  /** The figure with what spills off its pile. */
  figure: SceneBox
  /** Its name tag. */
  tag: SceneBox
}

/** Space kept between packed boxes, and the packer's search step. */
const PACK_GAP = 8
const PACK_STEP = 4

/**
 * EARS-825/852: where several characters at one spot stand, as foot offsets
 * from the spot's anchor, in the given order. Everyone stands on one front line
 * — the nearest line whose figures all clear `area.top` (the spot's base: no
 * one stands on a building) — nearest the spot's middle, right before left;
 * when the line is full, the next steps forward, further down the yard. No
 * figure, spill or tag meets another's or a `blocked` box (the spot's
 * own tag), and none leaves `area`. A shape that fits nowhere gets `null`.
 */
export function packCharacters(
  shapes: readonly CharacterShape[],
  area: SceneBox,
  blocked: readonly SceneBox[],
): Array<{ x: number; y: number } | null> {
  const taken: SceneBox[] = blocked.map((b) => grow(b, PACK_GAP))
  const fits = (b: SceneBox) =>
    b.left >= area.left &&
    b.right <= area.right &&
    b.top >= area.top &&
    b.bottom <= area.bottom &&
    !taken.some((t) => boxesOverlap(t, b))
  const reach = Math.max(-area.left, area.right)
  // The front line: the tallest figure's head just clear of the base.
  const front = Math.max(area.top, ...shapes.map((s) => area.top - s.figure.top))
  return shapes.map((shape) => {
    for (let y = front; y + shape.tag.bottom <= area.bottom; y += PACK_STEP) {
      for (let n = 0; n * PACK_STEP <= reach; n += 1) {
        const d = n * PACK_STEP
        for (const x of d === 0 ? [0] : [d, -d]) {
          const boxes = [shift(shape.figure, x, y), shift(shape.tag, x, y)]
          if (!boxes.every(fits)) continue
          for (const b of boxes) taken.push(grow(b, PACK_GAP))
          return { x, y }
        }
      }
    }
    return null
  })
}

/** A spot's crowd as packed on its yard: who, where, and how deep the yard runs. */
export interface PackedCrowd {
  order: CharacterPlan[]
  spots: Array<{ x: number; y: number } | null>
  /** The lowest edge of any figure or tag below the anchor. */
  depth: number
}

/** Room for crowds: a yard runs this deep at most. */
const YARD_MAX_DEPTH = 1400

/**
 * A place's or obstacle's yard, relative to its anchor: in front of its base,
 * within its share of the row and off the lane down the region's left side
 * (230 left of the first column); as deep as the crowd needs.
 */
export function yardArea(half: number): SceneBox {
  return { left: -half, right: half, top: 4, bottom: YARD_MAX_DEPTH }
}

/** How far a yard may widen (each side) before its crowd takes a further line. */
const YARD_MAX_HALF = 640
const YARD_WIDEN_STEP = 20
/** At most this many people stand side by side on one line of a yard. */
const YARD_LINE = 4

/**
 * A place's or obstacle's yard, sized from the file (EARS-820): its half-width
 * and depth below the anchor, the boxes its crowd keeps off (the spot's own
 * tag), and a reserved foot spot for everyone who can ever stand there.
 */
export interface Yard {
  half: number
  depth: number
  blocked: readonly SceneBox[]
  slots: ReadonlyMap<string, { x: number; y: number } | null>
  /** The ground the crowd packs on, when it is not `yardArea` (a road in front of an obstacle, #670). */
  area?: SceneBox
}

/**
 * The widest a person can ever be drawn (EARS-820/825): the union of every
 * action's figure and tag — the armchair, and the spill at the tallest overload
 * the file allows (all of the person's works active), of either material.
 */
function widestShape(person: World['people'][number], world: World): CharacterShape {
  const maxOver = Math.max(0, worksOf(world, person.id).length - world.settings.overload_threshold)
  const plan = (action: CharacterAction, material: CharacterPlan['material'] = null) =>
    ({
      personId: person.id,
      action,
      spot: { kind: 'capital' },
      workId: null,
      material,
      overBy: action === 'buried' ? maxOver : 0,
    }) satisfies CharacterPlan
  const plans: CharacterPlan[] = [plan('kneel'), plan('carry'), plan('wait'), plan('asleep')]
  if (maxOver > 0) plans.push(plan('buried', 'parts'), plan('buried', 'papers'))
  const shapes = plans.map((p) => characterShape(p, person))
  const unite = (bs: SceneBox[]): SceneBox => ({
    left: Math.min(...bs.map((b) => b.left)),
    right: Math.max(...bs.map((b) => b.right)),
    top: Math.min(...bs.map((b) => b.top)),
    bottom: Math.max(...bs.map((b) => b.bottom)),
  })
  return { figure: unite(shapes.map((s) => s.figure)), tag: unite(shapes.map((s) => s.tag)) }
}

/**
 * EARS-820/825: a spot's yard from the file — everyone who can stand there at
 * their widest, packed widest first; widened step by step until up to four
 * stand side by side on the front line (as the design shows them), or the
 * yard is as wide as it may be; the rest take further lines forward. Statuses
 * and the time play no part, so the yard — and every anchor and street that
 * makes room for it — stays put.
 */
function sizeYard(
  people: ReadonlyArray<World['people'][number]>,
  world: World,
  baseHalf: number,
  blocked: readonly SceneBox[],
): Yard {
  const members = people
    .map((person, i) => {
      const shape = widestShape(person, world)
      const wide = Math.max(
        shape.figure.right - shape.figure.left,
        shape.tag.right - shape.tag.left,
      )
      return { person, i, shape, wide }
    })
    .sort((a, b) => b.wide - a.wide || a.i - b.i)
  const want = Math.min(members.length, YARD_LINE)
  let half = baseHalf
  let spots: Array<{ x: number; y: number } | null> = []
  for (; ; half += YARD_WIDEN_STEP) {
    half = Math.min(half, YARD_MAX_HALF)
    spots = packCharacters(
      members.map((m) => m.shape),
      yardArea(half),
      blocked,
    )
    const front = Math.min(...spots.map((p) => (p ? p.y : Infinity)))
    const onFront = spots.filter((p) => p && p.y === front).length
    if ((onFront >= want && spots.every(Boolean)) || half >= YARD_MAX_HALF) break
  }
  const depth = Math.max(0, ...spots.map((p, i) => (p ? p.y + members[i].shape.tag.bottom : 0)))
  return {
    half,
    depth,
    blocked,
    slots: new Map(members.map((m, i) => [m.person.id, spots[i]])),
  }
}

/**
 * EARS-852/825: today's crowd at a spot, packed afresh inside its fixed yard
 * (side by side, the widest first). Should the greedy packing not fit them all,
 * each takes the spot reserved for their widest shape — which always fits.
 */
function placeCrowd(crowd: readonly CharacterPlan[], world: World, yard: Yard): PackedCrowd {
  const area = yard.area ?? { ...yardArea(yard.half), bottom: yard.depth }
  const fit = packCrowd(crowd, world, area, yard.blocked)
  if (fit.spots.every(Boolean)) return fit
  return {
    order: [...crowd],
    spots: crowd.map((p) => yard.slots.get(p.personId) ?? null),
    depth: yard.depth,
  }
}

/** How far along its road an obstacle's waiting crowd may stand (#670). */
const ROAD_YARD_MAX = 1100
/** The road's half-width as the painter draws it (its sand; the edge adds 7). */
export const ROAD_HALF = 33

/** How far below its anchor an obstacle across a west–east road hangs its name tag. */
export function acrossTagDrop(kind: string): number {
  return ROAD_HALF + (kind === 'barrier' ? 50 : 10)
}

/** An obstacle's body around its anchor, as its crowd keeps off it. */
function obstacleBody(kind: string): SceneBox {
  // Its art's whole width: a gate narrowed across a west–east road still keeps
  // its people a step off.
  const half = (OBSTACLE_WIDTH[kind] ?? 220) / 2
  return { left: -half, right: half, top: -200, bottom: ROAD_HALF + 10 }
}

/**
 * The road in front of an obstacle across it (#670), relative to the
 * obstacle's anchor: on the side the road comes from, up to `length` along it.
 * On a west–east road the people stand side by side with their feet on the
 * road; on a north–south road one behind the other.
 */
/**
 * How far under a west–east road's middle a crowd on it reaches: a person's
 * tag hangs under their feet, to about the road's near verge — the tallest
 * tag (a carrier's) reaches 82 px (the stand's fence crowd fell back to a yard
 * beside the road by one pixel, the re-review of #681).
 */
const ROAD_YARD_VERGE = ROAD_HALF + 56

export function roadYardArea(
  across: 'x' | 'y',
  side: -1 | 1,
  length: number,
  head = 150,
  near = 90,
): SceneBox {
  const far = Math.max(near + 1, length)
  if (across === 'y') {
    // Feet on the road's middle line: the area's top is the tallest head
    // (`head` above the feet), its bottom only the tag under the near verge.
    return side < 0
      ? { left: -far, right: -near, top: -head, bottom: ROAD_YARD_VERGE }
      : { left: near, right: far, top: -head, bottom: ROAD_YARD_VERGE }
  }
  // One behind the other on a north–south road, nearest the obstacle first.
  return side < 0
    ? { left: -150, right: 150, top: -230 - far, bottom: -230 }
    : { left: -150, right: 150, top: 70, bottom: 70 + far }
}

/**
 * EARS-820/852 (#670): a crowd's yard on the road in front of an obstacle —
 * everyone who can ever wait there, at their widest; none when they do not all
 * fit (the obstacle keeps its yard beside the road then).
 */
function sizeRoadYard(
  people: ReadonlyArray<World['people'][number]>,
  world: World,
  area: (length: number, head: number) => SceneBox,
  length: number,
  blocked: readonly SceneBox[],
): Yard | undefined {
  const shapes = people.map((person) => widestShape(person, world))
  const head = Math.max(0, ...shapes.map((s) => -s.figure.top))
  // As short a stretch of road as holds them all: they stand close to the obstacle.
  for (let run = Math.min(400, length); ; run = Math.min(length, run + 200)) {
    const ground = area(run, head)
    const spots = packCharacters(shapes, ground, blocked)
    if (spots.every(Boolean)) {
      return {
        half: Math.max(-ground.left, ground.right),
        depth: ground.bottom,
        blocked,
        slots: new Map(people.map((p, i) => [p.id, spots[i]])),
        area: ground,
      }
    }
    if (run >= length) return undefined
  }
}

type Point = { x: number; y: number }
type Leg = [Point, Point]

/** The point of `road`'s runs next to its point `index` nearest `from`: square onto a run where it can. */
function nearestRun(
  from: Point,
  road: ReadonlyArray<Point>,
  index: number,
): { q: Point; d: number; level: boolean } | undefined {
  const near = road.slice(Math.max(0, index - 2), index + 3)
  let best: { q: Point; d: number; level: boolean } | undefined
  for (let i = 1; i < near.length; i += 1) {
    const p = near[i - 1]
    const r = near[i]
    if (Math.hypot(r.x - p.x, r.y - p.y) < 0.5) continue
    const level = Math.abs(r.y - p.y) < Math.abs(r.x - p.x)
    // Square onto the run where the stop faces it; its nearer end otherwise.
    const q = level
      ? { x: Math.max(Math.min(p.x, r.x), Math.min(Math.max(p.x, r.x), from.x)), y: p.y }
      : { x: p.x, y: Math.max(Math.min(p.y, r.y), Math.min(Math.max(p.y, r.y), from.y)) }
    const d = Math.hypot(q.x - from.x, q.y - from.y)
    if (!best || d < best.d) best = { q, d, level }
  }
  return best
}

/** Level or upright from `from` to the run at `q`, with one elbow so the last leg meets the run square on. */
function legsTo(from: Point, { q, level }: { q: Point; level: boolean }): Leg[] {
  if (Math.abs(q.x - from.x) < 0.5 || Math.abs(q.y - from.y) < 0.5) return [[from, q]]
  const elbow = level ? { x: q.x, y: from.y } : { x: from.x, y: q.y }
  return [
    [from, elbow],
    [elbow, q],
  ]
}

/** How far beside its anchor a drive runs past a building: its footprint's half (`footprintOf`). */
export const DRIVE_SIDE = 180
/** How far above its anchor (the building's base line) a drive beside it starts: half a lane, its edge clear of the yard. */
const DRIVE_FOOT = STREET_EDGE - 3

/**
 * A stop's drive to its road (#670): from the stop's base onto the road's run
 * nearest it (the runs next to the stop's own point), level or upright, with
 * one elbow when it must. None when the road passes its door.
 *
 * Where the road runs behind the roof, the drive does not come out of the
 * back of the building (the re-review of #681): it starts beside the
 * building at its foot (`DRIVE_SIDE`), so it reads as the way in running
 * along the house to its yard — on the side nearer the road's run (the side
 * the road comes from when both are as near), or the other side when the
 * first would cross something in `blocked` (another object, a band's wood,
 * another drive's lane).
 */
export function driveTo(
  a: Point,
  road: ReadonlyArray<Point>,
  index: number,
  blocked: readonly SceneBox[] = [],
  side = DRIVE_SIDE,
): Leg[] {
  const centre = { x: a.x, y: a.y - 30 }
  const best = nearestRun(centre, road, index)
  if (!best || best.d < ROAD_HALF + 40) return []
  if (best.q.y >= a.y - OBJECT_HEIGHT) return legsTo(centre, best)
  const comesFrom = (road[0]?.x ?? a.x) < a.x ? -1 : 1
  const options = ([comesFrom, -comesFrom] as const).map((s) => {
    // At the base's level, its lane's edge just above the yard (`yardArea`
    // starts 4 px under the anchor), where the people stand.
    const from = { x: a.x + s * side, y: a.y - DRIVE_FOOT }
    const run = nearestRun(from, road, index)!
    return { run, legs: legsTo(from, run) }
  })
  if (options[1].run.d < options[0].run.d - 1) options.reverse()
  const clear = options.find(({ legs }) =>
    legs.every(([p, q]) => !blocked.some((b) => segmentHitsBox(p, q, b, 0))),
  )
  return (clear ?? options[0]).legs
}

/**
 * EARS-852/825: one spot's crowd at full size, the widest (figure or tag) first
 * so the narrow ones fill the gaps they leave — or the narrow ones first when
 * that keeps the yard shallower. Characters are never drawn smaller to make
 * room: the yard grows instead.
 */
function packCrowd(
  crowd: readonly CharacterPlan[],
  world: World,
  area: SceneBox,
  blocked: readonly SceneBox[],
): PackedCrowd {
  const people = new Map(world.people.map((p) => [p.id, p]))
  const widestFirst = crowd
    .map((plan, i) => {
      const shape = characterShape(plan, people.get(plan.personId)!)
      const wide = Math.max(
        shape.figure.right - shape.figure.left,
        shape.tag.right - shape.tag.left,
      )
      return { plan, i, shape, wide }
    })
    .sort((a, b) => b.wide - a.wide || a.i - b.i)
  let best: PackedCrowd | null = null
  for (const order of [widestFirst, [...widestFirst].reverse()]) {
    const spots = packCharacters(
      order.map((m) => m.shape),
      area,
      blocked,
    )
    const missing = spots.filter((p) => !p).length
    const depth =
      Math.max(0, ...spots.map((p, i) => (p ? p.y + order[i].shape.tag.bottom : 0))) +
      missing * YARD_MAX_DEPTH
    if (!best || depth < best.depth) best = { order: order.map((m) => m.plan), spots, depth }
  }
  return best!
}

interface CrowdContext {
  push: (sprite: SpriteInput, cell: Cell) => void
  /** The cell of a spot (a place or obstacle id; '' — the capital's square). */
  cellOf: (spot: string) => Cell
  anchorOf: (objectId: string) => { x: number; y: number } | undefined
  laterOf: (objectId: string) => boolean
  /** The ground every street takes, edges included. */
  streets: readonly SceneBox[]
  capital: SceneRegion | undefined
}

/** The ground the capital's castle takes, relative to its foot. */
export const CASTLE_BOX: SceneBox = { left: -170, right: 170, top: -300, bottom: 4 }
/**
 * The capital's castle (the landmark, sheet 2b): its art fitted into
 * `CASTLE_BOX` — wider and taller than any building (`PLACE_WIDTH`,
 * `BUILDING_ASPECT`), standing on the region's `landmark` point.
 */
export const CASTLE_ART: { src: string; width: number } = (() => {
  const meaning: Meaning = { kind: 'landmark', landmark: 'castle' }
  const aspect = ART_ASPECT[meaningKey(meaning)] ?? 1
  const room = CASTLE_BOX.right - CASTLE_BOX.left
  return {
    src: spriteFor(meaning).src,
    width: Math.round(Math.min(room, -CASTLE_BOX.top / aspect)),
  }
})()
/** The tallest building's height over its anchor (a factory: 300 × `BUILDING_ASPECT`). */
const TALLEST = 260
/**
 * The capital's square, where its people stand (#713): the ground of the
 * square's cell (`SQUARE_CELL`, in front of the castle), relative to the
 * castle's foot — under the street of the castle's row (which never runs lower
 * than the next row's roofs) and above the square's own street, between the
 * town's buildings either side. Nothing else ever stands there, so the
 * people on it never move with the town.
 */
export const CAPITAL_SQUARE: SceneBox = {
  left: -220,
  right: 220,
  top: ROW_PITCH - TALLEST - CASTLE_DROP + 10,
  bottom: ROW_PITCH + STREET_OFFSET - STREET_EDGE - CASTLE_DROP - 10,
}
/** How far the capital's people keep inside the capital's own ground (#679). */
const CAPITAL_EDGE = 20

/**
 * EARS-820/852 (#679): the capital's crowd on its square around the castle;
 * when the square does not hold everyone, the square runs on down to the
 * capital's edge (further rows under the castle), then the whole of the
 * capital's ground — never past it, so no one stands in another region or in
 * the fog. Off `blocked` (the castle, its plate, the streets, the places) as
 * on the square. Should even the capital's ground not hold them all, the rest
 * stand in rows along its bottom edge, still inside it. A pure function of the
 * file and the statuses, like every crowd.
 */
function packCapital(
  crowd: readonly CharacterPlan[],
  world: World,
  ground: SceneBox,
  blocked: readonly SceneBox[],
): PackedCrowd {
  const within = (b: SceneBox): SceneBox => ({
    left: Math.max(b.left, ground.left),
    right: Math.min(b.right, ground.right),
    top: Math.max(b.top, ground.top),
    bottom: Math.min(b.bottom, ground.bottom),
  })
  const areas = [CAPITAL_SQUARE, { ...CAPITAL_SQUARE, bottom: ground.bottom }, ground].map(within)
  let fit = packCrowd(crowd, world, areas[0], blocked)
  for (const area of areas.slice(1)) {
    if (fit.spots.every(Boolean)) return fit
    fit = packCrowd(crowd, world, area, blocked)
  }
  let n = 0
  const spill = 140
  const perRow = Math.max(1, Math.floor((ground.right - ground.left - 2 * spill) / spill) + 1)
  return {
    ...fit,
    spots: fit.spots.map((spot) => {
      if (spot) return spot
      const k = n++
      return {
        x: ground.left + spill + (k % perRow) * spill,
        y: Math.max(ground.top, ground.bottom - 60 - Math.floor(k / perRow) * spill),
      }
    }),
  }
}

/**
 * EARS-852/825/853: draws every spot's crowd where its yard was packed, and the
 * capital's on the square around its castle — off the castle, its plate, its
 * streets and the region's places. Every action is drawn by what the figure
 * does and what lies around it (EARS-850): no badge, icon or colour over a head.
 */
function drawCrowds(
  world: World,
  crowds: ReadonlyMap<string, CharacterPlan[]>,
  yards: ReadonlyMap<string, Yard>,
  ctx: CrowdContext,
) {
  const people = new Map(world.people.map((p) => [p.id, p]))
  for (const [key, crowd] of crowds) {
    let anchor: { x: number; y: number } | undefined
    let fit: PackedCrowd | undefined
    if (key === '') {
      const capital = ctx.capital
      anchor = capital?.landmark ?? (capital ? { x: capital.cx, y: capital.cy } : undefined)
      if (!anchor || !capital) continue
      const blocked: SceneBox[] = capital.landmark ? [CASTLE_BOX] : []
      if (capital.landmark) {
        // The capital's plate is set larger (22 px lettering, wider board) than a tag.
        const half = (capital.title.length * 13 + 40) / 2 + 4
        const top = capital.plate.y - anchor.y - 4
        blocked.push({ left: -half, right: half, top, bottom: top + 52 })
      }
      for (const b of ctx.streets) blocked.push(shift(b, -anchor.x, -anchor.y))
      // Any place or obstacle near the square, with its tag.
      for (const id of [...world.places.map((p) => p.id), ...world.obstacles.map((o) => o.id)]) {
        const a = ctx.anchorOf(id)
        if (!a) continue
        blocked.push({
          left: a.x - anchor.x - 160,
          right: a.x - anchor.x + 160,
          top: a.y - anchor.y - OBJECT_HEIGHT,
          bottom: a.y - anchor.y + 50,
        })
      }
      // The capital's own ground, relative to the castle's foot (#679).
      const ground: SceneBox = {
        left: capital.x - anchor.x + CAPITAL_EDGE,
        right: capital.x + capital.width - anchor.x - CAPITAL_EDGE,
        top: capital.y - anchor.y + CAPITAL_EDGE,
        bottom: capital.y + capital.height - anchor.y - CAPITAL_EDGE,
      }
      fit = packCapital(crowd, world, ground, blocked)
    } else {
      anchor = ctx.anchorOf(key)
      const yard = yards.get(key)
      fit = yard ? placeCrowd(crowd, world, yard) : undefined
    }
    if (!anchor || !fit) continue
    const at0 = anchor
    const look: SceneLook = key !== '' && ctx.laterOf(key) ? 'grey' : 'full'
    const done = fit
    const cell = ctx.cellOf(key)
    done.order.forEach((plan, i) => {
      const person = people.get(plan.personId)!
      // Never expected (the yard is deep enough for any team), but never stacked:
      // one more step down the yard each.
      const spot = done.spots[i] ?? { x: 0, y: YARD_MAX_DEPTH + 200 * (i + 1) }
      const at = { x: at0.x + spot.x, y: at0.y + spot.y }
      const toward: -1 | 1 = spot.x > 0 ? -1 : 1
      for (const sprite of characterSprites(plan, person, at, look, toward, at.y)) {
        ctx.push(sprite, cell)
      }
    })
  }
}

/** The figure (with its spill) and the tag a character takes, relative to its foot. */
function characterShape(plan: CharacterPlan, person: World['people'][number]): CharacterShape {
  const sprites = characterSprites(plan, person, { x: 0, y: 0 }, 'full', 1, 0)
  const figure = sprites
    .map((s) => spriteBox({ ...s, art: s.meaning ? meaningKey(s.meaning) : s.kind }))
    .reduce((a, b) => ({
      left: Math.min(a.left, b.left),
      right: Math.max(a.right, b.right),
      top: Math.min(a.top, b.top),
      bottom: Math.max(a.bottom, b.bottom),
    }))
  const main = sprites.find((s) => s.kind === 'character')!
  return { figure, tag: tagBox(person.name, main.x, main.labelY ?? main.y + 10) }
}

/** The sprites that draw one character doing its action, standing on `at`. */
function characterSprites(
  plan: CharacterPlan,
  person: World['people'][number],
  at: { x: number; y: number },
  look: SceneLook,
  toward: -1 | 1,
  depth: number,
): SpriteInput[] {
  const papers = plan.material !== 'parts'
  const pose: Pose =
    plan.action === 'buried' ? (papers ? 'buried-papers' : 'buried-parts') : ART_POSE[plan.action]
  // A look with no cut art for this pose borrows look A's, so the action
  // still reads. A look's standing figure always exists.
  const exact: Meaning = { kind: 'character', look: person.look, pose }
  const artLook: Look = pose !== 'stand' && spriteFor(exact).placeholder ? 'a' : person.look
  const meaning: Meaning = { kind: 'character', look: artLook, pose }
  // Always at full size (#641): room is made by the yard, never by shrinking.
  const figure: SpriteInput = {
    key: `character:${person.id}`,
    objectId: person.id,
    kind: 'character' as const,
    meaning,
    look,
    pose: plan.action,
    toward,
    label: person.name,
    ...at,
    width: figureWidth(artLook, pose),
    depth,
    ...(plan.action === 'kneel' ? { motion: 'working' as const } : {}),
    ...(plan.action === 'wait' ? { motion: 'impatient' as const } : {}),
  }
  if (plan.action !== 'buried') return [figure]

  // EARS-855: buried in the pile of the place's material (the art), and the
  // pile spills wider with every further work over the threshold — pieces
  // lying at its foot, alternately right and left, never above it.
  const sprites: SpriteInput[] = [figure]
  const count = Math.min(SPILL_MAX, SPILL_PER_WORK * Math.max(0, plan.overBy - 1))
  for (let i = 0; i < count; i += 1) {
    const side = i % 2 === 0 ? 1 : -1
    const slot = Math.floor(i / 2)
    const [piece, width] = papers
      ? (['document', SPILL_PAPER_WIDTH] as const)
      : SPILL_PARTS[i % SPILL_PARTS.length]
    const pieceMeaning: Meaning =
      piece === 'document' || piece === 'crate'
        ? { kind: 'item', item: piece }
        : { kind: 'conveyor-part', part: piece }
    sprites.push({
      key: `pile:${person.id}:${i}`,
      objectId: person.id,
      kind: 'pile',
      meaning: pieceMeaning,
      x: at.x + side * Math.round(figure.width / 2 - 8 + slot * SPILL_STEP),
      y: at.y - 8 + (slot % 2) * 6,
      width,
      rotation: ((i * 47) % 61) - 30,
      look,
      // In front of the person, the outer pieces over the inner ones.
      depth: depth + 0.0001 * (1 + i * 0.01),
    })
  }
  // The name tag hangs under the whole pile.
  const bottom = Math.max(
    at.y,
    ...sprites.slice(1).map((s) => spriteBox({ ...s, art: meaningKey(s.meaning!) }).bottom),
  )
  figure.labelY = Math.max(at.y + 10, Math.ceil(bottom) + 4)
  return sprites
}
