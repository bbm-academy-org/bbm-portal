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
  /** Payments of requests and reimbursements: neither act is open to them (EARS-956). */
  requests: ReadonlySet<number>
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
  // The same rule as the one a single operation is judged by (`findOperationTarget`).
  const requests = await tx.execute(sql`
    select io.operation_id as id from core.finance_intake_operation io
      join core.finance_intake_item i on i.id = io.intake_item_id
     where i.source = 'request'
    union
    select p.operation_id from core.finance_posting p
      join core.finance_account a on a.id = p.account_id
     where a.kind = 'liability' and p.amount > 0`)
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
    requests: new Set((requests.rows as { id: number }[]).map(({ id }) => Number(id))),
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
      /** It spent money that was not there yet, and the act would lay that open again. */
      shortage: boolean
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
 * The way out of a refusal, found by going it: `first` are the operations to cancel, in an
 * order in which each cancelling passes. One cancelled on the way stays cancelled, so a
 * refusal must neither send anyone round nor stop them half-way.
 */
export type WayOut =
  /** Cancel these: before a correction, or with the one to be cancelled among them. */
  | { kind: 'open'; first: number[] }
  /** Cancel these, the one to be corrected among them, then enter them all by their dates. */
  | { kind: 'anew'; first: number[] }
  /**
   * It would take an operation of a request, which cannot be cancelled (EARS-956).
   * `without`: it stands in the way because this one's money pays for it, which another
   * exchange may do as well.
   */
  | { kind: 'request'; operationId: number; without: number | null }
  /**
   * Spends of money nobody had, later made good to the last cent, hold each other:
   * cancelling any of them leaves another uncovered.
   */
  | { kind: 'circle' }
type Blocked = Extract<WayOut, { kind: 'request' | 'circle' }>

export function wayOut(before: LedgerState, after: LedgerState, act: LedgerAct): WayOut {
  const { operationId, replacementId } = act
  const replacement = after.operations.find((one) => one.operationId === replacementId) ?? null
  const first = toCancel(before, operationId, replacement, replacement !== null)
  if (Array.isArray(first)) return { kind: 'open', first }
  // Cancelled instead of corrected, it is one more to be entered at its new date.
  const anew = replacement === null ? first : toCancel(before, operationId, replacement, false)
  if (Array.isArray(anew)) return { kind: 'anew', first: anew }
  const breach = refusalOf(before, after, act)
  return (breach && search(before, act, replacement, breach)) ?? first
}

const pairsOf = ({ steps }: BudgetOperationFact) =>
  steps.map(({ fromCurrency, toCurrency }) => [fromCurrency, toCurrency].sort().join('/'))
/** An exchange is not accepted while one of its pair with a later date stands (EARS-930). */
const keepsOut = (standing: BudgetOperationFact, entered: BudgetOperationFact) =>
  standing.occurredOn > entered.occurredOn &&
  pairsOf(standing).some((pair) => pairsOf(entered).includes(pair))

/**
 * What a breach asks to be cancelled, the last first: the operation it names and, for an
 * exchange result, those that would keep that one from being entered again. The operation
 * of the act itself is not among them.
 */
function inTheWay(
  state: LedgerState,
  breach: Extract<LedgerBreach, { line: 'cost' | 'exchange-results' }>,
  operationId: number,
): number[] {
  const standing = activeOperations(state.operations)
  const named = standing.find((one) => one.operationId === breach.operationId)
  if (named === undefined) return []
  return standing
    .filter(
      (one) =>
        one === named ||
        (breach.line === 'exchange-results' &&
          one.operationId !== operationId &&
          keepsOut(one, named)),
    )
    .map((one) => one.operationId)
    .reverse()
}

/**
 * The operations to cancel, in an order in which each passes; or what stops it. The act
 * is to correct `operationId` once they are gone (`corrects`), or to cancel it as one of
 * them. `replacement`: what will stand in its place, corrected or entered anew.
 */
