/**
 * A road's line as the painter's brush follows it (spec 633 EARS-836, #670):
 * the scene road's points (level and upright runs, `SceneRoad.points`) with
 * every corner rounded, sampled densely enough for the round brush to leave
 * one continuous road. Pure: no Phaser.
 */

/** The largest corner radius, in scene pixels: a gentle bend, like the design's drawn roads. */
export const ROAD_BEND = 140
/** A brush dab every this many scene pixels at most. */
export const ROAD_DAB = 10

type Point = { x: number; y: number }

/**
 * The road's centre line through `points`, each corner rounded by a quadratic
 * bend of radius up to `bend` (never more than half of either leg, so two
 * close corners make one smooth S), sampled at most `dab` apart. Starts and
 * ends on the road's own end points.
 */
export function roundedPath(points: readonly Point[], bend = ROAD_BEND, dab = ROAD_DAB): Point[] {
  const pts = points.filter(
    (p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.5,
  )
  if (pts.length < 2) return pts.map((p) => ({ ...p }))
  const out: Point[] = [{ ...pts[0] }]
  const lineTo = (to: Point) => {
    const from = out[out.length - 1]
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / dab))
    for (let k = 1; k <= n; k++) {
      out.push({ x: from.x + ((to.x - from.x) * k) / n, y: from.y + ((to.y - from.y) * k) / n })
    }
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1]
    const p = pts[i]
    const b = pts[i + 1]
    const la = Math.hypot(p.x - a.x, p.y - a.y)
    const lb = Math.hypot(b.x - p.x, b.y - p.y)
    const ia = { x: (p.x - a.x) / la, y: (p.y - a.y) / la }
    const ib = { x: (b.x - p.x) / lb, y: (b.y - p.y) / lb }
    // Straight on: no corner to round.
    if (Math.abs(ia.x * ib.y - ia.y * ib.x) < 1e-6) {
      lineTo(p)
      continue
    }
    const r = Math.min(bend, la / 2, lb / 2)
    const t1 = { x: p.x - ia.x * r, y: p.y - ia.y * r }
    const t2 = { x: p.x + ib.x * r, y: p.y + ib.y * r }
    lineTo(t1)
    // The bend is never longer than its two half-legs (2r).
    const n = Math.max(2, Math.ceil((2 * r) / dab))
    for (let k = 1; k <= n; k++) {
      const t = k / n
      const u = 1 - t
      out.push({
        x: u * u * t1.x + 2 * u * t * p.x + t * t * t2.x,
        y: u * u * t1.y + 2 * u * t * p.y + t * t * t2.y,
      })
    }
  }
  lineTo(pts[pts.length - 1])
  return out
}
