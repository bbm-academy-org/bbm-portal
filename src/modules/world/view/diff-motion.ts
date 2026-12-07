import type { SceneDiff } from '@/lib/world'

/**
 * The timing and the paths of the diff animation (spec 633 EARS-872, #645):
 * pure, so the walk and its timing are tested without a canvas. The Phaser
 * scene only moves and fades the display objects it already drew — no vector
 * redraw per frame (#667).
 */

/** The old fog over newly revealed ground lifts in this long. */
export const LIFT_MS = 1400
/** A new object rises (or fades in) in this long, starting as the fog thins. */
export const RISE_MS = 1100
export const RISE_DELAY_MS = 250
/** How far below its place a rising object starts (scene px). */
export const RISE_DY = 36
/** A removed object fades in this long. */
export const FADE_MS = 900
/** One step of a walk: a short hop every this many scene pixels. */
export const STEP_PX = 90
const STEP_HOP = 7

/** How long a walk over this distance takes: a steady pace, never a jump nor a crawl. */
export function walkMs(from: { x: number; y: number }, to: { x: number; y: number }): number {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  return Math.round(Math.min(2400, Math.max(800, distance * 2)))
}

/**
 * Where a walker is at progress `k` (0…1) of its walk: on the straight line
 * from `from` to `to`, lifted by a small hop per step — it walks, it does not
 * slide. At 0 and 1 it stands exactly on its old and new place.
 */
export function walkAt(
  from: { x: number; y: number },
  to: { x: number; y: number },
  k: number,
): { x: number; y: number } {
  const t = Math.min(1, Math.max(0, k))
  const steps = Math.max(2, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / STEP_PX))
  const hop = Math.abs(Math.sin(t * Math.PI * steps)) * STEP_HOP
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t - hop }
}

/**
 * The diff in one line for the page's `data-diff` mirror, so an end-to-end
 * check can tell what the scene animated without reading pixels.
 */
export function describeDiff(diff: SceneDiff): string {
  const list = (keys: string[]) => (keys.length ? keys.sort().join(',') : '-')
  return [
    `added=${list(diff.added.map((a) => (a.rises ? `${a.key}^` : a.key)))}`,
    `removed=${list(diff.removed.map((s) => s.key))}`,
    `moved=${list(diff.moved.map((m) => m.key))}`,
    `revealed=${diff.revealed.length}`,
  ].join(' ')
}

/** True when the diff has nothing to show. */
export function emptyDiff(diff: SceneDiff): boolean {
  return !diff.added.length && !diff.removed.length && !diff.moved.length && !diff.revealed.length
}

/** Whether a repaint animates `diff`: never an empty one, and never under reduced motion. */
export function playable(diff: SceneDiff | undefined, reducedMotion: boolean): diff is SceneDiff {
  return diff !== undefined && !reducedMotion && !emptyDiff(diff)
}
