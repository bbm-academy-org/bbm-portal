// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { MIN_ZOOM, type CameraView } from '@/modules/world/view/camera'
import { CHUNK, tileBudget } from '@/modules/world/view/chunks'
import {
  around,
  FAR_TILE,
  FAR_ZOOM,
  GroundPainter,
  type GroundLayer,
  type PainterScene,
} from '@/modules/world/view/ground'

/**
 * `GroundPainter` (#667) against a stub scene that records what is painted:
 * which cells and tiles are shown at a camera, when tiles are baked and freed,
 * and that near and far paint in the same order.
 */

interface FakeGraphics {
  ops: string[]
  depth: number
  visible: boolean
  setDepth(d: number): FakeGraphics
  setVisible(v: boolean): FakeGraphics
  scaleCanvas(): FakeGraphics
  translateCanvas(): FakeGraphics
  generateTexture(key: string): FakeGraphics
  destroy(): void
}

interface FakeImage {
  x: number
  y: number
  key: string
  visible: boolean
  destroyed: boolean
  setOrigin(): FakeImage
  setScale(): FakeImage
  setDepth(): FakeImage
  setVisible(v: boolean): FakeImage
  destroy(): void
}

function stubScene() {
  const textures = new Set<string>()
  const cells: FakeGraphics[] = []
  const bakes: FakeGraphics[] = []
  const images: FakeImage[] = []
  const graphics = (): FakeGraphics => ({
    ops: [],
    depth: 0,
    visible: true,
    setDepth(d) {
      this.depth = d
      return this
    },
    setVisible(v) {
      this.visible = v
      return this
    },
    scaleCanvas() {
      return this
    },
    translateCanvas() {
      return this
    },
    generateTexture(key) {
      textures.add(key)
      return this
    },
    destroy() {},
  })
  const scene = {
    add: {
      graphics: () => {
        const g = graphics()
        cells.push(g)
        return g
      },
      image: (x: number, y: number, key: string) => {
        const image: FakeImage = {
          x,
          y,
          key,
          visible: true,
          destroyed: false,
          setOrigin: () => image,
          setScale: () => image,
          setDepth: () => image,
          setVisible(v) {
            image.visible = v
            return image
          },
          destroy() {
            image.destroyed = true
          },
        }
        images.push(image)
        return image
      },
    },
    make: {
      graphics: () => {
        const g = graphics()
        bakes.push(g)
        return g
      },
    },
    textures: {
      remove: (key: string) => textures.delete(key),
      exists: (key: string) => textures.has(key),
    },
  }
  return { scene: scene as unknown as PainterScene, textures, cells, bakes, images }
}

/** A shape that records its id into whatever it is painted on. */
function shape(id: string, x: number, y: number, r = 10) {
  return {
    x,
    y,
    bounds: around(x, y, r),
    paint: (g: unknown) => (g as FakeGraphics).ops.push(id),
  }
}

const SIZE = { width: 1440, height: 900 }

/** The view whose shown rectangle starts at world (left, top). */
function viewAt(left: number, top: number, zoom: number, size = SIZE): CameraView {
  const w = size.width / zoom
  const h = size.height / zoom
  return { zoom, scrollX: left + w / 2 - size.width / 2, scrollY: top + h / 2 - size.height / 2 }
}

/** Run frames until no tile is waiting. */
function settle(painter: GroundPainter) {
  for (let i = 0; i < 200; i += 1) painter.step()
}

/** A grid of shapes every `step` px over [0, w) × [0, h). */
function grid(w: number, h: number, step = 500): GroundLayer {
  const shapes = []
  for (let x = 0; x < w; x += step)
    for (let y = 0; y < h; y += step) shapes.push(shape(`${x},${y}`, x, y))
  return { depth: 0, shapes }
}

