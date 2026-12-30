import { expect, test, type Page } from '@playwright/test'

import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 736 §A (issue #737): the operations register, as a plain platform member.
 *
 * What no lower tier can say. The unit tier renders the screen in jsdom with a mocked
 * router and no layout; the integration tier reads the module with no screen. Only a
 * browser over a real ledger proves that a control, the address and the server's answer
 * agree after a reload, and that the open card stands beside the list on a wide window
 * and over it on a narrow one.
 *
 * Needs a stand with `AUTH_SECRET` (to mint the session) and the rows `pnpm dev:seed`
 * writes; asserts no amount and no name of theirs. Writes nothing.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-operations.e2e.spec.ts --workers=1
 */
const PATH = '/p/finance/operations'
const MEMBER = { email: 'e2e-member@bbm.academy', roles: ['platform-user'] }

const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)

const rows = (page: Page) => page.locator('[data-op]')
const totals = (page: Page) => page.getByRole('group', { name: 'Итоги' })
const list = (page: Page) => page.getByRole('region', { name: 'Список операций' })
/** The server has answered the last control: nothing is on its way. */
const settled = (page: Page) => expect(list(page)).toHaveAttribute('aria-busy', 'false')

test.describe('the operations register (spec 736 §A, #737)', () => {
  test('an anonymous visit is sent to sign in', async ({ page }) => {
    await page.goto(PATH, { waitUntil: 'domcontentloaded' })
    const url = new URL(page.url())
    expect(url.pathname).not.toBe(PATH)
    expect(url.searchParams.get('callbackUrl') ?? url.href).toContain(PATH)
  })

  test.describe('a plain member', () => {
    test.skip(!ready, 'AUTH_SECRET or PLATFORM_DATABASE_URL is not set for this stand')

    test.beforeEach(async ({ context, baseURL }) => {
      test.setTimeout(120_000)
      await signInAsPlatformMember(context, baseURL as string, MEMBER)
    })

    test('EARS-901/905/908: comes from the navigation, narrows the list, and the address holds the view', async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width: 2560, height: 1440 })
      await page.goto('/p/finance')
      await page.getByRole('link', { name: 'Операции', exact: true }).click()
      await expect(page.getByRole('heading', { level: 1, name: 'Операции' })).toBeVisible()
      await settled(page)
      const all = await totals(page).innerText()

      await page.getByRole('button', { name: /^Счёт/ }).click()
      // By name: another spec may leave an account with no operations first in the list.
      await page.getByRole('option', { name: 'Основной банк' }).click()
      await expect(page).toHaveURL(/[?&]account=\d+/)
      await settled(page)
      await expect(totals(page)).toContainText('движение')
      const narrowed = await totals(page).innerText()
      expect(narrowed).not.toBe(all)

      const shown = await rows(page).count()
      await page.reload()
      await expect(totals(page)).toBeVisible()
      expect(await totals(page).innerText()).toBe(narrowed)
      const copied = await context.newPage()
      await copied.goto(page.url())
      await expect(rows(copied)).toHaveCount(shown)
    })

    test('EARS-915/919: regroups at once beside an open card, and the totals stay', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 2560, height: 1440 })
      await page.goto(PATH)
      await settled(page)
      const before = await totals(page).innerText()

      await rows(page).first().click()
      const card = page.getByRole('complementary', { name: 'Карточка операции' })
      await expect(card.getByText('Провёл')).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const [beside, under] = [await card.boundingBox(), await list(page).boundingBox()]
      expect(beside!.x, 'the card covers the list').toBeGreaterThanOrEqual(under!.x + under!.width)
      const open = new URL(page.url()).searchParams.get('op')

      for (const [name, group] of [
        ['по статьям', 'article'],
        ['нет', 'none'],
      ] as const) {
        await page.getByRole('tab', { name, exact: true }).click()
        await expect(page).toHaveURL(new RegExp(`group=${group}`))
        await settled(page)
        expect(await totals(page).innerText()).toBe(before)
        expect(new URL(page.url()).searchParams.get('op')).toBe(open)
      }
    })

    test('EARS-902: the narrowest lists with every column still show the last one whole', async ({
      page,
    }) => {
      await page.goto(PATH)
      for (const width of [1820, 1920, 2560]) {
        await page.setViewportSize({ width, height: 1000 })
        await expect(page.getByRole('columnheader', { name: 'Источник' }).first()).toBeVisible()
        const cut = await rows(page)
          .first()
          .evaluate((row) => {
            const table = row.closest('table')!
            return table.offsetWidth - table.parentElement!.clientWidth
          })
        expect(cut, `the table is cut at ${width}`).toBeLessThanOrEqual(0)
      }
    })

    test('EARS-919: on a narrow window the card opens over the list and gives the focus back', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(PATH)
      await settled(page)
      const first = rows(page).first()
      const id = await first.getAttribute('data-op')
      await first.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('dialog').getByText('Провёл')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page).not.toHaveURL(/[?&]op=/)
      await expect(page.locator(`[data-op="${id}"]`)).toBeFocused()
    })

    for (const [width, height, cell] of [
      [1440, 900, 2],
      [390, 844, 6],
    ] as const) {
      test(`EARS-919: at ${width} a card opened by the row outside its name gives the focus back`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height })
        await page.goto(PATH)
        await settled(page)
        const name = rows(page).first()
        const id = await name.getAttribute('data-op')
        await page.locator(`tr:has([data-op="${id}"]) td`).nth(cell).click()
        await expect(page.getByRole('dialog').getByText('Провёл')).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(page).not.toHaveURL(/[?&]op=/)
        await expect(page.locator(`[data-op="${id}"]`)).toBeFocused()
      })
    }

    test('EARS-916: the table of a later group names its columns and takes no room for it', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 2560, height: 1440 })
      await page.goto(PATH)
      await settled(page)
      const tables = list(page).getByRole('table')
      const later = tables.nth(1)
      for (const name of ['Кому / от кого', 'Назначение', 'Сумма', 'Источник']) {
        await expect(later.getByRole('columnheader', { name, exact: true })).toHaveCount(1)
      }
      expect((await later.locator('thead').boundingBox())?.height ?? 0).toBeLessThanOrEqual(1)
      // Its columns still stand under the visible heads of the first table.
      const edges = (index: number) =>
        tables
          .nth(index)
          .locator('tbody tr')
          .first()
          .locator('td')
          .evaluateAll((cells) => cells.map((one) => Math.round(one.getBoundingClientRect().x)))
      expect(await edges(1)).toEqual(await edges(0))
    })

    test('EARS-908/914: a filter that names nothing is named and shows no rows', async ({
      page,
    }) => {
      await page.goto(`${PATH}?account=999999`)
      await expect(page.getByRole('status')).toContainText('Фильтр «Счёт»: такого значения нет')
      await expect(rows(page)).toHaveCount(0)
      await page.getByRole('button', { name: 'Убрать «Счёт»' }).click()
      await expect(rows(page).first()).toBeVisible()
    })
  })
})
