/**
 * The budget dashboard's header on screen (spec 584 §I, issue #704; the picked
 * frame is `design-source/finance/budget-header.dc.html`): the verdict band, the five
 * figures in their order, the net result as a loss, the runway with what it is
 * computed from, and every state the frame does not draw. Synthetic amounts only.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  MonthlyBurnSvg,
  WaterlineSvg,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'
import {
  BudgetHeader,
  waterlineProps,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetHeader'
import { budgetScreen } from '@/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'
import type { BudgetDashboardView, BudgetFigure, BudgetVerdict, KnownVerdict } from '@/lib/finance'

const rub = (roubles: number): BudgetFigure => ({
  status: 'known',
  amount: BigInt(roubles) * 100n,
})
const withheld = (code: string): BudgetFigure => ({ status: 'withheld', currencies: [code] })

/** The verdict that belongs to the figures below: 800 000 ₽ a month, 2,0 months left. */
const LOSS = {
  status: 'known',
  state: 'red',
  direction: 'loses',
  causes: ['runwayUnder3', 'lossNotShrinking'],
  provisional: false,
  pace: rub(-800_000),
  spend: rub(800_000),
  spendBasis: 'last',
  income: rub(0),
  averagedMonths: ['2026-09', '2026-10', '2026-11'],
  monthOnMonth: {
    month: '2026-11',
    previous: '2026-10',
    direction: 'worse',
    amount: rub(-200_000),
  },
  coveredSince: null,
  runwayBand: 'under3',
  limitEnd: { kind: 'date', date: '2027-02-14', part: 'middle' },
  fix: {
    income: { from: rub(800_000), now: rub(0) },
    spend: { upTo: rub(266_666), now: rub(800_000) },
    limit: null,
    margin: null,
  },
  projection: { monthsAhead: 2, date: '2027-02-14', value: rub(-6_000_000), reachesLimitEnd: true },
} satisfies KnownVerdict
const AMBER: KnownVerdict = {
  ...LOSS,
  state: 'amber',
  causes: ['lossShrinking'],
  monthOnMonth: { ...LOSS.monthOnMonth, direction: 'better', amount: rub(200_000) },
  runwayBand: 'under6',
}
const CALM: KnownVerdict = {
  ...LOSS,
  state: 'calm',
  direction: 'earns',
  causes: [],
  pace: rub(500_000),
  income: rub(1_300_000),
  coveredSince: '2026-11',
  runwayBand: 'enough',
  limitEnd: { kind: 'date', date: '2027-09-14', part: 'middle' },
  fix: { income: null, spend: null, limit: null, margin: rub(500_000) },
  projection: { monthsAhead: 3, date: '2027-03-14', value: rub(1_900_000), reachesLimitEnd: false },
}
const NONE: BudgetVerdict = {
  status: 'none',
  reason: { kind: 'needMonth' },
  limitBlock: null,
}

