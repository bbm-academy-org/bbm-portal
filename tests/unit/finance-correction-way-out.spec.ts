// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { BudgetOperationFact, BudgetPostingFact } from '@/lib/finance/budget/replay'
import { replayBudget } from '@/lib/finance/budget/replay'
import { compareDayPlaces } from '@/lib/finance/day-order'
import { findBreach, wayOut, type LedgerState } from '@/lib/finance/correction/check'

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
/**
 * Payments of requests: a dollar bill paid in roubles, a rouble one paid in dollars, and a
 * dollar one paid in dollars. None of them can be cancelled (EARS-956).
 */
const REQUESTS = ['bill', 'settle', 'cash'] as const
type Kind = (typeof ALL_KINDS)[number] | (typeof REQUESTS)[number]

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
  const exchange = (
    from: string,
    given: bigint,
    to: string,
    got: bigint,
    into = 'bank' as 'bank' | 'expense',
  ) => {
    post('bank', from, -given)
    post(into, to, got)
    post('conversion', from, given, 1)
    post('conversion', to, -got, 1)
    return [{ stepNo: 1, fromCurrency: from, toCurrency: to }]
  }
  let steps: BudgetOperationFact['steps'] = []
  if (kind === 'buy') steps = exchange('RUB', roubles, 'USD', dollars)
  else if (kind === 'sell') steps = exchange('USD', dollars, 'RUB', roubles + 7n)
  else if (kind === 'bill') steps = exchange('RUB', roubles, 'USD', dollars, 'expense')
  else if (kind === 'settle') steps = exchange('USD', dollars, 'RUB', roubles, 'expense')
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

