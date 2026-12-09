/**
 * The #720 stand capture: the atlas (scrolled to its end, where «Места» is)
 * and the problems list, on the LIVE stand this session booted
 * (`worlds/stand.yaml` of the maps repo, read only, with
 * `pnpm platform:world:acceptance-seed`'s statuses). Run once on `main` and
 * once on the branch.
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/720/capture.ts <baseURL> <outDir> <prefix>
 */
import { mkdirSync } from 'node:fs'

import { chromium } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? '.playwright-mcp/720'
const prefix = process.argv[4] ?? 'after'
mkdirSync(outDir, { recursive: true })

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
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
    await page.waitForTimeout(3000)

    await page.locator('[data-world-atlas]').click()
    const atlas = page.locator('[data-world-panel="atlas"]')
    await atlas.waitFor()
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${outDir}/${prefix}-atlas-top.png` })
    // The atlas's last section, scrolled into view inside the panel.
    await atlas.locator('.wg-atlas > :last-child').scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${outDir}/${prefix}-atlas-end.png` })
    // An entry of «Места», where there is one: its card, the camera on the work.
    const place = atlas.locator('.wg-place').first()
    if ((await place.count()) > 0) {
      await place.getByRole('button').first().click()
      await page.waitForTimeout(1500)
      await page.screenshot({ path: `${outDir}/${prefix}-atlas-work.png` })
    }
    await page.keyboard.press('Escape')

    await page.locator('[data-world-problems]').click()
    await page.locator('[data-world-panel="problems"]').waitFor()
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${outDir}/${prefix}-problems.png` })
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(String(error).slice(0, 400))
  process.exitCode = 1
})
