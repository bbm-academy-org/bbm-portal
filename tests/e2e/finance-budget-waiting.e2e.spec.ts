import { expect, test, type Browser, type Locator, type Page } from '@playwright/test'

import { closePlatformDb } from '@/lib/platform/db/client'

import {
  article,
  at,
  dayAt,
  drafted,
  handOverRole,
  leave,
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
 * Spec 746 EARS-1023 and 1045 (issue #790): what an open vote waits for and from whom, in the list
 * of the budgets and on the board, and what is left of a vote once its people have gone. The last
 * sentence of acceptance scenario 6, and scenario 9.
 *
 * What no lower tier can say: that each reader finds their own turn first on the page and gets
 * from it to the board, and that whoever has left still votes from a browser of their own.
 *
 * Needs the stand `finance-budget-vote.e2e.spec.ts` needs, and WRITES there the same way.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-budget-waiting.e2e.spec.ts --workers=1
 */
const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)

/** The grouping of the figures is a no-break space; a reader sees a space. */
const plain = (text: string | null) => (text ?? '').replace(/\s+/g, ' ').trim()
const textOf = async (target: Locator) => plain(await target.innerText())
const expectSays = (target: Locator, words: string) =>
  expect.poll(() => textOf(target)).toContain(words)

const region = (page: Page, name: string | RegExp) => page.getByRole('region', { name })
const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true })
const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name })
/** The row of an article on the board. */
const row = (page: Page, key: Article) =>
  region(page, 'Статьи и ответы')
    .locator('tbody')
    .getByRole('row')
    .filter({ hasText: article(key) })

const linkTo = (id: number) => `a[href="/p/finance/budgets/${id}"]`
/** What waits for the reader of the list, one entry for each thing. */
const turns = (page: Page, id: number) => region(page, /^Ждёт вас: /).locator(linkTo(id))
const listed = (page: Page, id: number) =>
  page.getByRole('row').filter({ has: page.locator(linkTo(id)) })

/** The act and the server's answer to it: a route of a cold stand compiles on its first call. */
async function sends(page: Page, address: RegExp, act: () => Promise<void>) {
  const [answer] = await Promise.all([
    page.waitForResponse(
      (response) => address.test(response.url()) && response.request().method() !== 'GET',
    ),
    act(),
  ])
  expect(answer.ok(), `${answer.status()} ${answer.url()}`).toBe(true)
}

const TOO_FEW = 'Голосов действующих участников не хватит'

