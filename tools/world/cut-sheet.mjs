#!/usr/bin/env node
// bbm-portal — `pnpm world:cut` (#635, spec 633 slice 4a): cut an art sheet of
// the game world into one PNG per sprite under `public/p/world/`, plus the
// style-matched placeholders the catalogue falls back to (EARS-832).
//
// Input: the vendored sheet `design-source/world/b-sheet.png` (style B,
// BBMP-291 — provenance row in `design-source/README.md`). The sheet is the
// source of truth; the PNGs under `public/p/world/` are a DERIVATIVE and are
// regenerated, never hand-edited. `tests/unit/world-cut-sheet.spec.ts` re-cuts
// the sheet in memory and fails when a committed sprite differs pixel-wise, and
// re-renders the placeholders and compares them within an anti-aliasing
// tolerance (librsvg may differ by a level between platforms), so the committed
// set cannot drift from this command.
//
// The cut, in order:
//   1. alpha 250–254 → 255 (the generator left the opaque body at 250–254, which
//      would make every sprite faintly see-through in the scene);
//   2. alpha < 32 → 0 (the grey «dust» of the generator's flat background);
//   3. connected regions (8-connectivity) of the remaining pixels — one region is
//      one die-cut sticker with its white outline intact; a region smaller than
//      DUST_AREA is dropped unless it lies within MERGE_MARGIN of a sticker, in
//      which case it is merged into that sticker;
//   4. each region is claimed by exactly one manifest entry through an anchor
//      point (the region nearest to the anchor); an unclaimed or twice-claimed
//      region fails the cut, so a changed sheet cannot be cut silently wrong;
//   5. a sticker holding several objects on one backing (the loose conveyor
//      parts) is split: its «ink» (non-white pixels) is grouped by anchors and
//      every pixel of the sticker goes to the nearest group by a geodesic BFS
//      inside the sticker, so each part keeps its share of the white outline;
//   6. trim to the sprite's own pixels (neighbours' pixels are never copied).
//
// Usage:
//   pnpm world:cut                                  # writes public/p/world/*.png
//   pnpm world:cut --contact docs/evidence/635/contact-sheet.png
//
// Exit 0 on a clean cut, 1 when the sheet does not match the manifest.

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const SHEET_B = path.join(ROOT, 'design-source', 'world', 'b-sheet.png')
// Under `/p/` so the portal host allowlist already serves it (review of #648):
// the sprites are public by the spec's passport, the `/p` layout gate does not
// apply to static files and nothing here needs it.
export const OUT_DIR = path.join(ROOT, 'public', 'p', 'world')
/** Every cut sprite's size, read by the scene (`src/lib/world/art-sizes.json`), written by the same cut. */
export const SIZES_FILE = path.join(ROOT, 'src', 'lib', 'world', 'art-sizes.json')

/** Alpha at or above this (and below 255) is the generator's «opaque» body. */
export const OPAQUE_FROM = 250
/** Alpha below this is background dust. */
export const DUST_BELOW = 32
/** A region smaller than this many pixels is dust unless it sits by a sticker. */
export const DUST_AREA = 400
/** A small region this close (px, bbox to bbox) to a sticker belongs to it. */
export const MERGE_MARGIN = 6

/**
 * Sheet B, read by eye (2026-11-30): each sticker by its anchor point (x, y in
 * sheet pixels, a point on or near the sticker). Row 1: worker look A in four
 * poses, worker look B in two; row 2: the doctor, the assembled conveyor, the
 * loose conveyor parts; row 3: the barrier closed (red lamp) and open (green
 * lamp), the fence with a padlocked gate, the stone fortress; row 4: the
 * document, the key, the crate of parts. The names are the sprite file names;
 * their meanings live in `src/lib/world/catalogue.ts`.
 */
