import { randomUUID } from 'node:crypto'

import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test'

import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 746 §A (issue #767): the draft board of a budget, acceptance scenario 1 figure by
 * figure, the same with the keyboard alone, and the first part of scenario 14.
 *
 * What no lower tier can say: the unit tier has no layout, so there a drag and a click on a
 * track have no width, and no Tab ever reaches a control. Only here do the pointer, the
 * order of focus, the server and a reload agree on one set of amounts.
 *
 * Needs a stand of a branch database: `AUTH_SECRET` (to mint the sessions) and the members
 * `pnpm dev:seed` writes. It WRITES there, through the portal's own addresses: three articles
 * and one budget per test, with invented amounts, and deletes them afterwards. An overall
 * limit has to be in force, as it is after the seed.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-budget-board.e2e.spec.ts --workers=1
 */
const PATH = '/p/finance/budgets'
const AUTHOR = {
  email: 'seed-01@dev.bbm.invalid',
  roles: ['platform-user', 'finance-approve', 'platform-admin'],
}
const REST = 'Не распределено'

const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)

const run = randomUUID().slice(0, 6)
const CONTENT = `Контент ${run}`
const EXPERTS = `Эксперты ${run}`
const PROMOTION = `Продвижение ${run}`
const ARTICLES = [CONTENT, EXPERTS, PROMOTION]

/** The grouping of the portal's figures is a no-break space; a reader sees a space. */
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim()
const grouped = (amount: number) => String(amount).replace(/\B(?=(\d{3})+$)/g, ' ')

const ribbon = (page: Page) => page.getByRole('region', { name: 'Весь бюджет' })
const table = (page: Page) => page.getByRole('region', { name: 'Статьи' })
const lastMove = (page: Page) => page.getByRole('group', { name: 'Последнее перемещение' })
const treemap = (page: Page) => page.getByRole('region', { name: 'На что уходят деньги' })
const totalField = (page: Page) => page.getByRole('textbox', { name: 'Общая сумма' })
const amountField = (page: Page, article: string) =>
  page.getByRole('textbox', { name: `Сумма: ${article}` })
const shareField = (page: Page, article: string) =>
  page.getByRole('textbox', { name: `Процент: ${article}` })
const rowSlider = (page: Page, article: string) =>
  table(page).getByRole('slider', { name: article })
const edge = (page: Page, left: string, right: string) =>
  page.getByRole('slider', { name: `Граница: ${left} и ${right}` })
const row = (page: Page, article: string) =>
  table(page).getByRole('row').filter({ hasText: article })

type Amounts = { total: number; content: number; experts: number; promotion: number; rest: number }

/** Every amount in every place the board shows it, and that together they make the total. */
async function expectBoard(page: Page, amounts: Amounts) {
  const { total, content, experts, promotion, rest } = amounts
  expect(content + experts + promotion + rest, 'the expectation itself adds up').toBe(total)
  const valueOf = async (field: Locator) => plain(await field.inputValue())
  await expect.poll(() => valueOf(totalField(page))).toBe(grouped(total))
  for (const [article, amount] of [
    [CONTENT, content],
    [EXPERTS, experts],
    [PROMOTION, promotion],
  ] as const) {
    const share = String(Math.round((amount * 1000) / total) / 10).replace('.', ',')
    const words = `${grouped(amount)} ₽, ${share} %`
    await expect.poll(() => valueOf(amountField(page, article)), article).toBe(grouped(amount))
    await expect.poll(() => valueOf(shareField(page, article)), article).toBe(share)
    await expect
      .poll(async () => plain(await rowSlider(page, article).getAttribute('aria-valuetext')))
      .toBe(words)
    for (const view of [ribbon(page), treemap(page)]) {
      await expect
        .poll(async () =>
          plain(
            (await view
              .getByRole('button', { name: article })
              .first()
              .getAttribute('aria-label')) ?? '',
          ),
        )
        .toBe(`${article}: ${words}`)
    }
  }
  await expect
    .poll(async () => plain(await table(page).locator('tfoot').innerText()))
    .toContain(`${grouped(rest)} ₽`)
  await expect
    .poll(async () =>
      plain(
        await ribbon(page)
          .getByRole('button', { name: `${REST}:` })
          .getAttribute('aria-label'),
      ),
    )
    .toContain(`${REST}: ${grouped(rest)} ₽`)
}

async function expectSays(target: Locator, words: string) {
  await expect.poll(async () => plain(await target.innerText())).toContain(words)
}

