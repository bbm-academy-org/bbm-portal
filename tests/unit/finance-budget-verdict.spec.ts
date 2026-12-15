/**
 * The budget page's verdict (spec 584 §J, issue #704): the figures, the three
 * states with both sides of every threshold, the projection and every case that
 * gives no verdict. Synthetic amounts only.
 */
import { describe, expect, it } from 'vitest'

import {
  buildBudgetDashboard,
  type BudgetDashboard,
  type BudgetDisplayInput,
  type BudgetPeriodKey,
} from '@/lib/finance/budget/dashboard'
import type { BudgetFigure, BudgetItem, BudgetReading } from '@/lib/finance/budget/replay'
import type { KnownVerdict } from '@/lib/finance/budget/verdict'

const known = (amount: bigint): BudgetFigure => ({ status: 'known', amount })
const withheld = (...currencies: string[]): BudgetFigure => ({ status: 'withheld', currencies })

/** The amounts here are whole roubles: a currency without minor units is shown as it is. */
const inRoubles = (precision: number): BudgetDisplayInput => ({
  currency: 'RUB',
  operationSteps: new Map(),
  precisions: new Map([['RUB', precision]]),
  fallback: () => null,
  latest: null,
  newestRateOn: null,
})

type Amount = bigint | BudgetFigure
/** month → [spend, income] */
type Ledger = Record<string, [Amount, Amount]>
type Options = {
  limit?: bigint
  committed?: BudgetFigure
  startsOn?: string
  today?: string
  period?: BudgetPeriodKey
  provisional?: boolean
  display?: BudgetDisplayInput
  /** The own-currency quantity of every item when the display currency is the item's own. */
  own?: { currency: string; quantity: (amountB: bigint, month: string) => bigint }
}

function view(ledger: Ledger, options: Options = {}): BudgetDashboard {
  const limit = options.limit ?? 6_000n
  let operationId = 1
  const items: BudgetItem[] = []
  const total = { expense: known(0n), income: known(0n) }
  for (const [month, pair] of Object.entries(ledger)) {
    for (const [kind, raw] of [
      ['expense', pair[0]],
      ['income', pair[1]],
    ] as const) {
      const value = typeof raw === 'bigint' ? known(raw) : raw
      if (value.status === 'known' && value.amount === 0n) continue
      const amount = value.status === 'known' ? value.amount : 1n
      items.push({
        kind,
        operationId: operationId++,
        occurredOn: `${month}-05`,
        currency: options.own?.currency ?? 'RUB',
        quantity: options.own?.quantity(amount, month) ?? amount,
        value,
        provisional: options.provisional ?? false,
        projectId: null,
        categoryId: null,
      } as unknown as BudgetItem)
      const before = total[kind]
      total[kind] =
        before.status === 'known' && value.status === 'known'
          ? known(before.amount + value.amount)
          : withheld('THB')
    }
  }
  const spent = total.expense
  const reading = {
    currency: 'RUB',
    startsOn: options.startsOn ?? '2026-05-01',
    limit,
    spent,
    remaining: spent.status === 'known' ? known(limit - spent.amount) : spent,
    contributed: known(0n),
    income: total.income,
    owed: known(0n),
    owedProvisional: false,
    owedParts: [],
    cashAtCost: known(0n),
    provisional: options.provisional === true ? { count: 1, amount: known(1n) } : null,
    reconciles: true,
    opaque: [],
    items,
  } as unknown as BudgetReading
  return buildBudgetDashboard({
    reading,
    today: options.today ?? '2026-12-14',
    period: options.period ?? 'all',
    committed: options.committed ?? known(0n),
    operations: new Map(),
    names: { projects: new Map(), categories: new Map(), counterparties: new Map() },
    display: options.display ?? inRoubles(0),
  })
}

function verdict(ledger: Ledger, options: Options = {}): KnownVerdict {
  const result = view(ledger, options).verdict
  if (result.status !== 'known') throw new Error(`no verdict: ${result.reason.kind}`)
  return result
}

