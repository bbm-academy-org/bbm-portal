import * as Phaser from 'phaser'

import type {
  SceneBox,
  SceneDiff,
  SceneForest,
  SceneModel,
  SceneScenery,
  SceneSprite,
} from '@/lib/world'
import { FOG_EDGE } from '@/lib/world/fog'
import { growForest, plantForest, ROAD_HALF } from '@/lib/world/scene'

import { centreOn, dragPan, wheelZoom, type CameraView } from './camera'
import { discPoints } from './chunks'
import {
  FADE_MS,
  LIFT_MS,
  playable,
  RISE_DELAY_MS,
  RISE_DY,
  RISE_MS,
  walkAt,
  walkMs,
} from './diff-motion'
import {
  focusBox,
  focusView,
  litSprites,
  ringOf,
  targetOfSprite,
  type WorldFocus,
  type WorldTarget,
} from './focus'
import { standIns, type StandIn } from './stand-ins'
import { around, GroundPainter, type GroundLayer } from './ground'
import { ForestPainter, ForestTiles, forestKey, type TreeArt } from './forest-painter'
import { barrierArm, barrierFoot, endOn, TURNED, wingRuns } from './obstacle-lines'
import { roundedPath } from './road-path'

/**
 * The Phaser scene of `/p/world` (spec 633 §D/§E, slice 6a, #640). It PAINTS the
 * scene model the server built (`buildScene`, `src/lib/world/scene.ts`) and owns
 * the camera; every rule of what is drawn and where lives in that model, not
 * here. Loaded client-only (`WorldScene` → `dynamic(…, { ssr: false })`), so the
 * rest of `/p` never pays Phaser's bundle.
 *
 * The look follows the approved design (`design-source/world/page.html`, pick
 * 3b): painted grass, sandy roads, die-cut sticker objects, trees and bushes
 * between places, a soft cloud for fog over all ground not revealed (#671). A meaning with no cut art yet is drawn
 * by its code-drawn style-B stand-in (`./stand-ins`) — EARS-832's placeholder —
 * until sheet 2 (#636) lands.
 *
 * No status colour is painted here (EARS-830): this file reads no status and
 * imports no status tone; state is shown by the objects themselves.
 *
 * Slice 6c (#642): a click on a work, a character, an obstacle or a goal is
 * handed to the page (`onPick`), which opens its panel. While a panel is open
 * the world is dimmed and desaturated (a colour-matrix filter and a veil on the
 * main camera) and the opened object is drawn in full colour above it by a
 * second «lift» camera that sees only that object and its soft ring (design
 * pick 3b rule 4); the camera flies the object into the free area left of the
 * panel. A new model (a saved status, a polled change) restarts the scene in
 * place — same canvas, same camera, same open panel — never a page reload
 * (EARS-863).
 *
 * Slice 8 (#645): a new WORLD VERSION comes with its diff (`sceneDiff`), and
 * the rebuilt scene plays it (EARS-872) by tweening the display objects it
 * just drew — never a per-frame redraw (#667): a cloud painted once over
 * the newly revealed ground lifts while what stands there rises out of it; an object new on ground already in view fades in; a removed one
 * is drawn once more from the old model and fades out; a moved one starts at
 * its old place and walks to its new one. Under reduced motion the new world
 * simply shows.
 */

// The style-B palette of the scene (design pick 3b).
const INK = 0x3b2238
const GRASS = 0x94c463
const GRASS_BLOBS = [0x86b95a, 0x9ccb66, 0x7aaf50, 0xa9d470]
const TUFT = 0x5f9a3e
const FLOWERS = [0xfff7e0, 0xffd25a, 0xf59a3c, 0xffffff]
const LATER_GROUND = 0xbfc1ae
const ROAD_EDGE = 0x7d4f2e
const ROAD = 0xd9a868
const ROAD_MID = 0xe8c088
const ROAD_LATER_EDGE = 0x8f8a80
const ROAD_LATER = 0xd6d3c8
const PLATE = 0xa8683a
const CREAM = 0xfff6e2
const GOAL = 0xf08a24
const UNLIT = 0x9a93b0
const GREY = 0xb4b4b4
/** The red of the barrier art's striped arm. */
const ARM_RED = 0xd8473b
/** A lane off a road (`SceneStreet.minor`, #670): narrower than a road's 66 px. */
const LANE_WIDTH = 36

const FONT = "'WorldNunito', 'Nunito', system-ui, sans-serif"
const TEXT_RES = 2
/** Stand-ins are rasterised this much larger than drawn, so they stay crisp up to the camera's top zoom. */
const STAND_IN_SCALE = 1.6
/**
 * Fog is all blur (#671): one texture over the whole world, rasterised this
 * small (scene px to texture px) and stretched; its edge is softened over
 * `FOG_SOFT` scene px, half of it (`FOG_EDGE`) inside the revealed ground —
 * where the scene model ends a road that runs into fog.
 */
const FOG_SCALE = 1 / 16
const FOG_MAX_SIDE = 2048
const FOG_SOFT = 2 * FOG_EDGE
/** The cloud's even mist and its puffs (the design's lavender fog). */
const FOG = '#e6dcec'
const FOG_PUFFS = ['#ede4f2', '#ddd0e8', '#f3edf6']
/** Around the world the fog covers as far as the grass runs. */
const FOG_MARGIN = 1400

/** Baked drawings are painted at twice their size, like the text (`TEXT_RES`). */
const BAKE_RES = 2
/** Room around a baked drawing's box for its outline's outer half. */
const BAKE_PAD = 3
/** The data flag of a baked drawing's image: not an object's art. */
const BAKED = 'baked'
let bakeSeq = 0

// Ground, then the fog over every cell not revealed (#671), then roads, then
// everything that stands on the ground in screen-row order (objects and
// scenery share it, so a tree in front of a house covers it); name tags and
// plates above every object. Nothing above the fog is drawn on fogged ground
// (EARS-835): the scene model holds only what lies on revealed ground, except
// the name tag of an obstacle or goal on revealed ground, which may run over
// the fog's edge (#684).
const DEPTH = {
  ground: 0,
  later: 1,
  fog: 1.5,
  road: 2,
  // Over the roads (whose layers reach 2.4), under every object.
  forest: 2.9,
  object: 100,
  tag: 50_000,
  veil: 200_000,
  ring: 200_001,
}
/** The veil over the dimmed world (`.veil` of the design): ink at 34 %. */
const VEIL = 0x2b1b26
const VEIL_ALPHA = 0.34
const HALO = 0xffe9b8
/** A press that moves less than this is a click, not a drag. */
const CLICK_SLOP = 6
const FLY_MS = 380
/** A name wraps onto a second line past this width — never cut (the tag stays inside its column). */
const TAG_MAX = 270

