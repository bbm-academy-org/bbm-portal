import { isNode, LineCounter, parseDocument, type Document } from 'yaml'
import { z } from 'zod'

import { placeWorld, type WorldLayout } from './placement'
import {
  PLACEABLE_LISTS,
  WORK_ROLES,
  worldSchema,
  type Placeable,
  type PlaceableList,
  type World,
} from './schema'

/**
 * YAML text → a validated, placed world, or the Russian reasons it is not one
 * (spec 633 «The world file», EARS-810/814/818/819, #638).
 *
 * Pure (no I/O): the loader, the tests and any future CLI share one judgement.
 * Every error names the object id where there is one and the line of the file
 * it sits on (EARS-814), so whoever broke the file — a person or an agent —
 * finds the place. Three passes, each only when the previous one is clean:
 * YAML syntax → the schema (strict, catalogue enums) → cross-checks over the
 * whole file (ids, cells, references, `near` chains, roles, served objects)
 * → placement (pins, fitting — `./placement.ts`).
 */

export type WorldParseResult =
  { ok: true; world: World; layout: WorldLayout } | { ok: false; errors: string[] }

const LISTS = ['regions', 'people', 'places', 'works', 'obstacles', 'goals'] as const
type ListName = (typeof LISTS)[number]

const LIST_RU: Record<ListName, string> = {
  regions: 'регион',
  people: 'человек',
  places: 'место',
  works: 'работа',
  obstacles: 'препятствие',
  goals: 'цель',
}

const TYPE_RU: Record<string, string> = {
  array: 'список',
  object: 'набор полей',
  string: 'текст',
  number: 'число',
  boolean: 'да/нет',
  null: 'пустое значение',
}

function typeOf(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

/** Russian fallback for zod's built-in messages; the schema's own messages win. */
const ruErrors = z.locales.ru().localeError

/** Finds the line of a path in the YAML document, walking up to the nearest node that has one. */
class Locator {
  constructor(
    private readonly doc: Document,
    private readonly lines: LineCounter,
  ) {}

  line(path: readonly PropertyKey[]): number | null {
    for (let n = path.length; n >= 0; n--) {
      const node = this.doc.getIn(path.slice(0, n) as unknown[], true)
      if (isNode(node) && node.range) return this.lines.linePos(node.range[0]).line
    }
    return null
  }

  /** The line of the object at `list[index]`. */
  objectLine(list: string, index: number): number | null {
    return this.line([list, index])
  }
}

function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((segment, i) =>
      typeof segment === 'number' ? `[${segment}]` : `${i === 0 ? '' : '.'}${String(segment)}`,
    )
    .join('')
}

/** «строка 12, работа «key»» — the place of an error, as precise as the file allows. */
function where(line: number | null, label: string): string {
  return line ? `строка ${line}, ${label}` : label
}

function objectLabel(data: unknown, path: readonly PropertyKey[]): string | null {
  const [list, index] = path
  if (typeof list !== 'string' || typeof index !== 'number') return null
  if (!(LISTS as readonly string[]).includes(list)) return null
  const item = (data as Record<string, unknown[]> | null)?.[list]?.[index]
  const id = (item as { id?: unknown } | undefined)?.id
  return typeof id === 'string' || typeof id === 'number'
    ? `${LIST_RU[list as ListName]} «${id}» (${list}[${index}])`
    : `${list}[${index}]`
}

function formatIssue(issue: z.core.$ZodIssue, data: unknown, locator: Locator): string {
  const path = issue.path
  const owner = objectLabel(data, path)
  const rest = owner ? path.slice(2) : path
  const field = rest.length > 0 ? formatPath(rest) : ''
  const label =
    owner && field
      ? `${owner}.${field}`
      : owner || (path.length > 0 ? formatPath(path) : '(корень файла)')
  const at = where(locator.line(path), label)

  if (issue.code === 'invalid_type') {
    const input = (issue as { input?: unknown }).input
    if (input === undefined) return `${at}: обязательное поле не заполнено`
    if (issue.message && !issue.message.startsWith('Неверный')) return `${at}: ${issue.message}`
    const expected = TYPE_RU[issue.expected] ?? issue.expected
    const got = TYPE_RU[typeOf(input)] ?? typeOf(input)
    return `${at}: ожидается ${expected}, а в файле — ${got}`
  }
  if (issue.code === 'unrecognized_keys') {
    return `${at}: неизвестное поле ${issue.keys.map((k) => `«${k}»`).join(', ')}`
  }
  return `${at}: ${issue.message}`
}

