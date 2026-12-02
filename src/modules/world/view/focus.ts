// Types only: the library's index also exports the server-side reader, whose
// values must never reach the client bundle.
import type { SceneBox, SceneSprite } from '@/lib/world'

import type { CameraView } from './camera'

/**
 * Between the scene and the panels (spec 633 slice 6c, #642): what a click on
 * a sprite opens, which sprites the open panel lights above the dimmed world,
 * and where the camera puts them (design pick 3b rules 2 and 4). Pure — the
 * Phaser scene and the panels both call it.
 */

/** What a panel shows. */
export type WorldTarget =
  | { kind: 'work'; id: string }
  | { kind: 'person'; id: string }
  | { kind: 'obstacle'; id: string }
  | { kind: 'goal'; id: string }

/**
 * An open panel: an object's, or a list that lights nothing — the atlas, or the
 * problems list before a row is shown (slice 6d: a shown row focuses its object).
 */
export type WorldFocus =
  | { kind: 'work'; id: string; placeId?: string }
  | { kind: 'person' | 'obstacle' | 'goal'; id: string }
  | { kind: 'atlas' | 'problems' }

/** The panel's width plus its 16 px inset: the strip at the right the panel covers. */
export const PANEL_DOCK = 448 + 16

/**
 * The object a clicked sprite stands for; null — nothing to open (a place).
 * Fogged ground has no sprites (EARS-835), so nothing in fog is ever picked.
 */
export function targetOfSprite(s: SceneSprite): WorldTarget | null {
  switch (s.kind) {
    case 'part':
      return { kind: 'work', id: s.key.slice('part:'.length) }
    case 'key':
    case 'chair':
      return { kind: 'work', id: s.objectId }
    case 'character':
    case 'pile':
    case 'bench':
      return { kind: 'person', id: s.objectId }
    case 'obstacle':
      return { kind: 'obstacle', id: s.objectId }
    case 'goal':
      return { kind: 'goal', id: s.objectId }
    default:
      return null
  }
}

/**
 * The sprites an open panel lights; a work with no sprite of its own lights its
 * place. An object on fogged ground has no sprite (EARS-835), so its panel
 * lights nothing and the camera stays (EARS-868).
 */
export function litSprites(sprites: readonly SceneSprite[], focus: WorldFocus): SceneSprite[] {
  if (focus.kind === 'atlas' || focus.kind === 'problems') return []
  const visible = sprites
  const own = visible.filter((s) => {
    const t = targetOfSprite(s)
    return t !== null && t.kind === focus.kind && t.id === focus.id
  })
  if (own.length > 0 || focus.kind !== 'work' || !focus.placeId) return own
  const placeId = focus.placeId
  return visible.filter(
    (s) => s.objectId === placeId && (s.kind === 'place' || s.kind === 'conveyor'),
  )
}

/**
 * The box the lit objects take on the scene plane — the union of the boxes the
 * scene measured on the drawn images (cut art and stand-ins alike); null when
 * nothing is lit.
 */
export function focusBox(boxes: readonly SceneBox[]): SceneBox | null {
  if (boxes.length === 0) return null
  return boxes.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom),
  }))
}

/**
 * The soft ring around the lit object (design pick 3b rule 4): a wide, flat
 * ellipse — about 1.9 : 1, like the design's — that holds the whole box.
 */
export function ringOf(box: SceneBox): { x: number; y: number; width: number; height: number } {
  const w = box.right - box.left
  const h = box.bottom - box.top
  const width = Math.max(w + 60, (h + 30) * 1.6)
  const height = Math.max(h * 0.75 + 20, width / 1.9)
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, width, height }
}

/**
 * The camera that shows a scene point in the middle of the free area left of
 * the docked panel, a little below the screen's middle (under the top bar).
 */
export function focusView(
  point: { x: number; y: number },
  size: { width: number; height: number },
  zoom: number,
): CameraView {
  const sx = (size.width - PANEL_DOCK) / 2
  const sy = size.height * 0.52
  return {
    zoom,
    scrollX: point.x - size.width / 2 - (sx - size.width / 2) / zoom,
    scrollY: point.y - size.height / 2 - (sy - size.height / 2) / zoom,
  }
}