test.describe('what waits for whom, and people who left (spec 746 EARS-1023, 1045, #790)', () => {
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

  /** A page of its own session on the list, or on the board of a budget. */
  async function as(
    browser: Browser,
    baseURL: string | undefined,
    who: Who,
    budgetId?: number,
    session = signedIn(who),
  ) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    opened.push(page)
    await signInAsPlatformMember(context, baseURL as string, session)
    await page.goto(`/p/finance/budgets${budgetId === undefined ? '' : `/${budgetId}`}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    return page
  }

  test('scenario 6: EARS-1045 — the voter, the objector and the author each find what waits for them', async ({
    browser,
    baseURL,
  }) => {
    const budget = await voteOn(
      { lines: { content: 100_000, experts: 50_000 } },
      { opened: at(-9, '10:00'), deadlineOn: dayAt(-1) },
    )
    const { id } = budget
    await budget.says('anna', {}, at(-8, '10:00'))
    await budget.says('boris', { content: objects('Нет сметы'), experts: null }, at(-8, '11:00'))
    await budget.says('dina', { content: null, experts: objects('Дорого') }, at(-8, '12:00'))
    await budget.replies('boris', 'content', 'Смета приложена', new Date(Date.now() - 3_600_000))

    const both = `статьи «${article('content')}», «${article('experts')}»`

    const voter = await as(browser, baseURL, 'vera')
    await expect(turns(voter, id)).toHaveCount(1)
    await expectSays(turns(voter, id), 'Проголосуйте')
    await expectSays(turns(voter, id), both)
    await expectSays(turns(voter, id), 'Срок закончился, но ответ ещё нужен')

    const objector = await as(browser, baseURL, 'boris')
    await expect(turns(objector, id)).toHaveCount(2)
    await expectSays(turns(objector, id).first(), 'Автор ответил на ваше возражение')
    await expectSays(turns(objector, id).first(), `статья «${article('content')}»`)
    await expectSays(turns(objector, id).first(), 'Подумать можно до')
    await expectSays(turns(objector, id).last(), 'Проголосуйте')
    await expectSays(turns(objector, id).last(), `статья «${article('experts')}»`)

    // Whoever said yes before the objections came
    const agreed = await as(browser, baseURL, 'anna')
    await expect(turns(agreed, id)).toHaveCount(1)
    await expectSays(turns(agreed, id), 'После вашего «за» появились возражения')

    const author = await as(browser, baseURL, 'igor')
    await expect(turns(author, id)).toHaveCount(2)
    await expectSays(turns(author, id).first(), 'Ответьте на возражение')
    await expectSays(turns(author, id).first(), `статья «${article('experts')}»`)
    await expectSays(turns(author, id).last(), 'Срок закончился, большинства нет')
    await expectSays(turns(author, id).last(), both)

    // The list says the same of the budget to everybody, whoever it waits for.
    const outsider = await as(browser, baseURL, 'zakhar')
    // While the page streams in, React keeps a hidden copy for a moment: only what is seen counts.
    await expect(
      outsider.getByText('Сейчас от вас ничего не ждут.').filter({ visible: true }),
    ).toHaveCount(1)
    await expect(region(outsider, /^Ждёт вас: /)).toHaveCount(0)
    const line = listed(outsider, id)
    await expectSays(line, 'Голосование открыто 9 дней')
    await expectSays(line, `${PEOPLE.igor}: ответ на возражение`)
    await expectSays(line, `${PEOPLE.boris}: время подумать над ответом, до`)
    await expectSays(line, 'Срок: закончился, большинства нет')

    // An entry leads to the board, where the same thing can be done.
    await turns(author, id).first().click()
    await expect(author).toHaveURL(new RegExp(`/p/finance/budgets/${id}$`))
    await expect(
      heading(author, `От вас ждут ответа на возражение: «${article('experts')}»`),
    ).toBeVisible()
    await expectSays(author.locator('main'), 'Можно ждать: голосовать можно и после срока.')
    await button(author, 'Перейти к сумме').click()
    await expect(
      button(row(author, 'content'), `Изменить сумму: ${article('content')}`),
    ).toBeFocused()
  })

  // Last in the file: whoever leaves or loses a role here is gone for the rest of the run.
  test('scenario 9: EARS-1021/1023/1041/1042 — people change while a vote is open', async ({
    browser,
    baseURL,
  }) => {
    const admin = signedIn('zakhar', 'platform-admin')
    const budget = await voteOn({ project: 'six', lines: { content: 100_000 } })
    const { id } = budget
    await budget.says('anna')

    await handOverRole('six', 'egor', 'kirill')
    const seen = await as(browser, baseURL, 'zakhar', id, admin)
    const voters = region(seen, 'Кто голосует: 6')
    await expect(voters.getByText(PEOPLE.egor)).toHaveCount(1)
    await expect(voters.getByText(PEOPLE.kirill)).toHaveCount(0)
    await expectSays(row(seen, 'content'), '1 из 6 за')
    await expectSays(row(seen, 'content'), 'нужно 4')
    // Nothing changes the list, for an administrator either, and nothing cancels on this day.
    await expect(voters.locator('button, a, input, select, [role=combobox]')).toHaveCount(0)
    await expect(button(seen, 'Отменить голосование')).toHaveCount(0)

    // The next proposal is of the people of today.
    const next = await drafted({ project: 'six', lines: { content: 50_000 } })
    const draft = await as(browser, baseURL, 'igor', next.id)
    const today = region(draft, 'Кто голосует: 6')
    await expect(today.getByText(PEOPLE.kirill)).toHaveCount(1)
    await expect(today.getByText(PEOPLE.egor)).toHaveCount(0)

    // One yes, and of the active voters only Дина and Егор could add theirs: three of four.
    await budget.says('dina', { content: objects('Нет сметы') })
    await leave('boris', 'vera', 'gleb')
    await seen.reload()
    await expect(heading(seen, `${TOO_FEW}: «${article('content')}»`)).toBeVisible()
    await expectSays(
      seen.locator('main'),
      `тех, кто больше не участник: ${PEOPLE.boris}, ${PEOPLE.vera}, ${PEOPLE.gleb}. ` +
        'Другой выход — отменить голосование и открыть новое',
    )
    await expectSays(
      row(seen, 'content'),
      `Нет ответа, больше не участники: ${PEOPLE.boris}, ${PEOPLE.vera}, ${PEOPLE.gleb}`,
    )
    await expectSays(voters, `${PEOPLE.vera} больше не участник инвестор`)
    await expect(voters.getByText('больше не участник', { exact: true })).toHaveCount(3)
    await expectSays(voters, 'Голоса тех, кто больше не участник, всё равно считаются.')
    await expectSays(row(seen, 'content'), 'нужно 4')
    const everyone = await as(browser, baseURL, 'anna')
    await expectSays(listed(everyone, id), TOO_FEW)

    // The vote of somebody who left is theirs still, and it is enough again.
    const boris = await as(browser, baseURL, 'boris', id)
    await sends(boris, /\/votes$/, () => button(boris, 'Согласен со всем бюджетом').click())
    await expect(
      boris.locator('[data-sonner-toast]').filter({ hasText: 'Вы согласились со всем бюджетом' }),
    ).toBeVisible()
    await expectSays(row(boris, 'content'), '2 из 6 за')
    await expect(heading(boris, new RegExp(TOO_FEW))).toHaveCount(0)

    // The author leaves too: only an administrator can go on from here.
    await leave('igor')
    await everyone.reload()
    await expect(turns(everyone, id), 'nobody but an administrator is asked').toHaveCount(1)
    await expectSays(turns(everyone, id), 'После вашего «за» появилось возражение')
    await expectSays(listed(everyone, id), `Автор бюджета: ${PEOPLE.igor} (больше не участник)`)
    const office = await as(browser, baseURL, 'zakhar', undefined, admin)
    await expect(turns(office, id)).toHaveCount(1)
    await expectSays(turns(office, id), 'Назначьте автора: прежний больше не участник')
    await turns(office, id).click()
    await button(office, 'Назначить автора').click()
    const sheet = office.getByRole('dialog', { name: 'Сменить автора бюджета' })
    await sheet.getByRole('combobox', { name: 'Новый автор' }).click()
    await expect(office.getByRole('option', { name: PEOPLE.vera })).toHaveCount(0)
    await office.getByRole('option', { name: PEOPLE.zhanna }).click()
    await sends(office, /\/author$/, () => button(sheet, 'Назначить').click())
    await expect(sheet).toHaveCount(0)
    await expect(button(office, 'Назначить автора')).toHaveCount(0)

    const zhanna = await as(browser, baseURL, 'zhanna')
    await expect(turns(zhanna, id)).toHaveCount(1)
    await expectSays(turns(zhanna, id), 'Ответьте на возражение')
    await turns(zhanna, id).click()
    await button(zhanna, 'Ответить на возражение').click()
    await zhanna.getByLabel(`Ответ на возражение: ${article('content')}`).fill('Смета приложена')
    await sends(zhanna, /\/repl(y|ies)$/, () => button(zhanna, 'Отправить ответ').click())
    await expectSays(row(zhanna, 'content'), 'Автор ответил')
    await expect(button(zhanna, 'Ответить на возражение')).toHaveCount(0)

    // The objector finds the reply, and whose it is.
    const dina = await as(browser, baseURL, 'dina')
    await expect(turns(dina, id)).toHaveCount(1)
    await expectSays(turns(dina, id), 'Автор ответил на ваше возражение')
    await turns(dina, id).click()
    const objections = region(dina, /^Возражения и ответы/)
    await expectSays(objections, PEOPLE.zhanna)
    await expectSays(objections, 'Смета приложена')
  })
})
