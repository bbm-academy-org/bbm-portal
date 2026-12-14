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
import {
  budgetScreen,
  figureValue,
  monthShort,
} from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'
import type { BudgetDashboardView, BudgetFigure, BudgetReading } from '../../../src/lib/finance'
import { buildBudgetDashboard } from '../../../src/lib/finance/budget/dashboard'
import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? 'docs/evidence/704'
const ROUTE = '/p/finance/reports/budget'

const rub = (roubles: number): BudgetFigure => ({
  status: 'known',
  amount: BigInt(roubles) * 100n,
})

const TODAY = '2026-12-14'
const START = '2026-06-01'
const SPEND: [day: string, roubles: number][] = [
  ['2026-06-10', 300_000],
  ['2026-07-10', 600_000],
  ['2026-08-10', 600_000],
  ['2026-09-10', 600_000],
  ['2026-10-10', 650_000],
  ['2026-11-10', 650_000],
  ['2026-12-10', 800_000],
]
const CONTRIBUTIONS: [day: string, roubles: number][] = [
  ['2026-06-01', 2_500_000],
  ['2026-08-01', 2_000_000],
]
const total = (rows: [string, number][]) => rows.reduce((sum, [, roubles]) => sum + roubles, 0)
const spent = total(SPEND)
const LIMIT = 6_000_000
const OWED = 300_000

const item = (kind: 'expense' | 'contribution', day: string, roubles: number, id: number) =>
  ({
    kind,
    operationId: id,
    occurredOn: day,
    currency: 'RUB',
    quantity: BigInt(roubles) * 100n,
    value: rub(roubles),
    provisional: false,
    projectId: null,
    categoryId: null,
  }) as BudgetReading['items'][number]

/** Only the inputs are made up: every figure on the frame is the shipped function's. */
const dashboard: BudgetDashboardView = {
  ...buildBudgetDashboard({
    reading: {
      currency: 'RUB',
      limit: BigInt(LIMIT) * 100n,
      startsOn: START,
      spent: rub(spent),
      remaining: rub(LIMIT - spent),
      contributed: rub(total(CONTRIBUTIONS)),
      income: rub(0),
      owed: rub(OWED),
      owedProvisional: false,
      owedParts: [
        {
          operationId: 7,
          occurredOn: '2026-12-10',
          currency: 'RUB',
          quantity: BigInt(OWED) * 100n,
          value: rub(OWED),
          provisional: false,
        },
      ],
      cashAtCost: rub(total(CONTRIBUTIONS) - spent + OWED),
      breakdown: { projects: [], exchangeResult: rub(0) },
      reconciles: true,
      firstOperationOn: START,
      provisional: null,
      opaque: [],
      items: [
        ...SPEND.map(([day, roubles], index) => item('expense', day, roubles, index + 1)),
        ...CONTRIBUTIONS.map(([day, roubles], index) =>
          item('contribution', day, roubles, index + 101),
        ),
      ],
    },
    committed: rub(200_000),
    today: TODAY,
    period: 'all',
    operations: new Map(),
    names: { projects: new Map(), categories: new Map(), counterparties: new Map() },
  }),
  candidates: [],
  precisions: new Map([['RUB', 2]]),
}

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
  const screen = budgetScreen(dashboard)
  const last = dashboard.waterline.at(-1)!
  const svg = renderToStaticMarkup(
    createElement(WaterlineSvg, {
      points: dashboard.waterline.map((point, index) => ({
        key: point.month,
        label: monthShort(point.month),
        net: figureValue(point.net, 2),
        contributed: figureValue(point.contributed, 2),
        partial: dashboard.months[index]?.partial != null,
      })),
      limit: LIMIT,
      labels: {
        net: screen.money(last.net),
        contributed: screen.money(last.contributed),
        limit: screen.money(rub(-LIMIT)),
      },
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
