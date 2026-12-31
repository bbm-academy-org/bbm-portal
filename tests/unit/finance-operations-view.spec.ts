import { describe, expect, it } from 'vitest'

import {
  cardView,
  moduleWords,
  periodPresets,
  periodText,
  registerView,
} from '@/app/(platform)/p/(workspace)/finance/operations/operations-view'
import type { OperationCard, OperationsRegister, RegisterRow, RegisterSum } from '@/lib/finance'
import { REGISTER_KINDS, type RegisterGroup } from '@/lib/finance/register/address'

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
  contributor: null,
  amounts: [{ currency: 'USD', amount: 1_000n }],
  document: null,
  fee: null,
  reverses: null,
  reversedBy: null,
  replaces: null,
  replacedBy: null,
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
    groups: [{ key: '2026-12', name: null, before: 0, ...TOTALS, operations: 1 }],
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
const viewOf = (from: OperationsRegister, by: RegisterGroup) => registerView(from, by, 50)
const rowOf = (patch: Partial<RegisterRow>) =>
  viewOf(register({ rows: [{ ...ROW, ...patch }] }), 'month').groups[0]!.rows[0]!

describe('a row of the operations register (spec 736 §A)', () => {
  it('EARS-902/912: an expense says who, the signed amount and its rouble value', () => {
    const row = rowOf({})
    expect(row).toMatchObject({ who: 'Облако Север', from: 'Карта', to: null, source: 'вручную' })
    expect(plain(row.amount)).toBe('−10 $')
    expect(plain(row.value.text)).toBe('900 ₽')
    expect(plain(row.date)).toBe('12 дек')
    expect(plain(rowOf({ occurredOn: '2025-03-01' }).date)).toBe('1 мар 2025')
  })

  it('EARS-902/903: a row carries its kind, and a reversal the kind of what it reverses', () => {
    for (const kind of REGISTER_KINDS) expect(rowOf({ kind }).kind).toBe(kind)
    expect(rowOf({ kind: 'income', reverses: 11, turned: true }).kind).toBe('income')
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

  it('EARS-902: a contribution says which member contributed, as it does a counterparty', () => {
    const contribution = {
      kind: 'contribution',
      purpose: null,
      article: null,
      counterparty: null,
      contributor: { id: 9, name: 'Вера Климова' },
    } as const
    const row = rowOf(contribution)
    expect(row).toMatchObject({ who: 'Вера Климова', unnamed: false })
    expect(row.marks.map(({ text }) => text)).toEqual(['взнос'])
    expect(rowOf({ ...contribution, contributor: null })).toMatchObject({
      who: 'Взнос',
      unnamed: true,
    })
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
    const view = viewOf(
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
    expect(plain(view.ahead)).toBe('2 операции впереди, в итог не входят')
  })

  it('EARS-907: the operations dated ahead are named in every number', () => {
    const text = (ahead: number) =>
      plain(viewOf(register({ totals: { ...TOTALS, ahead } }), 'month').ahead)
    expect(text(0)).toBeNull()
    expect(text(1)).toBe('1 операция впереди, в итог не входит')
    expect(text(5)).toBe('5 операций впереди, в итог не входят')
    expect(text(21)).toBe('21 операция впереди, в итог не входит')
  })

  it('EARS-915: a group cut by the page says how much of it is here and where the rest is', () => {
    const split = (operations: number, before: number, shown: number) =>
      plain(
        viewOf(
          register({
            rows: Array.from({ length: shown }, (_, index) => ({ ...ROW, operationId: index })),
            groups: [{ key: '2026-12', name: null, before, ...TOTALS, operations }],
          }),
          'month',
        ).groups[0]!.split,
      )
    expect(split(2, 0, 2)).toBeNull()
    expect(split(3, 1, 2)).toBe('показаны 2, ещё 1 на предыдущей странице')
    expect(split(31, 0, 11)).toBe('показано 11, ещё 20 на следующей странице')
    expect(split(52, 0, 1)).toBe('показана 1, ещё 51 на следующих страницах')
    expect(split(120, 50, 50)).toBe(
      'показано 50, ещё 50 на предыдущей странице и 20 на следующей странице',
    )
  })

  it('EARS-907: only income is marked as earned; a contribution is not', () => {
    const own = {
      ...TOTALS.own,
      income: [{ currency: 'RUB', amount: 100n }],
      contributions: [{ currency: 'RUB', amount: 100n }],
    }
    const view = viewOf(
      register({ totals: { ...TOTALS, income: known(100n), contributions: known(100n), own } }),
      'month',
    )
    expect(view.sums.filter((sum) => sum.positive).map(({ key }) => key)).toEqual(['income'])
  })

  it('EARS-907: a loss on exchange reads as money lost; a zero one is not named', () => {
    const fx = (amount: bigint) =>
      viewOf(register({ totals: { ...TOTALS, exchangeResult: known(amount) } }), 'none')
        .sums.filter(({ key }) => key === 'fx')
        .map(({ text }) => plain(text))
    expect(fx(50_000n)).toEqual(['−500 ₽'])
    expect(fx(-50_000n)).toEqual(['+500 ₽'])
    expect(fx(0n)).toEqual([])
  })

  it('EARS-913: without the replay the own-currency totals stand and say why roubles do not', () => {
    const view = viewOf(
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
    const view = viewOf(
      register({
        rows: [{ ...ROW, groupKey: 'internal' }],
        groups: [
          {
            key: 'internal',
            name: null,
            before: 0,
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
    const view = viewOf(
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
    const view = viewOf(
      register({ figure: { status: 'unavailable', figure: 'spent', currency: null } }),
      'none',
    )
    expect(view.figure).toEqual({ status: 'unavailable', name: 'Потрачено' })
  })

  it('EARS-908/914: tells an empty ledger, an unknown filter and no match apart', () => {
    const state = (patch: Partial<OperationsRegister>) => viewOf(register(patch), 'none')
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
  const link = {
    replaces: null,
    replacedBy: null,
    reason: null,
    author: null,
    recordedAt: new Date('2026-12-12T09:00:00Z'),
  }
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
      { ...link, operationId: 12, occurredOn: '2026-12-12', source: 'request', reverses: null },
      { ...link, operationId: 13, occurredOn: '2026-12-13', source: 'reversal', reverses: 12 },
    ],
    closed: null,
    acts: { correct: false, cancel: false, close: false, unavailable: null },
  }

  it('EARS-911: a contribution names who contributed, a member or a counterparty', () => {
    const contribution: OperationCard = { ...card, kind: 'contribution', purpose: null }
    const from = (patch: Partial<OperationCard>) => {
      const { who, facts } = cardView({ ...contribution, ...patch }, register().precisions)
      return [who, facts.find(({ label }) => label === 'От кого')?.value]
    }
    expect(from({ counterparty: null, contributor: { id: 9, name: 'Вера Климова' } })).toEqual([
      'Вера Климова',
      'Вера Климова',
    ])
    expect(from({ counterparty: { id: 4, name: 'Фонд «Север»' } })).toEqual([
      'Фонд «Север»',
      'Фонд «Север»',
    ])
  })

  it('EARS-920: a fee of known cost is said in roubles, a withheld one only gives its reason', () => {
    const fee = (feeValue: OperationCard['feeValue']) =>
      plain(cardView({ ...card, kind: 'transfer', feeValue }, register().precisions).value.fee)
    expect(fee(known(5_000n))).toBe('комиссия 50 ₽ в рублях')
    expect(fee(unknown(['USD']))).toBe('комиссия: неизвестно, сколько рублей стоили доллары')
  })

  it('EARS-948: the words of the module keep a name as it was given', () => {
    expect(moduleWords('Счёт «Карта USD» в USD, операция #7 от «Дом #5, RUB» (EARS-948).')).toBe(
      'Счёт «Карта USD» в $, операция № 7 от «Дом #5, RUB».',
    )
    expect(moduleWords('Счёт «Фонд «USD»» ведётся в EUR.')).toBe('Счёт «Фонд «USD»» ведётся в €.')
  })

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
      ['№ 12, первая запись, сторнирована', true],
      ['№ 13, сторно операции № 12', false],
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
