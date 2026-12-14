import { describe, expect, it } from 'vitest'

import {
  cardView,
  periodPresets,
  periodText,
  registerView,
} from '@/app/(platform)/p/(workspace)/finance/operations/operations-view'
import type { OperationCard, OperationsRegister, RegisterRow, RegisterSum } from '@/lib/finance'

/**
 * The words of the operations register — spec 736 §A (issue #737). The figures are
 * invented and arrive ready: these tests pin what the screen SAYS about them.
 */
const NB = '\u00a0'
const plain = (text: string | null | undefined) => text?.replaceAll(NB, ' ') ?? null

const known = (amount: bigint, marks: { provisional?: boolean; cbr?: boolean } = {}) =>
  ({ status: 'known', amount, provisional: false, cbr: false, ...marks }) satisfies RegisterSum
const unknown = (currencies: string[], noRateOn: string[] = []) =>
  ({
    status: 'withheld',
    provisional: false,
    reason: 'unknown',
    currencies,
    noRateOn,
  }) satisfies RegisterSum
const ahead = { status: 'withheld', provisional: false, reason: 'ahead' } satisfies RegisterSum
const unavailable = {
  status: 'withheld',
  provisional: false,
  reason: 'unavailable',
} satisfies RegisterSum

const zero = known(0n)
const TOTALS: OperationsRegister['totals'] = {
  operations: 1,
  ahead: 0,
  expenses: zero,
  articleExpenses: zero,
  fees: zero,
  income: zero,
  contributions: zero,
  exchangeResult: zero,
  own: { expenses: [], articleExpenses: [], fees: [], income: [], contributions: [] },
  figure: null,
}

const ROW: RegisterRow = {
  operationId: 12,
  rootId: 12,
  itemId: null,
  occurredOn: '2026-12-12',
  kind: 'expense',
  source: 'manual',
  purpose: { id: 1, name: 'Подписка' },
  article: { id: 2, name: 'Сервисы' },
  project: { id: 3, name: 'Портал' },
  product: null,
  counterparty: { id: 4, name: 'Облако Север' },
  accounts: [{ accountId: 1, account: 'Карта', currency: 'USD', amount: -1_000n }],
  debt: null,
  amounts: [{ currency: 'USD', amount: 1_000n }],
  document: null,
  fee: null,
  reverses: null,
  reversedBy: null,
  noReceipt: false,
  documented: true,
  turned: false,
  groupKey: '2026-12',
  reversed: false,
  ahead: false,
  value: known(90_000n),
  feeValue: null,
}

function register(patch: Partial<OperationsRegister> = {}): OperationsRegister {
  return {
    today: '2026-12-14',
    ledgerEmpty: false,
    notFound: [],
    figure: null,
    valuesAvailable: true,
    page: 1,
    pages: 1,
    rows: [ROW],
    groups: [{ key: '2026-12', name: null, ...TOTALS }],
    totals: TOTALS,
    panel: {
      articles: [],
      none: { operations: 0, expenses: zero },
      income: { operations: 0 },
      internal: { operations: 0 },
      fees: zero,
    },
    account: null,
    precisions: new Map([
      ['RUB', 2],
      ['USD', 2],
    ]),
    ...patch,
  }
}
const rowOf = (patch: Partial<RegisterRow>) =>
  registerView(register({ rows: [{ ...ROW, ...patch }] }), 'month').groups[0]!.rows[0]!

