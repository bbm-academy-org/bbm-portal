/**
 * The code-drawn style-B stand-ins of the world scene (spec 633 EARS-832, #640):
 * what the scene paints for a meaning that has no cut art yet, until sheet 2
 * (#636) lands — and the scenery that is never art (trees, bushes, the capital's
 * castle, the fog). The shapes, colours and die-cut outlines are ported from
 * the approved design's generator (`design-source/world/page.html`, lineage
 * `design-637/round3/_src/scene.mjs`): a white sticker ring under an ink
 * outline, a slight hand-drawn wobble, a soft ink shadow.
 *
 * Each stand-in is a self-contained SVG with its ground point (`ax`, `ay`, the
 * bottom-centre the scene anchors), loaded by Phaser as a texture. Pure strings:
 * no DOM, no Phaser.
 */

const INK = '#3b2238'
const WINDOW_LIT = '#ffcf6b'
const WINDOW_DARK = '#5d4d6b'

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

// ── places ──────────────────────────────────────────────────────────────────

/** The workshop — `factory` (the design's «Фабрика контента»). */
function shed(lit: boolean): StandIn {
  const x = 45
  const y = 120
  const win = lit ? WINDOW_LIT : WINDOW_DARK
  const body = `
  ${shadow(x + 180, y + 262, 190, 24)}
  ${stk(`M${x},${y + 110} L${x + 360},${y + 110} L${x + 360},${y + 250} L${x},${y + 250} Z`, '#6e5a78')}
  <path d="M${x + 14},${y + 120} L${x + 346},${y + 120} L${x + 346},${y + 244} L${x + 14},${y + 244} Z" fill="#4e3d5a"/>
  <rect x="${x + 40}" y="${y + 140}" width="60" height="44" fill="${win}" stroke="${INK}" stroke-width="4"/>
  <path d="M${x + 70},${y + 140} v44 M${x + 40},${y + 162} h60" stroke="${INK}" stroke-width="3"/>
  <rect x="${x + 150}" y="${y + 136}" width="90" height="60" fill="${lit ? '#3f6e9a' : '#46405a'}" stroke="${INK}" stroke-width="3" opacity=".9"/>
  <path d="M${x + 162},${y + 166} h66 M${x + 170},${y + 180} h50" stroke="${lit ? '#cfe3f5' : '#7a7090'}" stroke-width="3"/>
  <circle cx="${x + 300}" cy="${y + 160}" r="22" fill="#b98a4e" stroke="${INK}" stroke-width="4"/><circle cx="${x + 300}" cy="${y + 160}" r="8" fill="${INK}"/>
  ${stk(`M${x - 30},${y + 118} L${x + 70},${y + 10} L${x + 290},${y + 10} L${x + 390},${y + 118} Z`, '#b4523a', 14, 5)}
  <path d="M${x + 10},${y + 80} L${x + 350},${y + 80} M${x + 40},${y + 48} L${x + 320},${y + 48}" stroke="#8c3a2a" stroke-width="5"/>
  ${stk(`M${x + 6},${y + 110} h18 v142 h-18 Z`, '#a8683a', 8, 4)}${stk(`M${x + 336},${y + 110} h18 v142 h-18 Z`, '#a8683a', 8, 4)}
  ${stk(`M${x + 250},${y - 40} h44 v70 h-44 Z`, '#9b5a3a', 10, 4)}
  ${lit ? `<circle cx="${x + 272}" cy="${y - 64}" r="16" fill="#e8dff0" opacity=".7"/><circle cx="${x + 290}" cy="${y - 92}" r="20" fill="#e8dff0" opacity=".5"/>` : ''}`
  return { svg: svg(480, 410, body), width: 480, height: 410, ax: x + 180, ay: y + 252 }
}

function hutAt(x: number, y: number, roof: string, w: number, lit: boolean): string {
  const win = lit ? WINDOW_LIT : WINDOW_DARK
  return `
  ${shadow(x + w / 2, y + 178, w * 0.62, 20)}
  ${stk(`M${x},${y + 70} h${w} v104 h-${w} Z`, '#f0dcb0')}
  <rect x="${x + w * 0.4}" y="${y + 110}" width="${w * 0.2}" height="64" fill="#8a5430" stroke="${INK}" stroke-width="4"/>
  <rect x="${x + 18}" y="${y + 96}" width="38" height="32" fill="${win}" stroke="${INK}" stroke-width="4"/>
  <rect x="${x + w - 56}" y="${y + 96}" width="38" height="32" fill="${win}" stroke="${INK}" stroke-width="4"/>
  ${stk(`M${x - 22},${y + 78} L${x + w / 2},${y - 10} L${x + w + 22},${y + 78} Z`, roof, 14, 5)}`
}

