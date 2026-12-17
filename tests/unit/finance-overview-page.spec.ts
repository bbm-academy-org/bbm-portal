// Specifies the /p/finance overview surface: src/app/(platform)/p/(workspace)/finance/page.tsx
// and its reporting-currency control src/app/(platform)/p/(workspace)/finance/reporting-currency-select.tsx.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { deriveExpenseRequestStage } from '@/lib/finance/intake/request-queue'

const currentMoneyOverviewMock = vi.hoisted(() => vi.fn())
const getLiveBudgetMock = vi.hoisted(() => vi.fn())
const getBudgetDashboardMock = vi.hoisted(() => vi.fn())
const listExpenseRequestsMock = vi.hoisted(() => vi.fn())
const listRegisterMock = vi.hoisted(() => vi.fn())
const reportingCurrencySelectMock = vi.hoisted(() =>
  vi.fn(
    ({ currencies, value }: { currencies: Array<{ code: string; name: string }>; value: string }) =>
      `selector:${value}:${currencies.map((currency) => currency.code).join(',')}`,
  ),
)

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  forbidden: vi.fn(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/p/finance',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/ui/fonts/plex', () => ({ PLEX_FONT_VARS: 'plex-vars' }))
vi.mock('@/auth', () => ({
  auth: async () => ({ user: { email: 'member@bbm.test', roles: ['platform-user'] } }),
}))

// The ranked list is a client component in a read-only Refine context (its own spec:
// finance-budget-breakdown.spec.ts); here only what the overview hands it matters.
vi.mock('@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown', () => ({
  BudgetBreakdown: ({
    groupings,
  }: {
    groupings: Record<string, { total: string; lines: Array<{ name: string; value: string }> }>
  }) =>
    Object.entries(groupings)
      .map(
        ([key, g]) => `${key}:${g.total}:${g.lines.map((l) => `${l.name}=${l.value}`).join(',')}`,
      )
      .join(';'),
}))

vi.mock('@/app/(platform)/p/(workspace)/finance/reporting-currency-select', () => ({
  ReportingCurrencySelect: reportingCurrencySelectMock,
}))

vi.mock('@/lib/finance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance')>()
  return {
    ...actual,
    currentMoneyOverview: currentMoneyOverviewMock,
    getLiveBudget: getLiveBudgetMock,
    getBudgetDashboard: getBudgetDashboardMock,
    listExpenseRequests: listExpenseRequestsMock,
    listRegister: listRegisterMock,
    listProjects: async () => [{ id: 4, name: 'Академия' }],
    listPurposes: async () => [{ id: 7, name: 'Хостинг' }],
    listCurrencies: async () => [
      { code: 'RUB', name: 'Российский рубль', precision: 2, retiredAt: null },
      { code: 'USD', name: 'Доллар США', precision: 2, retiredAt: null },
      { code: 'THB', name: 'Тайский бат', precision: 2, retiredAt: null },
      { code: 'EUR', name: 'Евро', precision: 2, retiredAt: null },
    ],
  }
})

/** A figure as the kit's `Amount` sets it: the number, then its symbol in its own quieter span. */
const amount = (figure: string, symbol: string) =>
  new RegExp(`${figure.replace(/ /g, '\u00a0')}<span[^>]*>${symbol.replace('$', '\\$')}</span>`)

