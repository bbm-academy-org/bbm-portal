import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement as h } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  openBoard,
  parseAmount,
  treemapCells,
  type BudgetWire,
  type SpendingWire,
} from '@/app/(platform)/p/(workspace)/finance/budgets/board-view'
import { BudgetBoard } from '@/app/(platform)/p/(workspace)/finance/budgets/[id]/BudgetBoard'

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

/**
 * The draft board — spec 746 EARS-1010, 1011, 1012, 1014 (issue #767). The moves are tested
 * in finance-budget-moves.spec.ts, the slider in ui-slider.spec.ts; here they meet on the
 * screen. Every name and amount is invented.
 */
const known = (amount: string) => ({ status: 'known' as const, amount })

const line = (categoryId: number | null, articleName: string | null, amount: string) => ({
  categoryId,
  articleName,
  archived: false,
  amount,
  note: null,
})

const BUDGET: BudgetWire = {
  id: 7,
  name: 'Весенний цикл',
  project: { id: 3, name: 'Учебный проект', isFund: false },
  startsOn: '2027-03-01',
  endsOn: '2027-05-31',
  currency: 'RUB',
  author: { id: 5, name: 'Игорь Набросков' },
  state: 'draft',
  limit: null,
  draft: {
    state: 'draft',
    version: 'v1',
    total: '120000000',
    undistributed: '36000000',
    lines: [
      line(1, 'Контент', '42000000'),
      line(2, 'Эксперты', '30000000'),
      line(3, 'Продвижение', '12000000'),
    ],
  },
}

const SPENDING: SpendingWire = {
  articles: [
    {
      categoryId: 3,
      articleName: 'Продвижение',
      spent: known('9000000'),
      promised: known('5000000'),
    },
    { categoryId: 4, articleName: 'Переводы', spent: known('700000'), promised: known('0') },
  ],
  withoutArticle: { spent: known('0'), promised: known('0') },
  overallRest: '100000000',
}

const board = (props: Partial<Parameters<typeof BudgetBoard>[0]> = {}) =>
  render(
    h(BudgetBoard, {
      budget: BUDGET,
      spending: SPENDING,
      articles: [
        { id: 1, name: 'Контент' },
        { id: 2, name: 'Эксперты' },
        { id: 3, name: 'Продвижение' },
        { id: 4, name: 'Переводы' },
      ],
      precision: 2,
      mayEdit: true,
      appointees: null,
      ...props,
    }),
  )

