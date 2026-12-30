import { describe, expect, it } from 'vitest'

import {
  changesOf,
  controlOf,
  correctionForm,
  emptyForm,
  entryBody,
  filledWords,
  fillFrom,
  productAsked,
  rateOf,
  readForm,
  readSum,
  sumText,
  unitFaults,
  unitOf,
  adoptUnits,
  type EntryForm,
  type EntryOptions,
} from '@/app/(platform)/p/(workspace)/finance/operations/entry-form-model'
import { FIELDS_OF_KIND, type OperationValues } from '@/lib/finance/intake/entry-shape'
import { REGISTER_ENTRY_KINDS } from '@/lib/finance/register/address'

/** The form of an operation as data — spec 736 §B/§C (issue #389). Names and sums are invented. */
const OPTIONS: EntryOptions = {
  today: '2026-06-10',
  currencies: [
    { code: 'RUB', precision: 2, archived: false },
    { code: 'USD', precision: 2, archived: false },
    { code: 'JPY', precision: 0, archived: false },
  ],
  accounts: [
    { id: 1, name: 'Основной', currency: 'RUB', balance: '0 ₽', archived: false },
    { id: 2, name: 'Долларовый', currency: 'USD', balance: '0 $', archived: false },
    { id: 3, name: 'Рекламный', currency: 'RUB', balance: '0 ₽', archived: false },
  ],
  purposes: [
    { id: 11, name: 'Хостинг', article: 'Сервисы', binding: 'forbidden', archived: false },
    { id: 12, name: 'Курс', article: 'Курсы', binding: 'optional', archived: false },
    { id: 13, name: 'Продажа', article: 'Курсы', binding: 'required', archived: false },
  ],
  projects: [{ id: 21, name: 'Школа', archived: false }],
  products: [{ id: 31, name: 'Урок', projectId: 21, archived: false }],
  counterparties: [{ id: 41, name: 'Пример сервиса' }],
  members: [{ id: 51, name: 'Участник' }],
}
const form = (patch: Partial<EntryForm> = {}): EntryForm => ({
  ...emptyForm(OPTIONS.today),
  ...patch,
})
const EXPENSE = {
  amount: '1 250,50',
  account: '1',
  party: 'c:41',
  purpose: '11',
  project: '21',
}

describe('a typed sum', () => {
  it('EARS-922: is read in minor units of its currency, and what cannot be read says how to write it', () => {
    expect(readSum('1 250,5', 2, 'RUB')).toEqual({ amount: 125_050n, fault: null })
    expect(readSum('1\u00a0250.50', 2, 'RUB').amount).toBe(125_050n)
    expect(readSum('700', 0, 'JPY').amount).toBe(700n)
    expect(readSum('', 2, 'RUB')).toEqual({ amount: null, fault: null })
    expect(readSum('0', 2, 'RUB').amount).toBe(0n)
    for (const text of ['сто', '-5', '1,2,3', '1e5']) {
      expect(readSum(text, 2, 'RUB').fault).toContain('числом')
    }
    expect(readSum('1,234', 2, 'RUB').fault).toContain('не больше 2')
    expect(readSum('1,2', 0, 'JPY').fault).toContain('нет дробной части')
  })

  it('EARS-945: is written back the way it is read', () => {
    for (const [minor, precision] of [
      [125_050n, 2],
      [100_000_000n, 2],
      [5n, 2],
      [700n, 0],
    ] as const) {
      expect(readSum(sumText(minor, precision), precision, 'RUB').amount).toBe(minor)
    }
    expect(sumText(null, 2)).toBe('')
  })
})