const state = (
  operations: readonly BudgetOperationFact[],
  requests: readonly number[] = [],
): LedgerState => ({
  today: '2026-02-01',
  operations,
  budgets: [{ currency: 'RUB', provisionalValue: () => null }],
  archivedAccounts: [],
  waiting: [],
  requests: new Set(requests),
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

describe('the way out of a refused «Exchange results»', () => {
  const REPLACEMENT = 100
  type Entry = { day: number; kind: Kind; tens: number; more?: bigint }
  /** `more`: roubles over the rate, so that an exchange earns something. */
  const built = ({ day, kind, tens, more = 0n }: Entry, id: number) => {
    const one = operation(id, day, kind, BigInt(tens) * 10n)
    const postings = one.postings.map((posting) =>
      posting.currency === 'RUB'
        ? { ...posting, amount: posting.amount + (posting.amount < 0n ? -more : more) }
        : posting,
    )
    return { ...one, postings }
  }
  const ledger = (entries: Entry[]) => {
    const operations = entries.map((entry, index) => built(entry, index + 1))
    const requests = entries.flatMap(({ kind }, index) =>
      (REQUESTS as readonly string[]).includes(kind) ? [index + 1] : [],
    )
    return { operations, requests }
  }
  /** Correct operation `id`, or cancel it; what is refused, and where the way out leads. */
  const act = (
    operations: readonly BudgetOperationFact[],
    requests: readonly number[],
    id: number,
    replacement: BudgetOperationFact | null,
  ) => {
    const kept = operations.filter(({ operationId }) => operationId !== id)
    const before = state(operations, requests)
    const after = state(replacement === null ? kept : [...kept, replacement], requests)
    const done = { operationId: id, replacementId: replacement?.operationId ?? null }
    return {
      after: after.operations,
      breach: findBreach(before, after, done),
      way: () => wayOut(before, after, done),
    }
  }

  it('EARS-948: a request’s payment before the operation in question is not in its way', () => {
    const { operations, requests } = ledger([
      { day: 1, kind: 'buy', tens: 10 },
      { day: 2, kind: 'bill', tens: 1 },
      { day: 4, kind: 'sell', tens: 5 },
    ])
    const dearer = {
      ...built({ day: 1, kind: 'buy', tens: 10, more: 500n }, REPLACEMENT),
      dayOrderOf: 1,
    }
    const refused = act(operations, requests, 1, dearer)
    expect(refused.breach).toEqual({ line: 'exchange-results', operationId: 3 })
    expect(refused.way()).toEqual({ kind: 'open', first: [3] })
  })

  it('EARS-948/956: an operation moved before a request’s payment that would change', () => {
    const { operations, requests } = ledger([
      { day: 1, kind: 'buy', tens: 10 },
      { day: 3, kind: 'settle', tens: 2, more: 100n },
      { day: 5, kind: 'buy', tens: 5, more: 900n },
    ])
    const earlier = {
      ...built({ day: 2, kind: 'buy', tens: 5, more: 900n }, REPLACEMENT),
      dayOrderOf: 3,
    }
    const refused = act(operations, requests, 3, earlier)
    expect(refused.breach).toEqual({ line: 'exchange-results', operationId: 2 })
    expect(refused.way()).toEqual({ kind: 'request', operationId: 2, without: null })
  })

  const sharesPair = (one: BudgetOperationFact, other: BudgetOperationFact) => {
    const pairs = ({ steps }: BudgetOperationFact) =>
      steps.map((step) => [step.fromCurrency, step.toCurrency].sort().join('/'))
    return pairs(one).some((pair) => pairs(other).includes(pair))
  }
  /** Everything cancelled can be entered again: nothing of its pair stands after it (EARS-930). */
  const enterable = (gone: readonly BudgetOperationFact[], left: readonly BudgetOperationFact[]) =>
    !gone.some((one) =>
      left.some((later) => later.occurredOn > one.occurredOn && sharesPair(later, one)),
    )

  /** Whether ANY order of cancelling leads there: every set that can be reached is tried. */
  function anyOrder(
    operations: readonly BudgetOperationFact[],
    requests: readonly number[],
    id: number,
    replacement: BudgetOperationFact | null,
  ): boolean {
    const seen = new Set<string>()
    const queue = [operations]
    while (queue.length > 0) {
      const left = queue.pop()!
      const key = left.map(({ operationId }) => operationId).join()
      if (seen.has(key)) continue
      seen.add(key)
      const gone = operations.filter((one) => !left.includes(one))
      const standing = left.some(({ operationId }) => operationId === id)
      if (standing) {
        const done = act(left, requests, id, replacement)
        if (done.breach === null && enterable(gone, done.after)) return true
      } else if (replacement !== null) {
        const again = [...gone.filter(({ operationId }) => operationId !== id), replacement]
        if (enterable(again, left)) return true
      }
      for (const { operationId } of left) {
        if (requests.includes(operationId) || (replacement === null && operationId === id)) continue
        const cancelled = act(left, requests, operationId, null)
        if (cancelled.breach === null) queue.push(cancelled.after)
      }
    }
    return false
  }

  /** Cancels what the refusal lists, in its order: every one of them has to pass. */
  const cancelled = (
    operations: readonly BudgetOperationFact[],
    requests: readonly number[],
    first: readonly number[],
    at: string,
  ) =>
    first.reduce((left, next) => {
      expect(requests, at).not.toContain(next)
      const done = act(left, requests, next, null)
      expect(done.breach, `${at}: ${next}`).toBeNull()
      return done.after
    }, operations)

  it('EARS-948: over random ledgers the advice ends in the act, and «there is none» is true of every order', () => {
    const random = randomBelow()
    const kinds = ['buy', 'buy', 'sell', 'sell', 'earn', 'spend', 'change', ...REQUESTS] as const
    const seen = { open: 0, anew: 0, request: 0, short: 0, circle: 0 }
    const lines = { cost: 0, 'exchange-results': 0 }
    for (let round = 0; round < 1_500; round += 1) {
      const entries: Entry[] = Array.from({ length: 3 + random(4) }, () => ({
        day: 1 + random(8),
        kind: kinds[random(kinds.length)]!,
        tens: 1 + random(4),
        more: BigInt(random(5)) * 70n,
      }))
      const { operations, requests } = ledger(entries)
      entries.forEach((entry, index) => {
        const id = index + 1
        if (requests.includes(id)) return
        for (const change of [
          null,
          { ...entry, more: entry.more! + 330n },
          { ...entry, tens: entry.tens + 1 },
          { ...entry, day: 1 + random(8) },
        ]) {
          const replacement =
            change === null ? null : { ...built(change, REPLACEMENT), dayOrderOf: id }
          const { breach, way: find } = act(operations, requests, id, replacement)
          if (breach?.line !== 'exchange-results' && breach?.line !== 'cost') continue
          if (breach.line === 'cost' && breach.cause === 'own') continue
          lines[breach.line] += 1
          const way = find()
          const at = JSON.stringify({ entries, id, change, breach, way }, (_, one: unknown) =>
            typeof one === 'bigint' ? Number(one) : one,
          )
          if (way.kind === 'open' || way.kind === 'anew') {
            const left = cancelled(operations, requests, way.first, at)
            const corrects = way.kind === 'open' && replacement !== null
            // A cancelling, or the entering anew, has the operation among those listed.
            expect(way.first.includes(id), at).toBe(!corrects)
            const last = corrects ? act(left, requests, id, replacement) : null
            expect(last?.breach ?? null, at).toBeNull()
            const gone = operations.filter(
              ({ operationId }) => operationId !== id && way.first.includes(operationId),
            )
            const again = way.kind === 'open' ? gone : [...gone, replacement!]
            expect(enterable(again, last?.after ?? left), at).toBe(true)
            seen[way.kind] += 1
          } else if (way.kind === 'request' && way.without !== null) {
            // Another exchange is named as the way, and not a cancelling.
            seen.short += 1
          } else {
            expect(anyOrder(operations, requests, id, replacement), at).toBe(false)
            seen[way.kind] += 1
          }
        }
      })
    }
    for (const [what, times] of Object.entries({ ...seen, ...lines })) {
      expect(times, what).toBeGreaterThan(5)
    }
  }, 60_000)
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
