import { expect, test, type Browser, type Page } from '@playwright/test'

import { APPROVAL_SETTINGS, type ApprovalSettingName } from '@/lib/finance/approval/settings'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import {
  financeApprovalSettings,
  type FinanceApprovalSettingsRow,
} from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { platformTransaction } from '@/lib/platform/db/transaction'

import {
  article,
  dayAt,
  drafted,
  removeAll,
  seedAll,
  signedIn,
  voteOn,
  type Who,
} from './support/budget-vote'
import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 746 EARS-1046 (issue #801), acceptance scenarios 16 and 17: the rules on the budget
 * dashboard, the ways to them, and the settings in force in their text.
 *
 * What no lower tier can say: where the page stands after the link, and that a new tab leaves a
 * half-filled draft and a half-given vote as they were.
 *
 * WRITES votes of its own and the one settings row of the stand, and puts the row back: one worker.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-approval-rules.e2e.spec.ts --workers=1
 */
const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)
const DASHBOARD = '/p/finance/reports/budget'
const NEW = { votingDays: 5, minVotingDays: 3, maxVotingDays: 21, reactionDays: 1, minVoters: 3 }

const rules = (page: Page) => page.getByRole('region', { name: 'Правила согласования бюджета' })
const rulesLink = (page: Page) =>
  page.getByRole('main').getByRole('link', { name: /^Правила согласования/ })