describe('the form, read', () => {
  it('EARS-922: sends the fields of its kind and no others', () => {
    for (const kind of REGISTER_ENTRY_KINDS) {
      const read = readForm(
        kind,
        form({ ...EXPENSE, counterAccount: '2', paid: '10', fee: '5', product: '31' }),
        OPTIONS,
      )
      const body = entryBody(kind, read, {
        entryKey: 'k',
        documentIds: [],
        confirmSimilar: false,
        note: '  ',
      })
      expect(Object.keys(body.values).sort()).toEqual([...FIELDS_OF_KIND[kind]].sort())
      expect(body.note).toBeNull()
    }
  })

  it('EARS-922: an expense in its account’s currency is one sum; in another one it is two', () => {
    const { values, faults } = readForm('expense', form({ ...EXPENSE, paid: '99' }), OPTIONS)
    expect(faults).toEqual([])
    expect(values).toMatchObject({ amount: 125_050n, currency: 'RUB', paidAmount: null })
    const bill = readForm(
      'expense',
      form({ ...EXPENSE, amount: '10', currency: 'USD', paid: '900', fee: '3' }),
      OPTIONS,
    )
    expect(bill.values).toMatchObject({
      amount: 1_000n,
      currency: 'USD',
      paidAmount: 90_000n,
      paidCurrency: 'RUB',
      feeAmount: 300n,
      feeCurrency: 'RUB',
    })
  })

  it('EARS-922: an income, a transfer and a contribution are in the currency of their account', () => {
    for (const kind of ['income', 'transfer', 'contribution'] as const) {
      const { values } = readForm(kind, form({ amount: '5', account: '2' }), OPTIONS)
      expect(values.currency).toBe('USD')
    }
  })

  it('EARS-922: an exchange takes both sums, and its fee in either currency', () => {
    const exchange = { amount: '8190', account: '1', counterAccount: '2', paid: '100', fee: '1' }
    const read = (feeCurrency: string) =>
      readForm('conversion', form({ ...exchange, feeCurrency }), OPTIONS).values
    expect(read('USD')).toMatchObject({ paidCurrency: 'USD', feeCurrency: 'USD' })
    expect(read('')).toMatchObject({ currency: 'RUB', feeCurrency: 'RUB' })
  })

  it('EARS-931: every fault stands at a field of the form, in the module’s words', () => {
    const at = (kind: Parameters<typeof readForm>[0], patch: Partial<EntryForm> = {}) =>
      readForm(kind, form(patch), OPTIONS).faults.map(({ control }) => control)
    expect(at('expense')).toEqual(['amount', 'account', 'purpose', 'project'])
    expect(at('income')).toEqual(['amount', 'account', 'project'])
    expect(at('transfer', { account: '1', counterAccount: '1' })).toEqual([
      'amount',
      'counterAccount',
    ])
    expect(at('conversion')).toEqual(['amount', 'account', 'counterAccount', 'paid'])
    expect(at('contribution')).toEqual(['amount', 'account', 'party'])
    expect(at('expense', { ...EXPENSE, amount: 'сто', date: '' })).toEqual(['amount', 'date'])
    // Two accounts of one currency: the second account is what a person changes.
    expect(at('conversion', { amount: '5', account: '1', counterAccount: '3', paid: '6' })).toEqual(
      ['counterAccount'],
    )
  })

  it('EARS-931: every field the module can name has its place', () => {
    for (const kind of REGISTER_ENTRY_KINDS) {
      for (const field of FIELDS_OF_KIND[kind]) expect(controlOf(kind, field)).not.toBeNull()
    }
    expect(controlOf('expense', 'documentIds')).toBe('documents')
    expect(controlOf('expense', 'entryKey')).toBeNull()
  })

  it('EARS-922: who contributed is a member, a counterparty, or one to be added', () => {
    const read = (party: string) =>
      readForm('contribution', form({ amount: '5', account: '1', party }), OPTIONS)
    expect(read('m:51').values).toMatchObject({ memberId: 51, counterpartyId: null })
    expect(read('c:41').values).toMatchObject({ memberId: null, counterpartyId: 41 })
    const added = read('new:Новый вкладчик')
    expect(added).toMatchObject({ counterpartyName: 'Новый вкладчик', faults: [] })
    expect(added.values).toMatchObject({ memberId: null, counterpartyId: null })
  })
})

describe('«Исправить»', () => {
  const recorded: OperationValues = {
    occurredOn: '2026-03-12',
    accountId: 1,
    counterAccountId: null,
    amount: 1_000n,
    currency: 'USD',
    paidAmount: 90_000n,
    paidCurrency: 'RUB',
    feeAmount: 500n,
    feeCurrency: 'RUB',
    purposeId: 11,
    projectId: 21,
    productId: null,
    counterpartyId: 41,
    memberId: null,
  }
  const opened = { kind: 'expense', values: recorded, personalFunds: false } as const
  const changed = (patch: Partial<EntryForm>) =>
    changesOf(
      opened,
      readForm('expense', { ...correctionForm(opened, OPTIONS), ...patch }, OPTIONS, opened),
    )

  it('EARS-945/946: opens with what was posted, and sends only what was changed', () => {
    expect(changed({})).toEqual({ changes: {} })
    expect(changed({ purpose: '12' })).toEqual({ changes: { purposeId: 12 } })
    expect(changed({ date: '2026-03-10', paid: '950' })).toEqual({
      changes: { occurredOn: '2026-03-10', paidAmount: '95000' },
    })
    expect(changed({ fee: '' })).toEqual({ changes: { feeAmount: null, feeCurrency: null } })
    // Paid from the dollars after all: one sum is left.
    expect(changed({ account: '2', fee: '' })).toEqual({
      changes: {
        accountId: 2,
        paidAmount: null,
        paidCurrency: null,
        feeAmount: null,
        feeCurrency: null,
      },
    })
    expect(changed({ party: 'new:Другой' })).toEqual({ changes: {}, counterpartyName: 'Другой' })
  })

  it('EARS-945: what a member paid keeps its currency and asks for no account', () => {
    const own = {
      kind: 'expense',
      values: { ...recorded, accountId: null, feeAmount: null, feeCurrency: null },
      personalFunds: true,
    } as const
    const read = readForm('expense', correctionForm(own, OPTIONS), OPTIONS, own)
    expect(read.faults).toEqual([])
    expect(changesOf(own, read)).toEqual({ changes: {} })
  })
})