/** A hut — `studio` (teal roof) and `building` (red roof). */
function hut(roof: string, lit: boolean): StandIn {
  const x = 40
  const y = 26
  const w = 200
  return {
    svg: svg(280, 232, hutAt(x, y, roof, w, lit)),
    width: 280,
    height: 232,
    ax: x + w / 2,
    ay: y + 174,
  }
}

/** A cluster of huts — `town` (the design's «Городок врачей»). */
function town(lit: boolean): StandIn {
  const body = hutAt(200, 20, '#2f8f8a', 150, lit) + hutAt(36, 60, '#b4523a', 170, lit)
  return { svg: svg(390, 262, body), width: 390, height: 262, ax: 190, ay: 234 }
}

/** A gatehouse — `gate`: two stone towers, a timber gate between them. */
function gatehouse(lit: boolean): StandIn {
  const tower = (x: number) =>
    stk(`M${x},70 h18 v-16 h14 v16 h16 v-16 h14 v16 h18 v170 h-80 Z`, '#c9bfb4', 14, 4.5) +
    `<path d="M${x + 10},110 h60 M${x + 10},150 h60 M${x + 10},190 h60" stroke="#a39686" stroke-width="4"/>`
  const body = `
  ${shadow(150, 244, 140, 18)}
  ${stk('M80,96 h140 v144 h-140 Z', '#a39686')}
  ${stk('M104,240 v-84 q46,-52 92,0 v84 Z', '#8a5430', 10, 4.5)}
  <path d="M150,124 v116 M118,170 h64 M118,206 h64" stroke="${INK}" stroke-width="3.5"/>
  ${tower(30)}${tower(190)}
  <rect x="55" y="118" width="30" height="34" rx="14" fill="${lit ? WINDOW_LIT : WINDOW_DARK}" stroke="${INK}" stroke-width="4"/>
  <rect x="215" y="118" width="30" height="34" rx="14" fill="${lit ? WINDOW_LIT : WINDOW_DARK}" stroke="${INK}" stroke-width="4"/>
  ${stk('M66,54 v-40', 'none', 8, 4)}${stk('M66,16 q22,-6 40,6 q-18,8 -40,8 Z', '#f08a24', 10, 4)}`
  return { svg: svg(300, 262, body), width: 300, height: 262, ax: 150, ay: 240 }
}

/** A construction site — `building` with `construction` (EARS-839): scaffolding. */
function scaffold(): StandIn {
  const x = 22
  const y = 22
  const body = `
  ${shadow(x + 120, y + 190, 148, 20, 0.16)}
  ${stk(`M${x + 10},${y + 120} h220 v66 h-220 Z`, '#e2c79a', 12, 4)}
  <path d="M${x + 30},${y + 140} h40 M${x + 90},${y + 156} h50 M${x + 160},${y + 140} h50" stroke="#b08a5a" stroke-width="6"/>
  ${[0, 80, 160, 236].map((dx) => stk(`M${x + dx},${y} h10 v190 h-10 Z`, '#c98a4a', 8, 3.5)).join('')}
  ${stk(`M${x - 6},${y + 40} h260 v12 h-260 Z`, '#c98a4a', 8, 3.5)}
  ${stk(`M${x - 6},${y + 100} h260 v12 h-260 Z`, '#c98a4a', 8, 3.5)}
  <path d="M${x + 4},${y + 50} L${x + 84},${y + 104} M${x + 164},${y + 50} L${x + 244},${y + 104}" stroke="${INK}" stroke-width="4"/>`
  return { svg: svg(292, 238, body), width: 292, height: 238, ax: x + 120, ay: y + 188 }
}

// ── obstacles without art ───────────────────────────────────────────────────

/** A fence with its gate swung open (EARS-842). */
function fenceOpen(): StandIn {
  const post = (x: number) => stk(`M${x},40 h16 v110 h-16 Z`, '#8a5430', 10, 4)
  const rails = (x: number, w: number) =>
    stk(`M${x},64 h${w} v14 h-${w} Z`, '#b97a44', 10, 4) +
    stk(`M${x},104 h${w} v14 h-${w} Z`, '#b97a44', 10, 4)
  const body = `
  ${shadow(170, 152, 160, 16)}
  ${rails(14, 100)}${rails(226, 100)}
  ${post(10)}${post(60)}${post(110)}${post(214)}${post(264)}${post(314)}
  ${stk('M126,50 l60,-26 v108 l-60,24 Z', '#c98a4a', 10, 4)}
  <path d="M136,76 l40,-17 M136,116 l40,-17" stroke="${INK}" stroke-width="4"/>`
  return { svg: svg(344, 170, body), width: 344, height: 170, ax: 170, ay: 150 }
}

