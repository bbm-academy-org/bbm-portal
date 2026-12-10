// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  artSizes,
  cutAll,
  cutSheet,
  keyBackground,
  labelRegions,
  normaliseAlpha,
  PLACEHOLDERS,
  readingOrder,
  renderPlaceholder,
  settleRegions,
  SHEETS,
  SHEET_DIR,
  SIZES_FILE,
  sizesJson,
  KEY_GREY,
  POCKET_AREA,
  POCKET_FLAT,
  POCKET_LEVEL,
} from '../../tools/world/cut-sheet.mjs'

const px = (...alphas: number[]) => Buffer.from(alphas.flatMap((a) => [200, 100, 50, a]))

describe('pnpm world:cut — the sheet cuts (spec 633 slices 4a, 4b)', () => {
  it('normalises the generator’s near-opaque alpha 250–254 to 255', () => {
    const out = normaliseAlpha(px(249, 250, 252, 254, 255))
    expect([3, 7, 11, 15, 19].map((i) => out[i])).toEqual([249, 255, 255, 255, 255])
  })

  it('zeroes background dust with alpha < 32, colour included', () => {
    const out = normaliseAlpha(px(0, 1, 31, 32))
    expect([...out.subarray(0, 12)]).toEqual(Array(12).fill(0))
    expect([...out.subarray(12, 16)]).toEqual([200, 100, 50, 32])
  })

  it('drops an isolated speck as dust and merges a speck that touches a sticker', () => {
    // 40×30 canvas: a 25×20 sticker, a 2×2 speck 3 px from it, a 2×2 speck far away
    const w = 40
    const h = 30
    const rgba = Buffer.alloc(w * h * 4)
    const fill = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) rgba[(y * w + x) * 4 + 3] = 255
    }
    fill(0, 0, 24, 19)
    fill(28, 5, 29, 6)
    fill(37, 27, 38, 28)
    const { labels, regions } = labelRegions(rgba, w, h)
    expect(regions).toHaveLength(3)
    const { stickers, dust, merged } = settleRegions(labels, regions)
    expect(stickers).toHaveLength(1)
    expect({ dust, merged }).toEqual({ dust: 1, merged: 1 })
    expect(labels[5 * w + 28]).toBe(stickers[0].id)
    expect(labels[27 * w + 37]).toBe(-1)
  })

  it('the committed sprites under public/world are exactly a fresh cut of the vendored sheets', async () => {
    const sprites = await cutAll()
    type Entry = { name?: string; drop?: string; split?: Array<{ name?: string; drop?: string }> }
    const sheets = SHEETS as ReadonlyArray<{ order?: string[]; manifest?: Entry[] }>
    const names = sheets.flatMap((sheet) =>
      sheet.order
        ? sheet.order
        : (sheet.manifest ?? []).flatMap((e) =>
            e.drop ? [] : e.split ? e.split.filter((p) => !p.drop).map((p) => p.name) : [e.name],
          ),
    )
    expect(sprites.map((s) => s.name)).toEqual(names)
    // the scene sizes its art by the same cut (`art-sizes.json`)
    expect(readFileSync(SIZES_FILE, 'utf8').replace(/\r\n/g, '\n')).toBe(
      sizesJson(artSizes(sprites)),
    )
    for (const sprite of sprites) {
      const file = path.join(process.cwd(), 'public', 'p', 'world', `${sprite.name}.png`)
      const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      expect([info.width, info.height], sprite.name).toEqual([sprite.width, sprite.height])
      expect(Buffer.compare(data, sprite.rgba), sprite.name).toBe(0)
      // no alpha the rules forbid survives the cut
      for (let i = 3; i < data.length; i += 4) {
        const a = data[i]
        if ((a > 0 && a < 32) || (a >= 250 && a < 255)) {
          throw new Error(`${sprite.name}: alpha ${a} at byte ${i}`)
        }
      }
    }
  }, 120_000)

  // #636: sheet 2 comes without alpha, on a flat light grey
  it('keys a flat grey background out from the edges, keeps the white outline and a soft rim', () => {
    // 20×10: grey background, a white 6×6 sticker with a dark 2×2 core, a
    // half-way grey-white rim pixel on its left edge
    const w = 20
    const h = 10
    const rgba = Buffer.alloc(w * h * 4)
    for (let p = 0; p < w * h; p++) rgba.set([194, 194, 194, 255], p * 4)
    for (let y = 2; y < 8; y++)
      for (let x = 7; x < 13; x++) rgba.set([255, 255, 255, 255], (y * w + x) * 4)
    for (let y = 4; y < 6; y++)
      for (let x = 9; x < 11; x++) rgba.set([150, 150, 150, 255], (y * w + x) * 4)
    rgba.set([225, 225, 225, 255], (5 * w + 6) * 4)
    keyBackground(rgba, w, h)
    const at = (x: number, y: number) => [...rgba.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)]
    expect(at(0, 0)[3]).toBe(0)
    expect(at(3, 5)[3]).toBe(0)
    expect(at(8, 3)).toEqual([255, 255, 255, 255])
    // the grey core sits behind the white outline: never keyed
    expect(at(9, 4)).toEqual([150, 150, 150, 255])
    const rim = at(6, 5)
    expect(rim.slice(0, 3)).toEqual([255, 255, 255])
    expect(rim[3]).toBeGreaterThan(80)
    expect(rim[3]).toBeLessThan(200)
  })

  // review of #724, blocker: a pocket of background walled in by a sticker's
  // outline (the castle between its towers, the gatehouse's arch) is background too
  it('keys out a flat background pocket a sticker encloses, but not a textured grey inside it', () => {
    // 44×34: grey background; a white 36×28 sticker holding a flat background
    // pocket of 12×16 (left) and a textured grey of the same mean (right)
    const w = 44
    const h = 34
    const rgba = Buffer.alloc(w * h * 4)
    const set = (x: number, y: number, v: number) => rgba.set([v, v, v, 255], (y * w + x) * 4)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, 194)
    for (let y = 3; y < 31; y++) for (let x = 4; x < 40; x++) set(x, y, 255)
    for (let y = 8; y < 24; y++) for (let x = 7; x < 19; x++) set(x, y, 194 + ((x + y) % 2))
    for (let y = 8; y < 24; y++) {
      for (let x = 23; x < 35; x++) set(x, y, 194 + ((x * 7 + y * 3) % 5) * 4 - 8)
    }
    keyBackground(rgba, w, h)
    const alpha = (x: number, y: number) => rgba[(y * w + x) * 4 + 3]
    expect(alpha(12, 15)).toBe(0)
    expect(alpha(28, 15)).toBe(255)
    expect(alpha(5, 15)).toBe(255)
  })

  it('the castle and the gatehouse are see-through where the sheet showed background between their walls', async () => {
    // sheet-2b points inside the pockets, minus each sprite's origin in the sheet
    for (const [name, x, y] of [
      ['castle', 1117 - 986, 757 - 624],
      ['gate-lit', 885 - 727, 543 - 372],
      ['gate-unlit', 1248 - 1090, 543 - 372],
    ] as const) {
      const file = path.join(process.cwd(), 'public', 'p', 'world', `${name}.png`)
      const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      expect(data[(y * info.width + x) * 4 + 3], name).toBe(0)
    }
  })

  it('no committed sheet-2 sprite keeps an opaque pocket of its sheet’s flat grey background', async () => {
    const sheet2 = SHEETS.filter((s) => s.file !== 'b-sheet.png')
    const sprites = await cutAll(sheet2)
    // each sheet's background level: the mean of its border, as the key reads it
    const level = new Map<string, number>()
    for (const sheet of sheet2) {
      const { data, info } = await sharp(path.join(SHEET_DIR, sheet.file))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      let sum = 0
      let n = 0
      for (let x = 0; x < info.width; x++) {
        for (const y of [0, info.height - 1]) {
          const i = (y * info.width + x) * 4
          sum += (data[i] + data[i + 1] + data[i + 2]) / 3
          n++
        }
      }
      level.set(sheet.file, sum / n)
    }
    for (const sprite of sprites) {
      const file = path.join(process.cwd(), 'public', 'p', 'world', `${sprite.name}.png`)
      const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      const bg = level.get(sprite.sheet)!
      const lum = (p: number) => (data[p * 4] + data[p * 4 + 1] + data[p * 4 + 2]) / 3
      const near = (p: number) => {
        const i = p * 4
        const spread =
          Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2])
        return (
          data[i + 3] === 255 && spread <= KEY_GREY && Math.abs(lum(p) - bg) <= 3 * POCKET_LEVEL
        )
      }
      const { labels, regions } = labelRegions(data, info.width, info.height, near)
      for (const r of regions.filter((g) => g.area >= POCKET_AREA)) {
        let sum = 0
        let sq = 0
        for (let p = 0; p < labels.length; p++) {
          if (labels[p] !== r.id) continue
          sum += lum(p)
          sq += lum(p) ** 2
        }
        const mean = sum / r.area
        const sd = Math.sqrt(sq / r.area - mean ** 2)
        const pocket = Math.abs(mean - bg) <= POCKET_LEVEL && sd <= POCKET_FLAT
        expect(pocket, `${sprite.name}: ${r.area} px of background at ${r.x0},${r.y0}`).toBe(false)
      }
    }
  }, 180_000)

  it('claims a redraw’s stickers in reading order, rows top to bottom', () => {
    const box = (x0: number, y0: number) => ({ id: 0, area: 900, x0, y0, x1: x0 + 30, y1: y0 + 40 })
    const stickers = [box(80, 12), box(10, 70), box(10, 10), box(45, 5)]
    expect(readingOrder(stickers, ['a', 'b', 'c', 'd']).map((e) => [e.name, e.at])).toEqual([
      ['a', [25, 30]],
      ['b', [60, 25]],
      ['c', [95, 32]],
      ['d', [25, 90]],
    ])
    expect(() => readingOrder(stickers, ['a', 'b'])).toThrow(
      'expected 2 stickers in reading order, found 4',
    )
  })

  it('a dropped manifest entry claims its sticker and writes nothing', async () => {
    const sheet = await twoStickers()
    const sprites = await cutSheet(sheet, [
      { name: 'one', at: [10, 10] },
      { drop: 'unused', at: [80, 20] },
    ])
    expect(sprites.map((s) => s.name)).toEqual(['one'])
  })

  // review of #648, finding 5: the manifest guard the header promises
  const twoStickers = async () => {
    const w = 100
    const h = 40
    const rgba = Buffer.alloc(w * h * 4)
    for (let y = 5; y < 35; y++) {
      for (const x0 of [5, 65]) {
        for (let x = x0; x < x0 + 30; x++) rgba.set([120, 80, 40, 255], (y * w + x) * 4)
      }
    }
    return sharp(rgba, { raw: { width: w, height: h, channels: 4 } })
      .png()
      .toBuffer()
  }

  it('fails the cut when two manifest entries claim the same sticker', async () => {
    const sheet = await twoStickers()
    const manifest = [
      { name: 'one', at: [10, 10] },
      { name: 'two', at: [20, 20] },
      { name: 'three', at: [80, 20] },
    ]
    await expect(cutSheet(sheet, manifest)).rejects.toThrow('two and one claim the same sticker')
  })

  it('fails the cut when a sticker is claimed by no manifest entry', async () => {
    const sheet = await twoStickers()
    await expect(cutSheet(sheet, [{ name: 'one', at: [10, 10] }])).rejects.toThrow(
      'stickers no manifest entry claims: 65,5 30×30',
    )
  })

  // review of #648, finding 6: the placeholders are regenerated, never hand-edited.
  // librsvg anti-aliasing may differ by a level between platforms, so this
  // compares with a tolerance instead of byte equality.
  it('the committed placeholders match a fresh render (within anti-aliasing tolerance)', async () => {
    for (const category of Object.keys(PLACEHOLDERS)) {
      const fresh = await renderPlaceholder(category)
      const file = path.join(process.cwd(), 'public', 'p', 'world', `${fresh.name}.png`)
      const { data, info } = await sharp(file)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      expect([info.width, info.height], fresh.name).toEqual([fresh.width, fresh.height])
      let diff = 0
      for (let i = 0; i < data.length; i++) diff += Math.abs(data[i] - fresh.rgba[i])
      expect(diff / data.length, fresh.name).toBeLessThan(1)
    }
  })
})
