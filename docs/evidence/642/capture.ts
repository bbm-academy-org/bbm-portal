/**
 * The #642 evidence capture — task-cycle stage 5 item 3.
 *
 * Drives the LIVE acceptance stand this session booted (`PORT=<n> pnpm dev`
 * against the branch database `platform_642`, `WORLD_FILE=worlds/stand.yaml`,
 * statuses from `pnpm platform:world:acceptance-seed`) and writes one 1440×900
 * frame per panel state, to be compared with `design-source/world/screens/`.
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/642/capture.ts <baseURL> <outDir> [state…]
 *   states: atlas card status-changed recipe person person-long keys conflict example
 * Every status this script changes is put back before it ends.
 */
import { mkdirSync } from 'node:fs'

import { chromium, type Locator, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? 'docs/evidence/642'
const only = new Set(process.argv.slice(4))
const want = (state: string) => only.size === 0 || only.has(state)
mkdirSync(outDir, { recursive: true })

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
}

const panel = (page: Page, kind: string) => page.locator(`[data-world-panel="${kind}"]`)

async function ready(page: Page) {
  await page
    .locator('[data-world-scene][data-ready="true"]')
    .waitFor({ state: 'attached', timeout: 60_000 })
}

async function closeAll(page: Page) {
  if ((await page.locator('[data-world-panel]').count()) > 0) await page.keyboard.press('Escape')
}

async function atlasRow(page: Page, section: string, name?: string): Promise<Locator> {
  await closeAll(page)
  await page.locator('[data-world-atlas]').click()
  const rows = panel(page, 'atlas')
    .locator('h3', { hasText: section })
    .locator('xpath=following-sibling::ul[1]')
    .locator('.wg-row')
  return name ? rows.filter({ hasText: name }).first() : rows.first()
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(700) // the camera's flight and the fonts
  await page.screenshot({ path: `${outDir}/${name}.png` })
  console.log(`  ${name}.png`)
}

/** The person with the most works, from the atlas. */
async function busiest(page: Page): Promise<string> {
  await atlasRow(page, 'Люди')
  const rows = panel(page, 'atlas')
    .locator('h3', { hasText: 'Люди' })
    .locator('xpath=following-sibling::ul[1]')
    .locator('.wg-row')
  let best = ''
  let most = -1
  for (const row of await rows.all()) {
    const n = Number(((await row.locator('em').textContent()) ?? '0').replace(/\D+/g, ''))
    if (n > most) {
      most = n
      best = ((await row.locator('b').textContent()) ?? '').trim()
    }
  }
  return best
}

async function main() {
  const browser = await chromium.launch()
  // `baseURL` on the context: `signInThroughZitadel` takes a RELATIVE path.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL })
  const page = await context.newPage()
  await signInThroughZitadel(page, '/p/world', credentials, {
    idpHost: process.env.E2E_IDP_HOST,
  })
  await ready(page)

  if (want('atlas')) {
    await atlasRow(page, 'Цели')
    await shot(page, 'atlas')
    // The longest list on the stand: scrolled to its end, header and footer stay.
    const body = panel(page, 'atlas').locator('[data-world-panel-body]')
    if (await body.evaluate((el) => el.scrollHeight > el.clientHeight)) {
      await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
      await shot(page, 'atlas-scrolled')
    }
  }
  if (want('recipe')) {
    await (await atlasRow(page, 'Цели')).click()
    await shot(page, 'recipe')
  }
  if (want('keys')) {
    await (await atlasRow(page, 'Препятствия')).click()
    await shot(page, 'obstacle-keys')
  }
  if (want('person') || want('person-long') || want('card') || want('conflict')) {
    const name = await busiest(page)
    await (await atlasRow(page, 'Люди', name)).click()
    if (want('person')) await shot(page, 'person')
    const body = panel(page, 'person').locator('[data-world-panel-body]')
    if (want('person-long')) {
      // The stand's longest list (6 works) fits 900 px; a 640 px tall window
      // makes the same panel scroll, so rule 6 (header and footer fixed, a
      // hairline under the header once scrolled) is shown on real data.
      await page.setViewportSize({ width: 1440, height: 640 })
      await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
      await shot(page, 'person-long-scrolled-1440x640')
      await body.evaluate((el) => el.scrollTo(0, 0))
      await page.setViewportSize({ width: 1440, height: 900 })
    }
    if (want('card') || want('conflict')) {
      await panel(page, 'person').locator('.wg-row').first().click()
      const card = panel(page, 'card')
      await shot(page, 'card')
      const before = (await card.locator('[data-world-status]').getAttribute('data-world-status'))!
      const next = before === 'in_progress' ? 'delivering' : 'in_progress'
      const label = (s: string) =>
        ({
          not_started: 'не начато',
          in_progress: 'в работе',
          delivering: 'несу результат',
          waiting: 'жду другую сторону',
          done: 'готово',
        })[s]!
      const title = (await card.getByRole('heading', { level: 2 }).textContent())!
      if (want('conflict')) {
        // A second window opens the same card before the first one changes it.
        const other = await context.newPage()
        await other.goto(`${baseURL}/p/world`)
        await ready(other)
        await (await atlasRow(other, 'Люди', name)).click()
        await panel(other, 'person').locator('.wg-row', { hasText: title }).first().click()
        await card.getByRole('radio', { name: label(next) }).click()
        await card.locator('[aria-busy="false"]').waitFor()
        await shot(page, 'card-status-changed')
        await panel(other, 'card').getByRole('radio', { name: 'жду другую сторону' }).click()
        await panel(other, 'card').locator('[data-world-refusal]').waitFor()
        await shot(other, 'conflict-refusal')
        await other.close()
      } else {
        await card.getByRole('radio', { name: label(next) }).click()
        await card.locator('[aria-busy="false"]').waitFor()
        await shot(page, 'card-status-changed')
      }
      await card.getByRole('radio', { name: label(before) }).click()
      await card.locator('[aria-busy="false"]').waitFor()
    }
  }
  if (want('example')) {
    // A stand started without the maps token shows the public example (EARS-809).
    await (await atlasRow(page, 'Люди')).click()
    await panel(page, 'person').locator('.wg-row').first().click()
    await shot(page, 'example-read-only-card')
  }
  await browser.close()
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