/** The frame «убыток» of the owner's pick, in thousands. */
const LOSS: Ledger = {
  '2026-05': [400n, 0n],
  '2026-06': [500n, 0n],
  '2026-07': [500n, 0n],
  '2026-08': [550n, 0n],
  '2026-09': [450n, 0n],
  '2026-10': [600n, 0n],
  '2026-11': [900n, 0n],
  '2026-12': [100n, 0n],
}
/** The frame «плюс», in thousands. */
const PLUS: Ledger = {
  '2026-05': [500n, 0n],
  '2026-06': [600n, 100n],
  '2026-07': [600n, 300n],
  '2026-08': [500n, 600n],
  '2026-09': [300n, 700n],
  '2026-10': [300n, 800n],
  '2026-11': [300n, 900n],
  '2026-12': [100n, 200n],
}

/** Three full months, September to November, the limit leaving `left` after them. */
function three(
  results: [[bigint, bigint], [bigint, bigint], [bigint, bigint]],
  left: bigint,
  options: Options = {},
): KnownVerdict {
  const spent = results.reduce((sum, [spend]) => sum + spend, 0n)
  return verdict(
    { '2026-09': results[0], '2026-10': results[1], '2026-11': results[2] },
    { startsOn: '2026-09-01', limit: spent + left, ...options },
  )
}
/** Spend 500, 400, 300 without income: losing, and the loss shrinks twice. Average 400. */
const SHRINKING: [[bigint, bigint], [bigint, bigint], [bigint, bigint]] = [
  [500n, 0n],
  [400n, 0n],
  [300n, 0n],
]
/** Spend 100 covered exactly by income. */
const EVEN: [[bigint, bigint], [bigint, bigint], [bigint, bigint]] = [
  [100n, 100n],
  [100n, 100n],
  [100n, 100n],
]

describe('EARS-742: the pace and its month-on-month change', () => {
  it('EARS-742: monthly spend is the higher of the last full month and the average', () => {
    const loss = verdict(LOSS, { committed: known(200n) })
    expect(loss).toMatchObject({
      direction: 'loses',
      spend: known(900n),
      spendBasis: 'last',
      income: known(0n),
      pace: known(-900n),
      averagedMonths: ['2026-09', '2026-10', '2026-11'],
    })
    expect(three(SHRINKING, 4_000n)).toMatchObject({ spend: known(400n), spendBasis: 'average' })
  })

  it('EARS-742: the pace is average income less monthly spend, and the margin equals it', () => {
    const plus = verdict(PLUS, { committed: known(100n) })
    expect(plus).toMatchObject({ direction: 'earns', income: known(800n), pace: known(500n) })
    expect(plus.fix).toEqual({ income: null, spend: null, limit: null, margin: known(500n) })
  })

  it('EARS-742: the direction is decided exactly, and a pace that rounds to zero shows no amount', () => {
    // income 100 ÷ 3 against spend 101 ÷ 3: the pace is −1/3
    const tiny = three(
      [
        [34n, 34n],
        [34n, 33n],
        [33n, 33n],
      ],
      10_000n,
    )
    // last 33 × 3 = 99 < 101, so the average divides
    expect(tiny).toMatchObject({ direction: 'loses', spendBasis: 'average', pace: null })
  })

  it('EARS-742: the change is the last full month result less the previous one', () => {
    expect(verdict(LOSS).monthOnMonth).toEqual({
      month: '2026-11',
      previous: '2026-10',
      direction: 'worse',
      amount: known(-300n),
    })
    expect(verdict(PLUS).monthOnMonth).toMatchObject({ direction: 'better', amount: known(100n) })
    expect(three(EVEN, 9_000n).monthOnMonth).toMatchObject({ direction: 'same', amount: known(0n) })
  })

  it('EARS-742: one full month has nothing to be compared with', () => {
    const one = verdict({ '2026-11': [100n, 0n] }, { startsOn: '2026-11-01' })
    expect(one).toMatchObject({ monthOnMonth: null, spend: known(100n), direction: 'loses' })
  })

  it('EARS-742: names the month since which the cumulative result has stayed at or above zero', () => {
    expect(verdict(PLUS).coveredSince).toBe('2026-11')
    expect(verdict(LOSS).coveredSince).toBeNull()
  })

  it('EARS-742: a month that brings the cumulative result to exactly zero is already covered', () => {
    const since = (october: bigint) =>
      verdict(
        { '2026-09': [300n, 100n], '2026-10': [100n, october], '2026-11': [100n, 400n] },
        { startsOn: '2026-09-01' },
      )
    // −200, then 0, then +300
    expect(since(300n)).toMatchObject({ direction: 'earns', coveredSince: '2026-10' })
    expect(since(299n).coveredSince).toBe('2026-11')
  })

  it('EARS-742: does not depend on the period selector', () => {
    const all = view(PLUS, { period: 'all' }).verdict
    for (const period of ['month', 'quarter', 'year'] as BudgetPeriodKey[])
      expect(view(PLUS, { period }).verdict).toEqual(all)
  })
})

