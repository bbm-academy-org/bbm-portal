/**
 * A rouble value, or the reason there is none — spec 736 EARS-912/920, PURE: how
 * the sums the database answers become what a cell, a group or a total shows.
 */
import type { RegisterKind } from './address'
import type { RegisterValuation } from './valuation'

/** Why a value or a sum is «—». */
export type RegisterWithheld =
  /** The dashboard does not know what the money cost, or has no rate for a day. */
  | { reason: 'unknown'; currencies: string[]; noRateOn: string[] }
  /** The operation is dated ahead. */
  | { reason: 'ahead' }
  /** A transfer, an exchange or a reimbursement has no value of its own. */
  | { reason: 'no-own-value' }
  /** One of a fully reversed pair: the dashboard leaves it out. */
  | { reason: 'reversed' }
  /** The replay failed; rows and own-currency totals stand. */
  | { reason: 'unavailable' }

export type RegisterSum =
  /** `provisional` — «предварительно»; `cbr` — «по курсу ЦБ». */
  | { status: 'known'; amount: bigint; provisional: boolean; cbr: boolean }
  | ({ status: 'withheld'; provisional: boolean } & RegisterWithheld)

/** `own` — the amount is in roubles already, so the cell stays empty. */
export type RegisterCell = RegisterSum | { status: 'own' }

/** One sum as the statement answers it: the known part, how many are unknown and why, the marks. */
export type SumBody = {
  a: string
  u: number
  v: boolean
  b: boolean
  w: string[][]
  d: string[][]
}
export type SumBodies = Record<string, SumBody>

const withheld = (why: RegisterWithheld): RegisterSum => ({
  status: 'withheld',
  provisional: false,
  ...why,
})

/**
 * EARS-920 — a sum with one unknown part is withheld whole; a posting the replay
 * does not model withholds every sum, though one row may still be known
 * (`single`), as on the dashboard.
 */
export function sumOf(
  body: SumBody | undefined,
  valuation: Pick<RegisterValuation, 'opaque'> | null,
  single = false,
): RegisterSum {
  if (valuation === null) return withheld({ reason: 'unavailable' })
  const entry = body ?? { a: '0', u: 0, v: false, b: false, w: [], d: [] }
  const opaque = single ? [] : valuation.opaque
  if (entry.u > 0 || opaque.length > 0) {
    return {
      status: 'withheld',
      provisional: entry.v,
      reason: 'unknown',
      currencies: [...new Set([...entry.w.flat(), ...opaque])].sort(),
      noRateOn: [...new Set(entry.d.flat())].sort(),
    }
  }
  return { status: 'known', amount: BigInt(entry.a), provisional: entry.v, cbr: entry.b }
}

export type Standing = { active: boolean; ahead: boolean }

function notCounted({ active, ahead }: Standing): RegisterSum | null {
  if (ahead) return withheld({ reason: 'ahead' })
  return active ? null : withheld({ reason: 'reversed' })
}

/** EARS-912/920 — the rouble cell of one operation. */
export function cellOf(
  kind: RegisterKind,
  inRoubles: boolean,
  standing: Standing,
  sums: SumBodies,
  valuation: RegisterValuation | null,
): RegisterCell {
  if (inRoubles) return { status: 'own' }
  if (kind === 'transfer' || kind === 'conversion' || kind === 'reimbursement') {
    return withheld({ reason: 'no-own-value' })
  }
  const slot = { expense: 'expenses', income: 'income', contribution: 'contributions' }[kind]
  return notCounted(standing) ?? sumOf(sums[slot], valuation, true)
}

/** The fee of an operation that is no expense itself («комиссия»); null where there is none. */
export function feeValueOf(
  row: { kind: RegisterKind; fee: object | null },
  standing: Standing,
  sums: SumBodies,
  valuation: RegisterValuation | null,
): RegisterSum | null {
  if (row.fee === null || row.kind === 'expense') return null
  return notCounted(standing) ?? sumOf(sums.expenses, valuation, true)
}
