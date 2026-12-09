import type * as Phaser from 'phaser'

import type { SceneForest, SceneRevealedCell, SceneScenery } from '@/lib/world'

import { MIN_ZOOM, type CameraView } from './camera'
import { intersects, tileBudget, tileRange, tileRect, worldView, type Rect } from './chunks'

/**
 * The forest of the bands and between regions (spec 633 EARS-828, #670),
 * painted as baked tiles instead of one image per tree: the stand world grows
 * thousands of trees, and Phaser draws, sorts and (on every scene restart)
 * recreates each image of its own.
 *
 * The trees are flattened into canvas textures, tile by tile, at one of three
 * levels by zoom (`LEVELS`): a level's texture is never magnified past its
 * resolution, so the wood looks the same as single images at every zoom. Only
 * the tiles the camera shows are baked (at most `BAKE_PER_FRAME` a frame, and
 * none in a frame where the ground or the roads baked — the scene's `update`)
 * and kept (at most `tileBudget` for the screen at the lowest zoom, as the
 * ground keeps, the least recently needed freed first).
 *
 * The baked textures live in a `ForestTiles` the scene keeps across its
 * restarts: a status change restarts the scene with the same forest (its
 * recipe is the file's alone), so the new build finds its tiles already baked
 * and only places them. The tiles are dropped when the forest itself changes
 * — another file, or the fog moving (the forest grows on revealed ground only):
 * `forestKey`.
 *
 * The forest is one layer under every object (`depth`): it never stands on an
 * object or a person's yard, so nothing it covers needs the screen-row order
 * the objects and the region's own scenery keep.
 */

/** The zoom levels: up to `upTo`, tiles of `tile` world px baked at `res`. */
const LEVELS = [
  { upTo: 0.5, tile: 2048, res: 0.5 },
  { upTo: 1, tile: 1024, res: 1 },
  { upTo: Infinity, tile: 512, res: 2 },
] as const
/** Tiles baked per frame: a far tile is a 1024² raster of a few hundred trees. */
const BAKE_PER_FRAME = 1
/** The far level's tile: the budget counts tiles as the screen needs them at the lowest zoom. */
const FAR_TILE = LEVELS[0].tile

/**
 * The key of one forest's baked tiles (#670): its recipe and the revealed
 * ground it grows on — each cell and, where given, how much of its ground is
 * uncovered (a goal patch's cut cell, #719). Same key, same trees: a status
 * change that leaves the fog alone keeps every tile; the fog moving or
 * another file drops them all.
 */
export function forestKey(
  forest: SceneForest,
  revealed: readonly (Pick<SceneRevealedCell, 'x' | 'y'> &
    Partial<Pick<SceneRevealedCell, 'box'>>)[],
): string {
  const ground = (c: (typeof revealed)[number]) =>
    c.box
      ? `${c.x},${c.y}:${[c.box.left, c.box.top, c.box.right, c.box.bottom].map(Math.round).join(',')}`
      : `${c.x},${c.y}`
  return `${JSON.stringify(forest)}|${revealed.map(ground).join(';')}`
}

/** A tree's or bush's drawing: its source raster and its size and foot at scale 1. */
export interface TreeArt {
  source: CanvasImageSource
  width: number
  height: number
  ax: number
  ay: number
}

/** The scene surface the painter uses — a Phaser scene, or a stub in a test. */
export interface ForestScene {
  add: { image: (x: number, y: number, key: string) => Phaser.GameObjects.Image }
  textures: {
    addCanvas: (key: string, canvas: HTMLCanvasElement) => unknown
    remove: (key: string) => unknown
    exists: (key: string) => boolean
  }
}

/** The baked tiles of one forest, kept across scene restarts. */
export class ForestTiles {
  /** Tile key → texture key, least recently needed first. */
  readonly textures = new Map<string, string>()
  key = ''
  private seq = 0

  /** Starts a forest: a different one drops every tile of the last. */
  use(scene: ForestScene, key: string) {
    if (key === this.key) return
    this.clear(scene)
    this.key = key
  }

  clear(scene: ForestScene) {
    for (const texture of this.textures.values()) {
      if (scene.textures.exists(texture)) scene.textures.remove(texture)
    }
    this.textures.clear()
  }

  nextKey(): string {
    return `forest:${(this.seq += 1)}`
  }
}

export class ForestPainter {
  /** Each tree's drawn box, in the trees' (back-to-front) order. */
  private readonly boxes: Rect[] = []
  private readonly buckets = new Map<string, number[]>()
  private extent: Rect | null = null
  /** This build's image of each baked tile on screen. */
  private readonly images = new Map<string, { image: Phaser.GameObjects.Image; rect: Rect }>()
  private pending: Array<{ key: string; rect: Rect; res: number }> = []
  private needed = new Set<string>()
  private last?: { view: CameraView; size: { width: number; height: number } }

