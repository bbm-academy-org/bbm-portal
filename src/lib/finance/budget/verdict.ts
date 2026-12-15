/**
 * The budget page's verdict — spec 584 §J (EARS-742…746, issue #704), PURE: does
 * the budget lose or earn per month, when does the limit end, is that getting
 * better, and what would fix it. The period selector never reaches it (EARS-742).
 *
 * Every state, word and comparison is decided on the `base` side, in the
 * budget's own currency, on exact fractions; the `shown` side only supplies the
 * amounts in the reporting currency (EARS-722).
 */
import { addFigures, negateFigure, roundHalfAwayFromZero } from './figures'
import type { BudgetFigure } from './replay'

export type VerdictMonth = { month: string; gross: BudgetFigure; income: BudgetFigure }

/** The figures the verdict is made of, in one currency. */
export type VerdictSide = {
  months: readonly VerdictMonth[]
  netResult: BudgetFigure
  remaining: BudgetFigure
  /** Remaining − committed (EARS-734). */
  free: BudgetFigure
}

export type VerdictInput = {
  today: string
  /** EARS-705 — no operation counts in the budget's window. */
  empty: boolean
  /** The EARS-712 averaged months, oldest first. */
  averagedMonths: readonly string[]
  committed: BudgetFigure
  provisional: boolean
  waterline: readonly { month: string; net: BudgetFigure }[]
  base: VerdictSide
  shown: VerdictSide
  /** One whole unit of the shown currency in its minor units: the band writes no smaller part. */
  shownUnit: bigint
}

export type VerdictState = 'red' | 'amber' | 'calm'
export type VerdictDirection = 'loses' | 'even' | 'earns'
export type VerdictCause =
  'runwayUnder3' | 'lossNotShrinking' | 'lossTrendUnknown' | 'lossShrinking' | 'runwayUnder6'
export type VerdictMissing = 'remaining' | 'committed' | 'spend' | 'income'
/** Why nothing of the limit is free: spent past it, or promised to approved requests. */
export type LimitBlock = 'exhausted' | 'committed'

export type LimitEnd =
  | { kind: 'date'; date: string; part: 'start' | 'middle' | 'end' }
  | { kind: 'now'; reason: LimitBlock }
  /** Ten years or more ahead: no date is named. */
  | { kind: 'beyond' }
  /** No spend to divide by: the limit does not end. */
  | { kind: 'never' }

export type VerdictProjection = {
  /** Where the line ends: the limit's end, or three months from today if that is sooner. */
  date: string
  /** The same distance in months, for the chart's axis; at most 3. */
  monthsAhead: number
  reachesLimitEnd: boolean
  /** The cumulative net result there, in the reporting currency. */
  value: BudgetFigure
}

export type KnownVerdict = {
  status: 'known'
  state: VerdictState
  direction: VerdictDirection
  causes: VerdictCause[]
  provisional: boolean
  /** Income − spend per month, signed; null where its shown amount would contradict `direction`. */
  pace: BudgetFigure | null
  spend: BudgetFigure
  /** Which burn `spend` is: the last full month's or the average's. */
  spendBasis: 'last' | 'average'
  /** The average income of the averaged months. */
  income: BudgetFigure
  averagedMonths: string[]
  /** Null while there is no full month to compare with. */
  monthOnMonth: {
    month: string
    previous: string
    direction: 'better' | 'worse' | 'same'
    /** Signed; null where the shown amount would contradict `direction`. */
    amount: BudgetFigure | null
  } | null
  /** The month since which the cumulative result has stayed at or above zero; null while below. */
  coveredSince: string | null
  runwayBand: 'under3' | 'under6' | 'enough'
  limitEnd: LimitEnd
  fix: {
    /** The income that stops the loss. `now` is null where the shown pair would contradict it. */
    income: { from: BudgetFigure; now: BudgetFigure | null } | null
    /** The spend at which the limit lasts half a year. */
    spend: { upTo: BudgetFigure; now: BudgetFigure | null } | null
    /** What the limit is short of, rounded up; zero when it is exactly used up. */
    limit: { reason: LimitBlock; shortfall: BudgetFigure } | null
    /** How much the monthly income may fall without a loss. */
    margin: BudgetFigure | null
  }
  projection: VerdictProjection | null
}

export type BudgetVerdict =
  | KnownVerdict
  | {
      status: 'none'
      reason:
        | { kind: 'empty' | 'needMonth' }
        | { kind: 'withheld'; missing: VerdictMissing[]; figure: BudgetFigure }
      /** Known even without a verdict, so it is still said. */
      limitBlock: LimitBlock | null
    }

const HALF_YEAR = 6n
const RED_BELOW = 3n
const PROJECTION_MONTHS = 3n
/** Ten years: past it a date says nothing. */
const LONGEST_DATED = 120n

const ZERO: BudgetFigure = { status: 'known', amount: 0n }

/** Computes on a figure's exact amount; a withheld one stays withheld. */
function map(figure: BudgetFigure, f: (amount: bigint) => bigint): BudgetFigure {
  return figure.status === 'known' ? { status: 'known', amount: f(figure.amount) } : figure
}