export const SHEET_B_MANIFEST = [
  { name: 'look-a-stand', at: [123, 160] },
  { name: 'look-a-walk', at: [356, 160] },
  { name: 'look-a-kneel', at: [576, 190] },
  { name: 'look-a-carry', at: [813, 160] },
  { name: 'look-b-stand', at: [1038, 165] },
  { name: 'look-b-walk', at: [1279, 165] },
  { name: 'doctor-stand', at: [165, 470] },
  { name: 'conveyor-assembled', at: [519, 487] },
  {
    // One backing sheet under 13 loose parts: split by ink (step 5). The two
    // right-hand side panels touch at one point, so each gets a spine of
    // anchors instead of a single point; the three screws are one sprite.
    name: 'conveyor-parts',
    at: [1000, 360],
    split: [
      { name: 'conveyor-part-belt', ink: [[1000, 360]] },
      { name: 'conveyor-part-panel-1', ink: [[890, 440]] },
      {
        name: 'conveyor-part-panel-2',
        ink: [
          [1050, 428],
          [1100, 428],
          [1150, 426],
          [1190, 425],
        ],
      },
      { name: 'conveyor-part-panel-3', ink: [[930, 485]] },
      {
        name: 'conveyor-part-panel-gear',
        ink: [
          [1080, 466],
          [1130, 466],
          [1180, 465],
          [1225, 463],
          [1238, 454],
        ],
      },
      { name: 'conveyor-part-crossbar-1', ink: [[890, 538]] },
      { name: 'conveyor-part-crossbar-2', ink: [[1140, 534]] },
      { name: 'conveyor-part-roller-1', ink: [[850, 595]] },
      { name: 'conveyor-part-leg-1', ink: [[942, 600]] },
      { name: 'conveyor-part-leg-2', ink: [[995, 600]] },
      { name: 'conveyor-part-gear', ink: [[1055, 598]] },
      {
        name: 'conveyor-part-screws',
        ink: [
          [1106, 590],
          [1136, 590],
          [1166, 590],
        ],
      },
      { name: 'conveyor-part-roller-2', ink: [[1225, 593]] },
    ],
  },
  { name: 'barrier-red', at: [80, 790] },
  { name: 'barrier-green', at: [400, 800] },
  { name: 'fence-gate-locked', at: [765, 780] },
  { name: 'fortress', at: [1225, 790] },
  { name: 'document', at: [262, 985] },
  { name: 'key', at: [457, 985] },
  { name: 'crate', at: [682, 985] },
]

/**
 * Sheet 2a (#636, owner-generated 2026-12-10), read by eye: the poses sheet 1
 * lacks. Row 1: look A waiting (arms crossed, foot tapping) and asleep in an
 * armchair; look B kneeling with a wrench, carrying a document, waiting. Row 2:
 * look B asleep, then the doctor kneeling, carrying, waiting, asleep. Look B
 * asleep and the doctor kneeling touch at their white outlines, so they are one
 * sticker split by ink (step 5).
 *
 * The four doctor poses here draw a younger, dark-haired doctor (sheets 1 and
 * 2c draw him grey-haired with a moustache), so they are not used: the owner
 * redrew them as sheet 2d (`SHEET_2D_ORDER`).
 */
export const SHEET_2A_MANIFEST = [
  { name: 'look-a-wait', at: [128, 304] },
  { name: 'look-a-asleep', at: [427, 316] },
  { name: 'look-b-kneel', at: [737, 320] },
  { name: 'look-b-carry', at: [1010, 300] },
  { name: 'look-b-wait', at: [1283, 302] },
  {
    name: 'look-b-asleep+doctor-kneel',
    at: [298, 816],
    split: [
      {
        name: 'look-b-asleep',
        ink: [
          [110, 690],
          [50, 870],
          [150, 900],
          [300, 870],
          [255, 880],
        ],
      },
      {
        drop: 'the dark-haired doctor kneeling (redrawn on sheet 2d)',
        ink: [
          [450, 690],
          [520, 965],
          [400, 920],
          [470, 980],
          [360, 960],
        ],
      },
    ],
  },
  { drop: 'the dark-haired doctor carrying (redrawn on sheet 2d)', at: [712, 801] },
  { drop: 'the dark-haired doctor waiting (redrawn on sheet 2d)', at: [953, 798] },
  { drop: 'the dark-haired doctor asleep (redrawn on sheet 2d)', at: [1257, 813] },
]

/**
 * Sheet 2b (#636), read by eye: each building lit and unlit side by side —
 * row 1 the factory workshop, the podcast studio; row 2 the doctors' town, the
 * gatehouse; row 3 the capital's town hall lit and unlit, the construction
 * site, and the castle, the capital's landmark.
 */
