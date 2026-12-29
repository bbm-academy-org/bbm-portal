import { expect, test, type Page, type Response } from '@playwright/test'
import { sql } from 'drizzle-orm'

import { financeReferenceUi } from '@/app/(platform)/p/(workspace)/admin/finance/reference-config'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import { signInThroughZitadel } from './support/zitadel-sign-in'

/**
 * Finance F1b in the browser (spec 338, issue #357): the money of the stand, its totals, and the
 * references an administrator keeps.
 *
 * Needs the rows `pnpm dev:seed` writes. `PLATFORM_DATABASE_URL` has to name the database of the
 * stand under test: EARS-317/325 compares the page with the postings kept there.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-f1b.e2e.spec.ts --workers=1
 */
const idpHost = process.env.E2E_IDP_HOST
const adminUsername = process.env.E2E_ADMIN_USERNAME
const adminPassword = process.env.E2E_ADMIN_PASSWORD
const memberUsername = process.env.E2E_MEMBER_USERNAME
const memberPassword = process.env.E2E_MEMBER_PASSWORD

const FINANCE = '/p/finance'
const CABINET = '/p/admin'
const API_ROOT = '/api/p/finance/admin'
const CURRENCIES = '/p/admin/finance/currencies'
const ACCOUNTS = '/p/admin/finance/accounts'
const PROJECTS = '/p/admin/finance/projects'
const PRODUCTS = '/p/admin/finance/products'
const PURPOSES = '/p/admin/finance/purposes'
const CATEGORIES = '/p/admin/finance/categories'

const CURRENCIES_API = `${API_ROOT}/currencies`
const ACCOUNTS_API = `${API_ROOT}/accounts`
const PROJECTS_API = `${API_ROOT}/projects`

const adminCredentials = { username: adminUsername!, password: adminPassword! }
const memberCredentials = { username: memberUsername!, password: memberPassword! }

function successful(path: string, method: string) {
  return (response: Response) =>
    new URL(response.url()).pathname === path &&
    response.request().method() === method &&
    response.status() === 200
}

async function signIn(page: Page, target: string, credentials: typeof adminCredentials) {
  await signInThroughZitadel(page, target, credentials, { idpHost })
}

type Reference = keyof typeof financeReferenceUi

/** The cabinet's one answer to a save: a toast in the table's own words, naming the record (#479). */
async function expectSaved(page: Page, act: 'created' | 'saved', table: Reference, name: string) {
  const toast = page.locator('[data-sonner-toast]')
  await expect(toast).toContainText(financeReferenceUi[table][act])
  await expect(toast).toContainText(name)
}

async function saveCreated(page: Page, table: Reference, name: string) {
  const response = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === `${API_ROOT}/${table}` &&
      candidate.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  expect((await response).status()).toBe(200)
  await expectSaved(page, 'created', table, name)
}

/** «Деньги сейчас» on the overview: one table row per money account, then «Итого» (#703). */
const accountTable = (page: Page) => page.getByRole('table', { name: 'Счета' })
const accountRow = (page: Page, name: string) =>
  accountTable(page).getByRole('row', { name, exact: true })
const totalRow = (page: Page) => accountTable(page).getByRole('row', { name: /^Итого/ })

type Currency = 'RUB' | 'USD' | 'THB'
const SIGN: Record<Currency, string> = { RUB: '₽', USD: '$', THB: 'THB' }

/** Half away from zero, once (spec 338 EARS-325). */
const divided = (numerator: bigint, denominator: bigint) =>
  (2n * numerator + denominator) / (2n * denominator)

/** «1 897 750₽» as a cell's text reads: whole units, the symbol set apart by a margin. */
const shown = (minor: bigint, currency: Currency) =>
  `${String(divided(minor, 100n)).replace(/\B(?=(\d{3})+$)/g, ' ')}${SIGN[currency]}`

/**
 * What the money accounts of THIS stand hold: the sum of their postings (EARS-317). `scenario` is
 * the part of the five operations of spec 338 scenario 2; the seed adds rouble operations of its
 * own to «Основной банк».
 */
