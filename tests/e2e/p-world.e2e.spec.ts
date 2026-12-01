import { expect, test } from '@playwright/test'

import { signInThroughZitadel } from './support/zitadel-sign-in'

/**
 * The game world page `/p/world`, end to end (spec 633 slice 6a, #640).
 *
 * What no lower tier can say: that the real `/p` layout split serves the world
 * with no portal chrome while a workspace page keeps its bar (spec 311 EARS-425
 * carve-out), that a signed-out visitor never reaches the world (EARS-802), and
 * that the Phaser scene really mounts and its camera answers a drag and the
 * wheel in a desktop browser (EARS-833).
 *
 *   1. anonymous — runs on ANY stand;
 *   2. member — needs `E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD` (the dev
 *      IdP's `bbm-member`), skipped without them (`.claude/rules/dev-env.md`).
 *
 * Read-only: nothing here writes to the stand or to the database.
 */

const idpHost = process.env.E2E_IDP_HOST
const memberUsername = process.env.E2E_MEMBER_USERNAME
const memberPassword = process.env.E2E_MEMBER_PASSWORD

const WORLD = '/p/world'

test.describe('the game world page (spec 633 slice 6a)', () => {
  test('EARS-802: a signed-out visitor is sent to sign-in and never sees the world', async ({
    page,
  }) => {
    await page.goto(WORLD, { waitUntil: 'domcontentloaded' })
    expect(new URL(page.url()).pathname).not.toBe(WORLD)
    await expect(page.locator('[data-world-game]')).toHaveCount(0)
  })

  test.describe('signed in', () => {
    test.skip(
      !memberUsername || !memberPassword,
      'set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD to run',
    )
    test.use({ viewport: { width: 1440, height: 900 } })

    test.beforeEach(async ({ page }) => {
      await signInThroughZitadel(
        page,
        WORLD,
        { username: memberUsername!, password: memberPassword! },
        { idpHost },
      )
    })

    test('EARS-801/425: the world opens full screen with the game bar and no portal chrome', async ({
      page,
    }) => {
      await expect(page.locator('[data-world-hud]')).toBeVisible()
      await expect(page.locator('[data-top-bar]')).toHaveCount(0)
      await expect(page.locator('[data-world-back]')).toHaveAttribute('href', '/p')
      // A workspace page keeps the shared bar (EARS-425 for every page but the world).
      await page.goto('/p/hours')
      await expect(page.locator('[data-top-bar]')).toHaveCount(1)
    })

    test('EARS-833: dragging pans and the wheel zooms the scene', async ({ page }) => {
      const scene = page.locator('[data-world-scene]')
      await expect(scene).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
      const read = async (name: string) => Number(await scene.getAttribute(name))

      const x0 = await read('data-scroll-x')
      await page.mouse.move(700, 500)
      await page.mouse.down()
      await page.mouse.move(500, 450, { steps: 8 })
      await page.mouse.up()
      expect(await read('data-scroll-x')).toBeGreaterThan(x0)

      const z0 = await read('data-zoom')
      await page.mouse.move(700, 500)
      await page.mouse.wheel(0, -400)
      await expect.poll(() => read('data-zoom')).toBeGreaterThan(z0)
    })
  })
})
