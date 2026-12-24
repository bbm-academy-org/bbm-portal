import { describe, expect, it } from 'vitest'

import {
  askedAgain,
  awaitedOf,
  changeText,
  daysLeftText,
  formerObjectionsOf,
  freeOf,
  initialsOf,
  momentText,
  openRound,
  ownTerm,
  replacedOf,
  rolesText,
  saidAfter,
  settingLines,
  standingOf,
  sumsByStanding,
  threadsOf,
  turnsOf,
  unansweredBy,
  voterMarks,
  wishesOf,
  type ItemWire,
  type VoteWire,
} from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import {
  closed,
  readBy,
  itemOf,
  moneyOf,
  NO_RIGHTS,
  roundOf,
  SETTINGS,
  voteOf,
  VOTERS,
  waiting,
} from '../helpers/budget-round'

/** The words and colours of a vote — spec 746 §B, §C (issues #769 and #788). Invented names and amounts. */
describe('the state of an article (EARS-1014, 1035)', () => {
  it.each([
    ['majority', 'Большинство есть', 'pos'],
    ['replied', 'Автор ответил', 'warn'],
    ['objection', 'Есть возражение', 'neg'],
    ['no_majority', 'Нет большинства', 'quiet'],
  ] as const)('EARS-1014: while an article is open «%s» reads «%s»', (state, word, tone) => {
    expect(standingOf(itemOf(1, 'Монтаж', '100', { state }))).toMatchObject({ word, tone })
  })

  it.each([
    ['accepted', 'Согласована', 'pos'],
    ['not_accepted', 'Не согласована', 'neg'],
    ['removed', 'Снята с голосования', 'quiet'],
  ] as const)('EARS-1035: a closed article that is «%s» reads «%s»', (status, word, tone) => {
    expect(standingOf({ status, state: null })).toMatchObject({ word, tone })
  })

  it('EARS-1014: what is in force is told beside what is still open', () => {
    const round = roundOf([
      itemOf(1, 'Монтаж', '100', { status: 'accepted', state: null }),
      itemOf(2, 'Эксперты', '250', { state: 'majority' }),
    ])
    expect(sumsByStanding(round).map(({ legend, amount }) => [legend, amount])).toEqual([
      ['В силе', 100n],
      ['Большинство есть', 250n],
    ])
  })

  it('EARS-1014: the sums are told per state, and an empty state is left out', () => {
    const round = roundOf([
      itemOf(1, 'Монтаж', '100', { state: 'majority' }),
      itemOf(2, 'Эксперты', '250', { state: 'no_majority' }),
      itemOf(null, 'Резерв', '50', { state: 'majority' }),
    ])
    expect(sumsByStanding(round).map(({ legend, amount }) => [legend, amount])).toEqual([
      ['Большинство есть', 150n],
      ['Нет большинства', 250n],
    ])
  })

  it('EARS-1014: the board of a round is its frozen version, opened at the first trouble', () => {
    const state = openRound(
      roundOf([
        itemOf(1, 'Монтаж', '100', { state: 'majority' }),
        itemOf(null, 'Резерв', '50', { state: 'objection' }),
      ]),
    )
    expect(state.board.total).toBe(150n)
    expect(state.board.lines.map(({ id }) => id)).toEqual([1, 'reserve'])
    expect(state.selected).toBe('reserve')
  })
})

describe('named answers (EARS-1020)', () => {
  it('EARS-1020: every voter has a mark, whoever did not answer too', () => {
    const item = itemOf(1, 'Монтаж', '100', {
      votes: [
        voteOf(1, 11, 'objection', { current: false, comment: 'Дорого' }),
        voteOf(2, 11, 'yes'),
        voteOf(3, 12, 'objection', {
          comment: 'Рано',
          lifting: { id: 1, liftedAt: '2027-01-02T09:00:00Z' },
        }),
      ],
    })
    expect(voterMarks(item, VOTERS).map(({ initials, kind }) => [initials, kind])).toEqual([
      ['АП', 'yes'],
      ['БО', 'lifted'],
      ['ВТ', 'silent'],
    ])
  })

  it('a name of one word still has initials', () => {
    expect(initialsOf('Анна')).toBe('АН')
  })
})

