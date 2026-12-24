import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import type { ItemWire, RoundWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import {
  boardOfRound,
  closed,
  itemOf,
  moneyOf,
  roundOf,
  SETTINGS,
  voteOf,
  waiting,
} from '../helpers/budget-round'
import { browserParts, GOES_ON, plain, serve, show } from '../helpers/budget-screen'

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

/**
 * The screen of a vote and of its result — spec 746 §B, §C (issues #769 and #788): the money, the voter's
 * word on the whole budget, the acts of the author. Every name and amount is invented.
 */
const CONTENT = itemOf(1, 'Контент', '42000000', { state: 'majority', yes: 2 })
const PLATFORM = itemOf(2, 'Платформа', '20000000', { state: 'objection', yes: 2, objections: 1 })
const RESERVE = itemOf(null, 'Резерв', '4000000')
const ITEMS = [CONTENT, PLATFORM, RESERVE]
const VOTING = roundOf(ITEMS)
const VOTER = { memberId: 11, vote: true }
const CANCELLED = {
  state: 'withdrawn',
  open: false,
  withdrawnAt: '2027-01-04T09:00:00.000Z',
} as const
const YES = { whole: { answer: 'yes', version: 1 } }

const button = (name: string) => screen.getByRole('button', { name })
const noButton = (name: string) => expect(screen.queryByRole('button', { name })).toBeNull()
const text = () => plain(document.body.textContent)
const toastWith = (words: string) =>
  [...document.querySelectorAll('[data-sonner-toast]')]
    .map((toast) => plain(toast.textContent))
    .find((said) => said.includes(words))
const toastSays = (words: string) => waitFor(() => expect(text()).toContain(words))

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the money of a vote', () => {
  it('EARS-1014: the ribbon says the state of each article in a word, and the sums of each state', () => {
    const { container } = show(boardOfRound(VOTING, VOTER))
    const said = [...container.querySelectorAll('[data-segment]')].map((one) =>
      plain(one.getAttribute('aria-label')),
    )
    expect(said).toEqual([
      'Контент: 420 000 ₽, Большинство есть',
      'Платформа: 200 000 ₽, Есть возражение',
      'Резерв: 40 000 ₽, Нет большинства',
      'Не распределено: 0 ₽, 0 %',
    ])
    expect(plain(screen.getByRole('list', { name: 'Суммы по состояниям' }).textContent)).toBe(
      'Большинство есть 420 000 ₽Есть возражение 200 000 ₽Нет большинства 40 000 ₽',
    )
  })

  it('EARS-1014/1035: money in force has a colour of its own, not that of a majority still open', () => {
    const inForce = closed(itemOf(3, 'Монтаж', '6000000'), 'accepted')
    const items = [CONTENT, PLATFORM, itemOf(4, 'Серверы', '100', { state: 'replied' }), RESERVE]
    const { container } = show(boardOfRound(roundOf([inForce, ...items]), VOTER))
    const painted = (one: Element) => (one as HTMLElement).style.getPropertyValue('--article')
    const segments = [...container.querySelectorAll('[data-segment]')].slice(0, -1).map(painted)
    expect(new Set(segments).size).toBe(5)
    const legend = screen.getByRole('list', { name: 'Суммы по состояниям' })
    expect(new Set(within(legend).getAllByRole('listitem').map(painted))).toEqual(new Set(segments))
  })

  it('EARS-1014: the grey swatch of the legend is filled, so it does not read as an empty checkbox', () => {
    show(boardOfRound(VOTING, VOTER))
    const legend = screen.getByRole('list', { name: 'Суммы по состояниям' })
    const filled = within(legend)
      .getAllByRole('listitem')
      .map((one) => one.querySelector('[aria-hidden]')!.classList.contains('bg-(--article-line)'))
    // «Большинство есть», «Есть возражение», «Нет большинства».
    expect(filled).toEqual([false, false, true])
  })

  it('says until when, how much is answered and how many votes an article needs', () => {
    const answered = { ...CONTENT, votes: [voteOf(1, 11, 'yes')] }
    show(boardOfRound(roundOf([answered, PLATFORM, RESERVE]), VOTER))
    expect(text()).toMatch(/Бюджет на согласовании660 000 ?₽Статей: 3/)
    expect(text()).toContain('Срок до12 январяОсталось 7 дней')
    expect(text()).toContain('Вы ответили1 из 3')
    expect(text()).toContain('Чтобы статья прошла2 из 3')
  })

  it('EARS-1017: after the term an open article goes on, and the screen says so', () => {
    const board = boardOfRound(VOTING, VOTER, { asOf: '2027-01-13T09:00:00.000Z' })
    show(board)
    expect(text()).toContain('Срок был до12 январяГолосование идёт дальше')
    expect(button('Согласен со всем бюджетом')).toBeTruthy()
  })

  describe('the term that still runs (EARS-1017, 1022)', () => {
    /** An article voted on anew until the end of that day in January. */
    const until = (item: ItemWire, day: number): ItemWire => ({
      ...item,
      termEndsAt: `2027-01-${day}T21:00:00.000Z`,
    })
    const term = (items: ItemWire[], day: number) => {
      cleanup()
      show(boardOfRound(roundOf(items), VOTER, { asOf: `2027-01-${day}T09:00:00.000Z` }))
      return /(Срок (?:был )?до.*?)Вы ответили/.exec(text())![1]
    }

    it('EARS-1017: while that of the vote runs for some article, it is the one named', () => {
      expect(term([CONTENT, until(PLATFORM, 15)], 10)).toBe('Срок до12 январяОсталось 2 дня')
    })

    it('EARS-1022: once it is over, the term of the article with a new amount is named', () => {
      const one = [CONTENT, until(PLATFORM, 15)]
      expect(term(one, 13)).toBe('Срок до15 январяПо статье с новой суммой, осталось 2 дня')
      expect(term(one, 15)).toBe('Срок до15 январяПо статье с новой суммой, сегодня последний день')
      expect(term([CONTENT, until(PLATFORM, 15), until(RESERVE, 15)], 14)).toBe(
        'Срок до15 январяПо статьям с новой суммой, остался 1 день',
      )
      expect(term([CONTENT, until(RESERVE, 18), until(PLATFORM, 15)], 13)).toBe(
        'Срок до15 январяБлижайший по статьям с новой суммой, осталось 2 дня',
      )
      expect(term([CONTENT, until(RESERVE, 18), until(PLATFORM, 15)], 16)).toBe(
        'Срок до18 январяПо статье с новой суммой, осталось 2 дня',
      )
    })

    it('EARS-1022: a term no open article has is not named, though it still runs', () => {
      expect(term([closed(CONTENT, 'accepted'), until(PLATFORM, 15)], 10)).toBe(
        'Срок до15 январяПо статье с новой суммой, осталось 5 дней',
      )
    })

    it('EARS-1017: with every term over the vote goes on', () => {
      expect(term([CONTENT, until(PLATFORM, 15)], 16)).toBe(
        'Срок был до12 январяГолосование идёт дальше',
      )
      expect(term([until(PLATFORM, 15)], 16)).toBe(
        'Срок был до15 январяПо статье с новой суммой, голосование идёт дальше',
      )
      expect(term([until(PLATFORM, 15), until(RESERVE, 18)], 20)).toBe(
        'Срок был до18 январяПо статьям с новой суммой, голосование идёт дальше',
      )
    })

    it('EARS-1022: the rules of the vote name the terms of the open articles beside its own', () => {
      const own = (items: ItemWire[]) => {
        cleanup()
        show(boardOfRound(roundOf(items)))
        const times = screen.getByRole('region', { name: 'Правила этого голосования' })
        return /По стать.*?(?=Администратор)/.exec(plain(times.textContent))?.[0]
      }
      expect(own([CONTENT, PLATFORM])).toBeUndefined()
      expect(own([CONTENT, until(PLATFORM, 15)])).toBe('По статьям с новой суммой до15 января')
      expect(own([until(RESERVE, 18), until(PLATFORM, 15), until(CONTENT, 15)])).toBe(
        'По статьям с новой суммой до15 января, 18 января',
      )
      expect(own([CONTENT, closed(until(PLATFORM, 15), 'accepted')])).toBeUndefined()
    })
  })

  it('EARS-1035: an article in force is told beside the money still voted on', () => {
    show(boardOfRound(roundOf([closed(CONTENT, 'accepted'), PLATFORM, RESERVE]), VOTER))
    expect(text()).toMatch(/Уже в силе420 000 ?₽Это лимит бюджета сейчас/)
    expect(text()).toMatch(/На голосовании240 000 ?₽Статей: 2/)
    expect(text()).toContain('Вы ответили0 из 2')
    expect(text()).toContain('Ответ на весь бюджет относится к статьям, голосование по которым')
  })

  it('EARS-1035: in force and on the vote are told apart under the ribbon and in the table', () => {
    show(boardOfRound(roundOf([closed(CONTENT, 'accepted'), PLATFORM, RESERVE]), VOTER))
    const sums = plain(screen.getByRole('list', { name: 'Суммы по состояниям' }).textContent)
    expect(sums).toMatch(/^В силе 420 000 ?₽На голосовании:/)
    const table = screen.getByRole('table')
    expect(plain(table.querySelector('tfoot')?.textContent)).toMatch(
      /В силеНа голосовании420 000 ?₽240 000 ?₽/,
    )
    expect(within(table).getAllByText('в силе')).toHaveLength(1)
    cleanup()
    // Nothing is in force yet, so there is nothing to tell apart.
    show(boardOfRound(VOTING, VOTER))
    expect(text()).not.toContain('На голосовании:')
    expect(screen.getByRole('table').querySelector('tfoot')).toBeNull()
  })

  it('EARS-1035: money an open vote left without an article has its place', () => {
    const items = [closed(CONTENT, 'accepted'), PLATFORM]
    show(boardOfRound(roundOf(items, { money: moneyOf(items, 8_000_000n) })))
    expect(text()).toMatch(/Не распределено80 000 ?₽/)
    // In the ribbon and in the treemap.
    expect(screen.getAllByRole('button', { name: /^Не распределено: 80\s000/ })).toHaveLength(2)
  })

  it('EARS-1027: whose word the articles wait for is told while the vote runs', () => {
    const waits = (id: number, status: 'no_reply' | 'replied') => [
      voteOf(id, 12, 'objection', { objection: waiting(status) }),
    ]
    const items = [
      { ...CONTENT, votes: waits(1, 'replied') },
      { ...PLATFORM, votes: waits(2, 'no_reply') },
    ]
    show(boardOfRound(roundOf(items)))
    expect(text()).toContain('Ждём ответа автора1 статьяПлатформа')
    expect(text()).toContain('Возразившие думают1 статьяКонтент')
  })

  it('EARS-1035: a vote that is over shows what is in force and what is not', () => {
    const items = [
      closed(CONTENT, 'accepted'),
      closed(PLATFORM, 'not_accepted'),
      closed(RESERVE, 'accepted'),
    ]
    show(boardOfRound(roundOf(items, { state: 'partly_accepted', open: false }), { memberId: 11 }))
    expect(text()).toMatch(/Вступило в силу460 000 ?₽Это лимит бюджета/)
    expect(text()).toMatch(/Не распределено200 000 ?₽Это сумма несогласованной статьи/)
    expect(text()).toContain('Статей согласовано2 из 3')
    noButton('Согласен со всем бюджетом')
  })

  it('EARS-1035: once it is over the money left out is one figure, and with the money in force it is the total', () => {
    const items = [closed(CONTENT, 'accepted'), closed(PLATFORM, 'not_accepted')]
    show(boardOfRound(roundOf(items, { state: 'partly_accepted', open: false })))
    expect(text()).toMatch(/Вступило в силу420 000 ?₽/)
    expect(text()).toMatch(/Не распределено200 000 ?₽Это сумма несогласованной статьи/)
    expect(text()).not.toMatch(/Не согласовано200 000/)
    const sums = screen.getByRole('list', { name: 'Суммы по состояниям' })
    expect(plain(sums.textContent)).toMatch(/Не согласовано 200 000 ?₽/)
  })

  it('EARS-1035: of undistributed money it is told how much the articles left out make', () => {
    const over = { state: 'partly_accepted', open: false } as const
    const shown = (free: bigint, ...others: ItemWire[]) => {
      cleanup()
      const items = [closed(CONTENT, 'accepted'), ...others]
      show(boardOfRound(roundOf(items, { ...over, money: moneyOf(items, free) })))
      return text()
    }
    const left = closed(PLATFORM, 'not_accepted')
    expect(shown(8_000_000n, left)).toMatch(
      /Не распределено280 000 ?₽Из них 200 000 ?₽ — несогласованные статьи, 80 000 ?₽ — без статьи/,
    )
    expect(shown(0n, left, closed(RESERVE, 'not_accepted'))).toMatch(
      /Не распределено240 000 ?₽Это суммы несогласованных статей/,
    )
    expect(shown(8_000_000n)).toMatch(/Не распределено80 000 ?₽Не относится ни к одной статье/)
  })

  it('EARS-1021: a cancelled vote with nothing in force keeps its answers and says who can put it forward again', () => {
    const left = closed(CONTENT, 'not_accepted', { votes: [voteOf(1, 12, 'yes')] })
    show(boardOfRound(roundOf([left], CANCELLED), { memberId: 11 }))
    expect(text()).toContain('Голосование отменено')
    expect(text()).toContain('Ни одна статья не вступила в силу')
    // EARS-1004: the author may, so nobody is told any more that it cannot be done.
    expect(text()).toContain(
      'Исправить бюджет и предложить его снова может его автор, Игорь Набросков.',
    )
    expect(text()).not.toContain('пока нельзя')
    expect(text()).toContain('Борис Образцов: согласен')
  })

  it('EARS-1014/1021: the vote on a lowered budget names one and the same sum, before and after it was cancelled', () => {
    const removed = { ...closed(RESERVE, 'removed'), amount: '0' }
    const figure = (items: ItemWire[], free: bigint, rest: Partial<RoundWire> = {}) => {
      cleanup()
      show(boardOfRound(roundOf(items, { money: moneyOf(items, free), ...rest })))
      return text()
    }
    const left = [closed(CONTENT, 'not_accepted'), closed(PLATFORM, 'not_accepted')]
    // 40 000 of the reserve and 80 000 of a lowered article belong to nobody any more.
    const said = /620 000 ?₽Статей: 2, весь бюджет 740 000 ?₽/
    expect(figure([CONTENT, PLATFORM, removed], 12_000_000n)).toMatch(said)
    const over = figure([...left, removed], 12_000_000n, CANCELLED)
    expect(over).toMatch(said)
    expect(over).toMatch(/Было на согласовании620 000/)
    // The legend under the ribbon has the same sum.
    expect(over).toMatch(/Не согласовано 620 000/)
    expect(over).toContain('Ничего не вступило в силу')
    // Nothing was given up: one sum, said once.
    const whole = figure(left, 0n, CANCELLED)
    expect(whole).toMatch(/Было на согласовании620 000 ?₽Статей: 2Итог/)
  })

  it('a vote ended by the end of the period says so', () => {
    const over = { open: false, state: 'not_accepted' } as const
    show(boardOfRound(roundOf([closed(CONTENT, 'not_accepted')], over)))
    expect(text()).toContain('Период бюджета закончился, и голосование вместе с ним.')
    expect(text()).toContain('Ни одна статья не вступила в силу')
    cleanup()
    const items = [closed(CONTENT, 'accepted'), closed(PLATFORM, 'not_accepted')]
    show(boardOfRound(roundOf(items, { ...over, state: 'partly_accepted' })))
    expect(text()).toContain('Статьи, которые прошли раньше, остаются в силе.')
  })

  it('EARS-1021: what passed before the cancelling stays in force', () => {
    const items = [closed(CONTENT, 'accepted'), closed(PLATFORM, 'not_accepted')]
    show(boardOfRound(roundOf(items, { ...CANCELLED, state: 'partly_accepted' })))
    expect(text()).toContain('Статьи, которые прошли раньше, остаются в силе')
    expect(text()).toMatch(/Вступило в силу420 000 ?₽/)
    expect(text()).not.toContain('Ни одна статья не вступила в силу')
  })
})

