/**
 * The budget dashboard's header on screen (spec 584 §I, issue #704; the picked
 * frame is `design-source/finance/budget-header.dc.html`, variant «Б»): the five
 * figures in their order, the net result as a loss, the runway with what it is
 * computed from, and every state the frame does not draw. Synthetic amounts only.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { MonthlyBurnSvg } from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'
import { BudgetHeader } from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetHeader'
import { budgetScreen } from '@/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'
import type { BudgetDashboardView, BudgetFigure } from '@/lib/finance'

const rub = (roubles: number): BudgetFigure => ({
  status: 'known',
  amount: BigInt(roubles) * 100n,
})
const withheld = (code: string): BudgetFigure => ({ status: 'withheld', currencies: [code] })

type Overrides = {
  glass?: Record<string, unknown>
  runway?: Record<string, unknown>
  money?: Record<string, unknown>
  netResult?: BudgetFigure
}

function dashboard(over: Overrides = {}): BudgetDashboardView {
  const month = (key: string, gross: number, partial: string | null = null) => ({
    month: key,
    gross: rub(gross),
    income: rub(0),
    net: rub(gross),
    partial,
    provisional: false,
    inPeriod: key === '2026-12',
  })
  const point = (key: string, net: number) => ({
    month: key,
    net: rub(net),
    contributed: rub(4_500_000),
    provisional: false,
  })
  return {
    currency: 'RUB',
    startsOn: '2026-05-01',
    today: '2026-12-14',
    display: { currency: 'RUB', converted: false },
    precisions: new Map([['RUB', 2]]),
    months: [month('2026-10', 600_000), month('2026-11', 800_000), month('2026-12', 1, 'current')],
    waterline: [
      point('2026-10', -3_300_000),
      point('2026-11', -4_100_000),
      point('2026-12', -4_200_000),
    ],
    netResult: over.netResult ?? rub(-4_200_000),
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
      ...over.glass,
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
      ...over.money,
    },
    runway: {
      case: 'value',
      months: '2,0',
      n: 3,
      avgGross: rub(650_000),
      avgNet: rub(650_000),
      averagedMonths: ['2026-09', '2026-10', '2026-11'],
      last: { month: '2026-11', gross: rub(800_000) },
      divisor: 'last',
      committed: rub(200_000),
      free: rub(1_600_000),
      provisional: false,
      ...over.runway,
    },
  } as unknown as BudgetDashboardView
}

function render(over?: Overrides): HTMLElement {
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(
    createElement(BudgetHeader, { screen: budgetScreen(dashboard(over)) }),
  )
  return host
}
const text = (element: Element | null) =>
  (element?.textContent ?? '').replace(/\u00a0/g, ' ').replace(/(\d)₽/g, '$1 ₽')
const at = (host: HTMLElement, testId: string) =>
  text(host.querySelector(`[data-testid="${testId}"]`))

describe('EARS-733: the first row', () => {
  it('EARS-733: shows investment, income at zero, spent, debts and account balances in this order', () => {
    const host = render()
    const tiles = [...host.querySelector('[data-testid="budget-money"]')!.children].map(text)
    expect(tiles).toHaveLength(5)
    expect(tiles[0]).toMatch(/^Инвестиции6 000 000 ₽.*внесено 4 500 000 ₽/)
    expect(tiles[1]).toMatch(/^Доходдохода нет0 ₽с 1 мая 2026/)
    expect(tiles[2]).toMatch(/^Потрачено.*4 200 000 ₽70,0% лимитавыплачено 3 900 000 ₽/)
    expect(tiles[3]).toMatch(/^Долги участникам300 000 ₽.*одобрено к оплате200 000 ₽/)
    expect(tiles[4]).toMatch(/^Деньги на счетах.*600 000 ₽по себестоимости/)
  })

  it('EARS-733: opens the account balances card from the balances tile', () => {
    const links = [...render().querySelectorAll('[data-testid="budget-money"] a')]
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '#budget-monthly-title',
      '/p/finance#finance-accounts',
    ])
  })

  it('EARS-733: drops the «дохода нет» word once there is income', () => {
    expect(at(render({ money: { income: rub(50_000) } }), 'budget-money')).not.toContain(
      'дохода нет',
    )
  })

  it('EARS-708: shows «выплачено» only where the budget reconciles', () => {
    expect(at(render({ money: { paidOut: null } }), 'budget-money')).not.toContain('выплачено')
  })

  it('EARS-720: names the currency of a withheld «одобрено к оплате», and of a withheld figure', () => {
    const host = render({
      runway: { case: 'withheld', months: null, committed: withheld('KZT'), free: withheld('KZT') },
      money: { owed: withheld('USD') },
    })
    expect(at(host, 'budget-money')).toContain('не посчитано: USD')
    expect(at(host, 'budget-money')).toContain('не посчитано: KZT')
    expect(at(host, 'budget-runway')).toContain('не посчитан')
  })

  it('EARS-719: marks spent, debts and the runway «предварительно»', () => {
    const host = render({
      glass: { spentProvisional: true, provisional: { count: 2, amount: rub(90_000) } },
      money: { owedProvisional: true },
      runway: { provisional: true },
    })
    expect(at(host, 'budget-money').match(/предварительно/g)).toHaveLength(2)
    expect(at(host, 'budget-net-result')).toContain('предварительно')
    expect(at(host, 'budget-runway')).toContain('В потраченном предварительно 90 000 ₽')
  })
})

describe('EARS-733: the net result', () => {
  it('EARS-733: is a loss in words and in the loss colour while negative', () => {
    const host = render()
    const panel = host.querySelector('[data-testid="budget-net-result"]')!
    expect(text(panel)).toContain('Результат с начала бюджета')
    expect(text(panel)).toContain('убыток')
    expect(text(panel)).toContain('доход 0 ₽ − потрачено 4 200 000 ₽')
    expect(panel.querySelector('[data-headline]')!.className).toContain('text-neg')
  })

  it('EARS-733: carries neither the word nor the colour at zero or above', () => {
    for (const roubles of [0, 70_000]) {
      const panel = render({ netResult: rub(roubles) }).querySelector(
        '[data-testid="budget-net-result"]',
      )!
      expect(text(panel)).not.toContain('убыток')
      expect(panel.querySelector('[data-headline]')!.className).not.toContain('text-neg')
      expect(panel.className).not.toContain('border-neg')
    }
  })

  it('EARS-715: runs the waterline over every month, whatever period is picked', () => {
    // only December is in the period of this dashboard
    const chart = at(render(), 'budget-waterline')
    for (const month of ['окт', 'ноя', 'дек']) expect(chart).toContain(month)
  })
})

describe('EARS-734: the runway panel', () => {
  it('EARS-734: shows the number, its label and what it is computed from', () => {
    const panel = at(render(), 'budget-runway')
    expect(panel).toContain('≈ 2,0')
    expect(panel).toContain('при текущем темпе')
    expect(panel).toMatch(/Уже одобрено к оплате−200 000 ₽/)
    expect(panel).toMatch(/Свободно1 600 000 ₽/)
    expect(panel).toMatch(/Расход за ноябрь800 000 ₽/)
    expect(panel).not.toContain('Средний расход')
    expect(panel).toContain('второй — среднее за 3 мес., 650 000 ₽')
    expect(panel).toContain('в расчёт он не входит')
  })

  it('EARS-734: names the trailing average as the burn when that is what it divided by', () => {
    const panel = at(
      render({
        runway: {
          divisor: 'average',
          months: '2,4',
          avgGross: rub(650_000),
          last: { month: '2026-11', gross: rub(300_000) },
        },
      }),
      'budget-runway',
    )
    expect(panel).toMatch(/Средний расход за 3 мес\.650 000 ₽/)
    expect(panel).not.toContain('Расход за ноябрь')
    expect(panel).toContain('второй — ноябрь, 300 000 ₽')
  })

  it.each([
    ['exhausted', 'лимит исчерпан'],
    ['committed', 'лимит занят одобренными заявками'],
    ['withheld', 'не посчитан'],
    ['noSpend', 'за последние 3 мес. расходов по бюджету не было'],
  ])('EARS-734: case %s shows its words and no number', (runwayCase, words) => {
    const panel = at(
      render({ runway: { case: runwayCase, months: null, divisor: null } }),
      'budget-runway',
    )
    expect(panel).toContain(words)
    expect(panel).not.toContain('при текущем темпе')
    expect(panel).not.toContain('≈')
    expect(panel).not.toContain('Делим')
  })

  it('EARS-734: with no complete month asks for one and names no burn', () => {
    const panel = at(
      render({
        runway: {
          case: 'needMonth',
          months: null,
          divisor: null,
          n: 0,
          avgGross: null,
          avgNet: null,
          averagedMonths: [],
          last: null,
        },
      }),
      'budget-runway',
    )
    expect(panel).toContain('нужен хотя бы один полный месяц')
    expect(panel).not.toContain('Расход за')
  })

  it('EARS-706: an overrun shows a negative remainder and the overflow', () => {
    const host = render({
      glass: {
        state: 'overflow',
        fill: 1.2,
        remaining: rub(-1_200_000),
        remainingShare: '−20,0',
        shareUsed: '120,0',
      },
      runway: { case: 'exhausted', months: null, divisor: null, free: rub(-1_400_000) },
    })
    expect(at(host, 'budget-remaining')).toContain('−1 200 000 ₽')
    expect(at(host, 'budget-glass')).toContain('перерасход')
  })
})

describe('EARS-733: net burn in the monthly chart', () => {
  const svg = (net: number, partial = false) =>
    renderToStaticMarkup(
      createElement(MonthlyBurnSvg, {
        columns: [{ key: '2026-11', label: 'ноя', gross: 100, net, partial, provisional: false }],
        averages: null,
        width: 600,
      }),
    )
  const netBar = (html: string) => /<path[^>]*data-series="net"[^>]*>/.exec(html)![0]

  it('EARS-733: is drawn in the loss colour', () => {
    expect(netBar(svg(100))).toContain('stroke="var(--neg)"')
    expect(netBar(svg(100))).toContain('fill="var(--neg)"')
  })

  it('EARS-733: is not drawn as a loss in a month whose income covers the spend', () => {
    expect(netBar(svg(-20))).toContain('stroke="var(--pos)"')
    expect(netBar(svg(-20))).not.toContain('--neg')
    expect(svg(0)).not.toContain('data-series="net"')
  })

  it('EARS-711: is dashed and unfilled in an incomplete month', () => {
    expect(netBar(svg(100, true))).toContain('stroke-dasharray')
    expect(netBar(svg(100, true))).toContain('fill="none"')
  })
})
