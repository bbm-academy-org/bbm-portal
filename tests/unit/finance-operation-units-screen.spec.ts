import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  CorrectionView,
  EntryOptions,
} from '@/app/(platform)/p/(workspace)/finance/operations/entry-form-model'
import type { RegisterView } from '@/app/(platform)/p/(workspace)/finance/operations/operations-view'
import { OperationsScreen } from '@/app/(platform)/p/(workspace)/finance/operations/OperationsScreen'
import { parseRegisterAddress, type RegisterEntryKind } from '@/lib/finance/register/address'

/**
 * A sum keeps the currency it was typed or recorded in — spec 736 EARS-932 (issue #389).
 * The rule, not its cases: a number is sent in the currency it was typed or recorded in, and
 * that is the sign beside it. Where the form comes to ask for another one, the number leaves
 * its field, and nothing is sent until the empty field is answered.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/p/finance/operations',
}))
configure({ asyncUtilTimeout: 5_000 })
vi.setConfig({ testTimeout: 60_000 })

const SIGNS = { RUB: '₽', USD: '$', EUR: '€' } as const
type Code = keyof typeof SIGNS
const ACCOUNTS = { Рублёвый: 'RUB', Долларовый: 'USD', Евровый: 'EUR', Запасной: 'RUB' } as const
type Account = keyof typeof ACCOUNTS
const ENTRY: EntryOptions = {
  today: '2026-06-10',
  currencies: (['RUB', 'USD', 'EUR'] as const).map((code) => ({
    code,
    precision: 2,
    archived: false,
  })),
  accounts: Object.entries(ACCOUNTS).map(([name, currency], index) => ({
    id: index + 1,
    name,
    currency,
    balance: '0',
    archived: false,
  })),
  purposes: [
    { id: 11, name: 'Хостинг', article: 'Сервисы', binding: 'forbidden', archived: false },
  ],
  projects: [{ id: 21, name: 'Школа', archived: false }],
  products: [],
  counterparties: [
    { id: 41, name: 'Сервис' },
    { id: 42, name: 'Другой' },
  ],
  members: [{ id: 51, name: 'Участник' }],
}
const line = { value: '', name: '', sum: '0', reason: null, marks: [] }
const REGISTER: RegisterView = {
  today: ENTRY.today,
  todayText: '10 июня 2026',
  state: 'empty-ledger',
  notFound: [],
  figure: null,
  valuesAvailable: true,
  count: '',
  ahead: null,
  sums: [],
  account: null,
  groups: [],
  panel: { articles: [], none: line, fees: line },
  page: 1,
  pages: 1,
  operations: 0,
}

const screenAt = (query: string, correction: CorrectionView | null = null) =>
  createElement(OperationsScreen, {
    address: parseRegisterAddress(new URLSearchParams(query)),
    register: REGISTER,
    card: null,
    options: { projects: [], products: [], accounts: [], counterparties: [], currencies: [] },
    rights: { enter: true, post: true, waiting: true, accounts: true },
    entry: ENTRY,
    correction,
    waiting: [],
  })

type Sum = 'amount' | 'paid' | 'fee'
const SUMS: readonly Sum[] = ['amount', 'paid', 'fee']
const CURRENCY_OF = { amount: 'currency', paid: 'paidCurrency', fee: 'feeCurrency' } as const
const AMOUNT_OF = { amount: 'amount', paid: 'paidAmount', fee: 'feeAmount' } as const
const place = (control: string) =>
  document.querySelector<HTMLElement>(`[data-control="${control}"]`)
const input = (sum: Sum) => place(sum)?.querySelector('input') ?? null
/** What stands beside the number, be it a sign or the choice of one. */
const sign = (sum: Sum) => {
  const group = input(sum)!.parentElement!
  return (group.querySelector('[role=combobox]') ?? group).textContent
}
const type = (sum: Sum, value: string) => fireEvent.change(input(sum)!, { target: { value } })
/** The question of an empty field: «Было 100 ₽, а счёт в €. Впишите сумму в €.» */
const question = (sum: Sum) => /Было .+\. Впишите .+\./.exec(place(sum)!.textContent ?? '')?.[0]
const value = (sum: Sum) => input(sum)!.value

