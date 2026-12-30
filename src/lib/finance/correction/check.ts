/**
 * The check every correction and cancellation passes — spec 736 EARS-948 (issue #389).
 *
 * The act is made first, inside its transaction, and the whole ledger is then compared
 * with what it was: operations dated ahead, payments of requests and reimbursements
 * included. Only what the act itself would break counts; a fault that was there before
 * refuses nothing.
 *
 * `findBreach` is pure and runs the arithmetic the readings run: the budget replay for
 * cost, `FxHoldings` for exchange results. `loadLedgerState` is what it needs of the
 * database, read under the exclusive ledger lock (`../ledger-lock.ts`).
 */
import { sql } from 'drizzle-orm'

import type { PlatformTx } from '@/lib/platform/db/transaction'

import { budgetOperationFacts, budgetReadingDay, provisionalValuer } from '../budget/reading'
import {
  replayBudget,
  type BudgetCostGaps,
  type BudgetOperationFact,
  type BudgetReading,
  type ProvisionalValuer,
} from '../budget/replay'
import { FxHoldings } from '../core/fx-holdings'
import { activeOperations } from '../current-money'
import { compareDayPlaces, dayPlaceOf } from '../day-order'

/** A reimbursement filed and not posted: it will get the next number, so it stands last in its day. */
export type WaitingReimbursement = {
  itemId: number
  settlesItemId: number | null
  memberId: number
  currency: string
  amount: bigint
  occurredOn: string
}

export type LedgerState = {
  today: string
  operations: readonly BudgetOperationFact[]
  /** Every currency a budget is kept in; roubles where there is none, as the register reads it. */
  budgets: readonly { currency: string; provisionalValue: ProvisionalValuer }[]
  archivedAccounts: readonly { id: number; name: string }[]
  waiting: readonly WaitingReimbursement[]
}

export async function loadLedgerState(tx: PlatformTx): Promise<LedgerState> {
  const operations = await budgetOperationFacts(tx)
  const budgets = await tx.execute(sql`
    select distinct currency from core.finance_budget where retired_at is null
    union
    select 'RUB' where not exists (
      select 1 from core.finance_budget where retired_at is null and mode = 'direct')
     order by 1`)
  const accounts = await tx.execute(sql`
    select id, name from core.finance_account
     where retired_at is not null and not is_system order by id`)
  const waiting = await tx.execute(sql`
    select i.id, i.settles_item_id, i.member_id, i.currency, i.amount::text as amount,
           i.occurred_on::text as occurred_on
      from core.finance_intake_item i
      join core.finance_account a on a.id = i.counter_account_id and a.is_system and a.kind = 'liability'
     where i.kind = 'transfer' and i.status in ('draft', 'submitted', 'approved')
     order by i.id`)
  const kept: { currency: string; provisionalValue: ProvisionalValuer }[] = []
  for (const { currency } of budgets.rows as { currency: string }[]) {
    kept.push({ currency, provisionalValue: await provisionalValuer(currency, operations, tx) })
  }
  return {
    today: budgetReadingDay(),
    operations,
    budgets: kept,
    archivedAccounts: (accounts.rows as { id: number; name: string }[]).map((row) => ({
      id: Number(row.id),
      name: row.name,
    })),
    waiting: (waiting.rows as Record<string, unknown>[]).map((row) => ({
      itemId: Number(row.id),
      settlesItemId: row.settles_item_id === null ? null : Number(row.settles_item_id),
      memberId: Number(row.member_id),
      currency: String(row.currency),
      amount: BigInt(String(row.amount)),
      occurredOn: String(row.occurred_on),
    })),
  }
}

/** What the act did: the operation it undid and, for a correction, the one it put in its place. */
export type LedgerAct = { operationId: number; replacementId: number | null }

