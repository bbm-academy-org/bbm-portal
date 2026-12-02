// The #671 stand capture (task-cycle stage 5, retaken for the #678 review):
// the stand world of path-maps#4 (`feat/roads-to-goals`) on the stand's own
// branch DB. Credentials come from the environment, never from this file.
// Each shot also writes `<name>.camera.json` (the camera mirrored into the
// page's data attributes and the canvas box), so people's name tags can be
// blurred afterwards from their boxes in the scene model.
// Usage: pnpm exec tsx docs/evidence/671/capture.ts <baseURL> <outDir> <shot…>
//   shots: opening | overview:<name> | goal:<x>,<y>
import { writeFileSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const [base, out, ...shots] = process.argv.slice(2)

async function camera(page: Page) {
  const host = page.locator('[data-world-game] [data-zoom]').first()
  const read = async (name: string) => Number(await host.getAttribute(name))
  const box = (await page.locator('[data-world-game] canvas').first().boundingBox())!
  return {
    zoom: await read('data-zoom'),
    scrollX: await read('data-scroll-x'),
    scrollY: await read('data-scroll-y'),
    canvas: box,
  }
}

async function open(page: Page) {
  await page.goto('/p/world')
  await page.locator('[data-world-game] [data-ready="true"]').first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(2500)
}

/** Zoom about the canvas centre until the camera reaches `zoom` (the wheel zooms by exp(−Δ·0.0015)). */
async function zoomTo(page: Page, zoom: number) {
  for (let i = 0; i < 20; i++) {
    const view = await camera(page)
    if (Math.abs(view.zoom - zoom) < 0.002) return
    const c = view.canvas
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2)
    await page.mouse.wheel(0, -Math.log(zoom / view.zoom) / 0.0015)
    await page.waitForTimeout(300)
  }
}

/** Drag so the world point `w` shows at screen point `s` (the camera's origin is the canvas centre). */
async function place(page: Page, w: { x: number; y: number }, s: { x: number; y: number }) {
  // In drags of at most a third of the canvas, so the pointer never leaves it.
  for (let i = 0; i < 30; i++) {
    const v = await camera(page)
    const c = v.canvas
    const now = {
      x: c.x + (w.x - v.scrollX - c.width / 2) * v.zoom + c.width / 2,
      y: c.y + (w.y - v.scrollY - c.height / 2) * v.zoom + c.height / 2,
    }
    const step = Math.min(c.width, c.height) / 3
    const dx = Math.max(-step, Math.min(step, s.x - now.x))
    const dy = Math.max(-step, Math.min(step, s.y - now.y))
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8) break
    const from = { x: c.x + c.width / 2 - dx / 2, y: c.y + c.height / 2 - dy / 2 }
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(400)
  }
  await page.waitForTimeout(1500)
}

async function shoot(page: Page, name: string) {
  await page.screenshot({ path: `${out}/${name}.png` })
  writeFileSync(`${out}/${name}.camera.json`, JSON.stringify(await camera(page)))
}

;(async () => {
  const browser = await chromium.launch()
  try {
    for (const shot of shots) {
      const wide = shot.startsWith('overview:')
      const page = await browser.newPage({
        viewport: wide ? { width: 3000, height: 1800 } : { width: 1440, height: 900 },
        baseURL: base,
      })
      await signInThroughZitadel(
        page,
        '/p/world',
        {
          username: process.env.E2E_MEMBER_USERNAME!,
          password: process.env.E2E_MEMBER_PASSWORD!,
        },
        { idpHost: process.env.E2E_IDP_HOST },
      )
      await open(page)
      if (shot === 'opening') {
        await shoot(page, 'opening')
      } else if (wide) {
        await zoomTo(page, 0.3)
        await place(page, { x: 0, y: 0 }, { x: 120, y: 90 })
        await shoot(page, shot.slice('overview:'.length))
      } else if (shot.startsWith('goal:')) {
        const [x, y] = shot.slice('goal:'.length).split(',').map(Number)
        await zoomTo(page, 1)
        await place(page, { x, y }, { x: 720, y: 450 })
        await shoot(page, 'goal')
      }
      await page.close()
    }
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(String(e).slice(0, 400))
  process.exit(1)
})