export interface WorldSceneOptions {
  model: SceneModel
  /** The camera after every change — the host mirrors it into data attributes. */
  onView?: (view: CameraView) => void
  /** Called once the world is drawn — and again after every rebuild. */
  onReady?: () => void
  /** A click on an object that has a panel (slice 6c). */
  onPick?: (target: WorldTarget) => void
  /** How many far ground and road tiles are baked, on every change (#667). */
  onTiles?: (count: number) => void
}

/** What the page drives on a running scene. */
export interface WorldSceneControl {
  /**
   * Repaint with a new model in place: same canvas, camera and focus (EARS-863).
   * With a new world version's `diff`, the repaint animates it (EARS-872, #645).
   */
  setModel(model: SceneModel, diff?: SceneDiff): void
  /** Open (or close, with null) a panel's focus: dim the world, light the object, fly to it. */
  setFocus(focus: WorldFocus | null): void
}

/** Deterministic noise, so the same file always paints the same ground. */
function makeRandom(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

export function createWorldScene(options: WorldSceneOptions): Phaser.Scene & WorldSceneControl {
  let model = options.model
  // The diff of a new world version, played by the next build (#645).
  let pending: SceneDiff | null = null
  // Kept across rebuilds: the member's camera and the open panel's focus.
  let lastView: CameraView | null = null
  let focus: WorldFocus | null = null
  const drawings = standIns()
  const blobUrls: string[] = []
  // The forest (#670): grown once per recipe and baked once per recipe and
  // fog — a status change restarts the scene with both unchanged.
  const forestTiles = new ForestTiles()
  let planted: { key: string; trees: SceneScenery[] } | undefined
  const plantedFor = (forest: SceneForest) => {
    const key = JSON.stringify(forest)
    if (planted?.key !== key) planted = { key, trees: plantForest(forest) }
    return planted
  }

  class WorldScene extends Phaser.Scene implements WorldSceneControl {
    private view: CameraView = { scrollX: 0, scrollY: 0, zoom: 1 }
    /** The game objects each sprite drew (image, shadow, tag), by sprite key. */
    private objects = new Map<string, Phaser.GameObjects.GameObject[]>()
    private lift?: Phaser.Cameras.Scene2D.Camera
    private veil?: Phaser.GameObjects.Rectangle
    private ring?: Phaser.GameObjects.Graphics
    private dim?: Phaser.Filters.ColorMatrix
    private built = false
    /** The ground, and the roads apart from it (`./ground`): drawn by what the camera shows. */
    private ground?: GroundPainter
    private roads?: GroundPainter
    private forest?: ForestPainter
    private tileCount = 0
    /** The textures `bake` made in this build, freed when the next build starts. */
    private baked: string[] = []
    /** Sprites arriving by the diff: their own movement starts once they stand (#645). */
    private held = new Set<string>()
    private heldMotion = new Map<string, () => void>()

    constructor() {
      super('world')
    }

    preload() {
      for (const src of new Set(model.sprites.map((s) => s.src).filter(Boolean))) {
        if (!this.textures.exists(src)) this.load.image(src, src)
      }
      const used = new Set<string>(['castle'])
      for (const s of model.sprites) if (this.drawingFor(s)) used.add(this.drawingKey(s))
      for (const s of model.scenery) used.add(`${s.kind}/${s.tone}`)
      for (const kind of ['tree', 'bush']) for (const tone of [0, 1, 2]) used.add(`${kind}/${tone}`)
      for (const key of used) this.loadDrawing(`d:${key}`, drawings[key], STAND_IN_SCALE)
      this.load.once('complete', () => blobUrls.forEach((url) => URL.revokeObjectURL(url)))
    }

    private loadDrawing(key: string, drawing: StandIn | undefined, scale: number) {
      if (!drawing || this.textures.exists(key)) return
      const url = URL.createObjectURL(new Blob([drawing.svg], { type: 'image/svg+xml' }))
      blobUrls.push(url)
      this.load.svg(key, url, {
        width: Math.round(drawing.width * scale),
        height: Math.round(drawing.height * scale),
      })
    }

    /** The stand-in key for a sprite whose meaning has no art yet (or the goal, which is never art). */
    private drawingKey(s: SceneSprite): string {
      return s.kind === 'goal' || s.kind === 'bench' ? s.kind : s.art
    }

    private drawingFor(s: SceneSprite): StandIn | undefined {
      if (s.kind === 'goal' || s.kind === 'bench') return drawings[s.kind]
      return s.placeholder ? drawings[s.art] : undefined
    }

    create() {
      this.cameras.main.setBackgroundColor(GRASS)
      const play = pending
      pending = null
      for (const key of this.baked) this.textures.remove(key)
      this.baked = []
      this.held = new Set(play ? [...play.added, ...play.moved].map((a) => a.key) : [])
      this.heldMotion = new Map()
      const onNewGround = play ? newGround(play) : () => false
      /** Scenery and plates that stand on the newly revealed ground: they rise with it. */
      const arriving: Phaser.GameObjects.GameObject[] = []
      this.ground?.destroy()
      this.roads?.destroy()
      // The previous build's focus camera is gone with its scene.
      this.lift = undefined
      this.paintGround()
      this.paintForest()
      for (const tree of model.scenery) {
        const image = this.placeDrawing(
          `${tree.kind}/${tree.tone}`,
          tree.x,
          tree.y,
          undefined,
          tree.scale,
        )
        if (image && onNewGround(tree.x, tree.y)) arriving.push(image)
      }
      for (const region of model.regions) {
        if (region.landmark) {
          this.placeDrawing('castle', region.landmark.x, region.landmark.y, 330)
        }
      }
      this.objects = new Map()
      for (const sprite of model.sprites) {
        // Nothing renders inside create(), so the display list is still in
        // insertion order: what this sprite drew is the tail of it.
        const before = this.children.list.length
        this.drawSprite(sprite)
        const made = this.children.list.slice(before)
        this.objects.set(sprite.key, made)
        const target = targetOfSprite(sprite)
        if (!target) continue
        for (const object of made) {
          if (object instanceof Phaser.GameObjects.Image && !object.getData(BAKED)) {
            object.setInteractive({ useHandCursor: true }).setData('target', target)
          }
        }
      }
      for (const region of model.regions) {
        if (region.plateRevealed) {
          const before = this.children.list.length
          this.plate(region.plate.x, region.plate.y, region.title, region.later)
          if (onNewGround(region.plate.x, region.plate.y)) {
            arriving.push(...this.children.list.slice(before))
          }
        }
      }
      this.drawFog()
      // Before the focus is set up, so the ghosts and the lifting fog stay off its camera.
      if (play) this.playDiff(play, arriving)
      this.setUpCamera()
      this.setUpFocus()
      this.built = true
      this.events.once('shutdown', () => {
        this.built = false
      })
      options.onReady?.()
    }

    // ── panels (slice 6c) ───────────────────────────────────────────────────
    setModel(next: SceneModel, diff?: SceneDiff) {
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
      if (playable(diff, still)) pending = diff
      model = next
      if (this.built) this.scene.restart()
    }

    setFocus(next: WorldFocus | null) {
      focus = next
      if (this.built) this.applyFocus(next !== null)
    }

    private setUpFocus() {
      const main = this.cameras.main
      // A WebGL-only filter; under the canvas renderer the veil alone dims.
      this.dim = main.filters?.internal.addColorMatrix()
      if (this.dim) {
        this.dim.colorMatrix.saturate(-0.75)
        this.dim.colorMatrix.brightness(0.92, true)
      }
      this.lift = this.cameras.add(0, 0, this.scale.width, this.scale.height)
      this.lift.setZoom(this.view.zoom).setScroll(this.view.scrollX, this.view.scrollY)
      this.veil = this.add
        .rectangle(0, 0, 1, 1, VEIL, VEIL_ALPHA)
        .setScrollFactor(0)
        .setDepth(DEPTH.veil)
      this.ring = this.add.graphics().setDepth(DEPTH.ring)
      this.input.on(
        'gameobjectup',
        (pointer: Phaser.Input.Pointer, object: Phaser.GameObjects.GameObject) => {
          if (pointer.getDistance() > CLICK_SLOP) return
          // Phaser also hears a release on the page outside the canvas (a
          // panel's button lying over a sprite): only a click ON the canvas picks.
          if (pointer.event?.target !== this.game.canvas) return
          const target = object.getData('target') as WorldTarget | undefined
          if (target) options.onPick?.(target)
        },
      )
      this.applyFocus(false)
    }

    /** Dim everything but the focused object, ring it, and (on a new focus) fly to it. */
    private applyFocus(fly: boolean) {
      const main = this.cameras.main
      const { lift, veil, ring } = this
      if (!lift || !veil || !ring) return
      const on = focus !== null
      const lit = focus ? litSprites(model.sprites, focus) : []
      const litObjects = new Set(lit.flatMap((s) => this.objects.get(s.key) ?? []))
      // `cameraFilter` holds the ids of the cameras that do NOT render an object.
      for (const object of this.children.list) {
        object.cameraFilter = object === ring || litObjects.has(object) ? main.id : lift.id
      }
      // The veil covers the screen at any zoom (it is scaled about the centre).
      const { width, height } = this.scale
      veil.setPosition(width / 2, height / 2).setSize(width * 4, height * 4)
      veil.setOrigin(0.5).setVisible(on)
      if (this.dim) this.dim.active = on
      lift.setVisible(on)

      ring.clear()
      // Measured on what is drawn, so the ring and the camera fit the art.
      const box = focusBox(
        [...litObjects]
          .filter(
            (o): o is Phaser.GameObjects.Image =>
              o instanceof Phaser.GameObjects.Image && !o.getData(BAKED),
          )
          .map((image) => {
            const r = image.getBounds()
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
          }),
      )
      if (!box) return
      const { x: cx, y: cy, width: w, height: h } = ringOf(box)
      // A soft warm halo (stacked faint strokes) and a thin cream line, no fill.
      for (let i = 5; i >= 1; i -= 1) {
        ring.lineStyle(5 * i, HALO, 0.09)
        ring.strokeEllipse(cx, cy, w, h)
      }
      ring.lineStyle(2.5, CREAM, 0.9)
      ring.strokeEllipse(cx, cy, w, h)
      if (fly) this.flyTo({ x: cx, y: cy })
    }

    private flyTo(point: { x: number; y: number }) {
      const zoom = Math.min(1.1, Math.max(0.9, this.view.zoom))
      const to = focusView(point, { width: this.scale.width, height: this.scale.height }, zoom)
      const from = { ...this.view }
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
      if (still) {
        this.applyView(to)
        return
      }
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: FLY_MS,
        ease: 'Sine.easeInOut',
        onUpdate: (tween) => {
          const k = tween.getValue() ?? 1
          this.applyView({
            zoom: from.zoom + (to.zoom - from.zoom) * k,
            scrollX: from.scrollX + (to.scrollX - from.scrollX) * k,
            scrollY: from.scrollY + (to.scrollY - from.scrollY) * k,
          })
        },
      })
    }

    update() {
      // One frame bakes the ground's and the roads' next tiles, or else the
      // forest's: never all three rasters in one frame (the re-review of #681).
      const ground = this.ground?.step() ?? false
      const roads = this.roads?.step() ?? false
      if (!ground && !roads) this.forest?.step()
      const tiles = (this.ground?.tileCount ?? 0) + (this.roads?.tileCount ?? 0)
      if (tiles !== this.tileCount) {
        this.tileCount = tiles
        options.onTiles?.(tiles)
      }
    }

    private applyView(view: CameraView) {
      this.view = view
      lastView = view
      for (const camera of [this.cameras.main, this.lift]) {
        camera?.setZoom(view.zoom)
        camera?.setScroll(view.scrollX, view.scrollY)
      }
      const size = { width: this.scale.width, height: this.scale.height }
      this.ground?.show(view, size)
      this.roads?.show(view, size)
      this.forest?.show(view, size)
      options.onView?.(view)
    }

    // ── ground ──────────────────────────────────────────────────────────────
    /**
     * The grass with a later stage's grey ground, and apart from them the roads
     * and the streets, as layers of shapes in paint order, each handed to a
     * `GroundPainter` (#667), which draws only what the camera shows.
     */
    private paintGround() {
      // A tile made while a panel is open stays off the focus camera too.
      const adopt = (image: Phaser.GameObjects.Image) => {
        if (this.lift) image.cameraFilter = this.lift.id
      }
      this.ground = new GroundPainter(this, [...this.grass(), this.laterGround()], adopt)
      // The roads are a painter of their own, never baked into the ground's
      // tiles: the fog and a road's reveal go between them (spec 633).
      this.roads = new GroundPainter(this, this.ways(), adopt)
    }

    /**
     * The forest of the bands and between regions (EARS-828, #670): grown from
     * the model's recipe on its revealed ground, painted as baked tiles over
     * the roads and under every object (`./forest-painter`).
     */
    private paintForest() {
      this.forest?.destroy()
      const seed = plantedFor(model.forest)
      forestTiles.use(this, forestKey(model.forest, model.revealed))
      const art = (tree: SceneScenery): TreeArt | undefined => {
        const key = `${tree.kind}/${tree.tone}`
        const drawing = drawings[key]
        if (!drawing || !this.textures.exists(`d:${key}`)) return undefined
        const source = this.textures.get(`d:${key}`).getSourceImage() as CanvasImageSource
        return {
          source,
          width: drawing.width,
          height: drawing.height,
          ax: drawing.ax,
          ay: drawing.ay,
        }
      }
      this.forest = new ForestPainter(
        this,
        growForest(model.forest, model.revealed, seed.trees),
        art,
        DEPTH.forest,
        forestTiles,
        (image) => {
          if (this.lift) image.cameraFilter = this.lift.id
        },
      )
    }

    private grass(): GroundLayer[] {
      const margin = 1400
      const left = -margin
      const top = -margin
      const width = model.width + 2 * margin
      const height = model.height + 2 * margin
      const area = width * height
      // The same random sequence as ever, so the same file paints the same ground.
      const rnd = makeRandom(7)
      // Patches of lighter and darker grass, as in the design.
      const patches: GroundLayer = { depth: DEPTH.ground, shapes: [] }
      for (let i = 0, n = Math.round(area / 46_000); i < n; i += 1) {
        const r = 30 + rnd() * 90
        const x = left + rnd() * width
        const y = top + rnd() * height
        const colour = GRASS_BLOBS[i % 4]
        patches.shapes.push({
          x,
          y,
          bounds: around(x, y, r, r * 0.55),
          paint: (g) => {
            g.fillStyle(colour, 0.55)
            g.fillEllipse(x, y, 2 * r, r * 1.1)
          },
        })
      }
      // Grass tufts: one shared path per cell, stroked once.
      const tufts: GroundLayer = {
        depth: DEPTH.ground + 0.1,
        begin: (g) => {
          g.lineStyle(2.2, TUFT, 0.7)
          g.beginPath()
        },
        end: (g) => g.strokePath(),
        shapes: [],
      }
      for (let i = 0, n = Math.round(area / 18_000); i < n; i += 1) {
        const x = left + rnd() * width
        const y = top + rnd() * height
        tufts.shapes.push({
          x,
          y,
          bounds: { left: x - 5, top: y - 14, right: x + 14, bottom: y + 2 },
          paint: (g) => {
            g.moveTo(x, y)
            g.lineTo(x - 3, y - 10)
            g.moveTo(x + 4, y)
            g.lineTo(x + 5, y - 12)
            g.moveTo(x + 8, y)
            g.lineTo(x + 12, y - 9)
          },
        })
      }
      // Flowers.
      const flowers: GroundLayer = { depth: DEPTH.ground + 0.2, shapes: [] }
      for (let i = 0, n = Math.round(area / 56_000); i < n; i += 1) {
        const x = left + rnd() * width
        const y = top + rnd() * height
        const r = 3 + rnd() * 2
        const colour = FLOWERS[i % 4]
        const outline = discOutline(x, y, r)
        flowers.shapes.push({
          x,
          y,
          bounds: around(x, y, r, r, 1),
          paint: (g) => {
            g.fillStyle(colour, 1)
            g.lineStyle(1.2, INK, 1)
            g.fillPoints(outline, true)
            g.strokePoints(outline, true, true)
          },
        })
      }
      return [patches, tufts, flowers]
    }

    /** A later stage (EARS-837) lies on grey ground. */
    private laterGround(): GroundLayer {
      const layer: GroundLayer = { depth: DEPTH.later, shapes: [] }
      for (const r of model.regions) {
        if (!r.later) continue
        const box = { x: r.x + 60, y: r.y + 60, w: r.width - 120, h: r.height - 120 }
        layer.shapes.push({
          x: box.x + box.w / 2,
          y: box.y + box.h / 2,
          bounds: { left: box.x, top: box.y, right: box.x + box.w, bottom: box.y + box.h },
          paint: (g) => {
            g.fillStyle(LATER_GROUND, 0.75)
            g.fillRoundedRect(box.x, box.y, box.w, box.h, 220)
          },
        })
      }
      return layer
    }

    /** Roads (EARS-836) and the streets the places stand along — sandy, with a brown edge. */
    private ways(): GroundLayer[] {
      const lanes: Array<{
        points: Phaser.Math.Vector2[]
        width: number
        later: boolean
        /** No dashed middle: a lane, not a road (#670). */
        plain?: boolean
      }> = []
      for (const road of model.roads) {
        lanes.push({ points: samplePath(road.points), width: 2 * ROAD_HALF, later: road.later })
      }
      // The model's streets are already cut to revealed ground (EARS-835).
      for (const street of model.streets) {
        const a = new Phaser.Math.Vector2(street.from.x, street.from.y)
        const b = new Phaser.Math.Vector2(street.to.x, street.to.y)
        const n = Math.max(1, Math.ceil(a.distance(b) / 10))
        // A street meanders a little, like the design's hand-drawn paths.
        const normal = new Phaser.Math.Vector2(b.y - a.y, a.x - b.x).normalize()
        const length = a.distance(b)
        const points = Array.from({ length: n + 1 }, (_, i) => {
          const t = i / n
          const sway = Math.sin(t * Math.PI) * Math.sin((t * length) / 260 + a.x * 0.01) * 14
          return a.clone().lerp(b, t).add(normal.clone().scale(sway))
        })
        lanes.push({
          points,
          width: street.minor ? LANE_WIDTH : 54,
          later: street.later,
          plain: street.minor !== undefined,
        })
      }
      // Each layer as a round brush, so joins and ends are smooth: edge, sand, a
      // lighter dashed middle. A later stage's grey road runs UNDER a live one
      // where they share a way, so each has its later and its live layer.
      const layer = (step: number, colour: number, alpha = 1): GroundLayer => ({
        depth: DEPTH.road + step / 10,
        begin: (g) => g.fillStyle(colour, alpha),
        shapes: [],
      })
      const brush = (on: GroundLayer, p: Phaser.Math.Vector2, r: number) => {
        const outline = discOutline(p.x, p.y, r)
        on.shapes.push({
          x: p.x,
          y: p.y,
          bounds: around(p.x, p.y, r),
          paint: (g) => g.fillPoints(outline, true),
        })
      }
      const edge = { later: layer(0, ROAD_LATER_EDGE), live: layer(1, ROAD_EDGE) }
      const sand = { later: layer(2, ROAD_LATER), live: layer(3, ROAD) }
      const mid = layer(4, ROAD_MID, 0.55)
      for (const lane of lanes) {
        for (const p of lane.points) {
          brush(lane.later ? edge.later : edge.live, p, lane.width / 2 + 7)
          brush(lane.later ? sand.later : sand.live, p, lane.width / 2)
        }
        if (!lane.later && !lane.plain) {
          lane.points.forEach((p, i) => {
            if (i % 7 < 4) brush(mid, p, lane.width * 0.2)
          })
        }
      }
      return [edge.later, edge.live, sand.later, sand.live, mid]
    }

    /** A stand-in or scenery drawing, standing on (x, y). */
    private placeDrawing(key: string, x: number, y: number, width?: number, scale = 1) {
      const drawing = drawings[key]
      if (!drawing || !this.textures.exists(`d:${key}`)) return undefined
      const image = this.add
        .image(x, y, `d:${key}`)
        .setOrigin(drawing.ax / drawing.width, drawing.ay / drawing.height)
        .setDepth(DEPTH.object + y)
      image.setScale(((width ?? drawing.width) / drawing.width / STAND_IN_SCALE) * scale)
      return image
    }

    // ── objects ─────────────────────────────────────────────────────────────
    private drawSprite(s: SceneSprite) {
      const depth = DEPTH.object + s.depth
      const drawing = this.drawingFor(s)
      let image: Phaser.GameObjects.Image | undefined
      /** Drawn with the image and tinted with it: a barrier's arm across a west–east road. */
      const extra: Phaser.GameObjects.Image[] = []
      if (s.kind === 'obstacle' && s.src && s.art.startsWith('obstacle/barrier/')) {
        const arm = this.barrier(s, depth)
        image = arm.image
        if (arm.arm) extra.push(arm.arm)
      } else if (drawing) {
        // The stand-in is drawn at the width the model gives the object's body.
        const key = this.drawingKey(s)
        image = this.placeDrawing(
          key,
          s.x,
          s.y,
          (s.width * drawing.width) / bodyWidth(key, drawing),
        )
      } else if (s.src) {
        // A turned sprite (a sleeper, a pile piece) is placed by its centre.
        image = this.add.image(s.x, s.y, s.src).setOrigin(0.5, s.rotation ? 0.5 : 1)
        image.setScale(s.width / Math.max(1, image.width))
        if (s.rotation) image.setAngle(s.rotation)
        if (!s.rotation && s.kind !== 'pile') {
          this.add
            .ellipse(s.x, s.y - 2, s.width * 0.8, s.width * 0.16, INK, 0.16)
            .setDepth(depth - 0.1)
        }
      }
      if (image && endOn(s)) {
        // A fence or a wall across a west–east road (#670): its gate, turned
        // (narrowed, as a face seen at a slant), stands on the road from edge
        // to edge, and its line runs on north and south over the road's verge
        // into the wood on both sides.
        image.setScale(image.scaleX * TURNED, image.scaleY)
        image.setY(s.y + ROAD_HALF)
        extra.push(...this.wings(s, depth, image.getBounds().top))
      }
      if (image) image.setDepth(depth)
      for (const shown of image ? [image, ...extra] : extra) {
        if (s.look === 'grey') {
          shown.setTint(GREY).setAlpha(0.85)
        } else if (s.look === 'unlit' && !drawing) {
          // A stand-in shows «unlit» by its own dark windows; cut art is dimmed.
          shown.setTint(UNLIT)
        }
      }
      if (s.kind === 'goal') {
        if (s.label && s.progress) this.goalPlate(s.x, s.y + 14, s.label, s.progress)
        return
      }
      if (image && s.motion) {
        const moving = image
        if (this.held.has(s.key)) this.heldMotion.set(s.key, () => this.animate(moving, s))
        else this.animate(image, s)
      }
      if (s.label) {
        this.tag(s.x, s.labelY ?? s.y + 10, s.label, DEPTH.tag + s.depth, s.look === 'grey')
      }
    }

    /**
     * A barrier on its road (EARS-841/842, #670). Across a road that runs up the
     * screen the cut art stands as drawn: its housing at the road's west edge,
     * the arm over the road. Across a west–east road the housing stands at the
     * road's south edge and, closed, its arm (drawn by code in the art's red
     * and cream) runs from the pivot north over the whole road to the wood
     * beyond; open, the raised arm leaves the road clear.
     */
    private barrier(
      s: SceneSprite,
      depth: number,
    ): { image: Phaser.GameObjects.Image; arm?: Phaser.GameObjects.Image } {
      const image = this.add.image(s.x, s.y, s.src)
      const scale = s.width / Math.max(1, image.width)
      image.setScale(scale)
      // The housing's middle in the art, as a share of its width.
      const housing = s.state === 'open' ? 0.32 : 0.23
      if (s.across !== 'y') {
        image.setOrigin(housing, 1).setPosition(s.x - ROAD_HALF - 6, s.y + 14)
        return { image }
      }
      image.setOrigin(housing, 1).setPosition(s.x, barrierFoot(s))
      const span = barrierArm(s, image.height * scale)
      if (!span) return { image }
      // Closed: only the housing of the art, and the arm across the road.
      image.setCrop(0, 0, image.width * 0.43, image.height)
      const pivot = { x: span.x, y: span.bottom }
      const top = span.top
      const w = 13
      const arm = this.bake(
        { left: pivot.x - w / 2 - 2, top: top - 2, width: w + 4, height: pivot.y - top + 4 },
        depth - 0.5,
        (g) => {
          g.fillStyle(0xffffff, 1)
          g.fillRoundedRect(pivot.x - w / 2 - 2, top - 2, w + 4, pivot.y - top + 4, 7)
          g.fillStyle(CREAM, 1)
          g.fillRoundedRect(pivot.x - w / 2, top, w, pivot.y - top, 6)
          g.fillStyle(ARM_RED, 1)
          for (let y = top + 4; y < pivot.y - 8; y += 26) {
            g.fillRect(pivot.x - w / 2, y, w, Math.min(13, pivot.y - 8 - y))
          }
          g.lineStyle(3, INK, 1)
          g.strokeRoundedRect(pivot.x - w / 2, top, w, pivot.y - top, 6)
        },
      )
      return { image, arm }
    }

    /**
     * The line of a fence or a wall across a west–east road, north and south of
     * its gate (#670): seen end-on, a run of posts and rails or a strip of
     * stone with a tower at the end — drawn by code in the art's colours.
     */
    private wings(s: SceneSprite, depth: number, gateTop: number): Phaser.GameObjects.Image[] {
      const wall = s.art.startsWith('obstacle/wall/')
      const half = wall ? 17 : 11
      return wingRuns(s, gateTop).map(({ from, to, depth: dz }) =>
        this.bake(
          { left: s.x - half - 12, top: from - 14, width: 2 * half + 24, height: to - from + 28 },
          depth + dz,
          (g) => {
            const x = s.x
            if (wall) {
              g.fillStyle(0xffffff, 1)
              g.fillRect(x - half - 4, from - 4, 2 * half + 8, to - from + 8)
              g.fillStyle(0xa39686, 1)
              g.lineStyle(3.5, INK, 1)
              g.fillRect(x - half, from, 2 * half, to - from)
              g.strokeRect(x - half, from, 2 * half, to - from)
              g.lineStyle(2.5, 0x8c8072, 1)
              for (let y = from + 20; y < to - 6; y += 22)
                g.lineBetween(x - half + 3, y, x + half - 3, y)
              // A tower at the line's outer end.
              const end = from < s.y ? from : to - 40
              g.fillStyle(0xb8aea6, 1)
              g.lineStyle(3.5, INK, 1)
              g.fillRect(x - half - 8, end, 2 * half + 16, 40)
              g.strokeRect(x - half - 8, end, 2 * half + 16, 40)
              return
            }
            g.fillStyle(0xffffff, 1)
            g.fillRect(x - 9, from - 3, 18, to - from + 6)
            g.fillStyle(0xb97a44, 1)
            g.lineStyle(3, INK, 1)
            for (const dx of [-6, 2]) {
              g.fillRect(x + dx, from, 5, to - from)
              g.strokeRect(x + dx, from, 5, to - from)
            }
            for (let y = from; y <= to - 10; y += 44) {
              g.fillStyle(0xffffff, 1)
              g.fillRoundedRect(x - half - 3, y - 3, 2 * half + 6, 40, 5)
              g.fillStyle(0x8a5430, 1)
              g.lineStyle(3, INK, 1)
              g.fillRoundedRect(x - half + 2, y, 2 * half - 4, 34, 3)
              g.strokeRoundedRect(x - half + 2, y, 2 * half - 4, 34, 3)
            }
          },
        ),
      )
    }

    /**
     * A character's movement (EARS-857) — the action read from the figure, never
     * from a marker: at work it rocks over the tool; waiting at an obstacle it
     * shifts from foot to foot and leans towards what it waits for. The phase is
     * taken from the position, so neighbours never move in step.
     */
    private animate(image: Phaser.GameObjects.Image, s: SceneSprite) {
      const delay = Math.round(Math.abs(Math.sin(s.x * 0.013 + s.y * 0.007)) * 600)
      if (s.motion === 'working') {
        this.tweens.add({
          targets: image,
          angle: { from: -2, to: 4 },
          duration: 420,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
          delay,
        })
        return
      }
      const lean = 5 * (s.toward ?? 1)
      image.setAngle(lean)
      this.tweens.add({
        targets: image,
        y: { from: s.y, to: s.y - 6 },
        angle: { from: lean, to: lean * 0.2 },
        duration: 260,
        yoyo: true,
        repeat: -1,
        repeatDelay: 700,
        ease: 'Quad.easeOut',
        delay,
      })
    }

    // ── a new world version (EARS-872, #645) ────────────────────────────────
    /**
     * Plays the diff on the objects this build drew; every step is a tween of
     * position or alpha, so a frame costs no redraw (#667).
     */
    private playDiff(diff: SceneDiff, arriving: Phaser.GameObjects.GameObject[]) {
      const release = (key: string) => {
        this.held.delete(key)
        this.heldMotion.get(key)?.()
        this.heldMotion.delete(key)
        // An open panel's ring was measured where the object started: fit it again.
        if (focus) this.applyFocus(false)
      }
      // The fog over the new ground lifts: under the objects, over the
      // ground, the roads and the forest — so the land comes out of the cloud.
      const cloud = diff.revealed.length ? this.liftingFog(diff.revealed.map((c) => c.box)) : null
      if (cloud) {
        this.tweens.add({
          targets: cloud,
          alpha: 0,
          duration: LIFT_MS,
          ease: 'Sine.easeIn',
          onComplete: () => cloud.destroy(),
        })
      }
      for (const { key, rises } of diff.added) {
        for (const object of shownOf(this.objects.get(key))) this.appear(object, rises)
        this.time.delayedCall(RISE_DELAY_MS + RISE_MS, () => release(key))
      }
      for (const object of shownOf(arriving)) this.appear(object, true)
      // A removed object is drawn once more, as it stood, and fades away.
      for (const sprite of diff.removed) {
        const before = this.children.list.length
        this.held.add(sprite.key)
        this.drawSprite(sprite)
        this.held.delete(sprite.key)
        const ghost = this.children.list.slice(before)
        this.tweens.add({
          targets: shownOf(ghost),
          alpha: 0,
          duration: FADE_MS,
          ease: 'Sine.easeIn',
          onComplete: () => ghost.forEach((object) => object.destroy()),
        })
      }
      // A moved object walks from its old place to its new one, with all it drew.
      for (const move of diff.moved) {
        const parts = shownOf(this.objects.get(move.key)).map((object) => ({
          object,
          x: object.x,
          y: object.y,
        }))
        const at = (k: number) => {
          const p = walkAt(move.from, move.to, k)
          for (const part of parts) {
            part.object.x = part.x + p.x - move.to.x
            part.object.y = part.y + p.y - move.to.y
          }
        }
        at(0)
        this.tweens.addCounter({
          from: 0,
          to: 1,
          duration: walkMs(move.from, move.to),
          ease: 'Sine.easeInOut',
          onUpdate: (tween) => at(tween.getValue() ?? 1),
          onComplete: () => {
            at(1)
            release(move.key)
          },
        })
      }
    }

    /** An object new to the scene: rising out of the fog onto its place, or fading in where it stands. */
    private appear(object: Shown, rises: boolean) {
      const alpha = object.alpha
      const y = object.y
      object.alpha = 0
      if (rises) object.y = y + RISE_DY
      this.tweens.add({
        targets: object,
        alpha,
        y,
        delay: RISE_DELAY_MS,
        duration: RISE_MS,
        ease: rises ? 'Back.easeOut' : 'Sine.easeOut',
      })
    }

    /** The goal plate (`.goalplate`): the orange «k/n» badge and the title (EARS-844). */
    private goalPlate(
      x: number,
      y: number,
      label: string,
      progress: { done: number; total: number },
    ) {
      const depth = DEPTH.tag + y
      const title = this.text(label, 20, '#3b2238', '800').setWordWrapWidth(TAG_MAX, true)
      const badge = this.text(`${progress.done}/${progress.total}`, 23, '#ffffff', '900')
      const badgeW = Math.max(54, badge.width + 16)
      const badgeH = badge.height + 6
      const h = Math.max(badgeH + 10, title.height + 12)
      const w = 6 + badgeW + 9 + title.width + 14
      const left = x - w / 2
      this.bake({ left: left - 4, top: y - 4, width: w + 8, height: h + 14 }, depth, (g) => {
        g.fillStyle(INK, 0.22)
        g.fillRoundedRect(left - 4, y + 2, w + 8, h + 8, 14)
        g.fillStyle(0xffffff, 1)
        g.fillRoundedRect(left - 4, y - 4, w + 8, h + 8, 14)
        g.fillStyle(CREAM, 1)
        g.lineStyle(3.5, INK, 1)
        g.fillRoundedRect(left, y, w, h, 12)
        g.strokeRoundedRect(left, y, w, h, 12)
        g.fillStyle(GOAL, 1)
        g.lineStyle(3, INK, 1)
        g.fillRoundedRect(left + 6, y + (h - badgeH) / 2, badgeW, badgeH, 9)
        g.strokeRoundedRect(left + 6, y + (h - badgeH) / 2, badgeW, badgeH, 9)
      })
      badge
        .setPosition(left + 6 + (badgeW - badge.width) / 2, y + (h - badge.height) / 2)
        .setDepth(depth + 0.1)
      title.setPosition(left + 6 + badgeW + 9, y + (h - title.height) / 2).setDepth(depth + 0.1)
    }

    /**
     * A static vector drawing (a name tag's pill, a plate) painted ONCE into a
     * texture (#667): a live `Graphics` is re-triangulated every frame, and
     * each rounded corner is a hundred-point arc. Painted at `BAKE_RES`, like
     * the text, so it stays crisp up to the camera's top zoom. The image is
     * marked, so it is neither clickable nor measured as an object's art.
     */
    private bake(
      box: { left: number; top: number; width: number; height: number },
      depth: number,
      draw: (g: Phaser.GameObjects.Graphics) => void,
    ) {
      const left = Math.floor(box.left) - BAKE_PAD
      const top = Math.floor(box.top) - BAKE_PAD
      const width = Math.ceil(box.width) + 2 * BAKE_PAD + 1
      const height = Math.ceil(box.height) + 2 * BAKE_PAD + 1
      const g = this.make.graphics({}, false)
      g.scaleCanvas(BAKE_RES, BAKE_RES)
      g.translateCanvas(-left, -top)
      draw(g)
      const key = `bake:${(bakeSeq += 1)}`
      g.generateTexture(key, width * BAKE_RES, height * BAKE_RES)
      g.destroy()
      this.baked.push(key)
      return this.add
        .image(left, top, key)
        .setOrigin(0)
        .setScale(1 / BAKE_RES)
        .setDepth(depth)
        .setData(BAKED, true)
    }

    private text(value: string, size: number, color: string, weight: string) {
      return this.add
        .text(0, 0, value, {
          fontFamily: FONT,
          fontSize: `${size}px`,
          fontStyle: weight,
          color,
          align: 'center',
        })
        .setResolution(TEXT_RES)
    }

    /** The name tag under an object (`.ntag`): cream pill, ink outline, white ring. */
    private tag(x: number, y: number, value: string, depth: number, grey: boolean) {
      // A long name wraps to a second line; it is never cut short.
      const label = this.text(value, 19, grey ? '#76606f' : '#3b2238', '800').setWordWrapWidth(
        TAG_MAX,
        true,
      )
      const w = label.width + 22
      const h = label.height + 7
      const radius = Math.min(h / 2, 16)
      this.bake({ left: x - w / 2 - 3, top: y - 3, width: w + 6, height: h + 6 }, depth, (g) => {
        g.fillStyle(0xffffff, 1)
        g.fillRoundedRect(x - w / 2 - 3, y - 3, w + 6, h + 6, radius + 3)
        g.fillStyle(CREAM, 1)
        g.lineStyle(3, INK, 1)
        g.fillRoundedRect(x - w / 2, y, w, h, radius)
        g.strokeRoundedRect(x - w / 2, y, w, h, radius)
      })
      label.setPosition(x - label.width / 2, y + 3).setDepth(depth + 0.1)
    }

    /** The region name plate (`.plate`): leather-brown board, cream lettering. */
    private plate(x: number, y: number, value: string, grey: boolean) {
      const depth = DEPTH.tag + y
      const label = this.text(value, 22, '#fff6e2', '800')
      label.setShadow(0, 2, '#5b3220', 0, false, true)
      const w = label.width + 30
      const h = label.height + 13
      const left = x - w / 2
      this.bake({ left: left - 4, top: y - 4, width: w + 8, height: h + 14 }, depth, (g) => {
        g.fillStyle(INK, 0.22)
        g.fillRoundedRect(left - 4, y + 2, w + 8, h + 8, 11)
        g.fillStyle(0xffffff, 1)
        g.fillRoundedRect(left - 4, y - 4, w + 8, h + 8, 11)
        g.fillStyle(grey ? 0x9a948a : PLATE, 1)
        g.lineStyle(3.5, INK, 1)
        g.fillRoundedRect(left, y, w, h, 8)
        g.strokeRoundedRect(left, y, w, h, 8)
      })
      label.setPosition(left + 15, y + 6).setDepth(depth + 0.1)
    }

    // ── fog (EARS-835, #671) ────────────────────────────────────────────────
    /**
     * One soft cloud over the whole world with a hole for every revealed cell
     * (`model.revealed`): painted once per build into a small canvas and
     * stretched, so a frame costs one image whatever the camera shows. The
     * holes are cut as ONE blurred mask: cut box by box, two neighbouring
     * cells would each leave half their shared edge, a seam of fog.
     */
    private drawFog() {
      const boxes = model.revealed.map((c) => c.box)
      const left = Math.min(
        -FOG_MARGIN,
        ...model.regions.map((r) => r.x - FOG_MARGIN),
        ...boxes.map((b) => b.left),
      )
      const top = Math.min(
        -FOG_MARGIN,
        ...model.regions.map((r) => r.y - FOG_MARGIN),
        ...boxes.map((b) => b.top),
      )
      const right = Math.max(model.width + FOG_MARGIN, ...boxes.map((b) => b.right))
      const bottom = Math.max(model.height + FOG_MARGIN, ...boxes.map((b) => b.bottom))
      // The holes: every revealed cell's box, cut with a soft edge.
      this.fogImage({ left, top, right, bottom }, boxes, 'destination-out', DEPTH.fog)
    }

    /**
     * The fog that still lies on the ground a new world version revealed
     * (#645): a cloud over exactly those cells, laid under the objects, which
     * the diff then lifts. Painted once, like the fog itself.
     */
    private liftingFog(cells: SceneBox[]) {
      const pad = FOG_SOFT
      // Grown by half the soft edge, so the cloud's own soft rim lies over the
      // fog around it, never over bare ground.
      const grow = FOG_SOFT / 2
      const boxes = cells.map((b) => ({
        left: b.left - grow,
        top: b.top - grow,
        right: b.right + grow,
        bottom: b.bottom + grow,
      }))
      return this.fogImage(
        {
          left: Math.min(...boxes.map((b) => b.left)) - pad,
          top: Math.min(...boxes.map((b) => b.top)) - pad,
          right: Math.max(...boxes.map((b) => b.right)) + pad,
          bottom: Math.max(...boxes.map((b) => b.bottom)) + pad,
        },
        boxes,
        'destination-in',
        DEPTH.object - 1,
      )
    }

    /**
     * A soft cloud over `area`, painted once into a small canvas and stretched,
     * so a frame costs one image whatever the camera shows; `boxes` are cut out
     * of it (`destination-out`) or kept from it (`destination-in`) as ONE
     * blurred mask: cut box by box, two neighbouring cells would each leave half
     * their shared edge, a seam.
     */
    private fogImage(
      area: { left: number; top: number; right: number; bottom: number },
      boxes: SceneBox[],
      mode: 'destination-out' | 'destination-in',
      depth: number,
    ) {
      const { left, top, right, bottom } = area
      const k = Math.min(FOG_SCALE, FOG_MAX_SIDE / (right - left), FOG_MAX_SIDE / (bottom - top))
      const width = Math.ceil((right - left) * k)
      const height = Math.ceil((bottom - top) * k)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      // The cloud: an even mist with soft puffs in it, the same for the same world.
      ctx.fillStyle = FOG
      ctx.fillRect(0, 0, width, height)
      const rnd = makeRandom(11)
      for (let i = 0, n = Math.max(1, Math.round((width * height) / 260)); i < n; i += 1) {
        ctx.globalAlpha = 0.35 + rnd() * 0.4
        ctx.fillStyle = FOG_PUFFS[i % FOG_PUFFS.length]
        ctx.beginPath()
        ctx.arc(rnd() * width, rnd() * height, (120 + rnd() * 220) * k, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      const mask = document.createElement('canvas')
      mask.width = width
      mask.height = height
      const m = mask.getContext('2d')
      if (m) {
        m.fillStyle = '#000'
        for (const b of boxes) {
          // A texel over each side, so neighbouring boxes always meet.
          m.fillRect(
            (b.left - left) * k - 1,
            (b.top - top) * k - 1,
            (b.right - b.left) * k + 2,
            (b.bottom - b.top) * k + 2,
          )
        }
        ctx.globalCompositeOperation = mode
        ctx.filter = `blur(${Math.max(1, (FOG_SOFT / 2) * k)}px)`
        ctx.drawImage(mask, 0, 0)
        ctx.filter = 'none'
        ctx.globalCompositeOperation = 'source-over'
      }
      const key = `fog:${(bakeSeq += 1)}`
      this.textures.addCanvas(key, canvas)
      this.baked.push(key)
      return this.add
        .image(left, top, key)
        .setOrigin(0)
        .setScale(1 / k)
        .setDepth(depth)
        .setData(BAKED, true)
    }

    // ── camera (EARS-833) ───────────────────────────────────────────────────
    private setUpCamera() {
      const size = () => ({ width: this.scale.width, height: this.scale.height })
      const apply = (view: CameraView) => this.applyView(view)
      // Open on the capital and the start of its first road, at the design's
      // zoom (objects readable), not on the whole world shrunk to fit.
      const bar = 80
      const fit = Math.min(
        size().width / Math.max(1, model.frame.width),
        (size().height - bar) / Math.max(1, model.frame.height),
      )
      const zoom = Math.min(1, Math.max(0.8, fit * 0.96))
      // A rebuild (a saved status, a polled change) keeps the member's camera.
      apply(
        lastView ?? centreOn({ x: model.start.x, y: model.start.y - bar / 2 / zoom }, size(), zoom),
      )

      this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
        if (!pointer.isDown) return
        apply(
          dragPan(this.view, {
            x: pointer.x - pointer.prevPosition.x,
            y: pointer.y - pointer.prevPosition.y,
          }),
        )
      })
      this.input.on(
        'wheel',
        (pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
          const event = pointer.event as WheelEvent | undefined
          apply(
            wheelZoom(
              this.view,
              { x: pointer.x, y: pointer.y },
              dy,
              size(),
              event?.ctrlKey === true,
            ),
          )
        },
      )
      const onResize = () => {
        this.lift?.setSize(this.scale.width, this.scale.height)
        apply(this.view)
        this.applyFocus(false)
      }
      this.scale.on('resize', onResize)
      this.events.once('shutdown', () => this.scale.off('resize', onResize))
    }
  }

  return new WorldScene()
}