function toCancel(
  before: LedgerState,
  operationId: number,
  replacement: BudgetOperationFact | null,
  corrects: boolean,
): number[] | Blocked {
  const done: number[] = []
  /** Still to go; one joins when the ledger does not let another go without it. */
  const wanted = new Set<number>(corrects ? [] : [operationId])
  let left = before
  const without = (id: number): LedgerState => ({
    ...left,
    operations: left.operations.filter((one) => one.operationId !== id),
  })
  /** Adds what is new; what cannot go at all, or that there is nothing new, comes back. */
  const want = (ids: readonly number[], payer: number | null): Blocked | null => {
    const request = ids.find((id) => left.requests.has(id))
    if (request !== undefined) return { kind: 'request', operationId: request, without: payer }
    const fresh = ids.filter((id) => !wanted.has(id))
    if (fresh.length === 0 || (corrects && fresh.includes(operationId))) return { kind: 'circle' }
    for (const id of fresh) wanted.add(id)
    return null
  }

  for (;;) {
    if (wanted.size > 0) {
      const latestFirst = activeOperations(left.operations)
        .map((one) => one.operationId)
        .filter((id) => wanted.has(id))
        .reverse()
      const refusals: { id: number; breach: Asking }[] = []
      const passes = latestFirst.find((id) => {
        const breach = refusalOf(left, without(id), { operationId: id, replacementId: null })
        if (breach !== null) refusals.push({ id, breach })
        return breach === null
      })
      if (passes !== undefined) {
        left = without(passes)
        wanted.delete(passes)
        done.push(passes)
        continue
      }
      let stopped: Blocked | null = null
      for (const { id, breach } of refusals) {
        const refused = want(inTheWay(left, breach, id), breach.line === 'cost' ? id : null)
        if (refused === null) {
          stopped = null
          break
        }
        // A request says more than a circle does.
        if (stopped === null || refused.kind === 'request') stopped = refused
      }
      if (stopped !== null) return stopped
      continue
    }

    let standing = left.operations
    if (corrects && replacement !== null) {
      standing = [...without(operationId).operations, replacement]
      const breach = refusalOf(
        left,
        { ...left, operations: standing },
        {
          operationId,
          replacementId: replacement.operationId,
        },
      )
      // Its own cost is asked of another place in the ledger: it is entered anew instead.
      if (breach?.line === 'cost' && breach.cause === 'own') return { kind: 'circle' }
      if (breach !== null) {
        const payer = breach.line === 'cost' ? operationId : null
        const refused = want(inTheWay(left, breach, operationId), payer)
        if (refused !== null) return refused
        continue
      }
    }
    const again = before.operations.filter(
      (one) => done.includes(one.operationId) && one.operationId !== operationId,
    )
    if (!corrects && replacement !== null) again.push(replacement)
    const later = activeOperations(standing)
      .filter((one) => again.some((gone) => keepsOut(one, gone)))
      .map((one) => one.operationId)
      .reverse()
    if (later.length === 0) return done
    // The corrected operation cannot go for the sake of its own correction.
    if (corrects && replacement !== null && later.includes(replacement.operationId)) {
      return { kind: 'circle' }
    }
    const refused = want(later, null)
    if (refused !== null) return refused
  }
}

/**
 * How far the search goes: each cancelling tried reads the ledger again while it is locked.
 * A hundred operations are searched through; of a thousand, the nearest ways only.
 */
const SEARCH_LIMIT = 600
const SEARCH_READS = 60_000

/**
 * The shortest way out there is, whatever the refusals name: money spent before it came can
 * make a cancelling pass only after one that nobody asked for. Null where no order leads
 * anywhere, or none was found within the limit.
 */
