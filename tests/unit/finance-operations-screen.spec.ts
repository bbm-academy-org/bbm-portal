import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ErrorBoundary } from 'next/dist/client/components/error-boundary'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { createElement, useState, type ComponentProps, type ContextType } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import OperationsError from '@/app/(platform)/p/(workspace)/finance/operations/error'
import OperationsLoading from '@/app/(platform)/p/(workspace)/finance/operations/loading'
import { KIND_MARKS } from '@/app/(platform)/p/(workspace)/finance/operations/KindMark'
import type {
  CardView,
  RegisterView,
  RowView,
  SumView,
} from '@/app/(platform)/p/(workspace)/finance/operations/operations-view'
import { OperationsScreen } from '@/app/(platform)/p/(workspace)/finance/operations/OperationsScreen'
import { OperationsTable } from '@/app/(platform)/p/(workspace)/finance/operations/OperationsTable'
import { parseRegisterAddress, REGISTER_KINDS } from '@/lib/finance/register/address'

/**
 * The page of the operations register — spec 736 §A (issue #737): what a reader does
 * with it, and what it says when there is nothing to list. Names and sums are invented.
 */
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/p/finance/operations',
}))

const sum = (key: string, text: string | null, patch: Partial<SumView> = {}): SumView => ({
  key,
  label: key,
  text,
  reason: null,
  short: null,
  positive: false,
  marks: [],
  own: null,
  ...patch,
})
const row = (id: number, patch: Partial<RowView> = {}): RowView => ({
  id,
  date: '12 дек',
  kind: 'expense',
  who: `Контрагент ${id}`,
  unnamed: false,
  marks: [],
  purpose: 'Хостинг',
  article: 'Сервисы',
  project: 'Портал',
  from: 'Основной счёт',
  to: null,
  amount: '−100 ₽',
  amountTo: null,
  document: null,
  value: { text: null, reason: null, marks: [], fee: null },
  source: 'вручную',
  documented: false,
  positive: false,
  struck: false,
  ahead: false,
  ...patch,
})
const line = (value: string, name: string) => ({ value, name, sum: '0', reason: null, marks: [] })
const VIEW: RegisterView = {
  today: '2026-12-14',
  todayText: '14 декабря 2026',
  state: 'rows',
  notFound: [],
  figure: null,
  valuesAvailable: true,
  count: '2 операции',
  ahead: null,
  sums: [sum('расход', '−200 ₽')],
  account: null,
  groups: [
    {
      key: '2026-12',
      title: 'Декабрь 2026',
      count: '1 операция',
      ahead: null,
      split: null,
      sums: [sum('расход', '−100 ₽')],
      rows: [row(7)],
    },
    {
      key: '2026-11',
      title: 'Ноябрь 2026',
      count: '1 операция',
      ahead: null,
      split: null,
      sums: [sum('расход', '−100 ₽')],
      rows: [row(5)],
    },
  ],
  panel: {
    articles: [line('2', 'Сервисы')],
    none: line('none', 'Без статьи'),
    fees: line('', 'Комиссии к операциям'),
  },
  page: 1,
  pages: 1,
  operations: 2,
}
const CARD: CardView = {
  ...row(7),
  lead: 'Расход, 12 декабря 2026',
  facts: [{ label: 'Номер', value: '№ 7' }],
  steps: [],
  counterparty: { id: 4, name: 'Контрагент 7' },
  request: null,
  note: null,
  noteHidden: false,
  documents: { count: 0, files: [] },
  history: [],
  closed: null,
  acts: { correct: false, cancel: false, close: false, unavailable: null },
}
const NO_RIGHTS = { enter: false, post: false, waiting: false, accounts: false }

const show = (query: string, view: Partial<RegisterView> = {}, card: CardView | null = null) =>
  render(
    createElement(OperationsScreen, {
      address: parseRegisterAddress(new URLSearchParams(query)),
      register: { ...VIEW, ...view },
      card,
      options: {
        projects: [],
        products: [],
        accounts: [{ value: '3', label: 'Основной счёт' }],
        counterparties: [],
        currencies: [],
      },
      rights: NO_RIGHTS,
      entry: null,
      correction: null,
      waiting: null,
    }),
  )
