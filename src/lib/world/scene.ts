import {
  CONVEYOR_PART_IDS,
  meaningKey,
  type ConveyorPart,
  type Look,
  meaningOfPlace,
  spriteFor,
  type Meaning,
  type PlaceState,
} from './catalogue'
import {
  conveyorParts,
  constructionWorks,
  isActive,
  isStale,
  isStarted,
  keyWorks,
  obstacleOpen,
  personState,
  goalProgress,
  type CurrentStatuses,
} from './derive'
import { characterPlans, type CharacterAction, type CharacterPlan } from './characters'
import type { WorldLayout } from './placement'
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
 * region stand this many scene pixels apart (less only when a region uses so
 * many columns that they would not fit — see `spreadAxis`). It is wider than
 * any object, so objects in neighbouring cells never cover each other (EARS-823).
 */
export const SCENE_CELL = 400
/** «Top-down with a slight tilt» (EARS-831): rows are foreshortened, columns are not. */
export const SCENE_TILT = 0.9
/** The narrowest pitch a crowded region may compress to — still wider than any object. */
const MIN_PITCH = 320

/** A region's patch of ground on the scene plane, and the gap between neighbouring regions. */
export const REGION_PX = { width: 2800, height: 2400, gapX: 400, gapY: 400 } as const
/** Free ground kept between a region's edge and its outermost objects. */
const REGION_PAD = 300

/**
 * How one axis of a region's 8×8 placement grid lands on scene pixels. Only the
 * grid lines the region actually uses get a position: they keep their order and
 * are spaced `pitch` apart around the region's centre, so a region's objects
 * spread over its ground instead of huddling where the placement engine packed
 * them, and an empty row or column leaves no hole. A pure function of the
 * region's own objects (EARS-824 holds: nothing outside a region moves them).
 */
export function spreadAxis(
  used: readonly number[],
  pitch: number,
  span: number,
): Map<number, number> {
  const lines = [...new Set(used)].sort((a, b) => a - b)
  const step =
    lines.length > 1 ? Math.max(MIN_PITCH, Math.min(pitch, span / (lines.length - 1))) : 0
  return new Map(lines.map((line, i) => [line, (i - (lines.length - 1) / 2) * step]))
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
  /** Covered by fog now (EARS-835): marked `fog` and no started current work in it. */
  fogged: boolean
  /** Marked as a later stage (EARS-837): drawn grey. */
  later: boolean
}

/** A cubic curve on the scene plane. */
export interface SceneCurve {
  from: { x: number; y: number }
  c1: { x: number; y: number }
  c2: { x: number; y: number }
  to: { x: number; y: number }
}

export interface SceneRoad extends SceneCurve {
  /** The region the road leads to from the capital (EARS-836). */
  region: string
  later: boolean
}

/** A street inside a region: the places stand along it (scenery, not an object). */
export interface SceneStreet {
  region: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  later: boolean
}

/** A tree or a bush on free ground between places. */
export interface SceneScenery {
  kind: 'tree' | 'bush'
  /** Which of the style's greens (2 = autumn). */
  tone: 0 | 1 | 2
  x: number
  y: number
  scale: number
}

/**
 * How a sprite is painted: in full colour, as a dark silhouette in the fog
 * (EARS-835), grey in a later stage (EARS-837), or dimmed as an unlit place
 * (EARS-838).
 */
export type SceneLook = 'full' | 'silhouette' | 'grey' | 'unlit'

export interface SceneSprite {
  /** Stable, unique within the scene. */
  key: string
  /** The world-file object this sprite belongs to (a place, obstacle, goal or work). */
  objectId: string
  kind:
    | 'place'
    | 'conveyor'
    | 'part'
    | 'obstacle'
    | 'goal'
    | 'key'
    | 'chair'
    | 'character'
    | 'pile'
    | 'bench'
  /** The image (style-B sprite or its placeholder); empty for a goal, which is a flag drawn by code. */
  src: string
  placeholder: boolean
  /**
   * The catalogue meaning drawn (`meaningKey`, e.g. `place/factory/unlit`): with
   * no art yet the scene paints that meaning's code-drawn style-B stand-in.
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
  /** Under fog and not one of the silhouettes the fog lets through (EARS-835). */
  hidden: boolean
  /** Object state the sprite shows (lit/unlit/construction, closed/open, loose/assembled/in-place). */
  state?: string
  /** The name plate, drawn by code in the style's lettering. */
  label?: string
  /** A goal's «k/n» (EARS-844). */
  progress?: { done: number; total: number }
  /** A character's action (EARS-852/857): what the character is seen doing. */
  pose?: CharacterAction
  /**
   * Turned by this many degrees (a sleeper lying on the bench, a pile piece).
   * A rotated sprite's (x, y) is its CENTRE, not its bottom-centre.
   */
  rotation?: number
  /** A character's movement: working at its place, or shifting impatiently at an obstacle. */
  motion?: 'working' | 'impatient'
  /** Which way a character looks: −1 left, 1 right — towards its place or obstacle. */
  toward?: -1 | 1
  /** Where the name tag hangs when not under (x, y) — a sleeper's, under the bench. */
  labelY?: number
}