describe('EARS-743: the end of the limit and what would fix it', () => {
  it('EARS-743: the end is today plus the exact runway', () => {
    // (2000 − 200) ÷ 900 = 2 months
    expect(verdict(LOSS, { committed: known(200n) }).limitEnd).toEqual({
      kind: 'date',
      date: '2027-02-14',
      part: 'middle',
    })
    // (2800 − 100) ÷ 300 = 9 months
    expect(verdict(PLUS, { committed: known(100n) }).limitEnd).toMatchObject({ date: '2027-09-14' })
  })

  it('EARS-743: a fraction of a month is that share of its days, rounded down', () => {
    // 250 ÷ 100 = 2,5 months: 14 February + 14 of 28 days
    expect(three(EVEN, 250n).limitEnd).toMatchObject({ date: '2027-02-28', part: 'end' })
    // 31 August + 1 month is 30 September
    expect(
      verdict(
        { '2026-07': [100n, 0n] },
        { startsOn: '2026-07-01', today: '2026-08-31', limit: 200n },
      ).limitEnd,
    ).toMatchObject({ date: '2026-09-30' })
  })

  it.each([
    ['2026-12-10', 'start'],
    ['2026-12-11', 'middle'],
    ['2026-12-20', 'middle'],
    ['2026-12-21', 'end'],
  ])('EARS-743: one month after %s is the %s of its month', (today, part) => {
    expect(three(EVEN, 100n, { today }).limitEnd).toMatchObject({ kind: 'date', part })
  })

  it('EARS-743: ten years or more names no date', () => {
    expect(three(EVEN, 11_999n).limitEnd.kind).toBe('date')
    expect(three(EVEN, 12_000n).limitEnd).toEqual({ kind: 'beyond' })
  })

  it('EARS-743: the income that stops the loss is the monthly spend, the spend for half a year a sixth of what is free', () => {
    expect(verdict(LOSS, { committed: known(200n) }).fix).toEqual({
      income: { from: known(900n), now: known(0n) },
      spend: { upTo: known(300n), now: known(900n) },
      limit: null,
      margin: null,
    })
  })

  it('EARS-743: the targets round to the side that reaches them', () => {
    const { fix } = three(
      [
        [300n, 0n],
        [400n, 0n],
        [300n, 0n],
      ],
      1_000n,
    )
    // 1000 ÷ 3 up, 1000 ÷ 6 down
    expect(fix.income?.from).toEqual(known(334n))
    expect(fix.spend?.upTo).toEqual(known(166n))
  })

  describe('EARS-743: the targets in the unit shown', () => {
    const display = inRoubles(2)
    /** No income, the same `spend` each month, `left` of the limit; all in kopecks. */
    const steady = (spend: bigint, left: bigint) =>
      three(
        [
          [spend, 0n],
          [spend, 0n],
          [spend, 0n],
        ],
        left,
        { display },
      ).fix

    it('EARS-743: round up for income and down for spend, to whole units', () => {
      const fix = steady(1_000_001n, 600_005n)
      expect(fix.income?.from).toEqual(known(1_000_100n))
      expect(fix.spend?.upTo).toEqual(known(100_000n))
    })

    it('EARS-743: «до X, сейчас X» is impossible at the half-year boundary', () => {
      // 599 999,99 free at 100 000 a month
      expect(steady(10_000_000n, 59_999_999n).spend).toEqual({
        upTo: known(9_999_900n),
        now: known(10_000_000n),
      })
      // 100 000,40 a month is shown as 100 000, which is the target itself
      expect(steady(10_000_040n, 60_000_000n).spend).toEqual({
        upTo: known(10_000_000n),
        now: null,
      })
      // 100 000,50 is shown as 100 001
      expect(steady(10_000_050n, 60_000_000n).spend).toEqual({
        upTo: known(10_000_000n),
        now: known(10_000_050n),
      })
      expect(steady(10_000_000n, 60_000_000n).spend).toBeNull()
    })

    it('EARS-743: «от X, сейчас X» is impossible where income is a little short of the spend', () => {
      const income = (amount: bigint) =>
        three(
          [
            [10_000_000n, amount],
            [10_000_000n, amount],
            [10_000_000n, amount],
          ],
          30_000_000n,
          { display },
        ).fix.income
      // 99 999,50 is shown as 100 000, 99 999,49 as 99 999
      expect(income(9_999_950n)).toEqual({ from: known(10_000_000n), now: null })
      expect(income(9_999_949n)).toEqual({ from: known(10_000_000n), now: known(9_999_949n) })
      expect(income(10_000_000n)).toBeNull()
    })

    it('EARS-743: the shortfall of the limit rounds up, so raising it by more is enough', () => {
      expect(steady(10_000_000n, -500_040n).limit?.shortfall).toEqual(known(500_100n))
      expect(steady(10_000_000n, 0n).limit?.shortfall).toEqual(known(0n))
    })
  })

  it('EARS-743: no spend target where the present spend already lasts half a year', () => {
    expect(three(SHRINKING, 2_400n).fix.spend).toBeNull()
    expect(three(SHRINKING, 2_399n).fix.spend).toEqual({ upTo: known(399n), now: known(400n) })
  })

  it('EARS-743: income stops the loss and does not move the end of the limit', () => {
    const without = three(SHRINKING, 1_600n)
    const covered = three(
      [
        [500n, 400n],
        [400n, 400n],
        [300n, 400n],
      ],
      1_600n,
    )
    expect(without.direction).toBe('loses')
    expect(covered.direction).toBe('even')
    expect(covered.limitEnd).toEqual(without.limitEnd)
    expect(covered.fix).toMatchObject({ income: null, spend: { upTo: known(266n) }, margin: null })
  })
})