const went = (how: 'push' | 'replace') => {
  const [href] = router[how].mock.lastCall as [string]
  return Object.fromEntries(new URL(href, 'http://portal').searchParams)
}
const choose = (name: string) =>
  fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0 })
const windowIs = (wide: boolean) =>
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: wide,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  )

beforeEach(() => {
  vi.clearAllMocks()
  windowIs(true)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the states of the register (spec 736 EARS-914)', () => {
  it('EARS-914: an empty ledger says so and offers no filter to clear', () => {
    show('', { state: 'empty-ledger', groups: [] })
    expect(screen.getByText('Операций пока нет')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).toBeNull()
  })

  it('EARS-914: nothing found offers to clear the filters, and clearing keeps the grouping', () => {
    show('q=zzz&kind=income&group=article', { state: 'no-matches', groups: [] })
    expect(screen.getByText('Ничего не нашлось')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }))
    expect(went('replace')).toEqual({ group: 'article' })
  })

  it('EARS-908: a filter that names nothing is named, and only it is dropped', () => {
    show('account=999&kind=expense', {
      state: 'not-found',
      notFound: [{ param: 'account', label: 'Счёт', value: '999' }],
      groups: [],
    })
    expect(screen.getByText('Фильтр «Счёт»: такого значения нет')).toBeTruthy()
    expect(screen.getByText(/«999»\. Возможно, ссылка устарела/)).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Статьи' }).textContent).toContain('фильтр не найден')
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Убрать «Счёт»' }))
    expect(went('replace')).toEqual({ kind: 'expense' })
  })

  it('EARS-914: loading has its own screen', () => {
    render(createElement(OperationsLoading))
    expect(screen.getByLabelText('Загружаем операции').getAttribute('aria-busy')).toBe('true')
  })

  it('EARS-914: a failed read has its own screen, and its button reads again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    // The server's side: the first read fails, the next one answers.
    const read = vi
      .fn<() => string | Error>()
      .mockReturnValueOnce(new Error('the database is away'))
      .mockReturnValue('список операций')
    const served = read()
    // What the client holds is the answer it was given: rendering it again asks nothing new.
    function Payload({ answer }: { answer: string | Error }) {
      if (answer instanceof Error) throw answer
      return answer
    }
    function App() {
      const [answer, setAnswer] = useState(served)
      const context = { refresh: () => setAnswer(read()) }
      return createElement(
        AppRouterContext,
        { value: context as ContextType<typeof AppRouterContext> },
        // Next's own boundary, so the props are the ones the installed version hands over.
        createElement(
          ErrorBoundary,
          { errorComponent: OperationsError } as unknown as ComponentProps<typeof ErrorBoundary>,
          createElement(Payload, { answer }),
        ),
      )
    }
    render(createElement(App))
    expect(
      within(screen.getByRole('alert')).getByText('Не удалось прочитать операции'),
    ).toBeTruthy()
    expect(read).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Попробовать снова' }))
    expect(await screen.findByText('список операций')).toBeTruthy()
    expect(read).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('the grouping control (spec 736 EARS-915)', () => {
  it('EARS-915: opens by month and stands in every state of the list', () => {
    for (const state of ['rows', 'empty-ledger', 'no-matches', 'not-found'] as const) {
      show('', { state })
      const tabs = within(screen.getByRole('tablist', { name: 'Группировка' })).getAllByRole('tab')
      expect(tabs.map((tab) => tab.textContent)).toEqual(['нет', 'по месяцам', 'по статьям'])
      expect(tabs[1]!.getAttribute('aria-selected')).toBe('true')
      cleanup()
    }
  })

  it('EARS-915: switching keeps filters, sorting, the card and figure mode, and goes to page one', () => {
    show('figure=spent&cur=RUB&from=2026-12-01&sort=date-asc&page=3&op=7', {}, CARD)
    choose('по статьям')
    expect(router.push).not.toHaveBeenCalled()
    expect(went('replace')).toEqual({
      figure: 'spent',
      cur: 'RUB',
      from: '2026-12-01',
      sort: 'date-asc',
      op: '7',
      group: 'article',
    })
  })

  it('EARS-916/917: each group stands under its own header with its count and subtotal', () => {
    show('')
    const group = within(screen.getByRole('region', { name: 'Ноябрь 2026' }))
    expect(group.getByText('1 операция')).toBeTruthy()
    expect(group.getByText('расход').textContent).toBe('расход −100₽')
    expect(group.getByText('Контрагент 5')).toBeTruthy()
  })

  it('EARS-915: a group cut by the page says so under the same header', () => {
    const [first, second] = VIEW.groups
    show('page=2', {
      groups: [
        { ...first!, count: '3 операции', split: 'показаны 2, ещё 1 на предыдущей странице' },
        second!,
      ],
    })
    const group = within(screen.getByRole('region', { name: 'Декабрь 2026' }))
    expect(group.getByText(/операции/).textContent).toBe(
      '3 операции, показаны 2, ещё 1 на предыдущей странице',
    )
  })

  it('EARS-916: every group’s table names its columns, only the first one sorts', () => {
    show('')
    const heads = (name: string) =>
      within(screen.getByRole('region', { name })).getAllByRole('columnheader')
    const texts = (name: string) => heads(name).map((head) => head.textContent)
    expect(texts('Ноябрь 2026')).toEqual(texts('Декабрь 2026'))
    const sorts = (name: string) =>
      heads(name).flatMap((head) => [...head.querySelectorAll('button')])
    expect(sorts('Декабрь 2026').length).toBeGreaterThan(0)
    expect(sorts('Ноябрь 2026')).toEqual([])
  })

  it('EARS-904: both accounts of a transfer are written out, a single one may be cut', () => {
    const [first, second] = VIEW.groups
    const moved = row(7, { from: 'Корпоративная карта', to: 'Карта для рекламы' })
    show('', { groups: [{ ...first!, rows: [moved] }, second!] })
    const cell = screen.getByText(
      (_, node) =>
        node?.textContent === 'Корпоративная карта →\u00a0Карта для рекламы' &&
        node.closest('td') !== null &&
        node.className.includes('block'),
    )
    expect(cell.className).not.toContain('truncate')
  })
})

describe('the mark of the kind (spec 736 EARS-902)', () => {
  const NAMES = {
    expense: 'Расход',
    income: 'Доход',
    transfer: 'Перевод',
    conversion: 'Обмен валюты',
    contribution: 'Взнос',
    reimbursement: 'Возврат участнику',
  } as const
  const markOf = (root: ParentNode) => root.querySelector('[data-kind]')

  it.each(REGISTER_KINDS)(
    'EARS-902: %s wears its own named mark in the row and the card',
    (kind) => {
      const [first, second] = VIEW.groups
      show(
        'op=7',
        { groups: [{ ...first!, rows: [row(7, { kind })] }, second!] },
        { ...CARD, kind, lead: `${NAMES[kind]}, 12 декабря 2026` },
      )
      const inRow = within(screen.getByRole('region', { name: 'Декабрь 2026' })).getByRole('img', {
        name: NAMES[kind],
      })
      expect(inRow.getAttribute('data-kind')).toBe(kind)
      // In the card the word stands beside the mark, so the mark is not read twice.
      const inCard = markOf(screen.getByRole('complementary'))
      expect(inCard?.getAttribute('data-kind')).toBe(kind)
      expect(inCard?.getAttribute('aria-hidden')).toBe('true')
      expect(inCard?.className).toBe(inRow.className)
      expect(inCard?.parentElement?.textContent).toContain(NAMES[kind])
    },
  )

  it('EARS-902: no two kinds share an icon, and none takes the colour of a state', () => {
    const marks = REGISTER_KINDS.map((kind) => KIND_MARKS[kind])
    expect(new Set(marks.map(({ Icon }) => Icon)).size).toBe(REGISTER_KINDS.length)
    for (const { color } of marks) expect(color).not.toMatch(/neg|bad|warn|destructive/)
  })

  it('EARS-902: a reversed operation and one dated ahead keep both the kind and the state', () => {
    const [first, second] = VIEW.groups
    const rows = [
      row(7, { struck: true, marks: [{ text: 'сторнирована', tone: 'bad' }] }),
      row(8, { kind: 'income', ahead: true, marks: [{ text: 'впереди', tone: 'warn' }] }),
    ]
    show('', { groups: [{ ...first!, rows }, second!] })
    const group = within(screen.getByRole('region', { name: 'Декабрь 2026' }))
    expect(group.getByRole('img', { name: 'Расход' })).toBeTruthy()
    expect(group.getByRole('img', { name: 'Доход' })).toBeTruthy()
    expect(group.getByText('сторнирована')).toBeTruthy()
    expect(group.getByText('впереди')).toBeTruthy()
  })

  it('EARS-905: both forms of the kind filter show the mark beside the word', () => {
    show('')
    const tabs = within(screen.getByRole('tablist', { name: 'Вид операции' })).getAllByRole('tab')
    expect(tabs.map((tab) => markOf(tab)?.getAttribute('data-kind') ?? null)).toEqual([
      null,
      ...REGISTER_KINDS,
    ])
    expect(screen.getByRole('tab', { name: 'Расходы' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Вид/ }))
    const options = screen.getAllByRole('option')
    expect(options.map((option) => markOf(option)?.getAttribute('data-kind') ?? null)).toEqual([
      null,
      ...REGISTER_KINDS,
    ])
  })
})

describe('the card beside the list (spec 736 EARS-919)', () => {
  it('EARS-919: on a wide window the card is a column and the list stays in reach', () => {
    show('op=7', {}, CARD)
    expect(screen.queryByRole('dialog')).toBeNull()
    const card = within(screen.getByRole('complementary', { name: 'Карточка операции' }))
    expect(card.getByRole('heading', { name: 'Контрагент 7' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Декабрь 2026' })).toBeTruthy()
    fireEvent.click(card.getByRole('button', { name: 'Следующая операция' }))
    expect(went('replace')).toEqual({ op: '5' })
  })

  it('EARS-919: on a narrow window it opens over the list', () => {
    windowIs(false)
    show('op=7', {}, CARD)
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Контрагент 7' })).toBeTruthy()
  })

  it('EARS-919: with no card open there is no empty column', () => {
    show('')
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('EARS-908: opening the first card is a step of the history; the card reads only', () => {
    show('kind=expense')
    fireEvent.click(screen.getByRole('button', { name: 'Операция № 5: Контрагент 5' }))
    expect(went('push')).toEqual({ kind: 'expense', op: '5' })
    expect(router.push).toHaveBeenCalledOnce()
    expect(router.replace).not.toHaveBeenCalled()
    cleanup()
    show('op=7', {}, CARD)
    expect(
      screen.queryByRole('button', { name: /Исправить|Сторнировать|Новая операция/ }),
    ).toBeNull()
  })

  it('EARS-908: text selected elsewhere does not stop a row from opening', () => {
    show('op=7', {}, CARD)
    const select = (node: Node) => {
      const range = document.createRange()
      range.selectNodeContents(node)
      window.getSelection()!.removeAllRanges()
      window.getSelection()!.addRange(range)
    }
    const name = screen.getByRole('button', { name: 'Операция № 5: Контрагент 5' })
    const cell = name.closest('tr')!.querySelectorAll('td')[2]!
    // Copying from the row itself is not opening it.
    select(cell)
    fireEvent.click(cell)
    expect(router.replace).not.toHaveBeenCalled()
    // Its button always opens it: Enter on the row is a click of the button.
    fireEvent.click(name)
    expect(went('replace')).toEqual({ op: '5' })
    router.replace.mockClear()
    select(within(screen.getByRole('complementary')).getByText('№ 7'))
    fireEvent.click(cell)
    expect(went('replace')).toEqual({ op: '5' })
    window.getSelection()!.removeAllRanges()
  })

  it('EARS-919: a click anywhere on a row gives it the focus before the card opens', () => {
    // A card over the list returns the focus to what had it then; the page's e2e runs the whole way.
    const focused: (Element | null)[] = []
    render(
      createElement(OperationsTable, {
        groups: VIEW.groups,
        valueHead: 'В рублях',
        figure: null,
        sort: { value: 'date-desc', amountBlocked: null, onChange: () => undefined },
        open: null,
        onOpen: () => void focused.push(document.activeElement),
      }),
    )
    const name = screen.getByRole('button', { name: 'Операция № 7: Контрагент 7' })
    fireEvent.click(name.closest('tr')!.querySelectorAll('td')[2]!)
    expect(focused).toEqual([name])
  })

  it('EARS-908: an operation that is not there is named', () => {
    show('op=404')
    expect(screen.getByText('Операция № 404 не найдена.')).toBeTruthy()
  })

  it('EARS-919: a card of an operation the list does not show says so', () => {
    const note = () => screen.queryByText(/^Этой операции нет/)?.textContent
    show('op=7&account=3', {}, CARD)
    expect(note()).toBeUndefined()
    cleanup()
    show('op=9&account=3', {}, { ...CARD, id: 9 })
    expect(note()).toBe('Этой операции нет в списке: она не подходит под выбранные фильтры.')
    cleanup()
    show('op=9&account=3', { pages: 2 }, { ...CARD, id: 9 })
    expect(note()).toBe(
      'Этой операции нет на этой странице списка: она на другой странице или не подходит под выбранные фильтры.',
    )
    cleanup()
    show('op=9', { pages: 2 }, { ...CARD, id: 9 })
    expect(note()).toBe('Этой операции нет на этой странице списка: она на другой странице.')
  })

  it('EARS-958: a reversed payment says so, links to the request and to its other half', () => {
    show(
      'op=7',
      {},
      {
        ...CARD,
        request: { id: 90, paymentReversed: true },
        history: [
          {
            id: 7,
            date: '2 декабря 2026',
            text: '№ 7, первая запись, сторнирована',
            reason: null,
            by: null,
            current: true,
          },
          {
            id: 8,
            date: '2 декабря 2026',
            text: '№ 8, сторно операции № 7',
            reason: null,
            by: 'Анна Примерова, 03.12.2026 12:00',
            current: false,
          },
        ],
      },
    )
    const card = within(screen.getByRole('complementary'))
    expect(
      card.getByText('Оплата сторнирована. Что делать с заявкой, решается отдельно.'),
    ).toBeTruthy()
    expect(card.getByRole('link', { name: 'Открыть заявку' }).getAttribute('href')).toBe(
      '/p/finance/requests?request=90',
    )
    fireEvent.click(card.getByRole('button', { name: '№ 8, сторно операции № 7' }))
    expect(went('replace')).toEqual({ op: '8' })
  })

  it('EARS-911: a reader who may not open them learns that a note and a document exist', () => {
    show('op=7', {}, { ...CARD, noteHidden: true, documents: { count: 1, files: null } })
    const card = within(screen.getByRole('complementary'))
    expect(card.getByText(/^1 документ\./)).toBeTruthy()
    expect(card.getByText('Комментарий видят автор и финансовые роли.')).toBeTruthy()
    expect(card.queryByRole('link', { name: /Скачать/ })).toBeNull()
  })
})

describe('the sums and the figure over the list', () => {
  it('EARS-907/920: a withheld sum gives its reason beside the own-currency sums that stay', () => {
    show('', {
      ahead: '1 операция впереди, в итог не входит',
      sums: [
        sum('расход', '−200 ₽'),
        sum('доход', null, {
          reason: 'неизвестно, сколько рублей стоили евро',
          short: 'неизвестна стоимость валюты',
          own: '+500 €',
        }),
      ],
    })
    const totals = within(screen.getByRole('group', { name: 'Итоги' }))
    expect(totals.getByText('доход').textContent).toBe('доход — неизвестна стоимость валюты +500 €')
    // The whole reason is one press away, by pointer, key or touch alike.
    fireEvent.click(totals.getByRole('button', { name: 'неизвестна стоимость валюты' }))
    expect(screen.getByRole('dialog').textContent).toContain(
      'неизвестно, сколько рублей стоили евро',
    )
    expect(totals.getByText('1 операция впереди, в итог не входит')).toBeTruthy()
    expect(totals.getByText(/переводы, обмены и возвраты в итог не входят/)).toBeTruthy()
  })

  it('EARS-910: an open figure is named, says what it leaves out, and a filter leaves it', () => {
    show('figure=spent&cur=RUB&from=2026-12-01', {
      figure: { status: 'open', name: 'Потрачено', currency: '₽', text: '200 ₽', reason: null },
    })
    const note = within(screen.getByRole('status'))
    expect(note.getByText('Цифра бюджета: Потрачено')).toBeTruthy()
    expect(note.getByText(/Сторнированные операции и операции с будущей датой/)).toBeTruthy()
    fireEvent.click(note.getByRole('button'))
    expect(went('replace')).toEqual({ from: '2026-12-01' })
  })

  it('EARS-910: «все операции периода» of a breakdown line drops the line and keeps the period', () => {
    const status = { status: 'open', name: 'Расходы по строке', currency: '₽' } as const
    for (const line of ['article=2', 'project=none', 'counterparty=4']) {
      show(`figure=expenses&cur=RUB&${line}&from=2026-12-01&to=2026-12-31&group=article`, {
        figure: { ...status, text: '1 ₽', reason: null },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Показать все операции периода' }))
      expect(went('replace')).toEqual({ from: '2026-12-01', to: '2026-12-31', group: 'article' })
      cleanup()
    }
  })

  it('EARS-909: under an amount the part of the figure is called what its column is', () => {
    const [first, second] = VIEW.groups
    const value = { text: '100 ₽', reason: null, marks: [], fee: null }
    show('figure=expenses&article=2', {
      figure: {
        status: 'open',
        name: 'Расходы по строке',
        currency: '₽',
        text: '1 ₽',
        reason: null,
      },
      groups: [{ ...first!, rows: [row(7, { value })] }, second!],
    })
    expect(screen.getAllByText('Расходы по строке, ₽')).toHaveLength(2)
    expect(screen.getByText('расходы по строке')).toBeTruthy()
  })

  it('EARS-910: the figure of a breakdown line is named with its line', () => {
    show('figure=expenses&article=2', {
      figure: {
        status: 'open',
        name: 'Расходы по строке',
        currency: '₽',
        text: '1 ₽',
        reason: null,
      },
    })
    expect(screen.getByText('Цифра бюджета: Расходы по строке «Сервисы»')).toBeTruthy()
  })

  it('EARS-913: a figure that could not be opened is an alert about a wider list', () => {
    show('figure=spent&cur=RUB', {
      valuesAvailable: false,
      figure: { status: 'unavailable', name: 'Потрачено' },
    })
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Цифру «Потрачено» открыть не удалось')
    expect(alert.textContent).toContain('более широкий список')
    expect(alert.textContent).toContain('Сортировка по сумме недоступна')
  })

  it('EARS-913: without rouble values sorting by amount is off and says why', () => {
    show('', { valuesAvailable: false })
    const sorts = screen.getAllByRole('button', { name: /^Сумма/ }) as HTMLButtonElement[]
    expect(sorts[0]!.disabled).toBe(true)
    expect(sorts[0]!.title).toMatch(/сортировать по сумме нельзя/)
    expect(screen.getByRole('alert').textContent).toContain('Рублёвые значения не посчитаны')
  })
})

describe('the controls write the address (spec 736 EARS-908)', () => {
  it('EARS-905: an article of the panel filters the list and leaves the other lines standing', () => {
    show('page=2')
    const panel = within(screen.getByRole('region', { name: 'Статьи' }))
    fireEvent.click(panel.getByRole('button', { name: /^Сервисы/ }))
    expect(went('replace')).toEqual({ article: '2' })
    expect(panel.getByRole('button', { name: 'Переводы и взносы' })).toBeTruthy()
  })

  it('EARS-905: a phone folds the filters under one control that counts the set ones', () => {
    show('q=облако&article=2&from=2026-12-01&to=2026-12-31&account=3')
    const control = screen.getByRole('button', { name: 'Фильтры: выбрано 2' })
    expect(control.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(control)
    expect(control.getAttribute('aria-expanded')).toBe('true')
    cleanup()
    show('')
    expect(screen.getByRole('button', { name: 'Фильтры' })).toBeTruthy()
  })

  it('EARS-908: the search writes once the typing pauses, with the filters of that moment', () => {
    vi.useFakeTimers()
    show('kind=expense')
    const box = screen.getByRole('searchbox')
    fireEvent.change(box, { target: { value: 'обл' } })
    fireEvent.change(box, { target: { value: 'облако ' } })
    expect(router.replace).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(400))
    expect(router.replace).toHaveBeenCalledOnce()
    expect(went('replace')).toEqual({ kind: 'expense', q: 'облако' })
  })

  it('EARS-908: sorting by the column already chosen turns its direction', () => {
    show('')
    fireEvent.click(screen.getAllByRole('button', { name: 'Дата: по убыванию' })[0]!)
    expect(went('replace')).toEqual({ sort: 'date-asc' })
  })
})