describe('what was said (EARS-1020, 1027)', () => {
  const objection = voteOf(4, 11, 'objection', {
    comment: 'Дорого',
    objection: waiting('replied', 'Вы можете подумать над ответом'),
    replies: [
      {
        id: 1,
        author: { id: 5, name: 'Игорь Набросков' },
        body: 'Цена рынка',
        repliedAt: '2027-01-02T09:00:00Z',
      },
      {
        id: 2,
        author: { id: 5, name: 'Игорь Набросков' },
        body: 'Приложил расчёт',
        repliedAt: '2027-01-04T09:00:00Z',
      },
    ],
  })

  it('EARS-1027: the replies and the lifting stand in the order they were made', () => {
    const lifting = { id: 7, liftedAt: '2027-01-03T09:00:00Z' }
    expect(saidAfter(objection).map(({ kind }) => kind)).toEqual(['reply', 'reply'])
    expect(saidAfter({ ...objection, lifting }).map(({ kind }) => kind)).toEqual([
      'reply',
      'lift',
      'reply',
    ])
  })

  it('EARS-1020: objections, wishes and replaced answers are told apart', () => {
    const round = roundOf([
      itemOf(1, 'Монтаж', '100', {
        votes: [
          voteOf(3, 11, 'objection', { comment: 'Прежнее', current: false }),
          objection,
          voteOf(5, 12, 'yes_with_wish', { comment: 'Начать раньше' }),
        ],
      }),
    ])
    expect(threadsOf(round).map(({ vote }) => vote.id)).toEqual([4])
    expect(wishesOf(round).map(({ vote }) => vote.id)).toEqual([5])
    expect(replacedOf(round).map(({ vote }) => vote.id)).toEqual([3])
  })

  it('EARS-1027: a lifted objection stays in view as lifted', () => {
    const lifted = { ...objection, objection: null }
    const [thread] = threadsOf(roundOf([itemOf(1, 'Монтаж', '1', { votes: [lifted] })]))
    expect(thread?.vote).toBe(lifted)
  })
})

describe('whose word it is (EARS-1027, 1029)', () => {
  const later = { ...waiting('replied'), reconsiderUntil: '2027-01-07T15:00:00.000Z' }
  const round = roundOf([
    itemOf(1, 'Монтаж', '100', { votes: [voteOf(1, 11, 'objection', { objection: later })] }),
    itemOf(2, 'Эксперты', '100', {
      votes: [
        voteOf(2, 11, 'objection', { objection: waiting('replied') }),
        voteOf(3, 12, 'objection', { objection: waiting('no_reply') }),
      ],
    }),
    itemOf(3, 'Свет', '100', {
      votes: [voteOf(4, 11, 'objection', { objection: waiting('answered') })],
    }),
    itemOf(4, 'Звук', '100', {
      status: 'not_accepted',
      state: null,
      votes: [voteOf(5, 12, 'objection', { objection: waiting('no_reply') })],
    }),
  ])
  const ids = (threads: { vote: { id: number } }[]) => threads.map(({ vote }) => vote.id)

  it('EARS-1027: an answered objection and a closed article wait for nobody', () => {
    const names = (items: { articleName: string }[]) => items.map(({ articleName }) => articleName)
    const { author, objector } = awaitedOf(round)
    expect(names(author)).toEqual(['Эксперты'])
    expect(names(objector)).toEqual(['Монтаж', 'Эксперты'])
  })

  it('EARS-1027: the objector reads first the reply whose time runs out first', () => {
    const { reply, read } = turnsOf(readBy(round, { memberId: 11, isAdmin: false }))
    expect(ids(reply)).toEqual([])
    expect(ids(read)).toEqual([2, 1])
    expect(
      ids(turnsOf(readBy(round, { memberId: round.author.id, isAdmin: false })).reply),
    ).toEqual([3])
  })

  it('EARS-1019: only the open articles count as not answered', () => {
    expect(unansweredBy(round, 11)).toBe(0)
    expect(unansweredBy(round, 12)).toBe(2)
  })
})

