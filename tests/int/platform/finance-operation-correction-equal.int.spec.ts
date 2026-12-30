// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EnterOperationInput, OperationChanges } from '@/lib/finance'
import { closePlatformDb } from '@/lib/platform/db/client'

import {
  bill,
  correct,
  enter,
  everyFigure,
  exchange,
  freshLedger,
  fund,
  reconstructedDebt,
  reconstructedRepayment,
  spend,
  type CorrectionRefs,
} from './finance-correction-fixture'
import { pinMoscowDay } from './finance-register-fixture'

/**
 * The general proof of spec 736 for EARS-942…948 (issue #389): for every kind that is
 * corrected and every field that may change, the ledger after the act says the same as
 * one into which the right values had been entered in the first place.
 *
 * Both ledgers go on after the act: an exchange is recorded over each, and its result has
 * to be the same as well.
 */
beforeEach(() => pinMoscowDay('2026-06-10'))
afterAll(async () => {
  vi.useRealTimers()
  await closePlatformDb()
})

type Values = Omit<EnterOperationInput, 'entryKey' | 'documentIds'>
type Case = [field: string, changes: (refs: CorrectionRefs) => OperationChanges]

/** The target stands in the middle: money and dollars before it, spends after and beside it. */
async function around(refs: CorrectionRefs, target: () => Promise<number>): Promise<number> {
  await fund(refs)
  await exchange(refs, '2026-02-05', [900_000n, 'RUB'], 10_000n)
  await reconstructedDebt(refs, '2026-02-20', 5_000n)
  await reconstructedRepayment(refs, '2026-02-21', 5_000n)
  const operation = await target()
  await spend(refs, '2026-03-10', 1_000n, { accountId: refs.usd, currency: 'USD' })
  await bill(refs, '2026-03-12', 1_000n, 90_000n)
  await spend(refs, '2026-04-01', 70_000n, { purposeId: refs.banner, projectId: refs.media })
  await enter({
    kind: 'income',
    occurredOn: '2026-05-20',
    accountId: refs.rub,
    amount: 40_000n,
    currency: 'RUB',
    projectId: refs.media,
  })
  return operation
}

async function compare(wrong: (refs: CorrectionRefs) => Values, changes: Case[1]) {
  let refs = await freshLedger()
  const operation = await around(refs, async () => (await enter(wrong(refs))).operation)
  await correct(operation, changes(refs))
  await exchange(refs, '2026-06-01', [2_000n, 'USD'], 210_000n)
  const corrected = await everyFigure()

  refs = await freshLedger()
  const right = Object.fromEntries(
    Object.entries({ ...wrong(refs), ...changes(refs) }).filter(([, value]) => value !== null),
  ) as Values
  await around(refs, async () => (await enter(right)).operation)
  await exchange(refs, '2026-06-01', [2_000n, 'USD'], 210_000n)
  expect(corrected).toEqual(await everyFigure())
}

const expense = (refs: CorrectionRefs): Values => ({
  kind: 'expense',
  occurredOn: '2026-03-10',
  accountId: refs.rub,
  amount: 100_000n,
  currency: 'RUB',
  feeAmount: 300n,
  feeCurrency: 'RUB',
  purposeId: refs.course,
  projectId: refs.school,
  productId: refs.lesson,
  counterpartyId: refs.vendor,
})
const billed = (refs: CorrectionRefs): Values => ({
  ...expense(refs),
  amount: 1_500n,
  currency: 'USD',
  paidAmount: 140_000n,
  paidCurrency: 'RUB',
})

/** Into roubles: the other way a known value would become unknown, which EARS-948 refuses. */
const INTO_ROUBLES: Case = [
  'the currency, with the account',
  (refs) => ({ accountId: refs.rub, amount: 90_000n, currency: 'RUB' }),
]

