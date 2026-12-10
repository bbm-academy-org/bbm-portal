/**
 * The game world's sprite catalogue (spec 633 slice 4a, #635).
 *
 * Every sprite under `public/p/world/` (served at `/p/world/<name>.png`) means exactly ONE thing in the world model
 * (EARS-840): a character look in a pose, a place in a state, an obstacle open or
 * closed, an item, a loose conveyor part. The catalogue is the only place the
 * scene asks «what do I draw for this?» — `spriteFor(meaning)` — and anything the
 * model can express that has no art yet resolves to a style-matched placeholder
 * of its category instead of failing (EARS-832). The art itself is cut from the
 * vendored sheet by `pnpm world:cut` (`tools/world/cut-sheet.mjs`); this file
 * only names what was cut.
 *
 * Pure data and lookups: no I/O, no Phaser, safe on server and client.
 */

/** The character looks of v1 (the spec: «v1 uses the catalogue looks with a name plate»). */
export const LOOKS = ['a', 'b', 'doctor'] as const
export type Look = (typeof LOOKS)[number]

/**
 * What a character can be doing (spec 633 §F): standing in the capital, walking,
 * «в работе» = kneeling with a tool, «несу результат» = carrying a document,
 * «жду другую сторону» = waiting at an obstacle, stale = asleep in an armchair,
 * overloaded = buried under parts or papers.
 */
export const POSES = [
  'stand',
  'walk',
  'kneel',
  'carry',
  'wait',
  'asleep',
  'buried-parts',
  'buried-papers',
] as const
export type Pose = (typeof POSES)[number]

/**
 * THE place kinds a world file may use (spec 633 «The world file», `places.kind`:
 * «factory, studio, town, gate, building, conveyor»). The single source of truth:
 * the world-file schema (#638) imports this list rather than restating it, and
 * `tests/unit/world-catalogue.spec.ts` pins it against the spec text.
 */
export const WORLD_PLACE_KINDS = [
  'factory',
  'studio',
  'town',
  'gate',
  'building',
  'conveyor',
] as const
export type WorldPlaceKind = (typeof WORLD_PLACE_KINDS)[number]

/**
 * The place kinds drawn as a building. A `conveyor` place is drawn through the
 * conveyor's own meanings instead — assembled, or as its loose parts (EARS-846);
 * `meaningOfPlace` does that mapping.
 */
export const PLACES = ['factory', 'studio', 'town', 'gate', 'building'] as const
export type Place = (typeof PLACES)[number]
/**
 * EARS-838 (unlit while no current work is active), EARS-839 (construction site).
 * Only the `building` kind has `construction`: the spec's `construction: true`
 * marks a capital building under construction.
 */
export const PLACE_STATES = ['lit', 'unlit', 'construction'] as const
export type PlaceState = (typeof PLACE_STATES)[number]

/** Obstacle kinds (spec 633 «The world file», `obstacles.kind`) and EARS-841/842. */
export const OBSTACLES = ['fence', 'wall', 'barrier'] as const
export type Obstacle = (typeof OBSTACLES)[number]
export const OBSTACLE_STATES = ['closed', 'open'] as const
export type ObstacleState = (typeof OBSTACLE_STATES)[number]

/** Loose conveyor parts (EARS-846), in the order the scene places them. */
export const CONVEYOR_PART_IDS = [
  'belt',
  'panel-1',
  'panel-2',
  'panel-3',
  'panel-gear',
  'crossbar-1',
  'crossbar-2',
  'roller-1',
  'roller-2',
  'leg-1',
  'leg-2',
  'gear',
  'screws',
] as const
export type ConveyorPart = (typeof CONVEYOR_PART_IDS)[number]

/** Key works lie as a key or a document (EARS-848); a work with no person is an empty chair (EARS-847). */
export const ITEMS = ['document', 'key', 'crate', 'empty-chair'] as const
export type Item = (typeof ITEMS)[number]

/**
 * The line of a fence or a wall across a west–east road, seen side-on (#636):
 * a run north and south of its gate, and — for a wall — a tower capping each
 * run's outer end.
 */
export const OBSTACLE_LINES = [
  { obstacle: 'fence', piece: 'run' },
  { obstacle: 'wall', piece: 'run' },
  { obstacle: 'wall', piece: 'end' },
] as const
export type ObstacleLinePiece = 'run' | 'end'

