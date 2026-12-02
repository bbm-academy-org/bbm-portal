import { z } from 'zod'

import { LOOKS, OBSTACLES as OBSTACLE_KINDS, WORLD_PLACE_KINDS as PLACE_KINDS } from './catalogue'

/**
 * The game world's data contract (spec 633 «The world file», #638) — the shape
 * of `world.yaml` in the private maps repo (`worlds/bbm.yaml`) and of the public
 * example `content/world/example.yaml`.
 *
 * The file is written by people and agents, so every object is STRICT: a
 * misspelt key is an error with its place rather than a field that silently
 * disappears. The file carries meaning and placement only — never a status
 * (statuses live in the platform DB, slice 3) and never a coordinate beyond an
 * optional `pin` (placement is the engine's, `./placement.ts`).
 *
 * What the schema alone cannot see — repeated ids, references, `near` chains,
 * obstacles with no key, pins and fitting — is checked in `./parse.ts` and
 * `./placement.ts`, where the whole file is in view and an error can name the id.
 *
 * EARS-856: the model has no points, ratings or comparisons between people —
 * no such field exists here, and strictness rejects one added in the file.
 */

// The catalogue vocabulary (EARS-810: `look` and `kind` come from the catalogue).
// The sprite catalogue (#635, `./catalogue.ts`) owns these lists; the schema
// validates against them and re-exports them under the world-file names.
export { LOOKS, OBSTACLE_KINDS, PLACE_KINDS }
export type Look = (typeof LOOKS)[number]
export type PlaceKind = (typeof PLACE_KINDS)[number]
export type ObstacleKind = (typeof OBSTACLE_KINDS)[number]

/** What piles up on an overloaded worker (EARS-855). */
export const MATERIALS = ['parts', 'papers'] as const
export type Material = (typeof MATERIALS)[number]

export const DEFAULT_STALE_DAYS = 14
export const DEFAULT_OVERLOAD_THRESHOLD = 3

const ID_RE = /^[a-z0-9][a-z0-9-]*$/

const id = z
  .string()
  .regex(ID_RE, 'id: только латиница в нижнем регистре, цифры и дефис (например, client-town)')

/** A YAML number (`title: 2026`) is read as the text it looks like. */
const text = z.preprocess(
  (v) => (typeof v === 'number' ? String(v) : v),
  z.string().trim().min(1, 'пустое значение'),
)

function isCalendarDate(value: string): boolean {
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** `YYYY-MM-DD`; YAML's core schema keeps it a string. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'дата в формате ГГГГ-ММ-ДД, например 2026-11-26')
  .refine(isCalendarDate, 'такой даты нет в календаре — проверьте месяц и день')

/** A bare `works:` is YAML null: read it as the empty list it means. */
const listOf = <T extends z.ZodType>(item: T) =>
  z.preprocess((v) => (v === null || v === undefined ? [] : v), z.array(item))

const intPair = () =>
  z.tuple([z.number().int('целое число'), z.number().int('целое число')], {
    error: 'ожидается пара целых чисел [x, y]',
  })

/** A catalogue enumeration whose error names the value and the allowed ones. */
const catalogue = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values, {
    error: (issue) =>
      `${issue.input === undefined ? 'не заполнено' : `«${String(issue.input)}» нет в каталоге`} — допускается: ${values.join(' | ')}`,
  })

/** Fields every object has: a stable id, what it means, where it was decided. */
const common = {
  id,
  meaning: text.optional(),
  /** The meeting and day the object was decided at. */
  source: z.strictObject({ meeting: text, date: isoDate }).optional(),
}

/** Fields of an object the placement engine places (places, obstacles, goals). */
const placeable = {
  region: id,
  /** Place next to this object of the same region (EARS-821). */
  near: id.optional(),
  /** An exact cell inside the region, `[x, y]` from its top-left corner (EARS-822). */
  pin: intPair().optional(),
}