const KINDS: [string, (refs: CorrectionRefs) => Values, Case[]][] = [
  [
    'an expense',
    expense,
    [
      ['the date', () => ({ occurredOn: '2026-04-02' })],
      ['the amount', () => ({ amount: 10_000n })],
      ['the account', (refs) => ({ accountId: refs.reserve })],
      ['the fee', () => ({ feeAmount: 900n })],
      ['the fee, taken off', () => ({ feeAmount: null, feeCurrency: null })],
      ['the purpose', (refs) => ({ purposeId: refs.hosting, productId: null })],
      ['the project', (refs) => ({ projectId: refs.media, productId: null })],
      ['the product', (refs) => ({ productId: refs.lesson2 })],
      ['the payee', (refs) => ({ counterpartyId: refs.agency })],
      [
        'the currency, with the account',
        (refs) => ({ accountId: refs.usd, amount: 1_200n, currency: 'USD', feeCurrency: 'USD' }),
      ],
      [
        'what the document says, paid in another currency',
        () => ({ amount: 1_100n, currency: 'USD', paidAmount: 100_000n, paidCurrency: 'RUB' }),
      ],
      [
        'everything at once',
        (refs) => ({
          occurredOn: '2026-03-12',
          accountId: refs.reserve,
          amount: 55_000n,
          feeAmount: 100n,
          purposeId: refs.banner,
          projectId: refs.media,
          productId: null,
          counterpartyId: refs.agency,
        }),
      ],
    ],
  ],
  [
    'a dollar bill paid in roubles',
    billed,
    [
      ['the date', () => ({ occurredOn: '2026-03-12' })],
      ['the document’s amount', () => ({ amount: 1_600n })],
      ['the paid amount', () => ({ paidAmount: 150_000n })],
      ['the account', (refs) => ({ accountId: refs.reserve })],
      ['the fee', () => ({ feeAmount: 700n })],
      ['the purpose', (refs) => ({ purposeId: refs.hosting, productId: null })],
      ['the payee', (refs) => ({ counterpartyId: null, projectId: refs.media, productId: null })],
      [
        'one currency after all',
        () => ({ amount: 140_000n, currency: 'RUB', paidAmount: null, paidCurrency: null }),
      ],
    ],
  ],
  [
    'an income',
    (refs) => ({
      kind: 'income',
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      amount: 60_000n,
      currency: 'RUB',
      feeAmount: 200n,
      feeCurrency: 'RUB',
      projectId: refs.school,
      counterpartyId: refs.agency,
    }),
    [
      ['the date', () => ({ occurredOn: '2026-05-20' })],
      ['the amount', () => ({ amount: 6_000n })],
      ['the account', (refs) => ({ accountId: refs.reserve })],
      ['the fee', () => ({ feeAmount: 20n })],
      ['the project', (refs) => ({ projectId: refs.media })],
      ['the payer', (refs) => ({ counterpartyId: refs.vendor })],
    ],
  ],
  [
    'an income in dollars',
    (refs) => ({
      kind: 'income',
      occurredOn: '2026-03-10',
      accountId: refs.usd,
      amount: 1_000n,
      currency: 'USD',
      projectId: refs.school,
    }),
    [INTO_ROUBLES],
  ],
  [
    'a contribution in dollars',
    (refs) => ({
      kind: 'contribution',
      occurredOn: '2026-03-10',
      accountId: refs.usd,
      amount: 1_000n,
      currency: 'USD',
      memberId: refs.memberId,
    }),
    [INTO_ROUBLES],
  ],
  [
    'a transfer',
    (refs) => ({
      kind: 'transfer',
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      counterAccountId: refs.reserve,
      amount: 80_000n,
      currency: 'RUB',
      feeAmount: 150n,
      feeCurrency: 'RUB',
    }),
    [
      ['the date', () => ({ occurredOn: '2026-04-01' })],
      ['the amount', () => ({ amount: 8_000n })],
      ['both accounts', (refs) => ({ accountId: refs.reserve, counterAccountId: refs.rub })],
      ['the fee', () => ({ feeAmount: 1_500n })],
      [
        'the currency, with the accounts',
        (refs) => ({
          accountId: refs.usd,
          counterAccountId: refs.usdReserve,
          amount: 1_000n,
          currency: 'USD',
          feeAmount: 100n,
          feeCurrency: 'USD',
        }),
      ],
    ],
  ],
  [
    'a conversion',
    (refs) => ({
      kind: 'conversion',
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      counterAccountId: refs.usd,
      amount: 450_000n,
      currency: 'RUB',
      paidAmount: 5_000n,
      paidCurrency: 'USD',
      feeAmount: 400n,
      feeCurrency: 'RUB',
    }),
    [
      ['the date', () => ({ occurredOn: '2026-02-20' })],
      ['the amount given', () => ({ amount: 475_000n })],
      ['the amount received', () => ({ paidAmount: 4_500n })],
      ['both accounts', (refs) => ({ accountId: refs.reserve, counterAccountId: refs.usdReserve })],
      ['the fee', () => ({ feeAmount: 4_000n })],
      [
        'the currency received',
        (refs) => ({ counterAccountId: refs.thb, paidAmount: 180_000n, paidCurrency: 'THB' }),
      ],
    ],
  ],
  [
    'a contribution',
    (refs) => ({
      kind: 'contribution',
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      amount: 300_000n,
      currency: 'RUB',
      memberId: refs.memberId,
    }),
    [
      ['the date', () => ({ occurredOn: '2026-04-01' })],
      ['the amount', () => ({ amount: 30_000n })],
      ['the account', (refs) => ({ accountId: refs.reserve })],
      ['who gave it', (refs) => ({ memberId: null, counterpartyId: refs.agency })],
    ],
  ],
]

for (const [kind, values, cases] of KINDS) {
  describe(kind, () => {
    it.each(cases)(
      `EARS-942/945/946/947: ${kind} with %s corrected reads as if it had been entered right`,
      async (_, changes) => compare(values, changes),
      30_000,
    )
  })
}

describe('a spend a member paid for, reconstructed', () => {
  const cases: Case[] = [
    ['the amount', () => ({ amount: 7_000n })],
    ['the date', () => ({ occurredOn: '2026-03-05' })],
    ['the purpose', (refs) => ({ purposeId: refs.banner })],
    ['the project', (refs) => ({ projectId: refs.media })],
  ]
  it.each(cases)(
    'EARS-945: %s is corrected and the member stays the one who paid',
    async (_, changes) => {
      const ledger = async (right: boolean) => {
        const refs = await freshLedger()
        const wanted = {
          occurredOn: '2026-03-10',
          amount: 3_000n,
          purposeId: refs.hosting,
          projectId: refs.school,
        }
        const values = { ...wanted, ...(right ? changes(refs) : {}) }
        const operation = await around(refs, async () => {
          const debt = await reconstructedDebt(
            refs,
            values.occurredOn as string,
            values.amount as bigint,
            'USD',
            {
              purposeId: values.purposeId as number,
              projectId: values.projectId as number,
            },
          )
          return debt.operation
        })
        if (!right) await correct(operation, changes(refs))
        return everyFigure()
      }
      expect(await ledger(false)).toEqual(await ledger(true))
    },
    30_000,
  )
})