describe('a row of the operations register (spec 736 §A)', () => {
  it('EARS-902/912: an expense says who, the signed amount and its rouble value', () => {
    const row = rowOf({})
    expect(row).toMatchObject({ who: 'Облако Север', from: 'Карта', to: null, source: 'вручную' })
    expect(plain(row.amount)).toBe('−10 $')
    expect(plain(row.value.text)).toBe('900 ₽')
    expect(plain(row.date)).toBe('12 дек')
    expect(plain(rowOf({ occurredOn: '2025-03-01' }).date)).toBe('1 мар 2025')
  })

  it('EARS-904: a transfer and an exchange show both sides, from the account the money left', () => {
    const accounts = [
      { accountId: 2, account: 'Карта', currency: 'USD', amount: 10_000n },
      { accountId: 1, account: 'Основной', currency: 'RUB', amount: -900_000n },
    ]
    const row = rowOf({ kind: 'conversion', counterparty: null, article: null, accounts })
    expect(row).toMatchObject({ who: 'Обмен валюты', from: 'Основной', to: 'Карта', article: null })
    expect([row.amount, row.amountTo].map(plain)).toEqual(['9 000 ₽', '100 $'])
    // Its reversal moved the money back.
    const back = accounts.map((side) => ({ ...side, amount: -side.amount }))
    expect(rowOf({ kind: 'conversion', accounts: back, turned: true })).toMatchObject({
      from: 'Карта',
      to: 'Основной',
    })
  })

  it('EARS-904: a transfer of one sum in one currency writes the sum once', () => {
    const accounts = [
      { accountId: 2, account: 'Карта', currency: 'RUB', amount: 8_000_000n },
      { accountId: 1, account: 'Основной', currency: 'RUB', amount: -8_000_000n },
    ]
    const row = rowOf({ kind: 'transfer', counterparty: null, article: null, accounts })
    expect(row).toMatchObject({ from: 'Основной', to: 'Карта', amountTo: null })
    expect(plain(row.amount)).toBe('80 000 ₽')
    // With a fee the two sides differ, and both are said.
    const paid = [accounts[0]!, { ...accounts[1]!, amount: -8_049_000n }]
    const withFee = rowOf({ kind: 'transfer', accounts: paid })
    expect([withFee.amount, withFee.amountTo].map(plain)).toEqual(['80 490 ₽', '80 000 ₽'])
  })

  it('EARS-904: own funds name the member, and the document stands beside the payment', () => {
    const row = rowOf({
      accounts: [],
      debt: { member: { id: 9, name: 'Вера Климова' }, currency: 'RUB', amount: 90_000n },
      amounts: [{ currency: 'RUB', amount: 90_000n }],
      document: { currency: 'USD', amount: 1_050n },
      value: { status: 'own' },
    })
    expect(row.from).toBe('из своих: Вера Климова')
    expect(plain(row.document)).toBe('10,50 $')
    expect(row.value).toMatchObject({ text: null, reason: null })
  })

  it('EARS-902/907/958: the marks name a reversal, what it reversed, a missing receipt and a day ahead', () => {
    const marks = (patch: Partial<RegisterRow>) => rowOf(patch).marks.map(({ text }) => text)
    expect(marks({ reverses: 11, turned: true, reversed: true })).toEqual(['сторно'])
    expect(marks({ reversedBy: 13, reversed: true })).toEqual(['сторнирована'])
    expect(marks({ reversedBy: 13, reversed: false })).toEqual(['есть сторно'])
    expect(marks({ noReceipt: true })).toEqual(['без чека'])
    expect(marks({ ahead: true })).toEqual(['впереди'])
    expect(plain(rowOf({ reverses: 11, turned: true }).amount)).toBe('+10 $')
  })

  it('EARS-912/920: «—» carries its reason, a value its mark, a transfer its fee', () => {
    expect(rowOf({ value: ahead }).value.reason).toBe('дата впереди')
    expect(rowOf({ value: unknown(['USD']) }).value.reason).toBe('неизвестна стоимость валюты')
    expect(plain(rowOf({ value: unknown([], ['2026-03-05', '2026-03-06']) }).value.reason)).toBe(
      'нет курса ЦБ на 5 марта 2026 и ещё 1 дату',
    )
    expect(rowOf({ value: known(1n, { provisional: true, cbr: true }) }).value.marks).toEqual([
      'предварительно',
      'по курсу ЦБ',
    ])
    expect(plain(rowOf({ kind: 'transfer', feeValue: known(5_000n) }).value.fee)).toBe(
      'комиссия 50 ₽',
    )
  })
})