// Every test starts from the same two-account ledger and an empty budget/queue/register.
beforeEach(() => {
  currentMoneyOverviewMock.mockReset()
  reportingCurrencySelectMock.mockClear()
  getLiveBudgetMock.mockReset().mockResolvedValue(null)
  getBudgetDashboardMock.mockReset().mockResolvedValue(null)
  listExpenseRequestsMock.mockReset().mockResolvedValue([])
  listRegisterMock.mockReset().mockResolvedValue([])
  currentMoneyOverviewMock.mockImplementation(async (requestedCurrency = 'RUB') => {
    const reportingCurrency = requestedCurrency === 'EUR' ? 'RUB' : requestedCurrency
    const totals: Record<string, bigint> = {
      RUB: 201_000_000n,
      USD: 3_182_500n,
      THB: 111_387_500n,
    }
    return {
      accounts: [
        {
          accountId: 1,
          name: 'Банк RUB',
          kind: 'bank',
          currency: 'RUB',
          balance: 141_000_000n,
        },
        {
          accountId: 2,
          name: 'Карта USD',
          kind: 'card',
          currency: 'USD',
          balance: 550_000n,
        },
      ],
      reportingCurrency,
      status: 'complete',
      total: totals[reportingCurrency],
      missingCurrencies: [],
      availableReportingCurrencies: ['RUB', 'USD', 'THB'],
      valued: [
        { accountId: 1, amount: reportingCurrency === 'RUB' ? 141_000_000n : null },
        { accountId: 2, amount: reportingCurrency === 'RUB' ? 60_000_000n : null },
      ],
    }
  })
})

describe('/p/finance F1b overview (spec 338 EARS-325)', () => {
  it('EARS-430: opts the whole finance route into the kit and the #703 language (option A shell)', async () => {
    const layout = await import('@/app/(platform)/p/(workspace)/finance/layout')
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(
      await layout.default({ children: createElement('div', { id: 'finance-child' }) }),
    )

    const root = host.querySelector('[data-bbm-ui][data-bbm-language]')
    expect(root).not.toBeNull()
    expect(root?.classList.contains('min-h-screen')).toBe(true)
    expect(root?.classList.contains('bg-page')).toBe(true)
    expect(root?.querySelector('main #finance-child')).not.toBeNull()
  }, 60_000)

  it('EARS-325: renders compact native account tiles and the complete RUB recorded-cost total', async () => {
    const page = await import('@/app/(platform)/p/(workspace)/finance/page')
    const html = renderToStaticMarkup(
      await page.default({ searchParams: Promise.resolve({ currency: 'RUB' }) }),
    )

    expect(html).toContain('Деньги сейчас')
    expect(html).toContain('Банк RUB')
    expect(html).toMatch(amount('1 410 000', '₽'))
    expect(html).toContain('Карта USD')
    expect(html).toMatch(amount('5 500', '$'))
    expect(html).toMatch(amount('2 010 000', '₽'))
    expect(html).toContain('RUB')
    expect(html).toContain('По фактическим курсам операций')
    expect(html).toContain('selector:RUB:RUB,USD,THB')
    // «Заявки» left this list on #388: it is no longer a deferred F3 CARD on the
    // overview but the link to the board that now exists — asserted below.
    for (const deferred of ['P&amp;L', 'Обязательства', 'Сверка', 'Сценарии']) {
      expect(html).not.toContain(deferred)
    }
  })

  it('EARS-325: marks a retired account that still holds money «архивный» (owner ruling 2026-08-31)', async () => {
    currentMoneyOverviewMock.mockImplementation(async () => ({
      accounts: [
        {
          accountId: 1,
          name: 'Банк RUB',
          kind: 'bank',
          currency: 'RUB',
          balance: 141_000_000n,
          retired: false,
        },
        {
          accountId: 3,
          name: 'Архивный кошелёк RUB',
          kind: 'crypto',
          currency: 'RUB',
          balance: 2_500_000n,
          retired: true,
        },
      ],
      reportingCurrency: 'RUB',
      status: 'complete',
      total: 143_500_000n,
      missingCurrencies: [],
      availableReportingCurrencies: ['RUB'],
      valued: [
        { accountId: 1, amount: 141_000_000n },
        { accountId: 3, amount: 2_500_000n },
      ],
    }))
    const page = await import('@/app/(platform)/p/(workspace)/finance/page')
    const html = renderToStaticMarkup(
      await page.default({ searchParams: Promise.resolve({ currency: 'RUB' }) }),
    )

    expect(html).toContain('Архивный кошелёк RUB')
    expect(html).toContain('архивный')
    expect(html).toMatch(amount('1 435 000', '₽'))
    // The live account carries no such mark.
    expect(html.split('Банк RUB')[1]?.split('Архивный')[0]).not.toContain('архивный')
  })

  it('EARS-325: a switched THB view keeps native rows and renders the exact numeric total', async () => {
    const page = await import('@/app/(platform)/p/(workspace)/finance/page')
    const html = renderToStaticMarkup(
      await page.default({ searchParams: Promise.resolve({ currency: 'THB' }) }),
    )

    expect(currentMoneyOverviewMock).toHaveBeenLastCalledWith('THB')
    expect(html).toContain('Банк RUB')
    expect(html).toContain('Карта USD')
    expect(html).toMatch(amount('1 113 875', 'THB'))
    expect(html).toContain('selector:THB:RUB,USD,THB')
    expect(html).not.toContain('Итого пока не рассчитано')
    expect(html).not.toMatch(amount('2 010 000', '₽'))
  })

  it('EARS-325: a stale unavailable selector query falls back to RUB and is not offered', async () => {
    const page = await import('@/app/(platform)/p/(workspace)/finance/page')
    const html = renderToStaticMarkup(
      await page.default({ searchParams: Promise.resolve({ currency: 'EUR' }) }),
    )

    expect(currentMoneyOverviewMock).toHaveBeenLastCalledWith('EUR')
    expect(html).toMatch(amount('2 010 000', '₽'))
    expect(html).toContain('selector:RUB:RUB,USD,THB')
    expect(html).not.toContain('selector:RUB:RUB,USD,THB,EUR')
  })
  it('EARS-509/564: the finance sidebar leads to «Заявки» and «Курс против рынка», side by side', async () => {
    const layout = await import('@/app/(platform)/p/(workspace)/finance/layout')
    const html = renderToStaticMarkup(
      await layout.default({ children: createElement('div', { id: 'finance-child' }) }),
    )

    expect(html).toContain('href="/p/finance/requests"')
    expect(html).toContain('href="/p/finance/reports/market-rate"')
    const nav = html.slice(html.indexOf('aria-label="Разделы"'))
    const requests = nav.indexOf('>Заявки<')
    const market = nav.indexOf('>Курс против рынка<')
    expect(requests).toBeGreaterThan(-1)
    expect(market).toBeGreaterThan(requests)
    expect(nav.slice(requests, market)).not.toMatch(/href="\/p\/finance[^"]*"[\s\S]*href=/)
  }, 60_000)
})

