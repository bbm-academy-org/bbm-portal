import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'

import { boardOfRound, closed, itemOf, moneyOf, roundOf, voteOf } from '../helpers/budget-round'
import { browserParts, plain, serveAt, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * Starting over after a vote cancelled with nothing in force — spec 746 EARS-1003, 1004, 1011,
 * 1021, scenario 11 (issue #770). Every name and amount is invented.
 */
const CONTENT = itemOf(1, 'Контент', '42000000', {
  votes: [voteOf(1, 11, 'yes'), voteOf(2, 12, 'objection', { comment: 'Рано' })],
})
const PLATFORM = itemOf(2, 'Платформа', '20000000')
const CANCELLED = roundOf([closed(CONTENT, 'not_accepted'), closed(PLATFORM, 'not_accepted')], {
  state: 'withdrawn',
  open: false,
  withdrawnAt: '2027-01-04T09:00:00.000Z',
})
const AUTHOR = { memberId: 5, startOver: true }
const OVER = boardOfRound(CANCELLED, AUTHOR)

/** The draft that starting over makes of the cancelled vote. */
const draftOf = (
  rest: Partial<BudgetBoardBody> = {},
  budget: Partial<BudgetBoardBody['budget']> = {},
): BudgetBoardBody => ({
  ...OVER,
  money: null,
  rights: { ...OVER.rights, startOver: false, editDraft: true },
  ...rest,
  budget: {
    ...OVER.budget,
    draft: {
      state: 'draft',
      version: 'v1',
      total: '62000000',
      undistributed: '0',
      lines: [CONTENT, PLATFORM].map(({ categoryId, articleName, amount }) => ({
        categoryId,
        articleName,
        amount,
        note: null,
        archived: false,
      })),
    },
    ...budget,
  },
})
const PLACES = {
  places: {
    projects: [
      { id: 3, name: 'Учебный проект' },
      { id: 4, name: 'Клуб' },
    ],
    wholeId: 1,
  },
}

const text = () => plain(document.body.textContent)
const button = (name: string) => screen.getByRole('button', { name })
const amountOf = (name: string) => plain(screen.getByRole('slider', { name }).ariaValueText)
const toastWith = (words: string) =>
  waitFor(() => {
    const said = [...document.querySelectorAll('[data-sonner-toast]')].map((one) =>
      plain(one.textContent),
    )
    expect(said.some((one) => one.includes(words))).toBe(true)
  })

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  // A toast outlives its screen, and the next one would show it again.
  toast.dismiss()
  vi.unstubAllGlobals()
})

describe('after a cancelled vote (EARS-1004, 1021)', () => {
  it('EARS-1004: the author starts over in one act and gets the previous articles and amounts', async () => {
    let done = false
    const sent = serveAt(() => (done ? draftOf() : OVER), {
      '/7/draft': () => ((done = true), {}),
    })
    show(OVER)
    expect(text()).toContain('Голосование отменено, ни одна статья не вступила в силу')
    fireEvent.click(button('Исправить и предложить снова'))
    await toastWith('Черновик открыт')
    expect(sent).toEqual([{ method: 'POST', path: '/7/draft', body: undefined }])
    expect(amountOf('Контент')).toMatch(/^420 000 ₽/)
    expect(amountOf('Платформа')).toMatch(/^200 000 ₽/)
    expect(text()).toContain('Статьи и суммы взяты из него, всё можно изменить.')
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Зимний цикл'))
  })

  it('EARS-1004: everybody else reads whose turn it is, and has no such button', () => {
    show(boardOfRound(CANCELLED, { memberId: 11 }))
    expect(screen.queryByRole('button', { name: 'Исправить и предложить снова' })).toBeNull()
    expect(text()).toContain('может его автор, Игорь Набросков.')
  })

  it('EARS-1021: with something in force no new draft is offered', () => {
    const items = [closed(CONTENT, 'accepted'), closed(PLATFORM, 'not_accepted')]
    show(
      boardOfRound(
        { ...CANCELLED, items, state: 'partly_accepted' },
        { ...AUTHOR, startOver: false },
      ),
    )
    expect(screen.queryByRole('button', { name: 'Исправить и предложить снова' })).toBeNull()
    expect(text()).toContain('Статьи, которые прошли раньше, остаются в силе.')
  })

  it('EARS-1004: a refusal stands beside the act, which can be repeated', async () => {
    const sent = serveAt(() => OVER, {
      '/7/draft': () => ({ status: 422, text: 'Не создан (EARS-1004).' }),
    })
    show(OVER)
    fireEvent.click(button('Исправить и предложить снова'))
    expect((await screen.findByText('Не создан.')).closest('[role=alert]')).not.toBeNull()
    fireEvent.click(button('Исправить и предложить снова'))
    await waitFor(() => expect(sent).toHaveLength(2))
  })

  it.each([
    ['the draft is there already', draftOf()],
    ['the act is no longer theirs', boardOfRound(CANCELLED, { memberId: 5 })],
  ])('EARS-1004: a refusal is told also when %s and its place is gone', async (_, fresh) => {
    serveAt(() => fresh, {
      '/7/draft': () => ({ status: 422, text: 'Черновик уже есть (EARS-1004).' }),
    })
    show(OVER)
    fireEvent.click(button('Исправить и предложить снова'))
    await toastWith('Черновик уже есть.')
    expect(screen.queryByRole('button', { name: 'Исправить и предложить снова' })).toBeNull()
  })
})

