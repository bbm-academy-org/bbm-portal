import * as Phaser from 'phaser'

import type { CameraView } from './camera'
import { chunkKey, intersects, worldView, type Rect } from './chunks'

/**
 * The world's static vector ground — grass, tufts, flowers, a later stage's grey
 * ground, roads and streets — painted so that a frame costs only what the camera
 * shows (#667).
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
 *     screen): baked once per tile into a texture at `FAR_RES`, which is
 *     never magnified there, so it looks the same as the vector it replaces.
 *
 * A tile replays the layers in their order and each layer's shapes in theirs,
 * clipped to the tile, so tiles meet without a seam. The tiles are baked when
 * first seen and freed with the scene.
 */
export const FAR_ZOOM = 0.5
/** Far tiles are baked at this scale: no finer than the screen at `FAR_ZOOM`. */
const FAR_RES = 0.5
/** A far tile's side in world pixels (a 1024 px texture). */
const FAR_TILE = 2048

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
  /** Set on a fresh Graphics before the layer's shapes. */
  begin?: (g: Phaser.GameObjects.Graphics) => void
  /** Run after the layer's shapes (a stroke over a shared path). */
  end?: (g: Phaser.GameObjects.Graphics) => void
  shapes: GroundShape[]
}

interface Cell {
  g: Phaser.GameObjects.Graphics
  bounds: Rect
}

export class GroundPainter {
  private readonly cells: Cell[] = []
  private readonly tiles = new Map<string, Phaser.GameObjects.Image>()

  /**
   * @param adopt called with every far tile made later (its texture key too),
   *   so the scene can keep it off the focus camera and free its texture.
   */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layers: GroundLayer[],
    private readonly adopt: (image: Phaser.GameObjects.Image, textureKey: string) => void,
  ) {
    for (const layer of layers) {
      const byCell = new Map<string, Cell>()
      for (const shape of layer.shapes) {
        const key = chunkKey(shape.x, shape.y)
        let cell = byCell.get(key)
        if (!cell) {
          const g = scene.add.graphics().setDepth(layer.depth)
          layer.begin?.(g)
          cell = { g, bounds: { ...shape.bounds } }
          byCell.set(key, cell)
        }
        shape.paint(cell.g)
        grow(cell.bounds, shape.bounds)
      }
      for (const cell of byCell.values()) {
        layer.end?.(cell.g)
        this.cells.push(cell)
      }
    }
  }

  /** Draw what the camera shows: the vector cells near, the baked tiles far. */
  show(view: CameraView, size: { width: number; height: number }) {
    const shown = worldView(view, size)
    const far = view.zoom <= FAR_ZOOM
    for (const cell of this.cells) cell.g.setVisible(!far && intersects(cell.bounds, shown))
    if (far) {
      const x0 = Math.floor(shown.left / FAR_TILE)
      const x1 = Math.floor(shown.right / FAR_TILE)
      const y0 = Math.floor(shown.top / FAR_TILE)
      const y1 = Math.floor(shown.bottom / FAR_TILE)
      for (let tx = x0; tx <= x1; tx += 1) {
        for (let ty = y0; ty <= y1; ty += 1) this.tile(tx, ty)
      }
    }
    for (const image of this.tiles.values()) {
      const rect = {
        left: image.x,
        top: image.y,
        right: image.x + FAR_TILE,
        bottom: image.y + FAR_TILE,
      }
      image.setVisible(far && intersects(rect, shown))
    }
  }

  private tile(tx: number, ty: number) {
    const key = `${tx}:${ty}`
    if (this.tiles.has(key)) return
    const rect = {
      left: tx * FAR_TILE,
      top: ty * FAR_TILE,
      right: (tx + 1) * FAR_TILE,
      bottom: (ty + 1) * FAR_TILE,
    }
    const g = this.scene.make.graphics({}, false)
    g.scaleCanvas(FAR_RES, FAR_RES)
    g.translateCanvas(-rect.left, -rect.top)
    for (const layer of this.layers) {
      layer.begin?.(g)
      for (const shape of layer.shapes) if (intersects(shape.bounds, rect)) shape.paint(g)
      layer.end?.(g)
    }
    const textureKey = `ground:${(tileSeq += 1)}`
    g.generateTexture(textureKey, FAR_TILE * FAR_RES, FAR_TILE * FAR_RES)
    g.destroy()
    const image = this.scene.add
      .image(rect.left, rect.top, textureKey)
      .setOrigin(0)
      .setScale(1 / FAR_RES)
      .setDepth(this.layers[0]?.depth ?? 0)
    this.tiles.set(key, image)
    this.adopt(image, textureKey)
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