/** The capital's landmark the roads leave from (spec 633 §C). */
export const LANDMARKS = ['castle'] as const
export type Landmark = (typeof LANDMARKS)[number]

/** Ground under the world. */
export const TILES = ['ground', 'road', 'fence-corner'] as const
export type Tile = (typeof TILES)[number]

export type Meaning =
  | { kind: 'character'; look: Look; pose: Pose }
  | { kind: 'place'; place: Place; state: PlaceState }
  | { kind: 'conveyor'; state: 'assembled' }
  | { kind: 'conveyor-part'; part: ConveyorPart }
  | { kind: 'obstacle'; obstacle: Obstacle; state: ObstacleState }
  | { kind: 'obstacle-line'; obstacle: 'fence' | 'wall'; piece: ObstacleLinePiece }
  | { kind: 'landmark'; landmark: Landmark }
  | { kind: 'item'; item: Item }
  | { kind: 'tile'; tile: Tile }

export type SpriteEntry = { sprite: string; meaning: Meaning }

const character = (look: Look, pose: Pose, sprite: string): SpriteEntry => ({
  sprite,
  meaning: { kind: 'character', look, pose },
})
const building = (kind: Place, state: PlaceState): SpriteEntry => ({
  sprite: `${kind}-${state}`,
  meaning: { kind: 'place', place: kind, state },
})

/**
 * The cut sprites, each with its one meaning. Sheet B (style B, BBMP-291),
 * read by eye from the cut images 2026-11-30: the stone fortress carries no
 * guards, so it is the wall obstacle OPEN (EARS-842: «the guards gone»). The
 * second sheet (#636, 2026-12-10, `tools/world/cut-sheet.mjs` → `SHEETS`): the
 * poses sheet B lacks (2a, with the doctor's from 2d), every building lit and
 * unlit, the construction site and the castle (2b), each look buried under
 * parts and under papers, the fortress with its guards (the wall CLOSED), the
 * fence's gate swung open, the empty chair and the side-on fence and wall
 * lines (2c).
 */
export const SPRITES: readonly SpriteEntry[] = [
  { sprite: 'look-a-stand', meaning: { kind: 'character', look: 'a', pose: 'stand' } },
  { sprite: 'look-a-walk', meaning: { kind: 'character', look: 'a', pose: 'walk' } },
  { sprite: 'look-a-kneel', meaning: { kind: 'character', look: 'a', pose: 'kneel' } },
  { sprite: 'look-a-carry', meaning: { kind: 'character', look: 'a', pose: 'carry' } },
  { sprite: 'look-b-stand', meaning: { kind: 'character', look: 'b', pose: 'stand' } },
  { sprite: 'look-b-walk', meaning: { kind: 'character', look: 'b', pose: 'walk' } },
  { sprite: 'doctor-stand', meaning: { kind: 'character', look: 'doctor', pose: 'stand' } },
  { sprite: 'conveyor-assembled', meaning: { kind: 'conveyor', state: 'assembled' } },
  ...CONVEYOR_PART_IDS.map((part) => ({
    sprite: `conveyor-part-${part}`,
    meaning: { kind: 'conveyor-part', part } as const,
  })),
  { sprite: 'barrier-red', meaning: { kind: 'obstacle', obstacle: 'barrier', state: 'closed' } },
  { sprite: 'barrier-green', meaning: { kind: 'obstacle', obstacle: 'barrier', state: 'open' } },
  {
    sprite: 'fence-gate-locked',
    meaning: { kind: 'obstacle', obstacle: 'fence', state: 'closed' },
  },
  { sprite: 'fortress', meaning: { kind: 'obstacle', obstacle: 'wall', state: 'open' } },
  { sprite: 'document', meaning: { kind: 'item', item: 'document' } },
  { sprite: 'key', meaning: { kind: 'item', item: 'key' } },
  { sprite: 'crate', meaning: { kind: 'item', item: 'crate' } },
  // sheet 2a / 2d
  character('a', 'wait', 'look-a-wait'),
  character('a', 'asleep', 'look-a-asleep'),
  character('b', 'kneel', 'look-b-kneel'),
  character('b', 'carry', 'look-b-carry'),
  character('b', 'wait', 'look-b-wait'),
  character('b', 'asleep', 'look-b-asleep'),
  character('doctor', 'kneel', 'doctor-kneel'),
  character('doctor', 'carry', 'doctor-carry'),
  character('doctor', 'wait', 'doctor-wait'),
  character('doctor', 'asleep', 'doctor-asleep'),
  // sheet 2b
  ...PLACES.flatMap((kind) => [building(kind, 'lit'), building(kind, 'unlit')]),
  building('building', 'construction'),
  { sprite: 'castle', meaning: { kind: 'landmark', landmark: 'castle' } },
  // sheet 2c
  character('a', 'buried-parts', 'look-a-buried-parts'),
  character('a', 'buried-papers', 'look-a-buried-papers'),
  character('b', 'buried-parts', 'look-b-buried-parts'),
  character('b', 'buried-papers', 'look-b-buried-papers'),
  character('doctor', 'buried-parts', 'doctor-buried-parts'),
  character('doctor', 'buried-papers', 'doctor-buried-papers'),
  {
    sprite: 'fortress-guarded',
    meaning: { kind: 'obstacle', obstacle: 'wall', state: 'closed' },
  },
  { sprite: 'fence-gate-open', meaning: { kind: 'obstacle', obstacle: 'fence', state: 'open' } },
  { sprite: 'empty-chair', meaning: { kind: 'item', item: 'empty-chair' } },
  { sprite: 'fence-run', meaning: { kind: 'obstacle-line', obstacle: 'fence', piece: 'run' } },
  { sprite: 'wall-run', meaning: { kind: 'obstacle-line', obstacle: 'wall', piece: 'run' } },
  { sprite: 'wall-tower', meaning: { kind: 'obstacle-line', obstacle: 'wall', piece: 'end' } },
]

