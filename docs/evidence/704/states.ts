/**
 * The states of the budget header side by side (#704): the stand's data can
 * show only one. The header the app ships (`BudgetHeader`) is rendered from
 * SYNTHETIC operations, the same made-up book as the approved frame, and put in
 * place of the stand page's own content, so the styles, fonts and width are the
 * page's. These are component renders, not stand data.
 *
 * Usage: pnpm exec tsx docs/evidence/704/states.ts <baseURL> <outDir> [width]
 */
import { chromium } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { WaterlineSvg } from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'
import {
  BudgetHeader,
  waterlineProps,
} from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetHeader'
import { budgetScreen } from '../../../src/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'
import type { BudgetDashboardView, BudgetFigure, BudgetReading } from '../../../src/lib/finance'
import { buildBudgetDashboard } from '../../../src/lib/finance/budget/dashboard'
import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3002'
const outDir = process.argv[3] ?? 'docs/evidence/704'
const ROUTE = '/p/finance/reports/budget'

const rub = (roubles: number): BudgetFigure => ({
  status: 'known',
  amount: BigInt(roubles) * 100n,
})

const TODAY = '2026-12-14'
const START = '2026-05-01'
const LIMIT = 6_000_000
const MONTHS = ['05', '06', '07', '08', '09', '10', '11', '12']
const CONTRIBUTIONS: [month: string, thousands: number][] = [
  ['05', 2_000],
  ['07', 1_000],
  ['09', 1_000],
  ['11', 500],
]

const NEW_BUDGET_CONTRIBUTIONS: typeof CONTRIBUTIONS = [['12', 2_000]]

/** Thousands of roubles per month, May to December; every figure on a frame is computed from them. */
const BOOKS = {
  loss: {
    spend: [400, 500, 500, 550, 450, 600, 900, 100],
    income: [0, 0, 0, 0, 0, 0, 0, 0],
    owed: 300,
    committed: 200,
  },
  level: {
    spend: [500, 600, 700, 750, 500, 450, 400, 100],
    income: [0, 0, 0, 0, 100, 200, 300, 0],
    owed: 200,
    committed: 200,
  },
  plus: {
    spend: [500, 600, 600, 500, 300, 300, 300, 100],
    income: [0, 100, 300, 600, 700, 800, 900, 200],
    owed: 100,
    committed: 100,
  },
  // One large income in July, losses now: red, over a result above zero (EARS-747).
  windfall: {
    spend: [400, 500, 500, 550, 450, 600, 900, 100],
    income: [0, 0, 5_500, 0, 0, 0, 0, 0],
    owed: 300,
    committed: 200,
  },
  // The budget started this month: no full month, so no verdict (EARS-746).
  none: {
    startsOn: '2026-12-01',
    spend: [0, 0, 0, 0, 0, 0, 0, 100],
    income: [],
    owed: 0,
    committed: 50,
  },
}
type State = keyof typeof BOOKS
type Book = {
  startsOn?: string
  spend: number[]
  income: number[]
  owed: number
  committed: number
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

const item = (kind: 'expense' | 'income' | 'contribution', month: string, thousands: number) =>
  ({
    kind,
    operationId: Number(month) * 10 + kind.length,
    occurredOn: `2026-${month}-10`,
    currency: 'RUB',
    quantity: BigInt(thousands) * 100_000n,
    value: rub(thousands * 1_000),
    provisional: false,
    projectId: null,
    categoryId: null,
  }) as BudgetReading['items'][number]

function dashboardOf(state: State): BudgetDashboardView {
  const book: Book = BOOKS[state]
  const startsOn = book.startsOn ?? START
  const contributions = book.startsOn === undefined ? CONTRIBUTIONS : NEW_BUDGET_CONTRIBUTIONS
  const spent = sum(book.spend) * 1_000
  const income = sum(book.income) * 1_000
  const contributed = sum(contributions.map(([, thousands]) => thousands)) * 1_000
  const owed = book.owed * 1_000
  return {
    ...buildBudgetDashboard({
      reading: {
        currency: 'RUB',
        limit: BigInt(LIMIT) * 100n,
        startsOn,
        spent: rub(spent),
        remaining: rub(LIMIT - spent),
        contributed: rub(contributed),
        income: rub(income),
        owed: rub(owed),
        owedProvisional: false,
        owedParts: [
          {
            operationId: 125,
            occurredOn: '2026-12-10',
            currency: 'RUB',
            quantity: BigInt(owed) * 100n,
            value: rub(owed),
            provisional: false,
          },
        ],
        cashAtCost: rub(contributed + income - spent + owed),
        breakdown: { projects: [], exchangeResult: rub(0) },
        reconciles: true,
        firstOperationOn: startsOn,
        provisional: null,
        opaque: [],
        items: [
          ...MONTHS.flatMap((month, index) => [
            ...(book.spend[index] === 0 ? [] : [item('expense', month, book.spend[index]!)]),
            ...((book.income[index] ?? 0) === 0
              ? []
              : [item('income', month, book.income[index]!)]),
          ]),
          ...contributions.map(([month, thousands]) => item('contribution', month, thousands)),
        ],
      },
      committed: rub(book.committed * 1_000),
      today: TODAY,
      period: 'all',
      operations: new Map(),
      names: { projects: new Map(), categories: new Map(), counterparties: new Map() },
    }),
    candidates: [],
    precisions: new Map([['RUB', 2]]),
  }
}

async function main() {
  const width = Number(process.argv[4] ?? 2560)
  const browser = await chromium.launch()
  const context = await browser.newContext({ baseURL, viewport: { width, height: 1440 } })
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
  for (const state of Object.keys(BOOKS) as State[]) {
    const screen = budgetScreen(dashboardOf(state))
    const html = renderToStaticMarkup(createElement(BudgetHeader, { screen }))
    await page.goto(ROUTE, { waitUntil: 'networkidle' })
    await page.evaluate((markup) => {
      const own = document.querySelector('[data-testid="budget-money"]')!.parentElement!
      const frame = document.createElement('div')
      frame.id = 'synthetic'
      frame.className = own.className
      frame.innerHTML = markup
      // React keeps its own nodes: they are hidden, never removed.
      const style = document.createElement('style')
      style.textContent =
        '[data-own-page] > :not(#synthetic), nextjs-portal { display: none !important }'
      document.head.append(style)
      own.setAttribute('data-own-page', '')
      own.append(frame)
    }, html)
    // The chart is drawn at its measured size, as the app does after mounting:
    // the props come from the very element `BudgetHeader` builds.
    const chart = page.locator('#synthetic [data-testid="budget-waterline"]')
    const box = (await chart.boundingBox())!
    const svg = renderToStaticMarkup(
      createElement(WaterlineSvg, {
        ...waterlineProps(screen),
        width: Math.round(box.width),
        height: Math.round(box.height),
        frame: { className: 'absolute inset-0' },
      }),
    )
    await chart.evaluate((node, markup) => (node.innerHTML = markup), svg)
    for (const theme of ['light', 'dark']) {
      await page.evaluate(
        (dark) => document.documentElement.classList.toggle('dark', dark),
        theme === 'dark',
      )
      await page.waitForTimeout(300)
      await page
        .locator('#synthetic')
        .screenshot({ path: `${outDir}/state-${state}-${width}-${theme}.png` })
    }
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
  }
  await browser.close()
}

void main()
