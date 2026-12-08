/**
 * The #699 stand capture — acceptance scenario 10 of spec 633 (EARS-824, 872)
 * after placement became stable inside a region: only the edited objects
 * change; the town hall, the castle and the people stay. A copy of
 * `docs/evidence/645/capture.ts` that also frames the capital before the edit.
 *
 * Drives the LIVE stand this session booted on the public example world
 * (`PATH_MAPS_GITHUB_TOKEN=` empty, so the shared maps repo's stand file is
 * never touched) and edits that example ON DISK, restoring it at the end:
 * first the «before» world (a pinned shed and a barn in the capital), then
 * scenario 10's edit (`tests/unit/fixtures/world-scenario-10.ts`) — a goal in a
 * region at `cell: [0, -1]` on a new road behind a fortress, the barn removed,
 * the shed moved — each followed by «Перечитать мир», never a page reload.
 * Frames are taken while the diff plays, and the frame rate during it is
 * measured.
 *
 * Credentials come from the environment and are never written here
 * (`E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD`, `.claude/rules/dev-env.md`).
 *
 * Usage: pnpm exec tsx docs/evidence/699/capture.ts <baseURL> <outDir>
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { scenario10After, scenario10Before } from '../../../tests/unit/fixtures/world-scenario-10'
import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? '.playwright-mcp/699'
mkdirSync(outDir, { recursive: true })
const EXAMPLE_PATH = 'content/world/example.yaml'
const DRAG = Number(process.env.CAPTURE_DRAG ?? 560)

const credentials = {
  username: process.env.E2E_MEMBER_USERNAME ?? '',
  password: process.env.E2E_MEMBER_PASSWORD ?? '',
}
if (!credentials.username || !credentials.password) {
  throw new Error('set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD for the capture run')
}

const scene = (page: Page) => page.locator('[data-world-scene]')
const builds = async (page: Page) => Number((await scene(page).getAttribute('data-builds')) ?? 0)

/** Write the world, press «Перечитать мир», and wait for the scene's next build. */
async function reread(page: Page, world: string) {
  const before = await builds(page)
  writeFileSync(EXAMPLE_PATH, world, 'utf8')
  await page.locator('[data-world-reread]').click()
  await page.waitForFunction(
    (n) => Number(document.querySelector('[data-world-scene]')?.getAttribute('data-builds')) > n,
    before,
    { timeout: 60_000 },
  )
}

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
  const original = readFileSync(EXAMPLE_PATH, 'utf8')
  const example = original.replace(/\r\n/g, '\n')
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL })
    const page = await context.newPage()
    await signInThroughZitadel(page, '/p/world', credentials, {
      idpHost: process.env.E2E_IDP_HOST,
    })
    await page
      .locator('[data-world-scene][data-ready="true"]')
      .waitFor({ state: 'attached', timeout: 60_000 })
    // A reload would drop this marker.
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }))

    await reread(page, scenario10Before(example))
    await page.waitForTimeout(3000)
    // Zoom out and drag the map down, so the land north of the capital is in view.
    const box = (await scene(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    for (let i = 0; i < 5; i += 1) {
      await page.mouse.wheel(0, 240)
      await page.waitForTimeout(120)
    }
    await page.mouse.move(box.x + box.width / 2, box.y + 200)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + 200 + DRAG, { steps: 12 })
    await page.mouse.up()
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${outDir}/0-before.png` })
    const idle = await fps(page, 1800)

    await reread(page, scenario10After(example))
    // As fast as the browser shoots: each frame itself takes a few hundred ms.
    for (const i of [1, 2, 3]) await page.screenshot({ path: `${outDir}/${i}-playing.png` })
    await page.waitForTimeout(2500)
    await page.screenshot({ path: `${outDir}/4-after.png` })
    console.log(`data-diff: ${await scene(page).getAttribute('data-diff')}`)

    // The frame rate while a diff plays, without screenshots stalling it: back and forth once more.
    await reread(page, scenario10Before(example))
    const back = await fps(page, 1800)
    await page.waitForTimeout(2500)
    await reread(page, scenario10After(example))
    const forth = await fps(page, 1800)
    console.log(
      `fps idle ${idle.toFixed(1)}; while the diff played: ${back.toFixed(1)} / ${forth.toFixed(1)}`,
    )
    // The capital, where the barn fades and the shed walks: drag back, and play the edit once more.
    await page.waitForTimeout(2500)
    await page.mouse.move(box.x + box.width / 2, box.y + 200 + DRAG)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + 200, { steps: 12 })
    await page.mouse.up()
    await reread(page, scenario10Before(example))
    await page.waitForTimeout(3000)
    await page.screenshot({ path: `${outDir}/5-capital-before.png` })
    await reread(page, scenario10After(example))
    console.log(`data-diff (capital pass): ${await scene(page).getAttribute('data-diff')}`)
    await page.screenshot({ path: `${outDir}/5-capital-playing.png` })
    await page.waitForTimeout(3000)
    await page.screenshot({ path: `${outDir}/6-capital-after.png` })

    const same = await page.evaluate(() => (window as { __sameDocument?: boolean }).__sameDocument)
    console.log(`same document, no reload: ${same === true}`)
  } finally {
    writeFileSync(EXAMPLE_PATH, original, 'utf8')
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
