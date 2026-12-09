// @vitest-environment node
import type * as Phaser from 'phaser'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SceneForest, SceneScenery } from '@/lib/world'
import { MIN_ZOOM, type CameraView } from '@/modules/world/view/camera'
import { intersects, tileBudget, tileRange, tileRect, worldView } from '@/modules/world/view/chunks'
import {
  forestKey,
  ForestPainter,
  ForestTiles,
  type ForestScene,
  type TreeArt,
} from '@/modules/world/view/forest-painter'

/**
 * The forest's baked tiles (#670) against a stub scene, as the re-review of
 * #681 asked: the cache key carries the fog, a new key drops every texture and
 * the same key keeps them, a frame bakes at most one tile, and a long pan keeps
 * the tiles within the screen-sized budget without ever freeing one on screen.
 */

const SIZE = { width: 800, height: 600 }
/** The far level's tile (`forest-painter.ts`'s `LEVELS[0]`): zoom ≤ 0.5. */
const FAR_TILE = 2048

interface FakeImage {
  key: string
  destroyed: boolean
  setOrigin(): FakeImage
  setScale(): FakeImage
  setDepth(): FakeImage
  setVisible(): FakeImage
  destroy(): void
}

function stubScene() {
  const textures = new Set<string>()
  const removed: string[] = []
  const scene: ForestScene = {
    add: {
      image: (_x: number, _y: number, key: string) => {
        const image: FakeImage = {
          key,
          destroyed: false,
          setOrigin: () => image,
          setScale: () => image,
          setDepth: () => image,
          setVisible: () => image,
          destroy: () => {
            image.destroyed = true
          },
        }
        return image as unknown as Phaser.GameObjects.Image
      },
    },
    textures: {
      addCanvas: (key: string) => textures.add(key),
      remove: (key: string) => {
        removed.push(key)
        return textures.delete(key)
      },
      exists: (key: string) => textures.has(key),
    },
  }
  return { scene, textures, removed }
}

/** A wood of trees every 400 px over `side`² world px. */
function wood(side: number): SceneScenery[] {
  const out: SceneScenery[] = []
  for (let y = 0; y < side; y += 400) {
    for (let x = 0; x < side; x += 400) out.push({ kind: 'tree', tone: 0, x, y, scale: 1 })
  }
  return out
}

const art = (): TreeArt => ({
  source: {} as CanvasImageSource,
  width: 100,
  height: 180,
  ax: 50,
  ay: 170,
})

const RECIPE: SceneForest = {
  extent: { left: 0, top: 0, right: 1000, bottom: 1000 },
  regions: [],
  bands: [],
  hard: [],
  low: [],
  ways: [],
}

let draws = 0
beforeEach(() => {
  draws = 0
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        setTransform: () => undefined,
        drawImage: () => {
          draws += 1
        },
      }),
    }),
  })
})
afterEach(() => vi.unstubAllGlobals())

/** The far tiles a view shows that hold a tree (what the painter needs). */
function farTilesOn(view: CameraView, trees: readonly SceneScenery[]): string[] {
  const range = tileRange(
    worldView(view, SIZE),
    { left: -60, top: -180, right: 1e6, bottom: 1e6 },
    FAR_TILE,
  )
  const out: string[] = []
  if (!range) return out
  for (let ty = range.y0; ty <= range.y1; ty += 1) {
    for (let tx = range.x0; tx <= range.x1; tx += 1) {
      const rect = tileRect(tx, ty, FAR_TILE)
      const holds = trees.some((t) =>
        intersects({ left: t.x - 50, right: t.x + 50, top: t.y - 170, bottom: t.y + 10 }, rect),
      )
      if (holds) out.push(`0.5:${tx}:${ty}`)
    }
  }
  return out
}

