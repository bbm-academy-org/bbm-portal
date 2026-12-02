import type * as Phaser from 'phaser'

import { MIN_ZOOM, type CameraView } from './camera'
import {
  chunkKey,
  intersects,
  tileBudget,
  tileRange,
  tileRect,
  worldView,
  type Rect,
} from './chunks'

/**
 * A static vector backdrop — the grass with its tufts and flowers and a later
 * stage's grey ground, or (a separate painter) the roads and streets — painted
 * so that a frame costs only what the camera shows (#667).
 *
 * Phaser replays every `Graphics` object's command list on every frame: each
 * path is re-triangulated on the CPU and nothing is culled. Painted as one
 * world-wide object, the stand world's ~12 000 shapes cost a few hundred
 * milliseconds a frame at any camera — the page ran at 2–4 frames a second.
 *
 * So the same shapes are kept two ways:
 *   - near (zoom above `FAR_ZOOM`): vector, split into cells of `chunks.ts`;
 *     only the cells on screen are drawn, so the picture is the vector one at
 *     every zoom up to the top;
 *   - far (zoom at or below `FAR_ZOOM`, where the most of the world is on
 *     screen): baked per tile into a texture at `FAR_RES`, which is never
 *     magnified there, so it looks the same as the vector it replaces.
 *
 * Both paint in ONE order: layer by layer, within a layer cell by cell (in the
 * order the cells were first met), within a cell shape by shape; a layer's
 * `begin` / `end` wrap each cell. A tile replays exactly that, clipped to the
 * tile, so translucent shapes that overlap across a cell border blend the same
 * near and far, and tiles meet without a seam.
 *
 * Tiles exist only where something is painted (`tileRange`, and a tile no cell
 * touches is skipped); at most `BAKE_PER_FRAME` are baked per frame
 * (`step`, called every frame), the near cells standing in for the ones not
 * baked yet; at most `tileBudget` stay baked, the least recently needed freed
 * first. `destroy` frees them all — the scene calls it when the next build
 * starts; the game's own destruction frees them otherwise.
 *
 * Whatever must sit BETWEEN layers, or change per frame or per focus, cannot
 * live in a painter's layers: a tile flattens them all at the first layer's
 * depth. That is why the roads are a painter of their own — the fog and a
 * road's own reveal (spec 633, #670/#671) go between the ground and the roads,
 * and a road repaint does not touch the ground. Every shape's `bounds` must
 * cover all it paints, or it is clipped at cell and tile borders.
 */
export const FAR_ZOOM = 0.5
/** Far tiles are baked at this scale: no finer than the screen at `FAR_ZOOM`. */
const FAR_RES = 0.5
/** A far tile's side in world pixels (a 1024 px texture). */
export const FAR_TILE = 2048
/** Tiles baked per frame: one tile is one canvas raster of 1024² px. */
const BAKE_PER_FRAME = 1

export interface GroundShape {
  /** Where it is anchored: the cell it is drawn in. */
  x: number
  y: number
  /** Everything it covers, outline included. */
  bounds: Rect
  paint: (g: Phaser.GameObjects.Graphics) => void
}

export interface GroundLayer {
  depth: number
  /** Set on a fresh path before each cell's shapes. */
  begin?: (g: Phaser.GameObjects.Graphics) => void
  /** Run after each cell's shapes (a stroke over a shared path). */
  end?: (g: Phaser.GameObjects.Graphics) => void
  shapes: GroundShape[]
}

interface Cell {
  layer: GroundLayer
  shapes: GroundShape[]
  bounds: Rect
  g: Phaser.GameObjects.Graphics
}

interface Tile {
  image: Phaser.GameObjects.Image
  textureKey: string
  rect: Rect
}

/** The scene surface a painter uses — a Phaser scene, or a stub in a test. */
export interface PainterScene {
  add: {
    graphics: () => Phaser.GameObjects.Graphics
    image: (x: number, y: number, key: string) => Phaser.GameObjects.Image
  }
  make: { graphics: (config: object, addToScene: boolean) => Phaser.GameObjects.Graphics }
  textures: { remove: (key: string) => unknown; exists: (key: string) => boolean }
}

export class GroundPainter {
  private readonly cells: Cell[] = []
  /** Baked tiles, least recently needed first. */
  private readonly tiles = new Map<string, Tile>()
  /** Tiles the last view needs that are not baked yet. */
  private pending: string[] = []
  private needed = new Set<string>()
  /** Where anything is painted: no tile outside it. */
  private readonly extent: Rect | null = null
  private last?: { view: CameraView; size: { width: number; height: number } }

