/**
 * The #643 evidence capture — task-cycle stage 5 item 3.
 *
 * Drives the LIVE acceptance stand this session booted (`PORT=<n> pnpm dev`
 * against the branch database `platform_643`, `WORLD_FILE=worlds/stand.yaml`,
 * statuses from `pnpm platform:world:acceptance-seed`) and writes 1440×900
 * frames of the problems list, to be compared with
 * `design-source/world/screens/problems.png`: the list with its first row shown
 * (the design's frame), then one frame per problem kind after «Показать» — the
 * camera at the target, the target lit with the soft ring.
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/643/capture.ts <baseURL> <outDir>
 * Read-only: nothing is written to the stand.
 */
import { mkdirSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? 'docs/evidence/643'
mkdirSync(outDir, { recursive: true })

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(900) // the camera's flight and the fonts
  await page.screenshot({ path: `${outDir}/${name}.png` })
  console.log(`  ${name}.png`)
}

async function main() {
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL })
  const page = await context.newPage()
  await signInThroughZitadel(page, '/p/world', credentials, {
    idpHost: process.env.E2E_IDP_HOST,
  })
  await page
    .locator('[data-world-scene][data-ready="true"]')
    .waitFor({ state: 'attached', timeout: 60_000 })

  await page.locator('[data-world-problems]').click()
  const list = page.locator('[data-world-panel="problems"]')
  await list.waitFor()
  await shot(page, 'problems-open')

  for (const kind of ['locked', 'waiting', 'stale', 'overloaded']) {
    const row = list.locator(`[data-kind="${kind}"]`).first()
    if ((await row.count()) === 0) continue
    await row.getByRole('button').click()
    await shot(page, `shown-${kind}`)
  }
  // The list scrolled to its end, when it is longer than the panel.
  const body = list.locator('[data-world-panel-body]')
  if (await body.evaluate((el) => el.scrollHeight > el.clientHeight)) {
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await shot(page, 'problems-scrolled')
  }
  await browser.close()
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