const plain = (text: string | null | undefined) => (text ?? '').replace(/\s/g, ' ')
const slider = (name: string) => screen.getByRole('slider', { name })
const says = (name: string) => plain(slider(name).getAttribute('aria-valuetext'))
const amountField = (name: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: `Сумма: ${name}` })
const type = (field: HTMLInputElement, text: string) => {
  fireEvent.change(field, { target: { value: text } })
  fireEvent.keyDown(field, { key: 'Enter' })
}
const pressed = (name: RegExp) =>
  screen.getAllByRole('button', { name }).filter((button) => button.ariaPressed === 'true')

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the keyboard (EARS-1010)', () => {
  it('EARS-1010: an edge announces both neighbours and moves one step between them', () => {
    board()
    const edge = 'Граница: Контент и Эксперты'
    expect(says(edge)).toBe('Контент 420 000 ₽, Эксперты 300 000 ₽')
    fireEvent.keyDown(slider(edge), { key: 'ArrowRight' })
    expect(says(edge)).toBe('Контент 430 000 ₽, Эксперты 290 000 ₽')
    fireEvent.keyDown(slider(edge), { key: 'PageDown' })
    expect(says(edge)).toBe('Контент 330 000 ₽, Эксперты 390 000 ₽')
    expect(says('Продвижение')).toBe('120 000 ₽, 10 %')
  })

  it('EARS-1010: an edge pushed to its end empties the neighbour and stays in hand', () => {
    board()
    const edge = slider('Граница: Контент и Эксперты')
    act(() => edge.focus())
    fireEvent.keyDown(edge, { key: 'End' })
    expect(says('Граница: Контент и Эксперты')).toBe('Контент 720 000 ₽, Эксперты 0 ₽')
    expect(document.activeElement).toBe(edge)
    fireEvent.keyDown(edge, { key: 'ArrowLeft' })
    expect(says('Эксперты')).toBe('10 000 ₽, 0,8 %')
  })

  it('EARS-1010: a row slider announces the article, the amount and the share', () => {
    board()
    expect(says('Контент')).toBe('420 000 ₽, 35 %')
    fireEvent.keyDown(slider('Контент'), { key: 'ArrowRight' })
    expect(says('Контент')).toBe('430 000 ₽, 35,8 %')
    expect(amountField('Контент').value.replace(/\s/g, ' ')).toBe('430 000')
  })

  it('EARS-1010: the form makes a move, says both sides before it, and undoes it', async () => {
    board()
    const form = screen.getByRole('form', { name: 'Переместить деньги' })
    fireEvent.change(within(form).getByRole('textbox', { name: 'Переместить' }), {
      target: { value: '20 000' },
    })
    expect(plain(within(form).getByRole('status').textContent)).toBe(
      'Не распределено: 360 000 → 340 000 ₽; Контент: 420 000 → 440 000 ₽',
    )
    fireEvent.submit(form)
    await waitFor(() => expect(says('Контент')).toBe('440 000 ₽, 36,7 %'))
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(says('Контент')).toBe('420 000 ₽, 35 %')
    expect(document.activeElement).toBe(within(form).getByRole('textbox', { name: 'Переместить' }))
  })

  it('EARS-1010: an amount the form cannot read is named and moves nothing', async () => {
    board()
    const form = screen.getByRole('form', { name: 'Переместить деньги' })
    const field = within(form).getByRole('textbox', { name: 'Переместить' })
    fireEvent.change(field, { target: { value: 'двадцать' } })
    await waitFor(() =>
      expect(within(form).getByRole('status').textContent).toContain('Введите сумму числом'),
    )
    expect(field.getAttribute('aria-invalid')).toBe('true')
    fireEvent.submit(form)
    await act(async () => {})
    expect(says('Контент')).toBe('420 000 ₽, 35 %')
    expect(screen.queryByText(/Последнее перемещение/)).toBeNull()
  })
})

describe('one set of amounts in three views (EARS-1014)', () => {
  it('EARS-1014: an article selected in one view is selected in all, under one number', () => {
    const { container } = board()
    const cell = container.querySelector('[data-cell="2"]')!
    const segment = container.querySelector('[data-segment="2"]')!
    fireEvent.click(cell)
    expect(pressed(/Эксперты/)).toHaveLength(3)
    expect(pressed(/Контент/)).toHaveLength(0)
    expect(cell.textContent).toContain('2')
    expect(segment.textContent).toContain('2')
    fireEvent.click(container.querySelector('[data-segment="3"]')!)
    expect(pressed(/Продвижение/)).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Контент' }))
    expect(pressed(/Контент/)).toHaveLength(3)
  })

  it('EARS-1014: a drag is one move, and the treemap waits for its end', () => {
    const { container } = board()
    const cell = () => container.querySelector('[data-cell="1"]')!
    const edge = slider('Граница: Контент и Эксперты')
    Object.defineProperty(
      container.querySelector('[data-segment]')!.parentElement!,
      'clientWidth',
      {
        value: 1200,
      },
    )
    fireEvent.pointerDown(edge, { button: 0, clientX: 420, pointerId: 1 })
    fireEvent.pointerMove(window, { clientX: 450, pointerId: 1 })
    fireEvent.pointerMove(window, { clientX: 470, pointerId: 1 })
    expect(says('Граница: Контент и Эксперты')).toBe('Контент 470 000 ₽, Эксперты 250 000 ₽')
    expect(plain(cell().ariaLabel)).toContain('420 000 ₽')
    fireEvent.pointerUp(window, { pointerId: 1 })
    expect(plain(cell().ariaLabel)).toContain('470 000 ₽')
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(says('Граница: Контент и Эксперты')).toBe('Контент 420 000 ₽, Эксперты 300 000 ₽')
  })

  it('EARS-1014: the areas of the treemap are the amounts, and an empty article has none', () => {
    const { board: draft } = openBoard({
      ...BUDGET.draft!,
      lines: [...BUDGET.draft!.lines, line(null, null, '0')],
    })
    const cells = treemapCells(draft, 1.25)
    expect(cells.map(({ place }) => place)).toEqual([1, 'undistributed', 2, 3])
    expect(cells.map(({ width, height }) => Math.round((width * height) / 100))).toEqual([
      35, 30, 25, 10,
    ])
  })
})