/** A stone wall with its guards, closed (EARS-841) — in fog only its silhouette shows. */
function wallClosed(): StandIn {
  const tower = (x: number) =>
    stk(`M${x},50 h20 v-18 h16 v18 h16 v-18 h16 v18 h20 v200 h-88 Z`, '#b8aea6', 14, 4.5)
  const guard = (x: number) =>
    `${stk(`M${x - 12},214 h24 v-44 q-12,-16 0,-26 q12,10 0,26 Z`, '#6e5a78', 8, 3.5)}` +
    `<circle cx="${x}" cy="150" r="11" fill="#f0c9a0" stroke="${INK}" stroke-width="3.5"/>` +
    `<path d="M${x + 18},218 v-96" stroke="${INK}" stroke-width="4"/><path d="M${x + 18},122 l-6,14 h12 Z" fill="#c9bfb4" stroke="${INK}" stroke-width="3"/>`
  const body = `
  ${shadow(170, 254, 160, 18)}
  ${stk('M60,96 h220 v-16 h18 v16 h0 v156 h-256 v-156 Z', '#a39686')}
  <path d="M70,140 h200 M70,184 h200 M70,226 h200" stroke="#8c8072" stroke-width="4"/>
  ${tower(16)}${tower(236)}
  ${stk('M136,252 v-70 q34,-40 68,0 v70 Z', '#5b3a2a', 10, 4.5)}
  <circle cx="170" cy="222" r="6" fill="#ffc95a" stroke="${INK}" stroke-width="3"/>
  ${guard(108)}${guard(222)}`
  return { svg: svg(340, 272, body), width: 340, height: 272, ax: 170, ay: 252 }
}

// ── items without art ───────────────────────────────────────────────────────