export const SHEET_2B_MANIFEST = [
  { name: 'factory-lit', at: [176, 173] },
  { name: 'factory-unlit', at: [527, 173] },
  { name: 'studio-lit', at: [903, 195] },
  { name: 'studio-unlit', at: [1241, 195] },
  { name: 'town-lit', at: [171, 502] },
  { name: 'town-unlit', at: [539, 502] },
  { name: 'gate-lit', at: [878, 501] },
  { name: 'gate-unlit', at: [1241, 501] },
  { name: 'building-lit', at: [159, 877] },
  { name: 'building-unlit', at: [488, 877] },
  { name: 'building-construction', at: [814, 896] },
  { name: 'castle', at: [1216, 838] },
]

/**
 * Sheet 2c (#636), read by eye: rows 1–2 each look buried under conveyor
 * parts and under papers (A, B, the doctor); row 3 the stone fortress with two
 * guards at its closed gate, the fence's gate swung wide open, the same gate
 * ajar with its padlock hanging open (not used: wide open reads as open at the
 * scene's size, a padlock reads as locked), the empty chair with the dashed
 * outline of nobody, the side-on fence run, the side-on wall run, and the
 * round tower that caps a wall's run.
 */
export const SHEET_2C_MANIFEST = [
  { name: 'look-a-buried-parts', at: [197, 152] },
  { name: 'look-a-buried-papers', at: [583, 152] },
  { name: 'look-b-buried-parts', at: [962, 149] },
  { name: 'look-b-buried-papers', at: [1338, 149] },
  { name: 'doctor-buried-parts', at: [198, 429] },
  { name: 'doctor-buried-papers', at: [586, 429] },
  { name: 'fortress-guarded', at: [219, 784] },
  { name: 'fence-gate-open', at: [523, 819] },
  { drop: 'the gate ajar with an open padlock', at: [742, 818] },
  { name: 'empty-chair', at: [946, 804] },
  { name: 'fence-run', at: [1139, 787] },
  { name: 'wall-run', at: [1266, 789] },
  { name: 'wall-tower', at: [1429, 797] },
]

/**
 * Sheet 2d (#636, the owner's redraw of 2a's doctor to match sheets 1 and 2c:
 * grey curly hair, glasses, moustache, stethoscope), one row, in reading
 * order: kneeling with a wrench on a gear, carrying a document, waiting with
 * arms crossed, asleep in the armchair. Claimed in reading order, not by
 * anchors, so a further redraw in the same order re-cuts with no edit here.
 */
export const SHEET_2D_ORDER = ['doctor-kneel', 'doctor-carry', 'doctor-wait', 'doctor-asleep']

/**
 * Every sheet the cut reads, in order. `keyed`: the sheet has no alpha, its
 * flat grey background is keyed out (step 0). `order`: claim the stickers in
 * reading order (rows top to bottom, left to right) instead of by anchor — for
 * a redraw whose layout is not known in advance; the count must match exactly.
 * Two sheets cutting one name fail the cut.
 */
export const SHEETS = [
  { file: 'b-sheet.png', manifest: SHEET_B_MANIFEST },
  { file: 'b-sheet-2a.png', keyed: true, manifest: SHEET_2A_MANIFEST },
  { file: 'b-sheet-2b.png', keyed: true, manifest: SHEET_2B_MANIFEST },
  { file: 'b-sheet-2c.png', keyed: true, manifest: SHEET_2C_MANIFEST },
  { file: 'b-sheet-2d-doctor.png', keyed: true, order: SHEET_2D_ORDER },
]
export const SHEET_DIR = path.join(ROOT, 'design-source', 'world')

// ── pure steps (exported for tests/unit/world-cut-sheet.spec.ts) ─────────────

/** A background pixel is grey: its channels differ by at most this much. */
export const KEY_GREY = 16
/** The flat background's brightness band (the sheets' greys run 186–202, darker at the corners). */
export const KEY_BAND = [150, 225]
/** A background pixel's brightness steps at most this much up (and twice it down) from its neighbour's. */
export const KEY_STEP = 6
/**
 * A pocket of background a sticker's outline walls in (the castle between its
 * towers, a gatehouse's arch) is as flat as the background and at its level;
 * a grey the artist painted (steel, stone, hair) is textured or darker. A
 * region at least `POCKET_AREA` px, its brightness within `POCKET_LEVEL` of
 * the background's and spread at most `POCKET_FLAT` (standard deviation), is
 * background. Measured on sheet 2 (2026-12-10): the pockets sit at Δ ≤ 1.2,
 * σ ≤ 3.7; the nearest painted greys at Δ ≥ 3.9 with σ ≥ 5.9, or Δ ≥ 9.
 */
export const POCKET_AREA = 150
export const POCKET_LEVEL = 4
export const POCKET_FLAT = 4.2

