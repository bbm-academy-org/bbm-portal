/**
 * The budget reading — spec 338 §D EARS-340…345 as a module query (issue #593).
 *
 * Loads every operation BBM has with its steps and postings, the intake item
 * each operation posted (and the `settles_item` link of spec 339 EARS-528), and
 * the fund's live budget, then hands them to the PURE replay in `./replay.ts`.
 * Nothing is stored: every figure is a read model (EARS-344), and it is read in
 * the budget's currency whatever the reporting currency (decision 13 does not
 * apply).
 *
 * This file is the ONE ledger-side reader of the Bank of Russia rate store
 * (spec 339 EARS-553, narrowed by spec 338 EARS-340 item 3): it builds the
 * provisional value of a member's open foreign-currency debt — the EARS-552
 * lookup, the EARS-551 rule for USD-pegged stablecoins, through RUB — and
 * injects it into the replay as a function. No rate reaches the replay any
 * other way, and no stored amount is computed from one. Spec 584 EARS-733 item 4 adds
 * one more reading of the store here: the approved and not yet posted expense
 * items, valued in `B` as the payment queue values them (EARS-550). The EARS-553 isolation
 * test allowlists this path and nothing else under `src/lib/finance/budget/`.
 *
 * Reading is open to every platform member (EARS-339, spec 339 EARS-530).
 */
import { sql } from 'drizzle-orm'

import { getPlatformDb, type PlatformDb } from '@/lib/platform/db/client'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { assertFinancePlatformMember, type FinanceActor } from '../core/actor'
import { dayPlaceSql } from '../day-order'
import { displayRateBasis } from '../fx/display-rate'
import { addExact, marketQuoteCurrency, pickMarketRate } from '../fx/market'
import {
  convertAtRubRates,
  moscowToday,
  pickRateOn,
  roundExact,
  type ExactAmount,
  type FxRate,
} from '../fx/rates'
import { latestRateDate, rateSeries } from '../fx/store'
import { getLiveBudget } from './budgets'
import type { BudgetDisplayInput } from './dashboard'
import {
  budgetDisplayCandidates,
  budgetDisplayPrecisions,
  operationSteps,
  parseBudgetDisplayCurrency,
  type BudgetDisplayCandidate,
} from './display-currency'
import { addFigures } from './figures'
import {
  replayBudget,
  type BudgetFigure,
  type BudgetOperationFact,
  type BudgetReading,
  type ProvisionalValuer,
} from './replay'

/** The fund's budget reading, or null while no live budget is recorded. */
export async function getBudgetReading(actor: FinanceActor): Promise<BudgetReading | null> {
  assertFinancePlatformMember(actor)
  const budget = await getLiveBudget(actor)
  if (budget === null) return null
  const operations = await budgetOperationFacts()
  const provisionalValue = await provisionalValuer(budget.currency, operations)
  return replayBudget({
    budget: {
      currency: budget.currency,
      limitAmount: budget.limitAmount,
      startsOn: budget.startsOn,
    },
    operations,
    provisionalValue,
    asOf: moscowToday(),
  })
}

/**
 * Where a reading asks. Inside a caller's transaction there is one connection, and it
 * takes one query at a time: whatever may be given one never asks in parallel.
 */
type ReadingDb = Pick<PlatformDb, 'select' | 'execute'>

export async function budgetOperationFacts(
  db: ReadingDb = getPlatformDb(),
): Promise<BudgetOperationFact[]> {
  const operationResult = await db.execute(sql`
      select o.id, o.occurred_on, o.reverses, o.day_order_of,
             i.id as intake_item_id, i.settles_item_id
        from core.finance_operation o
        left join core.finance_intake_operation io on io.operation_id = o.id
        left join core.finance_intake_item i on i.id = io.intake_item_id
       order by o.occurred_on, ${dayPlaceSql('o')}, o.id
    `)
  const stepResult = await db.execute(sql`
      select operation_id, step_no, from_currency, to_currency
        from core.finance_conversion_step
       order by operation_id, step_no
    `)
  const postingResult = await db.execute(sql`
      select p.id, p.operation_id, p.account_id, a.kind as account_kind, a.is_system,
             p.currency, p.amount::text as amount, p.project_id, p.member_id, p.category_id,
             cs.step_no as conversion_step_no
        from core.finance_posting p
        join core.finance_account a on a.id = p.account_id
        left join core.finance_conversion_step cs on cs.id = p.conversion_step_id
       order by p.operation_id, p.id
    `)

  const nullableNumber = (value: unknown) => (value === null ? null : Number(value))
  const operations = new Map<number, BudgetOperationFact>()
  for (const row of operationResult.rows as Record<string, unknown>[]) {
    const operationId = Number(row.id)
    operations.set(operationId, {
      operationId,
      occurredOn: String(row.occurred_on).slice(0, 10),
      reverses: nullableNumber(row.reverses),
      dayOrderOf: nullableNumber(row.day_order_of),
      intakeItemId: nullableNumber(row.intake_item_id),
      settlesItemId: nullableNumber(row.settles_item_id),
      steps: [],
      postings: [],
    })
  }
  for (const row of stepResult.rows as Record<string, unknown>[]) {
    operations.get(Number(row.operation_id))?.steps.push({
      stepNo: Number(row.step_no),
      fromCurrency: String(row.from_currency),
      toCurrency: String(row.to_currency),
    })
  }
  for (const row of postingResult.rows as Record<string, unknown>[]) {
    operations.get(Number(row.operation_id))?.postings.push({
      postingId: Number(row.id),
      accountId: Number(row.account_id),
      accountKind: String(row.account_kind),
      isSystem: Boolean(row.is_system),
      currency: String(row.currency),
      amount: BigInt(String(row.amount)),
      projectId: nullableNumber(row.project_id),
      memberId: nullableNumber(row.member_id),
      categoryId: nullableNumber(row.category_id),
      conversionStepNo: nullableNumber(row.conversion_step_no),
    })
  }
  return [...operations.values()]
}