describe('EARS-744: the three states', () => {
  it('EARS-744: losing is red under three months and amber from exactly three, the loss shrinking', () => {
    expect(three(SHRINKING, 1_199n)).toMatchObject({
      state: 'red',
      causes: ['runwayUnder3'],
      runwayBand: 'under3',
    })
    expect(three(SHRINKING, 1_200n)).toMatchObject({
      state: 'amber',
      causes: ['lossShrinking'],
      runwayBand: 'under6',
    })
  })

  it('EARS-744: losing stays amber however long the limit lasts', () => {
    expect(three(SHRINKING, 40_000n)).toMatchObject({ state: 'amber', runwayBand: 'enough' })
  })

  it('EARS-744: a loss that did not shrink twice running is red with any runway', () => {
    const flat = three(
      [
        [500n, 0n],
        [400n, 0n],
        [400n, 0n],
      ],
      40_000n,
    )
    expect(flat).toMatchObject({ state: 'red', causes: ['lossNotShrinking'] })
    const once = three(
      [
        [400n, 0n],
        [500n, 0n],
        [300n, 0n],
      ],
      40_000n,
    )
    expect(once).toMatchObject({ state: 'red', causes: ['lossNotShrinking'] })
  })

  it('EARS-744: names both causes where both hold', () => {
    expect(verdict(LOSS, { committed: known(200n) })).toMatchObject({
      state: 'red',
      causes: ['runwayUnder3', 'lossNotShrinking'],
    })
  })

  it('EARS-744: fewer than three full months cannot show a shrinking loss, so a loss is red', () => {
    const two = verdict(
      { '2026-10': [400n, 0n], '2026-11': [300n, 0n] },
      { startsOn: '2026-10-01', limit: 90_000n },
    )
    expect(two).toMatchObject({ state: 'red', causes: ['lossTrendUnknown'] })
    expect(two.monthOnMonth).toMatchObject({ direction: 'better', amount: known(100n) })
  })

  it('EARS-744: not losing is amber under six months and calm from exactly six', () => {
    expect(three(EVEN, 599n)).toMatchObject({
      state: 'amber',
      direction: 'even',
      causes: ['runwayUnder6'],
      runwayBand: 'under6',
    })
    expect(three(EVEN, 600n)).toMatchObject({ state: 'calm', causes: [], runwayBand: 'enough' })
  })

  it('EARS-744: the pace boundary is exactly zero', () => {
    const at = (last: bigint) =>
      three(
        [
          [100n, 100n],
          [100n, 100n],
          [100n, last],
        ],
        9_000n,
      )
    expect(at(99n)).toMatchObject({ direction: 'loses', state: 'red' })
    expect(at(100n)).toMatchObject({ direction: 'even', state: 'calm' })
    expect(at(103n)).toMatchObject({ direction: 'earns', state: 'calm' })
  })
})