const lumAt = (rgba, p) => (rgba[p * 4] + rgba[p * 4 + 1] + rgba[p * 4 + 2]) / 3
const greyAt = (rgba, p) => {
  const i = p * 4
  return Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2])
}

/** Step 0b: mark the enclosed background pockets (`POCKET_*`) as background, in `bg`. */
function keyPockets(rgba, width, height, bg, admits) {
  let sum = 0
  let count = 0
  for (let p = 0; p < bg.length; p++) {
    if (!bg[p]) continue
    sum += lumAt(rgba, p)
    count++
  }
  if (!count) return
  const level = sum / count
  const { labels, regions } = labelRegions(
    rgba,
    width,
    height,
    (p) => !bg[p] && admits(p) && Math.abs(lumAt(rgba, p) - level) <= 3 * POCKET_LEVEL,
  )
  const stats = regions.map(() => ({ sum: 0, sq: 0 }))
  for (let p = 0; p < labels.length; p++) {
    if (labels[p] === -1) continue
    const l = lumAt(rgba, p)
    stats[labels[p]].sum += l
    stats[labels[p]].sq += l * l
  }
  const pocket = regions.map((r, i) => {
    if (r.area < POCKET_AREA) return false
    const mean = stats[i].sum / r.area
    const spread = Math.sqrt(Math.max(0, stats[i].sq / r.area - mean * mean))
    return Math.abs(mean - level) <= POCKET_LEVEL && spread <= POCKET_FLAT
  })
  for (let p = 0; p < labels.length; p++) if (labels[p] !== -1 && pocket[labels[p]]) bg[p] = 1
}

/**
 * Step 0, for a sheet delivered WITHOUT alpha (sheet 2, RGB on a flat light
 * grey): key the background out to alpha, in place. The background is what a
 * flood fill from the sheet's edges reaches through grey pixels of the
 * background's brightness, each within `KEY_STEP` of the pixel it came from —
 * so the fill follows the background's gentle vignette but stops at the white
 * die-cut outline of every sticker (and never enters a sticker, whose grey
 * stone or steel lies behind that outline); a pocket of background the
 * outline walls in is found by its flatness (`POCKET_*`). Background → alpha 0; the outline's
 * anti-aliased rim (between the grey and the white) → white with the alpha its
 * brightness says, so the sticker keeps a soft edge like sheet 1's.
 */
export function keyBackground(rgba, width, height) {
  const n = width * height
  const bg = new Uint8Array(n)
  const queue = []
  const admits = (p) => {
    const l = lumAt(rgba, p)
    return greyAt(rgba, p) <= KEY_GREY && l >= KEY_BAND[0] && l <= KEY_BAND[1]
  }
  for (let x = 0; x < width; x++) {
    for (const y of [0, height - 1]) queue.push(y * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    for (const x of [0, width - 1]) queue.push(y * width + x)
  }
  const seeds = queue.splice(0).filter(admits)
  for (const p of seeds) {
    bg[p] = 1
    queue.push(p)
  }
  for (let head = 0; head < queue.length; head++) {
    const q = queue[head]
    const x = q % width
    const y = (q - x) / width
    const l = lumAt(rgba, q)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
      const r = ny * width + nx
      if (bg[r] || !admits(r)) continue
      const d = lumAt(rgba, r) - l
      if (d > KEY_STEP || d < -2 * KEY_STEP) continue
      bg[r] = 1
      queue.push(r)
    }
  }
  keyPockets(rgba, width, height, bg, admits)
  // the rim: a light, grey pixel touching the background is part outline,
  // part background — white at the share of the way from the grey to white
  const alpha = new Uint8Array(n).fill(255)
  for (let p = 0; p < n; p++) {
    if (bg[p]) {
      alpha[p] = 0
      continue
    }
    const x = p % width
    const y = (p - x) / width
    let sum = 0
    let count = 0
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue
        const r = ny * width + nx
        if (bg[r]) {
          sum += lumAt(rgba, r)
          count++
        }
      }
    }
    if (!count || greyAt(rgba, p) > 2 * KEY_GREY) continue
    const back = sum / count
    const l = lumAt(rgba, p)
    if (l <= back) {
      alpha[p] = 0
      continue
    }
    alpha[p] = Math.min(255, Math.round((255 * (l - back)) / (255 - back)))
    if (alpha[p] < 255) rgba.fill(255, p * 4, p * 4 + 3)
  }
  for (let p = 0; p < n; p++) rgba[p * 4 + 3] = alpha[p]
  return rgba
}