/** The day every reading is as of (spec 584 EARS-715): today in Moscow. */
export const budgetReadingDay = (): string => moscowToday()

/**
 * EARS-340 item 3 — `quantity` of `currency` at the Bank of Russia rate of the
 * day (the latest stored quote on or before it, EARS-552; USDT/USDC at USD's,
 * EARS-551), converted through RUB into minor units of `B` and rounded once;
 * null where no quote or precision exists (item 7 withholds the figure).
 */
export async function provisionalValuer(
  B: string,
  operations: readonly BudgetOperationFact[],
  db: ReadingDb = getPlatformDb(),
): Promise<ProvisionalValuer> {
  const debtCurrencies = new Set<string>()
  let lastDay = '0000-01-01'
  for (const operation of operations) {
    if (operation.occurredOn > lastDay) lastDay = operation.occurredOn
    for (const posting of operation.postings) {
      if (posting.accountKind === 'liability' && posting.currency !== B) {
        debtCurrencies.add(posting.currency)
      }
    }
  }
  if (debtCurrencies.size === 0) return () => null

  const quoted = new Set([...debtCurrencies, B].map(marketQuoteCurrency))
  const series = await rateSeries([...quoted], '0001-01-01', lastDay, { db })
  const precisions = await currencyPrecisions([...debtCurrencies, B], db)
  return (currency, occurredOn, quantity) =>
    valueAt(series, precisions, currency, B, occurredOn, quantity)
}

function valueAt(
  series: readonly FxRate[],
  precisions: ReadonlyMap<string, number>,
  currency: string,
  B: string,
  occurredOn: string,
  quantity: bigint,
): bigint | null {
  const from = pickRateOn(series, marketQuoteCurrency(currency), occurredOn)
  const to = pickRateOn(series, marketQuoteCurrency(B), occurredOn)
  const precisionFrom = precisions.get(currency)
  const precisionTo = precisions.get(B)
  if (from === null || to === null || precisionFrom === undefined || precisionTo === undefined) {
    return null
  }
  return convertAtRubRates(quantity, from, to, precisionFrom, precisionTo).amount
}

async function currencyPrecisions(
  codes: readonly string[],
  db: ReadingDb,
): Promise<Map<string, number>> {
  const result = await db.execute(sql`
    select code, precision from core.finance_currency
     where code in (${sql.join(
       codes.map((code) => sql`${code}`),
       sql`, `,
     )})
  `)
  return new Map(
    (result.rows as { code: string; precision: number }[]).map((row) => [
      row.code,
      Number(row.precision),
    ]),
  )
}

// ── spec 584 §I — «одобрено к оплате» ───────────────────────────────────────

/** An approved and not yet posted `expense` item, as EARS-733 item 4 counts it. */
export type CommittedItem = {
  currency: string
  amount: bigint
  alreadyPaid: boolean
  occurredOn: string | null
}

type AttributedItem = CommittedItem & { projectId: number; categoryId: number | null }

async function committedItems(db: ReadingDb = getPlatformDb()): Promise<AttributedItem[]> {
  const result = await db.execute(sql`
    select i.currency, i.amount::text as amount, i.already_paid,
           i.occurred_on::text as occurred_on, i.project_id, p.category_id
      from core.finance_intake_item i
      left join core.finance_purpose p on p.id = i.purpose_id
     where i.kind = 'expense' and i.status = 'approved' and i.operation_id is null
     order by i.id
  `)
  return (result.rows as Record<string, unknown>[]).map((row) => ({
    currency: String(row.currency),
    amount: BigInt(String(row.amount)),
    alreadyPaid: Boolean(row.already_paid),
    occurredOn: row.occurred_on === null ? null : String(row.occurred_on).slice(0, 10),
    projectId: Number(row.project_id),
    categoryId: row.category_id === null ? null : Number(row.category_id),
  }))
}