export interface SceneModel {
  width: number
  height: number
  regions: SceneRegion[]
  roads: SceneRoad[]
  streets: SceneStreet[]
  scenery: SceneScenery[]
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
const WIDTH = { conveyor: 240, goal: 120, key: 50, chair: 84, bench: 170 }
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
/** How tall an object stands above its anchor at most — the room labels and scenery keep clear of. */
const OBJECT_HEIGHT = 250
/** The name tag hangs under the anchor; the street runs in front of the row below the tags. */
const STREET_OFFSET = 84

/**
 * Where the things lying at a place go (keys, documents, empty chairs), in
 * fractions of the column and row pitch: beside the place, between it and its
 * neighbours, never on it, its tag, or the row in front.
 */
const ITEM_SLOTS: ReadonlyArray<readonly [number, number]> = [
  // Behind the front line where a place's characters stand (#641), in the gap
  // to the LEFT of the place first — its characters fan out to the right first —
  // and never on the street in front of the row or under the place's name tag.
  // The free band between a place's base and the street of the row above holds
  // about one and a half items' height, so a second level stands a little
  // higher; further things lie further out along the same heights, never up
  // onto the street.
  // A place's right slots and its right neighbour's left slots share one gap:
  // they stand at different heights and a little apart across it.
  [-0.5, -0.36],
  [-0.5, -0.58],
  [0.38, -0.47],
]

/** A deterministic 0..1 hash, so the same file always grows the same trees. */
function hash(a: number, b: number, salt: number): number {
  const n = Math.sin(a * 12.9898 + b * 78.233 + salt * 37.719) * 43758.5453
  return n - Math.floor(n)
}

export function buildScene(
  world: World,
  layout: WorldLayout,
  statuses: CurrentStatuses,
  now: Date,
): SceneModel {
  const statusOf = (id: string) => statuses.get(id)?.status ?? 'not_started'
  const regionOf = new Map<string, string>()
  for (const [id, placed] of Object.entries(layout.objects)) regionOf.set(id, placed.region)

  // EARS-835: a fogged region lifts once any current work AT A PLACE IN IT has started.
  const startedIn = new Set<string>()
  for (const work of world.works) {
    const region = regionOf.get(work.place)
    if (region && isStarted(statusOf(work.id))) startedIn.add(region)
  }

  // ── the grid → scene pixels, region by region ─────────────────────────────
  const anchors = new Map<string, { x: number; y: number }>()
  const pitchOf = new Map<string, { x: number; y: number }>()
  const regions: SceneRegion[] = world.regions.map((region) => {
    const placed = layout.regions[region.id]
    const [col, row] = placed.cell
    const x = col * (REGION_PX.width + REGION_PX.gapX)
    const y = row * (REGION_PX.height + REGION_PX.gapY)
    const objects = Object.values(layout.objects)
      .filter((o) => o.region === region.id)
      .map((o) => o.local)
    const columns = spreadAxis(
      objects.map((o) => o.x),
      SCENE_CELL,
      REGION_PX.width - 2 * REGION_PAD,
    )
    const rows = spreadAxis(
      objects.map((o) => o.y),
      SCENE_CELL * SCENE_TILT,
      REGION_PX.height - 2 * REGION_PAD - OBJECT_HEIGHT,
    )
    const xs = [...columns.values()]
    const ys = [...rows.values()]
    pitchOf.set(region.id, {
      x: xs.length > 1 ? xs[1] - xs[0] : SCENE_CELL,
      y: ys.length > 1 ? ys[1] - ys[0] : SCENE_CELL * SCENE_TILT,
    })
    // The hub (the middle of the region's objects) sits at the region's centre;
    // anchors are bottom-centres, so the block of rows is shifted down by half an
    // object, which keeps the top row's roofs on the region's own ground.
    const hub = { x: x + REGION_PX.width / 2, y: y + REGION_PX.height / 2 + OBJECT_HEIGHT / 2 }
    for (const [id, o] of Object.entries(layout.objects)) {
      if (o.region !== region.id) continue
      anchors.set(id, { x: hub.x + columns.get(o.local.x)!, y: hub.y + rows.get(o.local.y)! })
    }
    const left = hub.x + Math.min(0, ...xs)
    const top = hub.y + Math.min(0, ...ys)
    const capital = region.capital === true
    const landmark = capital ? { x: left - 520, y: top + 60 } : undefined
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
      // above the top-left of its objects, clear of the first column.
      plate: landmark
        ? { x: landmark.x, y: landmark.y + 24 }
        : { x: left - 250, y: top - OBJECT_HEIGHT - 70 },
      ...(landmark ? { landmark } : {}),
      capital,
      fogged: region.fog === true && !startedIn.has(region.id),
      later: region.stage === 'later',
    }
  })
  const regionById = new Map(regions.map((r) => [r.id, r]))
  const capital = regions.find((r) => r.capital) ?? regions[0]

