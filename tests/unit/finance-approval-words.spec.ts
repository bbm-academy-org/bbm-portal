import { describe, expect, it } from 'vitest'

import {
  amountChangedWords,
  cancelledWords,
  itemReason,
  openedWords,
  passedWords,
  passWarning,
  periodEndedWords,
  takenOutWords,
  untilWords,
} from '@/lib/finance/approval/words'

/** The words of a vote (spec 746 EARS-1029, 1031, issues #769 and #788). Invented counts and names. */
const TERM = new Date('2027-03-08T21:00:00Z')
const RECONSIDER = new Date('2027-03-10T12:40:00Z')

type Item = Parameters<typeof itemReason>[0]
const item = (more: Partial<Item> = {}): Item => ({
  status: 'open',
  state: 'majority',
  voters: 7,
  needed: 4,
  yes: 5,
  termEndsAt: TERM,
  closedAt: null,
  passedBy: null,
  votes: [{ id: 1, voterId: 1, answer: 'yes' }],
  standing: [],
  authorReads: false,
  withdrawn: false,
  silent: [],
  termRuns: false,
  ...more,
})
const standing = (more: Partial<Item['standing'][number]> = {}): Item['standing'][number] => ({
  status: 'no_reply',
  reconsiderUntil: null,
  objector: 'Дина',
  byReader: false,
  ...more,
})
const answered = standing({ status: 'answered', reconsiderUntil: RECONSIDER })
const replied = standing({ status: 'replied', reconsiderUntil: RECONSIDER })

describe('what an open article waits for (spec 746 §C, «States»)', () => {
  it('EARS-1031: with a majority and nobody against it waits for the term or the other answers', () => {
    expect(itemReason(item())).toBe(
      'Статья пройдёт в конце срока, до конца 8 марта, или раньше, если ответят все.',
    )
  })

  it('EARS-1025/1031: an answered objection leaves only the term to wait for', () => {
    expect(itemReason(item({ standing: [answered] }))).toBe(
      'На возражение автор ответил. Статья пройдёт в конце срока, до конца 8 марта.',
    )
  })

  it('EARS-1031: row 3: nobody is against, and yet 3 is not more than half of 7', () => {
    expect(itemReason(item({ state: 'no_majority', yes: 3 }))).toBe('Не хватает голосов: 1.')
  })

  it('EARS-1026/1031: row 5: exactly half is named as no majority', () => {
    const half = item({ state: 'no_majority', voters: 6, yes: 3, standing: [answered] })
    expect(itemReason(half)).toBe('Не хватает голосов: 1. Ровно половина — не большинство.')
  })

  it('EARS-1027/1031: row 6: without a reply the word is the author’s, and there is no deadline', () => {
    const waits = item({ state: 'objection', standing: [standing()] })
    expect(itemReason(waits)).toBe('Ждёт ответа автора на возражение: Дина.')
    expect(itemReason({ ...waits, authorReads: true })).toBe(
      'Ждёт вашего ответа на возражение: Дина.',
    )
    const own = item({ state: 'objection', standing: [standing({ byReader: true }), standing()] })
    expect(itemReason(own)).toBe('Ждёт ответа автора на возражения: вы, Дина.')
  })

  it('EARS-1027/1031: row 12: after a reply the objector has until a moment to reconsider', () => {
    const waits = item({ state: 'replied', standing: [replied] })
    expect(itemReason(waits)).toBe('Время подумать над ответом — до 15:40 10 марта: Дина.')
    const later = standing({
      status: 'replied',
      reconsiderUntil: new Date('2027-03-11T09:00:00Z'),
      byReader: true,
    })
    expect(itemReason({ ...waits, standing: [replied, later] })).toBe(
      'Время подумать над ответом — до 12:00 11 марта: Дина, вы.',
    )
  })

  it('EARS-1027/1031: the objector is spoken to, not listed as a name', () => {
    const mine = (more: Partial<Item['standing'][number]>) => [
      standing({ ...more, byReader: true }),
    ]
    expect(itemReason(item({ state: 'objection', standing: mine({}) }))).toBe(
      'Ждёт ответа автора на ваше возражение.',
    )
    expect(itemReason(item({ state: 'replied', standing: mine(replied) }))).toBe(
      'Вы можете подумать над ответом до 15:40 10 марта.',
    )
  })

  it('EARS-1031: a missing reply and missing votes are both named', () => {
    const both = item({ state: 'objection', yes: 2, standing: [standing(), replied] })
    expect(itemReason(both)).toBe('Ждёт ответа автора на возражение: Дина. Не хватает голосов: 2.')
  })

  it('EARS-1045: whoever has not answered and a term that still runs are named too', () => {
    const waits = item({ state: 'no_majority', yes: 2, silent: ['вы', 'Глеб'], termRuns: true })
    expect(itemReason(waits)).toBe(
      'Не хватает голосов: 2. Нет ответа: вы, Глеб. Срок — до конца 8 марта.',
    )
    const objected = item({ state: 'objection', standing: [standing()], termRuns: true })
    expect(itemReason(objected)).toBe(
      'Ждёт ответа автора на возражение: Дина. Срок — до конца 8 марта.',
    )
  })
})