type Side = [place: string, before: number, after: number]

/** EARS-1007: the last move names both sides, before and after, to the eye and to the ear. */
async function expectMoved(page: Page, amount: number, from: Side, to: Side) {
  const seen = ([place, before, after]: Side) =>
    `${place}: ${grouped(before)} → ${grouped(after)} ₽`
  const heard = ([place, before, after]: Side) =>
    `${place}: было ${grouped(before)} ₽, стало ${grouped(after)} ₽.`
  const text = async () => plain(await lastMove(page).textContent())
  await expect.poll(text).toContain(`Последнее перемещение: ${grouped(amount)} ₽`)
  await expect.poll(text).toContain(seen(from) + seen(to))
  await expect
    .poll(async () => plain(await lastMove(page).getByRole('status').textContent()))
    .toBe(`Перемещено ${grouped(amount)} ₽. ${heard(from)} ${heard(to)}`)
}

/** Where the rows stand on the page, to see that a drag does not push them. */
const rowTops = (page: Page) =>
  table(page)
    .getByRole('row')
    .evaluateAll((rows) =>
      rows.map((one) => Math.round(one.getBoundingClientRect().top + window.scrollY)),
    )

/** The same article is marked in the ribbon, the table and the treemap, and no other. */
async function expectSelected(page: Page, article: string) {
  for (const view of [ribbon(page), table(page), treemap(page)]) {
    const on = view.locator('[aria-pressed=true]')
    await expect(on).toHaveCount(1)
    await expect(on).toContainText(article)
  }
}

/**
 * The colours painted behind an article: one fill in the ribbon and the treemap, and the chip of
 * its number in the table, a step deeper. The pointer is off them, so none is under a hover.
 */
async function coloursOf(page: Page, article: string) {
  await page.mouse.move(0, 0)
  const segment = ribbon(page).locator('[data-segment]').filter({ hasText: article })
  const cell = treemap(page).locator('[data-cell]').filter({ hasText: article })
  const chip = row(page, article).getByText(/^\d+$/).first()
  // What the browser paints for a token, to compare with what a view has painted.
  const { fill, deeper } = await segment.evaluate((element) => {
    const probe = element.appendChild(document.createElement('i'))
    const paint = (token: string) => {
      probe.style.backgroundColor = `var(${token})`
      return getComputedStyle(probe).backgroundColor
    }
    const colours = { fill: paint('--article'), deeper: paint('--article-on') }
    probe.remove()
    return colours
  })
  expect(deeper, 'the chip has a colour of its own').not.toBe(fill)
  await expect(segment, 'in the ribbon').toHaveCSS('background-color', fill)
  await expect(cell, 'in the treemap').toHaveCSS('background-color', fill)
  await expect(chip, 'in the table').toHaveCSS('background-color', deeper)
  return [fill, deeper]
}

async function expectDone(response: { ok(): boolean; text(): Promise<string> }, what: string) {
  expect(response.ok(), `${what}: ${response.ok() ? '' : await response.text()}`).toBe(true)
}

async function asAuthor<T>(
  browser: Browser,
  baseURL: string,
  act: (request: APIRequestContext) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({ baseURL })
  try {
    await signInAsPlatformMember(context, baseURL, AUTHOR)
    return await act(context.request)
  } finally {
    await context.close()
  }
}

