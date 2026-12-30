// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { BudgetOperationFact, BudgetPostingFact } from '@/lib/finance/budget/replay'
import { replayBudget } from '@/lib/finance/budget/replay'
import { findBreach, hasWayOut, type LedgerState } from '@/lib/finance/correction/check'

/**
 * The way out a refusal names is a way out — spec 736 EARS-948 (issue #389). Over many
 * small ledgers of dollars earned, bought, sold and spent, the advice is followed as a
 * person would follow it, and has to end in the cancellation that was asked for. Where it
 * would only lead round, the refusal has to know it.
 */
const KINDS = ['earn', 'earn', 'buy', 'sell', 'spend', 'spend'] as const
type Kind = (typeof KINDS)[number]

const ACCOUNTS = { bank: 1, expense: 3, income: 4, conversion: 5 }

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
      accountId: ACCOUNTS[accountKind] * (currency === 'USD' ? 10 : 1),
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
  else {
    post(kind === 'earn' ? 'income' : 'expense', 'USD', kind === 'earn' ? -dollars : dollars)
    post('bank', 'USD', kind === 'earn' ? dollars : -dollars)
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

/** A fixed seed: the same ledgers on every run. */
function ledgers(count: number): BudgetOperationFact[][] {
  let seed = 389
  const random = (below: number) => {
    seed = (seed * 48_271) % 2_147_483_647
    return seed % below
  }
  return Array.from({ length: count }, () =>
    Array.from({ length: 2 + random(6) }, (_, index) =>
      operation(index + 1, 1 + random(9), KINDS[random(KINDS.length)], BigInt(1 + random(5)) * 10n),
    ),
  )
}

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
        const { costGaps } = replayBudget({
          budget: { currency: 'RUB', limitAmount: 0n, startsOn: '2026-01-01' },
          operations,
          provisionalValue: () => null,
          asOf: '2026-02-01',
          foreignInflowsCostNothing: true,
        })
        expect(costGaps.length).toBeGreaterThan(0)
      }
    }
    expect(seen.allowed).toBeGreaterThan(1_000)
    expect(seen.out).toBeGreaterThan(100)
    expect(seen.stuck).toBeGreaterThan(10)
  }, 30_000)
})