describe('the totals, the groups and the panel (spec 736 §A)', () => {
  it('EARS-907/920: a withheld income keeps its own currency and leaves the expenses alone', () => {
    const view = registerView(
      register({
        totals: {
          ...TOTALS,
          ahead: 2,
          expenses: known(90_000n),
          income: unknown(['USD']),
          exchangeResult: unknown(['USD']),
          own: {
            ...TOTALS.own,
            expenses: [{ currency: 'USD', amount: 1_000n }],
            income: [{ currency: 'USD', amount: 5_000n }],
          },
        },
      }),
      'month',
    )
    const [expenses, income, fx] = view.sums
    expect([expenses!.label, expenses!.text, expenses!.own].map(plain)).toEqual([
      'расход',
      '−900 ₽',
      '−10 $',
    ])
    expect([income!.text, income!.reason, income!.own].map(plain)).toEqual([
      null,
      'неизвестно, сколько рублей стоили доллары',
      '+50 $',
    ])
    expect(income!.short).toBe('неизвестна стоимость валюты')
    expect(expenses!.short).toBeNull()
    expect(fx).toMatchObject({ label: 'курсовой результат', text: null })
    expect(plain(view.ahead)).toBe('2 впереди, ещё не посчитаны')
  })

  it('EARS-907: only income is marked as earned; a contribution is not', () => {
    const own = {
      ...TOTALS.own,
      income: [{ currency: 'RUB', amount: 100n }],
      contributions: [{ currency: 'RUB', amount: 100n }],
    }
    const view = registerView(
      register({ totals: { ...TOTALS, income: known(100n), contributions: known(100n), own } }),
      'month',
    )
    expect(view.sums.filter((sum) => sum.positive).map(({ key }) => key)).toEqual(['income'])
  })

  it('EARS-907: a loss on exchange reads as money lost; a zero one is not named', () => {
    const fx = (amount: bigint) =>
      registerView(register({ totals: { ...TOTALS, exchangeResult: known(amount) } }), 'none')
        .sums.filter(({ key }) => key === 'fx')
        .map(({ text }) => plain(text))
    expect(fx(50_000n)).toEqual(['−500 ₽'])
    expect(fx(-50_000n)).toEqual(['+500 ₽'])
    expect(fx(0n)).toEqual([])
  })

  it('EARS-913: without the replay the own-currency totals stand and say why roubles do not', () => {
    const view = registerView(
      register({
        valuesAvailable: false,
        totals: {
          ...TOTALS,
          expenses: unavailable,
          income: unavailable,
          contributions: unavailable,
          exchangeResult: unavailable,
          own: { ...TOTALS.own, expenses: [{ currency: 'RUB', amount: 100n }] },
        },
      }),
      'none',
    )
    expect(view.sums).toHaveLength(1)
    expect(view.sums[0]).toMatchObject({
      text: null,
      reason: 'расчёт не удался',
      short: 'расчёт не удался',
    })
    expect(plain(view.sums[0]!.own)).toBe('−1 ₽')
  })

  it('EARS-916/917: the three lines follow the articles by name, and fees stand apart', () => {
    const view = registerView(
      register({
        rows: [{ ...ROW, groupKey: 'internal' }],
        groups: [
          {
            key: 'internal',
            name: null,
            ...TOTALS,
            fees: known(5_000n),
            own: { ...TOTALS.own, fees: [{ currency: 'RUB', amount: 5_000n }] },
          },
        ],
      }),
      'article',
    )
    expect(view.groups[0]!.title).toBe('Переводы и взносы')
    expect(view.groups[0]!.sums.map(({ label, text }) => [label, plain(text)])).toEqual([
      ['комиссии', '−50 ₽'],
    ])
  })

  it('EARS-909/910: in figure mode the only sum is the figure’s, in its currency', () => {
    const view = registerView(
      register({
        figure: { status: 'open', figure: 'spent', currency: 'USD' },
        totals: { ...TOTALS, figure: known(12_345n) },
      }),
      'none',
    )
    expect(view.figure).toMatchObject({ status: 'open', name: 'Потрачено', currency: '$' })
    expect(view.sums.map(({ text }) => plain(text))).toEqual(['123,45 $'])
  })

  it('EARS-908/913: a figure that could not be opened is never an open one', () => {
    const view = registerView(
      register({ figure: { status: 'unavailable', figure: 'spent', currency: null } }),
      'none',
    )
    expect(view.figure).toEqual({ status: 'unavailable', name: 'Потрачено' })
  })

  it('EARS-908/914: tells an empty ledger, an unknown filter and no match apart', () => {
    const state = (patch: Partial<OperationsRegister>) => registerView(register(patch), 'none')
    const none = { rows: [], totals: { ...TOTALS, operations: 0 } }
    expect(state({ ...none, ledgerEmpty: true }).state).toBe('empty-ledger')
    expect(state(none).state).toBe('no-matches')
    const missing = state({ ...none, notFound: [{ param: 'account', value: '999' }] })
    expect(missing.state).toBe('not-found')
    expect(missing.notFound).toEqual([{ param: 'account', label: 'Счёт', value: '999' }])
    // Nothing was summed, so the panel gives no zeros in the place of sums.
    expect([missing.panel.none, missing.panel.fees].map(({ sum }) => sum)).toEqual([null, null])
  })
})

