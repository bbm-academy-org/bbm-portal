import { cleanup, render, screen, within } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  overallLimitOf,
  type BudgetRow,
  type OverallLimit,
} from '@/app/(platform)/p/(workspace)/finance/budgets/board-view'
import { BudgetsList } from '@/app/(platform)/p/(workspace)/finance/budgets/BudgetsList'
import type { TurnWire } from '@/app/(platform)/p/(workspace)/finance/budgets/vote-view'
import { WaitsForMe } from '@/app/(platform)/p/(workspace)/finance/budgets/WaitsForMe'

/**
 * The list of the budgets and what waits for whoever reads it (spec 746 «States», EARS-1045;
 * issues #789 and #790). Every name is invented.
 */
afterEach(cleanup)

const CANCELLED = '2027-01-04T09:00:00.000Z'
type Vote = NonNullable<BudgetRow['vote']>

const budget = (state: BudgetRow['state'], more: Partial<BudgetRow> = {}): BudgetRow => ({
  id: 7,
  name: 'Зимний цикл',
  project: { id: 3, name: 'Учебный проект', isFund: false },
  startsOn: '2027-01-01',
  endsOn: '2027-03-31',
  currency: 'RUB',
  author: { id: 5, name: 'Игорь Набросков', left: false },
  state,
  limit: null,
  total: '100000000',
  inForce: '0',
  inVote: '0',
  undistributed: null,
  voteWithdrawnAt: null,
  vote: null,
  draft: null,
  ...more,
})
const openVote = (more: Partial<Vote> = {}): Vote => ({
  openDays: 3,
  waits: [],
  tooFew: null,
  turns: [],
  ...more,
})
const list = (row: BudgetRow, limit: OverallLimit | null = null) => {
  render(
    createElement(BudgetsList, { budgets: [row], limit, precisions: { RUB: 2 }, mayCreate: false }),
  )
  return screen.getAllByRole('row')[1]!
}
const rowOf = (state: BudgetRow['state'], more: Partial<BudgetRow> = {}) =>
  list(budget(state, more))

const plain = (element: Element) => element.textContent!.replace(/\s/g, ' ')
const cellOf = (row: HTMLElement, at: number) => within(row).getAllByRole('cell').at(at)!
const stateOf = (row: HTMLElement) => plain(cellOf(row, 1))
/** The sum, and under it what has become of it. */
const moneyOf = (row: HTMLElement) =>
  [...cellOf(row, -1).querySelectorAll('div > span')].map((line) => plain(line))

