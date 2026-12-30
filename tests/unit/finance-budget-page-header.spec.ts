// Specifies the header of src/app/(platform)/p/(workspace)/finance/reports/budget/page.tsx.
//
// #702 defect 1: the dashboard had no way back to the Finance section — only a
// 12-px muted breadcrumb whose link read as plain text. The header now leads with
// an explicit back link to /p/finance, in every state of the page.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import BudgetDashboardPage from '@/app/(platform)/p/(workspace)/finance/reports/budget/page'
import type { BudgetFigure } from '@/lib/finance'
import { buildBudgetDashboard } from '@/lib/finance/budget/dashboard'
import type { BudgetItem, BudgetReading } from '@/lib/finance/budget/replay'

const authMock = vi.hoisted(() => vi.fn())
const getLiveBudgetMock = vi.hoisted(() => vi.fn())
const getBudgetDashboardMock = vi.hoisted(() => vi.fn())

vi.mock('@/auth', () => ({ auth: authMock }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  forbidden: vi.fn(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/p/finance/reports/budget',
  useSearchParams: () => new URLSearchParams(),
}))
// The breakdown brings the Refine router along; nothing here reads it.
vi.mock('@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown', () => ({
  BudgetBreakdown: () => null,
}))
vi.mock('@/lib/finance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance')>()
  return {
    ...actual,
    getLiveBudget: getLiveBudgetMock,
    getBudgetDashboard: getBudgetDashboardMock,
    getFirstOperationOn: async () => '2026-01-01',
    listCurrencies: async () => [],
    getApprovalSettingsInForce: async () => ({
      ...actual.DEFAULT_APPROVAL_SETTINGS,
      votingDays: 9,
    }),
  }
})

describe('/p/finance/reports/budget header', () => {
  beforeEach(() => {
    authMock.mockReset()
    getLiveBudgetMock.mockReset()
  })

  it('EARS-1046: leads with a back link to the Finance section, and has the rules without a limit', async () => {
    authMock.mockResolvedValue({ user: { email: 'member@bbm.local', roles: ['platform-user'] } })
    getLiveBudgetMock.mockResolvedValue(null)
    const html = renderToStaticMarkup(
      await BudgetDashboardPage({ searchParams: Promise.resolve({}) }),
    )
    const back = html.match(/<a[^>]*data-testid="budget-back"[^>]*>(.*?)<\/a>/)
    expect(back, 'no back link in the header').not.toBeNull()
    expect(back![0]).toContain('href="/p/finance"')
    expect(back![1]).toContain('Финансы')
    expectApproval(html)
    // the back link comes before the page title
    expect(html.indexOf('data-testid="budget-back"')).toBeLessThan(html.indexOf('Бюджет BBM'))
  })
})

/** The links to the budgets and the rules, and the rules as the last block (spec 746, #801). */
function expectApproval(html: string) {
  const host = document.createElement('div')
  host.innerHTML = html
  const hrefs = [...host.querySelectorAll('header a')].map((link) => link.getAttribute('href'))
  expect(hrefs).toEqual(expect.arrayContaining(['/p/finance/budgets', '#approval-rules']))
  const blocks = [...host.querySelectorAll('section > div > section')]
  expect(blocks.at(-1)!.id).toBe('approval-rules')
  // The settings in force, not the defaults.
  expect(blocks.at(-1)!.textContent).toContain('обычно даётся 9 дней')
}

describe('«Как посчитано»', () => {
  it('EARS-733/1046: writes «одобрено к оплате» with the kopecks the header shows', async () => {
    const known = (amount: bigint): BudgetFigure => ({ status: 'known', amount })
    const spend = {
      kind: 'expense',
      operationId: 1,
      occurredOn: '2026-05-05',
      currency: 'RUB',
      quantity: 100_000_00n,
      value: known(100_000_00n),
      provisional: false,
      projectId: null,
      categoryId: null,
    } as BudgetItem
    const reading = {
      currency: 'RUB',
      startsOn: '2026-01-01',
      limit: 1_000_000_00n,
      spent: known(100_000_00n),
      remaining: known(900_000_00n),
      contributed: known(0n),
      income: known(0n),
      owed: known(0n),
      owedProvisional: false,
      owedParts: [],
      cashAtCost: known(0n),
      provisional: null,
      reconciles: true,
      opaque: [],
      items: [spend],
    } as unknown as BudgetReading
    authMock.mockResolvedValue({ user: { email: 'member@bbm.local', roles: ['platform-user'] } })
    getLiveBudgetMock.mockResolvedValue({ id: 1, name: 'Бюджет', startsOn: '2026-01-01' })
    getBudgetDashboardMock.mockResolvedValue({
      ...buildBudgetDashboard({
        reading,
        today: '2026-06-15',
        period: 'all',
        committed: known(200_000_05n),
        operations: new Map(),
        names: { projects: new Map(), categories: new Map(), counterparties: new Map() },
      }),
      candidates: [],
      precisions: new Map([['RUB', 2]]),
    })

    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(
      await BudgetDashboardPage({ searchParams: Promise.resolve({}) }),
    )
    expectApproval(host.innerHTML)
    const text = (testId: string) =>
      (host.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '').replace(/\s/g, ' ')
    expect(text('budget-money')).toContain('одобрено к оплате200 000,05')
    expect(text('budget-method-runway')).toContain('одобрено к оплате 200 000,05 ₽')
  })
})