const sum = (figures: readonly BudgetFigure[]) => figures.reduce(addFigures, ZERO)

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q
}

const ceilDiv = (a: bigint, b: bigint) => -floorDiv(-a, b)
const signOf = (value: bigint) => (value > 0n ? 1 : value < 0n ? -1 : 0)

/** Null for an amount that, as shown, would say the opposite of the words decided in `B`. */
function agreeing(figure: BudgetFigure, sign: number): BudgetFigure | null {
  if (figure.status !== 'known') return figure
  return signOf(figure.amount) === sign ? { status: 'known', amount: figure.amount } : null
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** The same day `count` months later, clipped to that month's last day. */
function addMonths(date: string, count: number): string {
  const index = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + count
  const year = Math.floor(index / 12)
  const month = (index % 12) + 1
  const day = Math.min(Number(date.slice(8, 10)), daysInMonth(year, month))
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const DAY_MS = 86_400_000

/** EARS-743 — whole calendar months, then the fraction of the next one in whole days. */
function addFraction(date: string, numerator: bigint, denominator: bigint): string {
  const whole = Number(numerator / denominator)
  const from = Date.parse(addMonths(date, whole))
  const days = BigInt((Date.parse(addMonths(date, whole + 1)) - from) / DAY_MS)
  const passed = Number(((numerator % denominator) * days) / denominator)
  return new Date(from + passed * DAY_MS).toISOString().slice(0, 10)
}

function partOfMonth(date: string): 'start' | 'middle' | 'end' {
  const day = Number(date.slice(8, 10))
  return day <= 10 ? 'start' : day <= 20 ? 'middle' : 'end'
}

export function buildBudgetVerdict(input: VerdictInput): BudgetVerdict {
  const { base, shown, shownUnit: unit, today, averagedMonths, committed } = input
  const { remaining, free } = base
  const pick = (side: VerdictSide) =>
    averagedMonths.map((key) => side.months.find((month) => month.month === key)!)
  const months = pick(base)

  const blocked: LimitBlock | null =
    remaining.status === 'known' && remaining.amount <= 0n
      ? 'exhausted'
      : free.status === 'known' && free.amount <= 0n
        ? 'committed'
        : null

  // EARS-746 — no verdict without the figures it stands on.
  if (input.empty) return { status: 'none', reason: { kind: 'empty' }, limitBlock: blocked }
  const grossSum = sum(months.map((month) => month.gross))
  const incomeSum = sum(months.map((month) => month.income))
  if (
    remaining.status !== 'known' ||
    committed.status !== 'known' ||
    free.status !== 'known' ||
    grossSum.status !== 'known' ||
    incomeSum.status !== 'known'
  ) {
    const parts: [VerdictMissing, BudgetFigure][] = [
      ['remaining', remaining],
      ['committed', committed],
      ['spend', grossSum],
      ['income', incomeSum],
    ]
    const missing = parts.filter(([, figure]) => figure.status === 'withheld')
    return {
      status: 'none',
      reason: {
        kind: 'withheld',
        missing: missing.map(([name]) => name),
        figure: sum(missing.map(([, figure]) => figure)),
      },
      limitBlock: blocked,
    }
  }
  const count = months.length
  if (count === 0) return { status: 'none', reason: { kind: 'needMonth' }, limitBlock: blocked }

  // EARS-742 — N times the monthly figures, so that no average is rounded.
  const n = BigInt(count)
  const results = months.map((month) => known(month.income) - known(month.gross))
  const lastTimesN = known(months[count - 1]!.gross) * n
  const spendBasis = lastTimesN >= grossSum.amount ? 'last' : 'average'
  const spendN = spendBasis === 'last' ? lastTimesN : grossSum.amount
  const paceN = incomeSum.amount - spendN
  const direction = paceN < 0n ? 'loses' : paceN === 0n ? 'even' : 'earns'

  // EARS-743 — the EARS-734 runway as a fraction; null while nothing is spent.
  const runway =
    blocked !== null
      ? { num: 0n, den: 1n }
      : spendN <= 0n
        ? null
        : { num: free.amount * n, den: spendN }
  const under = (limit: bigint) => runway !== null && runway.num < limit * runway.den

  // EARS-744
  const improving = count === 3 && results[1]! > results[0]! && results[2]! > results[1]!
  let state: VerdictState
  const causes: VerdictCause[] = []
  if (direction === 'loses') {
    if (under(RED_BELOW)) causes.push('runwayUnder3')
    if (!improving) causes.push(count === 3 ? 'lossNotShrinking' : 'lossTrendUnknown')
    state = causes.length > 0 ? 'red' : 'amber'
    if (state === 'amber') causes.push('lossShrinking')
  } else if (under(HALF_YEAR)) {
    state = 'amber'
    causes.push('runwayUnder6')
  } else state = 'calm'

  let limitEnd: LimitEnd
  if (blocked !== null) limitEnd = { kind: 'now', reason: blocked }
  else if (runway === null) limitEnd = { kind: 'never' }
  else if (!under(LONGEST_DATED)) limitEnd = { kind: 'beyond' }
  else {
    const date = addFraction(today, runway.num, runway.den)
    limitEnd = { kind: 'date', date, part: partOfMonth(date) }
  }

  // The same figures in the reporting currency.
  const shownMonths = pick(shown)
  const shownIncomeN = sum(shownMonths.map((month) => month.income))
  const shownSpendN =
    spendBasis === 'last'
      ? map(shownMonths[count - 1]!.gross, (amount) => amount * n)
      : sum(shownMonths.map((month) => month.gross))
  const perMonth = (figure: BudgetFigure) =>
    map(figure, (amount) => roundHalfAwayFromZero(amount, n))
  const spend = perMonth(shownSpendN)
  const income = perMonth(shownIncomeN)
  const pace = agreeing(
    perMonth(addFigures(shownIncomeN, negateFigure(shownSpendN))),
    signOf(paceN),
  )

  let monthOnMonth: KnownVerdict['monthOnMonth'] = null
  if (count >= 2) {
    const change = signOf(results[count - 1]! - results[count - 2]!)
    const resultOf = (month: VerdictMonth) => addFigures(month.income, negateFigure(month.gross))
    const amount = addFigures(
      resultOf(shownMonths[count - 1]!),
      negateFigure(resultOf(shownMonths[count - 2]!)),
    )
    monthOnMonth = {
      month: averagedMonths[count - 1]!,
      previous: averagedMonths[count - 2]!,
      direction: change > 0 ? 'better' : change < 0 ? 'worse' : 'same',
      amount: agreeing(amount, change),
    }
  }

  let coveredSince: string | null = null
  for (const point of [...input.waterline].reverse()) {
    if (point.net.status !== 'known' || point.net.amount < 0n) break
    coveredSince = point.month
  }

  // EARS-743 — a target rounds to the side that reaches its aim, in the unit the
  // band writes, and is compared with the present figure as the band writes that.
  const asShown = (figure: BudgetFigure) =>
    map(figure, (amount) => roundHalfAwayFromZero(amount, unit) * unit)
  const fix: KnownVerdict['fix'] = { income: null, spend: null, limit: null, margin: null }
  if (direction === 'loses') {
    const from = map(shownSpendN, (amount) =>
      amount <= 0n ? 0n : ceilDiv(amount, n * unit) * unit,
    )
    fix.income = { from, now: isBelow(asShown(income), from) ? income : null }
  }
  if (blocked !== null) {
    fix.limit = {
      reason: blocked,
      shortfall: map(shown.free, (amount) => ceilDiv(-amount, unit) * unit),
    }
  } else if (under(HALF_YEAR)) {
    const upTo = map(shown.free, (amount) => floorDiv(amount, HALF_YEAR * unit) * unit)
    fix.spend = { upTo, now: isBelow(upTo, asShown(spend)) ? spend : null }
  }
  if (direction === 'earns') fix.margin = pace

  // EARS-745
  let projection: VerdictProjection | null = null
  if (blocked === null && runway !== null) {
    const reachesLimitEnd = runway.num <= PROJECTION_MONTHS * runway.den
    const ahead = reachesLimitEnd ? runway : { num: PROJECTION_MONTHS, den: 1n }
    // now + income × t − remaining × t ÷ runway, over one denominator.
    const den = n * ahead.den * free.amount
    const parts = sum([
      map(shown.netResult, (amount) => amount * den),
      map(shownIncomeN, (amount) => amount * ahead.num * free.amount),
      map(shown.remaining, (amount) => -amount * ahead.num * spendN),
    ])
    projection = {
      date: reachesLimitEnd
        ? addFraction(today, runway.num, runway.den)
        : addMonths(today, Number(PROJECTION_MONTHS)),
      monthsAhead: Number((ahead.num * 10_000n) / ahead.den) / 10_000,
      reachesLimitEnd,
      value: map(parts, (amount) => roundHalfAwayFromZero(amount, den)),
    }
  }

  return {
    status: 'known',
    state,
    direction,
    causes,
    provisional: input.provisional,
    pace,
    spend,
    spendBasis,
    income,
    averagedMonths: [...averagedMonths],
    monthOnMonth,
    coveredSince,
    runwayBand: under(RED_BELOW) ? 'under3' : under(HALF_YEAR) ? 'under6' : 'enough',
    limitEnd,
    fix,
    projection,
  }
}

/** The caller has proved the figure known: every averaged month entered a known sum. */
function known(figure: BudgetFigure): bigint {
  if (figure.status !== 'known') throw new Error('a withheld month cannot enter the verdict')
  return figure.amount
}

/** True as well while either is withheld: an unknown amount contradicts nothing. */
function isBelow(a: BudgetFigure, b: BudgetFigure): boolean {
  return a.status !== 'known' || b.status !== 'known' || a.amount < b.amount
}