const pick = (control: string, name: string) =>
  waitFor(() => {
    const field = place(control)!.querySelector<HTMLElement>('[role=combobox]')!
    if (field.textContent !== name) {
      fireEvent.click(field)
      fireEvent.click(screen.getByRole('option', { name: new RegExp(`^${name}`) }))
    }
    expect(place(control)!.querySelector('[role=combobox]')!.textContent).toBe(name)
  })
const from = (name: Account) => pick('account', name)
const to = (name: Account) => pick('counterAccount', name)

/** Sends the form; null where it asked instead. The refusal keeps it open. */
async function send(button: RegExp, byKeys = false): Promise<Record<string, unknown> | null> {
  const before = vi.mocked(fetch).mock.calls.length
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response(JSON.stringify({ message: 'Отказ.', field: null, breach: null }), { status: 422 }),
  )
  if (byKeys) fireEvent.keyDown(input('amount')!, { key: 'Enter', ctrlKey: true })
  else fireEvent.click(screen.getByRole('button', { name: button }))
  if (vi.mocked(fetch).mock.calls.length === before) {
    vi.mocked(fetch).mockReset()
    return null
  }
  await screen.findByText('Отказ.')
  const [, init] = vi.mocked(fetch).mock.lastCall as [string, RequestInit]
  const body = JSON.parse(init.body as string) as Record<string, Record<string, unknown>>
  return body.values ?? body.changes!
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn())
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
      }) as unknown as MediaQueryList,
  )
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const SAVE = /^Сохранить$/
const CORRECT = /^Исправить$/
const KIND_NAMES: Record<RegisterEntryKind, string> = {
  expense: 'Расход',
  income: 'Доход',
  transfer: 'Перевод',
  conversion: 'Обмен',
  contribution: 'Взнос',
}
type Values = CorrectionView['values']
const EMPTY: Values = {
  occurredOn: '2026-06-01',
  accountId: 1,
  counterAccountId: null,
  amount: 0n,
  currency: 'RUB',
  paidAmount: null,
  paidCurrency: null,
  feeAmount: null,
  feeCurrency: null,
  purposeId: null,
  projectId: null,
  productId: null,
  counterpartyId: null,
  memberId: null,
}
const correctionOf = (kind: RegisterEntryKind, values: Partial<Values>): CorrectionView => ({
  operationId: 7,
  kind,
  lead: '',
  personalFunds: false,
  fixed: [],
  values: { ...EMPTY, ...values },
})
const correcting = (kind: RegisterEntryKind, values: Partial<Values>) => {
  render(screenAt('correct=7', correctionOf(kind, values)))
  fireEvent.change(screen.getByLabelText('Причина исправления'), { target: { value: 'счёт' } })
}
/** Chooses in a list beside a number. */
const choose = async (label: string, option: string) => {
  fireEvent.click(screen.getByRole('combobox', { name: label }))
  fireEvent.click(
    await screen.findByRole('option', { name: (name) => name.split(',')[0] === option }),
  )
}
const EXCHANGED = {
  amount: 90_000n,
  counterAccountId: 2,
  paidAmount: 1_000n,
  paidCurrency: 'USD',
  feeAmount: 500n,
  feeCurrency: 'RUB',
}

