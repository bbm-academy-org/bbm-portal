/**
 * The scene camera's maths (spec 633 EARS-833, #640): pan by dragging, zoom by
 * the mouse wheel or a trackpad pinch (which a desktop browser delivers as a
 * `wheel` event with `ctrlKey`). Pure, in the same terms as a Phaser camera
 * whose origin is the viewport centre: a screen point (sx, sy) shows the world
 * point (scrollX + w/2 + (sx − w/2)/zoom, scrollY + h/2 + (sy − h/2)/zoom).
 */
export interface CameraView {
  scrollX: number
  scrollY: number
  zoom: number
}

export const MIN_ZOOM = 0.3
export const MAX_ZOOM = 2
/** How strongly one wheel pixel zooms; a pinch sends small deltas, so it zooms faster. */
const WHEEL_RATE = 0.0015
const PINCH_RATE = 0.01

export function worldPoint(
  view: CameraView,
  screen: { x: number; y: number },
  size: { width: number; height: number },
): { x: number; y: number } {
  return {
    x: view.scrollX + size.width / 2 + (screen.x - size.width / 2) / view.zoom,
    y: view.scrollY + size.height / 2 + (screen.y - size.height / 2) / view.zoom,
  }
}

/** Dragging moves the world with the pointer: the view scrolls the other way, in world units. */
export function dragPan(view: CameraView, delta: { x: number; y: number }): CameraView {
  return {
    ...view,
    scrollX: view.scrollX - delta.x / view.zoom,
    scrollY: view.scrollY - delta.y / view.zoom,
  }
}

/** Zoom about the pointer: the world point under it stays under it. */
export function wheelZoom(
  view: CameraView,
  screen: { x: number; y: number },
  deltaY: number,
  size: { width: number; height: number },
  pinch = false,
): CameraView {
  const factor = Math.exp(-deltaY * (pinch ? PINCH_RATE : WHEEL_RATE))
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor))
  const before = worldPoint(view, screen, size)
  const after = worldPoint({ ...view, zoom }, screen, size)
  return {
    zoom,
    scrollX: view.scrollX + before.x - after.x,
    scrollY: view.scrollY + before.y - after.y,
  }
}

/** The view that centres a world point. */
export function centreOn(
  point: { x: number; y: number },
  size: { width: number; height: number },
  zoom: number,
): CameraView {
  return { zoom, scrollX: point.x - size.width / 2, scrollY: point.y - size.height / 2 }
}
