import * as Phaser from 'phaser'

import type { SceneModel, SceneSprite } from '@/lib/world'

import { centreOn, dragPan, wheelZoom, type CameraView } from './camera'

/**
 * The Phaser scene of `/p/world` (spec 633 §D/§E, slice 6a, #640). It PAINTS the
 * scene model the server built (`buildScene`, `src/lib/world/scene.ts`) and owns
 * the camera; every rule of what is drawn lives in that model, not here. Loaded
 * client-only (`WorldScene` → `dynamic(…, { ssr: false })`), so the rest of `/p`
 * never pays Phaser's bundle.
 *
 * No status colour is painted here (EARS-830): this file reads no status and
 * imports no status tone; state is shown by the objects themselves.
 */

// The style-B palette of the scene (design pick 3b, `design-source/world/page.html`).
const INK = 0x3b2238
const GRASS = 0x94c463
const ZONE = 0xa3cf6e
const ZONE_EDGE = 0x83b153
const ZONE_LATER = 0xc2c2b4
const ZONE_LATER_EDGE = 0xa6a698
const ROAD = 0xdcc08e
const ROAD_EDGE = 0xb08d5f
const ROAD_LATER = 0xd6d3c8
const ROAD_LATER_EDGE = 0xb3b0a5
const FOG = 0xeef2f3
const PLATE = 0xa8683a
const CREAM = 0xfff6e2
const GOAL = 0xf08a24
const SHADOW = 0x3b2238
const UNLIT = 0x8f8aa8
const GREY = 0xb4b4b4

const FONT = "'WorldNunito', 'Nunito', system-ui, sans-serif"
const TEXT_RES = 2

// Name tags sit on their own layer above every object (and below the fog), so a
// tag is never covered by the object in the row in front of it.
const DEPTH = {
  zone: 0,
  road: 1,
  plate: 2,
  object: 100,
  tag: 50_000,
  fog: 100_000,
  silhouette: 100_001,
}
/** A tag never runs wider than a cell, so neighbouring tags do not collide. */
const TAG_MAX = 150

export interface WorldSceneOptions {
  model: SceneModel
  /** The camera after every change — the host mirrors it into data attributes. */
  onView?: (view: CameraView) => void
  /** Called once the first frame with the world is drawn. */
  onReady?: () => void
}

