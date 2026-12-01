import {
  CONVEYOR_PART_IDS,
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

/** Screen pixels per world-grid cell along a row. */
export const SCENE_CELL = 160
/** «Top-down with a slight tilt» (EARS-831): rows are foreshortened, columns are not. */
export const SCENE_TILT = 0.78

/** The centre of a world-grid cell on the scene plane. */
export function project(cell: { x: number; y: number }): { x: number; y: number } {
  return {
    x: cell.x * SCENE_CELL + SCENE_CELL / 2,
    y: (cell.y * SCENE_CELL + SCENE_CELL / 2) * SCENE_TILT,
  }
}

export interface SceneRegion {
  id: string
  title: string
  /** Top-left corner and size on the scene plane. */
  x: number
  y: number
  width: number
  height: number
  /** Centre — where roads meet the region. */
  cx: number
  cy: number
  capital: boolean
  /** Covered by fog now (EARS-835): marked `fog` and no started current work in it. */
  fogged: boolean
  /** Marked as a later stage (EARS-837): drawn grey. */
  later: boolean
}

export interface SceneRoad {
  /** The region the road leads to from the capital (EARS-836). */
  region: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  later: boolean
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
  sprites: SceneSprite[]
  /** Where the camera starts: the capital's centre. */
  start: { x: number; y: number }
}

// Every object is narrower than a cell, so objects in neighbouring cells never cover each other (EARS-823).
const WIDTH = { place: 118, conveyor: 132, part: 40, obstacle: 118, goal: 80, key: 40, chair: 44 }

/** Offsets (in cells) of the things lying at a place, so they never cover it or each other. */
const ITEM_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [0.55, 0.3],
  [-0.55, 0.3],
  [0.7, -0.15],
  [-0.7, -0.15],
  [0.2, 0.45],
  [-0.2, 0.45],
]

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

  const regions: SceneRegion[] = world.regions.map((region) => {
    const placed = layout.regions[region.id]
    const topLeft = { x: placed.x * SCENE_CELL, y: placed.y * SCENE_CELL * SCENE_TILT }
    const width = placed.size * SCENE_CELL
    const height = placed.size * SCENE_CELL * SCENE_TILT
    return {
      id: region.id,
      title: region.title,
      ...topLeft,
      width,
      height,
      cx: topLeft.x + width / 2,
      cy: topLeft.y + height / 2,
      capital: region.capital === true,
      fogged: region.fog === true && !startedIn.has(region.id),
      later: region.stage === 'later',
    }
  })
  const regionById = new Map(regions.map((r) => [r.id, r]))
  const capital = regions.find((r) => r.capital) ?? regions[0]

  const roads: SceneRoad[] = world.regions
    .filter((r) => r.road === true && r.id !== capital?.id)
    .map((r) => {
      const to = regionById.get(r.id)!
      return {
        region: r.id,
        from: { x: capital.cx, y: capital.cy },
        to: { x: to.cx, y: to.cy },
        later: to.later,
      }
    })

  const sprites: SceneSprite[] = []
  const anchorOf = (objectId: string) => {
    const placed = layout.objects[objectId]
    const centre = project(placed)
    // Bottom-centre of the cell's footprint, so a tall sprite stands on its cell.
    return { x: centre.x, y: centre.y + (SCENE_CELL * SCENE_TILT) / 2 - 8 }
  }
  const fogOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.fogged === true
  const laterOf = (objectId: string) => regionById.get(regionOf.get(objectId) ?? '')?.later === true

  const push = (
    sprite: Omit<SceneSprite, 'depth' | 'src' | 'placeholder' | 'hidden' | 'look'> & {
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
    const ring = Math.floor(n / ITEM_SLOTS.length) * 0.25
    const base = anchorOf(placeId)
    return {
      x: base.x + (dx + Math.sign(dx) * ring) * SCENE_CELL,
      y: base.y + (dy + ring) * SCENE_CELL * SCENE_TILT,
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
          // loose ones lie scattered below it, with gaps between them.
          const inRow = { x: at.x + (i - (parts.length - 1) / 2) * 46, y: at.y - 14 }
          const scatter = {
            x: at.x + (i - (parts.length - 1) / 2) * 58 + (i % 2 === 0 ? -8 : 8),
            y: at.y + 34 + (i % 2) * 22,
          }
          push({
            key: `part:${work.id}`,
            objectId: place.id,
            kind: 'part',
            meaning: { kind: 'conveyor-part', part },
            ...(done ? inRow : scatter),
            width: WIDTH.part,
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
      width: WIDTH.place,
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
      width: WIDTH.obstacle,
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
  return {
    width,
    height,
    regions,
    roads,
    sprites,
    start: capital ? { x: capital.cx, y: capital.cy } : { x: width / 2, y: height / 2 },
  }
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