/** Sprite names of the loose conveyor parts, in placing order. */
export const CONVEYOR_PARTS: readonly string[] = CONVEYOR_PART_IDS.map(
  (part) => `conveyor-part-${part}`,
)

export type PlaceholderCategory = 'character' | 'building' | 'obstacle' | 'item' | 'tile'

/** The style-matched placeholders (EARS-832), rendered by `pnpm world:cut`. */
// A placeholder stands in for MANY meanings by design: EARS-840 («each sprite →
// exactly one meaning») is about real art, so placeholders are not in `SPRITES`.
export const PLACEHOLDER_SPRITES: Record<PlaceholderCategory, string> = {
  character: 'placeholder-character',
  building: 'placeholder-building',
  obstacle: 'placeholder-obstacle',
  item: 'placeholder-item',
  tile: 'placeholder-tile',
}

/** Where every file of `PLACEHOLDER_SPRITES` and `SPRITES` is served (allowlisted under `/p/*`). */
export const SPRITE_URL_PREFIX = '/p/world/'

const CATEGORY_OF: Record<Meaning['kind'], PlaceholderCategory> = {
  character: 'character',
  place: 'building',
  conveyor: 'building',
  'conveyor-part': 'item',
  obstacle: 'obstacle',
  'obstacle-line': 'obstacle',
  landmark: 'building',
  item: 'item',
  tile: 'tile',
}

/** Every meaning the world model can ask the scene to draw. */
export const ALL_MEANINGS: readonly Meaning[] = [
  ...LOOKS.flatMap((look) => POSES.map((pose) => ({ kind: 'character', look, pose }) as const)),
  ...PLACES.flatMap((place) =>
    (['lit', 'unlit'] as const).map((state) => ({ kind: 'place', place, state }) as const),
  ),
  { kind: 'place', place: 'building', state: 'construction' },
  { kind: 'conveyor', state: 'assembled' },
  ...CONVEYOR_PART_IDS.map((part) => ({ kind: 'conveyor-part', part }) as const),
  ...OBSTACLES.flatMap((obstacle) =>
    OBSTACLE_STATES.map((state) => ({ kind: 'obstacle', obstacle, state }) as const),
  ),
  ...OBSTACLE_LINES.map((line) => ({ kind: 'obstacle-line', ...line }) as const),
  ...LANDMARKS.map((landmark) => ({ kind: 'landmark', landmark }) as const),
  ...ITEMS.map((item) => ({ kind: 'item', item }) as const),
  ...TILES.map((tile) => ({ kind: 'tile', tile }) as const),
]

