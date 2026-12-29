import { expect, test, type Locator, type Page } from '@playwright/test'

import { signInThroughZitadel } from './support/zitadel-sign-in'

/**
 * The game world's panels, end to end (spec 633 slice 6c, #642).
 *
 * What no lower tier can say: that a click on the Phaser canvas opens the
 * object's panel (EARS-860/849/845), that the atlas, the cards and the recipe
 * work from the keyboard alone (EARS-868/870), that a status change reaches
 * the scene without a reload (EARS-862/863), that a second window's change is
 * refused naming who and when (EARS-865), and that an open page picks up a
 * change made elsewhere by itself (EARS-871).
 *
 * Needs `E2E_MEMBER_USERNAME` / `E2E_MEMBER_PASSWORD` (the dev IdP's
 * `bbm-member`) and a stand that shows a real world file — the acceptance stand
 * (`worlds/stand.yaml`, `pnpm platform:world:acceptance-seed`). WRITES statuses
 * to that stand's DB; every test puts back the status it changed.
 */

const idpHost = process.env.E2E_IDP_HOST
const memberUsername = process.env.E2E_MEMBER_USERNAME
const memberPassword = process.env.E2E_MEMBER_PASSWORD

const WORLD = '/p/world'
/** Where the camera puts an opened object: the middle of the free area left of the panel. */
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

const panel = (page: Page, kind: string) => page.locator(`[data-world-panel="${kind}"]`)

/** Opens the atlas with the keyboard and an entry of a section by its position. */
async function atlasEntry(page: Page, section: 'Цели' | 'Препятствия' | 'Люди', index = 0) {
  await page.locator('[data-world-atlas]').focus()
  await page.keyboard.press('Enter')
  const atlas = panel(page, 'atlas')
  await expect(atlas).toBeVisible()
  return atlas
    .locator('h3', { hasText: section })
    .locator('xpath=following-sibling::ul[1]')
    .getByRole('button')
    .nth(index)
}

/** The first work card reachable from the atlas's people, by keyboard. */
async function openSomeCard(page: Page): Promise<{ card: Locator; title: string }> {
  const entry = await atlasEntry(page, 'Люди')
  await entry.focus()
  await page.keyboard.press('Enter')
  const person = panel(page, 'person')
  await expect(person).toBeVisible()
  const row = person.locator('.wg-row').first()
  const title = (await row.locator('b').textContent()) ?? ''
  await row.focus()
  await page.keyboard.press('Enter')
  const card = panel(page, 'card')
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(title)
  return { card, title }
}

async function currentStatus(card: Locator): Promise<string> {
  return (await card.locator('[data-world-status]').getAttribute('data-world-status')) ?? ''
}

async function pickStatus(card: Locator, label: string) {
  await card.getByRole('radio', { name: label }).click()
  await expect(card.locator('[role="radiogroup"]')).toHaveAttribute('aria-busy', 'false')
}

const LABELS: Record<string, string> = {
  not_started: 'не начато',
  in_progress: 'в работе',
  delivering: 'несу результат',
  waiting: 'жду другую сторону',
  done: 'готово',
}
const otherThan = (status: string) => (status === 'in_progress' ? 'delivering' : 'in_progress')