describe('the parts of the form', () => {
  it('EARS-945: a product is asked where the purpose takes one', () => {
    const asked = (patch: Partial<EntryForm>) => productAsked(form(patch), OPTIONS)
    expect(asked({ purpose: '11', project: '21' })).toBe(false)
    expect(asked({ purpose: '12', project: '21' })).toBe(true)
    expect(asked({ purpose: '12' })).toBe(false)
    expect(asked({ purpose: '13' })).toBe(true)
    expect(asked({ purpose: '11', product: '31' })).toBe(true)
  })

  it('EARS-922: the rate of an exchange is said by its dearer unit', () => {
    const rub = { amount: 819_000n, code: 'RUB', precision: 2 }
    const usd = { amount: 10_000n, code: 'USD', precision: 2 }
    const rate = { rate: '81,9', per: 'USD', of: 'RUB' }
    expect(rateOf(rub, usd)).toEqual(rate)
    expect(rateOf(usd, rub)).toEqual(rate)
    expect(rateOf({ ...rub, amount: 0n }, usd)).toBeNull()
  })

  it('EARS-932: fills empty fields only, says which, and follows a new payee with its own', () => {
    const last = {
      operationId: 7,
      occurredOn: '2026-05-20',
      values: { accountId: 1, purposeId: 12, projectId: 21, productId: 31 },
    }
    const all = fillFrom('expense', form(), last, OPTIONS)
    expect(all).toEqual({ account: '1', purpose: '12', project: '21', product: '31' })
    expect(filledWords(all)).toBe('назначение, проект, счёт и продукт')
    expect(fillFrom('expense', form({ account: '3', purpose: '11' }), last, OPTIONS)).toEqual({
      project: '21',
      product: '31',
    })
    expect(fillFrom('income', form(), last, OPTIONS)).toEqual({ account: '1', project: '21' })
    expect(fillFrom('expense', form({ project: '22' }), last, OPTIONS).product).toBeUndefined()
    expect(filledWords({})).toBeNull()
  })
})

