// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  chunkKey,
  CHUNK,
  discPoints,
  intersects,
  tileBudget,
  tileRange,
  worldView,
} from '@/modules/world/view/chunks'
import { worldPoint } from '@/modules/world/view/camera'

/**
 * The geometry behind the scene's ground painting (#667): which cell a shape
 * is drawn in, which world rectangle the camera shows (only the cells and
 * tiles inside it are drawn), and how fine a disc's outline is.
 */
describe('ground painting geometry (#667)', () => {
  it('puts a point in the cell its coordinates fall in, negative ones included', () => {
    expect(chunkKey(0, 0)).toBe('0:0')
    expect(chunkKey(CHUNK - 0.1, CHUNK)).toBe('0:1')
    expect(chunkKey(-1, -CHUNK - 1)).toBe('-1:-2')
  })

  it('the shown rectangle is what the camera maps the screen corners to, at any zoom', () => {
    const size = { width: 1440, height: 900 }
    for (const view of [
      { scrollX: 100, scrollY: -50, zoom: 1 },
      { scrollX: 2000, scrollY: 700, zoom: 0.3 },
      { scrollX: -300, scrollY: 40, zoom: 2 },
    ]) {
      const shown = worldView(view, size)
      const tl = worldPoint(view, { x: 0, y: 0 }, size)
      const br = worldPoint(view, { x: size.width, y: size.height }, size)
      expect(shown.left).toBeCloseTo(tl.x)
      expect(shown.top).toBeCloseTo(tl.y)
      expect(shown.right).toBeCloseTo(br.x)
      expect(shown.bottom).toBeCloseTo(br.y)
    }
  })

  it('a rectangle off screen is not drawn; one overlapping the edge is', () => {
    const screen = { left: 0, top: 0, right: 100, bottom: 100 }
    expect(intersects(screen, { left: 100, top: 0, right: 200, bottom: 50 })).toBe(false)
    expect(intersects(screen, { left: 99, top: 99, right: 200, bottom: 200 })).toBe(true)
    expect(intersects(screen, { left: -50, top: -50, right: -1, bottom: 10 })).toBe(false)
  })

  it('a disc outline strays from the true circle by under a tenth of a pixel, with far fewer points than Phaser’s ~100', () => {
    for (const r of [3, 5, 11, 27, 40]) {
      const points = discPoints(10, 20, r)
      expect(points.length).toBeLessThanOrEqual(64)
      for (const p of points) expect(Math.hypot(p.x - 10, p.y - 20)).toBeCloseTo(r, 6)
      // The worst gap is mid-chord: r − r·cos(π/n).
      expect(r * (1 - Math.cos(Math.PI / points.length))).toBeLessThanOrEqual(0.1)
    }
    expect(discPoints(0, 0, 4).length).toBeLessThan(30)
  })

  it('the far tiles a view needs are clamped to the painted world, and none off it', () => {
    const world = { left: -1400, top: -1400, right: 13_400, bottom: 9_400 }
    // Over the world's top-left corner: tiles from -1 (negative coordinates) on.
    expect(tileRange({ left: -5000, top: -3000, right: 3000, bottom: 1000 }, world, 2048)).toEqual({
      x0: -1,
      x1: 1,
      y0: -1,
      y1: 0,
    })
    // A view ending exactly on a tile border does not need the next tile.
    expect(tileRange({ left: 0, top: 0, right: 4096, bottom: 2048 }, world, 2048)).toEqual({
      x0: 0,
      x1: 1,
      y0: 0,
      y1: 0,
    })
    // Wholly off the world, or nothing painted: no tile at all.
    expect(
      tileRange({ left: 1e6, top: 0, right: 1e6 + 4800, bottom: 3000 }, world, 2048),
    ).toBeNull()
    expect(tileRange({ left: 0, top: 0, right: 10, bottom: 10 }, null, 2048)).toBeNull()
  })

  it('keeps tiles for about two screens at the lowest zoom', () => {
    // 1440×900 at zoom 0.3 shows 4800×3000: at most 4×3 tiles of 2048.
    expect(tileBudget({ width: 1440, height: 900 }, 0.3, 2048)).toBe(24)
  })
})