interface Indexed<T> {
  list: ListName
  index: number
  object: T
}

/** EARS-810 / EARS-819 and the capital — everything that needs the whole file in view. */
function crossChecks(world: World, locator: Locator): string[] {
  const errors: string[] = []
  const at = (list: ListName, index: number, id: string) =>
    where(locator.objectLine(list, index), `${LIST_RU[list]} «${id}»`)

  // Ids are unique across the whole file: one id, one thing (a reused work id inherits a status).
  const seen = new Map<string, Indexed<unknown>>()
  for (const list of LISTS) {
    ;(world[list] as Array<{ id: string }>).forEach((object, index) => {
      const first = seen.get(object.id)
      if (first) {
        errors.push(
          `${at(list, index, object.id)}: id «${object.id}» повторяется — уже занят: ${LIST_RU[first.list]} (${first.list}[${first.index}])`,
        )
      } else seen.set(object.id, { list, index, object })
    })
  }

  const regions = new Map(world.regions.map((r) => [r.id, r]))
  const people = new Set(world.people.map((p) => p.id))
  const places = new Map(world.places.map((p) => [p.id, p]))
  const obstacles = new Set(world.obstacles.map((o) => o.id))
  const goals = new Set(world.goals.map((g) => g.id))

  // Regions: one cell each, exactly one capital.
  const cells = new Map<string, string>()
  world.regions.forEach((region, index) => {
    const key = region.cell.join(',')
    const other = cells.get(key)
    if (other) {
      errors.push(
        `${at('regions', index, region.id)}: клетка [${region.cell.join(', ')}] уже занята регионом «${other}»`,
      )
    } else cells.set(key, region.id)
  })
  const capitals = world.regions.filter((r) => r.capital)
  if (capitals.length !== 1) {
    errors.push(
      capitals.length === 0
        ? 'regions: нужна ровно одна столица — отметьте регион полем capital: true'
        : `regions: столица должна быть одна, а отмечены ${capitals.map((r) => `«${r.id}»`).join(', ')}`,
    )
  }

  // Placeable objects: the region resolves; `near` resolves, stays in the region, does not loop.
  const placeables = new Map<string, Indexed<Placeable> & { kind: PlaceableList }>()
  for (const list of PLACEABLE_LISTS) {
    ;(world[list] as Placeable[]).forEach((object, index) => {
      placeables.set(object.id, { list, index, object, kind: list })
    })
  }
  for (const { list, index, object } of placeables.values()) {
    if (!regions.has(object.region)) {
      errors.push(
        `${at(list, index, object.id)}: region «${object.region}» не найден среди regions`,
      )
    }
    if (object.near === undefined) continue
    const anchor = placeables.get(object.near)
    if (!anchor) {
      errors.push(
        `${at(list, index, object.id)}: near «${object.near}» не найден среди places, obstacles и goals`,
      )
    } else if (anchor.object.region !== object.region) {
      errors.push(
        `${at(list, index, object.id)}: near «${object.near}» стоит в регионе «${anchor.object.region}», а не в своём регионе «${object.region}»`,
      )
    }
  }
  const reportedLoops = new Set<string>()
  for (const start of placeables.values()) {
    const chain: string[] = []
    let current: typeof start | undefined = start
    while (current && current.object.near !== undefined) {
      if (chain.includes(current.object.id)) {
        const loop = chain.slice(chain.indexOf(current.object.id))
        const key = [...loop].sort().join(',')
        if (!reportedLoops.has(key)) {
          reportedLoops.add(key)
          errors.push(
            `${at(start.list, start.index, start.object.id)}: цепочка near замкнулась в кольцо: ${[...loop, current.object.id].map((id) => `«${id}»`).join(' → ')}`,
          )
        }
        break
      }
      chain.push(current.object.id)
      current = placeables.get(current.object.near)
    }
  }

  // Works: references and at most one role.
  world.works.forEach((work, index) => {
    const here = at('works', index, work.id)
    if (!places.has(work.place))
      errors.push(`${here}: place «${work.place}» не найден среди places`)
    if (work.person !== undefined && !people.has(work.person)) {
      errors.push(`${here}: person «${work.person}» не найден среди people`)
    }
    const roles = WORK_ROLES.filter((role) => work[role] !== undefined)
    if (roles.length > 1) {
      errors.push(
        `${here}: у работы может быть только одно из opens / fills / part_of / builds, а заданы ${roles.join(', ')}`,
      )
    }
    if (work.opens !== undefined && !obstacles.has(work.opens)) {
      errors.push(`${here}: opens «${work.opens}» не найден среди obstacles`)
    }
    if (work.waits_on !== undefined && !obstacles.has(work.waits_on)) {
      errors.push(`${here}: waits_on «${work.waits_on}» не найден среди obstacles`)
    }
    if (work.fills !== undefined && !goals.has(work.fills)) {
      errors.push(`${here}: fills «${work.fills}» не найден среди goals`)
    }
    if (work.part_of !== undefined) {
      const target = places.get(work.part_of)
      if (!target) errors.push(`${here}: part_of «${work.part_of}» не найден среди places`)
      else if (target.kind !== 'conveyor') {
        errors.push(`${here}: part_of «${work.part_of}» — не конвейер (kind: ${target.kind})`)
      }
    }
    if (work.builds !== undefined) {
      const target = places.get(work.builds)
      if (!target) errors.push(`${here}: builds «${work.builds}» не найден среди places`)
      else if (!target.construction) {
        errors.push(`${here}: builds «${work.builds}» — место не отмечено construction: true`)
      }
    }
  })

  // EARS-819: every obstacle, goal, conveyor and construction is served by a work.
  const served = (role: (typeof WORK_ROLES)[number], id: string) =>
    world.works.some((w) => w[role] === id)
  world.obstacles.forEach((obstacle, index) => {
    if (!served('opens', obstacle.id)) {
      errors.push(
        `${at('obstacles', index, obstacle.id)}: у препятствия нет ни одной работы-ключа (works[].opens: ${obstacle.id})`,
      )
    }
  })
  world.goals.forEach((goal, index) => {
    if (!served('fills', goal.id)) {
      errors.push(
        `${at('goals', index, goal.id)}: у цели пустой рецепт — нет ни одной работы с fills: ${goal.id}`,
      )
    }
  })
  world.places.forEach((place, index) => {
    if (place.kind === 'conveyor' && !served('part_of', place.id)) {
      errors.push(
        `${at('places', index, place.id)}: у конвейера нет ни одной детали — нет работы с part_of: ${place.id}`,
      )
    }
    if (place.construction && !served('builds', place.id)) {
      errors.push(
        `${at('places', index, place.id)}: стройка без работы — нет работы с builds: ${place.id}`,
      )
    }
  })

  return errors
}