describe('the list of the budgets', () => {
  it('EARS-1021: after a vote cancelled with nothing in force it is a draft again, and says why', () => {
    const cancelled = stateOf(rowOf('draft', { voteWithdrawnAt: CANCELLED }))
    expect(cancelled).toBe('ЧерновикГолосование отменено')
    cleanup()
    const draft = { state: 'draft', total: '100', undistributed: '0' } as const
    expect(stateOf(rowOf('draft', { draft }))).toBe('Черновик')
  })

  it('EARS-1021: a vote cancelled with a part in force is told beside the state, as on the board', () => {
    expect(stateOf(rowOf('partly_approved', { voteWithdrawnAt: CANCELLED }))).toBe(
      'Утверждён частичноГолосование отменено',
    )
  })

  it('EARS-1021: a vote that is open, or that the period ended, has no such word', () => {
    expect(stateOf(rowOf('in_approval'))).toBe('На согласовании')
    cleanup()
    expect(stateOf(rowOf('partly_approved'))).toBe('Утверждён частично')
    cleanup()
    expect(stateOf(rowOf('closed'))).toBe('Закрыт')
  })

  it('EARS-1045: an open vote says for how long it has been open', () => {
    expect(stateOf(rowOf('in_approval', { vote: openVote() }))).toBe(
      'На согласованииГолосование открыто 3 дня',
    )
    cleanup()
    expect(stateOf(rowOf('in_approval', { vote: openVote({ openDays: 0 }) }))).toBe(
      'На согласованииГолосование открыто сегодня',
    )
  })

  it('EARS-1045: the full sum leads in every state, and its parts are named under it', () => {
    const partly = { inForce: '55000000', inVote: '45000000', undistributed: '0' }
    expect(moneyOf(rowOf('partly_approved', partly))).toEqual([
      '1 000 000₽',
      'в силе 550 000 ₽',
      'на голосовании 450 000 ₽',
    ])
    cleanup()
    // The first vote: the sum does not disappear when it opens.
    expect(moneyOf(rowOf('in_approval', { inVote: '100000000' }))).toEqual([
      '1 000 000₽',
      'вся на голосовании',
    ])
    cleanup()
    expect(moneyOf(rowOf('approved', { inForce: '100000000' }))).toEqual([
      '1 000 000₽',
      'вся в силе',
    ])
    cleanup()
    expect(moneyOf(rowOf('draft', { undistributed: '100000000' }))).toEqual([
      '1 000 000₽',
      'не распределено 1 000 000 ₽',
    ])
    cleanup()
    expect(moneyOf(rowOf('draft', { voteWithdrawnAt: CANCELLED }))).toEqual([
      '1 000 000₽',
      'ничего не в силе',
    ])
  })

  it('EARS-1035: money left out by a vote is «Не распределено» here as on the board', () => {
    const money = moneyOf(
      rowOf('partly_approved', { inForce: '61000000', undistributed: '39000000' }),
    )
    expect(money).toEqual(['1 000 000₽', 'в силе 610 000 ₽', 'не распределено 390 000 ₽'])
  })

  it('EARS-1045: an open vote names whose word it waits for', () => {
    const waits = [
      { who: 'Вера Тестова, Глеб Макетов', what: 'нет ответа' },
      { who: null, what: 'Срок: до конца 8 марта' },
    ]
    const row = rowOf('in_approval', { vote: openVote({ waits }) })
    expect(plain(cellOf(row, 2))).toBe(
      'Вера Тестова, Глеб Макетов: нет ответаСрок: до конца 8 марта',
    )
  })

  it('EARS-1023: too few active voters, and an author who left, are told in words', () => {
    const row = rowOf('in_approval', {
      author: { id: 5, name: 'Игорь Набросков', left: true },
      vote: openVote({
        tooFew: 'Голосов действующих участников не хватит: одна статья из 2',
        waits: [{ who: 'Вера Тестова', what: 'нет ответа' }],
      }),
    })
    // The warning first: it says that waiting alone will not do.
    expect(plain(cellOf(row, 2))).toBe(
      'Голосов действующих участников не хватит: одна статья из 2Вера Тестова: нет ответа',
    )
    expect(plain(cellOf(row, 0))).toContain('Игорь Набросков (больше не участник)')
  })

  it('EARS-1045: a limit whose first day is ahead is not said to be in force', () => {
    const at = (moment: string) => {
      cleanup()
      const live = { limitAmount: 500000000n, currency: 'RUB', startsOn: '2027-01-01' }
      list(budget('draft'), overallLimitOf(live, new Date(moment)))
      return plain(screen.getByRole('region', { name: 'Список бюджетов' }))
    }
    expect(at('2026-12-31T20:59:59Z')).toMatch(
      /^Общий лимит BBMначнёт действовать 1 января 20275 000 000₽/,
    )
    // In Moscow the day has begun.
    expect(at('2026-12-31T21:00:00Z')).toMatch(/^Общий лимит BBMДействуетс 1 января 2027/)
    expect(overallLimitOf(null, new Date())).toBeNull()
  })

  it('EARS-1045: the overall limit stands with its state, and says so when there is none', () => {
    list(budget('draft'), {
      amount: '500000000',
      currency: 'RUB',
      startsOn: '2026-12-08',
      inForce: true,
    })
    const region = screen.getByRole('region', { name: 'Список бюджетов' })
    expect(plain(region)).toMatch(/^Общий лимит BBMДействуетс 8 декабря 20265 000 000₽/)
    cleanup()
    list(budget('draft'))
    expect(plain(screen.getByRole('region', { name: 'Список бюджетов' }))).toMatch(
      /^Общий лимит BBMне задан/,
    )
  })
})

