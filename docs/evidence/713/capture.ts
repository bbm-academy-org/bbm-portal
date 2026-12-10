/**
 * The #713 stand capture: the capital as the first view opens it, and the whole
 * world zoomed out, on the LIVE stand this session booted (`worlds/stand.yaml`
 * of the maps repo, read only, with `pnpm platform:world:acceptance-seed`'s
 * statuses). Run once on `main` (the #699 look) and once on the branch.
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/713/capture.ts <baseURL> <outDir> <prefix>
 */
import { mkdirSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? '.playwright-mcp/713'
const prefix = process.argv[4] ?? 'after'
mkdirSync(outDir, { recursive: true })

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
}

const scene = (page: Page) => page.locator('[data-world-scene]')

/** Frames per second over `ms`, counted by requestAnimationFrame. */
async function fps(page: Page, ms: number): Promise<number> {
  // A string, so the bundler's helpers never reach the page.
  return page.evaluate(`new Promise((resolve) => {
    let frames = 0
    const start = performance.now()
    const tick = (now) => {
      frames += 1
      if (now - start < ${ms}) requestAnimationFrame(tick)
      else resolve((frames * 1000) / (now - start))
    }
    requestAnimationFrame(tick)
  })`)
}

async function main() {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL })
    const page = await context.newPage()
    await signInThroughZitadel(page, '/p/world', credentials, {
      idpHost: process.env.E2E_IDP_HOST,
    })
    await page
      .locator('[data-world-scene][data-ready="true"]')
      .waitFor({ state: 'attached', timeout: 90_000 })
    await page.waitForTimeout(4000)
    await page.screenshot({ path: `${outDir}/${prefix}-capital.png` })
    const idle = await fps(page, 2000)

    // Zoom out as far as the camera goes, around the middle of the screen.
    const box = (await scene(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let i = 0; i < 16; i += 1) {
      await page.mouse.wheel(0, 240)
      await page.waitForTimeout(120)
    }
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `${outDir}/${prefix}-world.png` })
    const zoomed = await fps(page, 2000)
    console.log(`fps idle ${idle.toFixed(1)}; zoomed out ${zoomed.toFixed(1)}`)
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
