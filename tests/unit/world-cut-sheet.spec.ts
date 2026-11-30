// @vitest-environment node
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  cutSheet,
  labelRegions,
  normaliseAlpha,
  settleRegions,
  SHEET_B_MANIFEST,
} from '../../tools/world/cut-sheet.mjs'

const px = (...alphas: number[]) => Buffer.from(alphas.flatMap((a) => [200, 100, 50, a]))

describe('pnpm world:cut — the sheet B cut (spec 633 slice 4a)', () => {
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

  it('the committed sprites under public/world are exactly a fresh cut of the vendored sheet', async () => {
    const sprites = await cutSheet()
    const names = SHEET_B_MANIFEST.flatMap((e) => (e.split ? e.split.map((p) => p.name) : [e.name]))
    expect(sprites.map((s) => s.name)).toEqual(names)
    for (const sprite of sprites) {
      const file = path.join(process.cwd(), 'public', 'world', `${sprite.name}.png`)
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
  }, 30_000)
})
