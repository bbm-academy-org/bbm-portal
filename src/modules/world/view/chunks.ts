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
