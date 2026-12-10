/**
 * The #636 stand capture: the capital as the first view opens it, the whole
 * world zoomed out, and every obstacle and every person from the atlas (the
 * camera flies to each; the panel is closed again so the object shows
 * undimmed), on the LIVE stand this session booted (`worlds/stand.yaml` of the
 * maps repo, read only, with `pnpm platform:world:acceptance-seed`'s
 * statuses). Run once on `main` («before») and once on the branch («after»).
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/636/capture.ts <baseURL> <outDir> <prefix>
 */
import { mkdirSync, writeFileSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? '.playwright-mcp/636'
const prefix = process.argv[4] ?? 'after'
mkdirSync(outDir, { recursive: true })

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
}

async function zoomOf(page: Page): Promise<number> {
  return Number(
    await page.locator('[data-world-game] [data-zoom]').first().getAttribute('data-zoom'),
  )
}

/** Zoom about the canvas centre until the camera reaches `zoom` (the wheel zooms by exp(−Δ·0.0015)). */
async function zoomTo(page: Page, zoom: number) {
  const box = (await page.locator('[data-world-game] canvas').first().boundingBox())!
  for (let i = 0; i < 20; i++) {
    const now = await zoomOf(page)
    if (Math.abs(now - zoom) < 0.002) return
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -Math.log(zoom / now) / 0.0015)
    await page.waitForTimeout(300)
  }
}

async function main() {
  const browser = await chromium.launch()
  const index: string[] = []
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL })
    const page = await context.newPage()
    await signInThroughZitadel(page, '/p/world', credentials, { idpHost: process.env.E2E_IDP_HOST })
    await page
      .locator('[data-world-scene][data-ready="true"]')
      .waitFor({ state: 'attached', timeout: 90_000 })
    await page.waitForTimeout(4000)
    await page.screenshot({ path: `${outDir}/${prefix}-capital.png` })

    // From the atlas: every obstacle (list 2) and every person (list 3).
    for (const [list, label] of [
      [1, 'obstacle'],
      [2, 'person'],
    ] as const) {
      await page.getByRole('button', { name: /Атлас/ }).click()
      const rows = page.locator('.wg-atlas ul').nth(list).locator('button')
      const count = await rows.count()
      await page.keyboard.press('Escape')
      for (let i = 0; i < count; i += 1) {
        await page.getByRole('button', { name: /Атлас/ }).click()
        const row = page.locator('.wg-atlas ul').nth(list).locator('button').nth(i)
        const text = (await row.innerText()).replace(/\s+/g, ' ').trim()
        await row.click()
        await page.waitForTimeout(1800)
        await page.keyboard.press('Escape')
        await page.waitForTimeout(800)
        await zoomTo(page, 1)
        await page.waitForTimeout(1200)
        const file = `${prefix}-${label}-${i + 1}.png`
        await page.screenshot({ path: `${outDir}/${file}` })
        index.push(`${file}\t${text}`)
      }
    }

    // The whole world, zoomed out as far as the camera goes.
    const box = (await page.locator('[data-world-scene]').boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let i = 0; i < 16; i += 1) {
      await page.mouse.wheel(0, 240)
      await page.waitForTimeout(120)
    }
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `${outDir}/${prefix}-world.png` })
  } finally {
    writeFileSync(`${outDir}/${prefix}-index.tsv`, index.join('\n'))
    await browser.close()
  }
}

main().catch((error) => {
  console.error(String(error).slice(0, 400))
  process.exitCode = 1
})