describe('EARS-745: the projection on the result chart', () => {
  it('EARS-745: ends on −limit at the end of the limit while income is zero, approved requests included', () => {
    expect(verdict(LOSS, { committed: known(200n) }).projection).toEqual({
      date: '2027-02-14',
      monthsAhead: 2,
      reachesLimitEnd: true,
      value: known(-6_000n),
    })
  })

  it('EARS-745: with income ends on −limit plus the cumulative income by then', () => {
    const ledger = three(
      [
        [400n, 100n],
        [400n, 100n],
        [400n, 100n],
      ],
      1_000n,
      { committed: known(200n) },
    )
    // runway 800 ÷ 400 = 2; income by then 300 + 2 × 100; limit 2200
    expect(ledger.projection).toMatchObject({ reachesLimitEnd: true, value: known(-1_700n) })
  })

  it('EARS-745: stops three months ahead on the same straight line', () => {
    const { projection } = verdict(PLUS, { committed: known(100n) })
    // 400 + 3 × 800 − 2800 × 3 ÷ 9
    expect(projection).toEqual({
      date: '2027-03-14',
      monthsAhead: 3,
      reachesLimitEnd: false,
      value: known(1_867n),
    })
  })

  it('EARS-745: a runway of exactly three months reaches the end of the limit', () => {
    expect(three(EVEN, 300n).projection).toMatchObject({ reachesLimitEnd: true, monthsAhead: 3 })
    expect(three(EVEN, 301n).projection).toMatchObject({ reachesLimitEnd: false, monthsAhead: 3 })
  })
})