/**
 * EARS-733 item 4 — the items in `B`, each at the rate the payment queue shows it
 * at (`displayRateBasis`), summed exactly and rounded once, as the queue's own
 * total is (spec 339 EARS-549). One item without a rate withholds the sum.
 */
export function committedToPay(
  items: readonly CommittedItem[],
  context: {
    B: string
    series: readonly FxRate[]
    precisions: ReadonlyMap<string, number>
    today: string
  },
): BudgetFigure {
  const { B, series, precisions, today } = context
  let sum: ExactAmount = { numerator: 0n, denominator: 1n }
  const missing = new Set<string>()
  for (const item of items) {
    const basis = displayRateBasis({ ...item, status: 'approved', posting: null }, B, today)
    if (basis.kind === 'same_currency') {
      sum = addExact(sum, { numerator: item.amount, denominator: 1n })
      continue
    }
    const date = basis.kind === 'cbr' ? basis.date : today
    const from = pickRateOn(series, marketQuoteCurrency(item.currency), date)
    const to = pickRateOn(series, marketQuoteCurrency(B), date)
    const precisionFrom = precisions.get(item.currency)
    const precisionTo = precisions.get(B)
    if (from === null || precisionFrom === undefined) missing.add(item.currency)
    if (to === null || precisionTo === undefined) missing.add(B)
    if (from === null || to === null || precisionFrom === undefined || precisionTo === undefined) {
      continue
    }
    sum = addExact(sum, convertAtRubRates(item.amount, from, to, precisionFrom, precisionTo).exact)
  }
  return missing.size > 0
    ? { status: 'withheld', currencies: [...missing].sort() }
    : { status: 'known', amount: roundExact(sum) }
}

// ── spec 584 §G — the dashboard's reporting currency ─────────────────────────

export type BudgetDisplayReading = {
  reading: BudgetReading
  /** EARS-733 item 4 — «одобрено к оплате», in `B`. */
  committed: BudgetFigure
  /** Moscow today — the date every rate rule of §G is applied to. */
  today: string
  /** EARS-721 — the switch's candidates, the chosen `D`, and what converts it. */
  candidates: BudgetDisplayCandidate[]
  display: BudgetDisplayInput
  /** `display.fallback` into any candidate, so one replay serves every currency (spec 736 EARS-913). */
  fallbackIn: (currency: string) => BudgetDisplayInput['fallback']
}

/**
 * Spec 584 §G — the budget reading with what its reporting currency needs: each
 * operation's steps with their recorded amounts (EARS-728), and the Bank of
 * Russia rates as two injected conversions — of an operation's date (EARS-729)
 * and the latest (EARS-722 item 2), both under EARS-558's rule (the stored
 * rate on the date or the nearest previous one at most 14 days older, USDT and
 * USDC as USD, through RUB). Display only: nothing here is stored (EARS-553 note).
 */
export async function getBudgetDisplayReading(
  actor: FinanceActor,
  requested: string | null | undefined,
): Promise<BudgetDisplayReading | null> {
  assertFinancePlatformMember(actor)
  const budget = await getLiveBudget(actor)
  if (budget === null) return null
  return budgetDisplayReadingOf(budget, requested)
}

/**
 * The same reading over a budget that is handed in. The operations register
 * (spec 736 EARS-912) values operations before the budget's start, and a ledger
 * with no live budget, by this one calculation.
 */