/** A drawn object the diff animation can move and fade (#645). */
type Shown = Phaser.GameObjects.GameObject & { x: number; y: number; alpha: number }

function shownOf(objects: ReadonlyArray<Phaser.GameObjects.GameObject> | undefined): Shown[] {
  return (objects ?? []).filter((o): o is Shown => 'alpha' in o && 'x' in o && 'y' in o)
}

/** Whether a scene point lies on the ground the diff newly revealed. */
function newGround(diff: SceneDiff): (x: number, y: number) => boolean {
  const boxes = diff.revealed.map((c) => c.box)
  return (x, y) => boxes.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
}

/**
 * How wide the object's body is inside its stand-in drawing (without the
 * drawing's margins, chimney smoke or flag), so the model's width means the
 * same for cut art and for stand-ins.
 */
function bodyWidth(key: string, drawing: StandIn): number {
  if (key === 'goal') return 120
  if (key === 'bench') return 180
  if (key.startsWith('place/factory/')) return 400
  if (key.startsWith('place/studio/') || key.startsWith('place/building/')) return 244
  if (key.startsWith('place/town/')) return 360
  return drawing.width * 0.88
}

/** A road's cell path with its corners bent round (`./road-path`), a brush dab every ~10 px (#670). */
function samplePath(points: ReadonlyArray<{ x: number; y: number }>): Phaser.Math.Vector2[] {
  return roundedPath(points).map((p) => new Phaser.Math.Vector2(p.x, p.y))
}

/**
 * Where an object's name tag hangs: under its anchor — or, for an obstacle
 * across a west–east road, under what stands on the road's south edge (the
 * barrier's housing, the gate), so the tag covers neither (#670).
 */
function discOutline(x: number, y: number, r: number): Phaser.Math.Vector2[] {
  return discPoints(x, y, r).map((p) => new Phaser.Math.Vector2(p.x, p.y))
}

export function createWorldGame(
  parent: HTMLElement,
  options: WorldSceneOptions,
): { game: Phaser.Game; control: WorldSceneControl } {
  const scene = createWorldScene(options)
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: GRASS,
    banner: false,
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    input: { mouse: { preventDefaultWheel: true } },
    render: { antialias: true },
    scene,
  })
  return { game, control: scene }
}