describe('no key lets the old number through (EARS-932)', () => {
  /** Whatever is pressed in the asking field, it is still empty, still asks, and sends nothing. */
  async function holds(sum: Sum, button: RegExp, words: string) {
    expect([value(sum), question(sum)]).toEqual(['', words])
    type(sum, ' ')
    fireEvent.blur(input(sum)!)
    expect([value(sum), question(sum)]).toEqual(['', words])
    expect(await send(button)).toBeNull()
    expect(await send(button, true)).toBeNull()
    // Typed and taken away again, it is no answer either.
    type(sum, '7')
    type(sum, '')
    expect([value(sum), question(sum)]).toEqual(['', words])
    expect(await send(button)).toBeNull()
  }

  it('an income, its account changed', async () => {
    render(screenAt('new=income'))
    await from('Рублёвый')
    await pick('project', 'Школа')
    type('amount', '100')
    await from('Евровый')
    await holds('amount', SAVE, 'Было 100 ₽, а счёт в €. Впишите сумму в €.')
    // Its account back, the sum is back; and an edit that ends on the same number is the same sum.
    await from('Рублёвый')
    expect([value('amount'), sign('amount'), question('amount')]).toEqual(['100', '₽', undefined])
    type('amount', '1001')
    type('amount', '100')
    expect(await send(SAVE)).toMatchObject({ amount: '10000', currency: 'RUB' })
    await from('Евровый')
    type('amount', '100')
    expect(await send(SAVE)).toMatchObject({ amount: '10000', currency: 'EUR' })
  })

  it('«Исправить», a recorded sum', async () => {
    correcting('income', { amount: 1_420_000n, projectId: 21 })
    await from('Евровый')
    await holds('amount', CORRECT, 'Было 14 200 ₽, а счёт в €. Впишите сумму в €.')
    type('amount', '150')
    expect(await send(CORRECT)).toMatchObject({ amount: '15000', currency: 'EUR', accountId: 3 })
  })

  it('the fee of an exchange, and one that is not there any more is said to be', async () => {
    for (const correction of [false, true]) {
      if (correction) correcting('conversion', EXCHANGED)
      else {
        render(screenAt('new=conversion'))
        await from('Рублёвый')
        await to('Долларовый')
        type('amount', '900')
        type('paid', '10')
        fireEvent.click(screen.getByRole('button', { name: 'Комиссия' }))
        type('fee', '5')
      }
      const button = correction ? CORRECT : SAVE
      await from('Евровый')
      type('amount', '9')
      await holds('fee', button, 'Было 5 ₽, а счёт в €. Впишите комиссию в €.')
      fireEvent.click(screen.getByRole('button', { name: 'Убрать комиссию' }))
      expect(await send(button)).toMatchObject({ feeAmount: null, feeCurrency: null })
      cleanup()
    }
  })

  it('a recorded fee is not «no fee» after a number typed, left and deleted', async () => {
    correcting('income', { amount: 1_000n, feeAmount: 500n, feeCurrency: 'RUB', projectId: 21 })
    await from('Евровый')
    type('amount', '9')
    type('fee', '3')
    fireEvent.blur(input('fee')!)
    type('fee', '')
    expect(question('fee')).toBe('Было 5 ₽, а счёт в €. Впишите комиссию в €.')
    expect(screen.getByRole('button', { name: 'Убрать комиссию' })).toBeTruthy()
    expect(await send(CORRECT)).toBeNull()
  })

  it('what is no number does not take the place of the sum that was', async () => {
    render(screenAt('new=income'))
    await from('Рублёвый')
    type('amount', '100')
    await from('Евровый')
    type('amount', '5€')
    fireEvent.blur(input('amount')!)
    await from('Рублёвый')
    expect([value('amount'), sign('amount'), question('amount')]).toEqual(['100', '₽', undefined])
  })

  it('the question describes its field, and the focus stays in the form after «убрать»', async () => {
    correcting('conversion', EXCHANGED)
    await from('Евровый')
    const described = input('fee')!.getAttribute('aria-describedby')!.split(' ')
    expect(described.map((id) => document.getElementById(id)?.textContent)).toContain(
      'Было 5 ₽, а счёт в €. Впишите комиссию в €.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Убрать комиссию' }))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Комиссия' })),
    )
  })

  it('what a dollar bill took from the account', async () => {
    const bill = { amount: 1_000n, currency: 'EUR', paidAmount: 9_000n, paidCurrency: 'USD' }
    correcting('expense', { ...bill, accountId: 2, purposeId: 11, projectId: 21 })
    await from('Рублёвый')
    await holds('paid', CORRECT, 'Было 90 $, а счёт в ₽. Впишите сумму в ₽.')
  })

  it('a currency chosen by hand in the sum’s own list says what the number is in', async () => {
    render(screenAt('new=expense'))
    await from('Рублёвый')
    await pick('purpose', 'Хостинг')
    await pick('project', 'Школа')
    type('amount', '100')
    fireEvent.click(screen.getByRole('button', { name: 'Комиссия' }))
    type('fee', '5')
    await choose('Валюта документа', 'USD')
    expect([value('amount'), sign('amount'), question('amount')]).toEqual(['100', '$', undefined])
    // Only this sum: what the account was charged is asked, and the fee stays the account's.
    expect([value('paid'), value('fee'), sign('fee')]).toEqual(['', '5', '₽'])
    type('paid', '9000')
    expect(await send(SAVE)).toMatchObject({
      amount: '10000',
      currency: 'USD',
      paidAmount: '900000',
      paidCurrency: 'RUB',
      feeAmount: '500',
      feeCurrency: 'RUB',
    })
    cleanup()

    correcting('conversion', EXCHANGED)
    await choose('Валюта комиссии', '$')
    expect([value('fee'), sign('fee'), question('fee')]).toEqual(['5', '$', undefined])
    expect(await send(CORRECT)).toEqual({ feeCurrency: 'USD' })
  })

  it('and answers for a sum that had to leave its field', async () => {
    correcting('conversion', EXCHANGED)
    await from('Евровый')
    expect(question('fee')).toBe('Было 5 ₽, а счёт в €. Впишите комиссию в €.')
    // The kit sends an empty value by itself as the lists change: no answer of the person's.
    expect(value('fee')).toBe('')
    await choose('Валюта комиссии', '$')
    expect([value('fee'), sign('fee'), question('fee')]).toEqual(['5', '$', undefined])
    type('amount', '9')
    expect(await send(CORRECT)).toMatchObject({ currency: 'EUR', feeCurrency: 'USD' })
  })

  const last = (accountId: number) =>
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          operationId: 9,
          occurredOn: '2026-05-20',
          values: { accountId, purposeId: null, projectId: 21, productId: null },
        }),
      ),
    )

  it('an account taken back with its payee gives the sum back', async () => {
    const { rerender } = render(screenAt('new=expense'))
    type('amount', '100')
    last(3)
    await pick('party', 'Сервис')
    await waitFor(() => expect(sign('paid')).toBe('€'))
    // A bill in roubles from a euro account; as an income it would be in euros.
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Доход' }))
    rerender(screenAt('new=income'))
    expect([value('amount'), question('amount')]).toEqual([
      '',
      'Было 100 ₽, а счёт в €. Впишите сумму в €.',
    ])
    vi.mocked(fetch).mockResolvedValueOnce(new Response('null'))
    await pick('party', 'Другой')
    expect([value('amount'), sign('amount'), question('amount')]).toEqual(['100', '₽', undefined])
  })

  it('turned into an expense, a sum is of a document in its own currency', async () => {
    const { rerender } = render(screenAt('new=income'))
    await from('Евровый')
    type('amount', '100')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Расход' }))
    rerender(screenAt('new=expense'))
    expect([value('amount'), sign('amount'), question('amount')]).toEqual(['100', '€', undefined])
  })

  it('the question of an expense says that the currency is the document’s, not the account’s', async () => {
    const { rerender } = render(screenAt('new=income'))
    await from('Рублёвый')
    type('amount', '100')
    await from('Евровый')
    type('amount', '5')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Расход' }))
    rerender(screenAt('new=expense'))
    type('amount', '')
    await from('Рублёвый')
    expect(question('amount')).toBe('Было 100 ₽, а документ в €. Впишите сумму в €.')
  })

  it('a payee does not choose an account that would send the sum away', async () => {
    render(screenAt('new=income'))
    last(3)
    await pick('party', 'Сервис')
    await waitFor(() => expect(sign('amount')).toBe('€'))
    type('amount', '40')
    vi.mocked(fetch).mockResolvedValueOnce(new Response('null'))
    await pick('party', 'Другой')
    expect([value('amount'), sign('amount'), question('amount')]).toEqual(['40', '€', undefined])
    last(2)
    await pick('party', 'Сервис')
    await screen.findByText(/^Подставлено/)
    expect(place('account')!.querySelector('[role=combobox]')!.textContent).toBe('Выберите')
    last(3)
    await pick('party', 'Другой')
    await waitFor(() =>
      expect(place('account')!.querySelector('[role=combobox]')!.textContent).toBe('Евровый'),
    )
    expect(await send(SAVE)).toMatchObject({ amount: '4000', currency: 'EUR', accountId: 3 })
  })
})