describe('what waits for whoever reads (EARS-1045)', () => {
  const turn = (kind: TurnWire['kind'], more: Partial<TurnWire> = {}): TurnWire => ({
    kind,
    lineIds: [1],
    articles: ['Контент'],
    voteIds: [],
    until: null,
    untilLast: more.until ?? null,
    over: 0,
    newAmounts: 0,
    ...more,
  })
  const waiting = (...turns: TurnWire[][]) => {
    const budgets = turns.map((own, index) =>
      budget('in_approval', {
        id: index + 1,
        name: `Бюджет ${index + 1}`,
        vote: openVote({ turns: own }),
      }),
    )
    render(createElement(WaitsForMe, { budgets }))
  }
  const entries = () =>
    screen.getAllByRole('link').map((link) => [link.getAttribute('href'), plain(link)])

  it('EARS-1045: each entry leads to the board of its budget, the nearest end first', () => {
    waiting(
      [turn('vote', { until: '2027-03-08T21:00:00.000Z', articles: ['Контент', 'Эксперты'] })],
      [
        turn('objection_since', { voteIds: [1] }),
        turn('vote', { until: '2027-03-06T21:00:00.000Z', newAmounts: 1 }),
      ],
      [turn('reconsider', { until: '2027-03-06T10:00:00.000Z' })],
    )
    expect(screen.getByRole('region', { name: 'Ждёт вас: 4' })).toBeTruthy()
    expect(entries()).toEqual([
      [
        '/p/finance/budgets/3',
        'Автор ответил на ваше возражениеБюджет 3, статья «Контент»Подумать можно до 13:00 6 марта',
      ],
      [
        '/p/finance/budgets/2',
        'Проголосуйте: сумма измениласьБюджет 2, статья «Контент»Срок до конца 6 марта',
      ],
      [
        '/p/finance/budgets/1',
        'ПроголосуйтеБюджет 1, статьи «Контент», «Эксперты»Срок до конца 8 марта',
      ],
      ['/p/finance/budgets/2', 'После вашего «за» появилось возражениеБюджет 2, статья «Контент»'],
    ])
  })

  it('EARS-1045: several objections raised since are told in the plural', () => {
    waiting([turn('objection_since', { voteIds: [1, 2], articles: ['Контент', 'Эксперты'] })])
    expect(entries().map(([, words]) => words)).toEqual([
      'После вашего «за» появились возраженияБюджет 1, статьи «Контент», «Эксперты»',
    ])
  })

  it('EARS-1045: the author and the administrator are told what is theirs to do', () => {
    waiting([turn('reply'), turn('no_majority')], [turn('author_left')])
    expect(entries().map(([, words]) => words)).toEqual([
      'Ответьте на возражениеБюджет 1, статья «Контент»',
      'Срок закончился, большинства нет: решите, что дальшеБюджет 1, статья «Контент»',
      'Назначьте автора: прежний больше не участникБюджет 2',
    ])
  })

  it('EARS-1045: only a time that presses is told as a warning', () => {
    waiting(
      [turn('vote', { until: '2027-03-08T21:00:00.000Z' })],
      [turn('reconsider', { until: '2027-03-06T10:00:00.000Z' })],
      [turn('vote')],
    )
    const presses = (words: RegExp) => screen.getByText(words).className.includes('text-warn')
    expect(presses(/^Срок до конца/)).toBe(false)
    expect(presses(/^Подумать можно/)).toBe(true)
    expect(presses(/^Срок закончился, но/)).toBe(true)
  })

  it('EARS-1045: several objections and several new amounts are told in the plural', () => {
    const two = { lineIds: [1, 2], articles: ['Контент', 'Эксперты'] }
    const titleOf = (kind: TurnWire['kind'], more: Partial<TurnWire>) => {
      cleanup()
      waiting([turn(kind, more)])
      return entries()[0]![1]!.split('Бюджет 1')[0]
    }
    expect(titleOf('reply', { voteIds: [1] })).toBe('Ответьте на возражение')
    expect(titleOf('reply', { voteIds: [1, 2] })).toBe('Ответьте на возражения')
    expect(titleOf('reconsider', { voteIds: [1] })).toBe('Автор ответил на ваше возражение')
    expect(titleOf('reconsider', { voteIds: [1, 2], ...two })).toBe(
      'Автор ответил на ваши возражения',
    )
    expect(titleOf('vote', { newAmounts: 1 })).toBe('Проголосуйте: сумма изменилась')
    expect(titleOf('vote', { newAmounts: 2, ...two })).toBe('Проголосуйте: суммы изменились')
    expect(titleOf('vote', { newAmounts: 1, ...two })).toBe(
      'Проголосуйте: у части статей новая сумма',
    )
  })

  it('EARS-1045: articles with different times are not told to have one', () => {
    const until = '2027-03-08T21:00:00.000Z'
    const untilLast = '2027-03-12T21:00:00.000Z'
    const two = { lineIds: [1, 2], articles: ['Контент', 'Эксперты'] }
    const timeOf = (kind: TurnWire['kind'], more: Partial<TurnWire>) => {
      cleanup()
      waiting([turn(kind, { ...two, ...more })])
      const [[, words]] = entries() as [[string, string]]
      return words.split('«Эксперты»')[1]
    }
    expect(timeOf('vote', { until })).toBe('Срок до конца 8 марта')
    expect(timeOf('vote', { until, untilLast })).toBe('Срок до конца 8 марта, у части статей позже')
    expect(timeOf('vote', { until, over: 1 })).toBe(
      'У части статей срок закончился, у других до конца 8 марта',
    )
    expect(timeOf('vote', { until, untilLast, over: 1 })).toBe(
      'У части статей срок закончился, у других до конца 8 марта или позже',
    )
    expect(timeOf('vote', { over: 2 })).toBe('Срок закончился, но ответ ещё нужен')
    expect(timeOf('reconsider', { until, untilLast })).toBe(
      'Подумать можно до конца 8 марта, у части статей дольше',
    )
  })

  it('EARS-1045: nothing waits: one quiet line and no empty panel', () => {
    waiting([])
    expect(screen.queryByRole('region')).toBeNull()
    expect(screen.getByText('Сейчас от вас ничего не ждут.')).toBeTruthy()
  })
})