describe('EARS-746: no verdict, and the edges of one', () => {
  it('EARS-746: no operation in the window and no full month give no verdict', () => {
    expect(view({}).verdict).toEqual({
      status: 'none',
      reason: { kind: 'empty' },
      limitBlock: null,
    })
    expect(view({ '2026-12': [100n, 0n] }, { startsOn: '2026-12-01' }).verdict).toEqual({
      status: 'none',
      reason: { kind: 'needMonth' },
      limitBlock: null,
    })
  })

  it('EARS-746: without a full month a used-up limit is still said', () => {
    const result = view({ '2026-12': [100n, 0n] }, { startsOn: '2026-12-01', limit: 100n }).verdict
    expect(result).toMatchObject({ status: 'none', limitBlock: 'exhausted' })
  })

  it('EARS-746: a withheld figure gives no verdict and is named', () => {
    expect(view(LOSS, { committed: withheld('THB') }).verdict).toEqual({
      status: 'none',
      reason: { kind: 'withheld', missing: ['committed'], figure: withheld('THB') },
      limitBlock: null,
    })
    const income = view({ ...LOSS, '2026-11': [900n, withheld('THB')] }).verdict
    expect(income).toMatchObject({ reason: { kind: 'withheld', missing: ['income'] } })
    const spend = view({ ...LOSS, '2026-11': [withheld('THB'), 0n] }).verdict
    expect(spend).toMatchObject({ reason: { missing: ['remaining', 'spend'] } })
  })

  it('EARS-746: a provisional figure gives a verdict that carries the mark', () => {
    expect(verdict(LOSS).provisional).toBe(false)
    expect(verdict(LOSS, { provisional: true })).toMatchObject({ state: 'red', provisional: true })
  })

  it('EARS-746: a used-up limit counts as a runway of zero and draws no projection', () => {
    const losing = three(SHRINKING, -50n)
    expect(losing).toMatchObject({
      state: 'red',
      causes: ['runwayUnder3'],
      limitEnd: { kind: 'now', reason: 'exhausted' },
      projection: null,
    })
    expect(losing.fix).toMatchObject({
      spend: null,
      limit: { reason: 'exhausted', shortfall: known(50n) },
    })
    expect(three(EVEN, 0n)).toMatchObject({ state: 'amber', runwayBand: 'under3' })
  })

  it('EARS-746: a limit taken by approved requests says so and by how much it is short', () => {
    expect(three(EVEN, 500n, { committed: known(700n) })).toMatchObject({
      state: 'amber',
      limitEnd: { kind: 'now', reason: 'committed' },
      fix: { spend: null, limit: { reason: 'committed', shortfall: known(200n) } },
      projection: null,
    })
  })

  it('EARS-746: no spend in the averaged months means the limit does not end', () => {
    const still = verdict({ '2026-05': [100n, 0n] })
    expect(still).toMatchObject({
      state: 'calm',
      direction: 'even',
      spend: known(0n),
      limitEnd: { kind: 'never' },
      runwayBand: 'enough',
      projection: null,
    })
  })

  describe('in a display currency', () => {
    const display = (latest: bigint | null): BudgetDisplayInput => ({
      currency: 'USD',
      operationSteps: new Map(),
      precisions: new Map([
        ['RUB', 0],
        ['USD', 0],
      ]),
      fallback: () => null,
      latest:
        latest === null
          ? null
          : { rateDate: '2026-12-14', convert: (amount: bigint) => amount / latest },
      newestRateOn: '2026-12-14',
    })

    it('EARS-746: the state stays the budget currency one, flows at their own rates, the limit at the latest', () => {
      const own = { currency: 'USD', quantity: (amount: bigint) => amount / 10n }
      const shown = verdict(LOSS, { committed: known(200n), display: display(20n), own })
      expect(shown).toMatchObject({
        state: 'red',
        pace: known(-90n),
        monthOnMonth: { amount: known(-30n) },
        limitEnd: { date: '2027-02-14' },
        fix: { income: { from: known(90n) }, spend: { upTo: known(15n), now: known(90n) } },
        // −400 already spent at 10, the remaining 2000 at 20
        projection: { value: known(-500n) },
      })
    })

    it('EARS-746: an amount whose converted sign contradicts the words is not shown', () => {
      // November is worse in RUB and, at its own rates, better in USD.
      const own = {
        currency: 'USD',
        quantity: (amount: bigint, month: string) => (month === '2026-11' ? 1n : amount),
      }
      const shown = verdict(LOSS, { display: display(1n), own })
      expect(shown.monthOnMonth).toMatchObject({ direction: 'worse', amount: null })
    })

    it('EARS-746: without a rate the limit figures are withheld and the verdict stands', () => {
      const own = { currency: 'USD', quantity: (amount: bigint) => amount }
      const shown = verdict(LOSS, { display: display(null), own })
      expect(shown.state).toBe('red')
      expect(shown.pace).toEqual(known(-900n))
      expect(shown.fix.spend?.upTo.status).toBe('withheld')
      expect(shown.projection?.value.status).toBe('withheld')
    })
  })
})
