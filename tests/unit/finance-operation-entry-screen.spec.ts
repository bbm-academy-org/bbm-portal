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

import type { EntryOptions } from '@/app/(platform)/p/(workspace)/finance/operations/entry-form-model'
import type {
  CardView,
  RegisterView,
  WaitingView,
} from '@/app/(platform)/p/(workspace)/finance/operations/operations-view'
import { OperationsScreen } from '@/app/(platform)/p/(workspace)/finance/operations/OperationsScreen'
import { parseRegisterAddress } from '@/lib/finance/register/address'

/**
 * The forms and lists of entry and correction on the page — spec 736 §B/§C (issue #389):
 * what stands where, what each answer of the module does to it. Names and sums are invented.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/p/finance/operations',
}))

// A query by role over the whole page takes jsdom a good part of the default second.
configure({ asyncUtilTimeout: 5_000 })

const REGISTER: RegisterView = {
  today: '2026-06-10',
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
  panel: {
    articles: [],
    none: { value: 'none', name: 'Без статьи', sum: '0', reason: null, marks: [] },
    fees: { value: '', name: 'Комиссии к операциям', sum: '0', reason: null, marks: [] },
  },
  page: 1,
  pages: 1,
  operations: 0,
}
const ENTRY: EntryOptions = {
  today: '2026-06-10',
  currencies: [
    { code: 'RUB', precision: 2, archived: false },
    { code: 'USD', precision: 2, archived: false },
  ],
  accounts: [
    { id: 1, name: 'Основной', currency: 'RUB', balance: '100 ₽', archived: false },
    { id: 3, name: 'Долларовый', currency: 'USD', balance: '10 $', archived: false },
    { id: 2, name: 'Старый', currency: 'RUB', balance: '0 ₽', archived: true },
  ],
  purposes: [
    { id: 11, name: 'Хостинг', article: 'Сервисы', binding: 'forbidden', archived: false },
  ],
  projects: [{ id: 21, name: 'Школа', archived: false }],
  products: [],
  counterparties: [{ id: 41, name: 'Пример сервиса' }],
  members: [{ id: 51, name: 'Участник' }],
}
const CARD: CardView = {
  id: 7,
  kind: 'expense',
  who: 'Пример сервиса',
  unnamed: false,
  marks: [],
  purpose: 'Хостинг',
  article: 'Сервисы',
  project: 'Школа',
  from: 'Основной',
  to: null,
  amount: '−100 ₽',
  amountTo: null,
  document: null,
  value: { text: null, reason: null, marks: [], fee: null },
  source: 'вручную',
  documented: true,
  positive: false,
  struck: false,
  ahead: false,
  lead: 'Расход, 1 июня 2026',
  facts: [],
  steps: [],
  counterparty: null,
  request: null,
  note: null,
  noteHidden: false,
  documents: { count: 0, files: [] },
  history: [],
  closed: null,
  acts: { correct: true, cancel: true, close: false, unavailable: null },
}
const CORRECTION = {
  operationId: 7,
  kind: 'expense' as const,
  lead: 'Расход, 1 июня 2026',
  personalFunds: false,
  fixed: [{ label: 'Подал', value: 'Участник' }],
  values: {
    occurredOn: '2026-06-01',
    accountId: 2,
    counterAccountId: null,
    amount: 10_000n,
    currency: 'RUB',
    paidAmount: null,
    paidCurrency: null,
    feeAmount: null,
    feeCurrency: null,
    purposeId: 11,
    projectId: 21,
    productId: null,
    counterpartyId: 41,
    memberId: null,
  },
}
const WAITING: WaitingView = {
  itemId: 90,
  kind: 'expense',
  who: 'Пример сервиса',
  purpose: 'Хостинг',
  date: '1 июн',
  project: 'Школа',
  from: 'Основной',
  to: null,
  amount: '100 ₽',
  amountTo: null,
  fee: null,
  filed: { by: 'Участник', at: '01.06.2026 12:00' },
  note: null,
  documents: [],
  waits: ['проведения'],
  acts: { attach: true, approve: false, post: true, refuse: true },
}
const ALL = { enter: true, post: true, waiting: true, accounts: true }

const show = (query: string, patch: Partial<Parameters<typeof OperationsScreen>[0]> = {}) =>
  render(
    createElement(OperationsScreen, {
      address: parseRegisterAddress(new URLSearchParams(query)),
      register: REGISTER,
      card: null,
      options: { projects: [], products: [], accounts: [], counterparties: [], currencies: [] },
      rights: ALL,
      entry: ENTRY,
      correction: null,
      waiting: [],
      ...patch,
    }),
  )
const went = (how: 'push' | 'replace') => {
  const [href] = router[how].mock.lastCall as [string]
  return Object.fromEntries(new URL(href, 'http://portal').searchParams)
}
const answer = (status: number, body: unknown) =>
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(body), { status }))
const sent = (index = -1) => {
  const [url, init] = vi.mocked(fetch).mock.calls.at(index) as [string, RequestInit]
  return { url, body: JSON.parse(init.body as string) as Record<string, unknown> }
}
const amount = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Сумма' })
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } })
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
/** The focus a closed overlay gives back a moment later can close the list just opened. */
const pick = (label: string, name: string) =>
  waitFor(() => {
    const field = screen.getByRole('combobox', { name: label })
    if (field.textContent !== name) {
      fireEvent.click(field)
      fireEvent.click(screen.getByRole('option', { name: new RegExp(name) }))
    }
    expect(screen.getByRole('combobox', { name: label }).textContent).toBe(name)
  })