describe('why a closed article ended as it did (spec 746 §C)', () => {
  const accepted = (passedBy: Item['passedBy'], more: Partial<Item> = {}) =>
    itemReason(item({ status: 'accepted', state: null, passedBy, ...more }))

  it('EARS-1031: accepted by time, with nobody against and with an answered objection', () => {
    expect(accepted({ cause: 'time', ended: 'term' })).toBe(
      'Принято по сроку. 5 из 7 за, возражений нет.',
    )
    const reconsidered = { cause: 'time', ended: 'reconsideration' } as const
    expect(accepted(reconsidered, { standing: [answered] })).toBe(
      'Принято по сроку. 5 из 7 за, на возражение автор ответил, решило большинство.',
    )
    expect(accepted(reconsidered, { standing: [answered, answered] })).toBe(
      'Принято по сроку. 5 из 7 за, на возражения автор ответил, решило большинство.',
    )
  })

  it('EARS-1031: accepted by an act, which is named', () => {
    const by = (act: 'vote' | 'reply' | 'lifting') => ({ cause: 'act', act, id: 1 }) as const
    const early = { closedAt: new Date(TERM.getTime() - 1) }
    const late = { closedAt: TERM }
    expect(accepted(by('vote'), early)).toBe(
      'Принято досрочно: ответили все. 5 из 7 за, возражений нет.',
    )
    expect(accepted(by('lifting'), early)).toBe(
      'Принято досрочно: ответили все, возражение снято. 5 из 7 за, возражений нет.',
    )
    expect(accepted(by('lifting'), late)).toBe(
      'Принято после срока: возражение снято. 5 из 7 за, возражений нет.',
    )
    expect(accepted(by('reply'), { ...late, standing: [answered] })).toBe(
      'Принято после срока: автор ответил на возражение. 5 из 7 за, решило большинство.',
    )
  })

  it('EARS-1031: a vote after the term brought the majority or took an objection back', () => {
    const late = (yes: number, answer: Item['votes'][number]['answer']) =>
      accepted(
        { cause: 'act', act: 'vote', id: 1 },
        { closedAt: TERM, yes, votes: [{ id: 1, voterId: 1, answer }] },
      )
    const majority = /^Принято после срока: набралось большинство\. /
    const replaced = /^Принято после срока: возражение заменили другим ответом\. /
    expect(late(4, 'yes')).toMatch(majority)
    expect(late(4, 'yes_with_wish')).toMatch(majority)
    expect(late(4, 'abstention')).toMatch(replaced)
    expect(late(5, 'yes')).toMatch(replaced)
  })

  it('EARS-1021/1031: left out by a cancelled vote or by the end of the period', () => {
    const out = item({ status: 'not_accepted', state: null, yes: 3 })
    expect(itemReason({ ...out, withdrawn: true })).toBe(
      'Голосование отменено раньше, чем статья прошла: 3 из 7 за, нужно 4.',
    )
    expect(itemReason(out)).toBe(
      'Период бюджета закончился раньше, чем статья прошла: 3 из 7 за, нужно 4.',
    )
  })

  it('EARS-1025/1031: left out with a majority it names what else was missing, not the votes', () => {
    const out = (more: Partial<Item>) =>
      itemReason(item({ status: 'not_accepted', state: null, yes: 6, withdrawn: true, ...more }))
    const before = 'Голосование отменено раньше, чем статья прошла: 6 из 7 за,'
    expect(out({ standing: [standing()] })).toBe(`${before} возражение осталось без ответа автора.`)
    expect(out({ standing: [standing(), standing(), replied] })).toBe(
      `${before} возражения остались без ответа автора.`,
    )
    expect(out({ standing: [replied] })).toBe(
      `${before} время подумать над ответом тогда ещё не закончилось.`,
    )
    for (const over of [[], [answered]]) {
      expect(out({ standing: over })).toBe(`${before} срок голосования тогда ещё не закончился.`)
    }
    expect(out({ yes: 1, standing: [standing()] })).toBe(
      'Голосование отменено раньше, чем статья прошла: 1 из 7 за, нужно 4, ' +
        'возражение осталось без ответа автора.',
    )
  })

  it('EARS-1031: set to zero inside the vote', () => {
    expect(itemReason(item({ status: 'removed', state: null, yes: 0, termEndsAt: null }))).toBe(
      'Автор снял статью с голосования.',
    )
  })
})