export type LedgerBreach =
  | {
      line: 'cost'
      /**
       * `later`: another operation would lose what is known of its cost, or has to be put
       * right first. `own`: the corrected operation itself would.
       */
      cause: 'later' | 'own'
      operationId: number
      currencies: string[]
    }
  | {
      line: 'debts'
      /** The reimbursement: posted, or waiting to be. */
      operationId: number | null
      itemId: number | null
    }
  | { line: 'exchange-results'; operationId: number }
  | { line: 'archived-accounts'; accountId: number; name: string }

/**
 * The first thing the act would make untrue; null when nothing. Debts are asked first: a
 * repaid foreign debt that disappears also leaves its repayment without a known cost,
 * and the debt is what a person can act on.
 */
export function findBreach(
  before: LedgerState,
  after: LedgerState,
  act: LedgerAct,
): LedgerBreach | null {
  return (
    debtBreach(before, after) ??
    costBreach(before, after, act) ??
    exchangeBreach(before, after, act) ??
    archivedBreach(before, after)
  )
}

/**
 * Whether the way out a refusal names leads anywhere. Spends of money nobody had, later
 * made good to the last cent, hold each other: cancelling any of them leaves another
 * uncovered. A refusal must not send a person round that circle, so the advice is
 * followed here step by step, as a person would.
 */
export function hasWayOut(state: LedgerState, breach: LedgerBreach, act: LedgerAct): boolean {
  if (act.replacementId === null) return withoutOperation(state, act.operationId, []) !== null
  // Of a correction only the first step is known: what comes after it is another act.
  const first = firstToCancel(state, breach, act.operationId)
  return first === null || withoutOperation(state, first, [act.operationId]) !== null
}

/** The operation the refusal says to cancel next; null where it names another way out. */
export function firstToCancel(
  state: LedgerState,
  breach: LedgerBreach,
  operationId: number,
): number | null {
  if (breach.line === 'cost') return breach.operationId
  if (breach.line !== 'exchange-results') return null
  // «Later operations of the pair, latest first.»
  const pairsOf = (one: BudgetOperationFact) =>
    one.steps.map(({ fromCurrency, toCurrency }) => [fromCurrency, toCurrency].sort().join('/'))
  const standing = activeOperations(state.operations)
  const named = standing.find((one) => one.operationId === breach.operationId)
  const pairs = named === undefined ? [] : pairsOf(named)
  const last = [...standing]
    .reverse()
    .find(
      (one) => one.operationId !== operationId && pairsOf(one).some((pair) => pairs.includes(pair)),
    )
  return last?.operationId ?? null
}

/** The ledger once `operationId` is cancelled by following every refusal; null in a circle. */
function withoutOperation(
  state: LedgerState,
  operationId: number,
  waiting: readonly number[],
): LedgerState | null {
  if (waiting.includes(operationId)) return null
  let left = state
  for (;;) {
    const without = {
      ...left,
      operations: left.operations.filter((one) => one.operationId !== operationId),
    }
    const breach = findBreach(left, without, { operationId, replacementId: null })
    if (breach === null) return without
    const next = firstToCancel(left, breach, operationId)
    // Debts and archived accounts name ways out of their own.
    if (next === null) return without
    const freed = withoutOperation(left, next, [...waiting, operationId])
    if (freed === null) return null
    left = freed
  }
}

// ── cost ─────────────────────────────────────────────────────────────────────

/** Every operation there is, and those of today: a reversal dated ahead makes the two differ. */
const END_OF_LEDGER = '9999-12-31'
const START_OF_LEDGER = '0001-01-01'

type Reading = BudgetReading & BudgetCostGaps