/** Steps 1–2, in place on an RGBA buffer: 250–254 → 255, < 32 → 0 (RGB too). */
export function normaliseAlpha(rgba) {
  for (let i = 3; i < rgba.length; i += 4) {
    const a = rgba[i]
    if (a >= OPAQUE_FROM) rgba[i] = 255
    else if (a < DUST_BELOW) {
      rgba[i - 3] = 0
      rgba[i - 2] = 0
      rgba[i - 1] = 0
      rgba[i] = 0
    }
  }
  return rgba
}

/** Step 3a: 8-connected regions of pixels with alpha > 0. */
export function labelRegions(rgba, width, height, isMember = (p) => rgba[p * 4 + 3] > 0) {
  const labels = new Int32Array(width * height).fill(-1)
  const regions = []
  const stack = []
  for (let p = 0; p < width * height; p++) {
    if (labels[p] !== -1 || !isMember(p)) continue
    const id = regions.length
    const region = { id, area: 0, x0: width, y0: height, x1: -1, y1: -1 }
    labels[p] = id
    stack.push(p)
    while (stack.length) {
      const q = stack.pop()
      const x = q % width
      const y = (q - x) / width
      region.area++
      if (x < region.x0) region.x0 = x
      if (x > region.x1) region.x1 = x
      if (y < region.y0) region.y0 = y
      if (y > region.y1) region.y1 = y
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          const r = ny * width + nx
          if (labels[r] === -1 && isMember(r)) {
            labels[r] = id
            stack.push(r)
          }
        }
      }
    }
    regions.push(region)
  }
  return { labels, regions }
}

function bboxGap(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1)
  const dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1)
  return Math.max(dx, dy)
}

/**
 * Step 3b: drop dust regions, merge small regions that sit by a sticker.
 * Returns the sticker regions; `labels` is rewritten in place (dust → -1,
 * merged → the sticker's id).
 */
export function settleRegions(labels, regions) {
  const stickers = regions.filter((r) => r.area >= DUST_AREA)
  const remap = new Int32Array(regions.length).fill(-1)
  for (const s of stickers) remap[s.id] = s.id
  let dust = 0
  let merged = 0
  for (const r of regions) {
    if (r.area >= DUST_AREA) continue
    const host = stickers.find((s) => bboxGap(r, s) <= MERGE_MARGIN)
    if (host) {
      remap[r.id] = host.id
      host.area += r.area
      host.x0 = Math.min(host.x0, r.x0)
      host.y0 = Math.min(host.y0, r.y0)
      host.x1 = Math.max(host.x1, r.x1)
      host.y1 = Math.max(host.y1, r.y1)
      merged++
    } else dust++
  }
  for (let p = 0; p < labels.length; p++) if (labels[p] !== -1) labels[p] = remap[labels[p]]
  return { stickers, dust, merged }
}

/** The labelled region nearest to (x, y), searched in growing squares. */
function regionAt(labels, width, height, [x, y], maxRadius = 80) {
  for (let r = 0; r <= maxRadius; r++) {
    for (let yy = y - r; yy <= y + r; yy++) {
      if (yy < 0 || yy >= height) continue
      for (let xx = x - r; xx <= x + r; xx++) {
        if (xx < 0 || xx >= width) continue
        if (Math.max(Math.abs(xx - x), Math.abs(yy - y)) !== r) continue
        const id = labels[yy * width + xx]
        if (id !== -1) return id
      }
    }
  }
  return -1
}

/** Non-white, non-haze pixel: a part's own paint and dark outline. */
function isInk(rgba, p) {
  const i = p * 4
  if (rgba[i + 3] < 128) return false
  const r = rgba[i]
  const g = rgba[i + 1]
  const b = rgba[i + 2]
  const lo = Math.min(r, g, b)
  return lo < 200 || Math.max(r, g, b) - lo > 48
}

/**
 * Step 5: split one sticker into parts. Returns an Int32Array over the image:
 * the part index for each pixel of the sticker, -1 elsewhere.
 */
