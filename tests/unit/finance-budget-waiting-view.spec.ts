import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { RoundWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import { boardOfRound, itemOf, readBy, roundOf, voteOf, VOTERS } from '../helpers/budget-round'
import { browserParts, plain, show } from '../helpers/budget-screen'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }) }))

/**
 * What the board says of an open vote: whose word it waits for, people who left and the ways on
 * — spec 746 EARS-1023, 1045 (issue #790). Every name and amount is invented.
 */
const AUTHOR = 5
const ANNA = 11
/** The board is read on 5 January, so this term is over. */
const PAST = '2027-01-04T21:00:00.000Z'

const open = (more: Parameters<typeof itemOf>[3] = {}) => itemOf(2, 'Платформа', '20000000', more)
const row = () => screen.getByRole('row', { name: /Платформа/ })
const says = (target: Element) => plain(target.textContent)
const heading = (name: RegExp) => screen.getByRole('heading', { name })

beforeAll(browserParts)
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('who has not answered (EARS-1045)', () => {
  it('EARS-1045: they are named beside the state, the reader first', () => {
    show(boardOfRound(roundOf([open({ votes: [voteOf(1, 13, 'yes')] })]), { memberId: 12 }))
    expect(says(row())).toContain('Нет ответа: вы, Анна Примерова')
  })

  it('EARS-1045: a long list is cut, and every name is one press away', () => {
    const voters = Array.from({ length: 9 }, (_, index) => ({
      ...VOTERS[0]!,
      memberId: 100 + index,
      name: `Имя ${index + 1}`,
    }))
    show(boardOfRound(roundOf([open()], { voters })))
    expect(says(row())).toContain('Нет ответа: Имя 1, Имя 2, Имя 3 и ещё 6')
    const more = within(row()).getByRole('button', { name: /^Показать всех/ })
    fireEvent.click(more)
    expect(says(row())).toContain('Имя 3, Имя 4, Имя 5, Имя 6, Имя 7, Имя 8, Имя 9 свернуть')
    expect(more.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(more)
    expect(says(row())).toContain('Имя 3 и ещё 6')
  })
})

describe('voters who left (EARS-1023)', () => {
  const voters = VOTERS.map((voter) => ({ ...voter, left: voter.memberId === 13 }))

  it('EARS-1023: they are marked in words wherever they are named, and nothing is struck through', () => {
    show(boardOfRound(roundOf([open()], { voters })))
    const panel = screen.getByRole('region', { name: /^Кто голосует: 3/ })
    expect(says(panel)).toContain('Вера Тестовабольше не участник')
    expect(says(panel)).toContain('Голос того, кто больше не участник, всё равно считается.')
    expect(says(row())).toContain('Вера Тестова (больше не участник): нет ответа')
    expect(document.querySelector('.line-through')).toBeNull()
  })

  it('EARS-1023: whoever left is marked once in a row: by the answer, or among the silent', () => {
    show(boardOfRound(roundOf([open()], { voters }), { memberId: 12 }))
    expect(says(row())).toContain('Нет ответа: вы, Анна Примерова')
    expect(says(row())).toContain('Нет ответа, больше не участник: Вера Тестова')
    expect(says(row())).not.toContain('ВТ: больше не участник')
    cleanup()
    show(boardOfRound(roundOf([open({ votes: [voteOf(1, 13, 'yes')] })], { voters })))
    expect(says(row())).toContain('ВТ: больше не участник')
    expect(says(row())).not.toContain('Нет ответа, больше не участник')
  })

  it('EARS-1023: too few active voters are told once, above the articles, with the way out', () => {
    const tooFew = { title: 'Голосов не хватит: «Платформа»', detail: 'Отмените и откройте новое.' }
    show(boardOfRound(roundOf([open()], { voters, tooFew }), { withdraw: true }))
    const told = heading(/^Голосов не хватит/)
    expect(says(told.parentElement!)).toBe(`${tooFew.title}${tooFew.detail}`)
    cleanup()
    show(boardOfRound(roundOf([open()], { voters })))
    expect(screen.queryByRole('heading', { name: /^Голосов не хватит/ })).toBeNull()
  })

  it('EARS-1021/1023: whoever cannot cancel is told who can, and from which day', () => {
    const tooFew = { title: 'Голосов не хватит: «Платформа»', detail: 'Отмените голосование.' }
    const told = (
      more: Partial<RoundWire> = {},
      rights: Parameters<typeof boardOfRound>[1] = {},
      asOf = '2027-01-05T09:00:00.000Z',
    ) => {
      cleanup()
      show(boardOfRound(roundOf([open()], { tooFew, ...more }), rights, { asOf }))
      return says(heading(/^Голосов не хватит/).parentElement!)
    }
    expect(told()).toContain(
      'Отменить голосование может автор бюджета, а с 9 января и администратор.',
    )
    // The usual term ends with 8 January.
    expect(told({}, {}, '2027-01-08T21:00:00.000Z')).toContain(
      'Отменить голосование может автор бюджета или администратор.',
    )
    // The period ends the vote before an administrator could.
    expect(told({ endsOn: '2027-01-08' })).toContain('Отменить голосование может автор бюджета.')
    expect(told({}, { memberId: AUTHOR, withdraw: true })).toBe(`${tooFew.title}${tooFew.detail}`)
  })
})

describe('an author who left (EARS-1023, 1042)', () => {
  const objected = voteOf(3, 13, 'objection', {
    objection: { status: 'no_reply', reconsiderUntil: null, next: 'Ждёт ответа автора' },
  })
  const APPOINTS = 'Автор бюджета больше не участник, нового назначает администратор.'
  const read = (left: boolean, rights: Parameters<typeof boardOfRound>[1] = {}) => {
    const board = boardOfRound(roundOf([open({ state: 'objection', votes: [objected] })]), {
      memberId: ANNA,
      ...rights,
    })
    const { budget } = board
    show({ ...board, budget: { ...budget, author: { ...budget.author, left } } })
    return says(document.body)
  }

  it('EARS-1023: whoever is no administrator is told who appoints another', () => {
    const told = read(true)
    expect(told).toContain(APPOINTS)
    expect(told).toContain('Ждём нового автора1 статья')
    expect(told).not.toContain('Ждём ответа автора')
  })

  it('EARS-1023: an administrator is asked instead, and with an author there is nothing to say', () => {
    expect(read(true, { appointAuthor: true })).not.toContain(APPOINTS)
    cleanup()
    const told = read(false)
    expect(told).not.toContain(APPOINTS)
    expect(told).toContain('Ждём ответа автора1 статья')
  })
})

describe('what the board asks of its reader (EARS-1045)', () => {
  describe('after a term without a majority', () => {
    const PLATFORM = open({ termEndsAt: PAST })
    const EXPERTS = itemOf(3, 'Эксперты', '100', { termEndsAt: PAST })
    const LINES = [PLATFORM.lineId, EXPERTS.lineId]
    const read = (items: RoundWire['items'], rights: Parameters<typeof boardOfRound>[1]) => {
      cleanup()
      const own = { memberId: AUTHOR, changeAmount: LINES, withdraw: true }
      show(boardOfRound(roundOf(items), { ...own, ...rights }))
      return heading(/^Срок закончился, большинства нет: «Платформа»/).closest('section')!
    }
    const WAIT = 'Можно ждать: голосовать можно и после срока.'
    const CANCEL = 'А можно отменить голосование кнопкой вверху страницы.'

    it('EARS-1045: the author has three ways on', () => {
      const told = read([PLATFORM], { newAmount: true, takeOut: LINES })
      expect(says(told)).toContain(
        `${WAIT} Можно изменить сумму, тогда по статье проголосуют заново. ${CANCEL}`,
      )
      fireEvent.click(within(told).getByRole('button', { name: 'Перейти к сумме' }))
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Изменить сумму: Платформа')
      expect(says(read([PLATFORM, EXPERTS], { newAmount: true, takeOut: LINES }))).toContain(
        `${WAIT} Можно изменить сумму любой из этих статей, тогда по ней проголосуют заново. ${CANCEL}`,
      )
    })

    it('EARS-1022/1045: with too few days left a new amount is not offered, taking out is', () => {
      const LATE = 'Менять сумму уже поздно: до конца периода бюджета слишком мало дней.'
      const told = read([PLATFORM], { newAmount: false, takeOut: LINES })
      expect(says(told)).toContain(`${WAIT} ${LATE} Можно снять статью с голосования. ${CANCEL}`)
      expect(says(told)).not.toContain('Можно изменить')
      fireEvent.click(within(told).getByRole('button', { name: 'Перейти к статье' }))
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Изменить сумму: Платформа')
      expect(says(read([PLATFORM, EXPERTS], { newAmount: false, takeOut: LINES }))).toContain(
        `${LATE} Можно снять с голосования любую из этих статей. ${CANCEL}`,
      )
    })

    it('EARS-1022/1045: the last article with nothing in force can only wait or be cancelled', () => {
      const told = read([PLATFORM], { newAmount: false, takeOut: [] })
      expect(says(told)).toMatch(/слишком мало дней\. А можно отменить голосование/)
      expect(within(told).queryByRole('button')).toBeNull()
    })
  })

  it('EARS-1045: nobody else is told of them, nor the author before the term is over', () => {
    const none = () => expect(screen.queryByRole('heading', { name: /большинства нет/ })).toBeNull()
    show(boardOfRound(roundOf([open({ termEndsAt: PAST })]), { memberId: ANNA, vote: true }))
    none()
    cleanup()
    show(boardOfRound(roundOf([open()]), { memberId: AUTHOR, changeAmount: [102] }))
    none()
  })

  it('EARS-1045: whoever said yes is led to the objection raised since', async () => {
    const against = voteOf(3, 13, 'objection', {
      comment: 'Дорого',
      votedAt: '2027-01-03T08:00:00.000Z',
      objection: { status: 'no_reply', reconsiderUntil: null, next: 'Ждёт ответа автора' },
    })
    const round = roundOf([open({ state: 'objection', votes: [voteOf(1, ANNA, 'yes'), against] })])
    show(boardOfRound(round, { memberId: ANNA, vote: true }))
    expect(heading(/^После вашего «за» появилось возражение: «Платформа»/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Прочитать возражение' }))
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Дорого'))
  })

  it('EARS-1045: several objections raised since are told in the plural', () => {
    const against = (id: number) =>
      voteOf(id, 13, 'objection', {
        votedAt: '2027-01-03T08:00:00.000Z',
        objection: { status: 'no_reply', reconsiderUntil: null, next: 'Ждёт ответа автора' },
      })
    const other = itemOf(3, 'Монтаж', '100', {
      state: 'objection',
      votes: [voteOf(5, ANNA, 'yes'), against(6)],
    })
    const one = open({ state: 'objection', votes: [voteOf(1, ANNA, 'yes'), against(3)] })
    show(boardOfRound(roundOf([one, other]), { memberId: ANNA, vote: true }))
    const told = says(
      heading(/^После вашего «за» появились возражения: «Платформа», «Монтаж»/).parentElement!,
    )
    expect(told).toContain('Прочитайте их. Пока статьи открыты, свои ответы можно изменить.')
    expect(screen.getByRole('button', { name: 'Прочитать возражения' })).toBeTruthy()
  })

  /** Вера and Борис against «Платформа», Вера against «Монтаж» too. */
  const against = (id: number, memberId: number, reconsiderUntil: string | null) =>
    voteOf(id, memberId, 'objection', {
      comment: `Возражение ${id}`,
      objection: {
        status: reconsiderUntil === null ? 'no_reply' : 'replied',
        reconsiderUntil,
        next: 'Что дальше',
      },
    })
  const montage = (vote: ReturnType<typeof voteOf>) =>
    itemOf(3, 'Монтаж', '100', { state: 'objection', votes: [vote] })

  it('EARS-1045: the author who owes several replies is asked for them in the plural', () => {
    const asked = (items: Parameters<typeof roundOf>[0]) => {
      cleanup()
      show(boardOfRound(roundOf(items), { memberId: AUTHOR, reply: [3, 4, 5] }))
      return says(heading(/^От вас ждут ответа/).closest('section')!)
    }
    const [one, two] = [against(3, 13, null), against(4, 12, null)]
    expect(asked([open({ state: 'objection', votes: [one] })])).toMatch(
      /^От вас ждут ответа на возражение: «Платформа»Пока возражение без ответа, статья не пройдёт.*Ответить на возражение$/,
    )
    expect(asked([open({ state: 'objection', votes: [one, two] })])).toMatch(
      /^От вас ждут ответа на возражения: «Платформа»Пока хотя бы одно возражение без ответа, статья не пройдёт.*Ответить на возражения$/,
    )
    expect(
      asked([open({ state: 'objection', votes: [one] }), montage(against(5, 13, null))]),
    ).toMatch(
      /^От вас ждут ответа на возражения: «Платформа», «Монтаж»Пока возражения без ответа, эти статьи не пройдут.*Ответить на возражения$/,
    )
  })

  it('EARS-1027/1045: an objector with several replies has the time of each', () => {
    const FIFTH = '2027-01-05T15:00:00.000Z'
    const told = (last: string) => {
      cleanup()
      const items = [
        open({ state: 'replied', votes: [against(3, 13, last)] }),
        montage(against(5, 13, FIFTH)),
      ]
      show(boardOfRound(roundOf(items), { memberId: 13, lift: [3, 5] }))
      return says(heading(/^Автор ответил на ваши возражения/).closest('section')!)
    }
    const same = told(FIFTH)
    expect(same).toContain('снимите возражения или измените свои ответы')
    expect(same).toContain(
      'Время подумать — до 18:00 5 января, после этого возражения останутся, но решать будет большинство.',
    )
    expect(same).toMatch(/Прочитать ответы$/)
    expect(told('2027-01-06T15:00:00.000Z')).toContain(
      'Время подумать: «Монтаж» до 18:00 5 января, «Платформа» до 18:00 6 января. ' +
        'После этого возражения останутся, но решать будет большинство.',
    )
  })

  it('EARS-1023: an administrator is asked for another author, in the form there already is', () => {
    const round: RoundWire = {
      ...readBy(roundOf([open()]), { memberId: null, isAdmin: true }),
      turns: [
        {
          kind: 'author_left',
          lineIds: [102],
          articles: ['Платформа'],
          voteIds: [],
          until: null,
          untilLast: null,
          over: 0,
          newAmounts: 0,
        },
      ],
    }
    show(boardOfRound(round, { appointAuthor: true }), {
      appointees: [{ id: ANNA, name: 'Анна Примерова' }],
    })
    expect(heading(/^Автор бюджета больше не участник/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Назначить автора' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
