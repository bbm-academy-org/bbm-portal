import {
  FOG_EDGE,
  growForest,
  plateBox,
  sceneryBox,
  spriteBox,
  tagBox,
  type SceneBox,
  type SceneModel,
} from '@/lib/world'

/**
 * EARS-835 as one model-level check (#671): nothing in the scene model lies on
 * fogged ground. The fog is drawn BELOW everything (it hides nothing), so every
 * drawer clips itself to `SceneModel.revealed` (`onRevealedGround` /
 * `standsOnRevealed` in `src/lib/world/scene.ts`); this check reads the
 * revealed boxes on its own, not through those helpers.
 *
 * It lists every violation as a readable line; `[]` means the model is clean.
 * A slice that adds something drawn on the ground adds its boxes here, so the
 * one test in `world-fog.spec.ts` covers it too: #670's forest of the bands
 * and between regions is grown from the model's recipe, as the painter grows it.
 */
export function fogViolations(model: SceneModel): string[] {
  // Neighbouring boxes can leave a sub-pixel seam (rows lean on different
  // regions); the fog painter closes it with a texel over each side, so a
  // pixel of tolerance reads the ground as the player sees it.
  const grown = model.revealed.map(({ box }) => ({
    left: box.left - 1,
    right: box.right + 1,
    top: box.top - 1,
    bottom: box.bottom + 1,
  }))
  const on = (x: number, y: number) =>
    grown.some((b) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom)
  /**
   * The WHOLE box on revealed ground (#693 review): not sampled points — a
   * fogged cell narrower than the box hides between samples. The revealed
   * boxes' edges cut the box into a grid of strips; the union of rectangles
   * covers the box iff it covers every strip edge and every strip's middle.
   */
  const covered = (b: SceneBox) => {
    const touching = grown.filter(
      (g) => g.left <= b.right && g.right >= b.left && g.top <= b.bottom && g.bottom >= b.top,
    )
    const cuts = (lo: number, hi: number, edges: number[]) => {
      const at = [...new Set([lo, hi, ...edges.filter((e) => e > lo && e < hi)])].sort(
        (p, q) => p - q,
      )
      return at.flatMap((v, i) => (i === 0 ? [v] : [(at[i - 1] + v) / 2, v]))
    }
    const xs = cuts(
      b.left,
      b.right,
      touching.flatMap((g) => [g.left, g.right]),
    )
    const ys = cuts(
      b.top,
      b.bottom,
      touching.flatMap((g) => [g.top, g.bottom]),
    )
    return xs.every((x) => ys.every((y) => on(x, y)))
  }
  const out: string[] = []
  for (const s of model.sprites) {
    if (!covered(spriteBox(s))) out.push(`sprite ${s.key}: body on fog`)
    // An obstacle's or a goal's tag may run over the fog's soft edge (EARS-841,
    // EARS-834, #684): the lock and the goal are drawn whenever their body is
    // revealed. Every other sprite keeps its whole footprint, tag included.
    const tagFree = s.kind === 'obstacle' || s.kind === 'goal'
    if (s.label && !tagFree && !covered(tagBox(s.label, s.x, s.labelY ?? s.y + 10))) {
      out.push(`sprite ${s.key}: tag on fog`)
    }
  }
  for (const r of model.regions) {
    if (r.plateRevealed && !covered(plateBox(r.plate))) {
      out.push(`plate ${r.id} on fog`)
    }
  }
  for (const t of model.scenery) {
    if (!covered(sceneryBox(t))) out.push(`${t.kind} at ${t.x},${t.y} on fog`)
  }
  for (const t of growForest(model.forest, model.revealed)) {
    const what = t.band ? `band ${t.band}` : 'wild'
    if (!covered(sceneryBox(t))) out.push(`${what} ${t.kind} at ${t.x},${t.y} on fog`)
  }
  for (const st of model.streets) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const x = st.from.x + (st.to.x - st.from.x) * t
      const y = st.from.y + (st.to.y - st.from.y) * t
      if (!on(x, y)) out.push(`${st.region} street at ${x},${y} on fog`)
    }
  }
  // A road keeps `FOG_EDGE` off fogged ground, so its rounded end never lies on
  // the fog's soft edge (P2 of the #678 review).
  const m = FOG_EDGE - 0.5
  for (const road of model.roads) {
    road.points.forEach((p, i) => {
      const q = road.points[i + 1] ?? p
      // The point itself and its way to the next one.
      for (const t of [0, 0.25, 0.5, 0.75]) {
        const x = p.x + (q.x - p.x) * t
        const y = p.y + (q.y - p.y) * t
        if (!covered({ left: x - m, right: x + m, top: y - m, bottom: y + m })) {
          out.push(
            `road ${road.id} point ${i}+${t} (${Math.round(x)},${Math.round(y)}) within ${FOG_EDGE} px of fog`,
          )
        }
      }
    })
  }
  return out
}