describe('the card (spec 736 EARS-911, 958)', () => {
  const card: OperationCard = {
    ...ROW,
    steps: [],
    postedBy: { id: 1, name: 'Анна Примерова' },
    postedAt: new Date('2026-12-12T09:00:00Z'),
    requestId: 214,
    requestPaymentReversed: true,
    note: null,
    noteHidden: true,
    documents: { count: 2, files: null },
    reversedBy: 13,
    reversed: true,
    history: [
      { operationId: 12, occurredOn: '2026-12-12', source: 'request', reverses: null },
      { operationId: 13, occurredOn: '2026-12-13', source: 'reversal', reverses: 12 },
    ],
  }

  it('says who posted it, keeps what is closed closed, and links the pair', () => {
    const view = cardView(card, register().precisions)
    expect(view.request).toEqual({ id: 214, paymentReversed: true })
    expect(view).toMatchObject({ note: null, noteHidden: true })
    expect(view.documents).toEqual({ count: 2, files: null })
    expect(view.facts).toContainEqual({
      label: 'Провёл',
      value: 'Анна Примерова, 12.12.2026 12:00',
    })
    expect(view.history.map(({ text, current }) => [text, current])).toEqual([
      ['Операция № 12', true],
      ['Сторно № 13, отменяет № 12', false],
    ])
    expect(cardView({ ...card, history: card.history.slice(0, 1) }, new Map()).history).toEqual([])
  })
})

describe('the period filter', () => {
  it('names whole months, quarters and years, and dates otherwise', () => {
    expect(periodText(null, null)).toBe('всё время')
    expect(periodText('2026-12-01', '2026-12-31')).toBe('декабрь 2026')
    expect(periodText('2026-10-01', '2026-12-31')).toBe('4 квартал 2026')
    expect(periodText('2026-01-01', '2026-12-31')).toBe('2026 год')
    expect(periodText('2026-12-05', null)).toBe('с 05.12.2026')
    expect(periodText('2026-12-05', '2026-12-09')).toBe('05.12.2026 – 09.12.2026')
  })

  it('offers periods counted from the register’s day, across a year’s edge too', () => {
    const at = (today: string) =>
      Object.fromEntries(periodPresets(today).map(({ label, from, to }) => [label, [from, to]]))
    expect(at('2026-12-14')['Этот квартал']).toEqual(['2026-10-01', '2026-12-31'])
    expect(at('2027-01-10')['Прошлый месяц']).toEqual(['2026-12-01', '2026-12-31'])
    expect(at('2027-01-10')['Прошлый квартал']).toEqual(['2026-10-01', '2026-12-31'])
  })
})
