import { expect, test, type Page } from '@playwright/test'

import { signInThroughZitadel } from './support/zitadel-sign-in'

/**
 * The problems list and its fly-to, end to end (spec 633 slice 6d, #643).
 *
 * What no lower tier can say: that «Что мешает» opens the list and its number
 * matches the rows (EARS-881), that «Показать» moves the Phaser camera so the
 * problem's object sits in the free area left of the panel and lights it
 * (EARS-882), and that the whole list works from the keyboard alone, the focus
 * staying on the pressed row (EARS-870).
 *
 * Needs `E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD` (the dev IdP's
 * `bbm-member`) and the acceptance stand (`worlds/stand.yaml`,
 * `pnpm platform:world:acceptance-seed`), whose statuses carry problems of
 * every kind. Read-only: nothing is written.
 */

const idpHost = process.env.E2E_IDP_HOST
const memberUsername = process.env.E2E_MEMBER_USERNAME
const memberPassword = process.env.E2E_MEMBER_PASSWORD

const WORLD = '/p/world'
/** Where the camera puts a shown object: the middle of the free area left of the panel. */
const FREE_CENTRE = { x: (1440 - 464) / 2, y: 900 * 0.52 }

async function openWorld(page: Page) {
  await signInThroughZitadel(
    page,
    WORLD,
    { username: memberUsername!, password: memberPassword! },
    { idpHost },
  )
  await expect(page.locator('[data-world-scene]')).toHaveAttribute('data-ready', 'true', {
    timeout: 30_000,
  })
}

/**
 * The example's statuses are neither read nor saved (EARS-869), so on it no work starts, no
 * obstacle leaves the fog and there is no problem to list.
 */
async function skipOnExampleWorld(page: Page) {
  const example = await page.locator('[data-world-notice="example"]').isVisible()
  test.skip(example, '«Пример, не рабочий мир»: the stand has no world with statuses (#812)')
}

const camera = async (page: Page) => {
  const scene = page.locator('[data-world-scene]')
  return `${await scene.getAttribute('data-scroll-x')},${await scene.getAttribute('data-scroll-y')}`
}

test.describe('the problems list (spec 633 slice 6d)', () => {
  test.skip(
    !memberUsername || !memberPassword,
    'set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD to run',
  )
  test.use({ viewport: { width: 1440, height: 900 } })

  test('EARS-881/870: «Что мешает» opens the list by keyboard; its number is the rows', async ({
    page,
  }) => {
    await openWorld(page)
    await skipOnExampleWorld(page)
    const button = page.locator('[data-world-problems]')
    const count = Number(await button.locator('.wg-count').textContent())
    expect(count).toBeGreaterThan(0)
    await button.focus()
    await page.keyboard.press('Enter')
    const list = page.locator('[data-world-panel="problems"]')
    await expect(list).toBeVisible()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(list.locator('[data-world-problem]')).toHaveCount(count)
    // The stand seeds these kinds (acceptance scenario 6); its gate's key is
    // not started (scenario 1), so a closed obstacle is not among them.
    for (const kind of ['waiting', 'stale', 'overloaded']) {
      await expect(list.locator(`[data-kind="${kind}"]`).first()).toBeVisible()
    }
    // The title has the focus; Tab goes on to «Закрыть», then the first «Показать».
    await expect(list.getByRole('heading', { level: 2 })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(list.getByRole('button', { name: 'Закрыть' })).toBeFocused()
    await page.keyboard.press('Tab')
    const first = list.locator('[data-world-problem]').first().getByRole('button')
    await expect(first).toBeFocused()
    const before = await camera(page)
    await page.keyboard.press('Enter')
    await expect(first).toHaveAttribute('aria-pressed', 'true')
    await expect(first).toHaveText('Показываю')
    await expect(first).toBeFocused()
    await expect.poll(() => camera(page)).not.toBe(before)
    // Tab to the next row and show it: the pressed state moves with it.
    await page.keyboard.press('Tab')
    const second = list.locator('[data-world-problem]').nth(1).getByRole('button')
    await expect(second).toBeFocused()
    await page.keyboard.press('Space')
    await expect(second).toHaveAttribute('aria-pressed', 'true')
    await expect(first).toHaveAttribute('aria-pressed', 'false')
    // Escape closes and hands the focus back to «Что мешает».
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-world-panel]')).toHaveCount(0)
    await expect(button).toBeFocused()
  })

  test('EARS-882: «Показать» flies the camera to the problem’s object and lights it', async ({
    page,
  }) => {
    await openWorld(page)
    await skipOnExampleWorld(page)
    const scene = page.locator('[data-world-scene]')
    // A sleeper (stale shown work) and a buried person (overloaded): objects
    // that open their own panel when clicked on the canvas.
    for (const kind of ['stale', 'overloaded']) {
      await page.locator('[data-world-problems]').click()
      const list = page.locator('[data-world-panel="problems"]')
      const row = list.locator(`[data-kind="${kind}"][data-target^="person:"]`).first()
      const target = (await row.getAttribute('data-target'))!
      await row.getByRole('button').click()
      // The lit object is the problem's (the scene dims the rest around it).
      await expect(scene).toHaveAttribute('data-focus', target)
      await page.waitForTimeout(600) // the camera's flight
      // The list stays open while the camera shows the place.
      await expect(list).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-world-panel]')).toHaveCount(0)
      // The object now sits in the free area left of the panel: a click there opens it.
      await page.mouse.click(FREE_CENTRE.x, FREE_CENTRE.y)
      await expect(page.locator('[data-world-panel="person"]')).toBeVisible()
      await page.keyboard.press('Escape')
    }
  })
})
