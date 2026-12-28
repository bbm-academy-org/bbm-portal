import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { closePlatformDb } from '@/lib/platform/db/client'

import {
  ABSTAINS,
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
  SEVEN,
  signedIn,
  voteOn,
  type Article,
  type Who,
} from './support/budget-vote'
import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 746 §B and §C (issues #769 and #788): opening a vote, voting and the result on the board,
 * acceptance scenarios 2, 3, 4 and 6 and the vote's part of 14, once with the keyboard alone.
 *
 * What no lower tier can say: which row is painted, where the focus stands once a dialog or a
 * whole column is gone, and what two open pages of one voter do to each other.
 *
 * Needs a stand of a branch database: `AUTH_SECRET` (to mint the sessions) and the overall
 * limit `pnpm dev:seed` writes. It WRITES there: see `support/budget-vote.ts`, which also
 * removes what a run has made.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-budget-vote.e2e.spec.ts --workers=1
 */
const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)
const VOTES = /\/votes$/

/** The grouping of the figures is a no-break space; a reader sees a space. */
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim()
const textOf = async (target: Locator) => plain(await target.innerText())
const expectSays = (target: Locator, words: string) =>
  expect.poll(() => textOf(target)).toContain(words)

const region = (page: Page, name: string | RegExp) => page.getByRole('region', { name })
const votes = (page: Page) => region(page, 'Статьи и ответы')
const row = (page: Page, key: Article) =>
  votes(page)
    .locator('tbody')
    .getByRole('row')
    .filter({ hasText: article(key) })
const answer = (page: Page, key: Article, name: string) =>
  page
    .getByRole('group', { name: `Ваш ответ: ${article(key)}` })
    .getByRole('button', { name, exact: true })
const thread = (page: Page, key: Article) =>
  region(page, /^Возражения и ответы/)
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: article(key), exact: true }) })
const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true })
const whyAgainst = (name: string) => `Почему вы против? Статья «${name}»`
/** The line of a budget in the list. */
async function listed(page: Page, id: number): Promise<Locator> {
  await page.goto('/p/finance/budgets')
  const link = page.locator(`a[href="/p/finance/budgets/${id}"]`)
  return page.getByRole('row').filter({ has: link })
}
const openVote = (page: Page) => button(page, 'Открыть голосование')

/** The act is recorded and the board has been read again: nothing waits any more. */
async function expectToast(page: Page, words: string) {
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: words })).toBeVisible()
  await expect(page.locator('main [aria-disabled=true]')).toHaveCount(0)
}

