/**
 * The budget header's read model (spec 584 §I, issue #704): «одобрено к оплате»
 * (EARS-733 item 4) and the sober runway (EARS-734). Synthetic amounts only.
 */
import { describe, expect, it } from 'vitest'

import {
  buildBudgetDashboard,
  type BudgetDashboard,
  type BudgetDisplayInput,
} from '@/lib/finance/budget/dashboard'
import { committedToPay, type CommittedItem } from '@/lib/finance/budget/reading'
import type { BudgetFigure, BudgetItem, BudgetReading } from '@/lib/finance/budget/replay'
import type { FxRate } from '@/lib/finance/fx/rates'

const TODAY = '2026-06-15'
const known = (amount: bigint): BudgetFigure => ({ status: 'known', amount })
const withheld = (...currencies: string[]): BudgetFigure => ({ status: 'withheld', currencies })

let operationId = 1
function item(kind: 'expense' | 'income', occurredOn: string, value: BudgetFigure): BudgetItem {
  return {
    kind,
    operationId: operationId++,
    occurredOn,
    currency: 'RUB',
    quantity: value.status === 'known' ? value.amount : 1n,
    value,
    provisional: false,
    projectId: null,
    categoryId: null,
  } as BudgetItem
}

type Spend = Record<string, bigint | BudgetFigure>

function view(
  spend: Spend,
  options: {
    limit?: bigint
    committed?: BudgetFigure
    income?: bigint
    startsOn?: string
    remaining?: BudgetFigure
    display?: BudgetDisplayInput
  } = {},
): BudgetDashboard {
  const limit = options.limit ?? 1_000n
  const items = Object.entries(spend).map(([month, value]) =>
    item('expense', `${month}-05`, typeof value === 'bigint' ? known(value) : value),
  )
  if (options.income !== undefined) items.push(item('income', '2026-06-02', known(options.income)))
  const total = Object.values(spend).reduce<bigint>(
    (sum, value) => sum + (typeof value === 'bigint' ? value : 0n),
    0n,
  )
  const reading: BudgetReading = {
    currency: 'RUB',
    startsOn: options.startsOn ?? '2026-01-01',
    limit,
    spent: known(total),
    remaining: options.remaining ?? known(limit - total),
    contributed: known(0n),
    income: known(options.income ?? 0n),
    owed: known(0n),
    owedProvisional: false,
    owedParts: [],
    cashAtCost: known(0n),
    provisional: null,
    reconciles: true,
    opaque: [],
    items,
  } as unknown as BudgetReading
  return buildBudgetDashboard({
    reading,
    today: TODAY,
    period: 'all',
    committed: options.committed ?? known(0n),
    operations: new Map(),
    names: { projects: new Map(), categories: new Map(), counterparties: new Map() },
    display: options.display,
  })
}

