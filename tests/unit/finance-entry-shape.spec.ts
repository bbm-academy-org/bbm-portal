import { describe, expect, it } from 'vitest'

import {
  FIELDS_OF_KIND,
  shapeFaults,
  type GivenValues,
  type OperationField,
} from '@/lib/finance/intake/entry-shape'

/**
 * What an operation lacks, told all at once — spec 736 EARS-922, 931 (issue #389). The
 * module refuses by the first of these, so a form that asks before it sends says the same.
 */
const EMPTY = Object.fromEntries(
  [...new Set(Object.values(FIELDS_OF_KIND).flat())].map((field) => [field, null]),
) as GivenValues
const given = (patch: Partial<GivenValues>): GivenValues => ({ ...EMPTY, ...patch })
const fields = (kind: Parameters<typeof shapeFaults>[0], values: GivenValues): OperationField[] =>
  shapeFaults(kind, values).map(({ field }) => field)

describe('the shape of an operation', () => {
  it('EARS-931: every empty field is named at once, each once', () => {
    const filled = given({ occurredOn: '2026-06-01', currency: 'RUB' })
    expect(fields('expense', filled)).toEqual(['amount', 'accountId', 'purposeId', 'projectId'])
    expect(fields('income', filled)).toEqual(['amount', 'accountId', 'projectId'])
    expect(fields('transfer', filled)).toEqual(['amount', 'accountId', 'counterAccountId'])
    expect(fields('conversion', filled)).toEqual([
      'amount',
      'accountId',
      'counterAccountId',
      'paidAmount',
    ])
    expect(fields('contribution', filled)).toEqual(['amount', 'accountId', 'memberId'])
    expect(fields('contribution', given({}))).toEqual([
      'amount',
      'currency',
      'occurredOn',
      'accountId',
      'memberId',
    ])
  })

  it('EARS-922: a whole operation has no fault, and each wrong value names its own field', () => {
    const whole = given({
      occurredOn: '2026-06-01',
      accountId: 1,
      amount: 100n,
      currency: 'RUB',
      purposeId: 2,
      projectId: 3,
    })
    expect(shapeFaults('expense', whole)).toEqual([])
    expect(fields('expense', { ...whole, occurredOn: '2026-02-30' })).toEqual(['occurredOn'])
    expect(fields('expense', { ...whole, amount: 0n })).toEqual(['amount'])
    expect(fields('transfer', { ...whole, counterAccountId: 1 })).toEqual(['counterAccountId'])
    expect(fields('income', { ...whole, feeAmount: 100n, feeCurrency: 'RUB' })).toEqual([
      'feeAmount',
    ])
    for (const { message } of shapeFaults('expense', EMPTY)) expect(message).toMatch(/[а-я]/i)
  })
})