const refusal = (message: string, field: string | null = null, breach: unknown = null) => ({
  message,
  field,
  breach,
})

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

vi.setConfig({ testTimeout: 20_000 })

describe('«Новая операция» (spec 736 EARS-921, 927, 928, 931, 932)', () => {
  async function filled() {
    show('project=3&new=expense')
    type(amount(), '100')
    await pick('Назначение', 'Хостинг')
    await pick('Проект', 'Школа')
    await pick('Счёт', 'Основной')
  }

  it('EARS-921: is offered to who enters, and an archived account is not', async () => {
    show('')
    press('Новая операция')
    expect(went('push')).toEqual({ new: 'expense' })
    cleanup()
    show('', { rights: { ...ALL, enter: false } })
    expect(screen.queryByRole('button', { name: 'Новая операция' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Ждут проведения/ })).toBeTruthy()
    cleanup()
    show('new=expense')
    fireEvent.click(screen.getByRole('combobox', { name: 'Счёт' }))
    expect(await screen.findByRole('option', { name: /Основной/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /Старый/ })).toBeNull()
  })

  it('EARS-931: empty fields are all named at once and nothing is sent', () => {
    show('new=expense')
    press('Сохранить')
    for (const words of [/Укажите сумму/, /Укажите счёт/, /Укажите назначение/, /Укажите проект/]) {
      expect(screen.getByText(words)).toBeTruthy()
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('EARS-931: a refusal stands at the field it names and keeps the rest; the key stays the same', async () => {
    await filled()
    answer(422, refusal('Проект «Школа» в архиве (EARS-308).', 'projectId'))
    press('Сохранить')
    expect(await screen.findByText('Проект «Школа» в архиве.')).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Проект' }).getAttribute('aria-invalid')).toBe(
      'true',
    )
    expect(amount().value).toBe('100')
    const first = sent()
    expect(first.url).toBe('/p/finance/api/operations')
    expect(first.body).toMatchObject({
      kind: 'expense',
      confirmSimilar: false,
      values: { amount: '10000', currency: 'RUB', accountId: 1, occurredOn: '2026-06-10' },
    })

    // A lost answer: the same key again, so nothing is recorded twice (EARS-927).
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('network'))
    press('Сохранить')
    expect(await screen.findByText(/Портал не ответил/)).toBeTruthy()
    answer(200, {
      status: 'recorded',
      itemId: 5,
      operationId: 12,
      waitsFor: [],
      repeated: true,
      changed: false,
    })
    press('Сохранить')
    await waitFor(() => expect(went('replace')).toEqual({ project: '3', op: '12' }))
    expect(sent().body.entryKey).toBe(first.body.entryKey)
    expect(router.refresh).toHaveBeenCalled()
  })

  it('EARS-928: a similar operation is shown and asks; agreed to, it is sent as another one', async () => {
    await filled()
    answer(200, {
      status: 'similar',
      similar: [
        {
          itemId: 4,
          operationId: 9,
          source: 'manual',
          occurredOn: '2026-06-09',
          amount: '10000',
          currency: 'RUB',
          paidAmount: null,
          paidCurrency: null,
          counterparty: 'Пример сервиса',
          note: null,
        },
      ],
    })
    press('Сохранить')
    const asked = within(await screen.findByRole('alertdialog'))
    const link = asked.getByRole('link', { name: 'Операция № 9, 9 июня 2026' })
    // The form is not left for a look at it.
    expect(link.getAttribute('target')).toBe('_blank')
    answer(200, {
      status: 'recorded',
      itemId: 5,
      operationId: null,
      waitsFor: ['document', 'approval'],
      repeated: false,
      changed: false,
    })
    fireEvent.click(asked.getByRole('button', { name: 'Это другая, сохранить' }))
    await waitFor(() => expect(went('replace')).toEqual({ project: '3', view: 'waiting' }))
    expect(sent().body.confirmSimilar).toBe(true)
  })

  it('EARS-931/932: «и ввести ещё» leaves an empty form with a key of its own', async () => {
    await filled()
    const recorded = {
      status: 'recorded',
      itemId: 5,
      operationId: 12,
      waitsFor: [],
      repeated: false,
      changed: false,
    }
    answer(200, recorded)
    press('Сохранить и ввести ещё')
    await waitFor(() => expect(amount().value).toBe(''))
    expect(router.replace).not.toHaveBeenCalled()
    expect(router.refresh).toHaveBeenCalled()
    expect(screen.getByRole('combobox', { name: 'Назначение' }).textContent).toBe('Выберите')
    const { entryKey } = sent().body
    type(amount(), '5')
    await pick('Назначение', 'Хостинг')
    await pick('Проект', 'Школа')
    await pick('Счёт', 'Основной')
    answer(200, recorded)
    press('Сохранить')
    await waitFor(() => expect(router.replace).toHaveBeenCalled())
    expect(sent().body.entryKey).not.toBe(entryKey)
  })

  const last = (accountId: number, operationId = 9) => ({
    operationId,
    occurredOn: '2026-05-20',
    values: { accountId, purposeId: 11, projectId: 21, productId: null },
  })
  const field = (name: string) => screen.queryByRole('combobox', { name })?.textContent

  it('EARS-932: filling an income leaves out the dollar account under a typed sum, and says what it filled', async () => {
    show('new=income')
    // Nothing says a currency before an account is chosen.
    expect(amount().parentElement!.textContent).toBe('')
    await pick('Счёт', 'Основной')
    expect(amount().parentElement!.textContent).toBe('₽')
    type(amount(), '100 000')
    cleanup()

    show('new=income')
    type(amount(), '100 000')
    answer(200, last(3))
    await pick('От кого', 'Пример сервиса')
    expect(await screen.findByText('Подставлено из операции от 20 мая 2026: проект.')).toBeTruthy()
    expect(field('Счёт')).toBe('Выберите')
    expect(amount().value).toBe('100 000')
    cleanup()
  })

  it('EARS-931/932: an account changed by hand asks for the sum again, and nothing is sent until then', async () => {
    show('new=transfer')
    await pick('Откуда', 'Основной')
    type(amount(), '100 000')
    await pick('Откуда', 'Долларовый')
    expect(screen.getByText('Сумма была в ₽, а счёт в $. Впишите сумму в $.')).toBeTruthy()
    expect(amount().value).toBe('100 000')
    press('Сохранить')
    expect(fetch).not.toHaveBeenCalled()
    // With the account back, or the sum typed again, it is a sum like any other.
    await pick('Откуда', 'Основной')
    expect(screen.queryByText(/^Сумма была/)).toBeNull()
    await pick('Откуда', 'Долларовый')
    type(amount(), '1 200')
    expect(screen.queryByText(/^Сумма была/)).toBeNull()
  })

  it('EARS-932: another payee takes back what nobody touched, and leaves what the person chose', async () => {
    show('new=expense', {
      entry: { ...ENTRY, counterparties: [...ENTRY.counterparties, { id: 42, name: 'Другой' }] },
    })
    answer(200, last(1))
    await pick('Кому', 'Пример сервиса')
    expect(
      await screen.findByText('Подставлено из операции от 20 мая 2026: назначение, проект и счёт.'),
    ).toBeTruthy()
    await pick('Счёт', 'Долларовый')
    answer(200, null)
    await pick('Кому', 'Другой')
    await waitFor(() => expect(field('Назначение')).toBe('Выберите'))
    expect(field('Проект')).toBe('Выберите')
    expect(field('Счёт')).toBe('Долларовый')
    expect(screen.queryByText(/^Подставлено/)).toBeNull()
  })

  it('EARS-931: a sum is written as it was understood, and one that cannot be read says so at once', () => {
    show('new=expense')
    type(amount(), '14200')
    fireEvent.blur(amount())
    expect(amount().value).toBe('14 200')
    type(amount(), 'сто')
    fireEvent.blur(amount())
    expect(amount().value).toBe('сто')
    expect(screen.getByText(/Введите сумму числом/)).toBeTruthy()
  })

  it('EARS-931: under a field with a fault stands one text, with currencies by their sign', async () => {
    show('new=expense')
    type(amount(), '100')
    await pick('Назначение', 'Хостинг')
    await pick('Проект', 'Школа')
    await pick('Счёт', 'Долларовый')
    expect(screen.getByText(/^Счёт в другой валюте/)).toBeTruthy()
    answer(
      422,
      refusal('Документ в RUB, а счёт ведётся в USD: укажите, сколько USD списано.', 'paidAmount'),
    )
    press('Сохранить')
    expect(
      await screen.findByText('Документ в ₽, а счёт ведётся в $: укажите, сколько $ списано.'),
    ).toBeTruthy()
    expect(screen.queryByText(/^Счёт в другой валюте/)).toBeNull()
  })

  it('EARS-927/931: a change made after a lost answer is not dropped in silence', async () => {
    for (const button of ['Сохранить', 'Сохранить и ввести ещё']) {
      await filled()
      vi.mocked(fetch).mockRejectedValueOnce(new TypeError('network'))
      press(button)
      expect(await screen.findByText(/вторая операция не появится/)).toBeTruthy()
      type(amount(), '250')
      answer(200, {
        status: 'recorded',
        itemId: 5,
        operationId: 12,
        waitsFor: [],
        repeated: true,
        changed: true,
      })
      press(button)
      const said = within(await screen.findByRole('alert'))
      expect(said.getByText('Первая версия уже записана, изменения — нет')).toBeTruthy()
      expect(amount().value).toBe('250')
      expect(router.replace).not.toHaveBeenCalled()
      fireEvent.click(said.getByRole('button', { name: 'Исправить операцию № 12' }))
      press('Закрыть без сохранения')
      expect(went('replace')).toEqual({ project: '3', correct: '12' })
      cleanup()
      vi.clearAllMocks()
    }
  })

  it('EARS-932: a similar operation confirmed after «и ввести ещё» still leaves an empty form', async () => {
    await filled()
    const similar = {
      itemId: 4,
      operationId: 9,
      source: 'manual',
      occurredOn: '2026-06-09',
      amount: '10000',
      currency: 'RUB',
      paidAmount: null,
      paidCurrency: null,
      counterparty: null,
      note: null,
    }
    answer(200, { status: 'similar', similar: [similar] })
    press('Сохранить и ввести ещё')
    await screen.findByRole('alertdialog')
    answer(200, {
      status: 'recorded',
      itemId: 5,
      operationId: 12,
      waitsFor: [],
      repeated: false,
      changed: false,
    })
    press('Это другая, сохранить')
    await waitFor(() => expect(amount().value).toBe(''))
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('EARS-932: an empty form closes at once, a filled one asks', () => {
    show('new=expense')
    press('Закрыть форму')
    expect(went('replace')).toEqual({})
    cleanup()
    router.replace.mockClear()
    show('new=expense')
    type(amount(), '1')
    press('Закрыть форму')
    expect(router.replace).not.toHaveBeenCalled()
    expect(screen.getByText('Закрыть форму без сохранения?')).toBeTruthy()
    press('Продолжить ввод')
    expect(amount().value).toBe('1')
    press('Закрыть форму')
    press('Закрыть без сохранения')
    expect(went('replace')).toEqual({})
  })
})

describe('«Исправить» and «Сторнировать» (spec 736 EARS-941, 945, 948, 956)', () => {
  it('EARS-941/956: the card offers what the module says, and why it offers nothing', () => {
    show('op=7', { card: CARD })
    press('Исправить')
    expect(went('replace')).toEqual({ correct: '7' })
    cleanup()
    const later = 'Исправление оплаты заявки и возврата сотруднику появится позже.'
    show('op=7', {
      card: { ...CARD, acts: { correct: false, cancel: false, close: false, unavailable: later } },
    })
    expect(screen.getByText(later)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Исправить' })).toBeNull()
    cleanup()
    show('op=7', { card: { ...CARD, acts: { ...CARD.acts, correct: false } } })
    expect(screen.queryByRole('button', { name: 'Исправить' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Сторнировать' })).toBeTruthy()
  })

  it('EARS-945/948: sends what was changed, and shows the refusal of the check with its way out', async () => {
    show('correct=7', { correction: CORRECTION })
    expect(amount().value).toBe('100')
    // An archived account stays while the operation names it.
    expect(screen.getByRole('combobox', { name: 'Счёт' }).textContent).toBe('Старый (в архиве)')
    type(amount(), '90')
    type(screen.getByLabelText('Причина исправления'), 'ошибка')
    answer(
      422,
      refusal(
        'Отказано: изменился бы остаток счёта «Старый», а он в архиве. Верните счёт из архива, исправьте операцию (EARS-948).',
        null,
        { line: 'archived-accounts', accountId: 2, name: 'Старый' },
      ),
    )
    press('Исправить')
    const said = within(await screen.findByRole('alert'))
    expect(said.getByText('Изменился бы остаток счёта «Старый», а он в архиве.')).toBeTruthy()
    expect(said.getByText('Верните счёт из архива, исправьте операцию.')).toBeTruthy()
    expect(said.getByRole('link').getAttribute('href')).toBe('/p/admin/finance/accounts/show/2')
    expect(sent()).toEqual({
      url: '/p/finance/api/operations/7/actions',
      body: { act: 'correct', reason: 'ошибка', changes: { amount: '9000' } },
    })
    answer(200, { operationId: 9 })
    press('Исправить')
    await waitFor(() => expect(went('replace')).toEqual({ op: '9' }))
  })

  it('EARS-941: cancelling asks for a reason, and a refusal keeps it', async () => {
    show('op=7', { card: CARD })
    press('Сторнировать')
    const dialog = within(screen.getByRole('alertdialog'))
    answer(422, refusal('Укажите причину: она останется рядом с операцией (EARS-941).', 'reason'))
    fireEvent.click(dialog.getByRole('button', { name: 'Сторнировать' }))
    expect(
      await dialog.findByText('Укажите причину: она останется рядом с операцией.'),
    ).toBeTruthy()
    type(dialog.getByLabelText('Причина'), 'не было')
    answer(
      422,
      refusal(
        'Отказано: операция #8 от 2026-06-02 осталась бы без денег. Сначала исправьте её.',
        null,
        {
          line: 'cost',
          cause: 'later',
          operationId: 8,
          currencies: ['USD'],
          shortage: false,
        },
      ),
    )
    fireEvent.click(dialog.getByRole('button', { name: 'Сторнировать' }))
    expect(
      await dialog.findByText('Операция № 8 от 02.06.2026 осталась бы без денег.'),
    ).toBeTruthy()
    expect(dialog.getByLabelText<HTMLTextAreaElement>('Причина').value).toBe('не было')
    fireEvent.click(dialog.getByRole('button', { name: 'Открыть операцию № 8' }))
    expect(went('replace')).toEqual({ op: '8' })
  })
})

describe('an act whose answer was lost (spec 736 EARS-942, 944)', () => {
  const lost = () => vi.mocked(fetch).mockRejectedValueOnce(new TypeError('network'))
  const state = (patch: object) =>
    answer(200, { reversed: false, replacedBy: null, closed: false, ...patch })

  it('EARS-942: «Исправить» reads the operation again and opens the replacement that is there', async () => {
    show('correct=7', { correction: CORRECTION })
    type(amount(), '90')
    type(screen.getByLabelText('Причина исправления'), 'ошибка')
    lost()
    state({ reversed: true, replacedBy: 9 })
    press('Исправить')
    await waitFor(() => expect(went('replace')).toEqual({ op: '9' }))
    expect(vi.mocked(fetch).mock.calls.at(-1)![0]).toBe('/p/finance/api/operations/7')
  })

  it('EARS-942: done only by the time of the retry, it is not called «не исправлена»', async () => {
    show('correct=7', { correction: CORRECTION })
    type(amount(), '90')
    type(screen.getByLabelText('Причина исправления'), 'ошибка')
    lost()
    state({})
    press('Исправить')
    const said = await screen.findByRole('alert')
    expect(said.textContent).toContain('Портал не ответил')
    expect(said.textContent).not.toContain('вторая операция')
    expect(amount().value).toBe('90')
    answer(422, refusal('Операция #7 уже сторнирована операцией #8 (EARS-315).'))
    state({ reversed: true, replacedBy: 9 })
    press('Исправить')
    await waitFor(() => expect(went('replace')).toEqual({ op: '9' }))
  })

  it('EARS-944: «Сторнировать» as well', async () => {
    show('op=7', { card: CARD })
    press('Сторнировать')
    const dialog = within(screen.getByRole('alertdialog'))
    type(dialog.getByLabelText('Причина'), 'не было')
    lost()
    state({ reversed: true, closed: true })
    fireEvent.click(dialog.getByRole('button', { name: 'Сторнировать' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(router.refresh).toHaveBeenCalled()
  })
})

describe('«Ждут проведения» (spec 736 EARS-925)', () => {
  it('EARS-925: counts what waits, lists it instead of the register, and says when nothing does', () => {
    show('', { waiting: [WAITING] })
    press(/^Ждут проведения/)
    expect(went('push')).toEqual({ view: 'waiting' })
    cleanup()
    show('view=waiting', { waiting: [WAITING] })
    expect(screen.queryByRole('region', { name: 'Список операций' })).toBeNull()
    const row = within(screen.getByRole('region', { name: 'Ждут проведения' }))
    // On a phone the column has no head to say what the word is about.
    expect(row.getByText('ждёт проведения')).toBeTruthy()
    expect(row.getByText('проведения')).toBeTruthy()
    cleanup()
    show('view=waiting')
    expect(screen.getByText('Ничего не ждёт проведения')).toBeTruthy()
    cleanup()
    show('', {
      waiting: null,
      rights: { enter: false, post: false, waiting: false, accounts: false },
    })
    expect(screen.queryByRole('button', { name: /^Ждут проведения/ })).toBeNull()
  })

  it('EARS-925/931: a refusal of posting names the row and stays; posting reads the page again', async () => {
    show('view=waiting', { waiting: [WAITING] })
    const post = () => fireEvent.click(screen.getAllByRole('button', { name: /^Провести/ })[0]!)
    answer(422, refusal('Нет подтверждающего документа (EARS-506).'))
    post()
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Не получилось: Пример сервиса, 100 ₽',
    )
    expect(router.refresh).not.toHaveBeenCalled()
    answer(200, { operationId: 12 })
    post()
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(sent()).toEqual({
      url: '/p/finance/api/operations/waiting/90/actions',
      body: { act: 'post' },
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  const FILE = { id: 5, name: 'счёт.pdf', kind: 'Счёт', href: '/p/finance/api/documents/5' }
  const region = () => within(screen.getByRole('region', { name: 'Ждут проведения' }))
  const lost = () => vi.mocked(fetch).mockRejectedValueOnce(new TypeError('network'))
  const state = (patch: object) =>
    answer(200, { status: 'submitted', operationId: null, documents: [], ...patch })
  const calls = () => vi.mocked(fetch).mock.calls.map(([url, init]) => [init?.method ?? 'GET', url])

  it('EARS-506/925: who approves sees each document, what it is, and opens it before the act', () => {
    show('view=waiting', {
      rights: { ...ALL, enter: false },
      waiting: [
        {
          ...WAITING,
          documents: [FILE],
          acts: { attach: false, approve: true, post: false, refuse: true },
        },
      ],
    })
    const link = region().getByRole('link', { name: /счёт\.pdf/ })
    expect(link.getAttribute('href')).toBe(FILE.href)
    expect(link.closest('li')!.textContent).toContain('Счёт')
    expect(region().getAllByRole('button', { name: /^Согласовать/ }).length).toBeGreaterThan(0)
  })

  const choose = async () => {
    show('view=waiting', { waiting: [{ ...WAITING, waits: ['документа'] }] })
    fireEvent.click(region().getAllByRole('button', { name: /^Приложить документ/ })[0]!)
    const dialog = within(await screen.findByRole('alertdialog'))
    const file = new File(['%PDF-1.7'], 'акт.pdf', { type: 'application/pdf' })
    fireEvent.change(dialog.getByLabelText(/^Документ/), { target: { files: [file] } })
    // Nothing leaves before the person has seen what the file is taken for.
    expect(fetch).not.toHaveBeenCalled()
    return dialog
  }
  const send = (dialog: ReturnType<typeof within>) =>
    fireEvent.click(dialog.getByRole('button', { name: 'Приложить' }))

  it('EARS-515/925: a document is attached as the kind the person chose', async () => {
    const dialog = await choose()
    fireEvent.click(dialog.getByRole('combobox', { name: 'Вид документа акт.pdf' }))
    fireEvent.click(await screen.findByRole('option', { name: 'Счёт' }))
    answer(201, { id: 6 })
    send(dialog)
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    const [url, init] = vi.mocked(fetch).mock.lastCall as [string, RequestInit]
    expect(url).toBe('/p/finance/api/documents')
    const form = init.body as FormData
    expect([form.get('kind'), form.get('intakeItemId')]).toEqual(['ru_invoice', '90'])
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('EARS-514/925: an upload whose answer was lost is looked for before anything is said', async () => {
    const dialog = await choose()
    lost()
    state({})
    send(dialog)
    const said = await dialog.findByText(/Портал не ответил/)
    expect(said.textContent).toContain('второй копии не будет')
    expect(router.refresh).not.toHaveBeenCalled()
    // It had arrived after all: found, not sent a third time.
    lost()
    state({ documents: [{ id: 6, name: 'акт.pdf', size: 8, kind: 'fiscal_receipt' }] })
    send(dialog)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(router.refresh).toHaveBeenCalled()
    expect(calls()).toEqual([
      ['POST', '/p/finance/api/documents'],
      ['GET', '/p/finance/api/operations/waiting/90'],
      ['POST', '/p/finance/api/documents'],
      ['GET', '/p/finance/api/operations/waiting/90'],
    ])
  })

  const post = () => fireEvent.click(screen.getAllByRole('button', { name: /^Провести/ })[0]!)

  it('EARS-925: a posting whose answer was lost is done if the record says so', async () => {
    show('view=waiting', { waiting: [WAITING] })
    lost()
    state({ status: 'posted', operationId: 12 })
    post()
    expect(await screen.findByText('Операция проведена')).toBeTruthy()
    expect(router.refresh).toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('EARS-925: not seen done, it says so without a form that is not there; the retry reads again', async () => {
    show('view=waiting', { waiting: [WAITING] })
    lost()
    lost()
    post()
    const said = (await screen.findByRole('alert')).textContent!
    expect(said).toContain('Портал не ответил')
    expect(said).not.toMatch(/в форме|вторая операция/)
    answer(422, refusal('Позиция #90 уже проведена.'))
    state({ status: 'posted', operationId: 12 })
    post()
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('EARS-925: decided otherwise meanwhile, it says what is true and reads the list again', async () => {
    show('view=waiting', { waiting: [WAITING] })
    vi.mocked(fetch).mockResolvedValueOnce(new Response('<html>', { status: 504 }))
    state({ status: 'refused' })
    post()
    expect((await screen.findByRole('alert')).textContent).toContain('запись уже отклонена')
    expect(router.refresh).toHaveBeenCalled()
  })

  it('EARS-925: a refusal whose answer was lost', async () => {
    show('view=waiting', { waiting: [WAITING] })
    fireEvent.click(region().getAllByRole('button', { name: /^Отклонить/ })[0]!)
    const dialog = within(screen.getByRole('alertdialog'))
    type(dialog.getByLabelText('Причина'), 'введена дважды')
    lost()
    state({ status: 'refused' })
    fireEvent.click(dialog.getByRole('button', { name: 'Отклонить' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(router.refresh).toHaveBeenCalled()
  })
})