  // ── streets: one in front of each row of places, joined down the left ──────
  const streets: SceneStreet[] = []
  const edges = new Map<string, { left: number; right: number; top: number; bottom: number }>()
  for (const region of regions) {
    const own = [...anchors.entries()]
      .filter(([id]) => regionOf.get(id) === region.id)
      .map(([, a]) => a)
    if (own.length === 0) continue
    const rowYs = [...new Set(own.map((a) => a.y))].sort((a, b) => a - b)
    const left = Math.min(...own.map((a) => a.x)) - 230
    const right = Math.max(...own.map((a) => a.x)) + 230
    const top = rowYs[0] + STREET_OFFSET
    const bottom = rowYs[rowYs.length - 1] + STREET_OFFSET
    edges.set(region.id, { left, right, top, bottom })
    const street = (from: { x: number; y: number }, to: { x: number; y: number }) =>
      streets.push({ region: region.id, from, to, later: region.later })
    for (const rowY of rowYs) {
      street({ x: left, y: rowY + STREET_OFFSET }, { x: right, y: rowY + STREET_OFFSET })
    }
    // One lane down the left joins the rows; the roads meet the streets' ends.
    if (bottom > top) street({ x: left, y: top }, { x: left, y: bottom })
    // The capital's castle opens onto its first street.
    if (region.landmark) street({ x: region.landmark.x, y: top }, { x: left, y: top })
  }

  // ── roads from the capital (EARS-836): a curve from street end to street end ─
  const edgeOf = (region: SceneRegion) =>
    edges.get(region.id) ?? {
      left: region.cx,
      right: region.cx,
      top: region.cy,
      bottom: region.cy,
    }
  const roads: SceneRoad[] = world.regions
    .filter((r) => r.road === true && r.id !== capital?.id)
    .map((r) => {
      const to = regionById.get(r.id)!
      const a = edgeOf(capital)
      const b = edgeOf(to)
      const sideways = Math.abs(to.cx - capital.cx) >= Math.abs(to.cy - capital.cy)
      let curve: SceneCurve
      if (sideways) {
        const east = to.cx > capital.cx
        const from = { x: east ? a.right : a.left, y: a.top }
        const end = { x: east ? b.left : b.right, y: b.top }
        const pull = (end.x - from.x) * 0.45
        curve = {
          from,
          c1: { x: from.x + pull, y: from.y },
          c2: { x: end.x - pull, y: end.y },
          to: end,
        }
      } else {
        const south = to.cy > capital.cy
        const from = { x: a.left, y: south ? a.bottom : a.top }
        const end = { x: b.left, y: south ? b.top : b.bottom }
        const pull = (end.y - from.y) * 0.45
        curve = {
          from,
          c1: { x: from.x, y: from.y + pull },
          c2: { x: end.x, y: end.y - pull },
          to: end,
        }
      }
      return { region: r.id, ...curve, later: to.later }
    })

  const sprites: SceneSprite[] = []
  /** The boxes of the keys, documents and empty chairs lying at each place, and where each work's lie. */
  const lying = new Map<string, SceneBox[]>()
  const lyingPlace = new Map(world.works.map((w) => [w.id, w.place]))
  const anchorOf = (objectId: string) => anchors.get(objectId)!
  const fogOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.fogged === true
  const laterOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.later === true

  const push = (sprite: SpriteInput) => {
    const { meaning, depth, ...rest } = sprite
    const resolved = meaning ? spriteFor(meaning) : { src: '', placeholder: false }
    if (sprite.kind === 'key' || sprite.kind === 'chair') {
      // What lies at a place: its characters keep off it (EARS-825).
      const place = lyingPlace.get(sprite.objectId)
      if (place) {
        const box = spriteBox({ ...rest, art: meaning ? meaningKey(meaning) : rest.kind })
        lying.set(place, [...(lying.get(place) ?? []), box])
      }
    }
    sprites.push({
      ...rest,
      src: resolved.src,
      placeholder: resolved.placeholder,
      art: meaning ? meaningKey(meaning) : rest.kind,
      depth: depth ?? rest.y,
      look: sprite.look ?? 'full',
      hidden: sprite.hidden ?? false,
    })
  }

  // Things lying at a place (keys, documents, empty chairs) take the next free slot.
  const slotsUsed = new Map<string, number>()
  const lieAt = (placeId: string) => {
    const n = slotsUsed.get(placeId) ?? 0
    slotsUsed.set(placeId, n + 1)
    const [dx, dy] = ITEM_SLOTS[n % ITEM_SLOTS.length]
    const ring = Math.floor(n / ITEM_SLOTS.length) * 0.18
    const base = anchorOf(placeId)
    const pitch = pitchOf.get(regionOf.get(placeId) ?? '') ?? {
      x: SCENE_CELL,
      y: SCENE_CELL * SCENE_TILT,
    }
    return {
      x: base.x + (dx + Math.sign(dx) * ring) * pitch.x,
      y: base.y + dy * pitch.y,
    }
  }