function costBreach(before: LedgerState, after: LedgerState, act: LedgerAct): LedgerBreach | null {
  for (const { currency } of after.budgets) {
    for (const asOf of [END_OF_LEDGER, after.today]) {
      const was = readingOf(before, currency, asOf)
      const is = readingOf(after, currency, asOf)
      const stoodBefore = new Set(
        activeOperations(before.operations.filter(({ occurredOn }) => occurredOn <= asOf)).map(
          ({ operationId }) => operationId,
        ),
      )
      /** Its number before the act; null for one that a reversed reversal has just brought back. */
      const wasNumbered = (operationId: number): number | null =>
        operationId === act.replacementId
          ? act.operationId
          : stoodBefore.has(operationId)
            ? operationId
            : null
      const breachOf = ({ operationId, currencies }: Gap): LedgerBreach => ({
        line: 'cost',
        cause: operationId === act.replacementId ? 'own' : 'later',
        operationId,
        currencies,
      })

      // An operation loses what was known of it: the cost of its money, or one of the
      // values it gives the budget.
      const unknownBefore = new Set(gapsOf(was).map(keyOf))
      const lost = gapsOf(is).find((gap) => {
        const operationId = wasNumbered(gap.operationId)
        return operationId !== null && !unknownBefore.has(keyOf({ ...gap, operationId }))
      })
      if (lost !== undefined) return breachOf(lost)

      // «Cash at cost» alone may lose its value with no operation losing any: a spend of
      // money that was not there is made good by a later purchase, and the act takes the
      // purchase away. The spend is then what has to be put right first.
      if (was.cashAtCost.status === 'withheld' || is.cashAtCost.status === 'known') continue
      const uncovered = uncoveredSpend(before, after, act, currency, asOf, wasNumbered)
      if (uncovered !== undefined) return breachOf(uncovered)
    }
  }
  return null
}

type Gap = { operationId: number; kind: string; currencies: string[] }
const keyOf = ({ operationId, kind }: Gap) => `${operationId}/${kind}`

/** What is not known of each operation, in the order of the replay. */
function gapsOf(reading: Reading): Gap[] {
  return [
    ...reading.costGaps.map((gap) => ({ ...gap, kind: 'money' })),
    ...reading.items.flatMap(({ operationId, kind, value }) =>
      value.status === 'withheld' ? [{ operationId, kind, currencies: value.currencies }] : [],
    ),
  ]
}

/**
 * Foreign money that came in as income or a contribution never had a known cost, and an
 * act that leaves some of it on the accounts, or takes it from under what it paid for,
 * may withhold «cash at cost» again (EARS-948). So both ledgers are read once more as if
 * that money had cost nothing. What is short of money even then spent money nobody has.
 * That is let be only where the act undoes or corrects such an inflow itself, and the
 * operation was not short before it.
 */
function uncoveredSpend(
  before: LedgerState,
  after: LedgerState,
  act: LedgerAct,
  currency: string,
  asOf: string,
  wasNumbered: (operationId: number) => number | null,
): Gap | undefined {
  const is = readingOf(after, currency, asOf, true)
  if (is.cashAtCost.status === 'known') return undefined
  const { currencies } = is.cashAtCost
  const shortBefore = new Set(
    readingOf(before, currency, asOf, true).costGaps.map(({ operationId }) => operationId),
  )
  const ofInflow = isForeignInflow(before, act.operationId, currency)
  const gap = is.costGaps.find(({ operationId, currencies: mine }) => {
    const number = wasNumbered(operationId)
    return (
      number !== null &&
      (shortBefore.has(number) || !ofInflow) &&
      mine.some((one) => currencies.includes(one))
    )
  })
  return gap === undefined ? undefined : { ...gap, kind: 'money' }
}

/** Income or a contribution in a currency other than the budget's. */
function isForeignInflow(state: LedgerState, operationId: number, currency: string): boolean {
  const operation = state.operations.find((one) => one.operationId === operationId)
  return (
    operation?.postings.some(
      (one) =>
        (one.accountKind === 'income' || one.accountKind === 'equity') &&
        one.amount < 0n &&
        one.currency !== currency,
    ) ?? false
  )
}

function readingOf(
  state: LedgerState,
  currency: string,
  asOf: string,
  foreignInflowsCostNothing = false,
): Reading {
  const budget = state.budgets.find((one) => one.currency === currency)
  if (budget === undefined) throw new Error(`No budget in ${currency} on both sides of the act.`)
  return replayBudget({
    budget: { currency, limitAmount: 0n, startsOn: START_OF_LEDGER },
    operations: state.operations,
    provisionalValue: budget.provisionalValue,
    asOf,
    foreignInflowsCostNothing,
  })
}