/**
 * The walk: every kind through every account, list and kind there is. Each question is
 * answered and each step ends in a request, whose sums are what was typed, in the currency
 * it was typed in.
 */
describe('every kind and every sum, answered and sent (EARS-932)', () => {
  type Move =
    | ['account' | 'counterAccount', Account]
    | ['currency' | 'feeCurrency', Code]
    | ['kind', RegisterEntryKind]
    /** Leaves the questions of the moves before it unanswered up to here. */
    | ['look']
  const TWO: RegisterEntryKind[] = ['transfer', 'conversion']
  const KINDS = Object.keys(KIND_NAMES) as RegisterEntryKind[]
  const stepsOf = (kind: RegisterEntryKind): Move[][] =>
    kind === 'conversion'
      ? [
          [
            ['account', 'Долларовый'],
            ['counterAccount', 'Рублёвый'],
          ],
          [['account', 'Евровый']],
          [['counterAccount', 'Долларовый']],
          [['feeCurrency', 'USD']],
          [['account', 'Рублёвый'], ['look'], ['account', 'Евровый']],
          [['feeCurrency', 'EUR']],
          // The fee is asked for in the account's currency, and answered with the other one.
          [
            ['account', 'Рублёвый'],
            ['feeCurrency', 'USD'],
          ],
          [['account', 'Евровый']],
          [['counterAccount', 'Запасной']],
          [
            ['account', 'Рублёвый'],
            ['counterAccount', 'Долларовый'],
          ],
        ]
      : kind === 'transfer'
        ? [
            [['account', 'Долларовый']],
            [['counterAccount', 'Евровый']],
            [['account', 'Рублёвый'], ['look'], ['account', 'Долларовый']],
            [['account', 'Рублёвый']],
          ]
        : [
            [['account', 'Долларовый']],
            ...(kind === 'expense'
              ? ([
                  [['currency', 'USD']],
                  [['account', 'Евровый']],
                  [['currency', 'EUR']],
                  [['account', 'Рублёвый'], ['look'], ['account', 'Евровый']],
                ] satisfies Move[][])
              : ([
                  [['account', 'Рублёвый'], ['look'], ['account', 'Долларовый']],
                  [['account', 'Евровый']],
                ] satisfies Move[][])),
            [['account', 'Рублёвый']],
          ]

  class Walk {
    readonly sums: Partial<Record<Sum, { number: string; code: Code }>> = {}
    sent = 0
    private next = 0
    constructor(
      private readonly button: RegExp,
      private readonly recorded: Values | null = null,
    ) {
      if (recorded === null) return
      for (const sum of SUMS) {
        const amount = recorded[AMOUNT_OF[sum]]
        const code = recorded[CURRENCY_OF[sum]] as Code | null
        if (amount !== null && code !== null) {
          this.sums[sum] = { number: String(amount / 100n), code }
        }
      }
    }
    private code(sum: Sum): Code {
      const shown = sign(sum)
      return (Object.keys(SIGNS) as Code[]).find((code) => SIGNS[code] === shown)!
    }
    write(sum: Sum) {
      // An income has to be more than its fee.
      const number = String({ amount: 1000, paid: 500, fee: 10 }[sum] + ++this.next)
      const code = this.code(sum)
      if (this.next % 2 === 0) type(sum, '8')
      if (this.next % 3 === 0) type(sum, '')
      type(sum, number)
      if (this.next % 2 === 1) type(sum, `${number},`)
      this.sums[sum] = { number, code }
    }
    /** Chosen by hand in the sum's own list: the number is said to be in it. */
    say(sum: Sum, code: Code) {
      const typed = this.sums[sum]
      if (typed !== undefined) this.sums[sum] = { ...typed, code }
    }
    /** What stands on the form is what was typed, or its field is empty and names it. */
    look(at: string) {
      for (const sum of SUMS) {
        const typed = this.sums[sum]
        if (input(sum) === null || typed === undefined) continue
        const { number, code } = typed
        if (value(sum) !== '') {
          const plain = value(sum).replace(/\s|,$/g, '')
          expect([plain, sign(sum)], `${at}: ${sum}`).toEqual([number, SIGNS[code]])
        } else {
          const asked = question(sum)?.replace(/(\d)\s(?=\d)/g, '$1')
          expect(asked, `${at}: ${sum}`).toContain(`Было ${number} ${SIGNS[code]},`)
          // It has a reason to stand only while the form cannot show that currency: an
          // exchange shows its fee in either account's, everything else what is beside it.
          const shows =
            sum === 'fee' && place('counterAccount') !== null && place('paid') !== null
              ? (['account', 'counterAccount'] as const).map(currencyAt)
              : [sign(sum)]
          expect(shows, `${at}: ${sum} asks for nothing`).not.toContain(SIGNS[code])
        }
      }
    }
    async settle(at: string) {
      this.look(at)
      if (SUMS.some((sum) => input(sum) !== null && question(sum) !== undefined)) {
        expect(await send(this.button), `${at}: sent while asking`).toBeNull()
      }
      for (const [control, name] of [
        ['purpose', 'Хостинг'],
        ['project', 'Школа'],
      ] as const) {
        if (place(control) !== null) await pick(control, name)
      }
      if (/Кто внёс/.test(place('party')?.textContent ?? '')) await pick('party', 'Участник')
      const more = screen.queryByRole('button', { name: 'Комиссия' })
      if (more !== null) fireEvent.click(more)
      for (const sum of SUMS) if (input(sum)?.value === '') this.write(sum)
      const body = await send(this.button, this.next % 2 === 0)
      expect(body, `${at}: not sent`).not.toBeNull()
      this.sent += 1
      const inForce = { ...plainly(this.recorded), ...body }
      for (const sum of SUMS) {
        if (input(sum) === null) continue
        const { number, code } = this.sums[sum]!
        expect([inForce[AMOUNT_OF[sum]], inForce[CURRENCY_OF[sum]]], `${at}: ${sum}`).toEqual([
          `${number}00`,
          code,
        ])
      }
      this.look(`${at}, sent`)
    }
  }
  const plainly = (values: Values | null): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(values ?? {}).map(([field, one]) => [
        field,
        typeof one === 'bigint' ? one.toString() : one,
      ]),
    )
  /** The sign of the account chosen there. */
  const currencyAt = (control: 'account' | 'counterAccount') => {
    const name = place(control)!.querySelector('[role=combobox]')!.textContent as Account
    return SIGNS[ACCOUNTS[name]]
  }
  const move = async ([what, to]: Move, rerender: (ui: React.ReactElement) => void) => {
    if (what === 'kind') {
      fireEvent.mouseDown(screen.getByRole('tab', { name: KIND_NAMES[to] }))
      rerender(screenAt(`new=${to}`))
    } else if (what === 'currency') await choose('Валюта документа', to)
    else if (what === 'feeCurrency') await choose('Валюта комиссии', SIGNS[to])
    else if (what !== 'look') await pick(what, to)
  }

  it.each(KINDS)('entering: %s, then every other kind and back', async (start) => {
    const { rerender } = render(screenAt(`new=${start}`))
    const walk = new Walk(SAVE)
    await from('Рублёвый')
    if (TWO.includes(start)) await to(start === 'transfer' ? 'Запасной' : 'Долларовый')
    await walk.settle('at the start')
    const steps: Move[][] = [
      ...stepsOf(start),
      ...KINDS.filter((next) => next !== start).flatMap((next): Move[][] => [
        [
          ['kind', next],
          ['look'],
          ['account', 'Евровый'],
          ...(TWO.includes(next) ? ([['counterAccount', 'Рублёвый']] satisfies Move[]) : []),
        ],
        [['kind', start], ['look'], ['account', 'Рублёвый']],
      ]),
    ]
    for (const step of steps) {
      const at = step.map((one) => one.join(' ')).join(', ')
      for (const one of step) {
        await move(one, rerender)
        // The document of an expense is in whatever currency its sum was.
        if (one[0] === 'kind' && one[1] === 'expense') {
          expect(question('amount'), at).toBeUndefined()
        }
        if (one[0] === 'look') walk.look(at)
        if (one[0] === 'currency') walk.say('amount', one[1])
        if (one[0] === 'feeCurrency') walk.say('fee', one[1])
      }
      // Coming back, an exchange is left with one account twice unless the other moves too.
      const [one, other] = ['account', 'counterAccount'].map(
        (control) => place(control)?.querySelector('[role=combobox]')?.textContent,
      )
      if (one === other) await to('Долларовый')
      await walk.settle(at)
    }
    expect(walk.sent).toBe(steps.length + 1)
  })

  const RECORDED: Record<RegisterEntryKind, Partial<Values>> = {
    expense: {
      amount: 1_000n,
      currency: 'USD',
      paidAmount: 90_000n,
      paidCurrency: 'RUB',
      feeAmount: 500n,
      feeCurrency: 'RUB',
      purposeId: 11,
      projectId: 21,
    },
    income: { amount: 1_420_000n, feeAmount: 500n, feeCurrency: 'RUB', projectId: 21 },
    transfer: { amount: 80_000n, counterAccountId: 4, feeAmount: 500n, feeCurrency: 'RUB' },
    conversion: EXCHANGED,
    contribution: { amount: 300_000n, memberId: 51 },
  }

  it.each(KINDS)('«Исправить»: %s', async (kind) => {
    const { values } = correctionOf(kind, RECORDED[kind])
    correcting(kind, RECORDED[kind])
    const walk = new Walk(CORRECT, values)
    walk.look('as recorded')
    const steps = stepsOf(kind)
    for (const step of steps) {
      const at = step.map((one) => one.join(' ')).join(', ')
      for (const one of step) {
        await move(one, () => undefined)
        if (one[0] === 'look') walk.look(at)
        if (one[0] === 'currency') walk.say('amount', one[1])
        if (one[0] === 'feeCurrency') walk.say('fee', one[1])
      }
      await walk.settle(at)
    }
    expect(walk.sent).toBe(steps.length)
  })
})