  // ── places ────────────────────────────────────────────────────────────────
  for (const place of world.places) {
    const at = anchorOf(place.id)
    const fogged = fogOf(place.id)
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
      push({
        key: `place:${place.id}`,
        objectId: place.id,
        kind: 'conveyor',
        // Assembled (EARS-826): the whole conveyor. Loose (EARS-846): no image —
        // only its parts are drawn — and this entry carries the name plate.
        meaning: assembled ? meaningOfPlace('conveyor', state) : null,
        ...at,
        width: WIDTH.conveyor,
        look,
        hidden: fogged,
        state: assembled ? 'assembled' : 'loose',
        label: place.title,
      })
      if (!assembled) {
        parts.forEach((work, i) => {
          const done = statusOf(work.id) === 'done'
          const part = CONVEYOR_PART_IDS[i % CONVEYOR_PART_IDS.length]
          // Done parts stand in a row on the conveyor's line, in file order;
          // loose ones lie scattered in front of it, with gaps between them.
          const step = Math.min(72, 320 / parts.length)
          const inRow = { x: at.x + (i - (parts.length - 1) / 2) * step, y: at.y - 100 }
          const scatter = {
            x: at.x + (i - (parts.length - 1) / 2) * (step + 8) + (i % 2 === 0 ? -10 : 10),
            y: at.y - 14 - (i % 2) * 40,
          }
          push({
            key: `part:${work.id}`,
            objectId: place.id,
            kind: 'part',
            meaning: { kind: 'conveyor-part', part },
            ...(done ? inRow : scatter),
            width: PART_WIDTH[part] ?? 60,
            look: later ? 'grey' : 'full',
            hidden: fogged,
            state: done ? 'in-place' : 'loose',
          })
        })
      }
      continue
    }

    push({
      key: `place:${place.id}`,
      objectId: place.id,
      kind: 'place',
      meaning: meaningOfPlace(place.kind, state),
      ...at,
      width: PLACE_WIDTH[state === 'construction' ? 'construction' : place.kind] ?? 220,
      look,
      hidden: fogged,
      state,
      label: place.title,
    })
  }

  // ── obstacles and their keys ──────────────────────────────────────────────
  for (const obstacle of world.obstacles) {
    const open = obstacleOpen(world, obstacle.id, statuses)
    const fogged = fogOf(obstacle.id)
    const state = open ? 'open' : 'closed'
    push({
      key: `obstacle:${obstacle.id}`,
      objectId: obstacle.id,
      kind: 'obstacle',
      meaning: { kind: 'obstacle', obstacle: obstacle.kind, state },
      ...anchorOf(obstacle.id),
      width: OBSTACLE_WIDTH[obstacle.kind] ?? 220,
      // EARS-835: in fog only a CLOSED obstacle shows, as a silhouette.
      look: fogged ? 'silhouette' : laterOf(obstacle.id) ? 'grey' : 'full',
      hidden: fogged && open,
      state,
      ...(fogged ? {} : { label: obstacle.title }),
    })
    // EARS-848: each key work lies at its place until «готово».
    for (const work of keyWorks(world, obstacle.id)) {
      if (statusOf(work.id) === 'done') continue
      push({
        key: `key:${work.id}`,
        objectId: work.id,
        kind: 'key',
        // A wall is opened by a letter to the other side; a gate or a barrier by a key.
        meaning: { kind: 'item', item: obstacle.kind === 'wall' ? 'document' : 'key' },
        ...lieAt(work.place),
        width: WIDTH.key,
        look: laterOf(work.place) ? 'grey' : 'full',
        hidden: fogOf(work.place),
      })
    }
  }

  // ── empty chairs (EARS-847) ───────────────────────────────────────────────
  for (const work of world.works) {
    if (work.person) continue
    push({
      key: `chair:${work.id}`,
      objectId: work.id,
      kind: 'chair',
      meaning: { kind: 'item', item: 'empty-chair' },
      ...lieAt(work.place),
      width: WIDTH.chair,
      look: laterOf(work.place) ? 'grey' : 'full',
      hidden: fogOf(work.place),
    })
  }

  // ── characters (EARS-825, EARS-850, EARS-852–857) ─────────────────────────
  placeCharacters(world, characterPlans(world, statuses, now), {
    push,
    anchorOf: (id) => anchors.get(id),
    pitchOf: (id) =>
      pitchOf.get(regionOf.get(id) ?? '') ?? { x: SCENE_CELL, y: SCENE_CELL * SCENE_TILT },
    laterOf,
    lyingAt: (id) => lying.get(id) ?? [],
    // A street is 54 wide with its edge; a little more keeps feet off it.
    streets: streets.map((st) => ({
      left: Math.min(st.from.x, st.to.x) - 30,
      right: Math.max(st.from.x, st.to.x) + 30,
      top: Math.min(st.from.y, st.to.y) - 30,
      bottom: Math.max(st.from.y, st.to.y) + 30,
    })),
    capital,
  })

  // ── goals (EARS-834, EARS-844) ────────────────────────────────────────────
  for (const goal of world.goals) {
    const fogged = fogOf(goal.id)
    push({
      key: `goal:${goal.id}`,
      objectId: goal.id,
      kind: 'goal',
      meaning: null,
      ...anchorOf(goal.id),
      width: WIDTH.goal,
      // Outside fog a goal is always shown in full — never greyed, never hidden.
      look: fogged ? 'silhouette' : 'full',
      ...(fogged ? {} : { label: goal.title, progress: goalProgress(world, goal.id, statuses) }),
    })
  }

  sprites.sort((a, b) => a.depth - b.depth || a.key.localeCompare(b.key))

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
          { x: capital.landmark.x + 220, y: capital.landmark.y + 80 },
        ]
      : []),
    ...(roads[0] ? [pointOnCurve(roads[0], 0.12)] : []),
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
    streets,
    scenery: growScenery(regions, roads, streets, sprites, width, height),
    sprites,
    frame,
    start: { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 },
  }
}

