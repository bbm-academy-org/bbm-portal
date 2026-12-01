import {
  CONVEYOR_PART_IDS,
  meaningKey,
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
  kind: 'place' | 'conveyor' | 'part' | 'obstacle' | 'goal' | 'key' | 'chair'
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
const WIDTH = { conveyor: 240, goal: 120, key: 50, chair: 84 }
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
  // Right and left of a place at different heights: a place's right slots and
  // its right neighbour's left slots share one gap, so they never share a height.
  [0.5, 0.28],
  [-0.5, 0],
  [0.5, -0.3],
  [-0.5, -0.6],
  [0.22, 0.3],
  [-0.22, 0.3],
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
  const anchorOf = (objectId: string) => anchors.get(objectId)!
  const fogOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.fogged === true
  const laterOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.later === true

  const push = (
    sprite: Omit<SceneSprite, 'depth' | 'src' | 'placeholder' | 'hidden' | 'look' | 'art'> & {
      meaning: Meaning | null
      look?: SceneLook
      hidden?: boolean
    },
  ) => {
    const { meaning, ...rest } = sprite
    const resolved = meaning ? spriteFor(meaning) : { src: '', placeholder: false }
    sprites.push({
      ...rest,
      src: resolved.src,
      placeholder: resolved.placeholder,
      art: meaning ? meaningKey(meaning) : rest.kind,
      depth: rest.y,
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
    const ring = Math.floor(n / ITEM_SLOTS.length) * 0.14
    const base = anchorOf(placeId)
    const pitch = pitchOf.get(regionOf.get(placeId) ?? '') ?? {
      x: SCENE_CELL,
      y: SCENE_CELL * SCENE_TILT,
    }
    return {
      x: base.x + (dx + Math.sign(dx) * ring) * pitch.x,
      y: base.y + (dy - ring) * pitch.y,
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
  const small = s.kind === 'key' || s.kind === 'chair' || s.kind === 'part'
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
