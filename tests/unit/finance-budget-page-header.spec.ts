// Specifies the header of src/app/(platform)/p/(workspace)/finance/reports/budget/page.tsx.
//
// #702 defect 1: the dashboard had no way back to the Finance section — only a
// 12-px muted breadcrumb whose link read as plain text. The header now leads with
// an explicit back link to /p/finance, in every state of the page.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import BudgetDashboardPage from '@/app/(platform)/p/(workspace)/finance/reports/budget/page'

const authMock = vi.hoisted(() => vi.fn())
const getLiveBudgetMock = vi.hoisted(() => vi.fn())

vi.mock('@/auth', () => ({ auth: authMock }))
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  forbidden: vi.fn(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/p/finance/reports/budget',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/finance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance')>()
  return {
    ...actual,
    getLiveBudget: getLiveBudgetMock,
    getFirstOperationOn: async () => '2026-01-01',
    listCurrencies: async () => [],
  }
})

describe('/p/finance/reports/budget header', () => {
  beforeEach(() => {
    authMock.mockReset()
    getLiveBudgetMock.mockReset()
  })

  it('leads with a back link to the Finance section', async () => {
    authMock.mockResolvedValue({ user: { email: 'member@bbm.local', roles: ['platform-user'] } })
    getLiveBudgetMock.mockResolvedValue(null)
    const html = renderToStaticMarkup(
      await BudgetDashboardPage({ searchParams: Promise.resolve({}) }),
    )
    const back = html.match(/<a[^>]*data-testid="budget-back"[^>]*>(.*?)<\/a>/)
    expect(back, 'no back link in the header').not.toBeNull()
    expect(back![0]).toContain('href="/p/finance"')
    expect(back![1]).toContain('Финансы')
    // the back link comes before the page title
    expect(html.indexOf('data-testid="budget-back"')).toBeLessThan(html.indexOf('Бюджет BBM'))
  })
})