describe('one answer to the whole budget (EARS-1019)', () => {
  it('EARS-1019: «Согласен со всем бюджетом» is one act, checked first and then sent', async () => {
    const after = { ...CONTENT, votes: [voteOf(1, 11, 'yes')] }
    const sent = serve(boardOfRound(roundOf([after, PLATFORM, RESERVE]), VOTER), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    const agree = button('Согласен со всем бюджетом')
    agree.focus()
    fireEvent.click(agree)
    await toastSays('Вы согласились со всем бюджетом')
    expect(sent).toEqual([
      { method: 'POST', path: '/rounds/21/votes/check', body: YES },
      { method: 'POST', path: '/rounds/21/votes', body: YES },
    ])
    expect(text()).toContain('Вы ответили1 из 3')
    expect(document.activeElement).toBe(agree)
  })

  it('EARS-1019: earlier answers it would replace are named, and turning back sends nothing', async () => {
    const replaces = [{ lineId: 102, articleName: 'Платформа', answer: 'objection' }]
    const sent = serve(boardOfRound(VOTING, VOTER), { ...GOES_ON, replaces })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('Платформа: сейчас «Возражаю»')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Вернуться' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(sent).toHaveLength(1)
  })

  it('EARS-1029: the voter confirms an answer that makes an article pass, in the words of the server', async () => {
    const message = 'С вашим ответом пройдёт статья «Контент» (EARS-1029).'
    const passes = [{ lineId: 101, articleName: 'Контент' }]
    const after = roundOf([closed(CONTENT, 'accepted'), PLATFORM, RESERVE])
    const sent = serve(boardOfRound(after, VOTER), { passes, message, replaces: [] })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('Ответить и закончить голосование по статье?')
    expect(plain(dialog.textContent)).toContain('С вашим ответом пройдёт статья «Контент».')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ответить' }))
    await toastSays('Вступила в силу статья «Контент»')
    expect(toastWith('Вступила в силу статья')).not.toContain('Голосование закончилось')
    expect(sent[1]!.body).toEqual({ ...YES, passAccepted: [101] })
  })

  it('EARS-1029: the last articles to pass end the vote, and that is told', async () => {
    const over = ITEMS.map((item) => closed(item, 'accepted'))
    serve(boardOfRound(roundOf(over, { state: 'accepted', open: false })), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    await toastSays('Вступило в силу статей: 3. Голосование закончилось')
  })

  it('EARS-1029: after an act in between the question is asked with what passes now', async () => {
    const passes = [{ lineId: 101, articleName: 'Контент' }]
    const sent = serve(
      boardOfRound(VOTING, VOTER),
      GOES_ON,
      { status: 409, text: 'Пройдёт статья (EARS-1029).' },
      { passes, message: 'С вашим ответом пройдёт статья «Контент» (EARS-1029).', replaces: [] },
    )
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('С вашим ответом пройдёт статья «Контент».')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ответить' }))
    await waitFor(() => expect(sent).toHaveLength(4))
    expect(sent[1]!.body).toEqual(YES)
    expect(sent[3]!.body).toEqual({ ...YES, passAccepted: [101] })
  })

  it('EARS-1020: a conflict that is not about passing is a refusal, with no question', async () => {
    const sent = serve(
      boardOfRound(VOTING, VOTER),
      GOES_ON,
      { status: 409, text: 'Сумму изменили.' },
      GOES_ON,
    )
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен со всем бюджетом'))
    await screen.findByText('Сумму изменили.')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(sent).toHaveLength(3)
  })

  it('EARS-1018: an objection to the whole needs a reason, and a refusal keeps it', async () => {
    const sent = serve(boardOfRound(VOTING, VOTER), { status: 422, text: 'Статья уже прошла.' })
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Возражаю против бюджета целиком'))
    const field = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Почему вы против всего бюджета?',
    })
    fireEvent.click(button('Возразить'))
    await screen.findByText('Напишите причину.')
    expect(sent).toEqual([])
    fireEvent.change(field, { target: { value: 'Нет расчёта' } })
    fireEvent.click(button('Возразить'))
    expect((await screen.findByText('Статья уже прошла.')).closest('[role=alert]')).not.toBeNull()
    expect(sent[0]!.body).toEqual({
      whole: { answer: 'objection', comment: 'Нет расчёта', version: 1 },
    })
    expect(field.value).toBe('Нет расчёта')
  })

  it('EARS-1019: agreeing with exceptions sends a yes to all and the named answers', async () => {
    const sent = serve(boardOfRound(VOTING, VOTER), GOES_ON)
    show(boardOfRound(VOTING, VOTER))
    fireEvent.click(button('Согласен, кроме…'))
    const sheet = await screen.findByRole('dialog')
    const submit = within(sheet).getByRole('button', { name: 'Отправить ответы' })
    fireEvent.click(submit)
    await within(sheet).findByText(/Выберите другой ответ хотя бы для одной статьи/)
    const select = within(sheet).getByRole('combobox', { name: /Платформа/ })
    fireEvent.keyDown(select, { key: 'Enter' })
    fireEvent.click(await screen.findByRole('option', { name: 'Возражаю' }))
    fireEvent.click(submit)
    await within(sheet).findByText('Напишите причину.')
    expect(sent).toEqual([])
    fireEvent.change(
      within(sheet).getByRole('textbox', { name: 'Почему вы против? Статья «Платформа»' }),
      {
        target: { value: 'Уже оплачено' },
      },
    )
    fireEvent.click(submit)
    await waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]!.body).toEqual({
      ...YES,
      answers: [{ lineId: 102, answer: 'objection', comment: 'Уже оплачено' }],
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('EARS-1019: exceptions are chosen among the open articles only', async () => {
    show(boardOfRound(roundOf([closed(CONTENT, 'accepted'), PLATFORM, RESERVE]), VOTER))
    fireEvent.click(button('Согласен, кроме…'))
    const sheet = await screen.findByRole('dialog')
    expect(within(sheet).getAllByRole('combobox')).toHaveLength(2)
    expect(within(sheet).queryByRole('combobox', { name: /Контент/ })).toBeNull()
  })

  it('EARS-1043: whoever has no vote reads why, and has no control', () => {
    show(boardOfRound(VOTING, { memberId: 40, noVote: 'Вас нет в списке голосующих (EARS-1043).' }))
    expect(text()).toContain('Вас нет в списке голосующих.')
    expect(text()).not.toContain('EARS')
    noButton('Согласен со всем бюджетом')
    noButton('Отменить голосование')
  })
})

describe('the acts of the author', () => {
  it('EARS-1021: withdrawing asks first and says what becomes of the answers', async () => {
    const left = ITEMS.map((item) => closed(item, 'not_accepted'))
    const sent = serve(boardOfRound(roundOf(left, CANCELLED)))
    show(boardOfRound(VOTING, { withdraw: true, memberId: 5 }))
    fireEvent.click(button('Отменить голосование'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('суммы и ответы сохранятся')
    expect(plain(dialog.textContent)).not.toContain('как администратор')
    expect(sent).toEqual([])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Отменить голосование' }))
    await toastSays('Голосование отменено')
    expect(sent).toEqual([{ method: 'POST', path: '/rounds/21/withdraw', body: undefined }])
    await waitFor(() => expect(toastWith('Голосование отменено')).toBe('Голосование отменено'))
  })

  it('EARS-1021: an administrator is told in what capacity they cancel', async () => {
    show(boardOfRound(VOTING, { withdraw: true, memberId: 40 }))
    fireEvent.click(button('Отменить голосование'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('Вы отменяете голосование как администратор')
    expect(plain(dialog.textContent)).toContain('В истории останется ваше имя.')
  })

  it('EARS-1021: with an article in force the question says that it stays', async () => {
    show(boardOfRound(roundOf([closed(CONTENT, 'accepted'), PLATFORM]), { withdraw: true }))
    fireEvent.click(button('Отменить голосование'))
    const dialog = await screen.findByRole('alertdialog')
    expect(plain(dialog.textContent)).toContain('Статьи, которые уже прошли, останутся в силе')
  })
})

describe('what stands beside the vote', () => {
  it.each([true, false])(
    'EARS-1048: the times the proposal keeps are marked where the settings have changed (open: %s)',
    (open) => {
      const settings = { ...SETTINGS, reactionDays: 5 }
      const round = open
        ? VOTING
        : roundOf(
            ITEMS.map((item) => closed(item, 'accepted')),
            { state: 'accepted', open },
          )
      show(boardOfRound(round, {}, { settings, earlierSettings: ['reactionDays'] }))
      const times = screen.getByRole('region', { name: 'Правила этого голосования' })
      expect(plain(times.textContent)).toContain(
        'Время подумать над ответом2 дняпрежнее значение, сейчас 5 дней',
      )
      expect(plain(times.textContent)).toContain(
        `Это голосование ${open ? 'идёт' : 'шло'} по прежним значениям.`,
      )
    },
  )

  it('EARS-1017: the days of this very vote come before the settings it keeps', () => {
    show(boardOfRound(VOTING))
    const times = screen.getByRole('region', { name: 'Правила этого голосования' })
    expect(plain(times.textContent)).toMatch(
      /^Правила этого голосованияПервый день голосования1 январяСрок голосования до12 января/,
    )
    expect(plain(times.textContent)).toContain('Срок, который предлагается при открытии7 дней')
  })

  it('EARS-1017: only a vote that outlived its term says that it went on after it', () => {
    const term = (round: RoundWire, asOf: string) => {
      cleanup()
      show(boardOfRound(round, {}, { asOf }))
      const times = screen.getByRole('region', { name: 'Правила этого голосования' })
      return /Срок голосования до(.*?)(Администратор|Общие)/.exec(plain(times.textContent))![1]
    }
    const termEnd = '2027-01-12T21:00:00.000Z'
    const later = '2027-01-14T09:00:00.000Z'
    const over = (overAt: string) =>
      roundOf([closed(CONTENT, 'accepted')], { state: 'accepted', open: false, overAt })
    expect(term(VOTING, '2027-01-12T20:59:59.000Z')).toBe('12 января')
    expect(term(VOTING, termEnd)).toBe('12 января, голосование идёт и после срока')
    expect(term(over(termEnd), later)).toBe('12 января')
    expect(term(over('2027-01-13T09:00:00.000Z'), later)).toBe(
      '12 января, голосование шло и после срока',
    )
  })

  it('EARS-1021: no day to cancel from is named where the period ends the vote by then', () => {
    const told = (endsOn: string) => {
      cleanup()
      show(boardOfRound({ ...VOTING, endsOn }))
      const times = screen.getByRole('region', { name: 'Правила этого голосования' })
      return plain(times.textContent).includes('Администратор может отменить с9 января')
    }
    // The usual seven days end with 8 January.
    expect(told('2027-01-09')).toBe(true)
    expect(told('2027-01-08')).toBe(false)
    expect(told('2027-01-05')).toBe(false)
  })

  it('EARS-1041: the voters stand with their roles', () => {
    show(boardOfRound(VOTING))
    const voters = screen.getByRole('region', { name: 'Кто голосует: 3' })
    expect(plain(voters.textContent)).toContain('Борис Образцовинвестор')
    expect(plain(voters.textContent)).toContain('«Автор» здесь автор проекта, а не бюджета')
  })

  it('EARS-1041: once it is over the list says who voted, not who votes', () => {
    const voted = { ...CONTENT, votes: [voteOf(1, 11, 'yes'), voteOf(2, 12, 'abstention')] }
    const items = [closed(voted, 'accepted'), closed(PLATFORM, 'accepted')]
    show(boardOfRound(roundOf(items, { state: 'accepted', open: false })))
    const voters = screen.getByRole('region', { name: /^Кто голосовал: 2 из 3/ })
    expect(plain(voters.textContent)).toContain('Вера Тестоваавтор, нет ответа')
    expect(plain(voters.textContent)).toContain('Чтобы статья прошла, нужно было 2 из 3')
  })

  it('EARS-1022/1041: whoever answered only a former amount did vote, and that is said', () => {
    const earlier = (...votes: ItemWire['votes']): ItemWire['earlier'] => [
      {
        lineId: 90,
        version: 1,
        amount: '30000000',
        putAt: PLATFORM.putAt,
        termEndsAt: PLATFORM.termEndsAt!,
        changeReason: null,
        changedBy: null,
        votes,
      },
    ]
    const changed = {
      ...PLATFORM,
      earlier: earlier(voteOf(1, 11, 'yes'), voteOf(2, 12, 'yes')),
      votes: [voteOf(3, 11, 'yes')],
    }
    show(boardOfRound(roundOf([closed(changed, 'accepted')], { state: 'accepted', open: false })))
    const voters = screen.getByRole('region', { name: /^Кто голосовал: 2 из 3/ })
    const said = plain(voters.textContent)
    expect(said).toContain('Борис Образцовинвестор, ответ только на прежнюю сумму')
    expect(said).toContain('Вера Тестоваавтор, нет ответа')
    expect(said).not.toMatch(/соавтор, /)
  })

  it('EARS-1031: the history is told from its end, and what passed by time names nobody', () => {
    const at = '2027-01-02T09:00:00.000Z'
    const passed = { kind: 'passed', at, version: 1 } as const
    const history: BudgetBoardBody['history'] = [
      {
        kind: 'opened',
        at: '2027-01-01T09:00:00.000Z',
        version: 1,
        person: 'Игорь Набросков',
        articles: [],
        title: 'Голосование открыто',
        detail: 'Срок — до конца 12 января.',
      },
      {
        ...passed,
        person: null,
        articles: ['Контент'],
        title: 'Принято по сроку',
        detail: '«Контент». Закончился срок голосования.',
      },
      {
        ...passed,
        person: 'Анна Примерова',
        articles: ['Платформа'],
        title: 'Принято досрочно: ответили все',
        detail: '«Платформа». Последний ответ: Анна Примерова.',
      },
    ]
    show(boardOfRound(VOTING, {}, { history }))
    const items = within(screen.getByRole('region', { name: 'История' })).getAllByRole('listitem')
    expect(items.map((item) => plain(item.textContent))).toEqual([
      'Принято досрочно: ответили все2 января 2027, 12:00«Платформа». Последний ответ: Анна Примерова.',
      'Принято по сроку2 января 2027, 12:00«Контент». Закончился срок голосования.',
      'Голосование открыто1 января 2027, 12:00Срок — до конца 12 января. Игорь Набросков.',
    ])
  })
})

it('after an act the selection and a text typed elsewhere are still there', async () => {
  serve(boardOfRound(VOTING, VOTER), GOES_ON)
  const { container } = show(boardOfRound(VOTING, VOTER))
  const segment = () => container.querySelector('[data-segment="1"]')!
  fireEvent.click(segment())
  fireEvent.click(button('Возражаю против бюджета целиком'))
  fireEvent.change(screen.getByRole('textbox', { name: 'Почему вы против всего бюджета?' }), {
    target: { value: 'Набрано раньше' },
  })
  fireEvent.click(button('Согласен со всем бюджетом'))
  await toastSays('Вы согласились со всем бюджетом')
  await act(async () => {})
  expect(segment().getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByDisplayValue('Набрано раньше')).toBeTruthy()
})