async function moneyOnStand() {
  const { rows } = await getPlatformDb().execute<{
    name: string
    currency: string
    balance: string
    scenario: string
  }>(sql`
    select a.name, a.currency, coalesce(sum(p.amount), 0)::text as balance,
           coalesce(sum(p.amount) filter (where o.source_ref like 'acceptance-seed:%'), 0)::text
             as scenario
      from core.finance_account a
      left join core.finance_posting p on p.account_id = a.id
      left join core.finance_operation o on o.id = p.operation_id
     where a.kind in ('bank', 'card', 'crypto', 'cash') and not a.is_system
     group by a.id
  `)
  const accounts = rows.map((row) => ({ ...row, balance: BigInt(row.balance) }))
  const held = (currency: Currency) =>
    accounts
      .filter((account) => account.currency === currency)
      .reduce((sum, { balance }) => sum + balance, 0n)
  return { accounts, RUB: held('RUB'), USD: held('USD'), THB: held('THB') }
}

/**
 * The totals by hand, from the pools spec 338 states for scenario 2: 9 500,00 USD at a cost of
 * 600 000,00 RUB, and 140 000,00 THB at a cost of 4 000,00 USD. Every currency's aggregate is
 * converted on its own and rounded once. Only the conversions of that scenario make these pools,
 * so the stand must carry them and no other.
 */
async function totalsOnStand({ RUB, USD, THB }: Record<Currency, bigint>) {
  const { rows } = await getPlatformDb().execute(sql`
    select from_currency || '>' || to_currency || ' ' || rate as step
      from core.finance_conversion_step order by operation_id, step_no
  `)
  expect(
    rows.map(({ step }) => step),
    'the stand carries conversions other than those of scenario 2: the pools below do not hold',
  ).toEqual(['RUB>USD 60', 'USD>THB 35', 'USD>RUB 65', 'RUB>USD 80'])
  const [usd, itsRub, thb, itsUsd] = [950_000n, 60_000_000n, 14_000_000n, 400_000n]
  return {
    RUB: RUB + divided(USD * itsRub, usd) + divided(THB * itsUsd * itsRub, thb * usd),
    USD: divided(RUB * usd, itsRub) + USD + divided(THB * itsUsd, thb),
    THB: divided(RUB * usd * thb, itsRub * itsUsd) + divided(USD * thb, itsUsd) + THB,
  }
}

async function expectThemedFinanceCanvas(page: Page) {
  // #703: the finance subtree is in the /p visual language (option A shell)
  const canvas = page.locator('[data-bbm-ui][data-bbm-language]')
  const heading = canvas.getByRole('heading', { name: 'Финансы', level: 1 })
  const card = canvas.getByRole('region', { name: 'Деньги сейчас' })
  await expect(canvas).toBeVisible()
  await expect(card).toBeVisible()

  const headingStyle = await heading.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      contentGutter: element.getBoundingClientRect().left,
    }
  })
  const cardRadius = await card.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).borderTopLeftRadius),
  )

  expect(headingStyle.fontFamily).not.toMatch(/times new roman|^serif$/i)
  expect(headingStyle.fontSize).toBe('20px')
  expect(headingStyle.contentGutter).toBeGreaterThanOrEqual(16)
  expect(cardRadius).toBeGreaterThan(0)
}

