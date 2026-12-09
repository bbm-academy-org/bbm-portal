/**
 * The #719 stand capture: the capital as the first view opens it, the whole
 * world zoomed out, and each goal's patch, on the LIVE stand this session
 * booted (`worlds/stand.yaml` of the maps repo, read only, with
 * `pnpm platform:world:acceptance-seed`'s statuses). Run once on `main` and
 * once on the branch.
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/719/capture.ts <baseURL> <outDir> <prefix>
 */
import { mkdirSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? '.playwright-mcp/719'
const prefix = process.argv[4] ?? 'after'
mkdirSync(outDir, { recursive: true })

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
}

async function camera(page: Page) {
  const host = page.locator('[data-world-game] [data-zoom]').first()
  const read = async (name: string) => Number(await host.getAttribute(name))
  const box = (await page.locator('[data-world-game] canvas').first().boundingBox())!
  return { zoom: await read('data-zoom'), canvas: box }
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

async function open(page: Page) {
  await page
    .locator('[data-world-scene][data-ready="true"]')
    .waitFor({ state: 'attached', timeout: 90_000 })
  await page.waitForTimeout(4000)
}

async function main() {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL })
    const page = await context.newPage()
    await signInThroughZitadel(page, '/p/world', credentials, {
      idpHost: process.env.E2E_IDP_HOST,
    })
    await open(page)
    await page.screenshot({ path: `${outDir}/${prefix}-capital.png` })

    // Zoom out as far as the camera goes, around the middle of the screen.
    const box = (await page.locator('[data-world-scene]').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let i = 0; i < 16; i += 1) {
      await page.mouse.wheel(0, 240)
      await page.waitForTimeout(120)
    }
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `${outDir}/${prefix}-world.png` })

    // Each goal from the atlas: the camera flies to it; the panel is closed
    // again so the patch shows undimmed, at one fixed zoom.
    await page.getByRole('button', { name: /Атлас/ }).click()
    const goals = page.locator('.wg-atlas ul').first().locator('button')
    const count = await goals.count()
    await page.keyboard.press('Escape')
    for (let i = 0; i < count; i += 1) {
      await page.getByRole('button', { name: /Атлас/ }).click()
      await page.locator('.wg-atlas ul').first().locator('button').nth(i).click()
      await page.waitForTimeout(2000)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(1200)
      await zoomTo(page, 0.5)
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `${outDir}/${prefix}-goal-${i + 1}.png` })
    }
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(String(error).slice(0, 400))
  process.exitCode = 1
})