describe('the currency of a typed sum', () => {
  const roubles = (sum: 'amount' | 'paid' | 'fee') => ({ [sum]: '100 000', [`${sum}In`]: 'RUB' })
  /** Every kind, every sum it asks for, on a rouble account, and the move to dollars. */
  const cases: [
    Parameters<typeof readForm>[0],
    'amount' | 'paid' | 'fee',
    Partial<EntryForm>,
    Partial<EntryForm>,
  ][] = [
    ['income', 'amount', { account: '1' }, { account: '2' }],
    ['income', 'fee', { account: '1' }, { account: '2' }],
    ['transfer', 'amount', { account: '1' }, { account: '2' }],
    ['transfer', 'fee', { account: '1' }, { account: '2' }],
    ['contribution', 'amount', { account: '1' }, { account: '2' }],
    ['conversion', 'amount', { account: '1' }, { account: '2' }],
    ['conversion', 'paid', { account: '4', counterAccount: '1' }, { counterAccount: '2' }],
    ['conversion', 'fee', { account: '1', counterAccount: '4' }, { account: '2' }],
    ['expense', 'paid', { account: '1', currency: 'JPY' }, { account: '2' }],
    ['expense', 'fee', { account: '1' }, { account: '2' }],
  ]
  const WITH_YEN: EntryOptions = {
    ...OPTIONS,
    accounts: [
      ...OPTIONS.accounts,
      { id: 4, name: 'Иеновый', currency: 'JPY', balance: '0', archived: false },
    ],
  }

  it.each(cases)('EARS-931/932: %s, %s: the account changed by hand', (kind, sum, on, to) => {
    const typed = form({ ...on, ...roubles(sum) })
    expect(unitOf(kind, sum, typed, WITH_YEN)).toBe('RUB')
    expect(unitFaults(kind, typed, WITH_YEN)).toEqual([])
    const moved = { ...typed, ...to }
    const [fault] = unitFaults(kind, moved, WITH_YEN)
    expect(fault).toEqual({
      control: sum,
      message: `${sum === 'fee' ? 'Комиссия была' : 'Сумма была'} в ₽, а счёт в $. Впишите ${sum === 'fee' ? 'её' : 'сумму'} в $.`,
    })
    // Not sent like this; typed again, or with the account back, it is.
    expect(readForm(kind, moved, WITH_YEN).faults).toContainEqual(fault)
    expect(unitFaults(kind, { ...moved, [`${sum}In`]: 'USD' }, WITH_YEN)).toEqual([])
    expect(unitFaults(kind, { ...moved, ...on }, WITH_YEN)).toEqual([])
  })

  it.each(cases.filter(([, , , to]) => 'account' in to))(
    'EARS-932: %s, %s: filling leaves the account out where it would change the currency',
    (kind, sum, on) => {
      const last = {
        operationId: 7,
        occurredOn: '2026-05-20',
        values: { accountId: 2, purposeId: 12, projectId: 21, productId: null },
      }
      const typed = form({ ...on, ...roubles(sum), account: '' })
      expect(fillFrom(kind, typed, last, WITH_YEN).account).toBeUndefined()
      expect(fillFrom(kind, { ...typed, [sum]: '' }, last, WITH_YEN).account).toBe('2')
    },
  )

  it('EARS-932: a sum typed before any currency is shown is not given dollars by filling', () => {
    const last = (accountId: number) => ({
      operationId: 7,
      occurredOn: '2026-05-20',
      values: { accountId, purposeId: null, projectId: 21, productId: null },
    })
    const typed = form({ amount: '100 000' })
    expect(fillFrom('income', typed, last(2), OPTIONS)).toEqual({ project: '21' })
    expect(fillFrom('income', typed, last(1), OPTIONS)).toEqual({ project: '21', account: '1' })
  })

  it('EARS-945: a recorded sum is held to its currency in «Исправить» as well', () => {
    const values: OperationValues = {
      occurredOn: '2026-03-12',
      accountId: 1,
      counterAccountId: null,
      amount: 10_000n,
      currency: 'RUB',
      paidAmount: null,
      paidCurrency: null,
      feeAmount: 500n,
      feeCurrency: 'RUB',
      purposeId: null,
      projectId: 21,
      productId: null,
      counterpartyId: null,
      memberId: null,
    }
    const opened = { kind: 'income', values, personalFunds: false } as const
    const moved = { ...correctionForm(opened, OPTIONS), account: '2' }
    expect(readForm('income', moved, OPTIONS, opened).faults.map(({ control }) => control)).toEqual(
      expect.arrayContaining(['amount', 'fee']),
    )
  })

  it('EARS-922: with no account chosen there is no currency; the first account gives it, the next asks', () => {
    for (const kind of ['income', 'transfer', 'conversion', 'contribution'] as const) {
      expect(unitOf(kind, 'amount', form(), OPTIONS)).toBeNull()
    }
    expect(unitOf('expense', 'fee', form(), OPTIONS)).toBeNull()
    const typed = form({ amount: '5' })
    const chosen = { ...typed, account: '1' }
    expect(unitFaults('income', chosen, OPTIONS)).toEqual([])
    const adopted = { ...chosen, ...adoptUnits('income', chosen, OPTIONS) }
    expect(adopted.amountIn).toBe('RUB')
    expect(unitFaults('income', { ...adopted, account: '2' }, OPTIONS)).toHaveLength(1)
  })

  it('EARS-922: another kind does not turn roubles into dollars either', () => {
    const typed = form({ amount: '5', amountIn: 'RUB', currency: 'RUB', account: '2' })
    expect(unitFaults('expense', typed, OPTIONS)).toEqual([])
    expect(unitFaults('income', typed, OPTIONS)).toHaveLength(1)
  })

  it('EARS-945: the fee is signed in the currency it is sent in', () => {
    const values = { paidCurrency: null, currency: 'USD' } as OperationValues
    const own = { values, personalFunds: true }
    const typed = form({ currency: 'USD', fee: '5', feeIn: 'USD', amount: '1', amountIn: 'USD' })
    expect(unitOf('expense', 'fee', typed, OPTIONS, own)).toBe('USD')
    expect(readForm('expense', typed, OPTIONS, own).values.feeCurrency).toBe('USD')
  })

  it('EARS-931: a sum is written back as it was understood', () => {
    expect(sumText(readSum('14200', 2, 'RUB').amount, 2)).toBe('14 200')
    expect(sumText(readSum('1,250', 6, 'USDT').amount, 6)).toBe('1,25')
    expect(sumText(readSum('1,5', 6, 'USDT').amount, 6)).toBe('1,50')
    expect(sumText(1n, 6)).toBe('0,000001')
  })
})
