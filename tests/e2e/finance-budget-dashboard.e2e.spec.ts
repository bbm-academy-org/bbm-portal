import { expect, test, type Locator, type Page } from '@playwright/test'

import { closePlatformDb } from '@/lib/platform/db/client'

import { bringRatesIfNone, removeInventedRates } from './support/cbr-rates'
import { signInThroughZitadel } from './support/zitadel-sign-in'

/**
 * Spec 584 (issue #586) — «Бюджет BBM» as a plain platform member (no finance
 * role reads it; EARS-701's link and refusal clauses stay on the #586 list):
 * the header (the verdict band, EARS-742; five figures, the net result over the waterline, the runway with
 * its glass; EARS-733/734, #704), the monthly chart and the breakdown render over the seeded budget, a breakdown line opens its operations, and the one-click reporting-currency switch (EARS-721) re-renders the
 * page in place (period and currency switches keep the scroll position) with the rate line of EARS-722 item 5 and the waterline's rate note
 * (EARS-713). Needs Bank of Russia rates: without them the approved requests in other
 * currencies are not counted and there is no verdict to read (EARS-746 item 2). A stand that
 * has none gets invented ones for the length of the run; nothing else is written.
 *
 * `PLATFORM_DATABASE_URL` has to name the database of the stand under test: the rates go there.
 * It WRITES, so no other case may run beside it:
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-budget-dashboard.e2e.spec.ts --workers=1
 */
const idpHost = process.env.E2E_IDP_HOST
const memberUsername = process.env.E2E_MEMBER_USERNAME
const memberPassword = process.env.E2E_MEMBER_PASSWORD
const shots = process.env.E2E_SHOTS_DIR

const ROUTE = '/p/finance/reports/budget'

async function shoot(page: Page, name: string) {
  if (!shots) return
  await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
}

/**
 * The target is on screen AND nothing covers its centre — the precondition for a click that
 * scrolls nothing. `toBeInViewport` alone misses a target under another element.
 */
async function expectClickableInPlace(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 })
  const hit = await target.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return top !== null && element.contains(top)
  })
  expect(hit, 'the switch is covered — the click would scroll').toBe(true)
}

/** The band with its amounts masked: what is left must not depend on the display currency. */
async function verdictWords(page: Page) {
  const band = page.getByTestId('budget-verdict')
  const text = (await band.innerText()).replace(/\u00a0/g, ' ')
  return {
    state: await band.getAttribute('data-verdict'),
    words: text.replace(/−?\d[\d ]* [₽$]/g, '#').replace(/\s+/g, ' '),
  }
}

/** The overlay's computed face and surface are those of a panel on the page under it. */
async function expectInPageLanguage(page: Page, overlay: Locator) {
  const look = (element: Element) => {
    const style = getComputedStyle(element)
    return { font: style.fontFamily, surface: style.backgroundColor }
  }
  // A panel of the page, read without a role: the open overlay hides the page from the tree.
  const panel = await page.locator('section:has(> div > #budget-monthly-title)').evaluate(look)
  expect(panel.font, 'the page itself is set in the language').not.toMatch(/^(-apple|system-ui)/)
  await expect.poll(() => overlay.evaluate(look)).toEqual(panel)
}