describe('the draft of a budget that was voted on (EARS-1004, 1040)', () => {
  it('EARS-1004: the cancelled vote stays in the history with its amounts and named answers', () => {
    show(draftOf())
    const earlier = screen.getByRole('region', { name: 'Отменённые голосования' })
    const one = within(earlier).getByRole('button', { name: /^Открыто 1 января 2027, 12:00, 620/ })
    expect(plain(earlier.textContent)).not.toContain('Анна Примерова')
    fireEvent.click(one)
    expect(plain(earlier.textContent)).toMatch(/Контент420 000 ₽Анна Примерова: согласен/)
    expect(plain(earlier.textContent)).toContain('Борис Образцов: возражает. Рано')
    expect(plain(earlier.textContent)).toContain('Вера Тестова: нет ответа')
  })

  it('EARS-1014: its line names the sum that was on the vote, and the whole budget where that is more', () => {
    const line = (round: typeof CANCELLED) => {
      cleanup()
      show(draftOf({ round }))
      const earlier = screen.getByRole('region', { name: 'Отменённые голосования' })
      return plain(within(earlier).getByRole('button').textContent)
    }
    expect(line(CANCELLED)).toMatch(/, 620 000 ₽$/)
    const lowered = { ...CANCELLED, money: moneyOf(CANCELLED.items, 8_000_000n) }
    expect(line(lowered)).toMatch(/, 620 000 ₽, весь бюджет 700 000 ₽$/)
  })

  describe('an amount changed inside the cancelled vote (EARS-1004, 1022)', () => {
    const REPLY = {
      id: 1,
      author: { id: 5, name: 'Игорь Набросков' },
      body: 'Цена рынка',
      repliedAt: '2027-01-02T10:00:00.000Z',
    }
    const FORMER = voteOf(3, 13, 'objection', { comment: 'Дорого', replies: [REPLY] })
    const change = {
      amountBefore: '20000000',
      putAt: '2027-01-03T09:00:00.000Z',
      changeReason: 'Нашли дешевле',
      changedBy: 'Игорь Набросков',
      earlier: [
        {
          lineId: 90,
          version: 1,
          amount: '20000000',
          putAt: PLATFORM.putAt,
          termEndsAt: PLATFORM.termEndsAt!,
          changeReason: null,
          changedBy: null,
          votes: [voteOf(4, 11, 'yes'), FORMER],
        },
      ],
      earlierObjections: [
        {
          voteId: 3,
          memberId: 13,
          name: 'Вера Тестова',
          left: false,
          comment: 'Дорого',
          votedAt: FORMER.votedAt,
          replies: [REPLY],
          amount: '20000000',
        },
      ],
    }
    const LIFTED = voteOf(5, 12, 'objection', {
      comment: 'Всё ещё много',
      replies: [{ ...REPLY, id: 2, body: 'Меньше не выйдет' }],
      lifting: { id: 6, liftedAt: '2027-01-03T12:00:00.000Z' },
    })
    const lowered = closed(PLATFORM, 'not_accepted', {
      ...change,
      amount: '12000000',
      votes: [LIFTED],
    })
    const removed = closed(PLATFORM, 'removed', { ...change, amount: '0', termEndsAt: null })
    const opened = (item: typeof PLATFORM, memberId = 11) => {
      const round = { ...CANCELLED, items: [closed(CONTENT, 'not_accepted'), item] }
      const draft = draftOf({ round })
      show({ ...draft, rights: { ...draft.rights, memberId } })
      const earlier = screen.getByRole('region', { name: 'Отменённые голосования' })
      fireEvent.click(within(earlier).getByRole('button'))
      return { earlier, says: () => plain(earlier.textContent) }
    }

    it('EARS-1022: the former amount, who changed it and why, and the former objection with its reply', () => {
      const { earlier, says } = opened(lowered)
      expect(says()).toMatch(/Платформа120 000 ₽ ?было 200 000 ₽/)
      expect(says()).toContain('Новая сумма с 3 января, Игорь Набросков. Причина: Нашли дешевле')
      const former = within(earlier).getByRole('region', { name: 'Возражения против прежних сумм' })
      expect(plain(former.textContent)).toMatch(
        /Платформа, прежняя сумма 200 000 ₽Вера Тестова.*Дорого.*Игорь Набросков, ответ автора.*Цена рынка/,
      )
      // said in full there, so the article does not name the objector a second time
      expect(says()).not.toContain('Против прежней суммы')
    })

    it('EARS-1022: the other former answers open on demand', () => {
      const { earlier, says } = opened(lowered)
      expect(says()).not.toContain('Анна Примерова, согласен, прежняя сумма')
      fireEvent.click(within(earlier).getByRole('button', { name: 'Прежние ответы: 1' }))
      expect(says()).toContain('Анна Примерова, согласен, прежняя сумма 200 000 ₽')
    })

    it('EARS-1027: an objection keeps its words, the reply and the lifting', () => {
      expect(opened(lowered).says()).toMatch(
        /Борис Образцов: возражение снято\. Всё ещё многоИгорь Набросков, ответ автора.*Меньше не выйдетБорис Образцов: возражение снято/,
      )
      cleanup()
      expect(opened(lowered, 5).says()).toMatch(/Ваш ответ.*Меньше не выйдет/)
    })

    it('EARS-1022: an article taken out keeps its amount, the reason and what was said of it', () => {
      const { says } = opened(removed)
      expect(says()).toMatch(/Платформа ?снята с голосования ?было 200 000 ₽/)
      expect(says()).toContain('Снята с голосования 3 января, Игорь Набросков. Причина: Нашли')
      expect(says()).toMatch(/Возражения против прежних сумм.*Дорого/)
    })

    it('EARS-1022: the same stands under a new vote, apart from what is said in that one', () => {
      const round = { ...CANCELLED, items: [lowered] }
      show(boardOfRound(roundOf([PLATFORM], { id: 23 }), {}, { earlierRounds: [round] }))
      const earlier = screen.getByRole('region', { name: 'Отменённые голосования' })
      fireEvent.click(within(earlier).getByRole('button'))
      expect(plain(earlier.textContent)).toMatch(/Возражения против прежних сумм.*Дорого/)
      const now = screen.getByRole('region', { name: /^Возражения и ответы/ })
      expect(plain(now.textContent)).not.toContain('Дорого')
    })
  })

  it('EARS-1004: a new vote shows the earlier ones too, the latest first', () => {
    const second = { ...CANCELLED, id: 22, openedAt: '2027-01-10T09:00:00.000Z' }
    const now = roundOf([CONTENT, PLATFORM], { id: 23, openedAt: '2027-01-20T09:00:00.000Z' })
    show(boardOfRound(now, {}, { earlierRounds: [CANCELLED, second] }))
    const earlier = screen.getByRole('region', { name: 'Отменённые голосования' })
    expect(
      within(earlier)
        .getAllByRole('button')
        .map((one) => plain(one.textContent).slice(0, 25)),
    ).toEqual(
      ['Открыто 10 января 2027, 12', 'Открыто 1 января 2027, 12:'].map((one) => one.slice(0, 25)),
    )
    cleanup()
    show(boardOfRound(now))
    expect(screen.queryByRole('region', { name: 'Отменённые голосования' })).toBeNull()
  })

  it('EARS-1004: the draft can no longer be deleted, for the vote on it stays', () => {
    show(draftOf())
    expect(screen.queryByRole('button', { name: /^Удалить/ })).toBeNull()
    cleanup()
    show(draftOf({ round: null }))
    expect(screen.getByRole('button', { name: /^Удалить/ })).toBeTruthy()
  })

  it('EARS-1022: the history of a new amount names what was, what is, why and who', () => {
    const history: BudgetBoardBody['history'] = [
      {
        kind: 'amount_changed',
        at: '2027-01-03T09:00:00.000Z',
        version: 2,
        person: 'Игорь Набросков',
        articles: ['Платформа'],
        title: 'Сумма статьи изменена',
        detail: '«Платформа»: было 200 000 ₽, стало 120 000 ₽. Причина: Нашли дешевле',
      },
      {
        kind: 'taken_out',
        at: '2027-01-04T09:00:00.000Z',
        version: 3,
        person: 'Игорь Набросков',
        articles: ['Контент'],
        title: 'Статья снята с голосования',
        detail: '«Контент»: было 420 000 ₽. Причина: Делаем сами!',
      },
    ]
    show(draftOf({ history }))
    const said = within(screen.getByRole('region', { name: 'История' })).getAllByRole('listitem')
    expect(said.map((one) => plain(one.textContent))).toEqual([
      'Статья снята с голосования4 января 2027, 12:00«Контент»: было 420 000 ₽. Причина: Делаем сами! Игорь Набросков.',
      'Сумма статьи изменена3 января 2027, 12:00«Платформа»: было 200 000 ₽, стало 120 000 ₽. Причина: Нашли дешевле. Игорь Набросков.',
    ])
  })
})

