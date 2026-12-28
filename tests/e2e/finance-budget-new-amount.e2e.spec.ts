import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { closePlatformDb } from '@/lib/platform/db/client'

import {
  answersOf,
  article,
  at,
  dayAt,
  dayWords,
  drafted,
  objects,
  PEOPLE,
  removeAll,
  seedAll,
  signedIn,
  voteOn,
  type Article,
  type Who,
} from './support/budget-vote'
import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 746, issue #770: a new amount inside the vote, cancelling with and without articles in
 * force, and starting over. Acceptance scenarios 5, 11 and 12, except what waits for #772: the
 * closing of a budget and a change proposal (in 11 the closing, with or without a vote, and the
 * other budget for the same days; in 12 every sentence about a change).
 *
 * What no lower tier can say: where the focus goes when it leaves the amount while parts of the
 * sheet go away, and what a page opened before the change does with an answer.
 *
 * Needs the same stand as `finance-budget-vote.e2e.spec.ts`:
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-budget-new-amount.e2e.spec.ts --workers=1
 */
const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)

/** The grouping of the figures is a no-break space; a reader sees a space. */
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim()
const textOf = async (target: Locator) => plain(await target.innerText())
const expectSays = (target: Locator, words: string) =>
  expect.poll(() => textOf(target)).toContain(words)

const region = (page: Page, name: string | RegExp) => page.getByRole('region', { name })
const row = (page: Page, key: Article) =>
  region(page, 'Статьи и ответы')
    .locator('tbody')
    .getByRole('row')
    .filter({ hasText: article(key) })
const answer = (page: Page, key: Article, name: string) =>
  page
    .getByRole('group', { name: `Ваш ответ: ${article(key)}` })
    .getByRole('button', { name, exact: true })
const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true })
const segment = (page: Page, name: string) => page.locator(`[data-segment][aria-label^="${name}:"]`)

async function expectTold(page: Page, words: string) {
  await expect
    .poll(async () =>
      (await page.locator('[data-sonner-toast]').allInnerTexts()).map(plain).join('\n'),
    )
    .toContain(words)
}
/** The act is recorded and the board of the vote has been read again: nothing waits any more. */
async function expectToast(page: Page, words: string) {
  await expectTold(page, words)
  await expect(page.locator('main [aria-disabled=true]')).toHaveCount(0)
}

async function changing(page: Page, key: Article) {
  await button(page, `Изменить сумму: ${article(key)}`).click()
  const sheet = page.getByRole('dialog', { name: 'Изменить сумму' })
  const amount = sheet.getByRole('textbox', { name: 'Новая сумма' })
  const reason = sheet.getByRole('textbox', { name: 'Причина' })
  await expectSays(sheet, 'Новый срок — до')
  return { sheet, amount, reason }
}

async function cancel(page: Page) {
  await button(page, 'Отменить голосование').click()
  await button(
    page.getByRole('alertdialog', { name: 'Отменить голосование?' }),
    'Отменить голосование',
  ).click()
  await expectToast(page, 'Голосование отменено')
}

