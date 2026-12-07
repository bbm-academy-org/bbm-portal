import type { SceneModel, SceneRevealedCell, SceneSprite } from './scene'
import type { World } from './schema'

/**
 * What changed between the scene the page draws and the scene of a newer world
 * version (spec 633 EARS-872, slice 8, #645) — the input of the diff animation.
 * Pure: the client paints it, nothing here touches Phaser.
 *
 * A sprite is the same object across versions by its stable `key` (built from
 * the file's ids). Since the scene model holds only what lies on revealed
 * ground (EARS-835), a new object on fogged ground is simply not in `added` —
 * it stays under the fog; and placement is deterministic (EARS-820), so a
 * region the edit did not touch yields no `moved` entries.
 */
export interface SceneDiff {
  /**
   * Sprites in the new scene only. `rises` when the ground under it was fogged
   * before: it rises out of the fog with its patch of land (a new goal);
   * otherwise it appears on ground already in view.
   */
  added: Array<{ key: string; rises: boolean }>
  /** Sprites of the old scene that are gone — as drawn there, so they can fade. */
  removed: SceneSprite[]
  /** Sprites standing somewhere else: they walk from `from` to `to`. */
  moved: Array<{ key: string; from: { x: number; y: number }; to: { x: number; y: number } }>
  /** Cells revealed in the new scene that were fogged in the old one. */
  revealed: SceneRevealedCell[]
}

/** Below this a sprite has not moved (scene pixels; placement is exact). */
const STILL = 0.5

const cellKey = (c: { x: number; y: number }) => `${c.x},${c.y}`

export function sceneDiff(prev: SceneModel, next: SceneModel): SceneDiff {
  const before = new Map(prev.sprites.map((s) => [s.key, s]))
  const after = new Set(next.sprites.map((s) => s.key))
  const wasRevealed = new Set(prev.revealed.map(cellKey))

  const added: SceneDiff['added'] = []
  const moved: SceneDiff['moved'] = []
  for (const sprite of next.sprites) {
    const old = before.get(sprite.key)
    if (!old) {
      added.push({ key: sprite.key, rises: !wasRevealed.has(cellKey(sprite.cell)) })
    } else if (Math.abs(old.x - sprite.x) > STILL || Math.abs(old.y - sprite.y) > STILL) {
      moved.push({
        key: sprite.key,
        from: { x: old.x, y: old.y },
        to: { x: sprite.x, y: sprite.y },
      })
    }
  }
  return {
    added,
    removed: prev.sprites.filter((s) => !after.has(s.key)),
    moved,
    revealed: next.revealed.filter((c) => !wasRevealed.has(cellKey(c))),
  }
}

/**
 * The version of a parsed world: equal for the same content whatever its key
 * order, different once the file's meaning changes. The page hands it to the
 * scene, which animates the diff only when it changes — a status saved or
 * polled repaints in place as before (EARS-863). A 32-bit FNV-1a of the
 * canonical JSON: an identity check, not a security boundary.
 */
export function worldVersion(world: World): string {
  const text = canonical(world)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `${hash.toString(16).padStart(8, '0')}:${text.length}`
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}
