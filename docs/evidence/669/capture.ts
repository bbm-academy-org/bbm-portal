// The #669 stand capture (task-cycle stage 5): the stand world on path-maps#4's
// feat/roads-to-goals (PATH_MAPS_BRANCH), each road a plain path from its own
// capital exit. Credentials come from the environment, never from this file.
// Each shot is clipped to the right of the viewport, so the capital's crowd
// strip (people's name tags) stays out of the committed evidence.
// Usage: pnpm exec tsx docs/evidence/669/capture.ts <baseURL> <outDir>
import { chromium } from '@playwright/test'
import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'
const base = process.argv[2]
const out = process.argv[3]
;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, baseURL: base })
  await signInThroughZitadel(
    page,
    '/p/world',
    { username: process.env.E2E_MEMBER_USERNAME!, password: process.env.E2E_MEMBER_PASSWORD! },
    { idpHost: process.env.E2E_IDP_HOST },
  )
  await page.locator('[data-world-game] canvas').first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(4000)
  await page.screenshot({
    path: `${out}/stand-capital-exit.png`,
    clip: { x: 60, y: 0, width: 1380, height: 900 },
  })
  const box = (await page.locator('[data-world-game] canvas').first().boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(0, 400)
    await page.waitForTimeout(250)
  }
  await page.waitForTimeout(2500)
  await page.screenshot({
    path: `${out}/stand-roads-overview.png`,
    clip: { x: 480, y: 0, width: 960, height: 900 },
  })
  await browser.close()
})().catch((e) => {
  console.error(String(e).slice(0, 400))
  process.exit(1)
})