describe('what is told before an act that makes an article pass (spec 746 §C)', () => {
  it('EARS-1029: the act and the articles are named', () => {
    expect(passWarning('vote', ['Серверы'])).toBe(
      'С вашим ответом пройдёт статья «Серверы». Она сразу вступит в силу, и изменить по ней ' +
        'уже ничего будет нельзя (EARS-1029).',
    )
    expect(passWarning('lift', ['Серверы'])).toMatch(/^Если снять возражение, пройдёт статья/)
    expect(passWarning('reply', ['Серверы', 'Дизайн'])).toBe(
      'С вашим ответом на возражение пройдут статьи «Серверы», «Дизайн». Они сразу вступят в ' +
        'силу, и изменить по ним уже ничего будет нельзя (EARS-1029).',
    )
  })
})

describe('the history (spec 746 §C)', () => {
  it('EARS-1031: what passed by time names no person, but the articles and what ended', () => {
    expect(
      passedWords(
        ['Серверы', 'Дизайн'],
        item({ passedBy: { cause: 'time', ended: 'term' } }),
        null,
      ),
    ).toEqual({
      title: 'Принято по сроку',
      detail: '«Серверы», «Дизайн». Закончился срок голосования.',
    })
    expect(
      passedWords(
        ['Серверы'],
        item({ passedBy: { cause: 'time', ended: 'reconsideration' } }),
        null,
      ),
    ).toEqual({
      title: 'Принято по сроку',
      detail: '«Серверы». Закончилось время подумать над ответом автора.',
    })
  })

  it('EARS-1031: what passed by an act names it and the person', () => {
    const by = (act: 'vote' | 'reply' | 'lifting') =>
      passedWords(
        ['Серверы'],
        item({ passedBy: { cause: 'act', act, id: 1 }, closedAt: new Date(TERM.getTime() - 1) }),
        'Борис',
      )
    expect(by('vote')).toEqual({
      title: 'Принято досрочно: ответили все',
      detail: '«Серверы». Ответ: Борис.',
    })
    expect(by('reply').detail).toBe('«Серверы». Ответ на возражение: Борис.')
    expect(by('lifting').detail).toBe('«Серверы». Возражение снято: Борис.')
  })

  it('EARS-1017/1021/1031: the opening with its term, the cancelling, the end of the period', () => {
    expect(openedWords('2027-03-08')).toEqual({
      title: 'Голосование открыто',
      detail: 'Срок — до конца 8 марта.',
    })
    expect(cancelledWords(['Дизайн'], false)).toEqual({
      title: 'Голосование отменено',
      detail: 'Не согласованы: «Дизайн». Ни одна статья не вступила в силу.',
    })
    expect(cancelledWords(['Дизайн'], true).detail).toBe(
      'Не согласованы: «Дизайн». Принятое остаётся в силе.',
    )
    expect(periodEndedWords(['Дизайн'], true)).toEqual({
      title: 'Период бюджета закончился',
      detail: 'Не согласованы: «Дизайн». Принятое остаётся в силе.',
    })
  })

  it('EARS-1022: a new amount and an article taken out, with the reason', () => {
    const changed = { article: 'Серверы', before: '600 ₽', after: '450 ₽', reason: 'нашли дешевле' }
    expect(amountChangedWords(changed, TERM)).toEqual({
      title: 'Сумма статьи изменена',
      detail:
        `«Серверы»: было 600 ₽, стало 450 ₽. По этой статье голосуют заново ${untilWords(TERM)}. ` +
        'Причина: нашли дешевле',
    })
    expect(takenOutWords(changed)).toEqual({
      title: 'Статья снята с голосования',
      detail: '«Серверы»: было 600 ₽. Причина: нашли дешевле',
    })
  })

  it('EARS-1004: a vote opened after a cancelled one says so', () => {
    expect(openedWords('2027-03-08', true).title).toBe('Открыто новое голосование')
  })

  it('EARS-1017: a moment at midnight belongs to the day that ends there', () => {
    expect(untilWords(TERM)).toBe('до конца 8 марта')
    expect(untilWords(new Date('2026-12-31T21:00:00Z'))).toBe('до конца 31 декабря')
    expect(untilWords(RECONSIDER)).toBe('до 15:40 10 марта')
  })
})