describe('a new amount inside the vote (EARS-1014, 1020, 1022)', () => {
  const before = (amount: string, ...votes: VoteWire[]): ItemWire['earlier'][number] => ({
    lineId: 90,
    version: 1,
    amount,
    putAt: '2027-01-01T09:00:00.000Z',
    termEndsAt: '2027-01-12T21:00:00.000Z',
    changeReason: null,
    changedBy: null,
    votes,
  })

  it('EARS-1014: the whole of the ribbon is the total: free money, and that of the articles left out once', () => {
    const items = [
      closed(itemOf(1, 'Монтаж', '100'), 'accepted'),
      closed(itemOf(2, 'Эксперты', '250'), 'not_accepted'),
      closed(itemOf(3, 'Свет', '0'), 'removed'),
    ]
    const round = roundOf(items, { money: moneyOf(items, 50n), open: false })
    expect(freeOf(round)).toBe(50n)
    expect(openRound(round).board.total).toBe(400n)
    expect(round.money!.total).toBe('400')
    expect(freeOf({ money: null })).toBe(0n)
  })

  it('EARS-1020: the last answer to a former amount is asked again, until there is a new one', () => {
    const item = itemOf(1, 'Монтаж', '100', {
      earlier: [
        before('300', voteOf(1, 11, 'yes'), voteOf(2, 12, 'yes')),
        before('200', voteOf(3, 11, 'yes', { current: false }), voteOf(4, 11, 'abstention')),
      ],
    })
    expect(askedAgain(item, 11)?.id).toBe(4)
    expect(askedAgain(item, 12)?.id).toBe(2)
    expect(askedAgain(item, 13)).toBeNull()
    expect(askedAgain({ ...item, votes: [voteOf(5, 11, 'yes')] }, 11)).toBeNull()
    expect(askedAgain(closed(item, 'accepted'), 11)).toBeNull()
  })

  it('EARS-1022: a former objection is told apart, every other former answer is among the replaced', () => {
    const item = itemOf(1, 'Монтаж', '100', {
      earlier: [
        before(
          '200',
          voteOf(1, 11, 'yes'),
          voteOf(2, 12, 'objection', { comment: 'Дорого' }),
          voteOf(3, 13, 'yes', { current: false }),
        ),
      ],
      earlierObjections: [
        {
          voteId: 2,
          memberId: 12,
          name: 'Борис Образцов',
          left: false,
          comment: 'Дорого',
          votedAt: '2027-01-02T08:00:00.000Z',
          replies: [],
          amount: '200',
        },
      ],
    })
    const round = roundOf([item])
    expect(formerObjectionsOf(round).map(({ objection }) => objection.voteId)).toEqual([2])
    expect(replacedOf(round).map(({ vote, amount }) => [vote.id, amount])).toEqual([[1, '200']])
    expect(threadsOf(round)).toEqual([])
  })

  it('EARS-1022: the change is told with its Moscow day, its author and its reason', () => {
    const changed = {
      putAt: '2027-01-04T21:30:00.000Z',
      changeReason: 'Нашли дешевле',
      changedBy: 'Игорь Набросков',
      status: 'open' as const,
    }
    expect(changeText(changed)).toBe(
      'Новая сумма с 5 января, Игорь Набросков. Причина: Нашли дешевле',
    )
    expect(changeText({ ...changed, status: 'removed' })).toBe(
      'Снята с голосования 5 января, Игорь Набросков. Причина: Нашли дешевле',
    )
    expect(changeText({ ...changed, changeReason: null })).toBeNull()
  })

  it('EARS-1022: an article has a term of its own only where it differs from that of the vote', () => {
    const vote = { deadlineOn: '2027-01-12' }
    const until = (termEndsAt: string | null) => ownTerm({ status: 'open', termEndsAt }, vote)
    expect(until('2027-01-12T21:00:00.000Z')).toBeNull()
    expect(until('2027-01-15T21:00:00.000Z')).toBe('2027-01-15')
    expect(until(null)).toBeNull()
  })
})

describe('days, roles and settings (EARS-1017, 1041, 1048)', () => {
  it.each([
    ['2027-01-10T20:59:00Z', 'Осталось 2 дня'],
    ['2027-01-10T21:00:00Z', 'Остался 1 день'],
    ['2027-01-12T10:00:00Z', 'Сегодня последний день'],
    ['2027-01-12T21:00:00Z', null],
  ])('EARS-1017: at %s a term to the end of 12 January says «%s»', (asOf, text) => {
    expect(daysLeftText(asOf, '2027-01-12')).toBe(text)
  })

  it('a moment is told in Moscow time', () => {
    expect(momentText('2027-01-10T21:05:00Z')).toBe('11 января 2027, 00:05')
  })

  it('EARS-1041: a role is told once, and with its project only for BBM as a whole', () => {
    const roles = [
      { kind: 'investor' as const, projectId: 3, projectName: 'Курс' },
      { kind: 'co_author' as const, projectId: 4, projectName: 'Клуб' },
    ]
    expect(rolesText(roles, true)).toBe('инвестор, соавтор')
    expect(rolesText(roles, false)).toBe('инвестор в «Курс», соавтор в «Клуб»')
  })

  it('EARS-1048: a time the proposal keeps is marked where the settings differ today', () => {
    const lines = settingLines(SETTINGS, { ...SETTINGS, reactionDays: 4 }, ['reactionDays'])
    expect(lines.find(({ name }) => name === 'reactionDays')).toMatchObject({
      value: '2 дня',
      today: '4 дня',
    })
    expect(lines.filter(({ today }) => today !== null)).toHaveLength(1)
  })
})