describe('the forest tiles (#670, the re-review of #681)', () => {
  it('forestKey: the fog is in the key — revealing a cell changes it, the same recipe and fog keep it', () => {
    const fog = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]
    expect(forestKey(RECIPE, fog)).toBe(forestKey(structuredClone(RECIPE), [...fog]))
    expect(forestKey(RECIPE, [...fog, { x: 2, y: 0 }])).not.toBe(forestKey(RECIPE, fog))
    expect(forestKey(RECIPE, fog.slice(1))).not.toBe(forestKey(RECIPE, fog))
    expect(
      forestKey({ ...RECIPE, hard: [{ left: 0, top: 0, right: 1, bottom: 1 }] }, fog),
    ).not.toBe(forestKey(RECIPE, fog))
  })

  it('forestKey: a revealed cell’s ground is in the key — the same cells uncovering a cut or a whole box differ (#719)', () => {
    const box = { left: 0, top: 0, right: 400, bottom: 560 }
    const whole = [{ x: 0, y: 0, box }]
    const cut = [{ x: 0, y: 0, box: { ...box, top: 240 } }]
    expect(forestKey(RECIPE, cut)).not.toBe(forestKey(RECIPE, whole))
    expect(forestKey(RECIPE, structuredClone(whole))).toBe(forestKey(RECIPE, whole))
  })

  it('a new key drops every baked texture; the same key keeps them', () => {
    const { scene, textures, removed } = stubScene()
    const tiles = new ForestTiles()
    const fog = [{ x: 0, y: 0 }]
    tiles.use(scene, forestKey(RECIPE, fog))
    const trees = wood(4000)
    const painter = new ForestPainter(scene, trees, art, 1, tiles)
    painter.show({ scrollX: 0, scrollY: 0, zoom: MIN_ZOOM }, SIZE)
    while (painter.step()) {
      /* bake every tile on screen */
    }
    const baked = [...tiles.textures.values()]
    expect(baked.length).toBeGreaterThan(0)
    // A status change that leaves the fog alone: the same key, nothing re-baked.
    tiles.use(scene, forestKey(structuredClone(RECIPE), [...fog]))
    expect([...tiles.textures.values()]).toEqual(baked)
    expect(removed).toEqual([])
    // The fog moves: every texture goes.
    tiles.use(scene, forestKey(RECIPE, [...fog, { x: 1, y: 0 }]))
    expect(tiles.textures.size).toBe(0)
    expect(removed.sort()).toEqual([...baked].sort())
    expect(textures.size).toBe(0)
  })

  it('a frame bakes at most one tile, and says when it baked nothing', () => {
    const { scene } = stubScene()
    const tiles = new ForestTiles()
    const painter = new ForestPainter(scene, wood(8000), art, 1, tiles)
    expect(painter.step()).toBe(false)
    painter.show({ scrollX: 0, scrollY: 0, zoom: MIN_ZOOM }, SIZE)
    let frames = 0
    let before = tiles.textures.size
    while (painter.step()) {
      frames += 1
      expect(tiles.textures.size - before).toBe(1)
      before = tiles.textures.size
    }
    expect(frames).toBeGreaterThan(1)
    expect(draws).toBeGreaterThan(0)
  })

  it('a long pan keeps no more tiles than the screen-sized budget and never frees a tile on screen', () => {
    const { scene, textures } = stubScene()
    const tiles = new ForestTiles()
    const trees = wood(40_000)
    const painter = new ForestPainter(scene, trees, art, 1, tiles)
    const budget = tileBudget(SIZE, MIN_ZOOM, FAR_TILE)
    for (let x = 0; x < 36_000; x += 1500) {
      const view = { scrollX: x, scrollY: x / 2, zoom: MIN_ZOOM }
      painter.show(view, SIZE)
      while (painter.step()) {
        expect(tiles.textures.size).toBeLessThanOrEqual(budget)
      }
      for (const key of farTilesOn(view, trees)) {
        expect(tiles.textures.has(key), `${key} on screen at ${x}`).toBe(true)
        expect(textures.has(tiles.textures.get(key)!)).toBe(true)
      }
    }
    expect(textures.size).toBe(tiles.textures.size)
  })
})
