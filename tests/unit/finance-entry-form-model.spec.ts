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
  askedAgain,
  settle,
  typeInto,
  unitOf,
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
type Patch = Partial<Omit<EntryForm, 'amount' | 'paid' | 'fee'>> & {
  amount?: string
  paid?: string
  fee?: string
}
/** A sum as `text`, in the currency of the accounts, or as «100 USD». */
const form = ({ amount = '', paid = '', fee = '', ...patch }: Patch = {}): EntryForm => {
  const sum = (typed: string) => {
    const [, text = typed, unit = ''] = /^(.*) ([A-Z]{3})$/.exec(typed) ?? []
    return { text, unit, held: null }
  }
  const sums = { amount: sum(amount), paid: sum(paid), fee: sum(fee) }
  return { ...emptyForm(OPTIONS.today), ...patch, ...sums }
}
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
    const at = (kind: Parameters<typeof readForm>[0], patch: Patch = {}) =>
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
  const typed = (text: string, unit: string) => ({ text, unit, held: null })
  const changed = (patch: Partial<EntryForm>) =>
    changesOf(
      opened,
      readForm('expense', { ...correctionForm(opened, OPTIONS), ...patch }, OPTIONS, opened),
    )

  it('EARS-945/946: opens with what was posted, and sends only what was changed', () => {
    expect(changed({})).toEqual({ changes: {} })
    expect(changed({ purpose: '12' })).toEqual({ changes: { purposeId: 12 } })
    expect(changed({ date: '2026-03-10', paid: typed('950', 'RUB') })).toEqual({
      changes: { occurredOn: '2026-03-10', paidAmount: '95000' },
    })
    expect(changed({ fee: typed('', '') })).toEqual({
      changes: { feeAmount: null, feeCurrency: null },
    })
    // Paid from the dollars after all: one sum is left.
    expect(changed({ account: '2', fee: typed('', '') })).toEqual({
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
    const asked = (patch: Patch) => productAsked(form(patch), OPTIONS)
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

describe('a sum is one value, the number with its currency (EARS-932)', () => {
  const at = (account: string, patch: Patch = {}) => form({ account, ...patch })
  const settled = (kind: Parameters<typeof settle>[0], one: EntryForm) => ({
    ...one,
    ...settle(kind, one, OPTIONS),
  })

  it('leaves its field for an account in another currency, asks, and comes back with its own', () => {
    const typed = at('1', { amount: '14200 RUB' })
    expect(settle('income', typed, OPTIONS)).toEqual({})
    const moved = settled('income', { ...typed, account: '2' })
    expect(moved.amount).toEqual({ text: '', unit: '', held: { text: '14 200', unit: 'RUB' } })
    const words = 'Было 14 200 ₽, а счёт в $. Впишите сумму в $.'
    expect(askedAgain('income', 'amount', moved, OPTIONS)).toBe(words)
    expect(readForm('income', moved, OPTIONS).faults).toContainEqual({
      control: 'amount',
      message: words,
    })
    expect(settled('income', { ...moved, account: '3' }).amount).toEqual({
      text: '14 200',
      unit: 'RUB',
      held: null,
    })
    // No account at all contradicts nothing.
    expect(settled('income', { ...moved, account: '' }).amount.text).toBe('14 200')
  })

  it('what is typed into the empty field is a new sum; more of a number is the same one', () => {
    const { amount } = settled('income', at('2', { amount: '100 RUB' }))
    expect(typeInto(amount, ' ', 'USD')).toEqual(amount)
    const typed = typeInto(amount, '7', 'USD')
    expect(typed).toMatchObject({ text: '7', unit: 'USD' })
    expect(typeInto(typed, '', 'USD')).toEqual(amount)
    expect(typeInto({ text: '10', unit: 'RUB', held: null }, '100', 'USD').unit).toBe('RUB')
  })

  it('is sent in its own currency', () => {
    const { values } = readForm('income', at('1', { amount: '5 RUB', fee: '1 RUB' }), OPTIONS)
    expect(values).toMatchObject({ currency: 'RUB', amount: 500n, feeCurrency: 'RUB' })
  })

  it('typed before there was a currency, it takes the first one there is', () => {
    for (const kind of ['income', 'transfer', 'conversion', 'contribution'] as const) {
      expect(unitOf(kind, 'amount', form(), OPTIONS)).toBeNull()
    }
    expect(unitOf('expense', 'fee', form(), OPTIONS)).toBeNull()
    const first = settled('income', at('1', { amount: '5' }))
    expect(first.amount).toMatchObject({ text: '5', unit: 'RUB' })
    expect(settled('income', { ...first, account: '2' }).amount.text).toBe('')
  })

  it('a kind without the field leaves it alone', () => {
    const typed = at('2', { fee: '5 RUB' })
    expect(settle('contribution', typed, OPTIONS)).toEqual({})
    expect(
      readForm('contribution', { ...typed, party: 'm:51' }, OPTIONS).values.feeAmount,
    ).toBeNull()
  })

  it('filling leaves the account out where a typed sum would have to go', () => {
    const last = (accountId: number) => ({
      operationId: 7,
      occurredOn: '2026-05-20',
      values: { accountId, purposeId: null, projectId: 21, productId: null },
    })
    // Typed before the form shows a currency, it is taken for roubles here.
    for (const amount of ['100 000', '100 000 RUB']) {
      expect(fillFrom('income', form({ amount }), last(2), OPTIONS)).toEqual({ project: '21' })
      expect(fillFrom('income', form({ amount }), last(1), OPTIONS).account).toBe('1')
    }
    expect(fillFrom('income', form(), last(2), OPTIONS).account).toBe('2')
    expect(fillFrom('expense', form({ fee: '5 RUB' }), last(2), OPTIONS).account).toBeUndefined()
  })

  it('EARS-945: the fee of a member’s own payment is in the currency it was recorded in', () => {
    const values = { paidCurrency: null, currency: 'USD' } as OperationValues
    const own = { values, personalFunds: true }
    const typed = form({ currency: 'USD', fee: '5 USD', amount: '1 USD' })
    expect(unitOf('expense', 'fee', typed, OPTIONS, own)).toBe('USD')
    expect(readForm('expense', typed, OPTIONS, own).values.feeCurrency).toBe('USD')
  })

  it('EARS-931: is written back as it was understood', () => {
    expect(sumText(readSum('14200', 2, 'RUB').amount, 2)).toBe('14 200')
    expect(sumText(readSum('1,250', 6, 'USDT').amount, 6)).toBe('1,25')
    expect(sumText(readSum('1,5', 6, 'USDT').amount, 6)).toBe('1,50')
    expect(sumText(1n, 6)).toBe('0,000001')
  })
})