/** The budget dashboard as `getBudgetDashboard` returns it — only the fields the overview reads. */
function dashboardFixture() {
  const known = (amount: bigint) => ({ status: 'known' as const, amount })
  const grouping = (name: string) => ({
    total: known(30_000_000n),
    addsUp: true,
    lines: [
      {
        key: name,
        name,
        value: known(30_000_000n),
        share: '100.0',
        provisional: false,
        exchange: false,
        slot: 0,
        rows: [],
      },
    ],
  })
  return {
    currency: 'RUB',
    display: { currency: 'RUB', converted: false },
    precisions: new Map([['RUB', 2]]),
    glass: {
      limit: known(500_000_000n),
      remaining: known(400_000_000n),
      remainingShare: '80.0',
      shareUsed: '20.0',
    },
    runway: { case: 'value', months: '8.0', n: 2, avgGross: known(50_000_000n) },
    months: [
      { month: '2026-11', gross: known(70_000_000n), partial: 'first', inPeriod: true },
      { month: '2026-12', gross: known(30_000_000n), partial: 'current', inPeriod: true },
    ],
    breakdown: {
      project: grouping('Академия'),
      category: grouping('Хостинг'),
      counterparty: grouping('Timeweb'),
    },
  }
}

const request = (overrides: Record<string, unknown>) => ({
  id: 1,
  stage: 'pay',
  status: 'approved',
  occurredOn: null,
  note: null,
  purposeId: null,
  amount: 1_000_000n,
  currency: 'RUB',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  decidedAt: new Date('2026-12-02T10:00:00Z'),
  ...overrides,
})

const tile = (html: string, testId: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  // Money is written with no-break spaces (pinned in finance-page-frame.spec.ts);
  // the tile's words are read as plain text here.
  return (
    host.querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\u00a0/g, ' ') ?? null
  )
}