describe('GroundPainter (#667)', () => {
  it('a shape straddling a cell border is drawn by its own cell, whose bounds grow over the border', () => {
    const { scene, cells } = stubScene()
    // Anchored in cell 0:0, reaching 90 px into cell 1:0.
    const straddler = { ...shape('s', CHUNK - 10, 100), bounds: around(CHUNK - 10, 100, 100) }
    const painter = new GroundPainter(scene, [
      { depth: 0, shapes: [straddler, shape('far', 5000, 100)] },
    ])
    expect(cells).toHaveLength(2)
    // The screen starts 50 px past the border: only the straddler's overhang is on it.
    painter.show(viewAt(CHUNK + 50, 0, 1), SIZE)
    expect(cells[0].visible).toBe(true)
    expect(cells[0].ops).toEqual(['s'])
    expect(cells[1].visible).toBe(false)
  })

  it('switches at exactly FAR_ZOOM: vector cells above it, baked tiles at it', () => {
    const { scene, cells, images } = stubScene()
    const painter = new GroundPainter(scene, [grid(4000, 3000)])
    painter.show(viewAt(0, 0, FAR_ZOOM + 0.01), SIZE)
    settle(painter)
    expect(painter.tileCount).toBe(0)
    expect(cells.some((c) => c.visible)).toBe(true)

    painter.show(viewAt(0, 0, FAR_ZOOM), SIZE)
    settle(painter)
    expect(painter.tileCount).toBeGreaterThan(0)
    expect(cells.every((c) => !c.visible)).toBe(true)
    expect(images.filter((i) => i.visible)).toHaveLength(painter.tileCount)

    // Back above it: the tiles stay baked but hidden, the cells come back.
    painter.show(viewAt(0, 0, FAR_ZOOM + 0.01), SIZE)
    expect(images.every((i) => !i.visible)).toBe(true)
    expect(cells.some((c) => c.visible)).toBe(true)
  })

  it('bakes at most one tile a frame, the near cells standing in for the rest meanwhile', () => {
    const { scene, cells } = stubScene()
    const painter = new GroundPainter(scene, [grid(8000, 6000)])
    painter.show(viewAt(0, 0, MIN_ZOOM), SIZE)
    // The frame that crosses the switch bakes nothing; what is on screen is still drawn.
    expect(painter.tileCount).toBe(0)
    expect(cells.some((c) => c.visible)).toBe(true)
    let before = 0
    for (let frame = 0; frame < 20; frame += 1) {
      painter.step()
      expect(painter.tileCount - before).toBeLessThanOrEqual(1)
      before = painter.tileCount
    }
    expect(painter.tileCount).toBeGreaterThan(1)
    expect(cells.every((c) => !c.visible)).toBe(true)
  })

  it('a tile at negative coordinates sits at its negative origin', () => {
    const { scene, images } = stubScene()
    const painter = new GroundPainter(scene, [{ depth: 0, shapes: [shape('w', -1500, -100)] }])
    painter.show(viewAt(-3000, -1500, MIN_ZOOM), SIZE)
    settle(painter)
    expect(painter.tileCount).toBe(1)
    expect(images[0]).toMatchObject({ x: -FAR_TILE, y: -FAR_TILE, visible: true })
  })

  it('panning far outside the painted world bakes no tile', () => {
    const { scene, textures } = stubScene()
    const painter = new GroundPainter(scene, [grid(4000, 3000)])
    for (const [x, y] of [
      [1e6, 0],
      [-1e6, -1e6],
      [0, 50_000],
      [4100, 0],
    ]) {
      painter.show(viewAt(x, y, MIN_ZOOM), SIZE)
      settle(painter)
    }
    expect(painter.tileCount).toBe(0)
    expect(textures.size).toBe(0)
  })

  it('a long pan over a big world never keeps more tiles than the budget, and frees the textures it drops', () => {
    const { scene, textures, images } = stubScene()
    const painter = new GroundPainter(scene, [grid(60_000, 40_000, 1000)])
    const budget = tileBudget(SIZE, MIN_ZOOM, FAR_TILE)
    let most = 0
    for (let x = 0; x < 60_000; x += 1500) {
      for (const y of [0, 20_000, 36_000]) {
        painter.show(viewAt(x, y, MIN_ZOOM), SIZE)
        for (let frame = 0; frame < 20; frame += 1) {
          painter.step()
          most = Math.max(most, painter.tileCount)
          expect(painter.tileCount).toBeLessThanOrEqual(budget)
        }
      }
    }
    expect(most).toBe(budget)
    expect(textures.size).toBe(painter.tileCount)
    expect(images.filter((i) => !i.destroyed)).toHaveLength(painter.tileCount)
  })

  it('near and far paint in the same order, a layer’s begin/end wrapping each cell', () => {
    const { scene, cells, bakes } = stubScene()
    // Translucent patches overlapping across the border of cells 0:0 and 1:0,
    // interleaved in the file's order; both cells lie in tile 0:0.
    const patches: GroundLayer = {
      depth: 0,
      shapes: [
        shape('a1', 1000, 500, 60),
        shape('b1', 1040, 500, 60),
        shape('a2', 990, 520, 60),
        shape('b2', 1030, 520, 60),
      ],
    }
    const tufts: GroundLayer = {
      depth: 0.1,
      begin: (g) => (g as unknown as FakeGraphics).ops.push('begin'),
      end: (g) => (g as unknown as FakeGraphics).ops.push('end'),
      shapes: [shape('t1', 1500, 300), shape('t2', 100, 300)],
    }
    const painter = new GroundPainter(scene, [patches, tufts])
    // Near: the cells in display order (depth, then made first).
    const near = [...cells].sort((p, q) => p.depth - q.depth).flatMap((c) => c.ops)
    painter.show(viewAt(0, 0, MIN_ZOOM), SIZE)
    settle(painter)
    expect(bakes).toHaveLength(1)
    expect(bakes[0].ops).toEqual(near)
    expect(near).toEqual(['a1', 'a2', 'b1', 'b2', 'begin', 't1', 'end', 'begin', 't2', 'end'])
  })

  it('destroy (the next build starting) frees every tile texture', () => {
    const { scene, textures, images } = stubScene()
    const painter = new GroundPainter(scene, [grid(8000, 6000)])
    painter.show(viewAt(0, 0, MIN_ZOOM), SIZE)
    settle(painter)
    expect(textures.size).toBeGreaterThan(0)
    painter.destroy()
    expect(textures.size).toBe(0)
    expect(images.every((i) => i.destroyed)).toBe(true)
    expect(painter.tileCount).toBe(0)
  })

  it('show after a resize covers the new screen', () => {
    const { scene } = stubScene()
    const painter = new GroundPainter(scene, [grid(30_000, 20_000)])
    const small = { width: 600, height: 400 }
    const big = { width: 2560, height: 1440 }
    painter.show(viewAt(0, 0, MIN_ZOOM, small), small)
    settle(painter)
    const before = painter.tileCount
    painter.show(viewAt(0, 0, MIN_ZOOM, big), big)
    settle(painter)
    expect(painter.tileCount).toBeGreaterThan(before)
  })
})