test.describe('a new amount inside the vote, and a cancelled one (spec 746, #770)', () => {
  test.skip(!ready, 'AUTH_SECRET or PLATFORM_DATABASE_URL is not set for this stand')

  const opened: Page[] = []

  test.beforeAll(seedAll)
  test.afterAll(async () => {
    try {
      await removeAll()
    } finally {
      await closePlatformDb()
    }
  })
  test.beforeEach(() => test.setTimeout(180_000))
  test.afterEach(async () => {
    for (const page of opened.splice(0)) await page.context().close()
  })

  /** A page of its own session, open on the board; closed with the test. */
  async function as(
    browser: Browser,
    baseURL: string | undefined,
    who: Who,
    budgetId: number,
  ): Promise<Page> {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    opened.push(page)
    await signInAsPlatformMember(context, baseURL as string, signedIn(who))
    await page.goto(`/p/finance/budgets/${budgetId}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    return page
  }

  test('scenario 5: EARS-1020/1022 — the author lowers an amount, and only that article is voted on anew', async ({
    browser,
    baseURL,
  }) => {
    // Opened three days ago, so that the new term is another day than the first one.
    const budget = await voteOn({}, { opened: at(-3, '10:00'), deadlineOn: dayAt(4) })
    await budget.says('anna', {}, at(-2, '10:00'))
    await budget.says('gleb', { platform: objects('Хостинг уже оплачен') }, at(-2, '11:00'))
    const stale = await as(browser, baseURL, 'boris', budget.id)
    await expectSays(row(stale, 'platform'), '200 000 ₽')
    await expect(button(stale, `Изменить сумму: ${article('platform')}`)).toHaveCount(0)

    const page = await as(browser, baseURL, 'igor', budget.id)
    const { sheet, amount, reason } = await changing(page, 'platform')
    await amount.fill('120000')
    await amount.press('Tab')
    await expectSays(sheet, 'Разница −80 000 ₽')
    await expectSays(sheet, 'Останется в «Не распределено» 80 000 ₽')
    await expectSays(sheet, `Новый срок — до ${dayWords(dayAt(7))}.`)
    // without a reason nothing is sent
    await button(sheet, 'Изменить сумму').click()
    await expectSays(sheet, 'Напишите, почему меняете сумму.')
    await reason.fill('Нашли хостинг дешевле')
    await button(sheet, 'Изменить сумму').click()
    await expectToast(page, `Новая сумма статьи «${article('platform')}»: 120 000 ₽`)
    await expect(sheet).toHaveCount(0)
    await expect(button(page, `Изменить сумму: ${article('platform')}`)).toBeFocused()

    const now = region(page, 'Что согласовано сейчас')
    await expectSays(now, 'Не распределено 80 000₽')
    await expect(segment(page, 'Не распределено')).toHaveAttribute('aria-label', /80\s000/)
    const platform = row(page, 'platform')
    await expectSays(platform, '120 000 ₽')
    await expectSays(platform, 'было 200 000 ₽')
    await expectSays(platform, 'Причина: Нашли хостинг дешевле')
    await expectSays(platform, `Против прежней суммы 200 000 ₽: ${PEOPLE.gleb}`)
    await expectSays(platform, '0 из 7 за')
    await expectSays(platform, `Срок — до конца ${dayWords(dayAt(7))}.`)
    // the other articles keep their answers and their term
    await expectSays(row(page, 'content'), '2 из 7 за')
    await expectSays(row(page, 'content'), `Срок — до конца ${dayWords(dayAt(4))}.`)
    const threads = region(page, /^Возражения и ответы/)
    await expectSays(threads, 'Возражения против прежних сумм')
    await expectSays(threads, 'Хостинг уже оплачен')
    await expectSays(region(page, 'История'), 'Сумма статьи изменена')

    // The page that was open before the change: refused, and shown the new amount.
    await answer(stale, 'platform', 'Согласен').click()
    await expect(stale.getByText(/изменили после того, как вы открыли страницу/)).toBeVisible()
    await expectSays(row(stale, 'platform'), '120 000 ₽')
    expect(await answersOf('boris', budget.id)).toEqual([])
    await answer(stale, 'platform', 'Согласен').click()
    await expectToast(stale, `Ответ записан: ${article('platform')}, согласен`)
    await expectSays(row(stale, 'platform'), '1 из 7 за')
  })

  test('scenario 5: EARS-1022 — more than there is stays refused at the field', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn()
    await budget.changes('editing', 20_000, 'Смонтируем проще')
    const page = await as(browser, baseURL, 'igor', budget.id)
    const { sheet, amount, reason } = await changing(page, 'platform')
    await amount.fill('240001')
    await amount.press('Tab')
    const refusal = sheet.getByRole('alert')
    await expectSays(refusal, 'В «Не распределено» свободно 40 000 ₽, а нужно 40 001 ₽')
    await reason.fill('Хостинг подорожал')
    await button(sheet, 'Изменить сумму').click()
    await expect(amount).toBeFocused()
    await expectSays(sheet, 'сейчас 200 000 ₽')

    // exactly what there is may be taken
    await amount.fill('240000')
    await amount.press('Tab')
    await expect(refusal).toHaveCount(0)
    await button(sheet, 'Изменить сумму').click()
    await expectToast(page, `Новая сумма статьи «${article('platform')}»: 240 000 ₽`)
    await expectSays(row(page, 'platform'), 'было 200 000 ₽')
  })

  test('scenario 5: EARS-1022/1025/1035 — five yes to the new amount, and the term over: 1 120 000 in force', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({}, { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) })
    const five = ['anna', 'boris', 'vera', 'gleb', 'dina'] as const
    for (const who of five) {
      await budget.says(
        who,
        who === 'gleb' ? { platform: objects('Дорого') } : {},
        at(-12, '10:00'),
      )
    }
    await budget.changes('platform', 120_000, 'Нашли хостинг дешевле', at(-11, '10:00'))
    for (const who of five) await budget.says(who, {}, at(-10, '10:00'))
    const page = await as(browser, baseURL, 'igor', budget.id)
    await expectSays(region(page, 'Что согласовано'), 'Вступило в силу 1 120 000₽')
    await expectSays(region(page, 'Что согласовано'), 'Не распределено 80 000₽')
    await expect(page.locator('main').getByText('Утверждён', { exact: true })).toBeVisible()
    await page.goto('/p/finance/budgets')
    const listed = page
      .getByRole('row')
      .filter({ has: page.locator(`a[href="/p/finance/budgets/${budget.id}"]`) })
    await expectSays(listed, 'Утверждён')
    await expectSays(listed, '1 120 000')
  })

  test('EARS-1022: the focus goes where it is sent although parts of the sheet go away with it', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({ lines: { content: 100_000, experts: 50_000 } })
    const page = await as(browser, baseURL, 'igor', budget.id)
    const { sheet, amount, reason } = await changing(page, 'content')
    const out = button(sheet, 'Снять статью с голосования')
    const leave = [() => page.keyboard.press('Tab'), () => reason.click()]
    for (const away of leave) {
      // Each one removes what the one before it showed: the refusal, then one of the two texts.
      await amount.fill('100001')
      await away()
      await expect(reason).toBeFocused()
      await expect(sheet.getByRole('alert')).toBeVisible()
      await amount.fill('0')
      await away()
      await expect(out).toBeVisible()
      await expect(sheet.getByRole('alert')).toHaveCount(0)
      await expect(reason).toBeFocused()
      await amount.fill('60000')
      await away()
      await expect(out).toHaveCount(0)
      await expect(reason).toBeFocused()
    }
    // the amount follows the thumb while it is held
    const thumb = (await sheet.getByRole('slider').boundingBox())!
    await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2)
    await page.mouse.down()
    await page.mouse.move(thumb.x - 40, thumb.y + thumb.height / 2, { steps: 4 })
    await expect(amount).not.toHaveValue(/^60\s000$/)
    const held = await amount.inputValue()
    await page.mouse.up()
    await expect(amount).toHaveValue(held)
  })

  test('EARS-1022: zero is sent only by a press on the button that named it', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({ lines: { content: 100_000, experts: 50_000 } })
    const page = await as(browser, baseURL, 'igor', budget.id)
    const sent: string[] = []
    page.on('request', (request) => {
      if (/\/rounds\/\d+\/amounts$/.test(request.url())) sent.push(request.postData() ?? '')
    })
    const { sheet, amount, reason } = await changing(page, 'content')
    const send = button(sheet, 'Изменить сумму')
    const out = button(sheet, 'Снять статью с голосования')
    const forGood = sheet.getByText(/вернуть её сюда будет нельзя/)
    await reason.fill('Делаем сами')
    const box = (await send.boundingBox())!
    // Each press begins with the zero still being typed, and turns the button into the other one.
    const presses = [
      () => send.click(),
      () => send.dblclick(),
      async () => {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
        await page.mouse.down()
        await expect(out).toBeVisible()
        await page.mouse.up()
      },
      () => amount.press('Enter'),
    ]
    for (const press of presses) {
      await amount.fill('0')
      await expect(forGood).toHaveCount(0)
      await press()
      await expect(forGood).toBeVisible()
      // Long enough for the check that goes before the act, and for the act.
      await page.waitForTimeout(1_000)
      expect(sent).toEqual([])
      await expect(out).toBeEnabled()
      await amount.fill('60000')
      await amount.press('Tab')
      await expect(send).toBeVisible()
    }
    await amount.fill('0')
    await send.click()
    await expect(forGood).toBeVisible()
    await out.click()
    await expectToast(page, `Статья «${article('content')}» снята с голосования`)
    expect(sent).toHaveLength(1)
  })

  test('EARS-1022: a vote cancelled meanwhile refuses the amount once, and leaves nothing to send', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({ lines: { content: 100_000, experts: 50_000 } })
    const page = await as(browser, baseURL, 'igor', budget.id)
    const { sheet, amount, reason } = await changing(page, 'content')
    await amount.fill('60000')
    await amount.press('Tab')
    await expectSays(sheet, 'Разница −40 000 ₽')
    await reason.fill('Снимем сами')
    await budget.cancels()
    const send = button(sheet, 'Изменить сумму')
    await send.click()
    const refusal = sheet.getByRole('alert')
    await expect(refusal).toHaveText('Сумма не изменена: голосование отменено.')
    await expect(refusal).toBeFocused()
    await expect(send).toHaveCount(0)
    await expect(sheet.getByText(/Новый срок|перестанут учитываться|начнётся заново/)).toHaveCount(
      0,
    )
    await expectSays(sheet, 'Снимем сами')
    await sheet.getByRole('button', { name: 'Закрыть' }).last().click()
    await expect(sheet).toHaveCount(0)
  })

  test('EARS-1020/1022: an amount changed meanwhile refuses this one, and the focus stays at the button', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({ lines: { content: 100_000, experts: 50_000 } })
    const page = await as(browser, baseURL, 'igor', budget.id)
    const { sheet, amount, reason } = await changing(page, 'content')
    await amount.fill('60000')
    await amount.press('Tab')
    await expectSays(sheet, 'Разница −40 000 ₽')
    await reason.fill('Снимем сами')
    await budget.changes('content', 70_000, 'С другой страницы')
    const send = button(sheet, 'Изменить сумму')
    await send.click()
    await expect(sheet.getByText(/изменили после того, как вы открыли страницу/)).toHaveCount(1)
    await expect(send).toBeEnabled()
    await expect(send).toBeFocused()
    await expect(reason).toHaveValue('Снимем сами')
    // This one can be cured: what the change would do now is said, and it can be sent.
    await expectSays(sheet, 'Разница −10 000 ₽')
    await expect(sheet.getByText(/Новый срок/)).toBeVisible()
  })

  test('scenario 11: EARS-1004/1021/1022 — nothing approved: cancelled, corrected, voted on again', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({ lines: { content: 100_000, experts: 50_000, editing: 30_000 } })
    await budget.says('anna', { experts: objects('Дорого') })
    await budget.changes('experts', 40_000, 'Один эксперт согласен на меньшее')
    const page = await as(browser, baseURL, 'igor', budget.id)
    // one article is taken out on the way: its money is nobody's in the new draft too
    const { sheet, amount, reason } = await changing(page, 'editing')
    await amount.fill('0')
    await amount.press('Tab')
    await reason.fill('Смонтируем сами')
    await button(sheet, 'Снять статью с голосования').click()
    await expectToast(page, `Статья «${article('editing')}» снята с голосования`)
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await expectSays(row(page, 'editing'), 'Снята с голосования')

    await cancel(page)
    await expectSays(
      page.locator('main'),
      'Голосование отменено, ни одна статья не вступила в силу',
    )
    const over = region(page, 'Что было на голосовании')
    await expectSays(over, 'Ничего не вступило в силу')
    // 100 000 + 40 000: what was on the vote, not the whole budget it was a part of
    await expectSays(over, 'Было на согласовании 140 000₽ Статей: 2, весь бюджет 180 000 ₽')
    await button(page, 'Исправить и предложить снова').click()
    await expectTold(page, 'Черновик открыт')

    // the previous lines and amounts, all of them to be changed
    const sum = (key: Article) => page.getByRole('textbox', { name: `Сумма: ${article(key)}` })
    await expect(sum('content')).toHaveValue(/^100\s000$/)
    await expect(sum('experts')).toHaveValue(/^40\s000$/)
    await expect(page.getByRole('textbox', { name: 'Общая сумма' })).toHaveValue(/^180\s000$/)
    await expectSays(page.locator('main'), 'Не распределено 40 000')
    const earlier = region(page, 'Отменённые голосования')
    await expect(earlier.getByRole('button')).toHaveCount(1)
    await expectSays(earlier, ', 140 000 ₽, весь бюджет 180 000 ₽')

    await button(page, 'Название и период').click()
    const details = page.getByRole('dialog', { name: 'Название и период' })
    const last = details.getByLabel('Последний день')
    const year = (await last.inputValue()).slice(0, 4)
    await last.fill(`${year}-11-30`)
    await button(details, 'Сохранить').click()
    await expect(details).toHaveCount(0)
    await expectSays(page.locator('main'), `30 ноября ${year}`)
    for (const [key, typed] of [
      ['content', '120000'],
      ['experts', '60000'],
    ] as const) {
      await sum(key).fill(typed)
      await sum(key).press('Enter')
    }
    await button(page, 'Сохранить черновик').click()
    await expectSays(page.locator('main'), 'Всё сохранено')

    const open = async () => {
      await button(page, 'Открыть голосование').click()
      const asked = page.getByRole('dialog', { name: 'Открыть голосование' })
      await button(asked, 'Открыть голосование').click()
      await expect(region(page, 'Что согласовано сейчас')).toBeVisible()
    }
    await open()
    await expectSays(row(page, 'content'), '120 000 ₽')
    for (const key of ['content', 'experts'] as const) {
      await expectSays(row(page, key), '0 из 7 за')
    }
    expect(await answersOf('anna', budget.id)).toEqual([])
    // the first vote is still in the history, as it was voted
    await earlier.getByRole('button').click()
    await expectSays(earlier, `${article('content')} 100 000 ₽ ${PEOPLE.anna}: согласен`)
    // the last amount with the former one, why it changed, and what was held against the former
    await expectSays(earlier, `${article('experts')} 40 000 ₽ было 50 000 ₽ Новая сумма с`)
    await expectSays(earlier, 'Причина: Один эксперт согласен на меньшее')
    const former = earlier.getByRole('region', { name: 'Возражения против прежних сумм' })
    await expectSays(former, `${article('experts')}, прежняя сумма 50 000 ₽ ${PEOPLE.anna}`)
    await expectSays(former, 'Дорого')
    await expectSays(earlier, `${article('editing')} снята с голосования`)

    await cancel(page)
    await button(page, 'Исправить и предложить снова').click()
    await expectTold(page, 'Черновик открыт')
    await expect(earlier.getByRole('button')).toHaveCount(2)
  })

  test('scenario 14: EARS-1011 — a stale name and period is refused, and the saved draft comes on demand', async ({
    browser,
    baseURL,
  }) => {
    const draft = await drafted({ lines: { content: 100_000, experts: 50_000 } })
    const [first, second] = [
      await as(browser, baseURL, 'igor', draft.id),
      await as(browser, baseURL, 'igor', draft.id),
    ]
    const details = async (page: Page) => {
      await button(page, 'Название и период').click()
      const sheet = page.getByRole('dialog', { name: 'Название и период' })
      return { sheet, name: sheet.getByRole('textbox', { name: 'Название' }) }
    }
    const before = await details(second)
    const one = await details(first)
    await one.name.fill('Весенний цикл')
    await button(one.sheet, 'Сохранить').click()
    await expect(one.sheet).toHaveCount(0)

    await before.name.fill('Осенний цикл')
    await button(before.sheet, 'Сохранить').click()
    const refusal = before.sheet.getByRole('alert')
    await expectSays(refusal, 'изменили после того, как вы его открыли')
    await expectSays(refusal, 'То, что введено в этой форме, пропадёт.')
    await expect(before.name).toHaveValue('Осенний цикл')
    await button(refusal, 'Загрузить сохранённый черновик').press('Enter')
    await expect(before.name).toHaveValue('Весенний цикл')
    await expect(refusal).toHaveCount(0)
    await expect(before.name).toBeFocused()
    await before.name.fill('Осенний цикл')
    await button(before.sheet, 'Сохранить').click()
    await expect(before.sheet).toHaveCount(0)
    await expect(second.getByRole('heading', { level: 1 })).toHaveText('Осенний цикл')
  })

  test('scenario 12: EARS-1004/1021/1035 — cancelled with articles in force: they stay, the rest is undistributed', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({}, { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) })
    for (const who of ['anna', 'boris', 'vera', 'egor'] as const) {
      await budget.says(who, {}, at(-12, '10:00'))
    }
    await budget.says('gleb', { platform: objects('Хостинг уже оплачен') }, at(-12, '11:00'))
    const page = await as(browser, baseURL, 'igor', budget.id)
    await expectSays(region(page, 'Что согласовано сейчас'), 'Уже в силе 1 000 000₽')
    // what has passed is no open article any more
    await expect(button(page, `Изменить сумму: ${article('content')}`)).toHaveCount(0)
    await expect(button(page, `Изменить сумму: ${article('platform')}`)).toBeVisible()

    await cancel(page)
    const result = region(page, 'Что согласовано')
    await expectSays(result, 'Вступило в силу 1 000 000₽')
    await expectSays(result, 'Не распределено 200 000₽ Это сумма несогласованной статьи')
    await expectSays(row(page, 'platform'), 'Не согласована')
    await expect(
      page.locator('main').getByText('Утверждён частично', { exact: true }),
    ).toBeVisible()
    // with something in force nobody starts over
    await expect(button(page, 'Исправить и предложить снова')).toHaveCount(0)
  })

  test('EARS-1035: money of no article and of a left out one are two sums under two names', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({}, { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) })
    for (const who of ['anna', 'boris', 'vera', 'egor'] as const) {
      await budget.says(who, {}, at(-12, '10:00'))
    }
    await budget.says('gleb', { platform: objects('Хостинг уже оплачен') }, at(-12, '11:00'))
    await budget.changes('platform', 120_000, 'Нашли хостинг дешевле', at(-11, '10:00'))
    await budget.cancels()
    const page = await as(browser, baseURL, 'igor', budget.id)
    await expectSays(
      region(page, 'Что согласовано'),
      'Не распределено 200 000₽ Из них 120 000 ₽ — несогласованные статьи, 80 000 ₽ — без статьи',
    )
    await expect(segment(page, 'Без статьи')).toHaveAttribute('aria-label', /80\s000/)
    await expect(segment(page, 'Не распределено')).toHaveCount(0)
    await expect(page.locator('[data-cell][aria-label^="Без статьи:"]')).toHaveCount(1)
  })

  test('scenario 12: EARS-1035 — the period ends with an article open: closed, and what was in force stays', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn(
      { days: [dayAt(-40), dayAt(-1)], lines: { content: 100_000, experts: 50_000 } },
      { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) },
    )
    for (const who of ['anna', 'boris', 'vera', 'egor'] as const) {
      await budget.says(who, who === 'egor' ? { experts: objects('Дорого') } : {}, at(-12, '10:00'))
    }
    const page = await as(browser, baseURL, 'igor', budget.id)
    await expect(page.locator('main').getByText('Закрыт', { exact: true })).toBeVisible()
    await expectSays(row(page, 'experts'), 'Не согласована')
    await expectSays(row(page, 'content'), 'Согласована')
    const result = region(page, 'Что согласовано')
    await expectSays(result, 'Вступило в силу 100 000₽')
    await expectSays(result, 'Не распределено 50 000₽')
    await expect(page.getByRole('button', { name: /^Изменить сумму/ })).toHaveCount(0)
    await expect(button(page, 'Отменить голосование')).toHaveCount(0)
  })
})
