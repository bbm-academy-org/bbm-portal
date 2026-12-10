import { personState, waitTarget, type CurrentStatuses } from './derive'
import { materialOf, type Material, type World } from './schema'

/**
 * The per-person action of slice 6b (spec 633 §F, #641) — pure: what each
 * person of the shown world is doing and where, derived from the current
 * statuses only. The scene (`scene.ts`) turns it into sprites; this module
 * decides nothing about pixels.
 *
 * Owner ruling 2026-11-30 (EARS-850): a character's state is read from what the
 * character does — never from a badge or an icon. So the result is an action
 * and a spot, and carries no status, no colour and no score (EARS-856).
 */

/**
 * - `buried` — overloaded: under a pile of the spot's material (EARS-855);
 * - `asleep` — the shown work is stale: asleep in an armchair (EARS-854);
 * - `kneel` — «в работе»: kneeling and working with a tool (EARS-857);
 * - `carry` — «несу результат»: carrying a document (EARS-857);
 * - `wait` — «жду другую сторону»: at the obstacle, looking at it, impatient (EARS-857);
 * - `stand` — no active current work: standing in the capital (EARS-853).
 */
export const CHARACTER_ACTIONS = ['buried', 'asleep', 'kneel', 'carry', 'wait', 'stand'] as const
export type CharacterAction = (typeof CHARACTER_ACTIONS)[number]

/** Where a character is drawn: a place, an obstacle, or the capital. */
export type CharacterSpot =
  { kind: 'place'; id: string } | { kind: 'obstacle'; id: string } | { kind: 'capital' }

export interface CharacterPlan {
  personId: string
  action: CharacterAction
  spot: CharacterSpot
  /** The shown work (null in the capital). */
  workId: string | null
  /** What the pile is made of — only while `buried`. */
  material: Material | null
  /** How far over the overload threshold (0 unless `buried`) — the pile's height. */
  overBy: number
}

/**
 * EARS-852: one plan per person, in file order. The spot is the shown work's
 * place, or — while that work is «жду другую сторону» — the obstacle it waits
 * on; the action is chosen in this order: overloaded → buried; else the shown
 * work stale → asleep; else the shown work's status action.
 */
export function characterPlans(
  world: World,
  statuses: CurrentStatuses,
  now: Date,
): CharacterPlan[] {
  const places = new Map(world.places.map((p) => [p.id, p]))
  const obstacles = new Set(world.obstacles.map((o) => o.id))
  return world.people.map((person) => {
    const state = personState(world, person.id, statuses, now)
    const work = state.shownWork
    if (!work) {
      return {
        personId: person.id,
        action: 'stand',
        spot: { kind: 'capital' },
        workId: null,
        material: null,
        overBy: 0,
      }
    }
    const status = statuses.get(work.id)?.status
    let spot: CharacterSpot = { kind: 'place', id: work.place }
    if (status === 'waiting') {
      const target = waitTarget(work)
      if (target.kind === 'obstacle' && obstacles.has(target.id)) {
        spot = { kind: 'obstacle', id: target.id }
      } else if (target.kind === 'place') {
        spot = { kind: 'place', id: target.id }
      }
    }
    const action: CharacterAction = state.overloaded
      ? 'buried'
      : state.stale
        ? 'asleep'
        : status === 'delivering'
          ? 'carry'
          : status === 'waiting'
            ? 'wait'
            : 'kneel'
    const place = places.get(work.place)
    return {
      personId: person.id,
      action,
      spot,
      workId: work.id,
      // The pile is the material of the shown work's PLACE, also at an obstacle.
      material: action === 'buried' ? (place ? materialOf(place) : 'papers') : null,
      overBy: action === 'buried' ? state.overBy : 0,
    }
  })
}

/**
 * EARS-820/825: who can ever be drawn at each place or obstacle — read from the
 * file alone, never from statuses or the time: a person may stand at the place
 * of any of their works, and at the obstacle any of them waits on while «жду
 * другую сторону» (`waitTarget`). The scene sizes each yard for this crowd, so
 * a status change or a passing day never moves a building or a street.
 * Person ids per spot id, in file order.
 */
export function possibleCrowds(world: World): Map<string, string[]> {
  const obstacles = new Set(world.obstacles.map((o) => o.id))
  const spots = new Map<string, Set<string>>()
  const add = (spot: string, person: string) =>
    spots.set(spot, (spots.get(spot) ?? new Set()).add(person))
  for (const work of world.works) {
    if (!work.person) continue
    add(work.place, work.person)
    const target = waitTarget(work)
    if (target.kind === 'place' || obstacles.has(target.id)) add(target.id, work.person)
  }
  const order = new Map(world.people.map((p, i) => [p.id, i]))
  return new Map(
    [...spots].map(([spot, who]) => [
      spot,
      [...who].filter((id) => order.has(id)).sort((a, b) => order.get(a)! - order.get(b)!),
    ]),
  )
}
