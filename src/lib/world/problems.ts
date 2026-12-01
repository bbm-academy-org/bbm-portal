import {
  isStale,
  isStarted,
  keyWorks,
  obstacleOpen,
  personState,
  waitTarget,
  type CurrentStatuses,
} from './derive'
import type { Work, World } from './schema'

/**
 * The problems list of «Что мешает» (spec 633 slice 6d, #643; EARS-881/858/882)
 * — pure: from the shown world, the current statuses and the time to the rows
 * the panel shows, each with the place the camera flies to. Stale and overload
 * are read through `isStale` / `personState` (derive.ts) — the same rules the
 * characters use, so the list and the scene never disagree.
 *
 * Kinds, in this order: a closed obstacle with a started key; a work «жду
 * другую сторону»; a stale work (the shown one — whose person sleeps — and,
 * only here, the others: EARS-858); an overloaded person. A waiting work that is
 * also stale is listed once, as waiting. Only CURRENT works count (EARS-867).
 */

export type ProblemKind = 'locked' | 'waiting' | 'stale' | 'overloaded'

/** Where the camera flies (EARS-882) — the panels' focus of the same object. */
export type ProblemTarget =
  | { kind: 'obstacle'; id: string }
  | { kind: 'person'; id: string }
  | { kind: 'work'; id: string; placeId: string }

export interface Problem {
  /** `<kind>:<object id>` — stable across re-reads, so a selected row stays selected. */
  id: string
  kind: ProblemKind
  /** The type label above the title. */
  label: string
  title: string
  /** One line: why it is a problem. */
  reason: string
  target: ProblemTarget
}

const LABELS: Record<ProblemKind, string> = {
  locked: 'Закрытый замок',
  waiting: 'Жду другую сторону',
  stale: 'Давно не двигалось',
  overloaded: 'Перегружен',
}

const DAY = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: 'numeric',
  month: 'long',
})

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

export function worldProblems(world: World, statuses: CurrentStatuses, now: Date): Problem[] {
  const status = (id: string) => statuses.get(id)?.status ?? 'not_started'
  const people = new Map(world.people.map((p) => [p.id, p.name]))
  const places = new Map(world.places.map((p) => [p.id, p.title]))
  const obstacles = new Map(world.obstacles.map((o) => [o.id, o.title]))
  const personOf = (work: Work) => (work.person ? (people.get(work.person) ?? null) : null)
  const out: Problem[] = []
  const add = (kind: ProblemKind, objectId: string, rest: Omit<Problem, 'id' | 'kind' | 'label'>) =>
    out.push({ id: `${kind}:${objectId}`, kind, label: LABELS[kind], ...rest })

  for (const obstacle of world.obstacles) {
    const keys = keyWorks(world, obstacle.id)
    if (!keys.some((w) => isStarted(status(w.id))) || obstacleOpen(world, obstacle.id, statuses)) {
      continue
    }
    const open = keys.filter((w) => isStarted(status(w.id)) && status(w.id) !== 'done')
    const done = keys.filter((w) => status(w.id) === 'done').length
    add('locked', obstacle.id, {
      title: obstacle.title,
      reason:
        keys.length === 1 && open.length === 1
          ? `Ключ «${open[0].title}» начат, но не готов`
          : `Готово ключей: ${done} из ${keys.length}`,
      target: { kind: 'obstacle', id: obstacle.id },
    })
  }

  for (const work of world.works) {
    const record = statuses.get(work.id)
    if (record?.status !== 'waiting') continue
    const at = waitTarget(work)
    const onObstacle = at.kind === 'obstacle' && obstacles.has(at.id)
    const where = onObstacle ? obstacles.get(at.id)! : (places.get(at.id) ?? at.id)
    const since = record.changedAt === null ? '' : `с ${DAY.format(new Date(record.changedAt))}`
    const person = personOf(work)
    add('waiting', work.id, {
      title: person ? `${person} ждёт: ${where}` : work.title,
      reason: person
        ? [work.title, since && `ждёт ${since}`].filter(Boolean).join(', ')
        : [`Ждёт: ${where}`, since].filter(Boolean).join(', '),
      target: onObstacle
        ? { kind: 'obstacle', id: at.id }
        : { kind: 'work', id: work.id, placeId: at.kind === 'place' ? at.id : work.place },
    })
  }

  for (const work of world.works) {
    const record = statuses.get(work.id)
    if (!record || record.status === 'waiting' || !isStale(world, record, now)) continue
    const days = Math.floor((now.getTime() - new Date(record.changedAt!).getTime()) / 86_400_000)
    // The shown work's person sleeps on a sofa at it: light the sleeper. Any
    // other stale work is drawn nowhere (EARS-858): light the work or its place.
    const asleep =
      work.person !== undefined &&
      personState(world, work.person, statuses, now).shownWork?.id === work.id
    add('stale', work.id, {
      title: work.title,
      reason: `${personOf(work) ?? 'никто не взялся'}, без изменений ${days} ${plural(days, 'день', 'дня', 'дней')}`,
      target: asleep
        ? { kind: 'person', id: work.person! }
        : { kind: 'work', id: work.id, placeId: work.place },
    })
  }

  for (const person of world.people) {
    const state = personState(world, person.id, statuses, now)
    if (!state.overloaded) continue
    const n = state.activeWorks.length
    add('overloaded', person.id, {
      title: person.name,
      reason: `${n} ${plural(n, 'текущая работа', 'текущие работы', 'текущих работ')} одновременно`,
      target: { kind: 'person', id: person.id },
    })
  }

  return out
}