export function createWorldScene(options: WorldSceneOptions): Phaser.Scene {
  const { model } = options

  class WorldScene extends Phaser.Scene {
    private view: CameraView = { scrollX: 0, scrollY: 0, zoom: 1 }

    constructor() {
      super('world')
    }

    preload() {
      for (const src of new Set(model.sprites.map((s) => s.src).filter(Boolean))) {
        this.load.image(src, src)
      }
    }

    create() {
      this.cameras.main.setBackgroundColor(GRASS)
      this.drawZones()
      this.drawRoads()
      for (const sprite of model.sprites) this.drawSprite(sprite)
      this.drawFog()
      this.setUpCamera()
      options.onReady?.()
    }

    // ── ground ──────────────────────────────────────────────────────────────
    private drawZones() {
      const g = this.add.graphics().setDepth(DEPTH.zone)
      model.regions.forEach((r, index) => {
        const inset = 10
        g.fillStyle(r.later ? ZONE_LATER_EDGE : ZONE_EDGE, 1)
        g.fillRoundedRect(
          r.x + inset - 6,
          r.y + inset - 4,
          r.width - 2 * inset + 12,
          r.height - 2 * inset + 12,
          48,
        )
        g.fillStyle(r.later ? ZONE_LATER : ZONE, 1)
        g.fillRoundedRect(r.x + inset, r.y + inset, r.width - 2 * inset, r.height - 2 * inset, 44)
        // Grass tufts: a deterministic sprinkle, so the same file always looks the same.
        g.fillStyle(r.later ? ZONE_LATER_EDGE : ZONE_EDGE, 0.55)
        for (let i = 0; i < 14; i += 1) {
          const u = fract(Math.sin((index + 1) * 12.9898 + i * 78.233) * 43758.5453)
          const v = fract(Math.sin((index + 1) * 39.3468 + i * 11.135) * 24634.6345)
          g.fillEllipse(r.x + 40 + u * (r.width - 80), r.y + 30 + v * (r.height - 60), 18, 7)
        }
        if (!r.fogged) this.plate(r.x + 36, r.y + 34, r.title, DEPTH.plate, 'left')
      })
    }

    private drawRoads() {
      const g = this.add.graphics().setDepth(DEPTH.road)
      for (const road of model.roads) {
        g.lineStyle(48, road.later ? ROAD_LATER_EDGE : ROAD_EDGE, 1)
        g.lineBetween(road.from.x, road.from.y, road.to.x, road.to.y)
      }
      for (const road of model.roads) {
        g.lineStyle(38, road.later ? ROAD_LATER : ROAD, 1)
        g.lineBetween(road.from.x, road.from.y, road.to.x, road.to.y)
      }
      // Round road ends at the region centres.
      for (const road of model.roads) {
        g.fillStyle(road.later ? ROAD_LATER : ROAD, 1)
        g.fillCircle(road.to.x, road.to.y, 19)
        g.fillCircle(road.from.x, road.from.y, 19)
      }
    }

    // ── objects ─────────────────────────────────────────────────────────────
    private drawSprite(s: SceneSprite) {
      if (s.hidden) return
      const depth = (s.look === 'silhouette' ? DEPTH.silhouette : DEPTH.object) + s.depth
      if (s.kind === 'goal') {
        this.drawGoal(s, depth)
        return
      }
      if (s.src) {
        const image = this.add.image(s.x, s.y, s.src).setOrigin(0.5, 1).setDepth(depth)
        image.setScale(s.width / Math.max(1, image.width))
        if (s.look !== 'silhouette') {
          this.add
            .ellipse(s.x, s.y - 2, s.width * 0.8, s.width * 0.16, SHADOW, 0.16)
            .setDepth(depth - 0.1)
        }
        if (s.look === 'silhouette') {
          // Multiply keeps the sprite's own alpha, so the outline stays the object's.
          image.setTint(INK).setAlpha(0.45)
        } else if (s.look === 'grey') {
          image.setTint(GREY).setAlpha(0.85)
        } else if (s.look === 'unlit') {
          image.setTint(UNLIT)
        }
      }
      if (s.label) this.tag(s.x, s.y - 6, s.label, DEPTH.tag + s.depth, s.look === 'grey')
    }

    private drawGoal(s: SceneSprite, depth: number) {
      const g = this.add.graphics().setDepth(depth)
      const silhouette = s.look === 'silhouette'
      // A flag on a pole: drawn by code in the style's outline.
      g.fillStyle(SHADOW, silhouette ? 0 : 0.16)
      g.fillEllipse(s.x, s.y - 2, 44, 10)
      g.lineStyle(6, INK, silhouette ? 0.5 : 1)
      g.lineBetween(s.x, s.y, s.x, s.y - 92)
      g.fillStyle(silhouette ? INK : GOAL, silhouette ? 0.5 : 1)
      g.lineStyle(4, INK, silhouette ? 0.5 : 1)
      g.beginPath()
      g.moveTo(s.x + 3, s.y - 90)
      g.lineTo(s.x + 48, s.y - 76)
      g.lineTo(s.x + 3, s.y - 62)
      g.closePath()
      g.fillPath()
      g.strokePath()
      if (silhouette || !s.label || !s.progress) return
      // The goal plate (`.goalplate`): the «k/n» badge and the title (EARS-844),
      // hung on the pole under the pennant so it never covers the cell below.
      const title = this.add
        .text(0, 0, s.label, {
          fontFamily: FONT,
          fontSize: '15px',
          fontStyle: '800',
          color: '#3b2238',
        })
        .setResolution(TEXT_RES)
      const badge = this.add
        .text(0, 0, `${s.progress.done}/${s.progress.total}`, {
          fontFamily: FONT,
          fontSize: '17px',
          fontStyle: '900',
          color: '#ffffff',
        })
        .setResolution(TEXT_RES)
      const badgeW = Math.max(40, badge.width + 14)
      const w = 5 + badgeW + 8 + title.width + 12
      const h = 36
      const x = s.x + 8
      const y = s.y - 54
      const plate = this.add.graphics().setDepth(depth + 0.4)
      plate.fillStyle(0xffffff, 1)
      plate.fillRoundedRect(x - 4, y - 4, w + 8, h + 8, 14)
      plate.fillStyle(CREAM, 1)
      plate.lineStyle(3.5, INK, 1)
      plate.fillRoundedRect(x, y, w, h, 11)
      plate.strokeRoundedRect(x, y, w, h, 11)
      plate.fillStyle(GOAL, 1)
      plate.lineStyle(3, INK, 1)
      plate.fillRoundedRect(x + 5, y + 4, badgeW, h - 8, 8)
      plate.strokeRoundedRect(x + 5, y + 4, badgeW, h - 8, 8)
      badge
        .setPosition(x + 5 + (badgeW - badge.width) / 2, y + (h - badge.height) / 2)
        .setDepth(depth + 0.5)
      title.setPosition(x + 5 + badgeW + 8, y + (h - title.height) / 2).setDepth(depth + 0.5)
    }

    /** The name tag under an object (`.ntag`): cream pill, ink outline. */
    private tag(x: number, y: number, text: string, depth: number, grey: boolean) {
      const label = this.add
        .text(0, 0, text, {
          fontFamily: FONT,
          fontSize: '14px',
          fontStyle: '800',
          color: grey ? '#76606f' : '#3b2238',
        })
        .setResolution(TEXT_RES)
      // Ellipsise a long name to the cell; the full name is the panel's (6c).
      if (label.width > TAG_MAX) {
        let cut = text
        while (cut.length > 1 && label.width > TAG_MAX) {
          cut = cut.slice(0, -1)
          label.setText(`${cut.trimEnd()}…`)
        }
      }
      const w = label.width + 22
      const h = label.height + 8
      const g = this.add.graphics().setDepth(depth)
      g.fillStyle(0xffffff, 1)
      g.fillRoundedRect(x - w / 2 - 3, y - 3, w + 6, h + 6, (h + 6) / 2)
      g.fillStyle(CREAM, 1)
      g.lineStyle(3, INK, 1)
      g.fillRoundedRect(x - w / 2, y, w, h, h / 2)
      g.strokeRoundedRect(x - w / 2, y, w, h, h / 2)
      label.setPosition(x - label.width / 2, y + 4).setDepth(depth + 0.1)
    }

    /** The region name plate (`.plate`): leather-brown board, cream lettering. */
    private plate(x: number, y: number, text: string, depth: number, align: 'left') {
      const label = this.add
        .text(0, 0, text, {
          fontFamily: FONT,
          fontSize: '17px',
          fontStyle: '800',
          color: '#fff6e2',
        })
        .setResolution(TEXT_RES)
      const w = label.width + 28
      const h = label.height + 12
      const left = align === 'left' ? x : x - w / 2
      const g = this.add.graphics().setDepth(depth)
      g.fillStyle(0xffffff, 1)
      g.fillRoundedRect(left - 4, y - 4, w + 8, h + 8, 11)
      g.fillStyle(PLATE, 1)
      g.lineStyle(3.5, INK, 1)
      g.fillRoundedRect(left, y, w, h, 8)
      g.strokeRoundedRect(left, y, w, h, 8)
      label.setPosition(left + 14, y + 6).setDepth(depth + 0.1)
    }

    // ── fog (EARS-835) ──────────────────────────────────────────────────────
    private drawFog() {
      const g = this.add.graphics().setDepth(DEPTH.fog)
      for (const r of model.regions) {
        if (!r.fogged) continue
        g.fillStyle(FOG, 0.93)
        g.fillRoundedRect(r.x + 4, r.y + 4, r.width - 8, r.height - 8, 60)
        // Soft cloud edge: overlapping puffs along the border.
        g.fillStyle(FOG, 0.75)
        const step = 70
        const puff = (x: number, y: number, i: number) =>
          g.fillCircle(x, y, 26 + 14 * fract(Math.sin(x * 12.9898 + y * 78.233 + i) * 43758.5453))
        for (let x = r.x + 30; x < r.x + r.width - 20; x += step) {
          puff(x, r.y + 18, 1)
          puff(x + step / 2, r.y + r.height - 18, 2)
        }
        for (let y = r.y + 40; y < r.y + r.height - 30; y += step) {
          puff(r.x + 18, y, 3)
          puff(r.x + r.width - 18, y + step / 2, 4)
        }
      }
    }

    // ── camera (EARS-833) ───────────────────────────────────────────────────
    private setUpCamera() {
      const camera = this.cameras.main
      const size = () => ({ width: this.scale.width, height: this.scale.height })
      const apply = (view: CameraView) => {
        this.view = view
        camera.setZoom(view.zoom)
        camera.setScroll(view.scrollX, view.scrollY)
        options.onView?.(view)
      }
      // Open on the whole world, framed: the capital and every region in view.
      const fit = Math.min(size().width / model.width, (size().height - 80) / model.height) * 0.92
      apply(
        centreOn(
          { x: model.width / 2, y: model.height / 2 - 40 / Math.max(0.35, fit) },
          size(),
          Math.min(1, Math.max(0.35, fit)),
        ),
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
      this.scale.on('resize', () => apply(this.view))
    }
  }

  return new WorldScene()
}

function fract(n: number): number {
  return n - Math.floor(n)
}

export function createWorldGame(parent: HTMLElement, options: WorldSceneOptions): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: GRASS,
    banner: false,
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    input: { mouse: { preventDefaultWheel: true } },
    render: { antialias: true },
    scene: createWorldScene(options),
  })
}
