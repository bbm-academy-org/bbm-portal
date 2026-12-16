/** Exact arithmetic on budget figures: a withheld operand withholds the result (EARS-720). */
import type { BudgetFigure, CbrMark } from './replay'

function mergeMarks(a: CbrMark | undefined, b: CbrMark | undefined): CbrMark | undefined {
  if (a === undefined) return b
  if (b === undefined) return a
  const merged: CbrMark = { amount: a.amount + b.amount, items: a.items + b.items, of: a.of + b.of }
  const dates = new Set([a.rateDate, b.rateDate].filter((date) => date !== undefined))
  if (dates.size === 1) merged.rateDate = [...dates][0]
  return merged
}

export function addFigures(a: BudgetFigure, b: BudgetFigure): BudgetFigure {
  if (a.status === 'known' && b.status === 'known') {
    const cbr = mergeMarks(a.cbr, b.cbr)
    const amount = a.amount + b.amount
    return cbr === undefined ? { status: 'known', amount } : { status: 'known', amount, cbr }
  }
  const currencies = new Set([
    ...(a.status === 'withheld' ? a.currencies : []),
    ...(b.status === 'withheld' ? b.currencies : []),
  ])
  const noRateOn = new Set([
    ...(a.status === 'withheld' ? (a.noRateOn ?? []) : []),
    ...(b.status === 'withheld' ? (b.noRateOn ?? []) : []),
  ])
  const withheld = { status: 'withheld' as const, currencies: [...currencies].sort() }
  return noRateOn.size === 0 ? withheld : { ...withheld, noRateOn: [...noRateOn].sort() }
}

export function negateFigure(a: BudgetFigure): BudgetFigure {
  if (a.status !== 'known') return a
  return a.cbr === undefined
    ? { status: 'known', amount: -a.amount }
    : { status: 'known', amount: -a.amount, cbr: { ...a.cbr, amount: -a.cbr.amount } }
}

export function roundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n !== denominator < 0n
  const n = numerator < 0n ? -numerator : numerator
  const d = denominator < 0n ? -denominator : denominator
  const rounded = (2n * n + d) / (2n * d)
  return negative ? -rounded : rounded
}
