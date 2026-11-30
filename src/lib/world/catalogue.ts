/**
 * The game world's sprite catalogue (spec 633 slice 4a, #635).
 *
 * Every sprite under `public/world/` means exactly ONE thing in the world model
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
 * «жду другую сторону» = waiting at an obstacle, stale = asleep on a sofa or
 * bench, overloaded = buried under parts or papers.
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

/** Building kinds a world file places (spec 633 «The world file», `places.kind`). */
export const PLACES = ['building', 'factory', 'studio', 'town'] as const
export type Place = (typeof PLACES)[number]
/** EARS-838 (unlit while no current work is active), EARS-839 (construction site). */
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

/** Ground under the world. */
export const TILES = ['ground', 'road', 'fence-corner'] as const
export type Tile = (typeof TILES)[number]

export type Meaning =
  | { kind: 'character'; look: Look; pose: Pose }
  | { kind: 'place'; place: Place; state: PlaceState }
  | { kind: 'conveyor'; state: 'assembled' }
  | { kind: 'conveyor-part'; part: ConveyorPart }
  | { kind: 'obstacle'; obstacle: Obstacle; state: ObstacleState }
  | { kind: 'item'; item: Item }
  | { kind: 'tile'; tile: Tile }

export type SpriteEntry = { sprite: string; meaning: Meaning }

/**
 * The cut sprites of sheet B (style B, BBMP-291), each with its one meaning.
 * Read by eye from the cut images, 2026-11-30. The stone fortress carries no
 * guards, so it is the wall obstacle OPEN (EARS-842: «the guards gone»); the
 * closed wall — the same fortress with guards — is not drawn yet.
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
]

/** Sprite names of the loose conveyor parts, in placing order. */
export const CONVEYOR_PARTS: readonly string[] = CONVEYOR_PART_IDS.map(
  (part) => `conveyor-part-${part}`,
)

export type PlaceholderCategory = 'character' | 'building' | 'obstacle' | 'item' | 'tile'

/** The style-matched placeholders (EARS-832), rendered by `pnpm world:cut`. */
export const PLACEHOLDER_SPRITES: Record<PlaceholderCategory, string> = {
  character: 'placeholder-character',
  building: 'placeholder-building',
  obstacle: 'placeholder-obstacle',
  item: 'placeholder-item',
  tile: 'placeholder-tile',
}

const CATEGORY_OF: Record<Meaning['kind'], PlaceholderCategory> = {
  character: 'character',
  place: 'building',
  conveyor: 'building',
  'conveyor-part': 'item',
  obstacle: 'obstacle',
  item: 'item',
  tile: 'tile',
}

/** Every meaning the world model can ask the scene to draw. */
export const ALL_MEANINGS: readonly Meaning[] = [
  ...LOOKS.flatMap((look) => POSES.map((pose) => ({ kind: 'character', look, pose }) as const)),
  ...PLACES.flatMap((place) =>
    PLACE_STATES.map((state) => ({ kind: 'place', place, state }) as const),
  ),
  { kind: 'conveyor', state: 'assembled' },
  ...CONVEYOR_PART_IDS.map((part) => ({ kind: 'conveyor-part', part }) as const),
  ...OBSTACLES.flatMap((obstacle) =>
    OBSTACLE_STATES.map((state) => ({ kind: 'obstacle', obstacle, state }) as const),
  ),
  ...ITEMS.map((item) => ({ kind: 'item', item }) as const),
  ...TILES.map((tile) => ({ kind: 'tile', tile }) as const),
]

/** A stable text key for a meaning: `character/a/stand`, `item/key`. */
export function meaningKey(meaning: Meaning): string {
  const { kind, ...rest } = meaning
  return [kind, ...Object.values(rest)].join('/')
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

/**
 * What the scene draws for a meaning: its sprite, or — WHERE it has no art yet
 * (EARS-832) — the placeholder of its category. Never throws, also for a meaning
 * the model does not know (data that skipped validation).
 */
export function spriteFor(meaning: Meaning): ResolvedSprite {
  const drawn = DRAWN.get(meaningKey(meaning))
  if (drawn) return { src: `/world/${drawn}.png`, placeholder: false }
  const category = CATEGORY_OF[meaning.kind] ?? 'item'
  return { src: `/world/${PLACEHOLDER_SPRITES[category]}.png`, placeholder: true }
}

/** The meanings that have no art yet — the shopping list for the next art sheet. */
export function missingArt(): Meaning[] {
  return ALL_MEANINGS.filter((m) => !DRAWN.has(meaningKey(m)))
}
