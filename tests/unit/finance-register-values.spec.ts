import { describe, expect, it } from 'vitest'

import type { RegisterValuation } from '@/lib/finance/register/valuation'
import { cellOf, feeValueOf, sumOf, type SumBody } from '@/lib/finance/register/values'

const body = (facts: Partial<SumBody> = {}): SumBody => ({
  a: '100',
  u: 0,
  v: false,
  b: false,
  w: [],
  d: [],
  ...facts,
})
const valuation = (opaque: string[] = []) => ({ opaque }) as unknown as RegisterValuation
const inForce = { active: true, ahead: false }
const unknown = body({ u: 1, w: [['USD'], ['THB', 'USD']], d: [['2026-03-05'], ['2026-03-01']] })

describe('a rouble sum, or the reason there is none (spec 736 EARS-912/920)', () => {
  it('EARS-912: a known sum keeps its marks and every digit', () => {
    expect(sumOf(body({ a: '9007199254740993', v: true, b: true }), valuation())).toEqual({
      status: 'known',
      amount: 9_007_199_254_740_993n,
      provisional: true,
      cbr: true,
    })
    expect(sumOf(undefined, valuation())).toMatchObject({ status: 'known', amount: 0n })
  })

  it('EARS-920: one unknown part withholds the whole sum and names each cause once', () => {
    expect(sumOf(unknown, valuation())).toEqual({
      status: 'withheld',
      provisional: false,
      reason: 'unknown',
      currencies: ['THB', 'USD'],
      noRateOn: ['2026-03-01', '2026-03-05'],
    })
  })

  it('EARS-920: money the replay does not model withholds a sum, an empty one too, but not a single row', () => {
    const opaque = valuation(['EUR'])
    for (const sum of [body(), undefined]) {
      expect(sumOf(sum, opaque)).toMatchObject({ reason: 'unknown', currencies: ['EUR'] })
    }
    expect(sumOf(body(), opaque, true)).toMatchObject({ status: 'known', amount: 100n })
    expect(cellOf('expense', false, inForce, { expenses: body() }, opaque)).toMatchObject({
      amount: 100n,
    })
  })

  it('EARS-913: without a replay a sum is unavailable, never zero', () => {
    expect(sumOf(body(), null)).toMatchObject({ status: 'withheld', reason: 'unavailable' })
    expect(sumOf(undefined, null)).toMatchObject({ status: 'withheld', reason: 'unavailable' })
  })
})

describe('the rouble cell of one operation', () => {
  const sums = {
    expenses: body({ a: '1' }),
    income: body({ a: '2' }),
    contributions: body({ a: '3' }),
  }

  it('EARS-912: is empty where the amount is in roubles, whatever else holds', () => {
    expect(cellOf('expense', true, { active: false, ahead: true }, {}, null)).toEqual({
      status: 'own',
    })
  })

  it('EARS-912: each kind shows its own sum', () => {
    expect(cellOf('expense', false, inForce, sums, valuation())).toMatchObject({ amount: 1n })
    expect(cellOf('income', false, inForce, sums, valuation())).toMatchObject({ amount: 2n })
    expect(cellOf('contribution', false, inForce, sums, valuation())).toMatchObject({ amount: 3n })
  })

  it('EARS-920: says why there is none: no value of its own, the date ahead, reversed', () => {
    for (const kind of ['transfer', 'conversion', 'reimbursement'] as const) {
      expect(cellOf(kind, false, inForce, sums, valuation())).toMatchObject({
        reason: 'no-own-value',
      })
    }
    const ahead = { active: false, ahead: true }
    expect(cellOf('expense', false, ahead, {}, valuation())).toMatchObject({ reason: 'ahead' })
    const reversed = { active: false, ahead: false }
    expect(cellOf('income', false, reversed, {}, valuation())).toMatchObject({ reason: 'reversed' })
  })

  it('EARS-912: the fee stands apart only on an operation that is no expense', () => {
    const fee = { currency: 'RUB', amount: 5n }
    const sum = { expenses: body({ a: '5' }) }
    expect(feeValueOf({ kind: 'transfer', fee }, inForce, sum, valuation())).toMatchObject({
      amount: 5n,
    })
    expect(feeValueOf({ kind: 'transfer', fee: null }, inForce, sum, valuation())).toBeNull()
    expect(feeValueOf({ kind: 'expense', fee }, inForce, sum, valuation())).toBeNull()
    expect(
      feeValueOf({ kind: 'transfer', fee }, { active: false, ahead: true }, {}, valuation()),
    ).toMatchObject({ reason: 'ahead' })
  })
})