/** An empty chair (EARS-847): a stool with the dashed outline of nobody on it. */
function emptyChair(): StandIn {
  const x = 80
  const y = 168
  const body = `
  ${stk(`M${x - 34},${y - 46} h68 v14 h-68 Z`, '#c98a4a', 10, 4)}
  ${stk(`M${x - 30},${y - 100} h10 v54 h-10 Z M${x + 20},${y - 100} h10 v54 h-10 Z M${x - 30},${y - 100} h60 v12 h-60 Z`, '#b97a44', 10, 4)}
  ${stk(`M${x - 30},${y - 32} h9 v40 h-9 Z M${x + 21},${y - 32} h9 v40 h-9 Z`, '#8a5430', 8, 4)}`
  const ghost = `<path d="M${x - 30},${y - 120} q30,-40 60,0 q10,20 -4,34 q34,10 34,60 v30 h-120 v-30 q0,-50 34,-60 q-14,-14 -4,-34z" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 8" opacity=".95"/>`
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="184" viewBox="0 0 160 184"><defs>${WOBBLE}</defs>${shadow(x, y + 8, 44, 9)}${ghost}<g filter="url(#wob)">${body}</g></svg>`,
    width: 160,
    height: 184,
    ax: x,
    ay: y + 8,
  }
}

/** The goal post (EARS-834): an orange pennant on a pole over a stone base. */
/** The bench a sleeper lies on (EARS-854) — the 3b mockup's `bench`. */
function bench(): StandIn {
  const x = 25
  const y = 70
  const body = `
  ${shadow(x + 90, y + 60, 110, 14)}
  ${stk(`M${x},${y} h180 v18 h-180 Z`, '#b97a44', 10, 4)}
  ${stk(`M${x + 14},${y + 18} h12 v40 h-12 Z M${x + 154},${y + 18} h12 v40 h-12 Z`, '#8a5430', 8, 4)}
  ${stk(`M${x - 4},${y - 50} h188 v16 h-188 Z`, '#c98a4a', 10, 4)}
  ${stk(`M${x + 20},${y - 34} h10 v34 h-10 Z M${x + 150},${y - 34} h10 v34 h-10 Z`, '#8a5430', 8, 4)}`
  return { svg: svg(230, 150, body), width: 230, height: 150, ax: x + 90, ay: y + 60 }
}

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

/** The capital's castle — the landmark the roads leave from (the design's «Столица»). */
function castle(): StandIn {
  const stone = '#c9bfb4'
  const tower = (x: number, top: number, w: number) =>
    stk(
      `M${x},${top} h${w / 5} v-14 h${w / 5} v14 h${w / 5} v-14 h${w / 5} v14 h${w / 5} V300 h-${w} Z`,
      stone,
      14,
      4.5,
    )
  const flag = (x: number, top: number, color: string) =>
    `<path d="M${x},${top} v-46" stroke="${INK}" stroke-width="5"/>` +
    stk(`M${x + 2},${top - 46} q22,-4 40,6 q-18,10 -40,8 Z`, color, 10, 4)
  const body = `
  ${shadow(200, 302, 190, 22)}
  ${tower(40, 120, 80)}${tower(280, 120, 80)}
  ${stk('M100,170 h200 v130 h-200 Z', '#b8aea6')}
  ${stk('M110,170 v-16 h20 v16 h20 v-16 h20 v16 h20 v-16 h20 v16 h20 v-16 h20 v16 h20 v-16 h20 v16 Z', '#b8aea6', 10, 4)}
  ${tower(150, 74, 100)}
  ${stk('M140,80 L200,22 L260,80 Z', '#b4523a', 12, 4.5)}
  ${stk('M168,300 v-62 q32,-40 64,0 v62 Z', '#8a5430', 10, 4.5)}
  <path d="M200,248 v52 M176,268 h48" stroke="${INK}" stroke-width="3.5"/>
  <rect x="186" y="110" width="28" height="34" rx="13" fill="${WINDOW_LIT}" stroke="${INK}" stroke-width="4"/>
  ${stk('M118,214 h36 v40 l-18,12 l-18,-12 Z', '#2f8f8a', 8, 3.5)}${stk('M246,214 h36 v40 l-18,12 l-18,-12 Z', '#2f8f8a', 8, 3.5)}
  ${flag(80, 106, '#f08a24')}${flag(320, 106, '#f08a24')}${flag(200, 22, '#2f8f8a')}
  ${stk('M10,300 q-6,-26 20,-28 q14,-20 34,-4 q22,-6 20,32 Z', '#6aa846', 10, 4)}${stk('M330,300 q-4,-28 22,-28 q16,-18 32,0 q18,4 10,28 Z', '#6aa846', 10, 4)}`
  return { svg: svg(410, 330, body), width: 410, height: 330, ax: 200, ay: 300 }
}

/**
 * The fog cloud over a region (EARS-835): soft overlapping puffs, blurred —
 * one texture per region size, drawn small and stretched (it is all blur).
 */
export function fogCloud(width: number, height: number, seed: number): StandIn {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const puffs: string[] = []
  const cols = 9
  const rows = 8
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx = 160 + (c / (cols - 1)) * (width - 320) + (rnd() - 0.5) * 120
      const cy = 160 + (r / (rows - 1)) * (height - 320) + (rnd() - 0.5) * 120
      const radius = 260 + rnd() * 140
      puffs.push(
        `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${radius.toFixed(0)}" fill="${(r + c) % 3 ? '#ede4f2' : '#ddd0e8'}"/>`,
      )
    }
  }
  const pad = 400
  const w = width + 2 * pad
  const h = height + 2 * pad
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${-pad} ${-pad} ${w} ${h}"><defs><filter id="fb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="70"/></filter></defs><g filter="url(#fb)" opacity=".97">${puffs.join('')}</g></svg>`,
    width: w,
    height: h,
    ax: pad,
    ay: pad,
  }
}

/**
 * The stand-in for each catalogue meaning that has no art yet (`meaningKey`),
 * plus the goal post and the scenery. A meaning missing here falls back to the
 * catalogue's category placeholder image.
 */
export function standIns(): Record<string, StandIn> {
  const out: Record<string, StandIn> = {
    'place/factory/lit': shed(true),
    'place/factory/unlit': shed(false),
    'place/studio/lit': hut('#2f8f8a', true),
    'place/studio/unlit': hut('#2f8f8a', false),
    'place/building/lit': hut('#b4523a', true),
    'place/building/unlit': hut('#b4523a', false),
    'place/town/lit': town(true),
    'place/town/unlit': town(false),
    'place/gate/lit': gatehouse(true),
    'place/gate/unlit': gatehouse(false),
    'obstacle/fence/open': fenceOpen(),
    'obstacle/wall/closed': wallClosed(),
    'item/empty-chair': emptyChair(),
    goal: goalPost(),
    bench: bench(),
    castle: castle(),
    'tree/0': tree(0),
    'tree/1': tree(1),
    'tree/2': tree(2),
    'bush/0': bush(0),
    'bush/1': bush(1),
    'bush/2': bush(2),
  }
  const site = scaffold()
  for (const kind of ['factory', 'studio', 'town', 'gate', 'building']) {
    out[`place/${kind}/construction`] = site
  }
  return out
}
