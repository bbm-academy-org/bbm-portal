/** Display helpers of the budget dashboard (spec 584, #586) — formatting and the limit input. */
import { describe, expect, it } from 'vitest'

import {
  budgetHref,
  differenceText,
  figureText,
  formatMoney,
  groupLimitText,
  limitText,
  parseLimitAmount,
  segmentLabel,
  stackLabels,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'

/** A money string as `formatMoney` writes it: every space no-break (#703, fix round 6). */
const nb = (text: string) => text.replace(/ /g, '\u00a0')

describe('budget dashboard display helpers', () => {
  it('writes minor units as grouped money, kopecks only on request', () => {
    // #730 review: a dashboard figure without kopecks is ROUNDED (half away from
    // zero), never truncated, and a figure that rounds to nothing carries no minus.
    expect(formatMoney(123456789n, 'RUB', 2)).toBe(nb('1 234 568 ₽'))
    expect(formatMoney(123456749n, 'RUB', 2)).toBe(nb('1 234 567 ₽'))
    expect(formatMoney(-50n, 'RUB', 2)).toBe(nb('−1 ₽'))
    expect(formatMoney(-49n, 'RUB', 2)).toBe(nb('0 ₽'))
    expect(formatMoney(99950n, 'RUB', 2)).toBe(nb('1 000 ₽'))
    expect(formatMoney(-123456789n, 'RUB', 2, { cents: true })).toBe(nb('−1 234 567,89 ₽'))
    expect(formatMoney(500n, 'THB', 2, { cents: true })).toBe(nb('5 THB'))
  })

  it('names the currencies of a withheld figure instead of a number (EARS-720)', () => {
    expect(figureText({ status: 'withheld', currencies: ['THB', 'USDT'] }, 'RUB', 2)).toEqual({
      text: 'не посчитано: THB, USDT',
      withheld: true,
    })
  })

  it('says which date had no Bank of Russia rate instead of a number (EARS-729 item 3)', () => {
    expect(
      figureText({ status: 'withheld', currencies: [], noRateOn: ['2026-03-05'] }, 'USD', 2),
    ).toEqual({ text: 'нет курса ЦБ на 5 марта 2026', withheld: true })
    expect(
      figureText(
        {
          status: 'withheld',
          currencies: [],
          noRateOn: ['2026-03-05', '2026-04-05', '2026-05-05'],
        },
        'USD',
        2,
      ),
    ).toEqual({ text: 'нет курса ЦБ на 5 марта 2026 и ещё 2 даты', withheld: true })
  })

  it('writes a relation difference with its sign (EARS-722 item 4)', () => {
    expect(differenceText(1_000_00n, 'USD', 2)).toBe(nb('+1 000 $'))
    expect(differenceText(-5_50n, 'USD', 2)).toBe(nb('−5,50 $'))
  })

  it('reads the typed limit into minor units, refusing finer-than-precision input', () => {
    expect(parseLimitAmount('1 000 000', 2)).toBe(100000000n)
    expect(parseLimitAmount('1000,5', 2)).toBe(100050n)
    expect(parseLimitAmount('1,005', 2)).toBeNull()
    expect(parseLimitAmount('0', 2)).toBeNull()
    expect(parseLimitAmount('abc', 2)).toBeNull()
    expect(limitText(100050n, 2)).toBe('1000,50')
    expect(limitText(100000000n, 2)).toBe('1000000')
  })

  it('groups the digits of a typed limit, reads it back unchanged, and leaves other text alone', () => {
    expect(groupLimitText('5000000')).toBe('5\u00a0000\u00a0000')
    expect(groupLimitText('1 0000,50')).toBe('10\u00a0000,50')
    expect(parseLimitAmount(groupLimitText('5000000'), 2)).toBe(500000000n)
    for (const text of ['', 'abc', '-5000']) expect(groupLimitText(text)).toBe(text)
  })

  it('keeps the period and the reporting currency in the URL, each omitted at the value read when absent (EARS-721)', () => {
    expect(budgetHref('all', 'RUB')).toBe('?')
    expect(budgetHref('year', 'RUB')).toBe('?period=year')
    expect(budgetHref('all', 'USD')).toBe('?currency=USD')
    expect(budgetHref('quarter', 'EUR')).toBe('?period=quarter&currency=EUR')
  })

  it('labels a currency segment with its sign and code, the code alone without a sign', () => {
    expect(segmentLabel('RUB')).toBe('₽ RUB')
    expect(segmentLabel('USD')).toBe('$ USD')
    expect(segmentLabel('THB')).toBe('THB')
  })
})

describe('stackLabels — side labels of the chart reference lines never overlap (#629)', () => {
  it('keeps anchors that are already far enough apart where they are', () => {
    expect(stackLabels([40, 120], 32)).toEqual([40, 120])
  })

  it('pushes the lower of two close averages down to a full label gap', () => {
    expect(stackLabels([100, 104], 32)).toEqual([100, 132])
  })

  it('separates equal anchors and answers in the input order', () => {
    expect(stackLabels([90, 90], 32)).toEqual([90, 122])
    expect(stackLabels([110, 100], 32)).toEqual([132, 100])
  })

  it('lifts the stack back inside the bottom bound instead of running off the chart', () => {
    expect(stackLabels([200, 205], 32, { min: 12, max: 210 })).toEqual([178, 210])
  })

  it('lifts only the labels the bottom bound reaches, a far label stays on its line', () => {
    expect(stackLabels([60, 240], 32, { min: 12, max: 222 })).toEqual([60, 222])
    expect(stackLabels([60, 200, 215], 32, { min: 12, max: 222 })).toEqual([60, 190, 222])
  })

  it('keeps the top bound when lifting a stack', () => {
    expect(stackLabels([5, 8], 32, { min: 12, max: 300 })).toEqual([12, 44])
  })

  it('keeps every gap at least the minimum across three labels', () => {
    const ys = stackLabels([50, 60, 55], 32)
    const sorted = [...ys].sort((a, b) => a - b)
    expect(sorted[1]! - sorted[0]!).toBeGreaterThanOrEqual(32)
    expect(sorted[2]! - sorted[1]!).toBeGreaterThanOrEqual(32)
    expect(ys[0]).toBe(50)
  })
})
