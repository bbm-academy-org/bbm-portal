import { readFileSync } from 'node:fs'

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement as h, Profiler } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import {
  ARTICLE_COLOURS,
  articleColours,
  openBoard,
  parseAmount,
  refusalText,
  sliverMarks,
  treemapCells,
  type BudgetWire,
  type SpendingWire,
} from '@/app/(platform)/p/(workspace)/finance/budgets/board-view'
import { BudgetBoard } from '@/app/(platform)/p/(workspace)/finance/budgets/[id]/BudgetBoard'
import type { RoundWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import { closed, itemOf, NO_RIGHTS, roundOf, SETTINGS } from '../helpers/budget-round'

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
  author: { id: 5, name: 'Игорь Набросков', left: false },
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

type Shown = {
  budget: BudgetWire
  spending: SpendingWire
  /** Whether the reader is the author: with the draft goes the right to edit it. */
  mayEdit: boolean
  round: RoundWire | null
}
/** One read of the board: the draft and all that stands beside it, of one moment. */
const read = ({
  budget = BUDGET,
  spending = SPENDING,
  mayEdit = true,
  round = null,
}: Partial<Shown> = {}): BudgetBoardBody => ({
  asOf: '2027-02-20T09:00:00.000Z',
  budget,
  money: null,
  spending,
  settings: SETTINGS,
  earlierSettings: [],
  preview: null,
  round,
  earlierRounds: [],
  history: [],
  rights: { ...NO_RIGHTS, editDraft: mayEdit },
})
const element = (
  shown: Partial<Shown> = {},
  props: Partial<Omit<Parameters<typeof BudgetBoard>[0], 'board'>> = {},
) =>
  h(BudgetBoard, {
    board: read(shown),
    articles: [],
    precision: 2,
    places: { projects: [], wholeId: null },
    appointees: null,
    ...props,
  })

const board = ({
  appointees = null,
  ...shown
}: Partial<Shown> & Partial<Pick<Parameters<typeof BudgetBoard>[0], 'appointees'>> = {}) =>
  render(
    element(shown, {
      articles: [
        { id: 1, name: 'Контент' },
        { id: 2, name: 'Эксперты' },
        { id: 3, name: 'Продвижение' },
        { id: 4, name: 'Переводы' },
      ],
      appointees,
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
const shareField = (name: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: `Процент: ${name}` })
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
    expect(screen.queryByRole('button', { name: 'Отменить' })).toBeNull()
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

describe('every move shows both sides before and after (EARS-1007)', () => {
  const moveLine = () => screen.getByRole('group', { name: 'Последнее перемещение' })
  const heard = () => plain(within(moveLine()).getByRole('status').textContent)

  it.each<[string, () => void, string[]]>([
    [
      'the slider',
      () => fireEvent.keyDown(slider('Контент'), { key: 'ArrowRight' }),
      ['Не распределено: 360 000 → 350 000 ₽', 'Контент: 420 000 → 430 000 ₽'],
    ],
    [
      'the amount',
      () => type(amountField('Эксперты'), '250 000'),
      ['Эксперты: 300 000 → 250 000 ₽', 'Не распределено: 360 000 → 410 000 ₽'],
    ],
    [
      'the percentage',
      () => type(shareField('Эксперты'), '50'),
      ['Не распределено: 360 000 → 60 000 ₽', 'Эксперты: 300 000 → 600 000 ₽'],
    ],
    [
      'an edge of the ribbon',
      () => fireEvent.keyDown(slider('Граница: Контент и Эксперты'), { key: 'ArrowRight' }),
      ['Эксперты: 300 000 → 290 000 ₽', 'Контент: 420 000 → 430 000 ₽'],
    ],
  ])('EARS-1007: a move by %s', (_control, move, sides) => {
    board()
    move()
    for (const side of sides) expect(plain(document.body.textContent)).toContain(side)
  })

  it('EARS-1007: a move by the form keeps its before and after once it is made', async () => {
    board()
    const form = screen.getByRole('form', { name: 'Переместить деньги' })
    fireEvent.change(within(form).getByRole('textbox', { name: 'Переместить' }), {
      target: { value: '20 000' },
    })
    fireEvent.submit(form)
    await waitFor(() => expect(says('Контент')).toBe('440 000 ₽, 36,7 %'))
    expect(plain(document.body.textContent)).toContain('Контент: 420 000 → 440 000 ₽')
    expect(plain(document.body.textContent)).toContain('Не распределено: 360 000 → 340 000 ₽')
  })

  it('EARS-1007: the line has its place before the first move, and after the undo', () => {
    board()
    const undoButton = () => within(moveLine()).queryByRole('button', { name: 'Отменить' })
    expect(undoButton()).toBeNull()
    expect(screen.getByRole('region', { name: 'Статьи' }).contains(moveLine())).toBe(true)
    fireEvent.keyDown(slider('Контент'), { key: 'ArrowRight' })
    const undo = undoButton()!
    expect(undo.getAttribute('aria-disabled')).toBeNull()
    act(() => undo.focus())
    fireEvent.click(undo)
    expect(says('Контент')).toBe('420 000 ₽, 35 %')
    expect(undo.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(undo)
    expect(heard()).toBe('Перемещение отменено.')
  })

  it('EARS-1007: with nothing to move between there is no line', () => {
    board({ budget: { ...BUDGET, draft: { ...BUDGET.draft!, lines: [] } } })
    expect(screen.queryByRole('group', { name: 'Последнее перемещение' })).toBeNull()
  })

  it.each<[string, () => void]>([
    [
      'the total changed',
      () => type(screen.getByRole<HTMLInputElement>('textbox', { name: 'Общая сумма' }), '1500000'),
    ],
    [
      'another line was removed',
      () => fireEvent.click(screen.getByRole('button', { name: /^Убрать.*Эксперты/ })),
    ],
  ])(
    'EARS-1007: after %s the line shows no outdated amounts, and the undo is left',
    (_, change) => {
      board()
      type(amountField('Контент'), '430 000')
      expect(plain(moveLine().textContent)).toContain('Не распределено: 360 000 → 350 000 ₽')
      change()
      expect(plain(moveLine().textContent)).not.toContain('→')
      expect(plain(moveLine().textContent)).toContain('10 000 ₽')
      expect(heard()).toBe('')
      fireEvent.click(within(moveLine()).getByRole('button', { name: 'Отменить' }))
      expect(plain(amountField('Контент').value)).toBe('420 000')
    },
  )

  it('EARS-1007: a move that can no longer be undone is not offered for it', () => {
    board()
    type(amountField('Контент'), '320 000')
    type(screen.getByRole<HTMLInputElement>('textbox', { name: 'Общая сумма' }), '750 000')
    const said = plain(moveLine().textContent)
    expect(said).not.toContain('Можно вернуть')
    expect(said).toContain('Вернуть 100 000 ₽ в «Контент» уже нельзя')
    expect(said).toContain('есть 10 000 ₽, а нужно 100 000 ₽')
    const undo = within(moveLine()).getByRole('button', { name: 'Отменить' })
    expect(undo.getAttribute('aria-disabled')).toBe('true')
    const why = document.getElementById(undo.getAttribute('aria-describedby')!)
    expect(why?.textContent).toContain('уже нельзя')
    fireEvent.click(undo)
    expect(plain(amountField('Контент').value)).toBe('320 000')
  })

  it('EARS-1007: a move that named the removed line is gone from the line', () => {
    board()
    type(amountField('Эксперты'), '310 000')
    fireEvent.click(screen.getByRole('button', { name: /^Убрать.*Эксперты/ }))
    expect(plain(moveLine().textContent)).not.toContain('Эксперты')
    expect(within(moveLine()).queryByRole('button')).toBeNull()
  })
})

describe('every article has its own colour (EARS-1014)', () => {
  const colourAt = (selector: string) => {
    const place = document.querySelector<HTMLElement>(selector)!
    return place.closest<HTMLElement>('[style*="--article"]')!.style.getPropertyValue('--article')
  }
  const inThreeViews = (id: number | 'reserve', name: string) => [
    colourAt(`[data-segment="${id}"]`),
    colourAt(`[data-cell="${id}"]`),
    screen
      .getByRole('button', { name })
      .closest<HTMLElement>('tr')!
      .style.getPropertyValue('--article'),
  ]
  const lines = [...BUDGET.draft!.lines, line(null, null, '6000000')]
  const withReserve = { ...BUDGET, draft: { ...BUDGET.draft!, lines } }

  it.each([true, false])('EARS-1014: one colour in the three views, author: %s', (mayEdit) => {
    board({ budget: withReserve, mayEdit })
    const all = [
      inThreeViews(1, 'Контент'),
      inThreeViews(2, 'Эксперты'),
      inThreeViews(3, 'Продвижение'),
      inThreeViews('reserve', 'Резерв'),
    ]
    for (const views of all) expect(new Set(views).size).toBe(1)
    expect(new Set(all.map(([colour]) => colour)).size).toBe(4)
    for (const view of ['segment', 'cell']) {
      const free = document.querySelector<HTMLElement>(`[data-${view}="undistributed"]`)!
      expect(free.style.getPropertyValue('--article'), 'neutral').toBe('')
    }
  })

  it('EARS-1014: it stays when amounts change, a line before it goes and the page reloads', () => {
    board()
    const before = inThreeViews(3, 'Продвижение')
    type(amountField('Продвижение'), '300 000')
    fireEvent.click(screen.getByRole('button', { name: /^Убрать.*Контент/ }))
    expect(inThreeViews(3, 'Продвижение')).toEqual(before)
    cleanup()
    const left = { ...BUDGET.draft!, lines: BUDGET.draft!.lines.slice(2) }
    board({ budget: { ...BUDGET, draft: left } })
    expect(inThreeViews(3, 'Продвижение')).toEqual(before)
  })

  const coloursOf = (ids: (number | 'reserve')[]) => {
    const colours = articleColours(ids)
    return ids.map((id) => colours.get(id)!)
  }
  const ids = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index)

  it('EARS-1014: of two articles with one colour, the higher id takes the next free one', () => {
    const [low, next, high] = coloursOf([1, 2, 17])
    expect([low, next]).toEqual(coloursOf([1, 2]))
    expect(high).toBe(coloursOf([3])[0])
    expect(coloursOf([17, 2, 1]), 'in any order of the lines').toEqual([high, next, low])
    expect(coloursOf([15, 31]), 'after the last colour comes the first').toEqual([
      coloursOf([15])[0],
      coloursOf([16])[0],
    ])
  })

  it('EARS-1014: up to sixteen articles never share a colour, whatever their ids', () => {
    expect(ARTICLE_COLOURS).toBe(16)
    for (const set of [ids(5, 20), ids(1, 16).map((id) => id * 16), [3, 19, 35, 4, 20, 5]]) {
      const colours = coloursOf([...set, 'reserve'])
      expect(new Set(colours).size).toBe(set.length + 1)
    }
  })

  it('EARS-1014: beyond sixteen a colour comes back only far from its first place', () => {
    for (const set of [ids(1, 40), ids(1, 40).map((id) => id * 16), ids(1, 40).reverse()]) {
      const colours = coloursOf(set)
      for (const [at, colour] of colours.entries()) {
        expect(colours.slice(at + 1, at + 8)).not.toContain(colour)
      }
      expect(new Set(colours).size).toBe(ARTICLE_COLOURS)
    }
  })

  it.each([true, false])(
    'EARS-1014: ids sixteen apart differ on the board, author: %s',
    (mayEdit) => {
      const twins = [line(1, 'Контент', '10000000'), line(17, 'Съёмка', '10000000')]
      board({ budget: { ...BUDGET, draft: { ...BUDGET.draft!, lines: twins } }, mayEdit })
      const [first, second] = [inThreeViews(1, 'Контент'), inThreeViews(17, 'Съёмка')]
      for (const views of [first, second]) expect(new Set(views).size).toBe(1)
      expect(first[0]).not.toBe(second[0])
    },
  )

  it('every colour is declared in both themes and carries its text at 4.5 or more', () => {
    const css = readFileSync('src/ui/theme.css', 'utf8')
    const [light, dark] = css
      .slice(css.indexOf('\n[data-bbm-language] {'))
      .split('\n.dark [data-bbm-language]')
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5]
        .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    for (const theme of [light!, dark!]) {
      const valueOf = (token: string) =>
        new RegExp(`${token}: (#[0-9a-f]{6});`).exec(theme)?.[1] ?? expect.fail(token)
      const colours = [...coloursOf([...ids(1, ARTICLE_COLOURS), 'reserve'])].map((colour) =>
        valueOf(colour),
      )
      expect(new Set(colours).size).toBe(ARTICLE_COLOURS + 1)
      const fills = [...colours]
      for (const colour of coloursOf(ids(1, ARTICLE_COLOURS))) {
        colours.push(valueOf(`${colour}-on`), valueOf(`${colour}-line`))
        valueOf(`${colour}-mark`)
      }
      // the quieter ink of the number is read on the fill at rest only
      for (const [ink, under] of [
        ['--ink-1', colours],
        ['--ink-2', fills],
      ] as const) {
        for (const colour of under) {
          const [high, low] = [luminance(valueOf(ink)), luminance(colour)].sort((a, b) => b - a)
          expect((high! + 0.05) / (low! + 0.05), `${ink} on ${colour}`).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })
})

describe('a drag (EARS-1009)', () => {
  const EDGE = 'Граница: Контент и Эксперты'
  let frames: FrameRequestCallback[] = []
  const frame = () => act(() => frames.splice(0).forEach((paint) => paint(0)))
  const rendered = vi.fn()
  const segment = (id: number) => document.querySelector<HTMLElement>(`[data-segment="${id}"]`)!
  const status = () =>
    within(screen.getByRole('group', { name: 'Последнее перемещение' })).getByRole('status')
  const line = () => plain(status().parentElement!.textContent)
  /** Every element as it is drawn, its own text and what a field holds; React counts its ids on. */
  const page = () =>
    [...document.body.querySelectorAll<HTMLElement>('*')].map((element) => [
      element.tagName,
      ...[...element.attributes]
        .filter(({ value, name }) => name !== 'class' || value !== '')
        .map(({ name, value }) => `${name}=${value.replace(/_r_\w+_/g, 'id')}`)
        .sort(),
      ...[...element.childNodes]
        .filter((node) => node.nodeType === 3)
        .map((node) => node.nodeValue),
      (element as HTMLInputElement).value,
    ])
  /** The ribbon and the way of every thumb are 1,200 pixels, a thousand roubles each. */
  const show = () => {
    render(h(Profiler, { id: 'board', onRender: rendered }, element()))
  }
  const press = (name: string, clientX: number) => {
    fireEvent.pointerDown(slider(name), { button: 0, clientX, pointerId: 1 })
    rendered.mockClear()
  }
  const move = (name: string, clientX: number) =>
    fireEvent.pointerMove(slider(name), { clientX, pointerId: 1 })
  const letGo = (name: string) => fireEvent.pointerUp(slider(name), { pointerId: 1 })

  beforeEach(() => {
    frames = []
    vi.stubGlobal('requestAnimationFrame', (paint: FrameRequestCallback) => frames.push(paint))
    vi.stubGlobal('cancelAnimationFrame', () => frames.splice(0))
    HTMLElement.prototype.setPointerCapture = () => {}
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1_200)
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.slot === 'slider-thumb' ? 18 : 1_218
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: 1_218,
    } as DOMRect)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    ['an edge', EDGE],
    ['a slider', 'Контент'],
  ])('%s in hand renders nothing; let go it is one move and one render', (_what, name) => {
    show()
    press(name, 429)
    for (const x of [440, 455, 470, 479.4]) {
      move(name, x)
      frame()
    }
    expect(rendered).not.toHaveBeenCalled()
    expect(status().textContent).toBe('')
    expect(says('Контент')).toBe('420 000 ₽, 35 %')
    // and yet the page shows the drag: the figures to a step, the geometry to the pixel
    expect(plain(amountField('Контент').value)).toBe('470 000')
    expect(plain(shareField('Контент').value)).toBe('39,2')
    expect(line()).toContain('Контент: 420 000 → 470 000 ₽')
    expect(parseFloat(segment(1).style.width)).toBeCloseTo(470.4 / 12, 3)
    expect(plain(segment(1).textContent)).toContain('470 000 ₽39,2 %')

    letGo(name)
    expect(rendered).toHaveBeenCalledOnce()
    expect(says('Контент')).toBe('470 000 ₽, 39,2 %')
    expect(parseFloat(segment(1).style.width)).toBeCloseTo(470 / 12, 3)
    expect(plain(status().textContent)).toMatch(/^Перемещено 50 000 ₽\./)
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(says('Контент')).toBe('420 000 ₽, 35 %')
    expect(screen.getByRole('button', { name: 'Отменить' }).ariaDisabled).toBe('true')
  })

  it('once let go the page is what React draws for the same move made without a pointer', () => {
    show()
    type(amountField('Контент'), '470000')
    const expected = page()
    cleanup()
    show()
    press('Контент', 429)
    for (const x of [300, 900, 479]) {
      move('Контент', x)
      frame()
    }
    letGo('Контент')
    expect(page()).toEqual(expected)
  })

  it.each([
    ['an edge', EDGE],
    ['a slider', 'Контент'],
  ])('%s taken from the hand puts the whole page back', (_what, name) => {
    show()
    act(() => slider(name).focus())
    const before = page()
    press(name, 429)
    for (const x of [300, 900]) {
      move(name, x)
      frame()
    }
    expect(page()).not.toEqual(before)
    fireEvent.pointerCancel(slider(name), { pointerId: 1 })
    expect(page()).toEqual(before)
    expect(rendered).not.toHaveBeenCalled()
    expect(frames).toHaveLength(0)
  })

  it('a lost pointer keeps what was shown, also the position no frame has painted yet', () => {
    show()
    press(EDGE, 420)
    move(EDGE, 470)
    fireEvent.lostPointerCapture(slider(EDGE), { pointerId: 1 })
    expect(says(EDGE)).toBe('Контент 470 000 ₽, Эксперты 250 000 ₽')
  })

  it('EARS-1014: the treemap stands still until the pointer is let go', () => {
    show()
    const map = () => document.querySelector('[data-treemap]')!.outerHTML
    const before = map()
    press(EDGE, 420)
    move(EDGE, 470)
    frame()
    expect(map()).toBe(before)
    letGo(EDGE)
    expect(map()).not.toBe(before)
  })

  it('an edge pushed past its neighbour stops where that one is empty', () => {
    show()
    press(EDGE, 420)
    move(EDGE, 1_190)
    frame()
    expect(segment(2).style.display).toBe('none')
    letGo(EDGE)
    expect(says(EDGE)).toBe('Контент 720 000 ₽, Эксперты 0 ₽')
  })

  describe('pressed straight from a field with text not yet entered', () => {
    const totalField = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Общая сумма' })
    const track = () => slider('Контент').closest('[data-slot="slider"]')!
    const reach = () =>
      track().querySelector<HTMLElement>('[data-slot="slider-reach"]')!.style.width
    /** Types into a field, enters it or not, and drags «Контент» by its track to `x`. */
    const typeAndDrag = (
      field: () => HTMLInputElement,
      text: string,
      x: number,
      entered: boolean,
    ) => {
      show()
      act(() => field().focus())
      fireEvent.change(field(), { target: { value: text } })
      if (entered) fireEvent.keyDown(field(), { key: 'Enter' })
      fireEvent.pointerDown(track(), { button: 0, clientX: 300, pointerId: 1 })
      fireEvent.pointerMove(track(), { clientX: x, pointerId: 1 })
      frame()
      fireEvent.pointerUp(track(), { pointerId: 1 })
    }

    it.each([
      ['an amount', 'Эксперты', '400000', 509, '500 000 ₽, 41,7 %', 680 / 12],
      ['an amount, past the new reach', 'Эксперты', '400000', 749, '680 000 ₽, 56,7 %', 680 / 12],
      ['a refused amount', 'Эксперты', '9000000', 749, '740 000 ₽, 61,7 %', 780 / 12],
      ['a refused amount of the row itself', 'Контент', '9000000', 749, '740 000 ₽, 61,7 %', 65],
      ['a total', null, '2400000', 309, '600 000 ₽, 25 %', 1_980 / 24],
    ])('%s: the slider counts with what the entry has made', (_what, row, text, x, said, share) => {
      const field = () => (row === null ? totalField() : amountField(row))
      typeAndDrag(field, text, x, true)
      const expected = page()
      cleanup()
      typeAndDrag(field, text, x, false)
      expect(says('Контент')).toBe(said)
      expect(parseFloat(reach())).toBeCloseTo(share, 2)
      expect(page()).toEqual(expected)
    })

    it.each([
      ['an amount', '400000', 'Контент 430 000 ₽, Эксперты 390 000 ₽'],
      ['a refused amount', '9000000', 'Контент 430 000 ₽, Эксперты 290 000 ₽'],
    ])('%s: so does an edge', (_what, text, said) => {
      show()
      act(() => amountField('Эксперты').focus())
      fireEvent.change(amountField('Эксперты'), { target: { value: text } })
      press(EDGE, 420)
      move(EDGE, 430)
      letGo(EDGE)
      expect(says(EDGE)).toBe(said)
    })

    it('a click straight from the field stops at the new reach', () => {
      show()
      act(() => amountField('Эксперты').focus())
      fireEvent.change(amountField('Эксперты'), { target: { value: '400000' } })
      fireEvent.pointerDown(track(), { button: 0, clientX: 749, pointerId: 1 })
      fireEvent.pointerUp(track(), { pointerId: 1 })
      expect(says('Контент')).toBe('680 000 ₽, 56,7 %')
      expect(parseFloat(reach())).toBeCloseTo(680 / 12, 2)
    })
  })

  describe('a second finger', () => {
    const finger = (pointerId: number) => ({
      down: (name: string, clientX: number) =>
        fireEvent.pointerDown(slider(name), { button: 0, clientX, pointerId }),
      move: (name: string, clientX: number) =>
        fireEvent.pointerMove(slider(name), { clientX, pointerId }),
      up: (name: string) => fireEvent.pointerUp(slider(name), { pointerId }),
    })
    const [one, two] = [finger(1), finger(2)]

    it.each([
      ['an edge', EDGE, [1, 2]],
      ['an edge', EDGE, [2, 1]],
      ['a slider', 'Контент', [1, 2]],
      ['a slider', 'Контент', [2, 1]],
    ])('on %s in hand is ignored (%s, let go in the order %s)', (_what, name, order) => {
      show()
      one.down(name, 429)
      one.move(name, 529)
      frame()
      two.down(name, 529)
      two.move(name, 600)
      frame()
      expect(plain(amountField('Контент').value)).toBe('520 000')
      for (const pointer of order) finger(pointer).up(name)
      expect(says('Контент')).toBe('520 000 ₽, 43,3 %')
      const shown = page()
      cleanup()
      show()
      press(name, 429)
      move(name, 529)
      frame()
      letGo(name)
      expect(shown).toEqual(page())
    })

    it('on another slider leaves the page as the draft is, though no frame came between', () => {
      show()
      one.down('Контент', 429)
      one.move('Контент', 729)
      two.down('Эксперты', 309)
      two.move('Эксперты', 409)
      one.up('Контент')
      two.up('Эксперты')
      const shown = page()
      const [content, experts] = ['Контент', 'Эксперты'].map((name) => amountField(name).value)
      expect(says('Контент')).toContain(plain(content))
      expect(says('Эксперты')).toContain(plain(experts))
      // What React draws anew has nothing left over from a drag.
      fireEvent.pointerDown(slider('Контент'), { button: 0, clientX: 729, pointerId: 1 })
      fireEvent.pointerCancel(slider('Контент'), { pointerId: 1 })
      expect(page()).toEqual(shown)
      const reach = (name: string) =>
        parseFloat(
          slider(name)
            .closest('[data-slot="slider"]')!
            .querySelector<HTMLElement>('[data-slot="slider-reach"]')!.style.width,
        )
      expect(reach('Контент')).toBeCloseTo(780 / 12, 2)
      expect(reach('Эксперты')).toBeCloseTo(360 / 12, 2)
    })

    it('that takes the focus from an edge beside an empty article ends its drag', () => {
      show()
      act(() => slider(EDGE).focus())
      fireEvent.keyDown(slider(EDGE), { key: 'End' })
      one.down(EDGE, 720)
      one.move(EDGE, 620)
      frame()
      expect(plain(amountField('Контент').value)).toBe('620 000')
      two.down('Продвижение', 129)
      expect(screen.queryByRole('slider', { name: EDGE })).toBeNull()
      expect(plain(amountField('Контент').value)).toBe('720 000')
      two.up('Продвижение')
      expect(says('Контент')).toBe('720 000 ₽, 60 %')
    })
  })
})

describe('an article too narrow for a label (EARS-1014)', () => {
  const marks = (amounts: string[], width: number) =>
    sliverMarks(
      openBoard({
        ...BUDGET.draft!,
        total: '100000',
        lines: amounts.map((amount, index) => line(index + 1, `Статья ${index + 1}`, amount)),
      }).board,
      width,
    )

  it('EARS-1014: its number stands under its segment, the wide and the empty have none', () => {
    expect(marks(['50000', '1000', '0', '30000'], 1000)).toEqual([
      { place: 2, at: 505, under: 505 },
    ])
  })

  it('EARS-1014: the numbers of neighbours do not cover each other or leave the card', () => {
    expect(marks(['50000', '400', '400'], 1000).map(({ at }) => at)).toEqual([499, 509])
    expect(marks(['99200', '400', '400'], 1000).map(({ at }) => at)).toEqual([991, 1001])
    expect(marks(['99900', '50', '50'], 1000).map(({ at }) => at)).toEqual([993, 1003])
  })

  it('EARS-1014: on a phone a run of slivers has its numbers around it, not to the right of it', () => {
    const run = marks(['70000', '3000', '2000', '500', '400', '300'], 330)
    const off = run.map(({ at, under }) => at - under)
    expect(Math.abs(off.reduce((sum, by) => sum + by, 0)), 'centred').toBeLessThan(1)
    expect(run.map(({ under }) => Math.round(under))).toEqual([236, 244, 248, 250, 251])
    for (const [index, { at }] of run.slice(1).entries()) {
      expect(at - run[index]!.at).toBeGreaterThanOrEqual(10)
    }
  })
})

describe('the page as the server sends it', () => {
  it('EARS-1014: has no number of a narrow article before the ribbon is measured', () => {
    const page = document.createElement('div')
    page.innerHTML = renderToString(element())
    const marks = [...page.querySelectorAll<HTMLElement>('[data-sliver]')]
    expect(marks).toHaveLength(3)
    for (const mark of marks) expect(mark.style.display).toBe('none')
    for (const leader of page.querySelectorAll<SVGLineElement>('line')) {
      expect(leader.style.display).toBe('none')
    }
  })
})

describe('one place keeps a refused entry (EARS-1009, 1011)', () => {
  const text = () => plain(document.body.textContent)
  const invalid = () =>
    screen.getAllByRole('textbox').filter((field) => field.getAttribute('aria-invalid') === 'true')
  const stale = async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response('Черновик изменили.', { status: 409 }))
      .mockResolvedValueOnce(Response.json(read()))
    type(amountField('Контент'), '430000')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Загрузить сохранённый черновик' }))
    await waitFor(() => expect(says('Контент')).toBe('420 000 ₽, 35 %'))
  }

  it('EARS-1011: reloading the saved draft clears the refused amount of a row', async () => {
    board()
    type(amountField('Эксперты'), '900 000')
    await stale()
    expect(plain(amountField('Эксперты').value)).toBe('300 000')
    expect(invalid()).toEqual([])
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('EARS-1011: it clears a refused percentage, a refused total and the form too', async () => {
    board()
    type(shareField('Продвижение'), 'абв')
    const field = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name })
    type(field('Общая сумма'), '100 000')
    fireEvent.change(field('Переместить'), { target: { value: '9 000 000' } })
    expect(invalid()).toHaveLength(3)
    await stale()
    expect(shareField('Продвижение').value).toBe('10')
    expect(plain(field('Общая сумма').value)).toBe('1 200 000')
    expect(field('Переместить').value).toBe('')
    expect(invalid()).toEqual([])
  })

  it('EARS-1009: a refusal stands under the field that was typed in', () => {
    board()
    type(shareField('Эксперты'), 'абв')
    const alert = screen.getByRole('alert')
    expect(alert.closest('td')).toBe(shareField('Эксперты').closest('td'))
    expect(shareField('Эксперты').getAttribute('aria-describedby')).toBe(alert.id)
    expect(amountField('Эксперты').getAttribute('aria-describedby')).toBeNull()
    expect(invalid()).toEqual([shareField('Эксперты')])
  })

  it('EARS-1009: the offer clears a refused percentage also when the shown share stays', () => {
    board({
      budget: {
        ...BUDGET,
        draft: { ...BUDGET.draft!, lines: [line(1, 'Контент', '119999900')], undistributed: '100' },
      },
    })
    type(shareField('Контент'), '101')
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button'))
    expect(shareField('Контент').value).toBe('100')
    expect(invalid()).toEqual([])
  })

  it('EARS-1009: a refused percentage is counted of the total as it is now', () => {
    board()
    type(shareField('Эксперты'), '60')
    expect(text()).toContain('Не хватает 60 000 ₽.')
    type(screen.getByRole('textbox', { name: 'Общая сумма' }), '2 000 000')
    expect(shareField('Эксперты').value).toBe('60')
    expect(text()).toContain('Теперь денег хватает: нажмите Enter в поле.')
    fireEvent.keyDown(shareField('Эксперты'), { key: 'Enter' })
    expect(says('Эксперты')).toBe('1 200 000 ₽, 60 %')
    expect(invalid()).toEqual([])
  })

  it('EARS-1009: typing in the other field of the row gives the refused text up whole', () => {
    board()
    type(shareField('Эксперты'), '99')
    fireEvent.change(amountField('Эксперты'), { target: { value: '1' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(shareField('Эксперты').value).toBe('25')
    expect(invalid()).toEqual([])
  })

  it('EARS-1011: «Всё сохранено» is not said while a refused entry is on the screen', () => {
    board()
    expect(text()).toContain('Всё сохранено')
    type(shareField('Эксперты'), 'абв')
    expect(text()).not.toContain('Всё сохранено')
    expect(text()).toContain('Отклонённый ввод не сохранён')
    fireEvent.keyDown(shareField('Эксперты'), { key: 'Escape' })
    expect(text()).toContain('Всё сохранено')
  })

  it.each(['9 000 000', 'абв'])(
    'EARS-1011: nor beside the amount «%s» refused in the move form',
    async (typed) => {
      board()
      const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Переместить' })
      fireEvent.change(field, { target: { value: typed } })
      await waitFor(() => expect(text()).toContain('Отклонённый ввод не сохранён'))
      expect(text()).not.toContain('Всё сохранено')
      fireEvent.change(field, { target: { value: '20 000' } })
      await waitFor(() => expect(text()).toContain('Всё сохранено'))
    },
  )
})

describe('what the board says', () => {
  it('a refusal of the server names its days as the list does', () => {
    expect(
      refusalText(
        'У проекта уже есть бюджет «Пример» с 2026-01-01 по 2027-03-31. Выберите другой период (EARS-1002).',
      ),
    ).toBe(
      'У проекта уже есть бюджет «Пример» с 1 января 2026 по 31 марта 2027. Выберите другой период.',
    )
  })

  it('a sentence of the server writes its money as the screen does', () => {
    expect(
      refusalText(
        'Не распределено 40\u00a0000,00 RUB, а сумма 1\u00a0160\u00a0000,50 RUB (EARS-1015).',
      ),
    ).toBe('Не распределено 40\u00a0000\u00a0₽, а сумма 1\u00a0160\u00a0000,50\u00a0₽.')
  })

  it('a refusal of the server is shown without the id of its clause', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('Загрузите черновик заново (EARS-1011).', { status: 409 }),
    )
    board()
    type(amountField('Контент'), '430000')
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить черновик' }))
    expect(await screen.findByText('Загрузите черновик заново.')).toBeTruthy()
  })

  it('an article that went to the archive is marked on its row', () => {
    const draft = BUDGET.draft!
    const [first, ...rest] = draft.lines
    board({
      budget: { ...BUDGET, draft: { ...draft, lines: [{ ...first!, archived: true }, ...rest] } },
    })
    expect(screen.getAllByText(/Статья в архиве/)).toHaveLength(1)
  })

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
    expect(plain(document.body.textContent)).toContain(
      'Бюджет больше свободного в общем лимите на 200 000 ₽',
    )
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
    board({
      budget: { ...BUDGET, state: 'in_approval', draft: null },
      round: roundOf([itemOf(1, 'Контент', '42000000')]),
      appointees: MEMBERS,
    })
    expect(remove()).toBeNull()
    expect(appoint()).not.toBeNull()
  })

  const PASSED = closed(itemOf(1, 'Контент', '42000000'), 'accepted')
  const LEFT_OUT = closed(itemOf(2, 'Эксперты', '30000000'), 'not_accepted')
  const OPEN = itemOf(2, 'Эксперты', '30000000')
  const over = { open: false, overAt: '2027-01-04T09:00:00.000Z' }
  const cancelled = { ...over, withdrawnAt: '2027-01-04T09:00:00.000Z' }
  const put = { ...BUDGET, draft: null }
  const inForce = { ...put, limit: '42000000' }
  const ON_VOTE =
    'Новый автор будет отвечать на возражения, сможет изменить суммы и отменить голосование. Ответы и суммы останутся как есть.'

  it.each<[string, Partial<Shown>, string]>([
    [
      'a draft',
      { budget: BUDGET },
      'Черновик перейдёт к новому автору, и менять его сможет только он. Суммы останутся как есть.',
    ],
    ['an open vote', { budget: { ...put, state: 'in_approval' }, round: roundOf([OPEN]) }, ON_VOTE],
    [
      'an open vote with an article in force',
      { budget: { ...inForce, state: 'partly_approved' }, round: roundOf([PASSED, OPEN]) },
      ON_VOTE,
    ],
    [
      'a cancelled vote with nothing in force',
      { budget: put, round: roundOf([LEFT_OUT], { ...cancelled, state: 'withdrawn' }) },
      'Новый автор сможет исправить бюджет и вынести его на голосование снова. Прошлое голосование останется в истории.',
    ],
  ])('EARS-1042: on %s the form says what the new author can do', (_state, shown, says) => {
    board({ mayEdit: false, ...shown, appointees: MEMBERS })
    fireEvent.click(appoint()!)
    expect(
      within(screen.getByRole('dialog', { name: 'Сменить автора бюджета' })).getByText(says),
    ).toBeTruthy()
  })

  it.each<[string, Partial<Shown>]>([
    [
      'a finished vote where every article passed',
      {
        budget: { ...inForce, state: 'approved' },
        round: roundOf([PASSED], { ...over, state: 'accepted' }),
      },
    ],
    [
      'a cancelled vote with an article in force',
      {
        budget: { ...inForce, state: 'partly_approved' },
        round: roundOf([PASSED, LEFT_OUT], { ...cancelled, state: 'partly_accepted' }),
      },
    ],
  ])('EARS-1042: after %s no other author is offered: nothing is left to do', (_state, shown) => {
    board({ mayEdit: false, ...shown, appointees: MEMBERS })
    expect(appoint()).toBeNull()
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

describe('the rules from a budget page', () => {
  it('EARS-1046: the header links to them in a new tab, on a draft and on a vote', () => {
    for (const round of [null, roundOf([itemOf(1, 'Контент', '100')])]) {
      board({ round })
      const link = screen.getByRole('link', { name: /^Правила согласования/ })
      expect(link.getAttribute('href')).toBe('/p/finance/reports/budget#approval-rules')
      expect(link.getAttribute('target')).toBe('_blank')
      // Beside the title, which stands still; the actions slide as their notes change.
      expect(link.closest('header > div')!.querySelector('h1')).not.toBeNull()
      cleanup()
    }
  })
})