test.describe('budget dashboard (spec 584)', () => {
  test.skip(!memberUsername || !memberPassword, 'E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD unset')
  test.skip(!process.env.PLATFORM_DATABASE_URL, 'PLATFORM_DATABASE_URL is not set for this stand')

  test.beforeAll(() => bringRatesIfNone())
  test.afterAll(async () => {
    try {
      await removeInventedRates()
    } finally {
      await closePlatformDb()
    }
  })

  test('EARS-721: a plain member reads the dashboard and switches its reporting currency', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await signInThroughZitadel(
      page,
      ROUTE,
      { username: memberUsername!, password: memberPassword! },
      { idpHost },
    )
    await expect(page.getByRole('heading', { name: 'Бюджет BBM', level: 1 })).toBeVisible({
      timeout: 90_000,
    })
    // #702 — the header leads back to the Finance section
    await expect(page.getByTestId('budget-back')).toHaveAttribute('href', '/p/finance')
    await expect(page.getByTestId('budget-glass')).toBeVisible()
    await expect(page.getByTestId('budget-runway')).toBeVisible()
    // EARS-742 — the band opens the page: the state's word, one headline, the pace's basis
    const band = page.getByTestId('budget-verdict')
    await expect(band).toHaveAttribute('data-verdict', /^(red|amber|calm)$/)
    await expect(band.getByRole('heading', { level: 2 })).toHaveText(
      /^(Бюджет (теряет|зарабатывает|в нуле)|Убыток сокращается)/,
    )
    await expect(band).toContainText(/Темп — /)
    await expect(band).toContainText(/Что это исправит|Чего не хватает|Менять ничего не нужно/)
    const bandBox = (await band.boundingBox())!
    const firstRow = (await page.getByTestId('budget-money').boundingBox())!
    expect(bandBox.y + bandBox.height, 'the band stands above the first row').toBeLessThan(
      firstRow.y,
    )
    const inRoubles = await verdictWords(page)
    // EARS-733 — the five figures, in their order, and the net result under them
    const tiles = page.getByTestId('budget-money').locator(':scope > *')
    await expect(tiles).toHaveText([
      /^Инвестиции/,
      /^Доход/,
      /^Потрачено/,
      /^Долги участникам.*одобрено к оплате/,
      /^Деньги на счетах.*по себестоимости/,
    ])
    await expect(page.getByTestId('budget-net-result')).toContainText('Результат с начала бюджета')
    await expect(page.getByTestId('budget-runway')).toContainText('Уже одобрено к оплате')
    await expect(page.getByTestId('budget-runway')).toContainText('Свободно')
    // EARS-734 — the burn it divided by is a row, the other one is named under it
    await expect(page.getByTestId('budget-runway')).toContainText(
      /(Средний расход за|Расход за).*Свободный остаток делим на больший расход: .* или /s,
    )
    await expect(page.getByTestId('budget-monthly').locator('svg:visible')).toBeVisible()
    await expect(page.getByTestId('budget-waterline').locator('svg:visible')).toBeVisible()
    await expect(page.getByTestId('budget-method')).toContainText('точно, без пересчёта')
    await expect(page.getByTestId('budget-rate-line')).toHaveCount(0)
    await shoot(page, 'desktop-light-rub')

    // a breakdown line opens its operations
    await page.getByTestId('budget-breakdown-rows').getByRole('button').first().click()
    const sheet = page.getByRole('dialog')
    await expect(sheet).toBeVisible()
    // #702 — the operations table stays inside its sheet: no column runs off the edge
    await expect(sheet.locator('table tbody tr').first()).toBeVisible()
    await expect
      .poll(() =>
        sheet.evaluate((node) => {
          const table = node.querySelector('table')!.getBoundingClientRect()
          return table.right - node.getBoundingClientRect().right
        }),
      )
      .toBeLessThanOrEqual(0)
    // #728 — the portalled sheet keeps the language of the page that opened it: its face,
    // its panel surface (not the page's, not the stock white card) and, closed, the focus.
    await expectInPageLanguage(page, sheet)
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await expectInPageLanguage(page, sheet)
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(
      page.getByTestId('budget-breakdown-rows').getByRole('button').first(),
    ).toBeFocused()

    // EARS-721 — one click on the segmented switch travels in the URL and converts every tier,
    // the page staying where it was scrolled to
    const currencies = page.getByTestId('budget-currencies')
    const usd = currencies.getByRole('link', { name: /USD/ })
    // The conversion half always runs: a stand without a Bank of Russia USD rate renders USD
    // inert and fails here loudly instead of passing on the rouble half alone.
    await expect(
      usd,
      'USD is not a link on this stand — it has no Bank of Russia USD rate; sync the rates first',
    ).toBeVisible()
    // Scrolled off the top yet with the switch still clickable where it stands, so the click
    // itself scrolls nothing: Playwright scrolls a target into view when it is off screen OR
    // covered, and the #703 page head puts this switch at the very top of the page, so only a
    // small offset keeps it whole on screen.
    await page.evaluate(() => window.scrollTo(0, 12))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(12)
    await expectClickableInPlace(usd)
    await usd.click()
    await expect(page).toHaveURL(/currency=USD/)
    await expect(page.getByTestId('budget-rate-line')).toContainText('Суммы пересчитаны в USD')
    // owner, 2026-11-26: the method is said once, at the bottom, and no figure carries a caption
    await expect(page.getByTestId('budget-method')).toContainText(
      'по фактическому курсу каждой операции',
    )
    await expect(page.getByTestId('budget-glass')).not.toContainText('по курсу ЦБ')
    await expect(page.getByTestId('budget-money')).not.toContainText('по курсу ЦБ')
    await expect(page.getByTestId('budget-breakdown-rows')).not.toContainText('по курсу ЦБ')
    await expect(currencies.getByRole('link', { name: /USD/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(await page.evaluate(() => window.scrollY), 'a currency switch keeps the scroll').toBe(12)
    await expect(page.getByTestId('budget-spent')).toContainText('$')
    // EARS-746 — the state, the words and the dates are those of the budget's own currency
    expect(await verdictWords(page)).toEqual(inRoubles)
    await expect(page.getByTestId('budget-verdict')).not.toContainText('₽')
    await expect(
      page.getByTestId('budget-method').getByTestId('budget-waterline-note'),
    ).toContainText('−лимит пересчитан')
    await shoot(page, 'desktop-light-usd')

    // the period switch keeps the chosen currency and does not throw the page to the top
    const periods = page.getByTestId('budget-periods')
    // The header stands above the switch (#704): bring it to the middle of the screen, so a
    // jump to the top would show and the click itself scrolls nothing.
    await periods.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    const waterline = await page.getByTestId('budget-waterline').textContent()
    const verdict = await page.getByTestId('budget-verdict').innerText()
    await expectClickableInPlace(periods.getByRole('link', { name: 'Этот год' }))
    const before = await page.evaluate(() => window.scrollY)
    expect(before, 'the page is scrolled before the period switch').toBeGreaterThan(0)
    await periods.getByRole('link', { name: 'Этот год' }).click()
    await expect(page).toHaveURL(/period=year/)
    await expect(page).toHaveURL(/currency=USD/)
    await expect(periods.getByRole('link', { name: 'Этот год' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(await page.evaluate(() => window.scrollY), 'a period switch keeps the scroll').toBe(
      before,
    )
    // EARS-715 — the period moves the burn and the breakdown, never the band or the header's waterline
    expect(await page.getByTestId('budget-waterline').textContent()).toBe(waterline)
    expect(await page.getByTestId('budget-verdict').innerText()).toBe(verdict)
  })
})