// ── debts ────────────────────────────────────────────────────────────────────

type Place = { occurredOn: string; place: number }
type Debt = Place & { memberId: number; currency: string; amount: bigint }
type Reimbursement = Debt & {
  settlesItemId: number | null
  operationId: number | null
  itemId: number | null
}

const isBefore = (a: Place, b: Place) =>
  a.occurredOn < b.occurredOn || (a.occurredOn === b.occurredOn && a.place < b.place)

function debtFacts(state: LedgerState) {
  const debts = new Map<number, Debt>()
  const reimbursements: Reimbursement[] = []
  const moves: (Debt & { reimbursement: Reimbursement | null })[] = []
  for (const operation of activeOperations(state.operations)) {
    const at = { occurredOn: operation.occurredOn, place: dayPlaceOf(operation) }
    const owed = new Map<string, Debt>()
    for (const posting of operation.postings) {
      if (posting.accountKind !== 'liability' || posting.memberId === null) continue
      const { memberId, currency } = posting
      const key = `${memberId}/${currency}`
      const sum = owed.get(key) ?? { ...at, memberId, currency, amount: 0n }
      sum.amount -= posting.amount
      owed.set(key, sum)
    }
    for (const sum of owed.values()) {
      let reimbursement: Reimbursement | null = null
      if (sum.amount > 0n) {
        if (operation.intakeItemId !== null) debts.set(operation.intakeItemId, sum)
      } else if (sum.amount < 0n) {
        reimbursement = {
          ...sum,
          amount: -sum.amount,
          settlesItemId: operation.settlesItemId,
          operationId: operation.operationId,
          itemId: operation.intakeItemId,
        }
        reimbursements.push(reimbursement)
      }
      moves.push({ ...sum, reimbursement })
    }
  }
  for (const item of state.waiting) {
    const { itemId, settlesItemId, memberId, currency, amount, occurredOn } = item
    const at = { occurredOn, place: Number.MAX_SAFE_INTEGER }
    const reimbursement: Reimbursement = {
      ...at,
      memberId,
      currency,
      amount,
      settlesItemId,
      operationId: null,
      itemId,
    }
    reimbursements.push(reimbursement)
    moves.push({ ...at, memberId, currency, amount: -amount, reimbursement })
  }
  return { debts, reimbursements, moves }
}

/** The conditions on the debt a reimbursement names, each judged alone. */
function conditions(reimbursement: Reimbursement, debt: Debt | undefined): boolean[] {
  if (debt === undefined) return [false, false, false, false, false]
  return [
    true,
    isBefore(debt, reimbursement),
    debt.memberId === reimbursement.memberId,
    debt.currency === reimbursement.currency,
    debt.amount === reimbursement.amount,
  ]
}

