import {
  currentStatuses,
  goalProgress,
  keyWorks,
  obstacleOpen,
  recipe,
  WORK_STATUS_LABELS,
  type WorkStatus,
} from './derive'
import { revealedGround } from './fog'
import type { WorldLayout } from './placement'
import type { Place, Work, World } from './schema'

/**
 * The game panels' models (spec 633 slice 6c, #642) — pure functions from the
 * shown world and the saved statuses to what the work card (EARS-861), the
 * person's list (EARS-860), the obstacle's keys (EARS-849), the goal's recipe
 * (EARS-845) and the atlas (EARS-868) show. Built on the server next to the
 * scene and handed to the client as plain data; the panels only paint them.
 *
 * Only CURRENT works count: a saved status of an id no longer in the file is
 * left out (EARS-867) and comes back when the id returns.
 */

/** A saved status as the panels need it (`WorkStatusView` of the status service). */
export interface PanelStatus {
  status: WorkStatus
  /** The optimistic-lock version the card writes against; 0 = never changed. */
  version: number
  changedBy: string | null
  changedAt: Date | string | null
}

export interface WorkCardModel {
  id: string
  title: string
  /** The place's title (EARS-861 «place»). */
  place: string
  /** The place's id — what the scene lights when the work has no sprite of its own. */
  placeId: string
  region: string
  /** Null — nobody does it (an empty chair, EARS-847). */
  person: string | null
  status: WorkStatus
  version: number
  changedBy: string | null
  /** «28 ноября, 14:05», Moscow time; null when never changed. */
  changedAt: string | null
  /** False in the public example (EARS-869): the card shows the status, the picker is off. */
  editable: boolean
}

/** One row of a list panel: a work with where it is, who does it and its status. */
export interface WorkRow {
  id: string
  title: string
  place: string
  person: string | null
  status: WorkStatus
}

export interface PersonPanelModel {
  id: string
  name: string
  works: WorkRow[]
}

export interface KeysPanelModel {
  id: string
  title: string
  region: string
  open: boolean
  keys: WorkRow[]
}

/** The item a recipe slot shows (a sprite in `public/p/world/`). */
export type RecipeItem = 'document' | 'conveyor-assembled' | 'doctor-stand'

export interface RecipeSlot {
  workId: string
  title: string
  /** Who makes it; «стул пустой» when nobody does. */
  who: string
  done: boolean
  /** Not done and nobody does it. */
  nobody: boolean
  /** What the slot says: «готово», «в работе», «ждёт: …», «никто не взялся». */
  state: string
  item: RecipeItem
}

export interface RecipePanelModel {
  id: string
  title: string
  region: string
  done: number
  total: number
  slots: RecipeSlot[]
}

export interface AtlasModel {
  goals: Array<{ id: string; title: string; done: number; total: number }>
  obstacles: Array<{ id: string; title: string; open: boolean }>
  people: Array<{ id: string; name: string; works: number }>
  /**
   * The places on revealed ground with works nobody does that are neither a
   * key nor a recipe input — works no person's list, keys panel or recipe
   * reaches (#720) — each with those works, in the file's order.
   */
  places: Array<{
    id: string
    title: string
    works: Array<{ id: string; title: string; status: WorkStatus }>
  }>
}

export interface WorldPanels {
  /** The shown world is the public example: nothing can be changed (EARS-869). */
  example: boolean
  /** The five status names, for the client (which never imports the world library's values). */
  labels: Record<WorkStatus, string>
  cards: Record<string, WorkCardModel>
  people: Record<string, PersonPanelModel>
  obstacles: Record<string, KeysPanelModel>
  goals: Record<string, RecipePanelModel>
  atlas: AtlasModel
}

const NEVER: PanelStatus = { status: 'not_started', version: 0, changedBy: null, changedAt: null }

const DAY = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: 'numeric',
  month: 'long',
})
const TIME = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  hour: '2-digit',
  minute: '2-digit',
})

function when(value: Date | string | null): string | null {
  if (value === null) return null
  const date = new Date(value)
  return `${DAY.format(date)}, ${TIME.format(date)}`
}

/** What a missing recipe slot says. */
function slotState(world: World, work: Work, status: WorkStatus): string {
  if (status === 'waiting') {
    const target = world.obstacles.find((o) => o.id === (work.waits_on ?? work.opens))
    return target ? `ждёт: ${target.title}` : 'ждёт другую сторону'
  }
  if (status === 'delivering') return 'несёт результат'
  return WORK_STATUS_LABELS[status]
}