test.describe('finance F1b browser acceptance (#357, spec 338 EARS-324..326)', () => {
  test.describe.configure({ mode: 'serial' })
  test.setTimeout(120_000)
  test.afterAll(() => closePlatformDb())

  test('EARS-462: anonymous finance cabinet API access is a bare 403', async ({ request }) => {
    const response = await request.get(CURRENCIES_API, { maxRedirects: 0 })
    expect(response.status()).toBe(403)
    expect(await response.text()).toBe('')
  })

  test('EARS-325/330: a member sees balances but cannot read or write finance references', async ({
    page,
  }) => {
    test.skip(
      !memberUsername || !memberPassword,
      'set E2E_MEMBER_USERNAME / E2E_MEMBER_PASSWORD (without platform-admin) to run',
    )

    await signIn(page, FINANCE, memberCredentials)
    await expect(page.getByRole('heading', { name: 'Финансы', level: 1 })).toBeVisible()
    await expect(page.getByText('Деньги сейчас', { exact: true })).toBeVisible()
    await expectThemedFinanceCanvas(page)

    const read = await page.context().request.get(CURRENCIES_API, { maxRedirects: 0 })
    expect(read.status()).toBe(403)
    expect(await read.text()).toBe('')

    const write = await page.context().request.post(CURRENCIES_API, {
      maxRedirects: 0,
      data: { code: 'DENY', name: 'Недоступная валюта', precision: 2 },
    })
    expect(write.status()).toBe(403)
    expect(await write.text()).toBe('')
  })

  test('EARS-324/409: the admin cabinet derives the Finance group and all six resources', async ({
    page,
  }) => {
    test.skip(
      !adminUsername || !adminPassword,
      'set E2E_ADMIN_USERNAME / E2E_ADMIN_PASSWORD (holding platform-admin) to run',
    )

    await signIn(page, CABINET, adminCredentials)
    const navigation = page.getByRole('navigation', { name: 'Разделы админки' })
    await expect(navigation.getByText('Финансы', { exact: true })).toBeVisible()
    for (const resource of [
      'Валюты',
      'Счета',
      'Проекты',
      'Продукты',
      'Назначения расходов',
      'Статьи расходов',
    ]) {
      await expect(navigation.getByRole('link', { name: resource, exact: true })).toBeVisible()
    }
  })

  test('EARS-317/325: representative money has exact switchable RUB, USD and THB totals', async ({
    page,
  }) => {
    test.skip(
      !adminUsername || !adminPassword,
      'set E2E_ADMIN_USERNAME / E2E_ADMIN_PASSWORD (holding platform-admin) to run',
    )
    test.skip(!process.env.PLATFORM_DATABASE_URL, 'PLATFORM_DATABASE_URL is not set for this stand')

    await signIn(page, FINANCE, adminCredentials)
    const money = await moneyOnStand()
    const totals = await totalsOnStand(money)
    const bank = money.accounts.find(({ name }) => name === 'Основной банк')!
    expect(BigInt(bank.scenario), 'the scenario leaves 910 000,00 ₽ in the bank').toBe(91_000_000n)
    const expectNativeBalances = async () => {
      for (const [name, amount] of [
        ['Основной банк', shown(bank.balance, 'RUB')],
        ['Наличные RUB', '500 000₽'],
        ['Корпоративная карта', '5 500$'],
        ['Карта THB', '140 000THB'],
      ] as const) {
        await expect(accountRow(page, name).getByRole('cell').nth(1)).toHaveText(amount)
      }
    }
    const total = totalRow(page).getByRole('cell').nth(2)

    await expectNativeBalances()
    await expect(total).toHaveText(shown(totals.RUB, 'RUB'))
    await expect(page.getByRole('region', { name: 'Деньги сейчас' })).toContainText(
      'По фактическим курсам операций',
    )

    for (const currency of ['USD', 'THB'] as const) {
      await page.getByRole('combobox', { name: 'Валюта итога' }).click()
      await page.getByRole('option', { name: new RegExp(currency) }).click()
      await expect(page).toHaveURL(new RegExp(`/p/finance\\?currency=${currency}$`))
      await expect(total).toHaveText(shown(totals[currency], currency))
      // The switch converts the total alone: every account stays in its own money.
      await expectNativeBalances()
    }

    for (const [path, rows] of [
      [PROJECTS, ['Doctor School', 'BBM Academy']],
      [PRODUCTS, ['Курс «Основы нутрициологии»', 'Клуб BBM']],
      [PURPOSES, ['Продажи курса', 'Партнёрская программа', 'Операционные расходы']],
      [CATEGORIES, ['Маркетинг', 'Комиссии', 'Операционные расходы']],
    ] as const) {
      await page.goto(path)
      for (const row of rows) await expect(page.getByText(row, { exact: true })).toBeVisible()
    }
  })

  test('EARS-301/472: admin creates the accepted reference chain through the actual UI', async ({
    page,
  }) => {
    test.skip(
      !adminUsername || !adminPassword,
      'set E2E_ADMIN_USERNAME / E2E_ADMIN_PASSWORD (holding platform-admin) to run',
    )

    const stamp = `${Date.now()}${test.info().parallelIndex}`
    const currencyCode = `T${stamp}`
    const currencyName = `E2E валюта ${stamp}`
    const accountName = `E2E счёт ${currencyCode}`
    const projectName = `E2E проект ${stamp}`
    const productName = `E2E продукт ${stamp}`
    const purposeName = `E2E назначение ${stamp}`

    await signIn(page, CATEGORIES, adminCredentials)
    await expect(page.getByText('Маркетинг', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Добавить статью расходов' })).toBeVisible()

    await page.goto(CURRENCIES)
    await page.getByRole('button', { name: 'Добавить валюту' }).click()
    await page.getByLabel('Код').fill(currencyCode)
    await page.getByLabel('Название').fill(currencyName)
    await page.getByLabel('Точность').fill('2')
    await saveCreated(page, 'currencies', currencyName)

    await page.goto(ACCOUNTS)
    await page.getByRole('button', { name: 'Добавить счёт' }).click()
    await page.getByLabel('Название').fill(accountName)
    await page.getByLabel('Тип').click()
    await page.getByRole('option', { name: 'Банк', exact: true }).click()
    await page.getByLabel('Валюта').click()
    await page
      .getByRole('option', { name: `${currencyCode} — ${currencyName}`, exact: true })
      .click()
    await saveCreated(page, 'accounts', accountName)

    await page.goto(PROJECTS)
    await page.getByRole('button', { name: 'Добавить проект' }).click()
    await page.getByLabel('Название').fill(projectName)
    await saveCreated(page, 'projects', projectName)

    await page.goto(PRODUCTS)
    await page.getByRole('button', { name: 'Добавить продукт' }).click()
    await page.getByLabel('Название').fill(productName)
    await page.getByLabel('Проект').click()
    await page.getByRole('option', { name: projectName, exact: true }).click()
    await saveCreated(page, 'products', productName)

    await page.goto(PURPOSES)
    await page.getByRole('button', { name: 'Добавить назначение' }).click()
    await page.getByLabel('Название').fill(purposeName)
    await page.getByLabel('Статья расходов').click()
    await page.getByRole('option', { name: 'Операционные расходы', exact: true }).click()
    await page.getByLabel('Привязка продукта').click()
    await page.getByRole('option', { name: 'Обязательна', exact: true }).click()
    await saveCreated(page, 'purposes', purposeName)

    await page.goto(FINANCE)
    await expectThemedFinanceCanvas(page)
    // The new account holds exactly nothing, in its own currency and in the total's.
    const balanceCells = accountRow(page, accountName).getByRole('cell')
    await expect(balanceCells.nth(0)).toHaveText(accountName)
    await expect(balanceCells.nth(1)).toHaveText(new RegExp(`^0\\s*${currencyCode}$`))
    await expect(balanceCells.nth(2)).toHaveText(/^0\s*₽$/)

    await page.goto(CURRENCIES)
    const deleteResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `${CURRENCIES_API}/${currencyCode}` &&
        response.request().method() === 'DELETE' &&
        response.status() === 409,
    )
    await page.getByRole('button', { name: `Удалить ${currencyName}` }).click()
    await deleteResponse
    const currencyRefusal = page
      .locator('main [data-slot="alert"]:visible')
      .filter({ hasText: 'нельзя удалить' })
    await expect(currencyRefusal).toContainText('нельзя удалить')
    await expect(currencyRefusal).toContainText('выводят из обращения')

    await page.goto(PROJECTS)
    const fundRow = page.getByRole('row').filter({ hasText: 'Фонд BBM' })
    await expect(fundRow).toBeVisible()
    await expect(fundRow.getByRole('button', { name: 'Архивировать Фонд BBM' })).toHaveCount(0)
    const projectList = await page.context().request.get(PROJECTS_API)
    expect(projectList.status()).toBe(200)
    const projectBody = (await projectList.json()) as {
      data: { id: number; name: string; isFund: boolean }[]
    }
    const fund = projectBody.data.find((project) => project.isFund)
    expect(fund, 'fresh finance DB carries its one seeded Fund row').toBeDefined()
    const retireFund = await page.context().request.patch(`${PROJECTS_API}/${fund!.id}`, {
      data: { retire: true },
    })
    expect(retireFund.status()).toBe(409)
    const retireFundBody = (await retireFund.json()) as { error: { message: string } }
    expect(retireFundBody.error.message).toContain('фонд BBM')
    expect(retireFundBody.error.message).toContain('нельзя')

    await page.goto(ACCOUNTS)
    const originalRow = page.getByRole('row').filter({ hasText: accountName })
    await expect(originalRow).toContainText('Банк')
    await expect(originalRow).toContainText(currencyCode)
    // The record's name is the one way into its card (#479).
    await originalRow.getByRole('button', { name: accountName, exact: true }).click()
    const renamedAccount = `${accountName} — переименован`
    await page.getByLabel('Название').fill(renamedAccount)
    const renameResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.startsWith(`${ACCOUNTS_API}/`) &&
        response.request().method() === 'PATCH' &&
        response.status() === 200,
    )
    await page.getByRole('button', { name: 'Сохранить изменения' }).click()
    await renameResponse
    await expectSaved(page, 'saved', 'accounts', renamedAccount)

    await page.goto(ACCOUNTS)
    const renamedRow = page.getByRole('row').filter({ hasText: renamedAccount })
    await expect(renamedRow).toContainText('Банк')
    await expect(renamedRow).toContainText(currencyCode)
  })
})