type Overrides = {
  verdict?: BudgetVerdict
  display?: { currency: string; converted: boolean }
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
    display: over.display ?? { currency: 'RUB', converted: false },
    verdict: over.verdict ?? LOSS,
    precisions: new Map([
      ['RUB', 2],
      ['USD', 2],
    ]),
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

  it('EARS-733: writes kopecks in the balances when there are any, and flows in whole roubles', () => {
    const kopecks = (minor: bigint): BudgetFigure => ({ status: 'known', amount: minor })
    const host = render({
      glass: { limit: kopecks(600_000_050n), remaining: kopecks(180_000_025n) },
      money: {
        owed: kopecks(30_000_010n),
        paidOut: kopecks(390_000_015n),
        cashAtCost: kopecks(60_000_099n),
        spent: kopecks(420_000_025n),
      },
      runway: { committed: kopecks(20_000_005n), free: kopecks(160_000_020n) },
    })
    const tiles = [...host.querySelector('[data-testid="budget-money"]')!.children].map(text)
    expect(tiles[0]).toContain('6 000 000,50 ₽')
    expect(tiles[2]).toMatch(/4 200 000 ₽.*выплачено 3 900 000,15 ₽/)
    expect(tiles[3]).toMatch(/300 000,10 ₽.*одобрено к оплате200 000,05 ₽/)
    expect(tiles[4]).toContain('600 000,99 ₽')
    // A longer figure takes its own measure, which the tile shrinks it by.
    const em = (tile: Element) =>
      Number(
        tile.querySelector<HTMLElement>('[data-headline]')!.style.getPropertyValue('--figure-em'),
      )
    const limitTile = (h: HTMLElement) =>
      h.querySelector('[data-testid="budget-money"]')!.children[0]!
    expect(em(limitTile(host))).toBeGreaterThan(em(limitTile(render())))
    expect(at(host, 'budget-remaining')).toBe('1 800 000,25 ₽')
    const runway = at(host, 'budget-runway')
    expect(runway).toContain('План · лимит6 000 000,50 ₽')
    expect(runway).toContain('Уже одобрено к оплате−200 000,05 ₽')
    expect(runway).toContain('Свободно1 600 000,20 ₽')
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
  it('EARS-733: is a loss in words, with its minus and in the colour of a losing state', () => {
    const host = render()
    const panel = host.querySelector('[data-testid="budget-net-result"]')!
    expect(text(panel)).toContain('Результат с начала бюджета')
    expect(text(panel)).toContain('убыток')
    expect(text(panel)).toContain('доход 0 ₽ − потрачено 4 200 000 ₽')
    expect(panel.querySelector('[data-headline]')!.textContent).toMatch(/^−/)
    expect(panel.querySelector('[data-headline]')!.className).toContain('text-state-ink')
    expect(panel.getAttribute('data-verdict')).toBe('red')
  })

  it('EARS-733: carries neither the word nor the colour of a loss once the state is calm', () => {
    for (const [roubles, figure] of [
      [0, '0 ₽'],
      [70_000, '+70 000 ₽'],
    ] as const) {
      const panel = render({ netResult: rub(roubles), verdict: CALM }).querySelector(
        '[data-testid="budget-net-result"]',
      )!
      expect(text(panel)).not.toContain('убыток')
      expect(text(panel)).toContain('плюс')
      expect(text(panel.querySelector('[data-headline]'))).toBe(figure)
      expect(panel.getAttribute('data-verdict')).toBe('calm')
      expect(panel.innerHTML).not.toMatch(/--neg|text-neg|border-neg/)
    }
  })

  // One large income earlier, losses now: the pace loses money, the result does not.
  it('EARS-733: a losing state puts neither its word nor its colour on a result at or above zero', () => {
    for (const [state, verdict] of [
      ['red', LOSS],
      ['amber', AMBER],
      ['amber', { ...AMBER, direction: 'earns' }],
    ] as const)
      for (const [roubles, figure] of [
        [0, '0 ₽'],
        [1_500_000, '+1 500 000 ₽'],
      ] as const) {
        const host = render({ netResult: rub(roubles), verdict })
        const panel = host.querySelector('[data-testid="budget-net-result"]')!
        const headline = panel.querySelector('[data-headline]')!
        expect(text(headline)).toBe(figure)
        expect(headline.className).not.toMatch(/text-state-ink|text-neg/)
        expect(text(panel)).not.toMatch(/убыток|выравниваемся|лимит на исходе/)
        // The pace is what loses money: the band and the line keep the state.
        expect(panel.getAttribute('data-verdict')).toBe(state)
        expect(panel.querySelector('[data-series="net-result"]')!.getAttribute('stroke')).toBe(
          'var(--state-line)',
        )
        expect(
          host.querySelector('[data-testid="budget-verdict"]')!.getAttribute('data-verdict'),
        ).toBe(state)
      }
  })

  it('EARS-733: the figures on the waterline follow the same rule as the headline', () => {
    const ink = (net: number, value: number, verdict: KnownVerdict) => {
      const budget = dashboard({
        netResult: rub(net),
        verdict: { ...verdict, projection: { ...CALM.projection!, value: rub(value) } },
      })
      const waterline = budget.waterline.map((point) => ({ ...point, net: rub(net) }))
      const props = waterlineProps(budgetScreen({ ...budget, waterline }))
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(
        createElement(WaterlineSvg, {
          ...props,
          labels: { ...props.labels, net: 'NET' },
          width: 1100,
        }),
      )
      const fill = (content: string) =>
        [...host.querySelectorAll('text')]
          .find((t) => text(t).startsWith(content))!
          .getAttribute('style')
      return [fill('NET'), fill('≈')].map((style) => style?.includes('--state-ink') ?? false)
    }
    expect(ink(1_500_000, 300_000, LOSS)).toEqual([false, false])
    expect(ink(1_500_000, -300_000, LOSS)).toEqual([false, true])
    expect(ink(-1_500_000, -3_000_000, LOSS)).toEqual([true, true])
    expect(ink(-1_500_000, 300_000, CALM)).toEqual([false, true])
  })

  it('EARS-715: runs the waterline over every month, whatever period is picked', () => {
    // only December is in the period of this dashboard
    const chart = at(render(), 'budget-waterline')
    for (const month of ['окт', 'ноя', 'дек']) expect(chart).toContain(month)
  })
})

describe('EARS-742: the verdict band', () => {
  const band = (verdict: BudgetVerdict) =>
    render({ verdict }).querySelector('[data-testid="budget-verdict"]')!

  it('EARS-742: opens the header, before the first row', () => {
    const host = render()
    expect([...host.children].slice(0, 2).map((e) => e.getAttribute('data-testid'))).toEqual([
      'budget-verdict',
      'budget-money',
    ])
  })

  it('EARS-742: gives the icon, the word, the headline, the end, the basis and the fixes', () => {
    const red = band(LOSS)
    expect(red.querySelector('svg')!.getAttribute('aria-hidden')).not.toBeNull()
    expect(text(red.querySelector('#budget-verdict-word'))).toBe('убыток')
    expect(text(red.querySelector('h2'))).toBe('Бюджет теряет 800 000 ₽ в месяц')
    expect(text(red.querySelector('b'))).toBe('в середине февраля 2027. ')
    expect(text(red)).toContain('Темп — средний доход за 3 мес. минус больший из расходов')
    expect(text(red.querySelector('h3'))).toBe('Что это исправит')
    expect([...red.querySelectorAll('dl > div')].map(text)).toEqual([
      'Доход от 800 000 ₽ в месяцсейчас 0 ₽ · убыток перестанет расти',
      'Расход до 266 666 ₽ в месяцсейчас 800 000 ₽ · лимита хватит на полгода',
    ])
  })

  it('EARS-742: is a region named by its state and its headline', () => {
    const red = band(LOSS)
    expect(red.tagName).toBe('SECTION')
    expect(red.getAttribute('aria-labelledby')).toBe('budget-verdict-word budget-verdict-title')
  })

  it.each([
    ['red', LOSS, 'убыток', 'Бюджет теряет'],
    ['amber', AMBER, 'выравниваемся', 'Убыток сокращается'],
    ['calm', CALM, 'плюс', 'Бюджет зарабатывает'],
    ['none', NONE, 'нет вывода', 'Вывода пока нет'],
  ])('EARS-744: state %s has its own word, headline and icon', (tone, verdict, word, title) => {
    const own = band(verdict)
    expect(own.getAttribute('data-verdict')).toBe(tone)
    expect(text(own.querySelector('#budget-verdict-word'))).toBe(word)
    expect(text(own.querySelector('h2'))).toContain(title)
    const others = [LOSS, AMBER, CALM, NONE].filter((other) => other !== verdict)
    const icon = own.querySelector('svg')!.innerHTML
    for (const other of others) expect(band(other).querySelector('svg')!.innerHTML).not.toBe(icon)
  })

  it('EARS-746: without a verdict shows no fix, no badge and no projection', () => {
    const host = render({
      verdict: NONE,
      runway: { case: 'needMonth', months: null, divisor: null, n: 0, last: null },
    })
    expect(host.querySelector('[data-testid="budget-verdict"] h3')).toBeNull()
    expect(text(host.querySelector('[data-testid="budget-verdict"]'))).not.toContain('Темп')
    for (const id of ['budget-net-result', 'budget-runway'])
      expect(host.querySelector(`[data-testid="${id}"]`)!.getAttribute('data-verdict')).toBe('none')
    expect(at(host, 'budget-net-result')).toMatch(/^Результат с начала бюджета−4 200 000 ₽/)
    expect(host.querySelector('[data-series="projection"]')).toBeNull()
  })

  it('EARS-746: a provisional figure marks the band and keeps the verdict', () => {
    const marked = band({ ...LOSS, provisional: true })
    expect(text(marked)).toContain('убытокпредварительноБюджет теряет 800 000 ₽ в месяц')
    expect(text(band(LOSS))).not.toContain('предварительно')
  })

  it('EARS-746: another display currency changes the amounts and no word, state or date', () => {
    const inCurrency = (currency: string) =>
      render({ display: { currency, converted: currency !== 'RUB' } }).querySelector(
        '[data-testid="budget-verdict"]',
      )!
    const usd = inCurrency('USD')
    expect(text(usd)).toContain('Бюджет теряет 800 000 $ в месяц')
    expect(text(usd)).not.toContain('₽')
    const bare = (element: Element) => text(element).replace(/\d[\d ]* [₽$]/g, '#')
    expect(bare(usd)).toBe(bare(inCurrency('RUB')))
    expect(usd.getAttribute('data-verdict')).toBe('red')
  })
})

describe('EARS-745: the projection', () => {
  const chart = (over?: Overrides) => {
    const svg = render(over).querySelector('[data-testid="budget-waterline"] svg')!
    const line = svg.querySelector('[data-series="projection"]')
    const num = (element: Element | null, name: string) => Number(element!.getAttribute(name))
    return { svg, line, num }
  }

  it('EARS-745: is one dashed line from today to the end of the limit, which it marks', () => {
    const { svg, line, num } = chart()
    expect(svg.querySelectorAll('[data-series="projection"]')).toHaveLength(1)
    expect(line!.getAttribute('stroke-dasharray')).not.toBeNull()
    const limit = svg.querySelector('[data-level="limit"]')
    // no income: spent grows by exactly the remaining limit
    expect(num(line, 'y2')).toBeCloseTo(num(limit, 'y1'))
    const mark = svg.querySelector('[data-mark="limit-end"]')!
    expect(num(mark.querySelector('line'), 'x1')).toBe(num(line, 'x2'))
    expect(text(mark)).toBe('лимит закончитсясередина фев.')
    expect(svg.getAttribute('aria-label')).toContain('лимит закончится в середине февраля 2027')
    expect(text(svg)).toContain('сегодня')
    expect(at(render(), 'budget-net-result')).toContain('если темп не изменится')
  })

  it('EARS-745: ends three months ahead, with its value and no mark, where the limit lasts longer', () => {
    const { svg, line, num } = chart({ verdict: CALM })
    // three past months and three ahead share the axis evenly
    const month = num(svg.querySelector('[data-level="limit"]'), 'x2') - 64
    expect(num(line, 'x2') - num(line, 'x1')).toBeCloseTo(month / 2)
    expect(svg.querySelector('[data-mark="limit-end"]')).toBeNull()
    expect(text(svg)).toContain('через 3 мес.≈ +1,9 млн')
    for (const label of ['янв', 'фев', 'мар']) expect(text(svg)).toContain(label)
    expect(svg.getAttribute('aria-label')).toContain('лимит за это время не закончится')
  })

  it.each([330, 480, 760, 1900])(
    'EARS-745: at %i px the side tags stay clear of the mark of the end',
    (width) => {
      const host = document.createElement('div')
      host.innerHTML = renderToStaticMarkup(
        createElement(WaterlineSvg, {
          ...waterlineProps(budgetScreen(dashboard({ glass: { limit: rub(4_500_000) } }))),
          width,
        }),
      )
      const texts = [...host.querySelectorAll('text')]
      const find = (content: string) => texts.find((t) => text(t) === content)!
      const mark = find('лимит закончится')
      const tag = find('взносы')
      const half = mark.getAttribute('text-anchor') === 'middle' ? 54 : 108
      const markEnd = Number(mark.getAttribute('x')) + half
      const lastMark = find('середина фев.') ?? mark
      if (markEnd > Number(tag.getAttribute('x')) - 8)
        expect(Number(tag.getAttribute('y'))).toBeGreaterThanOrEqual(
          Number(lastMark.getAttribute('y')) + 13,
        )
      expect(markEnd).toBeLessThanOrEqual(width)
    },
  )

  it('EARS-745: a figure beside a result near zero stands clear of the zero line', () => {
    const num = (element: Element, name: string) => Number(element.getAttribute(name))
    const near = document.createElement('div')
    const props = waterlineProps(budgetScreen(dashboard({ verdict: CALM })))
    const points = props.points.map((point) => ({ ...point, net: 400_000 }))
    near.innerHTML = renderToStaticMarkup(
      createElement(WaterlineSvg, { ...props, points, width: 1100 }),
    )
    const zero = near.querySelector('line[stroke="var(--muted-foreground)"]')
    const figure = [...near.querySelectorAll('text')].find((t) => text(t) === '−4 200 000 ₽')
    expect(num(figure!, 'y')).toBeGreaterThanOrEqual(num(zero!, 'y1') + 13)
  })

  it('EARS-745: is absent where there is nothing to project', () => {
    const host = render({ verdict: { ...LOSS, projection: null } })
    expect(host.querySelector('[data-series="projection"]')).toBeNull()
    expect(at(host, 'budget-net-result')).not.toContain('если темп не изменится')
    expect(at(host, 'budget-waterline')).not.toContain('янв')
  })
})

describe('EARS-747: what each colour means', () => {
  const tiles = (over?: Overrides) =>
    [...render(over).querySelector('[data-testid="budget-money"]')!.children].map(
      (tile) => tile.querySelector('[class*="--tile:"]') ?? tile,
    )
  const colour = (tile: Element) => /--tile:var\((--[a-z-]+)\)/.exec(tile.className)?.[1] ?? null

  it('EARS-747: the five tiles carry their own colour, each with an icon', () => {
    const row = tiles({ money: { income: rub(50_000) } })
    expect(row.map(colour)).toEqual(['--brand', '--pos-solid', '--neg', '--warn-solid', '--cash'])
    for (const tile of row) expect(tile.querySelector('[aria-hidden] svg')).not.toBeNull()
  })

  it('EARS-747: zero income is neutral, dashed and said in words', () => {
    const income = tiles()[1]!
    expect(colour(income)).toBeNull()
    expect(income.className).toContain('border-dashed')
    expect(income.innerHTML).not.toContain('text-pos')
    expect(text(income)).toContain('дохода нет')
  })

  it('EARS-747: the line, the area, the projection and the badge follow the state', () => {
    for (const [tone, verdict] of [
      ['red', LOSS],
      ['amber', AMBER],
      ['calm', CALM],
    ] as const) {
      const panel = render({
        verdict,
        netResult: rub(tone === 'calm' ? 400_000 : -4_200_000),
      }).querySelector('[data-testid="budget-net-result"]')!
      expect(panel.getAttribute('data-verdict')).toBe(tone)
      for (const series of ['net-result', 'projection'])
        expect(panel.querySelector(`[data-series="${series}"]`)!.getAttribute('stroke')).toBe(
          'var(--state-line)',
        )
      expect(panel.querySelector('path[fill="var(--state-solid)"]')).not.toBeNull()
      expect(panel.querySelector('[class*="border-state-line"] svg')).not.toBeNull()
    }
  })

  it('EARS-747: the glass is blue while calm and the state’s colour otherwise', () => {
    const fill = (verdict: BudgetVerdict) =>
      render({ verdict }).querySelector('[data-testid="budget-glass-fill"]')!.className
    expect(fill(CALM)).toContain('bg-series-1')
    for (const verdict of [LOSS, AMBER, NONE]) expect(fill(verdict)).toContain('bg-state-solid')
  })

  it('EARS-747: leaves the badge out while calm and still negative', () => {
    const panel = at(render({ verdict: CALM }), 'budget-net-result')
    expect(panel).not.toContain('плюс')
    const headline = render({ verdict: CALM }).querySelector(
      '[data-testid="budget-net-result"] [data-headline]',
    )!
    expect(headline.className).not.toContain('text-state-ink')
    expect(panel).toContain('−4 200 000 ₽')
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
    expect(panel).toContain(
      'Свободный остаток делим на больший расход: ноябрь 800 000 ₽ или среднее за 3 мес. 650 000 ₽. Доход лимит не пополняет.',
    )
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
    expect(panel).toContain('больший расход: среднее за 3 мес. 650 000 ₽ или ноябрь 300 000 ₽.')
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
    expect(panel).not.toContain('делим')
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

  it('EARS-747: draws gross spend in the neutral series, never as a result', () => {
    const gross = /<path(?![^>]*data-series)[^>]*>/.exec(svg(100))![0]
    expect(gross).toContain('fill="var(--chart-4)"')
    expect(gross).not.toMatch(/--(neg|pos)/)
  })

  it('EARS-711: is dashed and unfilled in an incomplete month', () => {
    expect(netBar(svg(100, true))).toContain('stroke-dasharray')
    expect(netBar(svg(100, true))).toContain('fill="none"')
  })
})