describe('the name and the period of a draft (EARS-1004)', () => {
  const open = async () => {
    fireEvent.click(button('Название и период'))
    const sheet = await screen.findByRole('dialog', { name: 'Название и период' })
    const field = (label: string) => within(sheet).getByLabelText<HTMLInputElement>(label)
    return {
      sheet,
      field,
      set: (label: string, value: string) => fireEvent.change(field(label), { target: { value } }),
      save: () => fireEvent.click(within(sheet).getByRole('button', { name: 'Сохранить' })),
    }
  }

  it('EARS-1004: only its author has them', () => {
    show(draftOf({ rights: { ...OVER.rights, startOver: false } }), PLACES)
    expect(screen.queryByRole('button', { name: 'Название и период' })).toBeNull()
  })

  it('EARS-1004: they are saved with the version on the screen, the amounts not saved yet stay, and the draft is saved next with the new version', async () => {
    let name = 'Зимний цикл'
    let version = 'v1'
    const board = () => {
      const fresh = draftOf({}, { name })
      return {
        ...fresh,
        budget: { ...fresh.budget, draft: { ...fresh.budget.draft!, version } },
      }
    }
    const sent = serveAt(board, {
      '/7/details': () => {
        name = 'Весенний цикл'
        version = 'v2'
        return { budget: board().budget }
      },
      '/7': () => ({ budget: board().budget }),
    })
    show(draftOf(), PLACES)
    const amount = screen.getByRole('textbox', { name: 'Сумма: Платформа' })
    fireEvent.change(amount, { target: { value: '150 000' } })
    fireEvent.keyDown(amount, { key: 'Enter' })
    expect(amountOf('Платформа')).toMatch(/^150 000 ₽/)

    const { field, set, save } = await open()
    expect(field('Название').value).toBe('Зимний цикл')
    expect(field('Первый день').value).toBe('2027-01-01')
    set('Название', 'Весенний цикл')
    set('Последний день', '2027-05-31')
    save()
    await toastWith('Изменения сохранены')
    expect(sent).toEqual([
      {
        method: 'PUT',
        path: '/7/details',
        body: {
          version: 'v1',
          name: 'Весенний цикл',
          projectId: 3,
          startsOn: '2027-01-01',
          endsOn: '2027-05-31',
          // EARS-1003: that of the overall limit, so there is no field for it.
          currency: 'RUB',
        },
      },
    ])
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Весенний цикл')
    expect(amountOf('Платформа')).toMatch(/^150 000 ₽/)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(button('Сохранить черновик'))
    await toastWith('Черновик сохранён')
    expect(sent[1]).toMatchObject({ method: 'PUT', path: '/7', body: { version: 'v2' } })
  })

  it('EARS-1011: saved details stand in the form also when the board could not be read again', async () => {
    const sent: unknown[] = []
    vi.mocked(fetch).mockImplementation(async (_, init) => {
      if ((init?.method ?? 'GET') === 'GET') throw new TypeError('no connection')
      const body = JSON.parse(String(init!.body)) as { name: string; endsOn: string }
      sent.push(body)
      const { budget } = draftOf({}, { name: body.name, endsOn: body.endsOn })
      return Response.json({
        budget: { ...budget, draft: { ...budget.draft!, version: `v${sent.length + 1}` } },
      })
    })
    show(draftOf(), PLACES)
    const first = await open()
    first.set('Название', 'Весенний цикл')
    first.set('Последний день', '2027-05-31')
    first.save()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Весенний цикл')

    const again = await open()
    expect(again.field('Название').value).toBe('Весенний цикл')
    expect(again.field('Последний день').value).toBe('2027-05-31')
    again.save()
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]).toMatchObject({ version: 'v2', name: 'Весенний цикл', endsOn: '2027-05-31' })
  })

  it('EARS-1011: a draft changed elsewhere is refused in the sheet, and what was typed stays', async () => {
    serveAt(() => draftOf(), {
      '/7/details': () => ({ status: 409, text: 'Черновик изменили в другом окне (EARS-1011).' }),
    })
    show(draftOf(), PLACES)
    const { sheet, field, set, save } = await open()
    set('Название', 'Весенний цикл')
    save()
    await within(sheet).findByText('Черновик изменили в другом окне.')
    expect(field('Название').value).toBe('Весенний цикл')
  })

  it('EARS-1011: the saved draft comes into the sheet only on the word of the author, who is told what goes', async () => {
    const saved = draftOf({}, { name: 'Летний цикл', endsOn: '2027-06-30' })
    saved.budget.draft = { ...saved.budget.draft!, version: 'v2' }
    let answers = true
    const sent: unknown[] = []
    vi.mocked(fetch).mockImplementation(async (_, init) => {
      if ((init?.method ?? 'GET') === 'GET') {
        if (!answers) throw new TypeError('no connection')
        return Response.json(saved)
      }
      const body = JSON.parse(String(init!.body)) as { version: string }
      sent.push(body)
      return body.version === 'v2'
        ? Response.json({ budget: saved.budget })
        : new Response('Черновик изменили в другом окне (EARS-1011).', { status: 409 })
    })
    show(draftOf(), PLACES)
    const amount = screen.getByRole('textbox', { name: 'Сумма: Платформа' })
    fireEvent.change(amount, { target: { value: '150 000' } })
    fireEvent.keyDown(amount, { key: 'Enter' })
    const { sheet, field, set, save } = await open()
    set('Название', 'Весенний цикл')
    save()
    const load = await within(sheet).findByRole('button', {
      name: 'Загрузить сохранённый черновик',
    })
    expect(plain(sheet.textContent)).toContain(
      'Введённое в этой форме и несохранённые суммы черновика пропадут.',
    )
    expect(field('Название').value).toBe('Весенний цикл')

    answers = false
    fireEvent.click(load)
    await toastWith('Сохранённый черновик не загрузился. Повторите попытку.')
    expect(field('Название').value).toBe('Весенний цикл')

    answers = true
    fireEvent.click(load)
    await waitFor(() => expect(field('Название').value).toBe('Летний цикл'))
    expect(field('Последний день').value).toBe('2027-06-30')
    expect(within(sheet).queryByRole('alert')).toBeNull()
    // The button that was pressed is gone: the focus goes to what it filled in.
    expect(document.activeElement).toBe(field('Название'))
    set('Название', 'Осенний цикл')
    save()
    await toastWith('Изменения сохранены')
    expect(sent).toMatchObject([{ version: 'v1' }, { version: 'v2', name: 'Осенний цикл' }])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(amountOf('Платформа')).toMatch(/^200 000 ₽/)
  })

  it('EARS-1011: an entry the board refused is told of too, for reloading drops it', async () => {
    serveAt(() => draftOf(), {
      '/7/details': () => ({ status: 409, text: 'Черновик изменили в другом окне (EARS-1011).' }),
    })
    show(draftOf(), PLACES)
    const amount = screen.getByRole('textbox', { name: 'Сумма: Платформа' })
    fireEvent.change(amount, { target: { value: '900 000' } })
    fireEvent.keyDown(amount, { key: 'Enter' })
    expect(text()).toContain('Отклонённый ввод не сохранён')
    const { sheet, save } = await open()
    save()
    const load = await within(sheet).findByRole('button', {
      name: 'Загрузить сохранённый черновик',
    })
    expect(plain(sheet.textContent)).toContain(
      'Введённое в этой форме и несохранённые суммы черновика пропадут.',
    )
    fireEvent.click(load)
    await waitFor(() => expect(text()).toContain('Всё сохранено'))
  })

  it('EARS-1011: a refusal that reloading does not cure offers none', async () => {
    serveAt(() => draftOf(), {
      '/7/details': () => ({ status: 422, text: 'Последний день уже прошёл (EARS-1001).' }),
    })
    show(draftOf(), PLACES)
    const { sheet, save } = await open()
    save()
    await within(sheet).findByText('Последний день уже прошёл.')
    expect(within(sheet).queryByRole('button', { name: /Загрузить/ })).toBeNull()
  })

  it('EARS-1001: a period that ends before it begins is not sent', async () => {
    const sent = serveAt(() => draftOf(), {})
    show(draftOf(), PLACES)
    const { sheet, set, save } = await open()
    set('Последний день', '2026-12-31')
    save()
    await within(sheet).findByText('Последний день раньше первого.')
    expect(sent).toEqual([])
  })
})