describe('the first field takes the focus of a form that nobody has begun (EARS-932)', () => {
  /** The page as the server sent it, the person's first act on it, and the page coming alive. */
  const comesAlive = async (begin: (page: HTMLElement) => void) => {
    const container = document.body.appendChild(document.createElement('div'))
    container.innerHTML = renderToString(screenAt('new=income'))
    begin(container)
    render(screenAt('new=income'), { container, hydrate: true })
    await waitFor(() => expect(vi.mocked(window.matchMedia)).toHaveBeenCalled())
    return document.activeElement
  }
  const list = () => place('account')!.querySelector<HTMLElement>('[role=combobox]')!

  it('it does, wherever else the focus is', async () => {
    const outside = document.body.appendChild(document.createElement('button'))
    expect(await comesAlive(() => outside.focus())).toBe(input('amount'))
    outside.remove()
  })

  it('it is the sum, and the first account where there are two', async () => {
    for (const kind of ['expense', 'income', 'contribution', 'transfer', 'conversion']) {
      render(screenAt(`new=${kind}`))
      const first = kind === 'transfer' || kind === 'conversion' ? list() : input('amount')
      expect(document.activeElement, kind).toBe(first)
      cleanup()
    }
  })

  it('a list opened right after the form came alive stays open and keeps the focus', async () => {
    render(screenAt('new=income'))
    // The press that waited for the page is handled next, before any timer.
    fireEvent.click(list())
    const search = screen.getByRole('dialog').querySelector('input')!
    act(() => search.focus())
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(list().getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(search)
  })

  it('it does not take it from a field, nor from a list that is open', async () => {
    expect(await comesAlive(() => list().focus())).toBe(list())
    cleanup()
    const search = document.body.appendChild(document.createElement('input'))
    const kept = await comesAlive(() => {
      list().setAttribute('aria-expanded', 'true')
      search.focus()
    })
    expect(kept).toBe(search)
    search.remove()
  })
})