  /**
   * @param adopt called with every far tile made later, so the scene can keep
   *   it off the focus camera.
   */
  constructor(
    private readonly scene: PainterScene,
    private readonly layers: GroundLayer[],
    private readonly adopt: (image: Phaser.GameObjects.Image) => void = () => undefined,
  ) {
    for (const layer of layers) {
      const byCell = new Map<string, Cell>()
      for (const shape of layer.shapes) {
        const key = chunkKey(shape.x, shape.y)
        let cell = byCell.get(key)
        if (!cell) {
          const g = scene.add.graphics().setDepth(layer.depth)
          layer.begin?.(g)
          cell = { layer, shapes: [], bounds: { ...shape.bounds }, g }
          byCell.set(key, cell)
        }
        cell.shapes.push(shape)
        shape.paint(cell.g)
        grow(cell.bounds, shape.bounds)
      }
      for (const cell of byCell.values()) {
        layer.end?.(cell.g)
        this.cells.push(cell)
        if (this.extent) grow(this.extent, cell.bounds)
        else this.extent = { ...cell.bounds }
      }
    }
  }

  /** How many far tiles are baked now (for tests and measurement). */
  get tileCount(): number {
    return this.tiles.size
  }

  /** Draw what the camera shows: the vector cells near, the baked tiles far. */
  show(view: CameraView, size: { width: number; height: number }) {
    this.last = { view, size }
    const shown = worldView(view, size)
    const far = view.zoom <= FAR_ZOOM
    this.needed = new Set()
    this.pending = []
    const waiting: Rect[] = []
    const range = far ? tileRange(shown, this.extent, FAR_TILE) : null
    if (range) {
      for (let ty = range.y0; ty <= range.y1; ty += 1) {
        for (let tx = range.x0; tx <= range.x1; tx += 1) {
          const rect = tileRect(tx, ty, FAR_TILE)
          if (!this.cells.some((c) => intersects(c.bounds, rect))) continue
          const key = `${tx}:${ty}`
          this.needed.add(key)
          const tile = this.tiles.get(key)
          if (tile) {
            // Most recently needed last.
            this.tiles.delete(key)
            this.tiles.set(key, tile)
          } else {
            this.pending.push(key)
            waiting.push(rect)
          }
        }
      }
    }
    for (const cell of this.cells) {
      const visible =
        intersects(cell.bounds, shown) &&
        (!far || waiting.some((rect) => intersects(cell.bounds, rect)))
      cell.g.setVisible(visible)
    }
    for (const [key, tile] of this.tiles) tile.image.setVisible(this.needed.has(key))
  }

  /** Bake the next tiles the view waits for; call once a frame. Returns whether it baked. */
  step(): boolean {
    if (!this.last || this.pending.length === 0) return false
    for (const key of this.pending.slice(0, BAKE_PER_FRAME)) {
      const [tx, ty] = key.split(':').map(Number)
      this.bake(key, tileRect(tx, ty, FAR_TILE))
    }
    this.evict(tileBudget(this.last.size, MIN_ZOOM, FAR_TILE))
    this.show(this.last.view, this.last.size)
    return true
  }

  /** Free every tile's texture. */
  destroy() {
    for (const tile of this.tiles.values()) this.free(tile)
    this.tiles.clear()
    this.pending = []
  }

  private bake(key: string, rect: Rect) {
    const g = this.scene.make.graphics({}, false)
    g.scaleCanvas(FAR_RES, FAR_RES)
    g.translateCanvas(-rect.left, -rect.top)
    for (const cell of this.cells) {
      if (!intersects(cell.bounds, rect)) continue
      cell.layer.begin?.(g)
      for (const shape of cell.shapes) if (intersects(shape.bounds, rect)) shape.paint(g)
      cell.layer.end?.(g)
    }
    const textureKey = `ground:${(tileSeq += 1)}`
    g.generateTexture(textureKey, FAR_TILE * FAR_RES, FAR_TILE * FAR_RES)
    g.destroy()
    const image = this.scene.add
      .image(rect.left, rect.top, textureKey)
      .setOrigin(0)
      .setScale(1 / FAR_RES)
      .setDepth(this.layers[0]?.depth ?? 0)
    this.tiles.set(key, { image, textureKey, rect })
    this.adopt(image)
  }

  /** Free the least recently needed tiles over `budget`; a needed one is never freed. */
  private evict(budget: number) {
    for (const [key, tile] of this.tiles) {
      if (this.tiles.size <= budget) return
      if (this.needed.has(key)) continue
      this.free(tile)
      this.tiles.delete(key)
    }
  }

  private free(tile: Tile) {
    tile.image.destroy()
    if (this.scene.textures.exists(tile.textureKey)) this.scene.textures.remove(tile.textureKey)
  }
}

let tileSeq = 0

function grow(into: Rect, by: Rect) {
  into.left = Math.min(into.left, by.left)
  into.top = Math.min(into.top, by.top)
  into.right = Math.max(into.right, by.right)
  into.bottom = Math.max(into.bottom, by.bottom)
}

/** The bounds of a box centred on (x, y) with half-sizes (rx, ry) and `stroke` of outline. */
export function around(x: number, y: number, rx: number, ry = rx, stroke = 0): Rect {
  return {
    left: x - rx - stroke,
    top: y - ry - stroke,
    right: x + rx + stroke,
    bottom: y + ry + stroke,
  }
}