test.describe('the game world panels (spec 633 slice 6c)', () => {
  test.skip(
    !memberUsername || !memberPassword,
    'set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD to run',
  )
  test.use({ viewport: { width: 1440, height: 900 } })
  test.describe.configure({ mode: 'serial' })

  test('EARS-868/870: the atlas, a recipe and a card are operated by keyboard alone', async ({
    page,
  }) => {
    await openWorld(page)
    const goal = await atlasEntry(page, 'Цели')
    await goal.focus()
    await page.keyboard.press('Enter')
    const recipe = panel(page, 'recipe')
    await expect(recipe).toBeVisible()
    await expect(recipe.locator('[data-world-recipe-count]')).toHaveText(/\d+ из \d+/)
    // Tab from the recipe's title into its first slot, open its card.
    const slot = recipe.locator('.wg-slotbtn').first()
    const slotTitle = (await slot.locator('b').textContent()) ?? ''
    await slot.focus()
    await page.keyboard.press('Enter')
    const card = panel(page, 'card')
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(slotTitle)
    await expect(card.getByRole('radio')).toHaveCount(5)
    // Escape closes and hands the focus back to «Атлас».
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-world-panel]')).toHaveCount(0)
    await expect(page.locator('[data-world-atlas]')).toBeFocused()
  })

  test('EARS-868 (#720): a work nobody does is reached from the atlas, under its place; the camera flies to it', async ({
    page,
  }) => {
    await openWorld(page)
    await skipOnExampleWorld(page)
    const scene = page.locator('[data-world-scene]')
    await page.locator('[data-world-atlas]').focus()
    await page.keyboard.press('Enter')
    const atlas = panel(page, 'atlas')
    await expect(atlas.getByRole('heading', { level: 3, name: 'Места' })).toBeVisible()
    const entry = atlas.locator('.wg-place').first().getByRole('button').first()
    const title = (await entry.locator('b').textContent()) ?? ''
    const before = await scene.getAttribute('data-scroll-x')
    await entry.focus()
    await page.keyboard.press('Enter')
    const card = panel(page, 'card')
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(title)
    await expect(scene).toHaveAttribute('data-focus', /^work:/)
    // The camera moved to the work's chair or place.
    await expect.poll(() => scene.getAttribute('data-scroll-x')).not.toBe(before)
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-world-panel]')).toHaveCount(0)
  })

  test('EARS-860/849/845: clicking a character, an obstacle or a goal in the scene opens its panel', async ({
    page,
  }) => {
    await openWorld(page)
    await skipOnExampleWorld(page)
    const scene = page.locator('[data-world-scene]')
    for (const [section, kind] of [
      ['Люди', 'person'],
      ['Препятствия', 'keys'],
      ['Цели', 'recipe'],
    ] as const) {
      // The atlas flies the camera to the object; close, then click it on the canvas.
      const entry = await atlasEntry(page, section)
      const name = ((await entry.locator('b').textContent()) ?? '').trim()
      await entry.click()
      await expect(panel(page, kind)).toBeVisible()
      await expect(scene).toHaveAttribute('data-focus', /.+/)
      await page.waitForTimeout(600) // the camera's flight
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-world-panel]')).toHaveCount(0)
      await page.mouse.click(FREE_CENTRE.x, FREE_CENTRE.y)
      await expect(panel(page, kind).getByRole('heading', { level: 2 })).toHaveText(name)
      await page.keyboard.press('Escape')
    }
  })

  test('EARS-861/862/863: a new status is saved and reaches the scene without a reload', async ({
    page,
  }) => {
    await openWorld(page)
    await skipOnExampleWorld(page)
    const scene = page.locator('[data-world-scene]')
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true))
    const { card } = await openSomeCard(page)
    const before = await currentStatus(card)
    const builds = Number(await scene.getAttribute('data-builds'))
    const next = otherThan(before)

    await pickStatus(card, LABELS[next])
    await expect(card.locator('[data-world-status]')).toHaveAttribute('data-world-status', next)
    await expect(card.locator('[data-world-last-change]')).not.toHaveText('ещё никто')
    await expect(card.locator('[data-world-refusal]')).toHaveCount(0)
    // The scene was repainted with the saved status, in the same document.
    await expect
      .poll(async () => Number(await scene.getAttribute('data-builds')))
      .toBeGreaterThan(builds)
    expect(
      await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
    ).toBe(true)

    // EARS-866: picking the current status again saves nothing — no refusal, same
    // status, the same version and last change, and the scene is not repainted.
    const picker = card.locator('[data-world-status]')
    const version = await picker.getAttribute('data-world-version')
    expect(Number(version)).toBeGreaterThan(0)
    const lastChange = await card.locator('[data-world-last-change]').textContent()
    const buildsAfterSave = Number(await scene.getAttribute('data-builds'))
    await pickStatus(card, LABELS[next])
    await expect(card.locator('[data-world-refusal]')).toHaveCount(0)
    await expect(card.locator('[data-world-status]')).toHaveAttribute('data-world-status', next)
    await expect(picker).toHaveAttribute('data-world-version', version ?? '')
    await expect(card.locator('[data-world-last-change]')).toHaveText(lastChange ?? '')
    await page.waitForTimeout(1500) // room for a refresh/repaint that must not come
    expect(Number(await scene.getAttribute('data-builds'))).toBe(buildsAfterSave)

    await pickStatus(card, LABELS[before])
    await expect(card.locator('[data-world-status]')).toHaveAttribute('data-world-status', before)
  })

  test('EARS-865: the second window is refused, naming who changed it and when, with the current status', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const first = await context.newPage()
    await openWorld(first)
    await skipOnExampleWorld(first)
    const second = await context.newPage()
    await second.goto(WORLD)
    await expect(second.locator('[data-world-scene]')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    })
    const a = await openSomeCard(first)
    const b = await openSomeCard(second)
    expect(b.title).toBe(a.title)
    const before = await currentStatus(a.card)
    const next = otherThan(before)

    await pickStatus(a.card, LABELS[next])
    await expect(a.card.locator('[data-world-status]')).toHaveAttribute('data-world-status', next)

    // The second window still holds the old version: its change is refused.
    await pickStatus(b.card, LABELS.waiting)
    const refusal = b.card.locator('[data-world-refusal]')
    await expect(refusal).toContainText('Статус уже изменил(а)')
    await expect(refusal).toContainText(`сейчас «${LABELS[next]}»`)
    await expect(refusal).toContainText(/\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/)
    await expect(b.card.locator('[data-world-status]')).toHaveAttribute('data-world-status', next)

    await pickStatus(a.card, LABELS[before])
    await context.close()
  })

  test('EARS-871: an open page picks up a status changed elsewhere, by itself', async ({
    browser,
  }) => {
    test.setTimeout(120_000)
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const watcher = await context.newPage()
    await openWorld(watcher)
    await skipOnExampleWorld(watcher)
    const writer = await context.newPage()
    await writer.goto(WORLD)
    await expect(writer.locator('[data-world-scene]')).toHaveAttribute('data-ready', 'true', {
      timeout: 30_000,
    })
    const w = await openSomeCard(watcher)
    const before = await currentStatus(w.card)
    const next = otherThan(before)
    const changer = await openSomeCard(writer)
    await pickStatus(changer.card, LABELS[next])

    // No click, no reload in the watcher: the 30 s check brings the change in.
    await expect(w.card.locator('[data-world-status]')).toHaveAttribute('data-world-status', next, {
      timeout: 45_000,
    })

    // Returning to the tab checks at once.
    await pickStatus(changer.card, LABELS[before])
    await watcher.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect(w.card.locator('[data-world-status]')).toHaveAttribute(
      'data-world-status',
      before,
      { timeout: 10_000 },
    )
    await context.close()
  })
})
