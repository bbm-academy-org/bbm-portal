import { describe, expect, it } from 'vitest'

import {
  awaitedOf,
  daysLeftText,
  initialsOf,
  momentText,
  openRound,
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
} from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import {
  itemOf,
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
      ['Согласовано, в силе', 100n],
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
      ['Не хватает голосов', 250n],
    ])
  })

  it('EARS-1014: the board of a round is its frozen version, opened at the first trouble', () => {
    const state = openRound(
      roundOf([
        itemOf(1, 'Монтаж', '100', { state: 'majority' }),
        itemOf(null, 'Резерв', '50', { state: 'objection' }),
      ]),
      NO_RIGHTS,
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
    const { reply, read } = turnsOf(round, { ...NO_RIGHTS, lift: [1, 2, 4] })
    expect(ids(reply)).toEqual([])
    expect(ids(read)).toEqual([2, 1])
    expect(ids(turnsOf(round, { ...NO_RIGHTS, reply: [1, 2, 3, 4] }).reply)).toEqual([3])
  })

  it('EARS-1019: only the open articles count as not answered', () => {
    expect(unansweredBy(round, 11)).toBe(0)
    expect(unansweredBy(round, 12)).toBe(2)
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