  constructor(
    private readonly scene: ForestScene,
    private readonly trees: readonly SceneScenery[],
    private readonly art: (tree: SceneScenery) => TreeArt | undefined,
    private readonly depth: number,
    private readonly tiles: ForestTiles,
    private readonly adopt: (image: Phaser.GameObjects.Image) => void = () => undefined,
  ) {
    trees.forEach((tree, i) => {
      const a = art(tree)
      const box = a
        ? {
            left: tree.x - a.ax * tree.scale,
            top: tree.y - a.ay * tree.scale,
            right: tree.x + (a.width - a.ax) * tree.scale,
            bottom: tree.y + (a.height - a.ay) * tree.scale,
          }
        : { left: tree.x, top: tree.y, right: tree.x, bottom: tree.y }
      this.boxes.push(box)
      if (!a) return
      if (this.extent) grow(this.extent, box)
      else this.extent = { ...box }
      for (const key of bucketKeys(box)) {
        const list = this.buckets.get(key)
        if (list) list.push(i)
        else this.buckets.set(key, [i])
      }
    })
  }

  /** How many forest tiles are baked now (for measurement). */
  get tileCount(): number {
    return this.tiles.textures.size
  }

  /** Show the tiles the camera needs; queue the ones not baked yet. */
  show(view: CameraView, size: { width: number; height: number }) {
    this.last = { view, size }
    const level = LEVELS.find((l) => view.zoom <= l.upTo) ?? LEVELS[LEVELS.length - 1]
    const range = tileRange(worldView(view, size), this.extent, level.tile)
    this.needed = new Set()
    this.pending = []
    if (range) {
      for (let ty = range.y0; ty <= range.y1; ty += 1) {
        for (let tx = range.x0; tx <= range.x1; tx += 1) {
          const rect = tileRect(tx, ty, level.tile)
          if (this.treesIn(rect).length === 0) continue
          const key = `${level.res}:${tx}:${ty}`
          this.needed.add(key)
          const texture = this.tiles.textures.get(key)
          if (texture) {
            // Most recently needed last.
            this.tiles.textures.delete(key)
            this.tiles.textures.set(key, texture)
            this.place(key, texture, rect, level.res)
          } else {
            this.pending.push({ key, rect, res: level.res })
          }
        }
      }
    }
    // A tile not baked yet keeps the last level's tiles over it in view meanwhile.
    for (const [key, { image, rect }] of this.images) {
      image.setVisible(this.needed.has(key) || this.pending.some((p) => intersects(p.rect, rect)))
    }
  }

  /** Bake the next tile the view waits for; call once a frame, when nothing else baked. Returns whether it baked. */
  step(): boolean {
    if (!this.last || this.pending.length === 0) return false
    for (const { key, rect, res } of this.pending.slice(0, BAKE_PER_FRAME)) {
      const texture = this.tiles.nextKey()
      this.scene.textures.addCanvas(texture, this.bake(rect, res))
      this.tiles.textures.set(key, texture)
    }
    this.evict(tileBudget(this.last.size, MIN_ZOOM, FAR_TILE))
    this.show(this.last.view, this.last.size)
    return true
  }

  /** This build's images; the baked textures stay with `ForestTiles`. */
  destroy() {
    for (const { image } of this.images.values()) image.destroy()
    this.images.clear()
    this.pending = []
  }

  private place(key: string, texture: string, rect: Rect, res: number) {
    if (this.images.has(key)) return
    const image = this.scene.add
      .image(rect.left, rect.top, texture)
      .setOrigin(0)
      .setScale(1 / res)
      .setDepth(this.depth)
    this.images.set(key, { image, rect })
    this.adopt(image)
  }

  /** The trees whose drawing reaches into `rect`, back to front. */
  private treesIn(rect: Rect): number[] {
    const out = new Set<number>()
    for (const key of bucketKeys(rect)) {
      for (const i of this.buckets.get(key) ?? []) {
        if (intersects(this.boxes[i], rect)) out.add(i)
      }
    }
    return [...out].sort((a, b) => a - b)
  }

  private bake(rect: Rect, res: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round((rect.right - rect.left) * res)
    canvas.height = Math.round((rect.bottom - rect.top) * res)
    // The default (cheaper) smoothing: a far tile downscales a few hundred
    // trees, and 'high' made the zoom-out's longest task (the re-review of #681).
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(res, 0, 0, res, -rect.left * res, -rect.top * res)
    for (const i of this.treesIn(rect)) {
      const tree = this.trees[i]
      const a = this.art(tree)
      if (!a) continue
      const box = this.boxes[i]
      ctx.drawImage(a.source, box.left, box.top, box.right - box.left, box.bottom - box.top)
    }
    return canvas
  }

  /** Free the least recently needed tiles over the budget; a needed one is never freed. */
  private evict(budget: number) {
    for (const [key, texture] of this.tiles.textures) {
      if (this.tiles.textures.size <= budget) return
      if (this.needed.has(key)) continue
      this.images.get(key)?.image.destroy()
      this.images.delete(key)
      if (this.scene.textures.exists(texture)) this.scene.textures.remove(texture)
      this.tiles.textures.delete(key)
    }
  }
}

const BUCKET = 512

function bucketKeys(box: Rect): string[] {
  const out: string[] = []
  for (let y = Math.floor(box.top / BUCKET); y <= Math.floor(box.bottom / BUCKET); y += 1) {
    for (let x = Math.floor(box.left / BUCKET); x <= Math.floor(box.right / BUCKET); x += 1) {
      out.push(`${x},${y}`)
    }
  }
  return out
}

function grow(into: Rect, by: Rect) {
  into.left = Math.min(into.left, by.left)
  into.top = Math.min(into.top, by.top)
  into.right = Math.max(into.right, by.right)
  into.bottom = Math.max(into.bottom, by.bottom)
}