/** Name the placement errors' objects with their lines too. */
function locatePlacementErrors(errors: string[], world: World, locator: Locator): string[] {
  const lineOf = new Map<string, number | null>()
  for (const list of PLACEABLE_LISTS) {
    ;(world[list] as Placeable[]).forEach((o, i) => lineOf.set(o.id, locator.objectLine(list, i)))
  }
  return errors.map((error) => {
    const first = /«([^»]+)»/.exec(error)?.[1]
    const line = first ? lineOf.get(first) : null
    return line ? `строка ${line}, ${error}` : error
  })
}

export function parseWorld(source: string): WorldParseResult {
  const lines = new LineCounter()
  const doc = parseDocument(source, { prettyErrors: true, lineCounter: lines })
  if (doc.errors.length > 0) {
    return {
      ok: false,
      errors: doc.errors.map((e) => {
        const line = e.linePos?.[0]?.line
        return `${line ? `строка ${line}, ` : ''}ошибка YAML: ${e.message.split('\n')[0]}`
      }),
    }
  }

  const data: unknown = doc.toJS()
  if (data === null || data === undefined) {
    return {
      ok: false,
      errors: [
        'файл мира пуст: нужны как минимум regions со столицей — пример в content/world/example.yaml',
      ],
    }
  }

  const locator = new Locator(doc, lines)
  const parsed = worldSchema.safeParse(data, { reportInput: true, error: ruErrors })
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => formatIssue(i, data, locator)) }
  }

  const errors = crossChecks(parsed.data, locator)
  if (errors.length > 0) return { ok: false, errors }

  const placed = placeWorld(parsed.data)
  if (!placed.ok) {
    return { ok: false, errors: locatePlacementErrors(placed.errors, parsed.data, locator) }
  }
  return { ok: true, world: parsed.data, layout: placed.layout }
}
