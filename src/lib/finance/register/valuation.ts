/**
 * What each operation is worth in the register — spec 736 EARS-912/913.
 *
 * The values are the budget dashboard's own: ONE run of its replay
 * (`../budget/reading.ts`), started from the beginning of the ledger so that
 * operations before the budget's start, and a ledger with no budget, are valued
 * by the same calculation. Nothing is stored in the database.
 *
 * The run is kept in this process's memory and reused only while the FINGERPRINT
 * of everything it read is unchanged. The fingerprint is computed by the database
 * from the rows themselves, on every request and inside the snapshot the page is
 * read from, so a change made by any process — another server, a migration, the
 * rate sync — is seen at once. A counter or a newest id would not do: two
 * transactions may commit in the opposite order to the ids they took.
 */
import { sql } from 'drizzle-orm'

import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { getLiveBudget } from '../budget/budgets'
import { budgetItemIn } from '../budget/dashboard'
import type { BudgetDisplayCandidate } from '../budget/display-currency'
import { budgetDisplayReadingOf, budgetReadingDay } from '../budget/reading'
import type { BudgetFigure } from '../budget/replay'
import type { FinanceActor } from '../core/actor'

export type RegisterValuation = {
  fingerprint: string
  /** The Moscow day the replay read the ledger as of. */
  today: string
  /** The live budget's start: figure mode opens the dashboard's window; null without a budget. */
  startsOn: string | null
  /** Currencies of postings the replay does not model: every rouble sum is withheld (EARS-920). */
  opaque: string[]
  candidates: BudgetDisplayCandidate[]
  /** The currency the dashboard shows when the address names none. */
  defaultCurrency: string
  /** The values in one currency, as the JSON array the register's query joins. */
  valuesIn: (currency: string) => string
}

/**
 * One value: operation, expense posting (null for the rest), kind, minor units as
 * text (null = withheld), provisional, at the Bank of Russia rate, and why withheld.
 * `p` is the part of a member's debt still owed (EARS-909 «provisional»).
 */
type ValueEntry = {
  o: number
  p: number | null
  k: 'e' | 'x' | 'i' | 'c' | 'p'
  a: string | null
  v: boolean
  b: boolean
  w: string[]
  d: string[]
}

const KIND = { expense: 'e', exchangeResult: 'x', income: 'i', contribution: 'c' } as const

/**
 * The tables the replay reads, each by the column that names a row. `xmin` is the
 * transaction that wrote the row as it stands, so a row added, changed or deleted
 * by anyone, whichever commits first, changes the hash of its table. Hashing the
 * rows' content instead costs three times as much and finds nothing more.
 */
const FINGERPRINTED = [
  ['finance_operation', 'id'],
  ['finance_posting', 'id'],
  ['finance_conversion_step', 'id'],
  ['finance_account', 'id'],
  ['finance_intake_item', 'id', 'where operation_id is not null'],
  ['finance_intake_operation', 'id'],
  ['finance_budget', 'id'],
  ['finance_fx_rate', 'id'],
  ['finance_currency', 'hashtext(code)'],
] as const

/** What the ledger, the budget, the rates and the precisions are in this snapshot. */
export async function valuationFingerprint(tx: PlatformTx): Promise<string> {
  const parts = FINGERPRINTED.map(([table, key, only = '']) =>
    sql.raw(
      `(select count(*) || ':' || coalesce(bit_xor(hashint8extended((${key}::bigint << 32) | xmin::text::bigint, 0)), 0)
          from core.${table} ${only})`,
    ),
  )
  const result = await tx.execute(
    sql`select concat_ws('|', ${sql.join(parts, sql`, `)}) as fingerprint`,
  )
  return String((result.rows[0] as { fingerprint: string }).fingerprint)
}

const START_OF_LEDGER = '0001-01-01'
const ATTEMPTS = 3

async function load(actor: FinanceActor): Promise<RegisterValuation> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const before = await platformReadTransaction(valuationFingerprint)
    const budget = await getLiveBudget(actor)
    const loaded = await budgetDisplayReadingOf(
      {
        currency: budget?.currency ?? 'RUB',
        limitAmount: budget?.limitAmount ?? 0n,
        startsOn: START_OF_LEDGER,
      },
      null,
    )
    // The reading takes several statements; a write between them would tear it.
    if ((await platformReadTransaction(valuationFingerprint)) !== before) continue

    const { reading, display, fallbackIn } = loaded
    const texts = new Map<string, string>()
    const valuesIn = (currency: string): string => {
      const held = texts.get(currency)
      if (held !== undefined) return held
      const shown = { ...display, currency, fallback: fallbackIn(currency) }
      const inCurrency = (item: Parameters<typeof budgetItemIn>[0]): BudgetFigure =>
        currency === reading.currency ? item.value : budgetItemIn(item, shown)
      const entry = (
        o: number,
        p: number | null,
        k: ValueEntry['k'],
        v: boolean,
        value: BudgetFigure,
      ): ValueEntry =>
        value.status === 'known'
          ? { o, p, k, a: String(value.amount), v, b: (value.cbr?.items ?? 0) > 0, w: [], d: [] }
          : { o, p, k, a: null, v, b: false, w: value.currencies, d: value.noRateOn ?? [] }
      const entries = [
        ...reading.items.map((item) =>
          entry(
            item.operationId,
            item.kind === 'expense' ? item.postingId : null,
            KIND[item.kind],
            item.provisional,
            inCurrency(item),
          ),
        ),
        ...reading.owedParts
          .filter((owed) => owed.provisional)
          .map((owed) => entry(owed.operationId, null, 'p', true, inCurrency(owed))),
      ]
      const text = JSON.stringify(entries)
      texts.set(currency, text)
      return text
    }
    return {
      fingerprint: before,
      today: loaded.today,
      startsOn: budget?.startsOn ?? null,
      opaque: reading.opaque,
      candidates: loaded.candidates,
      defaultCurrency: display.currency,
      valuesIn,
    }
  }
  throw new Error('The ledger kept changing while the register was valuing it.')
}

let held: RegisterValuation | null = null
let loading: { key: string; promise: Promise<RegisterValuation> } | null = null

/** The valuation kept in memory, if it is still the one of this fingerprint and day. */
export function heldValuation(fingerprint: string, today: string): RegisterValuation | null {
  return held !== null && held.fingerprint === fingerprint && held.today === today ? held : null
}

/** Run the replay once for everyone asking for the same fingerprint; a failure is not kept. */
export async function refreshValuation(
  actor: FinanceActor,
  fingerprint: string,
): Promise<RegisterValuation> {
  const key = `${fingerprint}@${budgetReadingDay()}`
  if (loading?.key !== key) {
    const promise = load(actor)
    const mine = { key, promise }
    loading = mine
    const done = () => {
      if (loading === mine) loading = null
    }
    promise.then(done, done)
  }
  const valuation = await loading!.promise
  held = valuation
  return valuation
}