function itemOf(place: Place | undefined): RecipeItem {
  if (place?.kind === 'conveyor') return 'conveyor-assembled'
  if (place?.kind === 'town') return 'doctor-stand'
  return 'document'
}

export function worldPanels(
  world: World,
  saved: ReadonlyMap<string, PanelStatus>,
  options: { example: boolean; layout: WorldLayout },
): WorldPanels {
  const statusOf = (id: string): PanelStatus => saved.get(id) ?? NEVER
  const current = currentStatuses(
    world,
    new Map(world.works.map((w) => [w.id, { status: statusOf(w.id).status, changedAt: null }])),
  )
  // EARS-868: the atlas lists only the obstacles on revealed ground (#671).
  const ground = revealedGround(world, options.layout, current)
  const revealed = (id: string) => {
    const o = options.layout.objects[id]
    return o !== undefined && ground.has(o)
  }
  const places = new Map(world.places.map((p) => [p.id, p]))
  const regions = new Map(world.regions.map((r) => [r.id, r.title]))
  const people = new Map(world.people.map((p) => [p.id, p.name]))
  const personOf = (work: Work) => (work.person ? (people.get(work.person) ?? null) : null)

  const row = (work: Work): WorkRow => ({
    id: work.id,
    title: work.title,
    place: places.get(work.place)?.title ?? work.place,
    person: personOf(work),
    status: statusOf(work.id).status,
  })

  const cards: Record<string, WorkCardModel> = {}
  for (const work of world.works) {
    const s = statusOf(work.id)
    const place = places.get(work.place)
    cards[work.id] = {
      id: work.id,
      title: work.title,
      place: place?.title ?? work.place,
      placeId: work.place,
      region: (place && regions.get(place.region)) ?? '',
      person: personOf(work),
      status: s.status,
      version: s.version,
      changedBy: s.changedBy,
      changedAt: when(s.changedAt),
      editable: !options.example,
    }
  }

  const personPanels: Record<string, PersonPanelModel> = {}
  for (const person of world.people) {
    personPanels[person.id] = {
      id: person.id,
      name: person.name,
      works: world.works.filter((w) => w.person === person.id).map(row),
    }
  }

  const obstacles: Record<string, KeysPanelModel> = {}
  for (const obstacle of world.obstacles) {
    obstacles[obstacle.id] = {
      id: obstacle.id,
      title: obstacle.title,
      region: regions.get(obstacle.region) ?? '',
      open: obstacleOpen(world, obstacle.id, current),
      keys: keyWorks(world, obstacle.id).map(row),
    }
  }

  const goals: Record<string, RecipePanelModel> = {}
  for (const goal of world.goals) {
    const progress = goalProgress(world, goal.id, current)
    goals[goal.id] = {
      id: goal.id,
      title: goal.title,
      region: regions.get(goal.region) ?? '',
      ...progress,
      slots: recipe(world, goal.id).map((work) => {
        const status = statusOf(work.id).status
        const who = personOf(work)
        const done = status === 'done'
        const nobody = !done && who === null
        return {
          workId: work.id,
          title: work.title,
          who: who ?? 'стул пустой',
          done,
          nobody,
          state:
            nobody && status === 'not_started' ? 'никто не взялся' : slotState(world, work, status),
          item: itemOf(places.get(work.place)),
        }
      }),
    }
  }

  return {
    example: options.example,
    labels: { ...WORK_STATUS_LABELS },
    cards,
    people: personPanels,
    obstacles,
    goals,
    atlas: {
      goals: world.goals.map((g) => ({
        id: g.id,
        title: g.title,
        done: goals[g.id].done,
        total: goals[g.id].total,
      })),
      obstacles: world.obstacles
        .filter((o) => revealed(o.id))
        .map((o) => ({
          id: o.id,
          title: o.title,
          open: obstacles[o.id].open,
        })),
      people: world.people.map((p) => ({
        id: p.id,
        name: p.name,
        works: personPanels[p.id].works.length,
      })),
      places: world.places
        .filter((place) => revealed(place.id))
        .map((place) => ({
          id: place.id,
          title: place.title,
          works: world.works
            .filter((w) => w.place === place.id && !w.person && !w.opens && !w.fills)
            .map((w) => ({ id: w.id, title: w.title, status: statusOf(w.id).status })),
        }))
        .filter((place) => place.works.length > 0),
    },
  }
}
