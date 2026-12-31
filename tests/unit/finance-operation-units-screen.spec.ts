import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { createElement } from 'react'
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
 * The rule, not its cases: whatever changes on the form, the sign beside a number is the
 * currency it is sent in and the one it was typed in, or the field asks and nothing is sent.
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
  counterparties: [{ id: 41, name: 'Сервис' }],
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
const asks = (sum: Sum) => /была в .+ Впишите/.test(place(sum)!.textContent ?? '')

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
async function send(button: RegExp): Promise<Record<string, unknown> | null> {
  const before = vi.mocked(fetch).mock.calls.length
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response(JSON.stringify({ message: 'Отказ.', field: null, breach: null }), { status: 422 }),
  )
  fireEvent.click(screen.getByRole('button', { name: button }))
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
const KIND_NAMES: Record<RegisterEntryKind, string> = {
  expense: 'Расход',
  income: 'Доход',
  transfer: 'Перевод',
  conversion: 'Обмен',
  contribution: 'Взнос',
}

describe('the fee of an exchange (spec 736 EARS-932)', () => {
  async function exchange() {
    const view = render(screenAt('new=conversion'))
    await from('Рублёвый')
    await to('Долларовый')
    type('amount', '900')
    type('paid', '10')
    fireEvent.click(screen.getByRole('button', { name: 'Комиссия' }))
    type('fee', '5')
    expect(sign('fee')).toBe('₽')
    return view
  }

  it('EARS-932: with the accounts swapped it stays as it was typed, and typed anew it is what it shows', async () => {
    await exchange()
    await from('Долларовый')
    await to('Рублёвый')
    expect([sign('fee'), asks('fee')]).toEqual(['₽', false])
    type('amount', '10')
    type('paid', '900')
    expect(await send(SAVE)).toMatchObject({ feeAmount: '500', feeCurrency: 'RUB' })

    type('fee', '')
    const shown = sign('fee')
    type('fee', '7')
    expect(sign('fee')).toBe(shown)
    expect(await send(SAVE)).toMatchObject({
      feeAmount: '700',
      feeCurrency: shown === '$' ? 'USD' : 'RUB',
    })
  })

  it('EARS-932: a transfer turned into an exchange keeps the dollars of its fee', async () => {
    const { rerender } = render(screenAt('new=transfer'))
    await from('Долларовый')
    fireEvent.click(screen.getByRole('button', { name: 'Комиссия' }))
    type('fee', '5')
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Обмен' }))
    rerender(screenAt('new=conversion'))
    await from('Рублёвый')
    await to('Долларовый')
    type('amount', '900')
    type('paid', '10')
    expect([sign('fee'), asks('fee')]).toEqual(['$', false])
    expect(await send(SAVE)).toMatchObject({ feeAmount: '500', feeCurrency: 'USD' })
  })

  it('EARS-932: a third currency asks, and nothing is sent until the fee is typed again', async () => {
    await exchange()
    await from('Евровый')
    type('amount', '9')
    expect(asks('fee')).toBe(true)
    expect(await send(SAVE)).toBeNull()
    type('fee', '6')
    expect(sign('fee')).toBe('€')
    expect(await send(SAVE)).toMatchObject({ feeAmount: '600', feeCurrency: 'EUR' })
  })

  it('EARS-932/945: a recorded fee is held the same way in «Исправить»', async () => {
    const correction: CorrectionView = {
      operationId: 7,
      kind: 'conversion',
      lead: 'Обмен валюты',
      personalFunds: false,
      fixed: [],
      values: {
        occurredOn: '2026-06-01',
        accountId: 1,
        counterAccountId: 2,
        amount: 90_000n,
        currency: 'RUB',
        paidAmount: 1_000n,
        paidCurrency: 'USD',
        feeAmount: 500n,
        feeCurrency: 'RUB',
        purposeId: null,
        projectId: null,
        productId: null,
        counterpartyId: null,
        memberId: null,
      },
    }
    render(screenAt('correct=7', correction))
    fireEvent.change(screen.getByLabelText('Причина исправления'), { target: { value: 'счёт' } })
    await from('Евровый')
    type('amount', '9')
    expect(asks('fee')).toBe(true)
    expect(await send(/^Исправить$/)).toBeNull()
    cleanup()

    render(screenAt('correct=7', correction))
    fireEvent.change(screen.getByLabelText('Причина исправления'), { target: { value: 'счёт' } })
    await from('Долларовый')
    await to('Рублёвый')
    type('amount', '10')
    type('paid', '900')
    expect([sign('fee'), asks('fee')]).toEqual(['₽', false])
    const changes = await send(/^Исправить$/)
    expect(changes).toMatchObject({ currency: 'USD', paidCurrency: 'RUB' })
    // Not touched, it is not among the changes.
    expect(changes).not.toHaveProperty('feeCurrency')
  })
})

