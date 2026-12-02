import type { CameraView } from './camera'

/**
 * The geometry under the scene's ground painting (#667, `./ground`): the cells
 * its vector shapes are split into (a shape lives in the cell of its centre),
 * the world rectangle a camera shows, and a cheap disc outline. Pure: no Phaser.
 */
export const CHUNK = 1024

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

/** The key of the cell a point falls in. */
export function chunkKey(x: number, y: number, size = CHUNK): string {
  return `${Math.floor(x / size)}:${Math.floor(y / size)}`
}

/** The world rectangle a camera shows (origin at the viewport centre, as `camera.ts`). */
export function worldView(view: CameraView, size: { width: number; height: number }): Rect {
  const w = size.width / view.zoom
  const h = size.height / view.zoom
  const cx = view.scrollX + size.width / 2
  const cy = view.scrollY + size.height / 2
  return { left: cx - w / 2, top: cy - h / 2, right: cx + w / 2, bottom: cy + h / 2 }
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

/**
 * The outline of a disc as a polygon fine enough that its edge strays from the
 * true circle by under a tenth of a pixel. Phaser's `fillCircle` builds every
 * circle from ~100 arc points whatever its radius — a 4 px flower costs what a
 * 40 px road brush does — and triangulates them all again every frame.
 */
export function discPoints(x: number, y: number, r: number): Array<{ x: number; y: number }> {
  // Sagitta r·(1 − cos(π/n)) ≤ 0.1 px  ⇔  n ≥ π / acos(1 − 0.1/r).
  const n = Math.max(12, Math.min(64, Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.1 / r)))))
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r }
  })
}

/** An inclusive range of far tiles (`ground.ts`), by tile index. */
export interface TileRange {
  x0: number
  x1: number
  y0: number
  y1: number
}

/**
 * The far tiles a camera needs: those over the shown rectangle, clamped to
 * `extent` (where anything is painted). Off the painted world there is
 * nothing to bake — the camera background is the grass colour — so a view
 * wholly outside it needs no tile at all (null).
 */
export function tileRange(shown: Rect, extent: Rect | null, tile: number): TileRange | null {
  if (!extent || !intersects(shown, extent)) return null
  const left = Math.max(shown.left, extent.left)
  const top = Math.max(shown.top, extent.top)
  // The right and bottom edges are exclusive: a view ending exactly on a tile
  // border does not need the next tile.
  const right = Math.min(shown.right, extent.right)
  const bottom = Math.min(shown.bottom, extent.bottom)
  return {
    x0: Math.floor(left / tile),
    x1: Math.ceil(right / tile) - 1,
    y0: Math.floor(top / tile),
    y1: Math.ceil(bottom / tile) - 1,
  }
}

/** The world rectangle of far tile (tx, ty). */
export function tileRect(tx: number, ty: number, tile: number): Rect {
  return { left: tx * tile, top: ty * tile, right: (tx + 1) * tile, bottom: (ty + 1) * tile }
}

/**
 * How many far tiles may be kept baked: twice the most a screen of `size` can
 * need at the camera's lowest zoom, so panning back and forth over about two
 * screens re-bakes nothing, while a long pan cannot pile up textures.
 */
export function tileBudget(size: { width: number; height: number }, minZoom: number, tile: number) {
  const across = Math.ceil(size.width / minZoom / tile) + 1
  const down = Math.ceil(size.height / minZoom / tile) + 1
  return 2 * across * down
}