/** The key fields of each meaning kind, in key order. */
const KEY_FIELDS: Record<Meaning['kind'], readonly string[]> = {
  character: ['look', 'pose'],
  place: ['place', 'state'],
  conveyor: ['state'],
  'conveyor-part': ['part'],
  obstacle: ['obstacle', 'state'],
  'obstacle-line': ['obstacle', 'piece'],
  landmark: ['landmark'],
  item: ['item'],
  tile: ['tile'],
}

/**
 * A stable text key for a meaning: `character/a/stand`, `item/key`. The field
 * order is fixed per kind, so a meaning built from world data in any property
 * order gets the same key (review of #648, blocker 1).
 */
export function meaningKey(meaning: Meaning): string {
  const fields: Record<string, unknown> = meaning
  const kind = String(fields.kind)
  if (!Object.hasOwn(KEY_FIELDS, kind)) return kind
  return [kind, ...KEY_FIELDS[kind as Meaning['kind']].map((f) => String(fields[f]))].join('/')
}

/**
 * The meaning the scene draws for a place of the world file: a building kind in
 * its state, or — for `conveyor` — the assembled conveyor (the scene composes the
 * loose state from `CONVEYOR_PARTS`, EARS-846). A place of any kind under
 * construction is the one construction site (EARS-839).
 */
export function meaningOfPlace(kind: WorldPlaceKind, state: PlaceState): Meaning {
  if (kind === 'conveyor') return { kind: 'conveyor', state: 'assembled' }
  if (state === 'construction') return { kind: 'place', place: 'building', state }
  return { kind: 'place', place: kind, state }
}

const KNOWN = new Set(ALL_MEANINGS.map(meaningKey))

/**
 * EARS-840 as a check: each sprite has exactly one meaning, each meaning at most
 * one sprite (otherwise the lookup is ambiguous), and every meaning is one the
 * model has. Returns the problems, empty when the catalogue is sound.
 */
export function validateCatalogue(entries: readonly SpriteEntry[]): string[] {
  const problems: string[] = []
  const bySprite = new Map<string, number>()
  const byMeaning = new Map<string, number>()
  for (const { sprite, meaning } of entries) {
    bySprite.set(sprite, (bySprite.get(sprite) ?? 0) + 1)
    const key = meaningKey(meaning)
    byMeaning.set(key, (byMeaning.get(key) ?? 0) + 1)
    if (!KNOWN.has(key))
      problems.push(`sprite «${sprite}» means «${key}», which the model does not have`)
  }
  for (const [sprite, n] of bySprite)
    if (n > 1) problems.push(`sprite «${sprite}» has ${n} meanings`)
  for (const [key, n] of byMeaning) if (n > 1) problems.push(`meaning «${key}» has ${n} sprites`)
  return problems
}

const DRAWN = new Map(SPRITES.map((s) => [meaningKey(s.meaning), s.sprite]))

export type ResolvedSprite = { src: string; placeholder: boolean }

/** The cut sprite's file name (no extension) drawing a meaning, or undefined where it has no art. */
export function spriteNameOf(meaning: Meaning): string | undefined {
  return DRAWN.get(meaningKey(meaning))
}

/**
 * What the scene draws for a meaning: its sprite, or — WHERE it has no art yet
 * (EARS-832) — the placeholder of its category. Never throws, also for a meaning
 * the model does not know (data that skipped validation).
 */
export function spriteFor(meaning: Meaning): ResolvedSprite {
  const drawn = DRAWN.get(meaningKey(meaning))
  if (drawn) return { src: `${SPRITE_URL_PREFIX}${drawn}.png`, placeholder: false }
  const kind: unknown = (meaning as { kind?: unknown }).kind
  const category =
    typeof kind === 'string' && Object.hasOwn(CATEGORY_OF, kind)
      ? CATEGORY_OF[kind as Meaning['kind']]
      : 'item'
  return { src: `${SPRITE_URL_PREFIX}${PLACEHOLDER_SPRITES[category]}.png`, placeholder: true }
}

/** The meanings that have no art yet — the shopping list for the next art sheet. */
export function missingArt(): Meaning[] {
  return ALL_MEANINGS.filter((m) => !DRAWN.has(meaningKey(m)))
}