describe('every kind and every sum', () => {
  type Move =
    | ['account', Account]
    | ['counterAccount', Account]
    | ['kind', RegisterEntryKind]
    | ['retype', Sum]
  const START: Record<RegisterEntryKind, Move[]> = {
    expense: [['account', 'Рублёвый']],
    income: [['account', 'Рублёвый']],
    contribution: [['account', 'Рублёвый']],
    transfer: [
      ['account', 'Рублёвый'],
      ['counterAccount', 'Запасной'],
    ],
    conversion: [
      ['account', 'Рублёвый'],
      ['counterAccount', 'Долларовый'],
    ],
  }
  const ONE_ACCOUNT: Move[] = [
    ['account', 'Долларовый'],
    ['account', 'Евровый'],
    ['retype', 'amount'],
    ['account', 'Рублёвый'],
    ['account', 'Евровый'],
  ]
  const TWO_ACCOUNTS: Move[] = [
    ['account', 'Долларовый'],
    ['counterAccount', 'Рублёвый'],
    ['account', 'Евровый'],
    ['retype', 'fee'],
    ['counterAccount', 'Евровый'],
    ['account', 'Долларовый'],
    ['retype', 'amount'],
    ['counterAccount', 'Рублёвый'],
    ['account', 'Рублёвый'],
    ['counterAccount', 'Долларовый'],
  ]
  const KINDS = Object.keys(START) as RegisterEntryKind[]

  /** The fee is the least of them: an income cannot be all fee. */
  const NUMBER: Record<Sum, string> = { amount: '100', paid: '90', fee: '5' }

  it.each(KINDS)('EARS-932: %s: the sign is what is sent, or the field asks', async (start) => {
    let kind = start
    const typedIn: Partial<Record<Sum, Code>> = {}
    const { rerender } = render(screenAt(`new=${kind}`))
    const codeOf = (sum: Sum) =>
      (Object.keys(SIGNS) as Code[]).find((code) => SIGNS[code] === sign(sum))
    const write = (sum: Sum, value: string) => {
      type(sum, value)
      typedIn[sum] = codeOf(sum)
    }
    const complete = async () => {
      if (place('purpose') !== null) await pick('purpose', 'Хостинг')
      if (place('project') !== null) await pick('project', 'Школа')
      if (kind === 'contribution') await pick('party', 'Участник')
      const more = screen.queryByRole('button', { name: 'Комиссия' })
      if (more !== null) fireEvent.click(more)
      for (const sum of SUMS) if (input(sum)?.value === '') write(sum, NUMBER[sum])
    }
    const check = async (after: string) => {
      const shown = SUMS.filter((sum) => input(sum) !== null && input(sum)!.value !== '')
      for (const sum of shown) {
        expect(asks(sum) || codeOf(sum) === typedIn[sum], `${after}: ${sum} ${sign(sum)}`).toBe(
          true,
        )
      }
      const body = await send(SAVE)
      if (shown.some(asks)) expect(body, `${after}: sent while asking`).toBeNull()
      if (body === null) return false
      for (const sum of shown) {
        expect([body[CURRENCY_OF[sum]], body[AMOUNT_OF[sum]]], `${after}: ${sum}`).toEqual([
          typedIn[sum],
          `${NUMBER[sum]}00`,
        ])
      }
      return true
    }
    const make = async ([what, value]: Move) => {
      if (what === 'kind') {
        fireEvent.mouseDown(screen.getByRole('tab', { name: KIND_NAMES[value] }))
        rerender(screenAt(`new=${value}`))
        kind = value
      } else if (what === 'retype') {
        if (input(value) !== null) {
          write(value, '1')
          write(value, NUMBER[value])
        }
      } else if (place(what) !== null) await pick(what, value)
    }

    for (const move of START[kind]) await make(move)
    await complete()
    expect(await check('at the start')).toBe(true)
    const moves: Move[] = [
      ...(START[kind].length === 1 ? ONE_ACCOUNT : TWO_ACCOUNTS),
      ...KINDS.filter((next) => next !== start).flatMap((next): Move[] => [
        ['kind', next],
        ['account', 'Рублёвый'],
        ['counterAccount', 'Долларовый'],
      ]),
      ['kind', start],
    ]
    for (const move of moves) {
      await make(move)
      if (move[0] === 'kind') await complete()
      await check(`${start} → ${move.join(' ')}`)
    }
    expect(within(document.body).getByRole('button', { name: SAVE })).toBeTruthy()
  })
})
