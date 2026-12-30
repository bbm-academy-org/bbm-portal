// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { BudgetOperationFact, BudgetPostingFact } from '@/lib/finance/budget/replay'
import { replayBudget } from '@/lib/finance/budget/replay'
import { compareDayPlaces } from '@/lib/finance/day-order'
import { findBreach, hasWayOut, type LedgerState } from '@/lib/finance/correction/check'

/**
 * The way out a refusal names is a way out — spec 736 EARS-948 (issue #389). Over many
 * small ledgers of dollars earned, bought, sold and spent, the advice is followed as a
 * person would follow it, and has to end in the cancellation that was asked for. Where it
 * would only lead round, the refusal has to know it.
 */
const KINDS = ['earn', 'earn', 'buy', 'sell', 'spend', 'spend'] as const
/** With contributions, and dollars changed into bahts that are spent in their turn. */
const ALL_KINDS = [
  'earn',
  'give',
  'buy',
  'buy',
  'sell',
  'spend',
  'spend',
  'change',
  'lunch',
] as const
type Kind = (typeof ALL_KINDS)[number]

const ACCOUNTS = { bank: 1, equity: 2, expense: 3, income: 4, conversion: 5 }
const CURRENCIES = ['RUB', 'USD', 'THB']

function operation(id: number, day: number, kind: Kind, dollars: bigint): BudgetOperationFact {
  const roubles = dollars * 90n
  const postings: BudgetPostingFact[] = []
  const post = (
    accountKind: keyof typeof ACCOUNTS,
    currency: string,
    amount: bigint,
    conversionStepNo: number | null = null,
  ) =>
    postings.push({
      postingId: id * 10 + postings.length,
      accountId: ACCOUNTS[accountKind] * 10 + CURRENCIES.indexOf(currency),
      accountKind,
      isSystem: accountKind !== 'bank',
      currency,
      amount,
      projectId: 1,
      memberId: null,
      conversionStepNo,
    })
  const exchange = (from: string, given: bigint, to: string, got: bigint) => {
    post('bank', from, -given)
    post('bank', to, got)
    post('conversion', from, given, 1)
    post('conversion', to, -got, 1)
    return [{ stepNo: 1, fromCurrency: from, toCurrency: to }]
  }
  let steps: BudgetOperationFact['steps'] = []
  if (kind === 'buy') steps = exchange('RUB', roubles, 'USD', dollars)
  else if (kind === 'sell') steps = exchange('USD', dollars, 'RUB', roubles + 7n)
  else if (kind === 'change') steps = exchange('USD', dollars, 'THB', dollars * 30n)
  else {
    const comesIn = kind === 'earn' || kind === 'give'
    const currency = kind === 'lunch' ? 'THB' : 'USD'
    const amount = kind === 'lunch' ? dollars * 30n : dollars
    const other = kind === 'earn' ? 'income' : kind === 'give' ? 'equity' : 'expense'
    post(other, currency, comesIn ? -amount : amount)
    post('bank', currency, comesIn ? amount : -amount)
  }
  return {
    operationId: id,
    occurredOn: `2026-01-0${day}`,
    reverses: null,
    intakeItemId: id,
    settlesItemId: null,
    steps,
    postings,
  }
}

const state = (operations: BudgetOperationFact[]): LedgerState => ({
  today: '2026-02-01',
  operations,
  budgets: [{ currency: 'RUB', provisionalValue: () => null }],
  archivedAccounts: [],
  waiting: [],
})

/** A fixed seed: the same numbers on every run. */
function randomBelow(): (below: number) => number {
  let seed = 389
  return (below) => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed % below
  }
}

function ledgers(count: number): BudgetOperationFact[][] {
  const random = randomBelow()
  return Array.from({ length: count }, () =>
    Array.from({ length: 2 + random(6) }, (_, index) =>
      operation(index + 1, 1 + random(9), KINDS[random(KINDS.length)], BigInt(1 + random(5)) * 10n),
    ),
  )
}

/**
 * The operations that took out more foreign money than there was, while the shortage is
 * still open: until the account is at zero again. Counted from the balances alone.
 */
function openShortages(operations: readonly BudgetOperationFact[]): number[] {
  const balances = new Map<string, bigint>()
  let open: { operationId: number; currency: string }[] = []
  for (const { operationId, postings } of [...operations].sort(compareDayPlaces)) {
    for (const { accountKind, currency, amount } of postings) {
      if (accountKind !== 'bank' || currency === 'RUB') continue
      const balance = (balances.get(currency) ?? 0n) + amount
      balances.set(currency, balance)
      if (balance === 0n) open = open.filter((one) => one.currency !== currency)
      else if (amount < 0n && balance < 0n) open.push({ operationId, currency })
    }
  }
  return open.map(({ operationId }) => operationId)
}

const reading = (operations: readonly BudgetOperationFact[]) =>
  replayBudget({
    budget: { currency: 'RUB', limitAmount: 0n, startsOn: '2026-01-01' },
    operations,
    provisionalValue: () => null,
    asOf: '2026-02-01',
  })

const newestFirst = (a: BudgetOperationFact, b: BudgetOperationFact) =>
  a.occurredOn === b.occurredOn
    ? b.operationId - a.operationId
    : a.occurredOn < b.occurredOn
      ? 1
      : -1

