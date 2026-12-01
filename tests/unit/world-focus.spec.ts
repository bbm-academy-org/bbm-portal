// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { spriteBox, type SceneSprite } from '@/lib/world'
import { worldPoint } from '@/modules/world/view/camera'
import {
  focusBox,
  focusView,
  litSprites,
  PANEL_DOCK,
  ringOf,
  targetOfSprite,
} from '@/modules/world/view/focus'

/**
 * What a click in the scene opens and what the camera then shows (spec 633
 * slice 6c, #642; EARS-849/845/860/861 and design pick 3b rules 2 and 4): pure
 * helpers between the scene model and the panels.
 */

const sprite = (over: Partial<SceneSprite>): SceneSprite => ({
  key: 'k',
  objectId: 'o',
  kind: 'place',
  src: '/p/world/x.png',
  placeholder: false,
  art: 'item/document',
  x: 100,
  y: 200,
  width: 50,
  depth: 0,
  look: 'full',
  hidden: false,
  ...over,
})

describe('scene clicks and focus (spec 633 slice 6c)', () => {
  it('a work drawn in the scene (part, key, chair) opens its card', () => {
    expect(targetOfSprite(sprite({ kind: 'part', key: 'part:frame', objectId: 'line' }))).toEqual({
      kind: 'work',
      id: 'frame',
    })
    expect(targetOfSprite(sprite({ kind: 'key', key: 'key:deal', objectId: 'deal' }))).toEqual({
      kind: 'work',
      id: 'deal',
    })
    expect(targetOfSprite(sprite({ kind: 'chair', objectId: 'edit' }))).toEqual({
      kind: 'work',
      id: 'edit',
    })
  })

  it('a character (standing, under its pile or asleep on the bench) opens the person', () => {
    for (const kind of ['character', 'pile', 'bench'] as const) {
      expect(targetOfSprite(sprite({ kind, objectId: 'maria' }))).toEqual({
        kind: 'person',
        id: 'maria',
      })
    }
  })

  it('an obstacle opens its keys, a goal its recipe; a place, fog and silhouettes open nothing', () => {
    expect(targetOfSprite(sprite({ kind: 'obstacle', objectId: 'gate' }))).toEqual({
      kind: 'obstacle',
      id: 'gate',
    })
    expect(targetOfSprite(sprite({ kind: 'goal', objectId: 'launch' }))).toEqual({
      kind: 'goal',
      id: 'launch',
    })
    expect(targetOfSprite(sprite({ kind: 'place' }))).toBeNull()
    expect(targetOfSprite(sprite({ kind: 'goal', hidden: true }))).toBeNull()
    expect(targetOfSprite(sprite({ kind: 'goal', look: 'silhouette' }))).toBeNull()
  })

  it('lights the opened object; a work with no own sprite lights its place', () => {
    const part = sprite({ kind: 'part', key: 'part:frame', objectId: 'line' })
    const conveyor = sprite({ kind: 'conveyor', key: 'place:line', objectId: 'line' })
    const hall = sprite({ kind: 'place', key: 'place:hall', objectId: 'hall' })
    const ilya = sprite({ kind: 'character', key: 'person:ilya', objectId: 'ilya' })
    const all = [part, conveyor, hall, ilya]
    expect(litSprites(all, { kind: 'work', id: 'frame', placeId: 'line' })).toEqual([part])
    expect(litSprites(all, { kind: 'work', id: 'script', placeId: 'hall' })).toEqual([hall])
    expect(litSprites(all, { kind: 'person', id: 'ilya' })).toEqual([ilya])
    expect(litSprites(all, { kind: 'atlas' })).toEqual([])
  })

  it('the focus box spans the lit objects; the ring is a wide flat ellipse around it', () => {
    const a = spriteBox(sprite({ x: 100, y: 200, width: 50 }))
    const b = { left: 280, right: 340, top: 150, bottom: 260 }
    const box = focusBox([a, b])!
    expect(box).toEqual({ left: a.left, right: 340, top: Math.min(a.top, 150), bottom: 260 })
    expect(focusBox([])).toBeNull()
    const ring = ringOf({ left: 0, right: 120, top: 0, bottom: 200 })
    expect(ring.x).toBe(60)
    expect(ring.y).toBe(100)
    expect(ring.width).toBeGreaterThan(ring.height)
    expect(ring.width).toBeGreaterThanOrEqual(180)
    expect(ring.height).toBeGreaterThanOrEqual(170)
  })

  it('design rule 2: the camera centres the object in the free area left of the docked panel', () => {
    const size = { width: 1440, height: 900 }
    const view = focusView({ x: 1234, y: 567 }, size, 1.1)
    const freeCentre = { x: (size.width - PANEL_DOCK) / 2, y: size.height * 0.52 }
    const shown = worldPoint(view, freeCentre, size)
    expect(shown.x).toBeCloseTo(1234)
    expect(shown.y).toBeCloseTo(567)
    expect(view.zoom).toBe(1.1)
  })
})