export function splitSticker(rgba, width, height, labels, stickerId, parts) {
  const inSticker = (p) => labels[p] === stickerId
  const ink = labelRegions(rgba, width, height, (p) => inSticker(p) && isInk(rgba, p))
  // anchors per ink region → which parts claim it
  const claims = new Map()
  parts.forEach((part, index) => {
    for (const at of part.ink) {
      const id = regionAt(ink.labels, width, height, at, 12)
      if (id === -1) throw new Error(`${part.name}: no ink near anchor ${at.join(',')}`)
      if (!claims.has(id)) claims.set(id, new Set())
      claims.get(id).add(index)
    }
  })
  const owner = new Int32Array(width * height).fill(-1)
  const queue = []
  // seeds: a whole ink region claimed by one part; anchor points only where an
  // ink region is shared by several parts (they are split by distance below)
  for (let p = 0; p < owner.length; p++) {
    const id = ink.labels[p]
    if (id === -1) continue
    const claim = claims.get(id)
    if (claim && claim.size === 1) {
      owner[p] = [...claim][0]
      queue.push(p)
    }
  }
  parts.forEach((part, index) => {
    for (const [x, y] of part.ink) {
      const p = y * width + x
      const id = ink.labels[p]
      if (id !== -1 && claims.get(id).size > 1 && owner[p] === -1) {
        owner[p] = index
        queue.push(p)
      }
    }
  })
  // phase A: grow the seeds through INK only, so a part never reaches into a
  // neighbour across the white outline, and two parts sharing one ink region
  // (touching outlines) are split where their waves meet;
  // phase B: hand every remaining sticker pixel (white outline, highlights,
  // ink islands no anchor claimed) to the nearest owned pixel.
  grow(queue, (r) => inSticker(r) && isInk(rgba, r))
  const rest = []
  for (let p = 0; p < owner.length; p++) if (owner[p] !== -1) rest.push(p)
  grow(rest, inSticker)
  function grow(seeds, admits) {
    for (let head = 0; head < seeds.length; head++) {
      const q = seeds[head]
      const x = q % width
      const y = (q - x) / width
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          const r = ny * width + nx
          if (owner[r] === -1 && admits(r)) {
            owner[r] = owner[q]
            seeds.push(r)
          }
        }
      }
    }
  }
  return owner
}

/** Step 6: the pixels where `select(p)` holds, trimmed to their bounding box. */
function extract(rgba, width, height, select) {
  let x0 = width
  let y0 = height
  let x1 = -1
  let y1 = -1
  for (let p = 0; p < width * height; p++) {
    if (!select(p)) continue
    const x = p % width
    const y = (p - x) / width
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const out = Buffer.alloc(w * h * 4)
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const p = y * width + x
      if (!select(p)) continue
      rgba.copy(out, ((y - y0) * w + (x - x0)) * 4, p * 4, p * 4 + 4)
    }
  }
  return { width: w, height: h, rgba: out, origin: [x0, y0] }
}

/**
 * The whole cut, in memory: `[{ name, width, height, rgba, origin }]` in
 * manifest order. Throws when the sheet does not match the manifest.
 *
 * A manifest entry `{ drop: '<what>', at }` claims a sticker the scene does
 * not use, so the sheet still cuts strictly (every sticker claimed once) and
 * nothing unnamed is written.
 *
 * @param {string | Buffer} sheetPath the sheet file, or its encoded bytes
 * @param {Array<{ name?: string, drop?: string, at: number[], split?: Array<{ name: string, ink: number[][] }> }>} manifest
 * @param {{ keyed?: boolean, order?: string[] }} [options] see `SHEETS`
 */