/** Do what each refusal says; null once it sends back to something already being cancelled. */
function follow(
  operations: BudgetOperationFact[],
  id: number,
  asked: number[] = [],
): BudgetOperationFact[] | null {
  if (asked.includes(id)) return null
  let left = operations
  for (;;) {
    const without = left.filter(({ operationId }) => operationId !== id)
    const breach = findBreach(state(left), state(without), { operationId: id, replacementId: null })
    if (breach === null) return without
    let next: number
    if (breach.line === 'cost') next = breach.operationId
    else {
      expect(breach.line).toBe('exchange-results')
      next = without.filter(({ steps }) => steps.length > 0).sort(newestFirst)[0].operationId
    }
    const freed = follow(left, next, [...asked, id])
    if (freed === null) return null
    left = freed
  }
}

describe('the way out of a refused cancellation', () => {
  it('EARS-948: it ends in the cancellation, or the refusal says that there is none', () => {
    const seen = { allowed: 0, out: 0, stuck: 0 }
    for (const operations of ledgers(1_500)) {
      for (const { operationId } of operations) {
        const act = { operationId, replacementId: null }
        const before = state(operations)
        const after = state(operations.filter((one) => one.operationId !== operationId))
        const breach = findBreach(before, after, act)
        if (breach === null) {
          seen.allowed += 1
          continue
        }
        const reached = follow(operations, operationId) !== null
        expect(hasWayOut(before, breach, act)).toBe(reached)
        seen[reached ? 'out' : 'stuck'] += 1
        if (reached) continue
        // There is none only where dollars were spent that nobody had.
        const days = [...operations].sort(compareDayPlaces)
        expect(days.some((_, last) => openShortages(days.slice(0, last + 1)).length > 0)).toBe(true)
      }
    }
    expect(seen.allowed).toBeGreaterThan(1_000)
    expect(seen.out).toBeGreaterThan(100)
    expect(seen.stuck).toBeGreaterThan(10)
  }, 30_000)
})

describe('what a refusal of «Cost» names', () => {
  type Entry = { day: number; kind: Kind; tens: number }
  const REPLACEMENT = 100
  const built = ({ day, kind, tens }: Entry, id: number) =>
    operation(id, day, kind, BigInt(tens) * 10n)

  /** What is not known of one operation: the cost of its money, and each value it gives. */
  const unknownOf = (read: ReturnType<typeof reading>, id: number) => [
    ...read.costGaps.filter(({ operationId }) => operationId === id).map(() => 'money'),
    ...read.items
      .filter(({ operationId, value }) => operationId === id && value.status === 'withheld')
      .map(({ kind }) => kind as string),
  ]

  it('EARS-948: an operation the act concerns: it loses a value it had, or is in an open shortage', () => {
    const random = randomBelow()
    const seen = { lost: 0, short: 0, own: 0, passed: 0, madeGood: 0, excused: 0 }
    for (let round = 0; round < 2_500; round += 1) {
      const entries: Entry[] = []
      // Half of the ledgers begin with a shortage that is made good the day after.
      if (random(2) === 0) {
        const tens = 1 + random(3)
        entries.push({ day: 1, kind: 'spend', tens }, { day: 2, kind: 'buy', tens })
      }
      for (let left = 2 + random(5); left > 0; left -= 1) {
        const kind = ALL_KINDS[random(ALL_KINDS.length)]
        entries.push({ day: 3 + random(6), kind, tens: 1 + random(5) })
      }
      const operations = entries.map((entry, index) => built(entry, index + 1))
      const was = reading(operations)
      const days = [...operations].sort(compareDayPlaces)
      const everShort = days.some((_, last) => openShortages(days.slice(0, last + 1)).length > 0)

      entries.forEach((entry, index) => {
        const operationId = index + 1
        const others = operations.filter((one) => one.operationId !== operationId)
        const changed: (Entry | null)[] = [
          null,
          { ...entry, tens: entry.tens + 1 + random(3) },
          { ...entry, day: 1 + random(9) },
          ...(entry.tens > 1 ? [{ ...entry, tens: entry.tens - 1 }] : []),
        ]
        for (const change of changed) {
          const after =
            change === null
              ? others
              : [...others, { ...built(change, REPLACEMENT), dayOrderOf: operationId }]
          const act = { operationId, replacementId: change === null ? null : REPLACEMENT }
          const breach = findBreach(state(operations), state(after), act)
          const short = openShortages(after)
          const ofInflow = entry.kind === 'earn' || entry.kind === 'give'
          if (breach?.line !== 'cost') {
            seen.passed += 1
            if (was.cashAtCost.status === 'withheld') continue
            if (everShort && breach === null) seen.madeGood += 1
            // Nothing is let through but a shortage of the inflow that is itself undone.
            if (short.length === 0) continue
            expect(ofInflow).toBe(true)
            seen.excused += 1
            continue
          }
          expect(breach.cause).toBe(breach.operationId === REPLACEMENT ? 'own' : 'later')
          if (breach.cause === 'own') seen.own += 1
          const number = breach.operationId === REPLACEMENT ? operationId : breach.operationId
          const known = unknownOf(was, number)
          if (unknownOf(reading(after), breach.operationId).some((one) => !known.includes(one))) {
            seen.lost += 1
            continue
          }
          expect(short[0]).toBe(breach.operationId)
          expect(ofInflow).toBe(false)
          seen.short += 1
        }
      })
    }
    for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(20)
  }, 60_000)
})