test.describe('the rules of approval (spec 746 EARS-1046, #801)', () => {
  test.skip(!ready, 'AUTH_SECRET or PLATFORM_DATABASE_URL is not set for this stand')

  let before: FinanceApprovalSettingsRow | undefined
  const opened: Page[] = []

  test.beforeAll(async () => {
    before = (await getPlatformDb().select().from(financeApprovalSettings))[0]
    await seedAll()
  })
  test.beforeEach(() => test.setTimeout(180_000))
  test.afterEach(async () => {
    for (const page of opened.splice(0)) await page.context().close()
  })
  test.afterAll(async () => {
    try {
      if (before !== undefined) {
        const { votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters } = before
        await platformTransaction({ actorEmail: null, source: 'cli:e2e-approval-rules' }, (tx) =>
          tx
            .update(financeApprovalSettings)
            .set({ votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters }),
        )
      }
      await removeAll()
    } finally {
      await closePlatformDb()
    }
  })

  async function as(
    browser: Browser,
    baseURL: string | undefined,
    path: string,
    who: Who,
    ...roles: string[]
  ) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    opened.push(page)
    await signInAsPlatformMember(context, baseURL as string, signedIn(who, ...roles))
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    return page
  }

  /** Follow the link of a budget page; the new tab stands at the rules, and is closed again. */
  async function readRulesFrom(page: Page) {
    const [tab] = await Promise.all([page.waitForEvent('popup'), rulesLink(page).click()])
    await expect(rules(tab).getByRole('heading', { level: 2 })).toBeInViewport()
    await expect(rules(tab).getByText('Подготовить бюджет может один человек')).toBeVisible()
    await tab.close()
  }

  test('scenario 16: EARS-1046 — a member without a vote finds the rules open at the end of the dashboard', async ({
    browser,
    baseURL,
  }) => {
    const page = await as(browser, baseURL, DASHBOARD, 'kirill')
    const text = rules(page).getByText('Подготовить бюджет может один человек')
    await expect(text).toBeVisible()
    await expect(rules(page)).not.toBeInViewport()
    await expect(page.getByRole('main').getByRole('region').last()).toHaveAccessibleName(
      'Правила согласования бюджета',
    )

    await rules(page).getByRole('button', { name: 'Свернуть' }).click()
    await expect(text).toBeHidden()
    await rulesLink(page).click()
    await expect(text).toBeVisible()
    await expect(rules(page).getByRole('heading', { level: 2 })).toBeInViewport()

    await page.getByRole('main').getByRole('link', { name: 'Все бюджеты' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Бюджеты' })).toBeVisible()
    await readRulesFrom(page)
    await page.goto('/p/finance')
    await page
      .getByRole('navigation', { name: 'Разделы' })
      .getByRole('link', { name: 'Бюджеты', exact: true })
      .click()
    await expect(page.getByRole('heading', { level: 1, name: 'Бюджеты' })).toBeVisible()
  })

  test('scenario 16: EARS-1046 — a half-filled draft and a half-given vote are left as they were', async ({
    browser,
    baseURL,
  }) => {
    const draft = await drafted({ lines: { content: 100_000 } })
    const author = await as(browser, baseURL, `/p/finance/budgets/${draft.id}`, 'igor')
    const total = author.getByRole('textbox', { name: 'Общая сумма' })
    await total.fill('123456')
    await readRulesFrom(author)
    await expect(total).toHaveValue(/^123\s?456$/)

    const { id } = await voteOn()
    const voter = await as(browser, baseURL, `/p/finance/budgets/${id}`, 'anna')
    await voter
      .getByRole('group', { name: `Ваш ответ: ${article('content')}` })
      .getByRole('button', { name: 'Возражаю', exact: true })
      .click()
    const reason = voter.getByLabel(`Почему вы против? Статья «${article('content')}»`)
    await reason.fill('Нет сметы')
    await readRulesFrom(voter)
    await expect(reason).toHaveValue('Нет сметы')
  })

  test('scenario 17: EARS-1046/1047/1048 — the administrator changes the numbers, and the rules say them', async ({
    browser,
    baseURL,
  }) => {
    const { id } = await voteOn()
    const admin = await as(browser, baseURL, '/p/admin', 'igor', 'platform-admin')
    await admin
      .getByRole('navigation', { name: 'Разделы админки' })
      .getByRole('link', { name: 'Настройки согласования' })
      .click()
    const field = (name: ApprovalSettingName) =>
      admin.getByLabel(APPROVAL_SETTINGS[name].label, { exact: true })
    await expect(field('votingDays')).toBeVisible({ timeout: 60_000 })
    for (const name of Object.keys(NEW) as ApprovalSettingName[]) {
      await field(name).fill(String(NEW[name]))
    }
    await admin.getByRole('button', { name: 'Сохранить' }).click()
    await expect(admin.getByText('Настройки согласования сохранены')).toBeVisible()

    const page = await as(browser, baseURL, DASHBOARD, 'kirill')
    for (const words of [
      'обычно даётся 5 дней',
      'не меньше 3 полных дней',
      'не больше 21 дня',
      'есть 1 день, чтобы подумать',
      'меньше 3 человек',
    ]) {
      await expect(rules(page)).toContainText(words)
    }

    // The open vote keeps its own; a new one is offered the new term.
    const vote = await as(browser, baseURL, `/p/finance/budgets/${id}`, 'anna')
    const kept = vote.getByRole('region', { name: 'Правила этого голосования' })
    await expect(kept).toContainText(/Срок, который предлагается при открытии\s*7 дней/)
    const draft = await drafted({ lines: { content: 100_000 } })
    const author = await as(browser, baseURL, `/p/finance/budgets/${draft.id}`, 'igor')
    await author.getByRole('button', { name: 'Открыть голосование', exact: true }).click()
    await expect(author.getByLabel('Последний день срока')).toHaveValue(dayAt(5))

    const pair = await drafted({ project: 'two', lines: { content: 100_000 } })
    const short = await as(browser, baseURL, `/p/finance/budgets/${pair.id}`, 'igor')
    await expect(short.getByRole('region', { name: 'Перед голосованием' })).toContainText(
      'Голосовать сегодня могут: 2, а нужно не меньше 3',
    )
  })

  test('EARS-1047: whoever enters operations sees the references and no settings of the vote', async ({
    browser,
    baseURL,
  }) => {
    const page = await as(browser, baseURL, '/p/admin', 'kirill', 'finance-entry')
    await expect(page.getByRole('main').getByRole('link', { name: 'Проекты' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Настройки согласования' })).toHaveCount(0)
  })
})