describe('EARS-734: the sober runway', () => {
  it('EARS-734: divides remaining less committed by the last complete month when it is the higher burn', () => {
    const { runway } = view(
      { '2026-03': 100n, '2026-04': 100n, '2026-05': 200n },
      { committed: known(100n) },
    )
    // (600 − 100) ÷ 200
    expect(runway).toMatchObject({
      case: 'value',
      months: '2,5',
      divisor: 'last',
      committed: known(100n),
      free: known(500n),
      last: { month: '2026-05', gross: known(200n) },
    })
  })

  it('EARS-734: divides by the trailing average when it is the higher burn, taken exactly', () => {
    const { runway } = view({ '2026-03': 3n, '2026-04': 3n, '2026-05': 1n }, { limit: 11n })
    // 4 × 3 ÷ 7 = 1,71…; the rounded average 2 would say 2,0
    expect(runway).toMatchObject({ case: 'value', months: '1,7', divisor: 'average' })
  })

  it('EARS-734: rounds toward zero, never up', () => {
    const { runway } = view(
      { '2026-05': 300n, '2026-04': 300n, '2026-03': 300n },
      { limit: 1_499n },
    )
    expect(runway.months).toBe('1,9')
  })

  it('EARS-734: ignores the current month and income', () => {
    const spend = { '2026-03': 100n, '2026-04': 100n, '2026-05': 100n }
    expect(view(spend, { income: 500n }).runway.months).toBe(view(spend).runway.months)
  })

  it('EARS-734: case 1, withheld while remaining or committed is withheld', () => {
    const spend = { '2026-05': 100n }
    expect(view(spend, { remaining: withheld('USD') }).runway.case).toBe('withheld')
    const { runway } = view(spend, { committed: withheld('KZT') })
    expect(runway).toMatchObject({ case: 'withheld', months: null, free: withheld('KZT') })
    // case 1 comes before case 2
    expect(view(spend, { limit: 50n, committed: withheld('KZT') }).runway.case).toBe('withheld')
  })

  it('EARS-734: case 2, an exhausted limit comes before a promised one', () => {
    expect(view({ '2026-05': 1_000n }, { committed: known(10n) }).runway.case).toBe('exhausted')
    expect(view({ '2026-05': 1_200n }).runway.case).toBe('exhausted')
  })

  it('EARS-734: case 3, a limit taken by approved requests has no number', () => {
    const spend = { '2026-05': 400n }
    const { runway } = view(spend, { committed: known(600n) })
    expect(runway).toMatchObject({ case: 'committed', months: null, free: known(0n) })
    expect(view(spend, { committed: known(700n) }).runway.free).toEqual(known(-100n))
    // before case 4
    expect(view({ '2026-05': withheld('USD') }, { committed: known(1_000n) }).runway.case).toBe(
      'committed',
    )
  })

  it('EARS-734: case 4, withheld while an averaged month is withheld', () => {
    expect(view({ '2026-03': withheld('USD'), '2026-05': 10n }).runway.case).toBe('withheld')
    expect(view({ '2026-05': withheld('USD') }).runway.case).toBe('withheld')
  })

  it('EARS-734: case 5, needs one complete month', () => {
    const { runway } = view({ '2026-06': 10n }, { startsOn: '2026-06-01' })
    expect(runway).toMatchObject({ case: 'needMonth', n: 0, last: null, divisor: null })
  })

  it('EARS-734: case 6, no spend in the averaged months, or a negative burn', () => {
    expect(view({ '2026-01': 10n }).runway.case).toBe('noSpend')
    expect(view({ '2026-01': 100n, '2026-05': -10n }).runway.case).toBe('noSpend')
    // a zero last month still divides by a positive average
    expect(view({ '2026-04': 30n }).runway).toMatchObject({ case: 'value', divisor: 'average' })
  })

  it('EARS-734: the case, the number and the divisor are the same in every display currency', () => {
    const spend = { '2026-03': 100_00n, '2026-04': 100_00n, '2026-05': 200_00n }
    const options = { limit: 1_000_00n, committed: known(100_00n) }
    const display: BudgetDisplayInput = {
      currency: 'USD',
      operationSteps: new Map(),
      precisions: new Map([
        ['RUB', 2],
        ['USD', 2],
      ]),
      fallback: (amount, date) => ({ amount: amount / 100n, rateDate: date }),
      latest: { rateDate: '2026-06-13', convert: (amount) => amount / 50n },
      newestRateOn: '2026-06-13',
    }
    const rub = view(spend, options).runway
    const usd = view(spend, { ...options, display }).runway
    expect([usd.case, usd.months, usd.n, usd.divisor]).toEqual([
      rub.case,
      rub.months,
      rub.n,
      rub.divisor,
    ])
    // stock figures at the latest rate, the month a flow at the operations' own
    expect(usd.committed).toEqual(known(2_00n))
    expect(usd.free).toEqual(known(10_00n))
    expect(usd.last?.gross).toMatchObject({ status: 'known', amount: 2_00n })
    expect(view(spend, { ...options, display: { ...display, latest: null } }).runway).toMatchObject(
      { case: 'value', months: '2,5', committed: { status: 'withheld' } },
    )
  })
})

describe('EARS-733: the net result', () => {
  it('EARS-733: is income less spent and the last point of the waterline', () => {
    const loss = view({ '2026-03': 100n }, { income: 30n })
    expect(loss.netResult).toEqual(known(-70n))
    expect(loss.waterline.at(-1)!.net).toEqual(loss.netResult)
    expect(view({ '2026-03': 100n }, { income: 130n }).netResult).toEqual(known(30n))
  })
})

describe('EARS-733: item 4, «одобрено к оплате»', () => {
  const rate = (currency: string, rateDate: string, valueRub: string): FxRate =>
    ({ currency, rateDate, valueRub, nominal: 1 }) as FxRate
  const series = [
    rate('USD', '2026-05-01', '90'),
    rate('USD', '2026-06-13', '80'),
    rate('EUR', '2026-06-13', '100'),
  ]
  const precisions = new Map([
    ['RUB', 2],
    ['USD', 2],
    ['EUR', 2],
    ['USDT', 6],
    ['KZT', 2],
  ])
  const sum = (items: CommittedItem[], B = 'RUB') =>
    committedToPay(items, { B, series, precisions, today: TODAY })
  const unpaid = (currency: string, amount: bigint): CommittedItem => ({
    currency,
    amount,
    alreadyPaid: false,
    occurredOn: null,
  })

  it('EARS-733: is zero with no approved item, and the plain sum in B', () => {
    expect(sum([])).toEqual(known(0n))
    expect(sum([unpaid('RUB', 10_00n), unpaid('RUB', 5_50n)])).toEqual(known(15_50n))
  })

  it('EARS-733: converts an unpaid item at today, a paid one at the day it moved', () => {
    expect(sum([unpaid('USD', 1_00n)])).toEqual(known(80_00n))
    const paid = { ...unpaid('USD', 1_00n), alreadyPaid: true, occurredOn: '2026-05-20' }
    expect(sum([paid])).toEqual(known(90_00n))
    expect(sum([unpaid('USDT', 1_000_000n)])).toEqual(known(80_00n))
  })

  it('EARS-733: sums the exact values and rounds once', () => {
    // 1 kopeck at 80 ₽/$ is 0,0125 ¢; forty of them are half a cent
    expect(
      sum(
        Array.from({ length: 40 }, () => unpaid('RUB', 1n)),
        'USD',
      ),
    ).toEqual(known(1n))
  })

  it('EARS-733: is withheld, naming every currency without a rate', () => {
    expect(sum([unpaid('RUB', 1_00n), unpaid('KZT', 1_00n)])).toEqual(withheld('KZT'))
  })
})