export const regionSchema = z.strictObject({
  ...common,
  title: text,
  /** The region's cell on the region grid — fixed, so regions never shift (EARS-824). */
  cell: intPair(),
  /** The capital: where characters with no active work stand (EARS-853). Exactly one. */
  capital: z.literal(true).optional(),
  /**
   * OLD FORMAT ONLY (a file with no `roads` list), one release of grace — spec
   * 633 «Format change of 2026-12-02». The whole-region fog the scene draws
   * until the derived fog (#671); rejected in a file with a `roads` list
   * (EARS-807, `./parse.ts`). Leaves the schema in #674.
   */
  fog: z.boolean().optional(),
  stage: z.literal('later', { error: 'допускается только later' }).optional(),
  /**
   * OLD FORMAT ONLY, as `fog`: a road from the capital to this region. The
   * parser maps it onto the `roads` list (a road with no stops) and drops it
   * from the parsed region, so nothing reads it past `./parse.ts`.
   */
  road: z.boolean().optional(),
})

export const personSchema = z.strictObject({
  ...common,
  name: text,
  look: catalogue(LOOKS),
})

export const placeSchema = z.strictObject({
  ...common,
  ...placeable,
  title: text,
  kind: catalogue(PLACE_KINDS),
  material: catalogue(MATERIALS).optional(),
  /** A capital building under construction (EARS-839); needs a work that `builds` it. */
  construction: z.boolean().optional(),
})

export const obstacleSchema = z.strictObject({
  ...common,
  ...placeable,
  title: text,
  kind: catalogue(OBSTACLE_KINDS),
})

export const goalSchema = z.strictObject({
  ...common,
  ...placeable,
  title: text,
})

export const workSchema = z.strictObject({
  ...common,
  title: text,
  /** The place the work is done at. */
  place: id,
  /** Who does it; absent → an empty chair (EARS-847). */
  person: id.optional(),
  /** At most one of the four: the obstacle it is a key of … */
  opens: id.optional(),
  /** … the goal it is a recipe input of … */
  fills: id.optional(),
  /** … the conveyor place it is a part of … */
  part_of: id.optional(),
  /** … the construction place it builds. */
  builds: id.optional(),
  /** Where its person waits while «жду другую сторону»; default `opens`, else `place`. */
  waits_on: id.optional(),
})

/**
 * A road from the capital (EARS-836): its end `to` — a goal or a region other
 * than the capital — and its stops `via`, from the capital outwards in the
 * file's order (places, obstacles, goals). The rules that need the whole file
 * (EARS-804–806) are in `./parse.ts`.
 */
export const roadSchema = z.strictObject({
  ...common,
  to: id,
  via: listOf(id),
})

export const settingsSchema = z.strictObject({
  /** «давно не двигалось» after this many days without a status change. */
  stale_days: z.number().int().positive().default(DEFAULT_STALE_DAYS),
  /** Overloaded WHILE a person has MORE active current works than this. */
  overload_threshold: z.number().int().nonnegative().default(DEFAULT_OVERLOAD_THRESHOLD),
})

export const worldSchema = z.strictObject({
  title: text.optional(),
  settings: z.preprocess((v) => v ?? {}, settingsSchema),
  regions: listOf(regionSchema),
  people: listOf(personSchema),
  places: listOf(placeSchema),
  works: listOf(workSchema),
  obstacles: listOf(obstacleSchema),
  goals: listOf(goalSchema),
  /** Absent → the old format (`./parse.ts` maps the region keys onto it). */
  roads: listOf(roadSchema),
})

export type Region = z.infer<typeof regionSchema>
export type Person = z.infer<typeof personSchema>
export type Place = z.infer<typeof placeSchema>
export type Obstacle = z.infer<typeof obstacleSchema>
export type Goal = z.infer<typeof goalSchema>
export type Road = z.infer<typeof roadSchema>
export type Work = z.infer<typeof workSchema>
export type WorldSettings = z.infer<typeof settingsSchema>
export type World = z.infer<typeof worldSchema>

/** The lists whose objects the placement engine places. */
export const PLACEABLE_LISTS = ['places', 'obstacles', 'goals'] as const
export type PlaceableList = (typeof PLACEABLE_LISTS)[number]
export type Placeable = Place | Obstacle | Goal

/** The four «what the work serves» links — a work has at most one (EARS-810). */
export const WORK_ROLES = ['opens', 'fills', 'part_of', 'builds'] as const

/** What piles up at a place: explicit `material`, else factory/conveyor → parts, else papers. */
export function materialOf(place: Place): Material {
  if (place.material) return place.material
  return place.kind === 'factory' || place.kind === 'conveyor' ? 'parts' : 'papers'
}
