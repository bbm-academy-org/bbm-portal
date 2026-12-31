import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { listWaitingOperations, retireReferenceRow, type FinanceActor } from '@/lib/finance'
import { closePlatformDb } from '@/lib/platform/db/client'

import {
  APPROVER,
  BOTH,
  ENTRY,
  freshCorner,
  LEDGER_NEEDS,
  ledgerReady,
  MEMBER,
  PDF,
  type Corner,
} from './support/finance-ledger'
import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 736 §B/§C (issue #389) through the screen: acceptance scenarios 5, 6, 7, 10…14 and
 * 17, and what each role is offered.
 *
 * What no lower tier can say. The integration tier proves the rules on a real database and
 * the unit tier draws the form with no server behind it; only here does a person's typing
 * reach the ledger through the form, the address and the module, and only a browser can be
 * asked whether its way back, a link and a reload lose what was typed.
 *
 * Every test has a project, accounts and a currency of its own (`support/finance-ledger.ts`),
 * so the amounts asserted are exact. It WRITES operations that stay: a branch database only.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-operation-entry.e2e.spec.ts --workers=1
 */
const PATH = '/p/finance/operations'
const API = '/p/finance/api/operations'

/** Every space is one, and none before the sign of the rouble, which the page sets apart by style. */
/** A sign is set apart by a margin, and so is a code with no digit in it; one with a digit, by a space. */
const plain = (text: string | null) =>
  (text ?? '')
    .replace(/\s+/g, ' ')
    .replace(/ (?=₽|X[0-9A-F]{4}\b)/g, '')
    .trim()
const list = (page: Page) => page.getByRole('region', { name: 'Список операций' })
const card = (page: Page) => page.getByRole('complementary', { name: 'Карточка операции' })
const newForm = (page: Page) => page.getByRole('complementary', { name: 'Новая операция' })
const correcting = (page: Page) => page.getByRole('complementary', { name: 'Исправление операции' })
const waiting = (page: Page) => page.getByRole('region', { name: 'Ждут проведения' })
const settled = (page: Page) => expect(list(page)).toHaveAttribute('aria-busy', 'false')
const says = (where: Locator, words: string) =>
  expect.poll(async () => plain(await where.first().innerText()), words).toContain(plain(words))
const opOf = (page: Page) => Number(new URL(page.url()).searchParams.get('op'))

async function as(context: BrowserContext, baseURL: string | undefined, actor: FinanceActor) {
  await signInAsPlatformMember(context, baseURL as string, {
    email: actor.email,
    roles: [...actor.roles],
  })
}

/** One choice of the form: opened by its label, searched, picked. */
async function pick(form: Locator, label: string, name: string) {
  const page = form.page()
  await form.getByRole('combobox', { name: label, exact: true }).click()
  const choice = page.getByRole('dialog', { name: 'Выберите' })
  await choice.getByRole('combobox').fill(name)
  await choice.getByRole('option').filter({ hasText: name }).first().click()
  await expect(choice).toHaveCount(0)
  await expect(form.getByRole('combobox', { name: label, exact: true })).toContainText(name)
}
const fill = (form: Locator, label: string, value: string) =>
  form.getByRole('textbox', { name: label, exact: true }).fill(value)
const setDate = (form: Locator, iso: string) => form.getByLabel('Дата денег').fill(iso)
const attach = (form: Locator, name = 'чек.pdf') =>
  form
    .getByLabel(/^Документ/)
    .first()
    .setInputFiles({ name, mimeType: 'application/pdf', buffer: PDF })

/** The money of one account, as the register says it: with no period it is the balance. */
async function movementOf(page: Page, accountId: number): Promise<string> {
  const url = page.url()
  await page.goto(`${PATH}?account=${accountId}`)
  const text = plain(await page.getByRole('group', { name: 'Итоги' }).innerText())
  await page.goto(url)
  return /движение ([−+]?[\d ,]+)/.exec(text)?.[1]?.trim() ?? ''
}
const month = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

async function openCard(page: Page, corner: Corner, operation: number) {
  await page.goto(`${PATH}?project=${corner.project.id}&op=${operation}`)
  await expect(card(page)).toBeVisible()
}
async function correctIt(page: Page, change: (form: Locator) => Promise<void>, reason: string) {
  await card(page).getByRole('button', { name: 'Исправить', exact: true }).click()
  const form = correcting(page)
  await expect(form.getByLabel('Причина исправления')).toBeVisible()
  await change(form)
  await form.getByLabel('Причина исправления').fill(reason)
  await form.getByRole('button', { name: 'Исправить', exact: true }).click()
}
/** The replacement's card, once the address has left the form. */
async function corrected(page: Page, from: number): Promise<number> {
  await expect(correcting(page)).toHaveCount(0)
  await expect.poll(() => opOf(page)).toBeGreaterThan(from)
  await expect(card(page)).toBeVisible()
  return opOf(page)
}
async function cancelIt(page: Page, reason: string): Promise<Locator> {
  await card(page).getByRole('button', { name: 'Сторнировать' }).click()
  const dialog = page.getByRole('alertdialog')
  await dialog.getByLabel('Причина').fill(reason)
  await dialog.getByRole('button', { name: 'Сторнировать', exact: true }).click()
  return dialog
}
const cancelled = async (page: Page) => {
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(card(page).getByText('сторнирована', { exact: true })).toBeVisible()
}

test.use({ viewport: { width: 2560, height: 1440 }, actionTimeout: 15_000 })

test.describe('entering and correcting an operation (spec 736 §B/§C, #389)', () => {
  test.skip(!ledgerReady, LEDGER_NEEDS)

  let corner: Corner
  test.beforeEach(async ({ context, baseURL }) => {
    test.setTimeout(120_000)
    corner = await freshCorner()
    await as(context, baseURL, BOTH)
  })
  test.afterAll(() => closePlatformDb())

  test('EARS-921/922/924/925/927/928/931: scenario 5: an expense, posted, waiting, and entered again', async ({
    page,
  }) => {
    await corner.fill()
    await corner.buy('2026-12-01', 9_000_000n, 100_000n)
    const at = `${PATH}?project=${corner.project.id}`
    await page.goto(at)
    await page.getByRole('button', { name: 'Новая операция' }).click()
    await expect(page).toHaveURL(/[?&]new=expense/)
    const form = newForm(page)
    const expense = async () => {
      await fill(form, 'Сумма', '100')
      await pick(form, 'Кому', corner.vendor.name)
      await pick(form, 'Назначение', corner.hosting.name)
      await pick(form, 'Проект', corner.project.name)
      await pick(form, 'Счёт', corner.foreign.name)
      // The sum typed keeps its currency until the person says it is the account's.
      await expect(form.getByRole('textbox', { name: 'Списано со счёта' })).toBeVisible()
      await form.getByRole('combobox', { name: 'Валюта документа' }).click()
      await page.getByRole('option', { name: corner.code }).click()
      await expect(form.getByRole('textbox', { name: 'Списано со счёта' })).toHaveCount(0)
      // Chosen by hand beside the sum, it says what the number is in (EARS-932).
      await expect(form.getByText(/^Было /)).toHaveCount(0)
      await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('100')
      await setDate(form, '2026-12-10')
    }
    await expense()
    await attach(form)
    await form.getByRole('button', { name: 'Провести', exact: true }).click()

    await expect(card(page)).toBeVisible()
    await says(card(page), `−100 ${corner.code}`)
    await says(card(page), corner.vendor.name)
    await expect(card(page).getByText('чек.pdf')).toBeVisible()
    const first = opOf(page)
    await expect(list(page).locator(`[data-op="${first}"]`)).toBeVisible()
    await settled(page)
    const before = plain(await page.getByRole('group', { name: 'Итоги' }).innerText())

    // The same again, with no receipt: the first one is shown, and it asks.
    await page.getByRole('button', { name: 'Новая операция' }).click()
    await expense()
    // By the keys from inside the sum: the number written back takes no question away.
    await form.getByRole('textbox', { name: 'Сумма' }).press('Control+Enter')
    const question = form.getByRole('alertdialog', { name: 'Похожая операция уже есть' })
    await expect(question.getByRole('link', { name: `Операция № ${first}` })).toBeVisible()
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('100')
    await question.getByRole('button', { name: 'Это другая, сохранить' }).click()

    await expect(page).toHaveURL(/[?&]view=waiting/)
    const row = waiting(page).getByRole('row').filter({ hasText: corner.vendor.name })
    await expect(row).toHaveCount(1)
    await expect(row.getByText('документа', { exact: true })).toBeVisible()
    await page.goto(at)
    await settled(page)
    expect(plain(await page.getByRole('group', { name: 'Итоги' }).innerText())).toBe(before)

    // Its document comes, and it is posted from the list.
    await page.getByRole('button', { name: /^Ждут проведения/ }).click()
    await row.getByRole('button', { name: /^Приложить документ/ }).click()
    const attaching = page.getByRole('alertdialog', { name: 'Приложить документ' })
    await attaching
      .getByLabel(/^Документ/)
      .setInputFiles({ name: 'счёт.pdf', mimeType: 'application/pdf', buffer: PDF })
    await attaching.getByRole('combobox', { name: 'Вид документа счёт.pdf' }).click()
    await page.getByRole('option', { name: 'Счёт', exact: true }).click()
    await attaching.getByRole('button', { name: 'Приложить', exact: true }).click()
    await expect(attaching).toHaveCount(0)
    await says(row.getByRole('list', { name: 'Документы' }), 'счёт.pdf')
    await says(row.getByRole('list', { name: 'Документы' }), 'Счёт')
    await row.getByRole('button', { name: /^Провести/ }).click()
    await expect(row).toHaveCount(0)
    await page.goto(at)
    await says(page.getByRole('group', { name: 'Итоги' }), '2 операции')
  })

  test('EARS-927/931: a double click creates one, and a refusal keeps what was typed at its field', async ({
    page,
  }) => {
    await corner.fill()
    await page.goto(`${PATH}?project=${corner.project.id}&new=expense`)
    const form = newForm(page)
    await form.getByRole('button', { name: 'Сохранить', exact: true }).click()
    for (const words of [
      'Укажите сумму.',
      'Укажите назначение расхода.',
      'Укажите проект.',
      'Укажите счёт компании',
    ]) {
      await expect(form.getByText(words)).toBeVisible()
    }
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toBeFocused()

    // A bill in the corner's currency paid in roubles: the module asks what was charged.
    await fill(form, 'Сумма', '1 250,50')
    await pick(form, 'Кому', corner.vendor.name)
    await pick(form, 'Назначение', corner.hosting.name)
    await pick(form, 'Проект', corner.project.name)
    await form.getByRole('combobox', { name: 'Валюта документа' }).click()
    await page.getByRole('option', { name: corner.code }).click()
    await pick(form, 'Счёт', corner.rub.name)
    await attach(form)
    await form.getByRole('button', { name: 'Провести', exact: true }).click()
    const charged = form.getByRole('textbox', { name: 'Списано со счёта' })
    await expect(charged).toHaveAttribute('aria-invalid', 'true')
    await expect(charged).toBeFocused()
    await expect(form.getByText('По курсу сумма не вычисляется')).toBeVisible()
    await expect(form.getByRole('textbox', { name: 'Сумма по документу' })).toHaveValue('1 250,50')
    await expect(form.getByText('чек.pdf')).toBeVisible()

    await charged.fill('90 000')
    await form.getByRole('button', { name: 'Провести', exact: true }).dblclick()
    await expect(card(page)).toBeVisible()
    await settled(page)
    await expect(list(page).locator('[data-op]')).toHaveCount(1)
    await says(list(page).locator('tbody tr'), `по документу 1 250,50 ${corner.code}`)
  })

  test('EARS-922/926/956/959: scenario 6: every other kind, and what is not entered here', async ({
    page,
  }) => {
    await corner.fill()
    const paid = await corner.paidRequest('2026-12-05', 50_000n)
    await page.goto(`${PATH}?project=${corner.project.id}&new=expense`)
    const form = newForm(page)
    await expect(form.getByRole('tab')).toHaveText(['Расход', 'Доход', 'Перевод', 'Обмен', 'Взнос'])
    await says(form, 'Расход, который сотрудник оплатил сам, и оплата заявки — на странице заявок')
    await expect(form.getByRole('link', { name: 'странице заявок' })).toHaveAttribute(
      'href',
      '/p/finance/requests',
    )
    const enter = async (kind: string, body: () => Promise<void>): Promise<void> => {
      await page.goto(`${PATH}?new=expense`)
      await form.getByRole('tab', { name: kind }).click()
      await body()
      await setDate(form, '2026-12-10')
      await attach(form)
      await form.getByRole('button', { name: 'Провести', exact: true }).click()
      await expect(card(page)).toBeVisible()
    }

    await enter('Доход', async () => {
      await expect(form.getByRole('combobox', { name: 'Назначение' })).toHaveCount(0)
      await fill(form, 'Сумма', '700')
      await pick(form, 'От кого', corner.vendor.name)
      await pick(form, 'Проект', corner.project.name)
      await pick(form, 'Счёт', corner.rub.name)
    })
    await says(card(page), '+700 ₽')

    await enter('Перевод', async () => {
      await expect(form.getByRole('combobox', { name: 'Проект' })).toHaveCount(0)
      await pick(form, 'Откуда', corner.rub.name)
      await pick(form, 'Куда', corner.rub2.name)
      await fill(form, 'Сумма', '300')
      await form.getByRole('button', { name: 'Комиссия' }).click()
      await fill(form, 'Комиссия банка', '15')
    })
    await says(card(page), `${corner.rub.name} → ${corner.rub2.name}`)
    await says(card(page), 'Комиссия 15 ₽')

    await enter('Обмен', async () => {
      await pick(form, 'Откуда', corner.rub.name)
      await pick(form, 'Куда', corner.foreign.name)
      await fill(form, 'Списано', '8190')
      await fill(form, 'Зачислено', '100')
      await expect(form.getByText('Курс по этим суммам: 81,9 ₽')).toBeVisible()
    })
    await says(card(page), `8 190 ₽ → 100 ${corner.code}`)

    await enter('Взнос', async () => {
      await fill(form, 'Сумма', '5000')
      await pick(form, 'Кто внёс', corner.debtor.name)
      await pick(form, 'Счёт', corner.rub2.name)
    })
    await says(card(page), corner.debtor.name)
    expect(await corner.balance(corner.rub2.id)).toBe(530_000n)

    await openCard(page, corner, paid)
    await expect(
      card(page).getByText(
        'Оплату заявки и возврат сотруднику пока нельзя ни исправить, ни сторнировать: такого действия в портале нет.',
      ),
    ).toBeVisible()
    for (const name of ['Исправить', 'Сторнировать']) {
      await expect(card(page).getByRole('button', { name })).toHaveCount(0)
    }
    // `correct` of such an operation opens its card instead of the form (EARS-908).
    await page.goto(`${PATH}?correct=${paid}`)
    await expect(card(page)).toBeVisible()
    await expect(correcting(page)).toHaveCount(0)
  })

  test('EARS-945/946/947/949: scenario 7: only the article of an old foreign payment', async ({
    page,
  }) => {
    await corner.fill()
    await corner.buy('2026-03-01', 900_000n, 10_000n)
    const old = await corner.spendForeign('2026-03-10', 1_000n)
    await corner.spendForeign('2026-03-10', 2_000n)
    await corner.spendForeign('2026-04-02', 500n)
    await corner.sell('2026-04-20', 1_000n, 100_000n)
    await openCard(page, corner, old)
    const total = async () =>
      plain(
        await page.getByRole('group', { name: 'Итоги' }).locator('[data-sum]').first().innerText(),
      )
    const before = [await total(), await movementOf(page, corner.foreign.id)]
    const line = (article: string) =>
      page.getByRole('region', { name: 'Статьи' }).getByRole('button', { name: article })
    await says(line(corner.hosting.article), '3 150')

    await correctIt(page, (form) => pick(form, 'Назначение', corner.banner.name), 'не та статья')
    const fixed = await corrected(page, old)
    await settled(page)
    await says(line(corner.hosting.article), '2 250')
    await says(line(corner.banner.article), '900')
    expect([await total(), await movementOf(page, corner.foreign.id)]).toEqual(before)

    // Three linked rows, told in both directions.
    const history = card(page).getByRole('listitem')
    await says(card(page), 'История исправлений')
    await says(card(page), `№ ${old}, первая запись, исправлена операцией № ${fixed}`)
    await says(card(page), `№ ${fixed - 1}, сторно операции № ${old}`)
    await says(card(page), `№ ${fixed}, введена вместо № ${old} — эта запись`)
    await expect(history.getByText('Причина: не та статья')).toHaveCount(1)
    await card(page)
      .getByRole('button', { name: `№ ${old}, первая запись` })
      .click()
    await expect.poll(() => opOf(page)).toBe(old)
    await says(card(page), corner.hosting.name)
    await expect(card(page).getByRole('button', { name: 'Исправить' })).toHaveCount(0)
  })

  test('EARS-941/942/944/947/949: scenario 10: a slip in the amount and a duplicate', async ({
    page,
  }) => {
    await corner.fill()
    const slip = await corner.spend('2026-03-12', 100_000n)
    const twin = await corner.spend('2026-03-20', 4_000n)
    await corner.spend('2026-06-05', 7_000n)
    await openCard(page, corner, slip)
    const spent = (name: string) => month(page, name).locator('[data-sum="expenses"]').first()
    await says(spent('Март 2026'), '−1 040 ₽')
    const june = plain(await spent('Июнь 2026').innerText())
    const balance = await corner.balance(corner.rub.id)

    // With no reason it is refused at the reason, and nothing typed is lost.
    await card(page).getByRole('button', { name: 'Исправить', exact: true }).click()
    const form = correcting(page)
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('1 000')
    await fill(form, 'Сумма', '100')
    await setDate(form, '2026-03-15')
    await form.getByRole('button', { name: 'Исправить', exact: true }).click()
    await expect(form.getByText('Укажите причину')).toBeVisible()
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('100')
    await form.getByLabel('Причина исправления').fill('лишний ноль')
    await form.getByRole('button', { name: 'Исправить', exact: true }).click()
    const right = await corrected(page, slip)

    await settled(page)
    for (const id of [slip, right - 1, right]) {
      await expect(month(page, 'Март 2026').locator(`[data-op="${id}"]`)).toBeVisible()
    }
    await says(spent('Март 2026'), '−140 ₽')
    await says(spent('Июнь 2026'), june)
    expect(await corner.balance(corner.rub.id)).toBe(balance + 90_000n)

    await card(page).getByRole('button', { name: 'Закрыть карточку' }).click()
    await list(page).locator(`[data-op="${twin}"]`).click()
    await cancelIt(page, 'введена дважды')
    await cancelled(page)
    await says(card(page), 'Запись закрыта после сторно')
    await says(card(page), 'Причина: введена дважды')
    await settled(page)
    await says(spent('Март 2026'), '−100 ₽')
  })

  test('EARS-947/948: scenario 11: an exchange and a spend on one day', async ({ page }) => {
    await corner.fill()
    const bought = await corner.buy('2026-03-10', 900_000n, 10_000n)
    const spent = await corner.spendForeign('2026-03-10', 5_000n)
    await openCard(page, corner, spent)
    await says(card(page), 'в рублях 4 500 ₽')

    await openCard(page, corner, bought)
    await correctIt(page, (form) => fill(form, 'Списано', '9500'), 'не та сумма')
    const right = await corrected(page, bought)
    await openCard(page, corner, spent)
    await says(card(page), 'в рублях 4 750 ₽')

    // To less than was spent: refused in full, with the way out and the way to the spend.
    await openCard(page, corner, right)
    await correctIt(page, (form) => fill(form, 'Зачислено', '40'), 'меньше')
    const refusal = correcting(page).getByRole('alert')
    await says(refusal, `Операция № ${spent} от 10.03.2026 осталась бы без денег`)
    await says(refusal, 'Сначала исправьте или сторнируйте её либо введите недостающий обмен')
    await expect(correcting(page).getByRole('textbox', { name: 'Зачислено' })).toHaveValue('40')
    await refusal.getByRole('button', { name: `Открыть операцию № ${spent}` }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Закрыть без сохранения' })
      .click()
    await expect.poll(() => opOf(page)).toBe(spent)

    await openCard(page, corner, right)
    const dialog = await cancelIt(page, 'не было')
    await says(dialog.getByRole('alert'), `Операция № ${spent}`)
    await expect(dialog.getByLabel('Причина')).toHaveValue('не было')
    await dialog.getByRole('button', { name: 'Не сторнировать' }).click()
    await expect(card(page).getByText('сторнирована', { exact: true })).toHaveCount(0)

    const twin = await corner.buy('2026-03-10', 950_000n, 10_000n)
    await openCard(page, corner, twin)
    await cancelIt(page, 'введён дважды')
    await cancelled(page)
  })

  test('EARS-948: scenario 12: a debt repaid before this wave', async ({ page }) => {
    await corner.fill()
    const one = await corner.debt('2026-03-05', 10_000n)
    const repaid = await corner.repay('2026-03-20', 10_000n)
    await openCard(page, corner, one.operation)
    const dialog = await cancelIt(page, 'не было')
    await says(
      dialog.getByRole('alert'),
      `Этот долг уже возмещён сотруднику, операция № ${repaid.operation}`,
    )
    await says(dialog.getByRole('alert'), 'пока нельзя ни исправить, ни сторнировать')
    await dialog.getByRole('button', { name: 'Не сторнировать' }).click()

    const second = await corner.debt('2026-03-06', 10_000n)
    await openCard(page, corner, second.operation)
    await cancelIt(page, 'введён дважды')
    await cancelled(page)

    // Named by its repayment, a debt is held whatever else the member is owed.
    const named = await corner.debt('2026-04-05', 10_000n)
    await corner.repay('2026-04-20', 10_000n, named.item)
    await corner.debt('2026-04-06', 10_000n)
    await openCard(page, corner, named.operation)
    await says((await cancelIt(page, 'не было')).getByRole('alert'), 'Этот долг уже возмещён')
  })

  test('EARS-903/904/948: scenario 13: the date of a foreign payment', async ({ page }) => {
    await corner.fill()
    const bill = (day: string) =>
      corner.spend(day, 1_000n, {
        currency: corner.code,
        paidAmount: 90_000n,
        paidCurrency: 'RUB',
      })
    const twin = await bill('2026-03-09')
    let last = await bill('2026-03-12')
    for (const [to, later] of [
      ['2026-03-10', true],
      ['2026-03-11', false],
    ] as const) {
      await openCard(page, corner, last)
      await correctIt(page, (form) => setDate(form, to), 'не тот день')
      last = await corrected(page, last)
      if (later) await bill('2026-06-05')
    }
    const row = list(page)
      .getByRole('row')
      .filter({ has: page.locator(`[data-op="${last}"]`) })
    await says(row, '−900 ₽')
    await says(row, `по документу 10 ${corner.code}`)
    await openCard(page, corner, twin)
    await cancelIt(page, 'введена дважды')
    await cancelled(page)
  })

  test('EARS-946/948: scenario 14: what has to wait, and the way out of the archive', async ({
    page,
  }) => {
    await corner.fill()
    const bought = await corner.buy('2026-03-01', 900_000n, 10_000n)
    const sold = await corner.sell('2026-04-01', 5_000n, 500_000n)
    await openCard(page, corner, bought)
    await correctIt(page, (form) => fill(form, 'Списано', '9 500'), 'не та сумма')
    await says(correcting(page).getByRole('alert'), `операция № ${sold} от 01.04.2026`)
    await says(correcting(page).getByRole('alert'), 'Чтобы исправить эту, пришлось бы сторнировать')
    await says(correcting(page).getByRole('alert'), 'Сторно не отменить')
    await fill(correcting(page), 'Списано', '9 000')
    await pick(correcting(page), 'Откуда', corner.rub2.name)
    await correcting(page).getByRole('button', { name: 'Исправить', exact: true }).click()
    await corrected(page, bought)

    // An old payment off an account that has been archived since.
    const paid = await corner.spend('2026-02-01', 30_000n, { accountId: corner.rub2.id })
    await retireReferenceRow(ENTRY, 'account', corner.rub2.id)
    await openCard(page, corner, paid)
    await correctIt(page, (form) => pick(form, 'Счёт', corner.rub.name), 'не тот счёт')
    const refusal = correcting(page).getByRole('alert')
    await says(refusal, `Изменился бы остаток счёта «${corner.rub2.name}», а он в архиве`)
    const directory = page.waitForEvent('popup')
    await refusal.getByRole('link', { name: /Открыть счёт/ }).click()
    const admin = await directory
    await admin.getByRole('button', { name: 'Вернуть из архива' }).click()
    await expect(admin.getByRole('button', { name: 'Редактировать' })).toBeVisible()
    await admin.close()
    await correcting(page).getByRole('button', { name: 'Исправить', exact: true }).click()
    await corrected(page, paid)
  })

  test('EARS-944: an operation reversed before this wave offers its closing and nothing else', async ({
    page,
  }) => {
    const old = await corner.spend('2026-03-12', 100_000n)
    await corner.reverseAsBefore736(old)
    await openCard(page, corner, old)
    for (const name of ['Исправить', 'Сторнировать']) {
      await expect(card(page).getByRole('button', { name })).toHaveCount(0)
    }
    await card(page).getByRole('button', { name: 'Закрыть запись' }).click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByLabel('Причина').fill('оплата не состоялась')
    await dialog.getByRole('button', { name: 'Закрыть запись' }).click()
    await says(card(page), 'Запись закрыта после сторно Причина: оплата не состоялась')
    await expect(card(page).getByRole('button', { name: 'Закрыть запись' })).toHaveCount(0)
  })

  test('EARS-919/931/932: scenario 17: beside the list, and never lost silently', async ({
    page,
  }) => {
    await corner.fill()
    const other = await corner.spend('2026-12-01', 5_000n)
    await corner.spend('2026-12-02', 6_000n, { purposeId: corner.banner.id })
    await page.goto(`${PATH}?project=${corner.project.id}`)
    await settled(page)
    await page.getByRole('button', { name: 'Новая операция' }).click()
    const form = newForm(page)
    const [beside, under] = [await form.boundingBox(), await list(page).boundingBox()]
    expect(beside!.x, 'the form covers the list').toBeGreaterThanOrEqual(under!.x + under!.width)

    await fill(form, 'Сумма', '777')
    const row = list(page).locator(`[data-op="${other}"]`)
    const question = page.getByRole('alertdialog')
    const stay = async () => {
      await expect(question).toContainText('Закрыть форму без сохранения?')
      await question.getByRole('button', { name: 'Продолжить ввод' }).click()
      await expect(question).toHaveCount(0)
      await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('777')
      await expect(page).toHaveURL(/[?&]new=expense/)
    }
    // Every way out asks: a row, the cross, a link of the navigation, the way back.
    await row.click()
    await stay()
    await form.getByRole('button', { name: 'Закрыть форму' }).click()
    await stay()
    await page.getByRole('link', { name: 'Заявки', exact: true }).click()
    await stay()
    // Stopped before it is taken, so there is no navigation to wait for.
    await page.goBack({ timeout: 1_000 }).catch(() => undefined)
    await stay()
    let asked = ''
    page.once('dialog', async (dialog) => {
      asked = dialog.type()
      await dialog.dismiss()
    })
    await page.close({ runBeforeUnload: true })
    await expect.poll(() => asked).toBe('beforeunload')
    // Filtering and regrouping the list, and another kind, keep the form.
    await page.getByRole('tab', { name: 'по статьям' }).click()
    await expect(page).toHaveURL(/group=article/)
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('777')
    await form.getByRole('tab', { name: 'Доход' }).click()
    await expect(page).toHaveURL(/[?&]new=income/)
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('777')
    await form.getByRole('tab', { name: 'Расход' }).click()

    // The payee fills what is empty from the last operation with it, and says from which.
    await pick(form, 'Кому', corner.vendor.name)
    await says(form, 'Подставлено из операции от 2 декабря 2026: назначение, проект и счёт.')
    await expect(form.getByRole('combobox', { name: 'Назначение' })).toContainText(
      corner.banner.name,
    )
    await attach(form)
    await form.getByRole('button', { name: 'Провести и ввести ещё' }).click()
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('')
    await expect(form.getByRole('combobox', { name: 'Назначение' })).toHaveText('Выберите')
    await expect(form.getByText('чек.pdf')).toHaveCount(0)
    await expect(list(page).locator('[data-op]')).toHaveCount(3)
    // Empty again, it asks nothing.
    await row.click()
    await expect(card(page)).toBeVisible()
    await expect(question).toHaveCount(0)

    // Agreed to, the step back is taken.
    await page.getByRole('button', { name: 'Новая операция' }).click()
    await fill(form, 'Сумма', '5')
    await row.click()
    await question.getByRole('button', { name: 'Закрыть без сохранения' }).click()
    await expect(card(page)).toBeVisible()
    await expect(form).toHaveCount(0)
  })

  test('EARS-931/932: an income typed in roubles does not become dollars with its payer', async ({
    page,
  }) => {
    await corner.enter({
      kind: 'income',
      occurredOn: '2026-12-01',
      accountId: corner.foreign.id,
      amount: 5_000n,
      currency: corner.code,
      projectId: corner.project.id,
      counterpartyId: corner.vendor.id,
    })
    await page.goto(`${PATH}?project=${corner.project.id}&new=income`)
    const form = newForm(page)
    const sum = form.getByRole('textbox', { name: 'Сумма' })
    await sum.fill('100000')
    await pick(form, 'От кого', corner.vendor.name)
    await expect(sum).toHaveValue('100 000')
    await says(form, 'Подставлено из операции от 1 декабря 2026: проект.')
    await expect(form.getByRole('combobox', { name: 'Счёт' })).toHaveText('Выберите')

    await pick(form, 'Счёт', corner.rub.name)
    await pick(form, 'Счёт', corner.foreign.name)
    // The number leaves its field, and no key brings it back in the other currency.
    const asks = `Было 100 000 ₽, а счёт в ${corner.code}. Впишите сумму в ${corner.code}.`
    await expect(form.getByText(asks)).toBeVisible()
    await expect(sum).toHaveValue('')
    await sum.press('Space')
    await sum.press('Tab')
    await expect(form.getByText(asks)).toBeVisible()
    await attach(form)
    await form.getByRole('button', { name: 'Провести', exact: true }).click()
    await expect(sum).toBeFocused()
    await sum.press('Control+Enter')
    await expect(sum).toHaveValue('')
    expect(await corner.balance(corner.foreign.id)).toBe(5_000n)
    await pick(form, 'Счёт', corner.rub.name)
    await expect(sum).toHaveValue('100 000')
    await form.getByRole('button', { name: 'Провести', exact: true }).click()
    await expect(card(page)).toBeVisible()
    expect(await corner.balance(corner.rub.id)).toBe(10_000_000n)
  })

  test('EARS-927/942: an answer lost on the way neither drops a change nor hides a correction', async ({
    page,
  }) => {
    await corner.fill()
    const old = await corner.spend('2026-12-01', 5_000n)
    /** The server does its part, and the browser never hears of it. */
    const loseOnce = (address: string) =>
      page.route(
        address,
        async (route) => {
          await route.fetch()
          await route.abort()
        },
        { times: 1 },
      )
    await page.goto(`${PATH}?project=${corner.project.id}&new=expense`)
    const form = newForm(page)
    await fill(form, 'Сумма', '432')
    await pick(form, 'Кому', corner.vendor.name)
    await expect(form.getByRole('combobox', { name: 'Счёт' })).toContainText(corner.rub.name)
    await attach(form)
    await loseOnce(`**${API}`)
    await form.getByRole('button', { name: 'Провести', exact: true }).click()
    await expect(form.getByText('вторая операция не появится')).toBeVisible()
    await fill(form, 'Сумма', '500')
    await form.getByRole('button', { name: 'Провести', exact: true }).click()
    await expect(form.getByText('Операция уже записана, но отличается от формы')).toBeVisible()
    await expect(form.getByRole('textbox', { name: 'Сумма' })).toHaveValue('500')
    await expect(form.getByRole('button', { name: /^(Провести|Сохранить)/ })).toHaveCount(0)
    await form.getByRole('button', { name: /^Исправить операцию №/ }).click()
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Закрыть без сохранения' })
      .click()
    await expect(correcting(page).getByRole('textbox', { name: 'Сумма' })).toHaveValue('432')

    await openCard(page, corner, old)
    await loseOnce(`**${API}/${old}/actions`)
    await correctIt(page, (one) => fill(one, 'Сумма', '60'), 'не та сумма')
    await corrected(page, old)
    await says(card(page), '−60 ₽')
  })

  test('EARS-932: the fee of an exchange keeps its currency when the accounts are swapped', async ({
    page,
  }) => {
    await page.goto(`${PATH}?new=conversion`)
    const form = newForm(page)
    await pick(form, 'Откуда', corner.rub.name)
    await pick(form, 'Куда', corner.foreign.name)
    await form.getByRole('button', { name: 'Комиссия' }).click()
    await fill(form, 'Комиссия банка', '5')
    await pick(form, 'Откуда', corner.foreign.name)
    await expect(form.getByText(/^Было 5 ₽/)).toBeVisible()
    await pick(form, 'Куда', corner.rub.name)
    await expect(form.getByText(/^Было 5 ₽/)).toHaveCount(0)
    await expect(form.getByRole('combobox', { name: 'Валюта комиссии' })).toContainText('₽')
    await fill(form, 'Списано', '10')
    await fill(form, 'Зачислено', '900')
    const sent = page.waitForRequest((request) => request.method() === 'POST')
    // Judged by what is sent; the record itself is not needed.
    await page.route(`**${API}`, (route) => route.abort(), { times: 1 })
    await form.getByRole('button', { name: 'Сохранить', exact: true }).click()
    expect((await sent).postDataJSON().values).toMatchObject({
      currency: corner.code,
      feeAmount: '500',
      feeCurrency: 'RUB',
    })
  })

  test('EARS-902/925: a date with its year is whole at every width, in the register and in «Ждут проведения»', async ({
    page,
  }) => {
    // June is the widest of the months, and two digits the widest day.
    const day = '2025-06-28'
    const operation = await corner.spend(day, 1_000n)
    await corner.wait(day, 2_000n)
    const cut = (rows: Locator) =>
      rows.evaluateAll((all) =>
        all.flatMap((row) => {
          const cell = row.querySelector('td')
          const text = [...(cell?.querySelectorAll('span') ?? [])].find((one) =>
            /28\sиюн\s2025/.test(one.textContent ?? ''),
          )
          if (cell === null || text === undefined || cell.offsetWidth === 0) return []
          const range = document.createRange()
          range.selectNodeContents(text)
          const room =
            cell.getBoundingClientRect().right - parseFloat(getComputedStyle(cell).paddingRight)
          return [Math.max(0, Math.round(range.getBoundingClientRect().right - room))]
        }),
      )
    const project = `project=${corner.project.id}`
    for (const [query, rows] of [
      [project, list(page).locator('tbody tr')],
      [`${project}&op=${operation}`, list(page).locator('tbody tr')],
      ['view=waiting', waiting(page).locator('tbody tr')],
    ] as const) {
      await page.setViewportSize({ width: 2560, height: 1000 })
      await page.goto(`${PATH}?${query}`)
      await expect(rows.first()).toBeVisible()
      let measured = 0
      for (let width = 700; width <= 2560; width += 20) {
        await page.setViewportSize({ width, height: 1000 })
        // An open card stands over the list on a narrow window; the list keeps its layout.
        const over = await cut(rows)
        measured += over.length
        expect(
          over.filter((px) => px > 0),
          `${query} at ${width}`,
        ).toEqual([])
      }
      expect(measured, query).toBeGreaterThan(40)
    }
  })

  test('EARS-506/925: the name of a waiting document is to be read at every width', async ({
    page,
  }) => {
    await corner.wait('2026-12-09', 3_000n)
    await page.goto(`${PATH}?view=waiting`)
    const row = waiting(page).getByRole('row').filter({ hasText: corner.vendor.name }).last()
    await row.getByRole('button', { name: /^Приложить документ/ }).click()
    const attaching = page.getByRole('alertdialog', { name: 'Приложить документ' })
    await attaching.getByLabel(/^Документ/).setInputFiles({
      name: 'Выписка за июнь.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    })
    await attaching.getByRole('combobox', { name: /^Вид документа/ }).click()
    await page.getByRole('option', { name: 'Платёжное поручение' }).click()
    await attaching.getByRole('button', { name: 'Приложить', exact: true }).click()
    const name = row.getByRole('link', { name: 'Выписка за июнь.pdf' })
    await expect(name).toBeVisible()
    for (let width = 380; width <= 2560; width += 40) {
      await page.setViewportSize({ width, height: 1000 })
      const cut = await name.evaluate((link) => {
        const text = link.querySelector('span')!
        const line = link.closest('li')!
        const room = line.getBoundingClientRect().right
        const parts = [link, line.querySelector(':scope > span:last-child')!]
        return Math.max(
          text.scrollWidth - text.clientWidth,
          ...parts.map((part) => Math.round(part.getBoundingClientRect().right - room)),
        )
      })
      expect(cut, `at ${width}`).toBeLessThanOrEqual(0)
    }
  })

  test('EARS-932: closing «Исправить» goes back to the card, and a narrow window keeps the form', async ({
    page,
  }) => {
    await corner.fill()
    const id = await corner.spend('2026-12-01', 5_000n)
    await openCard(page, corner, id)
    await card(page).getByRole('button', { name: 'Исправить', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`correct=${id}`))
    await expect(correcting(page).getByRole('textbox', { name: 'Сумма' })).toHaveValue('50')
    await correcting(page).getByRole('button', { name: 'Отмена' }).click()
    await expect(card(page)).toBeVisible()
    await expect.poll(() => opOf(page)).toBe(id)

    await page.goto(`${PATH}?new=expense`)
    await fill(newForm(page), 'Сумма', '777')
    await page.setViewportSize({ width: 390, height: 844 })
    const sheet = page.getByRole('dialog')
    await expect(sheet.getByRole('textbox', { name: 'Сумма' })).toHaveValue('777')
    const wider = await sheet.evaluate((one) => one.scrollWidth - one.clientWidth)
    expect(wider, 'the form is cut on a phone').toBeLessThanOrEqual(0)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('alertdialog')).toContainText('Закрыть форму без сохранения?')
  })
})

test.describe('what each role is offered (spec 736 EARS-921, 924, 925, 941)', () => {
  test.skip(!ledgerReady, LEDGER_NEEDS)
  test.afterAll(() => closePlatformDb())

  let corner: Corner
  let operation: number
  test.beforeEach(async () => {
    test.setTimeout(120_000)
    corner = await freshCorner()
    await corner.fill()
    operation = await corner.spend('2026-12-01', 5_000n)
  })
  const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

  test('EARS-921/925/941: a member without a finance role reads, and every address refuses', async ({
    page,
    context,
    baseURL,
  }) => {
    await as(context, baseURL, MEMBER)
    await openCard(page, corner, operation)
    for (const name of ['Новая операция', /^Ждут проведения/, 'Исправить', 'Сторнировать']) {
      await expect(button(page, name)).toHaveCount(0)
    }
    await page.goto(`${PATH}?new=expense`)
    await settled(page)
    await expect(newForm(page)).toHaveCount(0)
    await page.goto(`${PATH}?view=waiting`)
    await expect(list(page)).toBeVisible()
    await expect(waiting(page)).toHaveCount(0)
    await page.goto(`${PATH}?correct=${operation}`)
    await expect(card(page)).toBeVisible()

    const refusedAt = async (address: string, data: unknown) => {
      const answer = await page.request.post(`${API}${address}`, { data })
      expect(answer.status(), address).toBe(403)
      expect((await answer.json()).message).toMatch(/[а-я]/i)
    }
    const entry = {
      kind: 'expense',
      entryKey: 'e2e',
      values: { amount: '100', currency: 'RUB', occurredOn: '2026-12-01' },
      documentIds: [],
      note: null,
      confirmSimilar: false,
    }
    await refusedAt('', entry)
    await refusedAt(`/${operation}/actions`, { act: 'cancel', reason: 'нет' })
    await refusedAt(`/${operation}/actions`, {
      act: 'correct',
      reason: 'нет',
      changes: { amount: '1' },
    })
    await refusedAt('/waiting/1/actions', { act: 'post' })
    expect(
      (
        await page.request.get(`${API}/last?kind=expense&counterparty=${corner.vendor.id}`)
      ).status(),
    ).toBe(403)
  })

  test('EARS-924/925: finance-entry files, finance-approve posts', async ({
    page,
    context,
    baseURL,
  }) => {
    await as(context, baseURL, ENTRY)
    await openCard(page, corner, operation)
    await expect(button(page, 'Исправить')).toHaveCount(0)
    await expect(button(page, 'Сторнировать')).toHaveCount(0)
    await button(page, 'Новая операция').click()
    const form = newForm(page)
    await fill(form, 'Сумма', '432')
    await pick(form, 'Кому', corner.vendor.name)
    await expect(form.getByRole('combobox', { name: 'Счёт' })).toContainText(corner.rub.name)
    await attach(form)
    // It does not post, and says who will.
    await expect(form.getByRole('button', { name: 'Провести', exact: true })).toHaveCount(0)
    await expect(form.getByText('пока её проведёт согласующий')).toBeVisible()
    await form.getByRole('button', { name: 'Сохранить', exact: true }).click()
    const row = waiting(page).getByRole('row').filter({ hasText: corner.vendor.name })
    await expect(row.getByText('согласования', { exact: true })).toBeVisible()
    await expect(
      row.getByRole('button', { name: /^(Провести|Согласовать|Отклонить)/ }),
    ).toHaveCount(0)
    await expect(row.getByRole('button', { name: /документ/ })).toHaveCount(1)

    await as(context, baseURL, APPROVER)
    await page.goto(`${PATH}?view=waiting`)
    await expect(button(page, 'Новая операция')).toHaveCount(0)
    await expect(row.getByRole('button', { name: /документ/ })).toHaveCount(0)
    // The document of another person's item is read before it is approved (EARS-506).
    const file = row.getByRole('list', { name: 'Документы' }).getByRole('link')
    const href = (await file.getAttribute('href'))!
    expect((await (await page.request.get(href)).body()).equals(PDF)).toBe(true)
    const item = await row.locator('[data-waiting]').getAttribute('data-waiting')
    expect((await page.request.get(`${API}/waiting/${item}`)).status()).toBe(200)
    await as(context, baseURL, MEMBER)
    for (const closed of [href, `${API}/waiting/${item}`]) {
      expect((await page.request.get(closed)).status(), closed).toBe(403)
    }
    await as(context, baseURL, APPROVER)
    await row.getByRole('button', { name: /^Согласовать/ }).click()
    await row.getByRole('button', { name: /^Провести/ }).click()
    await expect(row).toHaveCount(0)
    await page.goto(`${PATH}?new=expense`)
    await settled(page)
    await expect(newForm(page)).toHaveCount(0)

    // Approving alone also corrects and cancels.
    await openCard(page, corner, operation)
    await expect(button(page, 'Исправить')).toBeVisible()
    await cancelIt(page, 'не было')
    await cancelled(page)
  })

  test('EARS-925/944: what is not to be posted is refused with a reason', async ({
    page,
    context,
    baseURL,
  }) => {
    await as(context, baseURL, BOTH)
    await page.goto(`${PATH}?new=expense`)
    const form = newForm(page)
    await fill(form, 'Сумма', '431')
    await pick(form, 'Кому', corner.vendor.name)
    await expect(form.getByRole('combobox', { name: 'Счёт' })).toContainText(corner.rub.name)
    await form.getByRole('button', { name: 'Сохранить', exact: true }).click()
    const row = waiting(page).getByRole('row').filter({ hasText: corner.vendor.name })
    await row.getByRole('button', { name: /^Отклонить/ }).click()
    const dialog = page.getByRole('alertdialog')
    await dialog.getByRole('button', { name: 'Отклонить' }).click()
    await expect(dialog.getByRole('alert')).toContainText('причин')
    await dialog.getByLabel('Причина').fill('введена дважды')
    await dialog.getByRole('button', { name: 'Отклонить' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(row).toHaveCount(0)
    expect(
      (await listWaitingOperations(BOTH)).filter(
        ({ counterparty }) => counterparty?.id === corner.vendor.id,
      ),
    ).toEqual([])
  })
})