describe('/p/finance overview in option A (#703: four KPI tiles, four panels)', () => {
  beforeEach(() => {
    getLiveBudgetMock.mockResolvedValue({ id: 1 })
    getBudgetDashboardMock.mockResolvedValue(dashboardFixture())
  })

  const render = async () => {
    const page = await import('@/app/(platform)/p/(workspace)/finance/page')
    return renderToStaticMarkup(
      await page.default({ searchParams: Promise.resolve({ currency: 'RUB' }) }),
    )
  }

  it('the KPI row: on accounts, limit remaining with runway, this month vs last, to pay', async () => {
    listExpenseRequestsMock.mockResolvedValue([
      request({ id: 1, amount: 1_000_000n }),
      request({ id: 2, amount: 2_500_000n }),
      request({ id: 3, stage: 'decide', amount: 9_900_000n }),
      request({ id: 4, stage: 'paid', amount: 7_700_000n }),
    ])
    const html = await render()

    expect(tile(html, 'overview-money')).toContain('На счетах сейчас')
    expect(tile(html, 'overview-money')).toContain('2 010 000')
    expect(tile(html, 'overview-money')).toContain('2 счёта')

    expect(tile(html, 'overview-remaining')).toContain('Остаток лимита')
    expect(tile(html, 'overview-remaining')).toContain('4 000 000')
    expect(tile(html, 'overview-remaining')).toContain('80.0% из 5 000 000 ₽')
    expect(tile(html, 'overview-remaining')).toContain('запас хода 8.0 мес.')

    expect(tile(html, 'overview-month')).toContain('Потрачено в декабре')
    expect(tile(html, 'overview-month')).toContain('300 000')
    expect(tile(html, 'overview-month')).toContain('в ноябре 700 000 ₽')

    // Only stage `pay` is «к оплате»; the request awaiting a decision is counted apart.
    expect(tile(html, 'overview-due')).toContain('К оплате')
    expect(tile(html, 'overview-due')).toContain('35 000')
    expect(tile(html, 'overview-due')).toContain('2 заявки · 1 на согласовании')
    expect(html).toContain('href="/p/finance/requests"')
    expect(html).toContain('href="/p/finance/reports/budget"')
  })

  it('EARS-371: «К оплате» never converts: a request in another currency is counted apart (spec 339 EARS-553)', async () => {
    listExpenseRequestsMock.mockResolvedValue([
      request({ id: 1, amount: 1_000_000n }),
      request({ id: 2, amount: 10_000n, currency: 'USD' }),
      request({ id: 3, amount: 50_000n, currency: 'EUR' }),
    ])
    const html = await render()

    expect(tile(html, 'overview-due')).toContain('10 000')
    // The count is of every request in stage `pay`; the note says how many the sum leaves out.
    expect(tile(html, 'overview-due')).toContain('3 заявки · 0 на согласовании')
    expect(tile(html, 'overview-due')).toContain('без 2 заявок в другой валюте')
  })

  it('EARS-371: «К оплате» goes by stage: a submitted request already paid from a company account is in it, one paid from personal funds is in neither count', async () => {
    const stageOf = (personalFunds: boolean) =>
      deriveExpenseRequestStage({
        status: 'submitted',
        alreadyPaid: true,
        personalFunds,
        settled: false,
      })
    listExpenseRequestsMock.mockResolvedValue([
      request({ id: 1, amount: 1_000_000n }),
      request({ id: 2, stage: stageOf(false), amount: 2_500_000n, decidedAt: null }),
      request({ id: 3, stage: stageOf(true), amount: 9_900_000n, decidedAt: null }),
    ])
    const html = await render()

    expect(tile(html, 'overview-due')).toContain('35 000')
    expect(tile(html, 'overview-due')).toContain('2 заявки · 0 на согласовании')
  })

  it('without a budget the limit and month tiles say so; no figure is invented', async () => {
    getLiveBudgetMock.mockResolvedValue(null)
    const html = await render()

    expect(getBudgetDashboardMock).not.toHaveBeenCalled()
    expect(tile(html, 'overview-remaining')).toContain('бюджет не задан')
    expect(tile(html, 'overview-month')).toContain('бюджет не задан')
    expect(html).toContain('Куда ушли деньги')
    expect(tile(html, 'overview-breakdown')).toContain('Бюджет не задан')
  })

  it('EARS-369/370: «Деньги сейчас» is the accounts table: own currency, reporting currency, share, total', async () => {
    const html = await render()
    const accounts = tile(html, 'overview-accounts')!

    for (const head of ['Счёт', 'В валюте счёта', 'В RUB', 'Доля', 'Итого']) {
      expect(accounts).toContain(head)
    }
    expect(accounts).toContain('Карта USD')
    expect(accounts).toContain('5 500$')
    expect(accounts).toContain('600 000₽')
    expect(accounts).toContain('30%')
    expect(accounts).toContain('70%')
  })

  // The default ledger with these rouble balances instead, in kopecks.
  const accountsText = async (balances: bigint[]) => {
    currentMoneyOverviewMock.mockResolvedValue({
      accounts: balances.map((balance, index) => ({
        accountId: index + 1,
        name: `Банк ${index + 1}`,
        kind: 'bank',
        currency: 'RUB',
        balance,
      })),
      reportingCurrency: 'RUB',
      status: 'complete',
      total: balances.reduce((sum, balance) => sum + balance, 0n),
      missingCurrencies: [],
      availableReportingCurrencies: ['RUB'],
      valued: balances.map((amount, index) => ({ accountId: index + 1, amount })),
    })
    return tile(await render(), 'overview-accounts')!
  }

  it('EARS-369: shows whole units, each figure rounded on its own, so the rows may miss the total', async () => {
    const text = await accountsText([50n, 50n])
    expect(text).toContain('Банк 11₽1₽50%')
    expect(text).toContain('Банк 21₽1₽50%')
    expect(text).toContain('Итого1₽100%')
  })

  it('EARS-370: «Итого» says 100% whatever the shares add up to, a negative total included', async () => {
    const thirds = await accountsText([100_00n, 100_00n, 100_00n])
    expect(thirds.match(/33%/g)).toHaveLength(3)
    expect(thirds).toContain('Итого300₽100%')

    const overdrawn = await accountsText([-100_00n])
    expect(overdrawn).toContain('Банк 1−100₽−100₽—')
    expect(overdrawn).toContain('Итого−100₽100%')
  })

  it('lays every row of both tables on the table’s own columns (subgrid), so a column edge never moves between rows', async () => {
    listRegisterMock.mockResolvedValue([
      {
        operationId: 12,
        occurredOn: '2026-12-08',
        purposeName: 'Хостинг',
        postings: [
          { accountId: 1, currency: 'RUB', amount: -1_500_000n, projectId: null },
          { accountId: 99, currency: 'RUB', amount: 1_500_000n, projectId: 4 },
        ],
      },
    ])
    const host = document.createElement('div')
    host.innerHTML = await render()
    const tables = [...host.querySelectorAll('[role="table"]')]
    expect(tables.map((t) => t.getAttribute('aria-label'))).toEqual(['Счета', 'Последние операции'])
    for (const table of tables) {
      expect(table.className).toMatch(/(^|\s)grid(\s|$)/)
      expect(table.className).toContain('grid-cols-[')
      const rows = [...table.querySelectorAll('[role="row"]')]
      expect(rows.length).toBeGreaterThan(1)
      for (const row of rows) {
        expect(row.className).toContain('grid-cols-subgrid')
        expect(row.className).toContain('col-span-full')
        expect(row.className).not.toContain('grid-cols-[')
      }
    }
  })

  it('«Платежи впереди» lists the requests to pay first and marks those awaiting a decision', async () => {
    listExpenseRequestsMock.mockResolvedValue([
      request({
        id: 3,
        stage: 'decide',
        status: 'submitted',
        note: 'Реклама\nдекабрь',
        amount: 5_000_000n,
      }),
      request({ id: 1, purposeId: 7 }),
    ])
    const html = await render()
    const ahead = tile(html, 'overview-ahead')!

    expect(ahead.indexOf('Хостинг')).toBeGreaterThan(-1)
    expect(ahead.indexOf('Реклама')).toBeGreaterThan(ahead.indexOf('Хостинг'))
    expect(ahead).toContain('на согласовании')
    expect(ahead).not.toContain('декабрь')
  })

  it('EARS-371: «Платежи впереди» calls no request approved that nobody approved', async () => {
    listExpenseRequestsMock.mockResolvedValue([
      request({ id: 1, status: 'submitted', decidedAt: null, occurredOn: '2026-11-20' }),
    ])
    const ahead = tile(await render(), 'overview-ahead')!

    expect(ahead).toContain('сначала к оплате, затем на согласовании')
    expect(ahead).toContain('оплачена 20.11.2026, не проведена')
    expect(ahead).not.toContain('одобрен')
  })

  it('«Платежи впереди» drops a payment there is no whole row for, so its link leaves the tab order', async () => {
    listExpenseRequestsMock.mockResolvedValue(
      [1, 2, 3, 4, 5, 6].map((id) => request({ id, purposeId: 7 })),
    )
    const host = document.createElement('div')
    host.innerHTML = await render()
    const rows = [...host.querySelectorAll('[data-testid="overview-ahead"] li')]
    expect(rows).toHaveLength(5)
    rows.forEach((row, index) => {
      expect(row.className).toMatch(/(^|\s)h-13(\s|$)/) // 3.25rem, what the limits count in
      const limit = /container\(height<([\d.]+)rem\)\]:hidden/.exec(row.className)?.[1]
      expect(limit).toBe(index === 0 ? undefined : String((index + 1) * 3.25))
    })
  })

  it('«Последние операции» shows the latest money movements, a transfer as such', async () => {
    listRegisterMock.mockResolvedValue([
      {
        operationId: 12,
        occurredOn: '2026-12-08',
        purposeName: 'Хостинг',
        postings: [
          { accountId: 1, currency: 'RUB', amount: -1_500_000n, projectId: null },
          { accountId: 99, currency: 'RUB', amount: 1_500_000n, projectId: 4 },
        ],
      },
      {
        operationId: 11,
        occurredOn: '2026-12-07',
        purposeName: null,
        postings: [
          { accountId: 1, currency: 'RUB', amount: -500_000n, projectId: null },
          { accountId: 2, currency: 'RUB', amount: 500_000n, projectId: null },
        ],
      },
    ])
    const html = await render()
    const operations = tile(html, 'overview-operations')!

    expect(listRegisterMock).toHaveBeenCalledWith({ limit: 60 })
    expect(operations).toContain('08.12.2026')
    expect(operations).toContain('Хостинг')
    expect(operations).toContain('Академия')
    expect(operations).toContain('−15 000₽')
    expect(operations).toContain('Операция №11')
    expect(operations).toContain('перевод')
  })

  it('«Последние операции» orders by the operation’s date, a backdated entry at its own date', async () => {
    const entry = (operationId: number, occurredOn: string) => ({
      operationId,
      occurredOn,
      purposeName: `Операция-${operationId}`,
      postings: [{ accountId: 1, currency: 'RUB', amount: -100n, projectId: null }],
    })
    listRegisterMock.mockResolvedValue([entry(30, '2026-11-05'), entry(29, '2026-12-01')])
    const html = await render()
    const operations = tile(html, 'overview-operations')!

    expect(operations.indexOf('Операция-29')).toBeLessThan(operations.indexOf('Операция-30'))
  })

  it('«Куда ушли деньги» is the budget’s ranked list, shared with the budget report', async () => {
    const html = await render()

    expect(getBudgetDashboardMock).toHaveBeenCalledWith(expect.anything(), {
      period: 'all',
      currency: 'RUB',
    })
    expect(tile(html, 'overview-breakdown')).toContain('Академия')
    expect(tile(html, 'overview-breakdown')).toContain('300 000')
  })
})