export async function cutSheet(sheetPath = SHEET_B, manifest = SHEET_B_MANIFEST, options = {}) {
  const { data, info } = await sharp(sheetPath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const raw = Buffer.from(data)
  if (options.keyed) keyBackground(raw, width, height)
  const rgba = normaliseAlpha(raw)
  const { labels, regions } = labelRegions(rgba, width, height)
  const { stickers } = settleRegions(labels, regions)
  if (options.order) manifest = readingOrder(stickers, options.order)

  const claimedBy = new Map()
  const regionOf = new Map()
  for (const entry of manifest) {
    const label = entry.name ?? `(dropped: ${entry.drop})`
    const id = regionAt(labels, width, height, entry.at)
    if (id === -1) throw new Error(`${label}: no sticker near ${entry.at.join(',')}`)
    if (claimedBy.has(id)) {
      throw new Error(`${label} and ${claimedBy.get(id)} claim the same sticker`)
    }
    claimedBy.set(id, label)
    regionOf.set(entry, id)
  }
  const unclaimed = stickers.filter((s) => !claimedBy.has(s.id))
  if (unclaimed.length) {
    const where = unclaimed.map((s) => `${s.x0},${s.y0} ${s.x1 - s.x0 + 1}×${s.y1 - s.y0 + 1}`)
    throw new Error(`stickers no manifest entry claims: ${where.join('; ')}`)
  }

  const sprites = []
  for (const entry of manifest) {
    if (entry.drop) continue
    if (!entry.split) {
      const sprite = extract(rgba, width, height, (p) => labels[p] === regionOf.get(entry))
      sprites.push({ name: entry.name, ...sprite })
      continue
    }
    const owner = splitSticker(rgba, width, height, labels, regionOf.get(entry), entry.split)
    entry.split.forEach((part, index) => {
      if (part.drop) return
      const sprite = extract(rgba, width, height, (p) => owner[p] === index)
      sprites.push({ name: part.name, ...sprite })
    })
  }
  return sprites
}

/**
 * A manifest for stickers claimed in reading order: rows top to bottom (a
 * sticker starts a new row when its top lies below the current row's lowest
 * middle), left to right within a row. The count must match `names` exactly.
 */
export function readingOrder(stickers, names) {
  if (stickers.length !== names.length) {
    throw new Error(`expected ${names.length} stickers in reading order, found ${stickers.length}`)
  }
  const rows = []
  for (const s of [...stickers].sort((a, b) => a.y0 - b.y0)) {
    const row = rows[rows.length - 1]
    if (row && s.y0 < Math.max(...row.map((r) => (r.y0 + r.y1) / 2))) row.push(s)
    else rows.push([s])
  }
  const ordered = rows.flatMap((row) => row.sort((a, b) => a.x0 - b.x0))
  return ordered.map((s, i) => ({
    name: names[i],
    at: [Math.round((s.x0 + s.x1) / 2), Math.round((s.y0 + s.y1) / 2)],
  }))
}

/**
 * Every sheet of `SHEETS` cut, in memory, in sheet then manifest order.
 * Throws when a sheet does not match its manifest or two sheets cut one name.
 */
export async function cutAll(sheets = SHEETS, dir = SHEET_DIR) {
  const byName = new Map()
  for (const sheet of sheets) {
    const file = path.join(dir, sheet.file)
    let sprites
    try {
      sprites = await cutSheet(file, sheet.manifest, sheet)
    } catch (error) {
      throw new Error(`${sheet.file}: ${error.message}`)
    }
    for (const sprite of sprites) {
      if (byName.has(sprite.name)) {
        throw new Error(
          `${sheet.file}: «${sprite.name}» is cut from ${byName.get(sprite.name).sheet} too`,
        )
      }
      byName.set(sprite.name, { ...sprite, sheet: sheet.file })
    }
  }
  return [...byName.values()]
}

/** Each sprite's cut size, `{ name: [width, height] }` — what the scene sizes its art by. */
export function artSizes(sprites) {
  return Object.fromEntries(
    [...sprites]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map((s) => [s.name, [s.width, s.height]]),
  )
}

/** `art-sizes.json` as Prettier writes it: one `"name": [w, h]` per line. */
export function sizesJson(sizes) {
  const rows = Object.entries(sizes).map(
    ([name, size]) => `  ${JSON.stringify(name)}: [${size.join(', ')}]`,
  )
  return `{\n${rows.join(',\n')}\n}\n`
}

// ── placeholders (EARS-832) ──────────────────────────────────────────────────

/**
 * Style-matched placeholders: a die-cut sticker like sheet B's (thick white
 * outline, dark brown ink line, flat fill from the sheet's palette) carrying a
 * plain silhouette of the category and a dashed inner border, so a developer
 * sees at a glance that the art is not drawn yet. No text (the sheet has none).
 */
export const PLACEHOLDERS = {
  character: {
    size: [180, 290],
    fill: '#4f7a6e',
    glyph: '<circle cx="90" cy="88" r="38"/><path d="M42 250 L52 160 Q90 128 128 160 L138 250 Z"/>',
  },
  building: {
    size: [300, 260],
    fill: '#e3d3b5',
    glyph:
      '<path d="M60 220 L60 120 L150 50 L240 120 L240 220 Z"/><rect x="128" y="160" width="44" height="60" fill="#6b4a2f"/>',
  },
  obstacle: {
    size: [300, 180],
    fill: '#b5803f',
    glyph:
      '<rect x="40" y="60" width="26" height="100"/><rect x="234" y="60" width="26" height="100"/><rect x="40" y="80" width="220" height="18"/><rect x="40" y="120" width="220" height="18"/>',
  },
  item: {
    size: [150, 150],
    fill: '#f1e2bd',
    glyph: '<path d="M75 30 L120 75 L75 120 L30 75 Z"/>',
  },
  tile: {
    size: [160, 96],
    fill: '#7aa44a',
    glyph: '<path d="M80 24 L136 48 L80 72 L24 48 Z"/>',
  },
}

export function placeholderSvg({ size: [w, h], fill, glyph }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect x="5" y="5" width="${w - 10}" height="${h - 10}" rx="26" fill="#ffffff"/>
  <rect x="13" y="13" width="${w - 26}" height="${h - 26}" rx="20" fill="${fill}" stroke="#3b2a26" stroke-width="5"/>
  <rect x="24" y="24" width="${w - 48}" height="${h - 48}" rx="14" fill="none" stroke="#3b2a26" stroke-opacity="0.45" stroke-width="3" stroke-dasharray="10 8"/>
  <g fill="#3b2a26" fill-opacity="0.35">${glyph}</g>
</svg>`
}

export async function renderPlaceholder(category) {
  const spec = PLACEHOLDERS[category]
  const { data, info } = await sharp(Buffer.from(placeholderSvg(spec)))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { name: `placeholder-${category}`, width: info.width, height: info.height, rgba: data }
}

// ── output ───────────────────────────────────────────────────────────────────

function png({ rgba, width, height }) {
  return sharp(rgba, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer()
}

/** A labelled grid of every sprite on a checkerboard-free grey, for PR evidence. */
async function contactSheet(sprites) {
  const cell = 260
  const label = 28
  const cols = 6
  const rows = Math.ceil(sprites.length / cols)
  const composites = []
  for (const [i, s] of sprites.entries()) {
    const scale = Math.min(1, (cell - 20) / s.width, (cell - label - 20) / s.height)
    const w = Math.max(1, Math.round(s.width * scale))
    const h = Math.max(1, Math.round(s.height * scale))
    const img = await sharp(await png(s))
      .resize(w, h)
      .png()
      .toBuffer()
    const cx = (i % cols) * cell
    const cy = Math.floor(i / cols) * cell
    composites.push({ input: img, left: cx + Math.round((cell - w) / 2), top: cy + 10 })
    const text = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${cell}" height="${label}"><text x="${cell / 2}" y="19" font-family="Arial, sans-serif" font-size="13" text-anchor="middle" fill="#111">${s.name} (${s.width}×${s.height})</text></svg>`,
    )
    composites.push({ input: text, left: cx, top: cy + cell - label })
  }
  return sharp({
    create: { width: cols * cell, height: rows * cell, channels: 4, background: '#9aa3ab' },
  })
    .composite(composites)
    .png({ palette: true, colours: 256, quality: 90, dither: 0.5, compressionLevel: 9 }) // evidence, not art: keep it small
    .toBuffer()
}