/** A point of a cubic curve at t ∈ [0, 1]. */
export function pointOnCurve(curve: SceneCurve, t: number): { x: number; y: number } {
  const u = 1 - t
  const mix = (a: number, b: number, c: number, d: number) =>
    u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
  return {
    x: mix(curve.from.x, curve.c1.x, curve.c2.x, curve.to.x),
    y: mix(curve.from.y, curve.c1.y, curve.c2.y, curve.to.y),
  }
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
    s.kind === 'pile' ||
    s.kind === 'bench'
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

/** Roads and streets as straight segments (each road curve in 24 pieces). */
export function wayLines(
  roads: readonly SceneRoad[],
  streets: readonly SceneStreet[],
): Array<[{ x: number; y: number }, { x: number; y: number }]> {
  const lines: Array<[{ x: number; y: number }, { x: number; y: number }]> = streets.map((s) => [
    s.from,
    s.to,
  ])
  for (const road of roads) {
    let prev = road.from
    for (let i = 1; i <= 24; i += 1) {
      const next = pointOnCurve(road, i / 24)
      lines.push([prev, next])
      prev = next
    }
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
): SceneScenery[] {
  const blocked: SceneBox[] = sprites.map(footprintOf)
  for (const r of regions) {
    blocked.push({
      left: r.plate.x - 200,
      right: r.plate.x + 200,
      top: r.plate.y - 40,
      bottom: r.plate.y + 90,
    })
    if (r.landmark) {
      blocked.push({
        left: r.landmark.x - 270,
        right: r.landmark.x + 270,
        top: r.landmark.y - 400,
        bottom: r.landmark.y + 120,
      })
    }
  }
  const fog = regions.filter((r) => r.fogged)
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
      const inFog = fog.some(
        (r) =>
          x > r.x - 250 && x < r.x + r.width + 250 && y > r.y - 250 && y < r.y + r.height + 250,
      )
      if (inFog) continue
      const box = sceneryBox(item)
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

/**
 * The number on «Что мешает» (EARS-881): closed obstacles with a started key,
 * works «жду другую сторону», stale works and overloaded people — each counted
 * once. The list itself is slice 6d.
 */
export function problemCount(world: World, statuses: CurrentStatuses, now: Date): number {
  let count = 0
  for (const obstacle of world.obstacles) {
    const keys = keyWorks(world, obstacle.id)
    const started = keys.some((w) => isStarted(statuses.get(w.id)?.status ?? 'not_started'))
    if (started && !obstacleOpen(world, obstacle.id, statuses)) count += 1
  }
  for (const work of world.works) {
    const record = statuses.get(work.id)
    if (!record) continue
    if (record.status === 'waiting' || isStale(world, record, now)) count += 1
  }
  for (const person of world.people) {
    if (personState(world, person.id, statuses, now).overloaded) count += 1
  }
  return count
}

// ── characters (slice 6b, #641) ──────────────────────────────────────────────

/** What `buildScene` hands its sprite list: a sprite before its art is resolved. */
type SpriteInput = Omit<
  SceneSprite,
  'depth' | 'src' | 'placeholder' | 'hidden' | 'look' | 'art'
> & {
  meaning: Meaning | null
  look?: SceneLook
  hidden?: boolean
  /** Draw order when it is not the screen row (a sleeper on its bench, a pile over its person). */
  depth?: number
}

/** A character's display width per action, at the design's scale (`round3/_src/scene.mjs`). */
const STAND_WIDTH: Record<Look, number> = { a: 76, b: 78, doctor: 64 }
const ACTION_WIDTH: Partial<Record<CharacterAction, number>> = { kneel: 100, carry: 90 }
/** The pose whose art draws an action: sleeping, buried and waiting people are the standing cut-out. */
const ART_POSE: Record<CharacterAction, 'stand' | 'kneel' | 'carry'> = {
  buried: 'stand',
  asleep: 'stand',
  kneel: 'kneel',
  carry: 'carry',
  wait: 'stand',
  stand: 'stand',
}

/** The pieces of a parts pile, in order (the 3b mockup's pile at the conveyor), with their widths. */
const PILE_PARTS: ReadonlyArray<readonly [ConveyorPart | 'crate', number]> = [
  ['panel-2', 93],
  ['crossbar-2', 94],
  ['crate', 92],
  ['panel-1', 98],
  ['panel-gear', 96],
  ['roller-2', 48],
  ['gear', 38],
  ['panel-3', 99],
  ['screws', 46],
  ['roller-1', 64],
]
const PAPER_WIDTH = 48

/**
 * The art's height over its width (the cut PNG in `public/p/world/`), so the
 * scene knows the box a sprite covers without loading it. Checked against the
 * files in world-characters.spec.
 */
export const ART_ASPECT: Readonly<Record<string, number>> = {
  'character/a/stand': 293 / 180,
  'character/a/kneel': 232 / 213,
  'character/a/carry': 292 / 216,
  'character/b/stand': 290 / 187,
  'character/doctor/stand': 305 / 172,
  'item/document': 155 / 149,
  'item/crate': 193 / 225,
  'item/key': 139 / 137,
  'conveyor-part/panel-1': 69 / 218,
  'conveyor-part/panel-2': 68 / 207,
  'conveyor-part/panel-3': 72 / 219,
  'conveyor-part/panel-gear': 79 / 214,
  'conveyor-part/crossbar-2': 65 / 208,
  'conveyor-part/roller-1': 71 / 135,
  'conveyor-part/roller-2': 64 / 89,
  'conveyor-part/gear': 68 / 72,
  'conveyor-part/screws': 49 / 99,
}

/**
 * The box a drawn sprite covers on the scene plane: a cut sprite stands on its
 * bottom-centre, a turned one is placed by its centre; the code-drawn bench and
 * empty chair by their stand-in's foot (`view/stand-ins.ts`).
 */
export function spriteBox(
  s: Pick<SceneSprite, 'x' | 'y' | 'width' | 'kind' | 'art'> & { rotation?: number },
): SceneBox {
  if (s.kind === 'bench') {
    // The bench stand-in: seat and back 188 wide over a body of 180, 110 tall.
    const k = s.width / 180
    return { left: s.x - 94 * k, right: s.x + 94 * k, top: s.y - 110 * k, bottom: s.y + 10 * k }
  }
  if (s.art === 'item/empty-chair') {
    // The empty-chair stand-in: the stool and the dashed figure, 140 × 165 over a body of 141.
    const k = s.width / 141
    return { left: s.x - 70 * k, right: s.x + 70 * k, top: s.y - 160 * k, bottom: s.y + 5 * k }
  }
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
  /** The figure with its pile or bench. */
  figure: SceneBox
  /** Its name tag. */
  tag: SceneBox
}

/** Space kept between packed boxes, and the packer's search step. */
const PACK_GAP = 8
const PACK_STEP = 4
/** The front line: where a spot's first characters stand, just in front of its base. */
const FRONT_Y = 4

/**
 * EARS-825/852: where several characters at one spot stand, as foot offsets
 * from the spot's anchor, in the given order. Each takes the first free place
 * on the front line — nearest the spot's middle, right before left — and only
 * when the front line is full steps back (up, behind the others, never onto the
 * street in front). No figure, pile, bench or tag meets another's or a
 * `blocked` box (the spot's own tag, things lying there), and none leaves
 * `area`. In a row behind, `behind: 'outer'` takes the outermost free place
 * instead, leaving the middle for a wide tag. A shape that fits nowhere gets `null`.
 */
export function packCharacters(
  shapes: readonly CharacterShape[],
  area: SceneBox,
  blocked: readonly SceneBox[],
  behind: 'inner' | 'outer' = 'inner',
): Array<{ x: number; y: number } | null> {
  const taken: SceneBox[] = blocked.map((b) => grow(b, PACK_GAP))
  const fits = (b: SceneBox) =>
    b.left >= area.left &&
    b.right <= area.right &&
    b.top >= area.top &&
    b.bottom <= area.bottom &&
    !taken.some((t) => boxesOverlap(t, b))
  const reach = Math.max(-area.left, area.right)
  // The front line first, then the nearest row behind (up) or in front (down,
  // where the ground allows — the capital's open square).
  const rows: number[] = [FRONT_Y]
  for (
    let n = 1;
    FRONT_Y - n * PACK_STEP >= area.top || FRONT_Y + n * PACK_STEP <= area.bottom;
    n += 1
  ) {
    rows.push(FRONT_Y - n * PACK_STEP, FRONT_Y + n * PACK_STEP)
  }
  return shapes.map((shape) => {
    for (const y of rows) {
      if (y + shape.figure.top < area.top || y + shape.tag.bottom > area.bottom) continue
      const outward = y === FRONT_Y || behind === 'inner'
      for (let n = 0; n * PACK_STEP <= reach; n += 1) {
        const d = outward ? n * PACK_STEP : reach - n * PACK_STEP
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

/** How much smaller a crowd that fits nowhere at full size is drawn, step by step — the last resort. */
const CROWD_SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6]

interface CharacterContext {
  push: (sprite: SpriteInput) => void
  anchorOf: (objectId: string) => { x: number; y: number } | undefined
  pitchOf: (objectId: string) => { x: number; y: number }
  laterOf: (objectId: string) => boolean
  /** The boxes of the things lying at a place (keys, documents, empty chairs). */
  lyingAt: (placeId: string) => readonly SceneBox[]
  /** The ground every street takes, edges included. */
  streets: readonly SceneBox[]
  capital: SceneRegion | undefined
}

/**
 * The ground of a spot its characters may take, relative to its anchor: its
 * share of the row between the neighbours, under the street of the row behind
 * (54 px wide), over the street in front.
 */
function spotArea(pitch: { x: number; y: number }, inCapital: boolean): SceneBox {
  // The capital's square around its castle; its streets are kept off by `blocked`.
  if (inCapital) return { left: -380, right: 380, top: -150, bottom: 260 }
  const half = pitch.x / 2 - 12
  return {
    left: -half,
    right: half,
    top: -(pitch.y - STREET_OFFSET - 27) + 6,
    bottom: STREET_OFFSET - 30,
  }
}

/**
 * EARS-852/825: the characters at one spot — a place, an obstacle, or the
 * capital's castle — stand on its ground, all of them in view: the front line
 * first, right and left of the spot's own name tag, then a row behind; nothing
 * covers a figure, a tag or the place's name. Every action is drawn by what the
 * figure does and what lies around it (EARS-850): no badge, icon or colour over
 * a head.
 */
function placeCharacters(world: World, plans: readonly CharacterPlan[], ctx: CharacterContext) {
  const people = new Map(world.people.map((p) => [p.id, p]))
  const titles = new Map<string, string>()
  for (const p of world.places) titles.set(p.id, p.title)
  for (const o of world.obstacles) titles.set(o.id, o.title)

  const groups = new Map<string, CharacterPlan[]>()
  for (const plan of plans) {
    const key = plan.spot.kind === 'capital' ? '' : plan.spot.id
    groups.set(key, [...(groups.get(key) ?? []), plan])
  }

  for (const [key, group] of groups) {
    const inCapital = key === ''
    const capital = ctx.capital
    const anchor = inCapital
      ? (capital?.landmark ?? (capital ? { x: capital.cx, y: capital.cy } : undefined))
      : ctx.anchorOf(key)
    if (!anchor) continue
    const pitch = inCapital ? { x: 640, y: SCENE_CELL * SCENE_TILT } : ctx.pitchOf(key)
    const later = !inCapital && ctx.laterOf(key)
    const look: SceneLook = later ? 'grey' : 'full'
    const area = spotArea(pitch, inCapital)

    // The spot's own tag (or the capital's plate under its castle) and the
    // things lying there stay clear.
    const blocked: SceneBox[] = []
    if (inCapital && capital?.landmark) {
      // The capital's plate is set larger (22 px lettering, wider board) than a tag.
      const half = (capital.title.length * 13 + 40) / 2 + 4
      const top = capital.plate.y - anchor.y - 4
      blocked.push({ left: -half, right: half, top, bottom: top + 52 })
    } else if (!inCapital) {
      const own = titles.get(key)
      if (own) blocked.push(tagBox(own, 0, 10))
      for (const b of ctx.lyingAt(key)) blocked.push(shift(b, -anchor.x, -anchor.y))
    }
    for (const b of ctx.streets) blocked.push(shift(b, -anchor.x, -anchor.y))

    // The widest (figure or tag) go first, so the narrow ones fill the gaps
    // they leave; failing that, the narrow ones first, so they keep the front line.
    const widestFirst = group
      .map((plan, i) => {
        const person = people.get(plan.personId)!
        const { figure, tag } = characterShape(plan, person, 1)
        return { plan, i, person, wide: Math.max(figure.right - figure.left, tag.right - tag.left) }
      })
      .sort((a, b) => b.wide - a.wide || a.i - b.i)
    const orders = [widestFirst, [...widestFirst].reverse()]

    let spots: Array<{ x: number; y: number } | null> = []
    let scale = 1
    let order = widestFirst
    // Full size first; a row behind from the middle, else from the edges.
    search: for (scale of CROWD_SCALES) {
      for (order of orders) {
        const shapes = order.map((m) => characterShape(m.plan, m.person, scale))
        for (const behind of ['inner', 'outer'] as const) {
          spots = packCharacters(shapes, area, blocked, behind)
          if (spots.every(Boolean)) break search
        }
      }
    }
    // More than the ground holds even drawn smaller: the crowd spills over its
    // edges rather than stand on one another.
    for (let spill = 1; spill <= 4 && !spots.every(Boolean); spill += 1) {
      const wider = grow(area, spill * 120)
      spots = packCharacters(
        order.map((m) => characterShape(m.plan, m.person, scale)),
        { ...wider, bottom: area.bottom },
        blocked,
      )
    }
    order.forEach((m, i) => {
      const spot = spots[i] ?? { x: area.right, y: FRONT_Y }
      const at = { x: anchor.x + spot.x, y: anchor.y + spot.y }
      // The front line stands in its screen row, in front of the spot's own
      // drawing; a row behind is drawn over the drawing too, under the front line.
      const depth = spot.y >= FRONT_Y ? at.y : anchor.y + 1 + (spot.y + 400) / 1000
      const toward: -1 | 1 = spot.x > 0 ? -1 : 1
      for (const sprite of characterSprites(m.plan, m.person, at, scale, look, toward, depth)) {
        ctx.push(sprite)
      }
    })
  }
}

/** The figure (with its pile or bench) and the tag a character takes, relative to its foot. */
function characterShape(
  plan: CharacterPlan,
  person: World['people'][number],
  scale: number,
): CharacterShape {
  const sprites = characterSprites(plan, person, { x: 0, y: 0 }, scale, 'full', 1, 0)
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
  scale: number,
  look: SceneLook,
  toward: -1 | 1,
  depth: number,
): SpriteInput[] {
  const pose = ART_POSE[plan.action]
  // A look with no cut art for this pose yet borrows look A's (sheet B cuts
  // kneel and carry for A only) so the action still reads; sheet 2 (#636) adds
  // the rest. A look's standing figure always exists.
  const exact: Meaning = { kind: 'character', look: person.look, pose }
  const meaning: Meaning =
    pose !== 'stand' && spriteFor(exact).placeholder
      ? { kind: 'character', look: 'a', pose }
      : exact
  const base = {
    key: `character:${person.id}`,
    objectId: person.id,
    kind: 'character' as const,
    meaning,
    look,
    pose: plan.action,
    toward,
    label: person.name,
  }
  const k = (n: number) => Math.round(n * scale)
  const standWidth = STAND_WIDTH[person.look]

  if (plan.action === 'asleep') {
    // EARS-854: lying on a bench at the place (the 3b mockup: the standing
    // cut-out turned onto its side over the seat).
    return [
      {
        key: `bench:${person.id}`,
        objectId: person.id,
        kind: 'bench',
        meaning: null,
        ...at,
        width: k(WIDTH.bench),
        look,
        depth,
      },
      {
        ...base,
        x: at.x - k(4),
        y: at.y - k(WIDTH.bench * 0.52),
        width: k(standWidth - 6),
        rotation: -84,
        labelY: at.y + 10,
        depth: depth + 0.0005,
      },
    ]
  }

  if (plan.action === 'buried') {
    // EARS-855: the standing figure sunk into a pile of the place's material in
    // front of it — three pieces more for each work over the threshold.
    const sprites: SpriteInput[] = [{ ...base, ...at, width: k(standWidth), depth }]
    const papers = plan.material !== 'parts'
    const count = Math.min(21, 6 + 3 * plan.overBy)
    const layers = Math.ceil(count / 3)
    for (let i = 0; i < count; i += 1) {
      const layer = Math.floor(i / 3)
      const col = (i % 3) - 1
      const [piece, width] = papers
        ? (['document', PAPER_WIDTH] as const)
        : PILE_PARTS[i % PILE_PARTS.length]
      sprites.push({
        key: `pile:${person.id}:${i}`,
        objectId: person.id,
        kind: 'pile',
        meaning:
          piece === 'document' || piece === 'crate'
            ? { kind: 'item', item: piece }
            : { kind: 'conveyor-part', part: piece },
        x: at.x + k(col * (papers ? 30 : 40) + (layer % 2 === 0 ? -8 : 10)),
        y: at.y + k(10 - layer * (papers ? 20 : 24)),
        width: k(width),
        rotation: ((i * 37) % 31) - 15,
        look,
        // Over the person; the bottom layers in front of the upper ones.
        depth: depth + 0.0001 * (1 + (layers - layer) + i * 0.01),
      })
    }
    return sprites
  }

  return [
    {
      ...base,
      ...at,
      width: k(ACTION_WIDTH[plan.action] ?? standWidth),
      depth,
      ...(plan.action === 'kneel' ? { motion: 'working' as const } : {}),
      ...(plan.action === 'wait' ? { motion: 'impatient' as const } : {}),
    },
  ]
}