test.describe('the draft board of a budget (spec 746 §A, #767)', () => {
  test.skip(!ready, 'AUTH_SECRET or PLATFORM_DATABASE_URL is not set for this stand')

  const articleIds: number[] = []
  let budgetId: string | null = null

  test.beforeAll(async ({ browser, baseURL }) => {
    await asAuthor(browser, baseURL as string, async (request) => {
      for (const name of ARTICLES) {
        const made = await request.post('/api/p/finance/admin/categories', {
          data: { name, allocable: true },
        })
        await expectDone(made, `the article «${name}»`)
        articleIds.push(((await made.json()) as { data: { id: number } }).data.id)
      }
    })
  })

  test.afterAll(async ({ browser, baseURL }) => {
    await asAuthor(browser, baseURL as string, async (request) => {
      for (const id of articleIds) {
        const gone = await request.delete(`/api/p/finance/admin/categories/${id}`)
        await expectDone(gone, `the article #${id} of the test is deleted`)
      }
    })
  })

  test.beforeEach(async ({ context, baseURL, page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: 2560, height: 1440 })
    await signInAsPlatformMember(context, baseURL as string, AUTHOR)
  })

  test.afterEach(async ({ context }) => {
    if (budgetId === null) return
    const gone = await context.request.delete(`/p/finance/api/budgets/${budgetId}`)
    budgetId = null
    await expectDone(gone, 'the budget of the test is deleted')
  })

  /** A far year nobody plans: the days of a project may be taken once (EARS-1002). */
  const farYear = () => 2040 + Math.floor(Math.random() * 60)

  async function expectCreated(page: Page) {
    await expect(page).toHaveURL(/\/budgets\/\d+$/)
    budgetId = /\d+$/.exec(page.url())![0]
    await expect(page.getByRole('heading', { level: 1, name: `Пример ${run}` })).toBeVisible()
  }

  /** «Создать» on the list, with the first project. */
  async function createBudget(page: Page) {
    const year = farYear()
    await page.goto(PATH)
    await page.getByRole('button', { name: 'Создать' }).click()
    const sheet = page.getByRole('dialog', { name: 'Новый бюджет' })
    await sheet.getByLabel('Название').fill(`Пример ${run}`)
    await sheet.getByLabel('На что бюджет').click()
    await page.getByRole('option').nth(1).click()
    await sheet.getByLabel('Первый день').fill(`${year}-01-01`)
    await sheet.getByLabel('Последний день').fill(`${year}-03-31`)
    await sheet.getByRole('button', { name: 'Создать' }).click()
    await expectCreated(page)
  }

  test('scenario 1: EARS-1005/1006/1007/1009/1013/1014 — a draft is distributed with the pointer', async ({
    page,
  }) => {
    await createBudget(page)
    await totalField(page).fill('1200000')
    await totalField(page).press('Enter')
    await expectSays(ribbon(page), 'Из общей суммы 1 200 000 ₽ Распределено 0₽')
    for (const article of ARTICLES) {
      await page.getByRole('combobox', { name: 'Добавить статью' }).click()
      await page.getByRole('option', { name: article }).click()
    }

    // «Контент» with the slider: pressed on its track and dragged to 420 000 of 1 200 000
    const track = (await table(page).locator('[data-slot=slider-track]').first().boundingBox())!
    const level = track.y + track.height / 2
    const tops = await rowTops(page)
    await page.mouse.move(track.x + track.width * 0.2, level)
    await page.mouse.down()
    await page.mouse.move(track.x + track.width * 0.35, level, { steps: 6 })
    await expect
      .poll(async () => plain(await amountField(page, CONTENT).inputValue()))
      .toBe('420 000')
    expect(await rowTops(page), 'a drag does not push the rows').toEqual(tops)
    await expect(lastMove(page).getByRole('status'), 'a drag in progress is silent').toBeEmpty()
    await page.mouse.up()
    await expectMoved(page, 420_000, [REST, 1_200_000, 780_000], [CONTENT, 0, 420_000])
    expect(await rowTops(page), 'a settled move does not push the rows').toEqual(tops)
    // «Эксперты» by amount, «Продвижение» by percentage
    await amountField(page, EXPERTS).fill('300000')
    await amountField(page, EXPERTS).press('Enter')
    await expectMoved(page, 300_000, [REST, 780_000, 480_000], [EXPERTS, 0, 300_000])
    await shareField(page, PROMOTION).fill('10')
    await shareField(page, PROMOTION).press('Enter')
    await expectMoved(page, 120_000, [REST, 480_000, 360_000], [PROMOTION, 0, 120_000])
    const start = {
      total: 1_200_000,
      content: 420_000,
      experts: 300_000,
      promotion: 120_000,
      rest: 360_000,
    }
    await expectBoard(page, start)

    // the edge between «Контент» and «Эксперты», 50 000 to the right
    const bar = (await ribbon(page).locator('[data-segment]').first().locator('..').boundingBox())!
    const handle = (await edge(page, CONTENT, EXPERTS).boundingBox())!
    const [x, y] = [handle.x + handle.width / 2, handle.y + handle.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + (bar.width * 50_000) / 1_200_000, y, { steps: 8 })
    await page.mouse.up()
    const moved = { ...start, content: 470_000, experts: 250_000 }
    await expectBoard(page, moved)
    const sides: [Side, Side] = [
      [EXPERTS, 300_000, 250_000],
      [CONTENT, 420_000, 470_000],
    ]
    await expectMoved(page, 50_000, ...sides)
    await lastMove(page).getByRole('button', { name: 'Отменить' }).click()
    await expectBoard(page, start)

    // the same move with the form
    const form = page.getByRole('form', { name: 'Переместить деньги' })
    await form.getByLabel('Откуда').click()
    await page.getByRole('option', { name: EXPERTS }).click()
    await form.getByLabel('Куда', { exact: true }).click()
    await page.getByRole('option', { name: CONTENT }).click()
    await form.getByRole('textbox', { name: 'Переместить' }).fill('50000')
    await expectSays(form, `${EXPERTS}: 300 000 → 250 000 ₽; ${CONTENT}: 420 000 → 470 000 ₽`)
    await form.getByRole('button', { name: 'Переместить' }).click()
    await expectBoard(page, moved)
    await expectMoved(page, 50_000, ...sides)

    // «Контент» is the source of the table
    await table(page).getByLabel('Разницу в строке брать из и возвращать в').click()
    await page.getByRole('option', { name: CONTENT }).click()
    await amountField(page, PROMOTION).fill('140000')
    await amountField(page, PROMOTION).press('Enter')
    const raised = { ...moved, content: 450_000, promotion: 140_000 }
    await expectBoard(page, raised)

    // more than it holds: refused, with what is missing, and what was typed stays
    await amountField(page, PROMOTION).fill('700000')
    await amountField(page, PROMOTION).press('Enter')
    await expectSays(
      row(page, PROMOTION).getByRole('alert'),
      `${CONTENT}: есть 450 000 ₽, а нужно 560 000 ₽. Не хватает 110 000 ₽.`,
    )
    await expect(amountField(page, PROMOTION)).toHaveValue('700000')
    await expect(amountField(page, PROMOTION)).toHaveAttribute('aria-invalid', 'true')
    await amountField(page, PROMOTION).press('Escape')
    await expectBoard(page, raised)

    // the total: lowered, then refused below what is distributed
    await totalField(page).fill('1000000')
    await totalField(page).press('Enter')
    const lowered = { ...raised, total: 1_000_000, rest: 160_000 }
    await expectBoard(page, lowered)
    // no article changed, so the last move is still what it was
    await expectMoved(page, 20_000, [CONTENT, 470_000, 450_000], [PROMOTION, 120_000, 140_000])
    // a move of «Не распределено» is outdated by a new total: only its undo is still offered
    await table(page).getByLabel('Разницу в строке брать из и возвращать в').click()
    await page.getByRole('option', { name: REST }).click()
    await amountField(page, PROMOTION).fill('150000')
    await amountField(page, PROMOTION).press('Enter')
    await expectMoved(page, 10_000, [REST, 160_000, 150_000], [PROMOTION, 140_000, 150_000])
    await totalField(page).fill('1100000')
    await totalField(page).press('Enter')
    await expectSays(lastMove(page), `Можно вернуть 10 000 ₽: из «${PROMOTION}» в «${REST}»`)
    await expect(lastMove(page)).not.toContainText('→')
    await lastMove(page).getByRole('button', { name: 'Отменить' }).click()
    await totalField(page).fill('1000000')
    await totalField(page).press('Enter')
    await expectBoard(page, lowered)
    await totalField(page).fill('800000')
    await totalField(page).press('Enter')
    await expectSays(
      ribbon(page).getByRole('alert'),
      `В статьях уже 840 000 ₽. Сначала верните 40 000 ₽ в «${REST}».`,
    )
    await expect(totalField(page)).toHaveValue('800000')
    await totalField(page).press('Escape')
    await expectBoard(page, lowered)

    await treemap(page).getByRole('button', { name: EXPERTS }).click()
    await expectSelected(page, EXPERTS)

    await page.getByRole('button', { name: 'Сохранить черновик' }).click()
    await expect(page.getByText('Всё сохранено')).toBeVisible()
    await form.getByRole('textbox', { name: 'Переместить' }).fill('9000000')
    await expect(page.getByText('Отклонённый ввод не сохранён')).toBeVisible()
    await expect(page.getByText('Всё сохранено')).toHaveCount(0)
    await page.reload()
    await expectBoard(page, lowered)
  })

  test('scenario 1: EARS-1010 — the same with the keyboard alone', async ({ page }) => {
    /** Tab, or Shift+Tab, until the control has the focus: a real order, not `focus()`. */
    const reach = async (target: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') => {
      await expect(target).toBeVisible()
      for (let presses = 0; presses < 120; presses++) {
        if (await target.evaluate((element) => element === document.activeElement)) return
        await page.keyboard.press(key)
      }
      throw new Error(`the keyboard does not reach ${target}`)
    }
    const type = async (target: Locator, text: string) => {
      await reach(target)
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type(text)
      await page.keyboard.press('Enter')
    }
    /** By name, or the option at a place in the list. */
    const choose = async (trigger: Locator, wanted: string | number) => {
      await reach(trigger)
      await page.keyboard.press('Enter')
      const option =
        typeof wanted === 'number'
          ? page.getByRole('option').nth(wanted)
          : page.getByRole('option', { name: wanted })
      await expect(option).toBeVisible()
      // The select moves its focus a moment after the key, so every step is waited for.
      const options = page.getByRole('option')
      const at =
        typeof wanted === 'number'
          ? wanted
          : (await options.allInnerTexts()).findIndex((text) => plain(text).includes(wanted))
      await page.keyboard.press('Home')
      await expect(options.first()).toBeFocused()
      for (let index = 1; index <= at; index++) {
        await page.keyboard.press('ArrowDown')
        await expect(options.nth(index)).toBeFocused()
      }
      await expect(option).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('listbox')).toHaveCount(0)
    }
    const press = async (key: string, times: number) => {
      for (let count = 0; count < times; count++) await page.keyboard.press(key)
    }

    /**
     * The parts of a native date field stand in the order of the browser's own language,
     * which a page cannot read, so the orders are tried until the field holds the date.
     */
    const typeDate = async (field: Locator, iso: string) => {
      await reach(field)
      const [year, month, day] = iso.split('-')
      for (const parts of [
        [day, month, year],
        [month, day, year],
        [year, month, day],
      ]) {
        for (const [place, part] of parts.entries()) {
          await press('ArrowLeft', 2)
          await press('ArrowRight', place)
          await page.keyboard.type(part)
        }
        if ((await field.inputValue()) === iso) return
      }
      throw new Error(`the keyboard does not enter ${iso}`)
    }

    // the creation form: opened, filled and sent without the pointer
    const year = farYear()
    await page.goto(PATH)
    await reach(page.getByRole('button', { name: 'Создать' }))
    await page.keyboard.press('Enter')
    const sheet = page.getByRole('dialog', { name: 'Новый бюджет' })
    await reach(sheet.getByLabel('Название'))
    await page.keyboard.type(`Пример ${run}`)
    await choose(sheet.getByLabel('На что бюджет'), 1)
    await typeDate(sheet.getByLabel('Первый день'), `${year}-01-01`)
    await typeDate(sheet.getByLabel('Последний день'), `${year}-03-31`)
    await reach(sheet.getByRole('button', { name: 'Создать' }))
    await page.keyboard.press('Enter')
    await expectCreated(page)

    await type(totalField(page), '1200000')
    for (const article of ARTICLES) {
      await choose(page.getByRole('combobox', { name: 'Добавить статью' }), article)
    }

    // a step is 10 000: four pages and two arrows make 420 000
    await reach(rowSlider(page, CONTENT))
    await press('PageUp', 4)
    await press('ArrowRight', 2)
    await type(amountField(page, EXPERTS), '300000')
    await type(shareField(page, PROMOTION), '10')
    const start = {
      total: 1_200_000,
      content: 420_000,
      experts: 300_000,
      promotion: 120_000,
      rest: 360_000,
    }
    await expectBoard(page, start)

    // Home and End go to the ends of the reach
    await reach(rowSlider(page, PROMOTION), 'Shift+Tab')
    await press('End', 1)
    await expect
      .poll(async () => plain(await amountField(page, PROMOTION).inputValue()))
      .toBe('480 000')
    await press('Home', 1)
    await expect.poll(async () => plain(await amountField(page, PROMOTION).inputValue())).toBe('0')
    await press('PageUp', 1)
    await press('ArrowRight', 2)
    await expectBoard(page, start)

    // the edge of the ribbon says both neighbours
    await reach(edge(page, CONTENT, EXPERTS))
    await press('ArrowRight', 5)
    const moved = { ...start, content: 470_000, experts: 250_000 }
    await expectBoard(page, moved)
    await expect
      .poll(async () => plain(await edge(page, CONTENT, EXPERTS).getAttribute('aria-valuetext')))
      .toBe(`${CONTENT} 470 000 ₽, ${EXPERTS} 250 000 ₽`)
    // each press is a move of its own, so the undo takes back the last one
    await reach(lastMove(page).getByRole('button', { name: 'Отменить' }))
    await page.keyboard.press('Enter')
    await expectBoard(page, { ...start, content: 460_000, experts: 260_000 })
    await expect(
      lastMove(page).getByRole('button', { name: 'Отменить' }),
      'an undo keeps the focus',
    ).toBeFocused()
    await reach(edge(page, CONTENT, EXPERTS), 'Shift+Tab')
    await press('ArrowLeft', 4)
    await expectBoard(page, start)

    // the same move with the form, undone and made again
    const form = page.getByRole('form', { name: 'Переместить деньги' })
    const move = async () => {
      await choose(form.getByRole('combobox', { name: 'Откуда' }), EXPERTS)
      await choose(form.getByRole('combobox', { name: 'Куда', exact: true }), CONTENT)
      await type(form.getByRole('textbox', { name: 'Переместить' }), '50000')
      await expectBoard(page, moved)
    }
    await move()
    await reach(lastMove(page).getByRole('button', { name: 'Отменить' }))
    await page.keyboard.press('Enter')
    await expectBoard(page, start)
    await move()

    await choose(
      table(page).getByRole('combobox', { name: 'Разницу в строке брать из и возвращать в' }),
      CONTENT,
    )
    await reach(rowSlider(page, PROMOTION))
    await press('ArrowRight', 2)
    const raised = { ...moved, content: 450_000, promotion: 140_000 }
    await expectBoard(page, raised)

    await type(amountField(page, PROMOTION), '700000')
    await expectSays(row(page, PROMOTION).getByRole('alert'), 'Не хватает 110 000 ₽.')
    await expect(amountField(page, PROMOTION)).toHaveValue('700000')
    await page.keyboard.press('Escape')
    await expectBoard(page, raised)

    await type(totalField(page), '1000000')
    const lowered = { ...raised, total: 1_000_000, rest: 160_000 }
    await expectBoard(page, lowered)
    await type(totalField(page), '800000')
    await expectSays(ribbon(page).getByRole('alert'), `Сначала верните 40 000 ₽ в «${REST}».`)
    await page.keyboard.press('Escape')
    await expectBoard(page, lowered)

    await reach(treemap(page).getByRole('button', { name: EXPERTS }))
    await page.keyboard.press('Enter')
    await expectSelected(page, EXPERTS)

    const save = page.getByRole('button', { name: 'Сохранить черновик' })
    await reach(save)
    await page.keyboard.press('Enter')
    await expect(page.getByText('Всё сохранено')).toBeVisible()
    await expect(save, 'a save keeps the focus').toBeFocused()
    await page.reload()
    await expectBoard(page, lowered)
  })

  test('scenario 14: EARS-1011 — of two windows the second save is refused and keeps what was typed', async ({
    page,
    context,
  }) => {
    await createBudget(page)
    await totalField(page).fill('500000')
    await totalField(page).press('Enter')
    for (const article of [CONTENT, EXPERTS]) {
      await page.getByRole('combobox', { name: 'Добавить статью' }).click()
      await page.getByRole('option', { name: article }).click()
    }
    await page.getByRole('button', { name: 'Сохранить черновик' }).click()
    await expect(page.getByText('Всё сохранено')).toBeVisible()
    const second = await context.newPage()
    await second.setViewportSize({ width: 2560, height: 1440 })
    await second.goto(page.url())
    await expect(totalField(second)).toBeVisible()

    await totalField(page).fill('900000')
    await totalField(page).press('Enter')
    await page.getByRole('button', { name: 'Сохранить черновик' }).click()
    await expect(page.getByText('Всё сохранено')).toBeVisible()

    await totalField(second).fill('700000')
    await totalField(second).press('Enter')
    await second.getByRole('button', { name: 'Сохранить черновик' }).click()
    const refused = second.getByRole('alert').filter({ hasText: 'Черновик не сохранён' })
    await expect(refused).toContainText('изменили после того, как вы его открыли')
    await expect.poll(async () => plain(await totalField(second).inputValue())).toBe('700 000')
    await expect(second.getByText('Есть несохранённые изменения')).toBeVisible()

    // three entries the board refuses, each of which keeps what was typed
    await amountField(second, CONTENT).fill('9000000')
    await amountField(second, CONTENT).press('Enter')
    await shareField(second, EXPERTS).fill('абв')
    await shareField(second, EXPERTS).press('Enter')
    await totalField(second).fill('где')
    await totalField(second).press('Enter')
    await expect(row(second, CONTENT).getByRole('alert')).toContainText('Не хватает')
    await expect(row(second, EXPERTS).getByRole('alert')).toHaveText('Введите число.')
    const invalid = second.locator('main [aria-invalid=true]')
    await expect(invalid).toHaveCount(3)

    // nothing was written over the first one, and the saved draft comes on the author's word
    await page.reload()
    await expect.poll(async () => plain(await totalField(page).inputValue())).toBe('900 000')
    await refused.getByRole('button', { name: 'Загрузить сохранённый черновик' }).click()
    await expect(refused).toHaveCount(0)
    await expect.poll(async () => plain(await totalField(second).inputValue())).toBe('900 000')
    // nothing of what was refused outlives the draft it was typed into
    await expect(invalid).toHaveCount(0)
    await expect(amountField(second, CONTENT)).toHaveValue('0')
    await expect(shareField(second, EXPERTS)).toHaveValue('0')
    await expect(row(second, CONTENT).getByRole('alert')).toHaveCount(0)
    await expect(second.getByText('Всё сохранено')).toBeVisible()
    await second.close()
  })

  test('scenario 1: EARS-1014/1007 — an article keeps its colour, and a drag on a phone shows both sides', async ({
    page,
  }) => {
    await createBudget(page)
    await totalField(page).fill('1200000')
    await totalField(page).press('Enter')
    for (const [article, amount] of [
      [CONTENT, '420000'],
      [EXPERTS, '300000'],
      [PROMOTION, '120000'],
    ] as const) {
      await page.getByRole('combobox', { name: 'Добавить статью' }).click()
      await page.getByRole('option', { name: article }).click()
      await amountField(page, article).fill(amount)
      await amountField(page, article).press('Enter')
    }
    const palette = async () => [
      await coloursOf(page, CONTENT),
      await coloursOf(page, EXPERTS),
      await coloursOf(page, PROMOTION),
    ]
    const before = await palette()
    for (const step of [0, 1]) {
      const its = before.map((colours) => colours[step])
      expect(new Set(its).size, 'each article its own').toBe(ARTICLES.length)
    }

    // Straight from a field, without Enter: the press counts with what was typed in it.
    await amountField(page, EXPERTS).fill('400000')
    const track = (await table(page).locator('[data-slot=slider-track]').first().boundingBox())!
    await page.mouse.click(track.x + track.width * 0.7, track.y + track.height / 2)
    await expect
      .poll(async () => plain(await amountField(page, CONTENT).inputValue()), 'stops at the reach')
      .toBe(grouped(680_000))
    expect(plain(await amountField(page, EXPERTS).inputValue())).toBe(grouped(400_000))
    const reach = table(page).locator('[data-slot=slider-reach]').first()
    await expect
      .poll(async () => (await reach.boundingBox())!.width / track.width, 'the reach of the line')
      .toBeCloseTo(680 / 1_200, 2)

    await amountField(page, CONTENT).fill('200000')
    await amountField(page, CONTENT).press('Enter')
    expect(await palette(), 'amounts do not change it').toEqual(before)
    await page.getByRole('button', { name: 'Сохранить черновик' }).click()
    await expect(page.getByText('Всё сохранено')).toBeVisible()
    await page.reload()
    await expect.poll(palette, 'nor does a reload').toEqual(before)

    await page.setViewportSize({ width: 390, height: 844 })
    const bar = ribbon(page).locator('[data-segment]').first().locator('..')
    const handle = edge(page, EXPERTS, PROMOTION)
    await ribbon(page).locator('[data-segment]').filter({ hasText: EXPERTS }).click()
    await handle.scrollIntoViewIfNeeded()
    const [at, still] = [(await handle.boundingBox())!, (await bar.boundingBox())!]
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - still.width / 12, y, { steps: 6 })
    const inHand = ribbon(page).locator('[data-in-hand]')
    await expect(inHand).toContainText(`${EXPERTS}: `)
    await expect(inHand).toContainText(`${PROMOTION}: `)
    for (const figures of await inHand.getByText('→').all()) {
      await expect(figures).toBeInViewport({ ratio: 1 })
    }
    expect((await bar.boundingBox())!.y, 'the ribbon stays under the finger').toBe(still.y)
    await page.mouse.up()
    await expect(inHand).toBeHidden()
  })

  test('scenario 1: EARS-1014 — a flat area of the treemap shows its number and that it is selected', async ({
    page,
  }) => {
    await createBudget(page)
    await totalField(page).fill('1200000')
    await totalField(page).press('Enter')
    for (const [article, amount] of [
      [CONTENT, '900000'],
      [EXPERTS, '290000'],
      [PROMOTION, '10000'],
    ] as const) {
      await page.getByRole('combobox', { name: 'Добавить статью' }).click()
      await page.getByRole('option', { name: article }).click()
      await amountField(page, article).fill(amount)
      await amountField(page, article).press('Enter')
    }
    const flat = treemap(page).locator('[data-cell]').filter({ hasText: PROMOTION })
    await expect
      .poll(async () => (await flat.boundingBox())!.height, 'the area is a flat one')
      .toBeLessThan(22)
    await flat.click()
    await expectSelected(page, PROMOTION)
    const number = flat.getByText(/^\d+$/)
    await expect(number).toBeVisible()
    // «x y blur spread» of each layer: a spread is a frame all round, and it would cover the number
    const marks = await flat.evaluate((area) =>
      [
        ...getComputedStyle(area, '::after').boxShadow.matchAll(
          /(-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px (-?[\d.]+)px/g,
        ),
      ]
        .map((layer) => layer.slice(1).map(Number))
        .filter((layer) => layer.some((length) => length !== 0)),
    )
    expect(marks, 'the selection is one bar at the left').toEqual([[3, 0, 0, 0]])
    const ink = (one: Locator) => one.evaluate((element) => getComputedStyle(element).color)
    expect(await ink(number), 'under the pointer the number is as dark as the name').toBe(
      await ink(flat),
    )
    const [area, figure] = [(await flat.boundingBox())!, (await number.boundingBox())!]
    expect(figure.x - area.x, 'the number starts after the bar').toBeGreaterThanOrEqual(3)
    expect(figure.y, 'and is not cut above').toBeGreaterThanOrEqual(area.y)
    expect(figure.y + figure.height, 'nor below').toBeLessThanOrEqual(area.y + area.height)
  })

  test('scenario 1: EARS-1006 — on a tablet the whole draft is read without a sideways scroll (#785)', async ({
    page,
  }) => {
    await createBudget(page)
    await totalField(page).fill('1200000')
    await totalField(page).press('Enter')
    for (const [article, amount] of [
      [CONTENT, '420000'],
      [EXPERTS, '300000'],
      [PROMOTION, '120000'],
    ] as const) {
      await page.getByRole('combobox', { name: 'Добавить статью' }).click()
      await page.getByRole('option', { name: article }).click()
      await amountField(page, article).fill(amount)
      await amountField(page, article).press('Enter')
    }
    const form = page.getByRole('form', { name: 'Переместить деньги' })
    const places = [
      form.getByLabel('Откуда'),
      form.getByLabel('Куда', { exact: true }),
      table(page).getByLabel('Разницу в строке брать из и возвращать в'),
    ]
    const heads = table(page).getByRole('columnheader')

    for (const width of [820, 768, 1024]) {
      await page.setViewportSize({ width, height: 1180 })
      // Neither the page nor a box inside these two sections hides anything sideways.
      const hidden = await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            '[aria-labelledby=budget-articles] :is(div, input), [aria-label="Переместить деньги"] input',
          ),
        ]
          .filter(
            (box) =>
              box.scrollWidth > box.clientWidth + 1 &&
              getComputedStyle(box).overflowX !== 'visible',
          )
          .map((box) => box.getAttribute('aria-label') ?? box.className),
      )
      expect(hidden, `${width}: nothing is cut or scrolls sideways`).toEqual([])
      for (const article of ARTICLES) {
        for (const cell of [amountField(page, article), shareField(page, article)]) {
          await cell.scrollIntoViewIfNeeded()
          await expect(cell, `${width}: ${article}`).toBeInViewport({ ratio: 1 })
        }
        await expect(row(page, article).getByText('трат нет')).toBeInViewport({ ratio: 1 })
      }
      for (const place of places) {
        await expectSays(place, '₽')
        const cut = await place
          .locator('span')
          .evaluateAll((parts) =>
            parts.some((part) => part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0),
          )
        expect(cut, `${width}: the name and the amount are whole`).toBe(false)
      }
    }

    // On the accepted laptop screen it is still a table.
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(heads).toHaveCount(5)
    // On the widest one the last move stands between the heading and the source of the table.
    await page.setViewportSize({ width: 2560, height: 1440 })
    const heading = table(page).getByRole('heading', { name: 'Статьи' })
    const boxes = [heading, lastMove(page), places[2]].map((one) => one.boundingBox())
    const [title, move, source] = (await Promise.all(boxes)).map((box) => box!)
    expect(move.x).toBeGreaterThanOrEqual(title.x + title.width)
    expect(source.x).toBeGreaterThanOrEqual(move.x + move.width)
  })
})