describe('what the board says', () => {
  it('a refused amount stays typed, names what is missing and offers the rest', () => {
    board()
    type(amountField('Эксперты'), '900 000')
    expect(amountField('Эксперты').value).toBe('900 000')
    const alert = screen.getByRole('alert')
    expect(plain(alert.textContent)).toContain(
      'Не распределено: есть 360 000 ₽, а нужно 600 000 ₽. Не хватает 240 000 ₽.',
    )
    expect(says('Эксперты')).toBe('300 000 ₽, 25 %')
    fireEvent.click(within(alert).getByRole('button'))
    expect(says('Эксперты')).toBe('660 000 ₽, 55 %')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('EARS-1012: an article below what it already took warns, and so does the total', () => {
    board()
    expect(plain(document.body.textContent)).toContain('Не хватает 20 000 ₽')
    expect(plain(document.body.textContent)).toContain('Бюджет больше свободного на 200 000 ₽')
    expect(screen.getByRole('button', { name: 'Добавить статью «Переводы» в бюджет' })).toBeTruthy()
  })

  it('EARS-1011: a stale save keeps the screen and offers to reload', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('Черновик изменили.', { status: 409 }))
    board()
    type(amountField('Контент'), '430000')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }))
    await waitFor(() => screen.getByRole('button', { name: 'Загрузить сохранённый черновик' }))
    expect(says('Контент')).toBe('430 000 ₽, 35,8 %')
    const [, request] = vi.mocked(fetch).mock.calls[0]!
    expect(JSON.parse(request!.body as string)).toMatchObject({
      version: 'v1',
      total: '120000000',
      lines: [{ categoryId: 1, amount: '43000000' }, {}, {}],
    })
  })

  it('a reader who is not the author sees the amounts and no control', () => {
    board({ mayEdit: false })
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Сохранить черновик' })).toBeNull()
    expect(plain(document.body.textContent)).toContain('420 000 ₽')
  })

  it.each([
    ['420 000', 42_000_000n],
    ['0', 0n],
    ['10,5', 1_050n],
    ['10,555', null],
    ['-5', null],
    ['много', null],
  ])('«%s» reads as %s minor units', (typed, amount) => {
    expect(parseAmount(typed, 2)).toBe(amount)
  })
})

describe('deleting a draft and appointing another author (EARS-1042)', () => {
  const MEMBERS = [
    { id: 5, name: 'Игорь Набросков' },
    { id: 6, name: 'Ольга Черновикова' },
  ]
  const remove = () => screen.queryByRole('button', { name: 'Удалить черновик' })
  const appoint = () => screen.queryByRole('button', { name: 'Сменить автора' })

  it.each([
    ['its author', { mayEdit: true, appointees: null }, true, false],
    ['an administrator', { mayEdit: false, appointees: MEMBERS }, false, true],
    ['any other member', { mayEdit: false, appointees: null }, false, false],
  ])('EARS-1042: %s sees only what they may do', (_who, props, deletes, appoints) => {
    board(props)
    expect(remove() !== null).toBe(deletes)
    expect(appoint() !== null).toBe(appoints)
  })

  it('EARS-1042: a budget that was put to the vote has nothing to delete', () => {
    board({ budget: { ...BUDGET, state: 'in_approval', draft: null }, appointees: MEMBERS })
    expect(remove()).toBeNull()
    expect(appoint()).not.toBeNull()
  })

  it('EARS-1042: the confirmation names the budget, a refusal stays in it, a success leaves', async () => {
    const answers = [
      new Response('Бюджет уже выносился.', { status: 422 }),
      new Response(null, { status: 204 }),
    ]
    vi.mocked(fetch).mockImplementation(async () => answers.shift()!)
    board()
    fireEvent.click(remove()!)
    const dialog = screen.getByRole('alertdialog', { name: 'Удалить черновик «Весенний цикл»?' })
    expect(fetch).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    expect(await within(dialog).findByText('Бюджет уже выносился.')).toBeTruthy()
    expect(router.replace).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить' }))
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/p/finance/budgets'))
    expect(vi.mocked(fetch).mock.calls).toEqual([
      ['/p/finance/api/budgets/7', { method: 'DELETE' }],
      ['/p/finance/api/budgets/7', { method: 'DELETE' }],
    ])
  })
})