function search(
  before: LedgerState,
  { operationId, replacementId }: LedgerAct,
  replacement: BudgetOperationFact | null,
  breach: Asking,
): Extract<WayOut, { kind: 'open' | 'anew' }> | null {
  const facts = activeOperations(before.operations)
  const moved = (one: BudgetOperationFact) => one.postings.map(({ currency }) => currency)
  const concerned = new Set(
    facts
      .filter((one) => one.operationId === operationId || one.operationId === breach.operationId)
      .flatMap(moved),
  )
  if (concerned.size > 1) for (const { currency } of before.budgets) concerned.delete(currency)
  const may = facts
    .filter((one) => !before.requests.has(one.operationId))
    .filter((one) => one.operationId === operationId || moved(one).some((it) => concerned.has(it)))
    .map((one) => one.operationId)
    .reverse()
  const seen = new Set<string>()
  const queue: { state: LedgerState; first: number[] }[] = [{ state: before, first: [] }]
  const limit = Math.min(SEARCH_LIMIT, Math.floor(SEARCH_READS / before.operations.length))
  let tried = 0
  for (const { state, first } of queue) {
    const kept = state.operations.filter((one) => one.operationId !== operationId)
    const gone = before.operations.filter(
      (one) => first.includes(one.operationId) && one.operationId !== operationId,
    )
    const enters = (again: readonly BudgetOperationFact[], standing: BudgetOperationFact[]) =>
      !activeOperations(standing).some((one) => again.some((other) => keepsOut(one, other)))
    if (first.includes(operationId)) {
      if (replacement === null && enters(gone, kept)) return { kind: 'open', first }
      if (replacement !== null && enters([...gone, replacement], kept))
        return { kind: 'anew', first }
    } else if (replacement !== null) {
      const standing = [...kept, replacement]
      const act = { operationId, replacementId }
      const passes = refusalOf(state, { ...state, operations: standing }, act) === null
      if (passes && enters(gone, standing)) return { kind: 'open', first }
    }
    for (const id of may) {
      if (first.includes(id)) continue
      const key = [...first, id].sort((one, other) => one - other).join()
      if (seen.has(key)) continue
      if (tried === limit) return null
      tried += 1
      const operations = state.operations.filter((one) => one.operationId !== id)
      const next = { ...state, operations }
      if (refusalOf(state, next, { operationId: id, replacementId: null }) !== null) continue
      seen.add(key)
      queue.push({ state: next, first: [...first, id] })
    }
  }
  return null
}

type Asking = Extract<LedgerBreach, { line: 'cost' | 'exchange-results' }>
/** Debts and archived accounts name ways out of their own, and are not followed here. */
function refusalOf(before: LedgerState, after: LedgerState, act: LedgerAct): Asking | null {
  const breach = findBreach(before, after, act)
  return breach?.line === 'cost' || breach?.line === 'exchange-results' ? breach : null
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
      const breachOf = (
        { operationId, currencies }: Omit<Gap, 'kind'>,
        shortage: boolean,
      ): LedgerBreach => ({
        line: 'cost',
        cause: operationId === act.replacementId ? 'own' : 'later',
        operationId,
        currencies,
        shortage,
      })

      // An operation loses what was known of it: the cost of its money, or one of the
      // values it gives the budget.
      const unknownBefore = new Set(gapsOf(was).map(keyOf))
      const lost = gapsOf(is).find((gap) => {
        const operationId = wasNumbered(gap.operationId)
        return operationId !== null && !unknownBefore.has(keyOf({ ...gap, operationId }))
      })
      if (lost !== undefined) return breachOf(lost, false)

      // «Cash at cost» alone may lose its value with no operation losing any. Where the
      // act corrects or cancels foreign income or a foreign contribution itself, that is
      // the state before the money was used. Otherwise nobody may be left having spent
      // money that is not there: that operation has to be put right first.
      if (was.cashAtCost.status === 'withheld' || is.cashAtCost.status === 'known') continue
      if (isForeignInflow(before, act.operationId, currency)) continue
      const short = is.openShortages.find(({ operationId }) => wasNumbered(operationId) !== null)
      if (short !== undefined) {
        const old = wasShort(before, currency, wasNumbered(short.operationId) as number)
        return breachOf({ ...short, currencies: [short.currency] }, old)
      }
    }
  }
  return null
}

/** Whether the operation, as it was recorded, spent more than its account held at its place. */
function wasShort(before: LedgerState, currency: string, operationId: number): boolean {
  const standing = activeOperations(before.operations)
  const at = standing.findIndex((one) => one.operationId === operationId)
  const upToIt = { ...before, operations: standing.slice(0, at + 1) }
  return readingOf(upToIt, currency, END_OF_LEDGER).openShortages.some(
    (one) => one.operationId === operationId,
  )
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

function readingOf(state: LedgerState, currency: string, asOf: string): Reading {
  const budget = state.budgets.find((one) => one.currency === currency)
  if (budget === undefined) throw new Error(`No budget in ${currency} on both sides of the act.`)
  return replayBudget({
    budget: { currency, limitAmount: 0n, startsOn: START_OF_LEDGER },
    operations: state.operations,
    provisionalValue: budget.provisionalValue,
    asOf,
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
