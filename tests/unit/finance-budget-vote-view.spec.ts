import { describe, expect, it } from 'vitest'

import {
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
  voterMarks,
  wishesOf,
} from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'

import { itemOf, roundOf, SETTINGS, voteOf, VOTERS } from '../helpers/budget-round'

/** The words and colours of a vote — spec 746 §B, §C (issue #769). Invented names and amounts. */
describe('the state of an article (EARS-1014, 1035)', () => {
  it.each([
    ['majority', 'Большинство есть', 'pos'],
    ['replied', 'Автор ответил', 'warn'],
    ['objection', 'Есть возражение', 'neg'],
    ['no_majority', 'Нет большинства', 'quiet'],
  ] as const)('EARS-1014: while a round runs «%s» reads «%s»', (state, word, tone) => {
    expect(standingOf(itemOf(1, 'Монтаж', '100', { state }), 'voting')).toMatchObject({
      word,
      tone,
    })
  })

  it('EARS-1035: after the result only what the server accepted counts', () => {
    const accepted = itemOf(1, 'Монтаж', '100', { state: 'objection', accepted: true })
    expect(standingOf(accepted, 'finished').word).toBe('Согласована')
    expect(standingOf({ ...accepted, accepted: false }, 'finished').word).toBe('Не согласована')
    expect(standingOf({ ...accepted, accepted: null }, 'withdrawn').word).toBe('Без итога')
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
          reactions: [
            {
              id: 1,
              kind: 'objection_withdrawn',
              replyId: null,
              reactedAt: '2027-01-02T09:00:00Z',
            },
          ],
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
    objection: { status: 'rejected', replyUntil: null, rejectUntil: null },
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
    reactions: [{ id: 7, kind: 'reply_rejected', replyId: 1, reactedAt: '2027-01-03T09:00:00Z' }],
  })

  it('EARS-1027: replies and reactions stand in the order they were made', () => {
    expect(saidAfter(objection).map(({ kind }) => kind)).toEqual(['reply', 'reject', 'reply'])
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
    expect(threadsOf(round).map(({ vote, word }) => [vote.id, word])).toEqual([
      [4, 'Ответ не снял возражение'],
    ])
    expect(wishesOf(round).map(({ vote }) => vote.id)).toEqual([5])
    expect(replacedOf(round).map(({ vote }) => vote.id)).toEqual([3])
  })

  it('EARS-1027: a lifted objection stays in view as lifted', () => {
    const lifted = { ...objection, objection: null }
    expect(threadsOf(roundOf([itemOf(1, 'Монтаж', '1', { votes: [lifted] })]))[0]?.word).toBe(
      'Возражение снято',
    )
  })
})

describe('days, roles and settings (EARS-1017, 1041, 1048)', () => {
  it.each([
    ['2027-01-10T20:59:00Z', 'Осталось 2 дня'],
    ['2027-01-10T21:00:00Z', 'Остался 1 день'],
    ['2027-01-12T10:00:00Z', 'Сегодня последний день'],
    ['2027-01-12T21:00:00Z', 'Срок прошёл'],
  ])('EARS-1017: at %s a vote to the end of 12 January says «%s»', (asOf, text) => {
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
    const lines = settingLines(SETTINGS, { ...SETTINGS, replyDays: 4 }, ['replyDays'])
    expect(lines.find(({ name }) => name === 'replyDays')).toMatchObject({
      value: '3 дня',
      today: '4 дня',
    })
    expect(lines.filter(({ today }) => today !== null)).toHaveLength(1)
  })
})
