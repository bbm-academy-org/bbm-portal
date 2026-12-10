/**
 * The code-drawn style-B pieces of the world scene that are never cut art
 * (spec 633, #640): the goal post and the scenery (trees, bushes). Every
 * object, the capital's castle and the side-on fence and wall lines are cut
 * art since sheet 2 (#636). The shapes, colours and die-cut outlines are
 * ported from the approved design's generator (`design-source/world/page.html`,
 * lineage `design-637/round3/_src/scene.mjs`): a white sticker ring under an
 * ink outline, a slight hand-drawn wobble, a soft ink shadow.
 *
 * Each stand-in is a self-contained SVG with its ground point (`ax`, `ay`, the
 * bottom-centre the scene anchors), loaded by Phaser as a texture. Pure strings:
 * no DOM, no Phaser.
 */

const INK = '#3b2238'

export interface StandIn {
  svg: string
  width: number
  height: number
  /** The ground point inside the drawing, in its own pixels. */
  ax: number
  ay: number
}

// A white die-cut ring under an ink outline.
const stk = (d: string, fill: string, ring = 14, ink = 4.5) =>
  `<path d="${d}" fill="#fff" stroke="#fff" stroke-width="${ring}" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${ink}" stroke-linejoin="round"/>`

// Overlapping blobs outlined only on their outer silhouette.
const stkU = (d: string, fill: string, ring = 14, ink = 4.5) =>
  `<path d="${d}" fill="#fff" stroke="#fff" stroke-width="${ring + ink * 2}" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${ink * 2}" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="${fill}"/>`

const shadow = (cx: number, cy: number, rx: number, ry: number, opacity = 0.18) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${INK}" opacity="${opacity}"/>`

const WOBBLE =
  '<filter id="wob"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>'

function svg(width: number, height: number, body: string, defs = WOBBLE): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs}</defs><g filter="url(#wob)">${body}</g></svg>`
}

// ── the goal ────────────────────────────────────────────────────────────────

/** The goal post (EARS-834): an orange pennant on a pole over a stone base. */
function goalPost(): StandIn {
  const x = 70
  const y = 236
  const body = `
  ${shadow(x, y + 6, 66, 14, 0.2)}
  ${stk(`M${x - 46},${y - 22} h92 l10,26 h-112 Z`, '#a7a09a', 12, 4)}
  ${stk(`M${x - 6},${y - 210} h12 v190 h-12 Z`, '#8a5430', 10, 4)}
  ${stk(`M${x + 6},${y - 206} q50,-14 104,6 l-20,32 l20,32 q-54,-18 -104,-6 Z`, '#f08a24', 12, 4.5)}
  <path d="M${x + 20},${y - 186} q34,-8 66,4" stroke="#ffc95a" stroke-width="6" fill="none" stroke-linecap="round"/>
  <circle cx="${x}" cy="${y - 216}" r="10" fill="#ffc95a" stroke="${INK}" stroke-width="4"/>`
  return { svg: svg(196, 260, body), width: 196, height: 260, ax: x, ay: y + 4 }
}

// ── scenery ─────────────────────────────────────────────────────────────────

const GREENS = [
  ['#5f9e3e', '#7dbb4f', '#a3d46a'],
  ['#4e8c3a', '#6aa846', '#93c75c'],
  ['#d9822b', '#efa23a', '#ffc95a'],
] as const

function tree(tone: 0 | 1 | 2): StandIn {
  const x = 112
  const y = 138
  const g = GREENS[tone]
  const c = (cx: number, cy: number, r: number) =>
    `M${cx - r},${cy} a${r},${r * 0.92} 0 1,0 ${2 * r},0 a${r},${r * 0.92} 0 1,0 ${-2 * r},0z`
  const canopy = [
    c(x - 34, y - 40, 38),
    c(x + 30, y - 46, 40),
    c(x, y - 82, 44),
    c(x - 4, y - 30, 40),
  ].join(' ')
  const trunk = `M${x - 9},${y + 34} L${x - 6},${y - 20} L${x + 7},${y - 20} L${x + 11},${y + 34} Z`
  const body = `
  ${shadow(x + 10, y + 36, 62, 16)}
  ${stk(trunk, '#8a5430', 12, 4)}
  ${stkU(canopy, g[1], 10, 4.5)}
  <path d="${c(x + 18, y - 70, 18)}" fill="${g[2]}" opacity=".9"/>
  <path d="${c(x - 30, y - 50, 14)}" fill="${g[2]}" opacity=".75"/>
  <path d="${c(x + 20, y - 24, 22)}" fill="${g[0]}" opacity=".55"/>`
  return { svg: svg(236, 196, body), width: 236, height: 196, ax: x, ay: y + 34 }
}

function bush(tone: 0 | 1 | 2): StandIn {
  const x = 58
  const y = 66
  const fill = ['#6aa846', '#7dbb4f', '#efa23a'][tone]
  const d = `M${x - 40},${y} q-6,-30 22,-32 q10,-26 36,-10 q26,-14 34,14 q20,6 8,28 Z`
  const body = `${stk(d, fill, 12, 4)}<path d="M${x - 14},${y - 26} q8,-8 18,-2" stroke="#a3d46a" stroke-width="5" fill="none" stroke-linecap="round"/>`
  return { svg: svg(144, 78, body), width: 144, height: 78, ax: x + 10, ay: y }
}

/** The goal post and the scenery, by key: `goal`, `tree/<tone>`, `bush/<tone>`. */
export function standIns(): Record<string, StandIn> {
  return {
    goal: goalPost(),
    'tree/0': tree(0),
    'tree/1': tree(1),
    'tree/2': tree(2),
    'bush/0': bush(0),
    'bush/1': bush(1),
    'bush/2': bush(2),
  }
}