export async function budgetDisplayReadingOf(
  budget: { currency: string; limitAmount: bigint; startsOn: string },
  requested: string | null | undefined,
): Promise<BudgetDisplayReading> {
  const today = moscowToday()
  const B = budget.currency
  const [operations, toPay] = await Promise.all([budgetOperationFacts(), committedItems()])
  const [provisionalValue, series, registered, newest] = await Promise.all([
    provisionalValuer(B, operations),
    rateSeries(
      [
        ...new Set([
          'USD',
          'EUR',
          ...[B, ...toPay.map((i) => i.currency)].map(marketQuoteCurrency),
        ]),
      ],
      '0001-01-01',
      today,
    ),
    allCurrencyPrecisions(),
    latestRateDate(),
  ])
  const precisions = budgetDisplayPrecisions(registered)
  const reading = replayBudget({
    budget: { currency: B, limitAmount: budget.limitAmount, startsOn: budget.startsOn },
    operations,
    provisionalValue,
    asOf: today,
  })

  const operationStepsMap = new Map(operations.map((o) => [o.operationId, operationSteps(o)]))
  const onChains = new Set<string>()
  for (const item of reading.items) onChains.add(marketQuoteCurrency(item.currency))
  for (const operation of operations) {
    if (operation.occurredOn > today) continue
    for (const step of operationStepsMap.get(operation.operationId) ?? []) {
      onChains.add(marketQuoteCurrency(step.fromCurrency))
      onChains.add(marketQuoteCurrency(step.toCurrency))
    }
  }
  const rated = (D: string) =>
    (D === 'RUB' || series.some((rate) => rate.currency === marketQuoteCurrency(D))) &&
    (B === 'RUB' || series.some((rate) => rate.currency === marketQuoteCurrency(B)))
  const candidates = budgetDisplayCandidates(B, (D) => onChains.has(D) || rated(D))
  const D = parseBudgetDisplayCurrency(requested, candidates, B)

  const fallbackIn = (D: string) => (amountB: bigint, date: string) => {
    const from = pickMarketRate(series, B, date)
    const to = pickMarketRate(series, D, date)
    const precisionFrom = precisions.get(B)
    const precisionTo = precisions.get(D)
    if (from === null || to === null || precisionFrom === undefined || precisionTo === undefined) {
      return null
    }
    const rateDate = D === 'RUB' ? from.rateDate : to.rateDate
    return {
      amount: convertAtRubRates(amountB, from, to, precisionFrom, precisionTo).amount,
      rateDate,
    }
  }
  const at = fallbackIn(D)
  const latestProbe = at(0n, today)
  return {
    reading,
    committed: committedToPay(toPay, { B, series, precisions: registered, today }),
    today,
    candidates,
    display: {
      currency: D,
      operationSteps: operationStepsMap,
      precisions,
      fallback: at,
      latest:
        latestProbe === null
          ? null
          : {
              rateDate: latestProbe.rateDate,
              convert: (amountB) => at(amountB, today)?.amount ?? 0n,
            },
      newestRateOn: newest,
    },
    fallbackIn,
  }
}

async function allCurrencyPrecisions(
  db: ReadingDb = getPlatformDb(),
): Promise<Map<string, number>> {
  const result = await db.execute(sql`select code, precision from core.finance_currency`)
  return new Map(
    (result.rows as { code: string; precision: number }[]).map((row) => [
      row.code,
      Number(row.precision),
    ]),
  )
}

// ── spec 746 — spent and promised by article ────────────────────────────────

export type ArticleMoney = { spent: BudgetFigure; promised: BudgetFigure }

/**
 * EARS-1012 — what is spent on each article in the days of a budget, and what is
 * promised: the items of EARS-733 item 4, each article's own sum of them. Every one
 * of `articles` is in the answer; money without an article is under null. A null
 * `projectId` reads BBM as a whole. Read inside the caller's transaction, as of their day.
 */
export async function articleMoneyOf(
  budget: {
    currency: string
    startsOn: string
    endsOn: string
    projectId: number | null
    articles: readonly number[]
  },
  { db, today }: { db: PlatformTx; today: string },
): Promise<Map<number | null, ArticleMoney>> {
  const B = budget.currency
  const operations = await budgetOperationFacts(db)
  const toPay = await committedItems(db)
  const mine = (projectId: number | null) =>
    budget.projectId === null || projectId === budget.projectId
  const promised = toPay.filter((item) => mine(item.projectId))
  const provisionalValue = await provisionalValuer(B, operations, db)
  const series = await rateSeries(
    [...new Set([B, ...toPay.map((item) => item.currency)].map(marketQuoteCurrency))],
    '0001-01-01',
    today,
    { db },
  )
  const precisions = await allCurrencyPrecisions(db)
  const reading = replayBudget({
    budget: { currency: B, limitAmount: 0n, startsOn: budget.startsOn },
    operations,
    provisionalValue,
    asOf: today,
  })
  // EARS-720 — a posting the replay does not model withholds every figure.
  const nothing: BudgetFigure =
    reading.opaque.length === 0
      ? { status: 'known', amount: 0n }
      : { status: 'withheld', currencies: reading.opaque }
  const spent = new Map<number | null, BudgetFigure>(
    [null, ...budget.articles].map((id) => [id, nothing]),
  )
  for (const item of reading.items) {
    if (item.kind !== 'expense' || item.occurredOn > budget.endsOn || !mine(item.projectId))
      continue
    spent.set(item.categoryId, addFigures(spent.get(item.categoryId) ?? nothing, item.value))
  }
  return new Map(
    [...new Set([...spent.keys(), ...promised.map((item) => item.categoryId)])].map(
      (categoryId) => [
        categoryId,
        {
          spent: spent.get(categoryId) ?? nothing,
          promised: committedToPay(
            promised.filter((item) => item.categoryId === categoryId),
            { B, series, precisions, today },
          ),
        },
      ],
    ),
  )
}