test.describe('the vote on a budget and its result (spec 746 §B, §C, #769)', () => {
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
    session = signedIn(who),
  ) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    opened.push(page)
    await signInAsPlatformMember(context, baseURL as string, session)
    await page.goto(`/p/finance/budgets/${budgetId}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    return page
  }

  test('scenario 2: EARS-1015/1016/1017/1041/1043/1048 — a vote is opened once the draft is ready', async ({
    browser,
    baseURL,
  }) => {
    // nobody, and one person: the board says why
    for (const [project, people] of [
      ['nobody', 0],
      ['one', 1],
    ] as const) {
      const { id } = await drafted({ project, lines: { content: 100_000 } })
      const page = await as(browser, baseURL, 'igor', id)
      await expect(openVote(page)).toHaveAttribute('aria-disabled', 'true')
      await expectSays(
        region(page, 'Перед голосованием'),
        `Голосовать сегодня могут: ${people}, а нужно не меньше 2`,
      )
    }

    const { id } = await drafted({
      lines: { content: 1_420_000, platform: 200_000 },
      total: 1_700_000,
    })
    const page = await as(browser, baseURL, 'igor', id)
    const voters = region(page, 'Кто голосует: 7')
    for (const who of SEVEN) await expect(voters.getByText(PEOPLE[who])).toHaveCount(1)
    await expectSays(voters, `${PEOPLE.anna} соавтор`)
    await expectSays(voters, `${PEOPLE.boris} инвестор`)
    await expectSays(voters, `${PEOPLE.gleb} автор`)
    await expect(voters.getByText(PEOPLE.kirill)).toHaveCount(0)

    // pressed too early the button leads to what is left; `force`, since it is aria-disabled
    const before = page.locator('#before-vote')
    const save = button(page, 'Сохранить черновик')
    await expectSays(before, 'Не распределено 80 000 ₽')
    await openVote(page).click({ force: true })
    await expect(before).toBeFocused()

    // the first way out: a smaller budget, saved with Enter where the focus has gone
    const total = page.getByRole('textbox', { name: 'Общая сумма' })
    // The panel is at its narrowest here: a way out wraps instead of leaving it.
    const outside = await before.locator('button').evaluateAll((buttons) =>
      buttons.map((one) => {
        const around = one.parentElement!.getBoundingClientRect()
        return Math.max(0, one.getBoundingClientRect().right - around.right)
      }),
    )
    expect(outside).toEqual([0, 0])
    await button(before, 'Уменьшить сумму бюджета до 1 620 000 ₽').click()
    await expect(save).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(openVote(page)).not.toHaveAttribute('aria-disabled')
    await expect(total).toHaveValue(/^1\s620\s000$/)

    // the second: the money goes to «Резерв»
    await total.fill('1700000')
    await total.press('Enter')
    await button(before, 'Перенести 80 000 ₽ в «Резерв»').click()
    await expect(save).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(openVote(page)).not.toHaveAttribute('aria-disabled')

    await openVote(page).click()
    const sheet = page.getByRole('dialog', { name: 'Открыть голосование' })
    await expect(sheet.getByLabel('Последний день срока')).toHaveValue(dayAt(7))
    await button(sheet, 'Открыть голосование').click()
    await expectSays(region(page, 'Что согласовано сейчас'), `Срок до ${dayWords(dayAt(7))}`)
    await expect(row(page, 'reserve')).toContainText(/80\s000/)
    await expect(votes(page).getByRole('textbox')).toHaveCount(0)
    await expect(total).toHaveCount(0)
    const times = region(page, 'Правила этого голосования')
    await expectSays(times, `Срок голосования до ${dayWords(dayAt(7))}`)
    await expectSays(times, 'закреплены при открытии')
    await expectSays(times, 'Срок, который предлагается при открытии 7 дней')
    await expectSays(times, 'Время подумать над ответом 2 дня')
  })

  test('scenario 3: EARS-1018/1019/1020/1043 — one act, one act with an exception, and no vote', async ({
    browser,
    baseURL,
  }) => {
    const { id, roundId } = await voteOn()
    const boris = await as(browser, baseURL, 'boris', id)
    await button(boris, 'Согласен со всем бюджетом').click()
    await expectToast(boris, 'Вы согласились со всем бюджетом')
    const agreed = votes(boris).getByRole('button', {
      name: 'Согласен',
      exact: true,
      pressed: true,
    })
    await expect(agreed).toHaveCount(8)

    const gleb = await as(browser, baseURL, 'gleb', id)
    await button(gleb, 'Согласен, кроме…').click()
    const sheet = gleb.getByRole('dialog', { name: 'Согласен, кроме…' })
    await sheet.getByRole('combobox', { name: article('platform') }).click()
    await gleb.getByRole('option', { name: 'Возражаю' }).click()
    await button(sheet, 'Отправить ответы').click()
    await expect(sheet.getByText('Напишите причину.')).toBeVisible()
    expect(await answersOf('gleb', id), 'an objection without a reason is not recorded').toEqual([])
    await sheet.getByLabel(whyAgainst(article('platform'))).fill('Хостинг уже оплачен')
    await button(sheet, 'Отправить ответы').click()
    await expectToast(gleb, 'Ваши ответы по всему бюджету записаны')
    await expect(sheet).toHaveCount(0)
    await expectSays(row(gleb, 'platform'), '1 из 7 за')
    await expectSays(row(gleb, 'platform'), 'Есть возражение')
    await expectSays(row(gleb, 'content'), '2 из 7 за')
    await expectSays(thread(gleb, 'platform'), 'Хостинг уже оплачен')

    // not on the list: everything is seen, nothing can be answered, the address refuses too
    for (const who of ['zakhar', 'kirill'] as const) {
      const page = await as(browser, baseURL, who, id)
      await expect(votes(page).locator('tbody').getByRole('row')).toHaveCount(8)
      await expectSays(thread(page, 'platform'), 'Хостинг уже оплачен')
      await expect(page.getByText('Вас нет в списке голосующих')).toBeVisible()
      await expect(page.getByRole('group', { name: /^Ваш ответ/ })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^(Согласен|Возражаю)/ })).toHaveCount(0)
      const refused = await page.request.post(`/p/finance/api/budgets/rounds/${roundId}/votes`, {
        data: { whole: { answer: 'yes', version: 1 } },
      })
      expect(refused.status()).toBe(403)
      expect(await refused.text()).toContain('вас нет в списке голосующих')
      expect(await answersOf(who, id)).toEqual([])
    }
  })

  test('scenario 3: EARS-1020 — an answer does not paint its row, only the selection does', async ({
    browser,
    baseURL,
  }) => {
    const { id } = await voteOn()
    const page = await as(browser, baseURL, 'anna', id)
    const paint = async (key: Article) => {
      await page.mouse.move(0, 0)
      return row(page, key).evaluate((element) => [
        getComputedStyle(element).backgroundColor,
        getComputedStyle(element.querySelector('td')!).boxShadow,
      ])
    }
    await votes(page)
      .locator('button[data-article]', { hasText: article('experts') })
      .click()
    await answer(page, 'content', 'Согласен').click()
    await expectToast(page, `Ответ записан: ${article('content')}, согласен`)
    await answer(page, 'platform', 'Воздерживаюсь').click()
    await expectToast(page, `Ответ записан: ${article('platform')}, воздерживаюсь`)
    await expect(answer(page, 'platform', 'Воздерживаюсь')).toHaveAttribute('aria-pressed', 'true')

    const untouched = await paint('services')
    await expect.poll(() => paint('content')).toEqual(untouched)
    await expect.poll(() => paint('platform')).toEqual(untouched)
    const selected = await paint('experts')
    expect(selected[0]).not.toBe(untouched[0])
    expect(selected[1]).not.toBe(untouched[1])

    // On a tablet a row is a card: the bar runs along the card, not along its first cell.
    await page.setViewportSize({ width: 820, height: 1180 })
    await expect(row(page, 'experts')).toHaveCSS('box-shadow', /inset/)
    await expect(row(page, 'experts').locator('td').first()).not.toHaveCSS('box-shadow', /inset/)
    await expect(row(page, 'services')).not.toHaveCSS('box-shadow', /inset/)
  })

  test('scenario 3: EARS-1019 — a dialog over the sheet closes alone and keeps the choices', async ({
    browser,
    baseURL,
  }) => {
    const { id } = await voteOn()
    const page = await as(browser, baseURL, 'anna', id)
    await answer(page, 'content', 'Возражаю').click()
    await page.getByLabel(whyAgainst(article('content'))).fill('Нет сметы')
    await button(page, 'Возразить').click()
    await expectToast(page, `Ответ записан: ${article('content')}, возражаю`)

    await button(page, 'Согласен, кроме…').click()
    const sheet = page.getByRole('dialog', { name: 'Согласен, кроме…' })
    const choice = (key: Article) => sheet.getByRole('combobox', { name: article(key) })
    await expect(choice('content'), 'it begins with the answer given').toHaveText('Возражаю')
    await choice('content').click()
    await page.getByRole('option', { name: 'Согласен', exact: true }).click()
    await choice('experts').click()
    await page.getByRole('option', { name: 'Воздерживаюсь' }).click()
    await button(sheet, 'Отправить ответы').click()
    const question = page.getByRole('alertdialog', { name: 'Заменить ваши ответы?' })
    await expectSays(question, `${article('content')}: сейчас «Возражаю»`)
    await expect(button(question, 'Вернуться')).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(question).toHaveCount(0)
    await expect(sheet).toBeVisible()
    await expect(button(sheet, 'Отправить ответы')).toBeFocused()
    await expect(choice('content')).toHaveText('Согласен')
    await expect(choice('experts')).toHaveText('Воздерживаюсь')
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
    await expect(button(page, 'Согласен, кроме…')).toBeFocused()
    expect(await answersOf('anna', id)).toEqual([`${article('content')}: objection`])
  })

  test('scenario 4: EARS-1017/1025/1026/1027/1029/1031/1035 — articles pass one by one, by an act and by time', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({}, { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) })
    await budget.says('anna', { platform: ABSTAINS }, at(-12, '10:30'))
    await budget.says('boris', {}, at(-12, '12:00'))
    await budget.says('vera', {}, at(-11, '17:20'))
    await budget.says('gleb', { platform: objects('Хостинг уже оплачен') }, at(-10, '09:50'))
    await budget.says(
      'dina',
      { platform: objects('Дорого'), promotion: objects('Не видно учеников') },
      at(-10, '13:05'),
    )
    await budget.says('egor', {}, at(-9, '15:45'))
    // The seventh answer to «Сервисы» brings it into force before the term.
    const silent = { content: null, experts: null, platform: null, promotion: null }
    const rest = { editing: null, support: null, reserve: null }
    await budget.says('zhanna', { ...silent, ...rest, services: ABSTAINS }, at(-9, '16:00'))
    await budget.replies('gleb', 'platform', 'Оплачен до февраля', at(-8, '11:00'))
    await budget.replies('dina', 'promotion', 'План: 60 заявок', at(-7, '12:00'))

    const page = await as(browser, baseURL, 'zhanna', budget.id)
    const now = region(page, 'Что согласовано сейчас')
    await expectSays(now, 'Уже в силе 1 000 000₽')
    await expectSays(now, 'На голосовании 200 000₽')
    await expectSays(now, `Срок был до ${dayWords(dayAt(-6))} Голосование идёт дальше`)
    await expectSays(
      region(page, 'Правила этого голосования'),
      `Срок голосования до ${dayWords(dayAt(-6))}, голосование идёт и после срока`,
    )
    const calm = 'Согласована Принято по сроку. 6 из 7 за, возражений нет.'
    for (const [key, words] of [
      ['content', calm],
      ['experts', calm],
      [
        'platform',
        `Есть возражение Ждёт ответа автора на возражение: ${PEOPLE.dina}. Не хватает голосов: 1.`,
      ],
      [
        'promotion',
        'Согласована Принято по сроку. 5 из 7 за, на возражение автор ответил, решило большинство.',
      ],
      ['editing', calm],
      ['support', calm],
      ['services', 'Согласована Принято досрочно: ответили все. 6 из 7 за, возражений нет.'],
      ['reserve', calm],
    ] as const) {
      await expectSays(row(page, key), words)
    }
    // What is in force takes no more answers, what is open does.
    await expect(page.getByRole('group', { name: /^Ваш ответ/ })).toHaveCount(1)
    await expect(answer(page, 'platform', 'Согласен')).toBeEnabled()

    const history = region(page, 'История').getByRole('listitem')
    await expect(history).toHaveCount(4)
    await expectSays(history.nth(0), 'Принято по сроку')
    await expectSays(history.nth(0), `«${article('promotion')}». Закончилось время подумать`)
    await expectSays(history.nth(1), 'Закончился срок голосования.')
    for (const byTime of [history.nth(0), history.nth(1)]) {
      const told = await textOf(byTime)
      for (const name of Object.values(PEOPLE)) expect(told).not.toContain(name)
    }
    await expectSays(history.nth(2), `«${article('services')}». Последний ответ: ${PEOPLE.zhanna}.`)
  })

  test('scenario 4: EARS-1029/1035 — the seventh answer passes an article, and the term passes more', async ({
    browser,
    baseURL,
  }) => {
    const live = await voteOn()
    const six = SEVEN.filter((who) => who !== 'zhanna')
    for (const who of six) await live.says(who)
    const page = await as(browser, baseURL, 'zhanna', live.id)
    await expectSays(row(page, 'services'), 'Большинство есть Статья пройдёт в конце срока')
    await answer(page, 'services', 'Воздерживаюсь').click()
    const question = page.getByRole('alertdialog', {
      name: 'Ответить и закончить голосование по статье?',
    })
    await expectSays(question, `С вашим ответом пройдёт статья «${article('services')}»`)
    await button(question, 'Ответить').click()
    await expectToast(page, `Вступила в силу статья «${article('services')}»`)
    const now = region(page, 'Что согласовано сейчас')
    await expectSays(now, 'Уже в силе 24 000₽')
    await expectSays(now, 'На голосовании 1 176 000₽')
    await expectSays(votes(page).locator('tfoot'), 'В силе На голосовании 24 000 ₽ 1 176 000 ₽')

    // The term is over, and the time to reconsider of «Продвижение» still runs.
    const past = await voteOn({}, { opened: at(-9, '10:00'), deadlineOn: dayAt(-1) })
    for (const who of ['anna', 'boris', 'vera', 'egor'] as const) {
      await past.says(who, who === 'anna' ? { platform: ABSTAINS } : {}, at(-8, '10:00'))
    }
    await past.says('gleb', { platform: objects('Хостинг уже оплачен') }, at(-8, '11:00'))
    const twice = { platform: objects('Дорого'), promotion: objects('Не видно учеников') }
    await past.says('dina', twice, at(-8, '12:00'))
    await past.replies('dina', 'promotion', 'План: 60 заявок', new Date(Date.now() - 3_600_000))
    const later = await as(browser, baseURL, 'dina', past.id)
    await expectSays(region(later, 'Что согласовано сейчас'), 'Уже в силе 880 000₽')
    await expectSays(row(later, 'promotion'), 'Автор ответил Вы можете подумать над ответом до')
  })

  test('scenario 6: EARS-1027/1029 — rows 12 and 13: the author is told that the second reply passes the article', async ({
    browser,
    baseURL,
  }) => {
    const past = { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) }
    const replied = async (first: Date) => {
      const budget = await voteOn({ lines: { content: 100_000 } }, past)
      for (const who of SEVEN.slice(0, 5)) await budget.says(who, {}, at(-12, '10:00'))
      await budget.says('egor', { content: objects('Дорого') }, at(-12, '11:00'))
      await budget.replies('egor', 'content', 'Вот смета', first)
      return budget
    }
    // Row 12 while the time runs: the reworded objection is answered, and one word is left.
    const running = await replied(new Date(Date.now() - 3_600_000))
    await running.says('egor', { content: objects('Дороже, чем в прошлом году') })
    await running.replies('egor', 'content', 'В прошлом году было меньше занятий')
    const waits = await as(browser, baseURL, 'igor', running.id)
    await expectSays(row(waits, 'content'), 'Автор ответил Время подумать над ответом — до')
    await expectSays(thread(waits, 'content'), `${article('content')} Вы ответили`)

    // Row 13: that time is over, and only the reply to the new words is missing.
    const { id, says } = await replied(at(-11, '10:00'))
    await says('egor', { content: objects('Дороже, чем в прошлом году') }, at(-10, '10:00'))
    const page = await as(browser, baseURL, 'igor', id)
    await expectSays(row(page, 'content'), 'Есть возражение Ждёт вашего ответа на возражение')
    await button(page, 'Ответить на возражение').click()
    await page
      .getByLabel(`Ответ на возражение: ${article('content')}`)
      .fill('В прошлом году было меньше занятий')
    await button(page, 'Отправить ответ').click()
    const question = page.getByRole('alertdialog', {
      name: 'Отправить ответ и закончить голосование по статье?',
    })
    await expectSays(
      question,
      `С вашим ответом на возражение пройдёт статья «${article('content')}»`,
    )
    await button(question, 'Отправить ответ').click()
    await expectToast(page, `Вступила в силу статья «${article('content')}»`)
    await expectSays(region(page, 'История'), `Ответ на возражение: ${PEOPLE.igor}.`)
  })

  test('EARS-1021: an administrator cancels once the usual term has run, and the history names them', async ({
    browser,
    baseURL,
  }) => {
    const lines = { lines: { content: 100_000, experts: 50_000 } }
    const admin = signedIn('zakhar', 'platform-admin')
    const early = await as(browser, baseURL, 'zakhar', (await voteOn(lines)).id, admin)
    await expect(button(early, 'Отменить голосование')).toHaveCount(0)

    // The author chose thirty days; the usual seven have run.
    const longer = await voteOn(lines, { opened: at(-9, '10:00'), deadlineOn: dayAt(21) })
    for (const who of SEVEN) await longer.says(who, who === 'anna' ? { content: null } : {})
    const page = await as(browser, baseURL, 'zakhar', longer.id, admin)
    await button(page, 'Отменить голосование').click()
    const question = page.getByRole('alertdialog', { name: 'Отменить голосование?' })
    await expectSays(question, 'Вы отменяете голосование как администратор')
    await button(question, 'Отменить голосование').click()
    await expectToast(page, 'Голосование отменено')
    await expectSays(region(page, 'Что согласовано'), 'Вступило в силу 50 000₽')
    const [last] = await region(page, 'История').getByRole('listitem').all()
    await expectSays(last!, 'Голосование отменено')
    await expectSays(last!, `${PEOPLE.zakhar}.`)
    // EARS-1035: the list has the same figure as the board.
    const line = await listed(page, longer.id)
    await expectSays(line, 'Утверждён частично Голосование отменено')
    await expectSays(line, '150 000₽ в силе 50 000 ₽ не распределено 100 000 ₽')
  })

  test('scenario 2: EARS-1017 — the term ends with the period at the latest, and a late one is warned about', async ({
    browser,
    baseURL,
  }) => {
    const { id } = await drafted({ days: [dayAt(-30), dayAt(8)], lines: { content: 100_000 } })
    const page = await as(browser, baseURL, 'igor', id)
    await openVote(page).click()
    const sheet = page.getByRole('dialog', { name: 'Открыть голосование' })
    const day = sheet.getByLabel('Последний день срока')
    await expect(day).toHaveAttribute('max', dayAt(8))
    await expect(day).toHaveValue(dayAt(7))
    await expectSays(sheet.getByRole('alert'), 'Срок заканчивается слишком близко')
    await day.fill(dayAt(6))
    await expect(sheet.getByRole('alert')).toHaveCount(0)
    await day.fill(dayAt(8))
    await button(sheet, 'Открыть голосование').click()
    await expectSays(region(page, 'Что согласовано сейчас'), `Срок до ${dayWords(dayAt(8))}`)
  })

  test('scenario 6: EARS-1025/1026/1027 — after the term an article stays open and says what it waits for', async ({
    browser,
    baseURL,
  }) => {
    const past = { opened: at(-13, '10:00'), deadlineOn: dayAt(-6) }
    // rows 3 and 6 of the worked examples, one article each
    const seven = await voteOn({ lines: { content: 100_000, experts: 50_000 } }, past)
    await seven.says('anna', {}, at(-12, '10:00'))
    await seven.says('boris', {}, at(-12, '11:00'))
    await seven.says('vera', {}, at(-12, '12:00'))
    await seven.says('gleb', { content: ABSTAINS }, at(-12, '13:00'))
    await seven.says('dina', { content: ABSTAINS }, at(-12, '14:00'))
    await seven.says('egor', { content: ABSTAINS, experts: objects('Дорого') }, at(-12, '15:00'))
    await seven.says('zhanna', { content: ABSTAINS, experts: null }, at(-12, '16:00'))
    const page = await as(browser, baseURL, 'igor', seven.id)
    await expectSays(row(page, 'content'), 'Нет большинства Не хватает голосов: 1.')
    await expectSays(
      row(page, 'experts'),
      `Есть возражение Ждёт вашего ответа на возражение: ${PEOPLE.egor}.`,
    )
    const now = region(page, 'Что согласовано сейчас')
    await expectSays(now, 'Голосование идёт дальше')
    await expectSays(now, `От вас ждут ответа на возражение: «${article('experts')}»`)

    // row 5: three for and three against, all of them answered
    const six = await voteOn({ project: 'six', lines: { content: 100_000 } }, past)
    const against = ['gleb', 'dina', 'egor'] as const
    for (const who of ['anna', 'boris', 'vera'] as const) await six.says(who, {}, at(-12, '10:00'))
    for (const who of against) await six.says(who, { content: objects('Дорого') }, at(-12, '11:00'))
    for (const who of against) await six.replies(who, 'content', 'Вот смета', at(-12, '12:00'))
    const tie = await as(browser, baseURL, 'igor', six.id)
    await expectSays(
      row(tie, 'content'),
      'Нет большинства Не хватает голосов: 1. Ровно половина — не большинство.',
    )
  })

  test('scenario 14: EARS-1029/1043 — two voters, and the answer that passes an article is asked about', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn({ project: 'two', lines: { content: 100_000, experts: 50_000 } })
    await budget.says('zhanna', { content: null })
    // A and B are two pages of one voter
    const a = await as(browser, baseURL, 'anna', budget.id)
    const b = await as(browser, baseURL, 'anna', budget.id)
    await expectSays(row(a, 'content'), '0 из 2 за')
    await expectSays(row(a, 'experts'), '1 из 2 за')
    await expectSays(row(a, 'experts'), 'Нет большинства')
    const passing = (page: Page) =>
      page.getByRole('alertdialog', { name: 'Ответить и закончить голосование по статье?' })

    // A real 409: the answer of A is held on its way until the other voter has given theirs.
    let letGo = () => {}
    const gate = new Promise<void>((resolve) => (letGo = resolve))
    await a.route(
      VOTES,
      async (route) => {
        await gate
        await route.continue()
      },
      { times: 1 },
    )
    const held = a.waitForRequest(VOTES)
    await answer(a, 'content', 'Согласен').click()
    await held
    await budget.says('zhanna')
    letGo()
    const warning = `С вашим ответом пройдёт статья «${article('content')}»`
    await expectSays(passing(a), warning)
    await button(passing(a), 'Вернуться').click()
    await expect(passing(a)).toHaveCount(0)
    await expect(a.locator('main [aria-disabled=true]')).toHaveCount(0)
    await expect(answer(a, 'content', 'Согласен')).toHaveAttribute('aria-pressed', 'false')
    expect(await answersOf('anna', budget.id)).toEqual([])

    // A asks again and waits, B passes the article, and A is told so. The other one stays open.
    await answer(a, 'content', 'Согласен').click()
    await expectSays(passing(a), warning)
    await answer(b, 'content', 'Согласен').click()
    await button(passing(b), 'Ответить').click()
    await expectToast(b, `Вступила в силу статья «${article('content')}»`)
    await expectSays(region(b, 'Что согласовано сейчас'), 'Уже в силе 100 000₽')
    await button(passing(a), 'Ответить').click()
    await expectToast(a, `Голос не записан: статья «${article('content')}» уже согласована`)
    await expectSays(region(a, 'Что согласовано сейчас'), 'На голосовании 50 000₽')
    await expect(a.getByRole('heading', { level: 1 })).toBeFocused()

    // The last article ends the vote.
    await answer(b, 'experts', 'Согласен').click()
    await button(passing(b), 'Ответить').click()
    await expectToast(b, 'Голосование закончилось')
    await expectSays(region(b, 'Что согласовано'), 'Вступило в силу 150 000₽')
  })

  test('scenario 14: EARS-1025/1043 — one yes of two is not enough, and BBM as a whole lists everybody once', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn(
      { project: 'two', lines: { content: 100_000 } },
      { opened: at(-9, '10:00'), deadlineOn: dayAt(-1) },
    )
    await budget.says('zhanna', {}, at(-8, '10:00'))
    const page = await as(browser, baseURL, 'anna', budget.id)
    await expectSays(row(page, 'content'), 'Нет большинства Не хватает голосов: 1.')

    const { id } = await drafted({ project: 'whole', lines: { content: 100_000 } })
    const whole = await as(browser, baseURL, 'igor', id)
    // Members of the stand with a role of their own may be on this list as well.
    const voters = region(whole, /^Кто голосует: \d+$/).getByRole('listitem')
    for (const who of [...SEVEN, 'zakhar'] as const) {
      await expect(voters.filter({ hasText: PEOPLE[who] })).toHaveCount(1)
    }
    await expect(voters.filter({ hasText: PEOPLE.kirill })).toHaveCount(0)
  })

  test('EARS-1015/1018/1021/1027: the whole way with the keyboard alone', async ({
    browser,
    baseURL,
  }) => {
    const { id } = await drafted({ author: 'anna', lines: { content: 100_000, experts: 50_000 } })
    const page = await as(browser, baseURL, 'anna', id)
    const { keyboard } = page
    /** Tab, or back with Shift+Tab, until the control has the focus, and it is in sight. */
    const tabTo = async (target: Locator, key = 'Tab') => {
      await expect(target).toBeVisible()
      for (let presses = 0; presses < 80; presses += 1) {
        await keyboard.press(key)
        if (await target.evaluate((element) => element === document.activeElement)) {
          return expect(target).toBeInViewport()
        }
      }
      throw new Error(`The keyboard does not reach ${target}`)
    }
    await tabTo(openVote(page))
    await keyboard.press('Enter')
    const sheet = page.getByRole('dialog', { name: 'Открыть голосование' })
    await tabTo(button(sheet, 'Открыть голосование'))
    await keyboard.press('Enter')
    await expect(region(page, 'Что согласовано сейчас')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

    await tabTo(answer(page, 'content', 'Согласен'))
    await keyboard.press('Space')
    await expectToast(page, `Ответ записан: ${article('content')}, согласен`)
    await expect(answer(page, 'content', 'Согласен')).toBeFocused()
    await tabTo(answer(page, 'experts', 'Возражаю'))
    await keyboard.press('Space')
    await expect(page.getByLabel(whyAgainst(article('experts')))).toBeFocused()
    await keyboard.type('Дорого')
    await keyboard.press('Tab')
    await keyboard.press('Enter')
    await expectToast(page, `Ответ записан: ${article('experts')}, возражаю`)
    await expect(answer(page, 'experts', 'Возражаю')).toBeFocused()

    await tabTo(button(thread(page, 'experts'), 'Ответить'))
    await keyboard.press('Enter')
    await expect(page.getByLabel(`Ответ на возражение: ${article('experts')}`)).toBeFocused()
    await keyboard.type('Приложил смету')
    await keyboard.press('Tab')
    await keyboard.press('Enter')
    await expectToast(page, `Ответ на возражение по статье «${article('experts')}» отправлен`)
    await expectSays(row(page, 'experts'), 'Автор ответил')
    await tabTo(button(thread(page, 'experts'), 'Снимаю возражение'))
    // This is the first call of its address, and a cold stand compiles it then.
    const lifted = page.waitForResponse(/\/lift$/)
    await keyboard.press('Enter')
    await lifted
    await expectToast(page, `Возражение по статье «${article('experts')}» снято`)
    await expectSays(thread(page, 'experts'), 'возражение снято')

    await tabTo(button(page, 'Отменить голосование'), 'Shift+Tab')
    await keyboard.press('Enter')
    const question = page.getByRole('alertdialog', { name: 'Отменить голосование?' })
    await expect(button(question, 'Оставить')).toBeFocused()
    await keyboard.press('Tab')
    await keyboard.press('Enter')
    await expectToast(page, 'Голосование отменено')
    await expectSays(region(page, 'Что было на голосовании'), 'Ничего не вступило в силу')
    const line = await listed(page, id)
    await expectSays(line, 'Черновик Голосование отменено')
    await expectSays(line, '150 000₽ ничего не в силе')
  })
})