function debtBreach(before: LedgerState, after: LedgerState): LedgerBreach | null {
  const was = debtFacts(before)
  const is = debtFacts(after)
  const breachOf = ({ operationId, itemId }: Reimbursement): LedgerBreach => ({
    line: 'debts',
    operationId,
    itemId,
  })

  // No act touches a reimbursement, so the same ones stand on both sides.
  for (const reimbursement of is.reimbursements) {
    if (reimbursement.settlesItemId === null) continue
    const held = conditions(reimbursement, was.debts.get(reimbursement.settlesItemId))
    const holds = conditions(reimbursement, is.debts.get(reimbursement.settlesItemId))
    if (held.some((condition, index) => condition && !holds[index])) return breachOf(reimbursement)
  }

  // A debt does not get smaller than what has been repaid of it, nor smaller still.
  for (const [itemId, debt] of is.debts) {
    const naming = is.reimbursements.filter(
      (one) =>
        one.settlesItemId === itemId && one.operationId !== null && one.currency === debt.currency,
    )
    const repaid = naming.reduce((sum, one) => sum + one.amount, 0n)
    const had = was.debts.get(itemId)
    if (had === undefined || had.currency !== debt.currency) continue
    if (debt.amount < repaid && debt.amount < had.amount) return breachOf(naming[0])
  }

  // A reimbursement that names no debt is covered by what the member is owed at the time.
  const pairs = new Map(
    is.reimbursements
      .filter(({ settlesItemId }) => settlesItemId === null)
      .map((one) => [`${one.memberId}/${one.currency}`, one]),
  )
  for (const { memberId, currency } of pairs.values()) {
    const mine = (one: Debt) => one.memberId === memberId && one.currency === currency
    const moved = [...was.moves.filter(mine), ...is.moves.filter(mine)].sort((a, b) =>
      isBefore(a, b) ? -1 : isBefore(b, a) ? 1 : 0,
    )
    const owedAt = (moves: readonly Debt[], at: Place) =>
      moves.reduce((sum, one) => (mine(one) && !isBefore(at, one) ? sum + one.amount : sum), 0n)
    const short = moved.find((at) => {
      const now = owedAt(is.moves, at)
      return now < 0n && now < owedAt(was.moves, at)
    })
    if (short === undefined) continue
    const uncovered = is.reimbursements.filter(mine)
    return breachOf(
      uncovered.find((one) => !isBefore(one, short)) ?? uncovered[uncovered.length - 1],
    )
  }
  return null
}

// ── exchange results ─────────────────────────────────────────────────────────

/** What each operation's exchange would earn over the operations that stand before it. */
function exchangeResults(operations: readonly BudgetOperationFact[]): Map<number, bigint[]> {
  const holdings = new FxHoldings()
  const results = new Map<number, bigint[]>()
  for (const operation of activeOperations(operations)) {
    const steps = [...operation.steps]
      .sort((a, b) => a.stepNo - b.stepNo)
      .map(({ stepNo, fromCurrency, toCurrency }) => {
        const net = (currency: string) =>
          operation.postings
            .filter(
              (posting) =>
                posting.accountKind === 'conversion' &&
                posting.conversionStepNo === stepNo &&
                posting.currency === currency,
            )
            .reduce((sum, posting) => sum + posting.amount, 0n)
        return {
          fromCurrency,
          toCurrency,
          fromAmount: net(fromCurrency),
          toAmount: -net(toCurrency),
        }
      })
    if (steps.length === 0) continue
    // An operation's own steps do not price each other: its results are posted first.
    results.set(
      operation.operationId,
      steps.map((step) => holdings.resultOf(step)),
    )
    for (const step of steps) holdings.apply(step)
  }
  return results
}

function exchangeBreach(
  before: LedgerState,
  after: LedgerState,
  act: LedgerAct,
): LedgerBreach | null {
  const was = exchangeResults(before.operations)
  const is = exchangeResults(after.operations)
  const ordered = [...after.operations].sort(compareDayPlaces)
  for (const { operationId } of ordered) {
    if (operationId === act.operationId || operationId === act.replacementId) continue
    const held = was.get(operationId)
    const now = is.get(operationId)
    if (held === undefined || now === undefined) continue
    if (held.some((result, index) => result !== now[index])) {
      return { line: 'exchange-results', operationId }
    }
  }
  return null
}

// ── archived accounts ────────────────────────────────────────────────────────

function archivedBreach(before: LedgerState, after: LedgerState): LedgerBreach | null {
  const balances = (state: LedgerState) => {
    const sums = new Map<number, bigint>()
    for (const { postings } of state.operations) {
      for (const { accountId, amount } of postings) {
        sums.set(accountId, (sums.get(accountId) ?? 0n) + amount)
      }
    }
    return sums
  }
  const was = balances(before)
  const is = balances(after)
  const moved = after.archivedAccounts.find(({ id }) => (was.get(id) ?? 0n) !== (is.get(id) ?? 0n))
  return moved === undefined
    ? null
    : { line: 'archived-accounts', accountId: moved.id, name: moved.name }
}
