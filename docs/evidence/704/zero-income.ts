/**
 * The #704 frame the stand cannot show: its seed has income. The header the app
 * ships (`BudgetHeader`) is rendered with SYNTHETIC figures and income at zero,
 * then put in place of the stand page's own header, so the styles, fonts and
 * width are the page's. It is a component render, not stand data.
 *
 * Usage: pnpm exec tsx docs/evidence/704/zero-income.ts <baseURL> <outDir>
 */
import { chromium } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { WaterlineSvg } from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'
import { BudgetHeader } from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetHeader'
import { budgetScreen } from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'
import type { BudgetDashboardView, BudgetFigure } from '../../../src/lib/finance'
import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? 'docs/evidence/704'
const ROUTE = '/p/finance/reports/budget'

const rub = (roubles: number): BudgetFigure => ({
  status: 'known',
  amount: BigInt(roubles) * 100n,
})

const SPENT = [300_000, 900_000, 1_500_000, 2_100_000, 2_750_000, 3_400_000, 4_200_000]
const MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
const point = (month: string, index: number) => ({
  month,
  net: rub(-SPENT[index]!),
  contributed: rub(index < 2 ? 2_500_000 : 4_500_000),
  provisional: false,
})

const dashboard = {
  currency: 'RUB',
  startsOn: '2026-06-01',
  today: '2026-12-14',
  display: { currency: 'RUB', converted: false },
  precisions: new Map([['RUB', 2]]),
  months: MONTHS.map((month) => ({ month, partial: month === '2026-12' ? 'current' : null })),
  waterline: MONTHS.map(point),
  netResult: rub(-4_200_000),
  glass: {
    limit: rub(6_000_000),
    spent: rub(4_200_000),
    remaining: rub(1_800_000),
    shareUsed: '70,0',
    remainingShare: '30,0',
    fill: 0.7,
    state: 'normal',
    spentProvisional: false,
    provisional: null,
  },
  money: {
    contributed: rub(4_500_000),
    income: rub(0),
    spent: rub(4_200_000),
    owed: rub(300_000),
    owedProvisional: false,
    cashAtCost: rub(600_000),
    paidOut: rub(3_900_000),
    reconciles: true,
    equation: null,
  },
  runway: {
    case: 'value',
    months: '2,5',
    n: 3,
    avgGross: rub(633_333),
    avgNet: rub(633_333),
    averagedMonths: ['2026-09', '2026-10', '2026-11'],
    last: { month: '2026-11', gross: rub(650_000) },
    divisor: 'last',
    committed: rub(200_000),
    free: rub(1_600_000),
    provisional: false,
  },
} as unknown as BudgetDashboardView

async function main() {
  const markup = renderToStaticMarkup(
    createElement(BudgetHeader, { screen: budgetScreen(dashboard) }),
  )
  const browser = await chromium.launch()
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await signInThroughZitadel(
    page,
    ROUTE,
    {
      username: process.env.E2E_MEMBER_USERNAME ?? '',
      password: process.env.E2E_MEMBER_PASSWORD ?? '',
    },
    { idpHost: process.env.E2E_IDP_HOST },
  )
  await page.goto(ROUTE, { waitUntil: 'networkidle' })
  await page.evaluate((html) => {
    const row = document.querySelector('[data-testid="budget-money"]')!
    const frame = document.createElement('div')
    frame.id = 'zero-income'
    frame.className = row.parentElement!.className
    frame.innerHTML = html
    // React keeps its own nodes: they are hidden, never removed.
    const style = document.createElement('style')
    style.textContent = '[data-own-page] > :not(#zero-income) { display: none !important }'
    document.head.append(style)
    row.parentElement!.setAttribute('data-own-page', '')
    row.parentElement!.append(frame)
  }, markup)
  // The chart is drawn at its measured size, as the app does after mounting.
  const chart = page.locator('#zero-income [data-testid="budget-waterline"]')
  const box = (await chart.boundingBox())!
  const svg = renderToStaticMarkup(
    createElement(WaterlineSvg, {
      points: dashboard.waterline.map((p, index) => ({
        key: p.month,
        label: ['июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][index]!,
        net: -SPENT[index]!,
        contributed: index < 2 ? 2_500_000 : 4_500_000,
        partial: p.month === '2026-12',
      })),
      limit: 6_000_000,
      labels: { net: '−4 200 000 ₽', contributed: '4 500 000 ₽', limit: '−6 000 000 ₽' },
      width: Math.round(box.width),
      height: Math.round(box.height),
      frame: { className: 'absolute inset-0' },
    }),
  )
  await chart.evaluate((node, html) => (node.innerHTML = html), svg)
  await page.locator('#zero-income').screenshot({ path: `${outDir}/zero-income-1440-light.png` })
  await browser.close()
}

void main()