async function main(argv) {
  const contactAt = argv.indexOf('--contact')
  const contactPath = contactAt === -1 ? null : path.resolve(ROOT, argv[contactAt + 1])
  const sprites = await cutAll()
  const placeholders = await Promise.all(Object.keys(PLACEHOLDERS).map(renderPlaceholder))
  await mkdir(OUT_DIR, { recursive: true })
  for (const s of [...sprites, ...placeholders]) {
    await writeFile(path.join(OUT_DIR, `${s.name}.png`), await png(s))
  }
  await writeFile(SIZES_FILE, sizesJson(artSizes(sprites)))
  console.log(
    `[world:cut] ${sprites.length} sprites + ${placeholders.length} placeholders → ${path.relative(ROOT, OUT_DIR)}; sizes → ${path.relative(ROOT, SIZES_FILE)}`,
  )
  for (const s of sprites)
    console.log(`  ${s.sheet}  ${s.name}  ${s.width}×${s.height}  @${s.origin.join(',')}`)
  if (contactPath) {
    await mkdir(path.dirname(contactPath), { recursive: true })
    await writeFile(contactPath, await contactSheet([...sprites, ...placeholders]))
    console.log(`[world:cut] contact sheet → ${path.relative(ROOT, contactPath)}`)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`[world:cut] ${error.message}`)
    process.exit(1)
  })
}
