import { describe, expect, it } from 'vitest'

import { itemReason, resultWords, roundActWords, untilWords } from '@/lib/finance/approval/words'

/** The reasons in words (spec 746 EARS-1031, issue #769). Invented counts and names. */
const DEADLINE = new Date('2027-03-08T21:00:00Z')

type Item = Parameters<typeof itemReason>[0]
const item = (more: Partial<Item> = {}): Item => ({
  voters: 7,
  needed: 4,
  yes: 5,
  objections: 0,
  unanswered: 0,
  abstentions: 1,
  silent: 1,
  state: 'majority',
  accepted: null,
  reasons: [],
  standing: [],
  authorReads: false,
  ...more,
})
const standing = (more: Partial<Item['standing'][number]>): Item['standing'][number] => ({
  status: 'no_reply',
  rejectUntil: null,
  replyUntil: null,
  objector: 'Дина',
  byReader: false,
  replyByReader: false,
  awaits: null,
  replied: false,
  ...more,
})

describe('why an article was or was not accepted (spec 746 §C)', () => {
  it('EARS-1031: accepted, with nobody against and with an answered objection', () => {
    expect(itemReason(item({ accepted: true }), 'finished')).toBe('5 за из 7, возражений нет.')
    const answered = item({
      accepted: true,
      objections: 1,
      standing: [standing({ status: 'answered' })],
    })
    expect(itemReason(answered, 'finished')).toBe('5 за из 7, на возражение автор ответил.')
  })

  it('EARS-1031: row 2: three of seven is no majority, though nobody is against', () => {
    const few = item({
      accepted: false,
      yes: 3,
      abstentions: 4,
      silent: 0,
      reasons: ['no_majority'],
    })
    expect(itemReason(few, 'finished')).toBe('3 за из 7, а нужно 4: большинства нет.')
  })

  it('EARS-1031: row 3: a tie is named as one', () => {
    const tie = item({
      accepted: false,
      voters: 6,
      yes: 3,
      objections: 3,
      reasons: ['no_majority'],
      standing: [1, 2, 3].map(() => standing({ status: 'answered' })),
    })
    expect(itemReason(tie, 'finished')).toBe(
      '3 за из 6, а нужно 4: ровно половина — не большинство.',
    )
  })

  it('EARS-1031: rows 4 and 6: no reply, and a reply that was not taken, are told apart', () => {
    const against = (status: 'no_reply' | 'rejected') =>
      item({
        accepted: false,
        objections: 1,
        unanswered: 1,
        reasons: ['objection_unanswered'],
        standing: [standing({ status })],
      })
    expect(itemReason(against('no_reply'), 'finished')).toBe(
      '5 за из 7, но автор не ответил на возражение.',
    )
    expect(itemReason(against('rejected'), 'finished')).toBe(
      '5 за из 7, но ответ автора не снял возражение.',
    )
  })

  it('EARS-1031: both reasons are named where both hold', () => {
    const both = item({
      accepted: false,
      yes: 3,
      objections: 1,
      unanswered: 1,
      reasons: ['no_majority', 'objection_unanswered'],
      standing: [standing({})],
    })
    expect(itemReason(both, 'finished')).toBe(
      '3 за из 7, а нужно 4: большинства нет. Автор не ответил на возражение.',
    )
  })
})

describe('EARS-1031: what became of the objections is told as it was', () => {
  type Status = Item['standing'][number]['status']
  const told = (yes: number, ...statuses: Status[]) => {
    const unanswered = statuses.filter((status) => status !== 'answered').length
    const reasons: Item['reasons'] = []
    if (yes < 4) reasons.push('no_majority')
    if (unanswered > 0) reasons.push('objection_unanswered')
    return itemReason(
      item({
        accepted: reasons.length === 0,
        yes,
        objections: statuses.length,
        unanswered,
        reasons,
        standing: statuses.map((status) => standing({ status })),
      }),
      'finished',
    )
  }
  const FEW = '3 за из 7, а нужно 4: большинства нет.'

  it.each<[Status[], string]>([
    [['no_reply'], ' Автор не ответил на возражение.'],
    [['no_reply', 'no_reply'], ' Автор не ответил на возражения.'],
    // Worked example 9: the reply came less than the time to react before the deadline.
    [['replied'], ' На возражение автор ответил.'],
    [['replied', 'replied'], ' На все возражения автор ответил.'],
    [['replied', 'answered'], ' На все возражения автор ответил.'],
    [['replied', 'no_reply'], ' Автор ответил не на все возражения.'],
    [['answered', 'no_reply'], ' Автор ответил не на все возражения.'],
    [['rejected'], ' Ответ автора не снял возражение.'],
    [['rejected', 'replied'], ' Не каждый ответ автора снял возражение.'],
    [['rejected', 'rejected'], ' Ответы автора не сняли возражения.'],
    [
      ['rejected', 'no_reply'],
      ' Автор ответил не на все возражения, и не каждый ответ снял возражение.',
    ],
  ])('without a majority: %j', (statuses, words) => {
    expect(told(3, ...statuses)).toBe(FEW + words)
  })

  it.each<[Status[], string]>([
    [['no_reply'], 'автор не ответил на возражение'],
    [['answered', 'no_reply'], 'автор ответил не на все возражения'],
    [['rejected'], 'ответ автора не снял возражение'],
    [['answered', 'rejected'], 'не каждый ответ автора снял возражение'],
  ])('with a majority: %j', (statuses, words) => {
    expect(told(5, ...statuses)).toBe(`5 за из 7, но ${words}.`)
  })
})

describe('where an article stands while the round runs (spec 746 «States»)', () => {
  it('EARS-1031: whose turn it is, and until when', () => {
    const until = new Date('2027-03-11T21:00:00Z')
    const objected = item({
      state: 'objection',
      standing: [standing({ replyUntil: until, awaits: 'author' })],
    })
    expect(itemReason(objected, 'voting')).toBe('Автор может ответить до конца 11 марта.')
    const replied = item({
      state: 'replied',
      standing: [
        standing({
          status: 'replied',
          awaits: 'objector',
          rejectUntil: new Date('2027-03-10T12:40:00Z'),
        }),
      ],
    })
    expect(itemReason(replied, 'voting')).toBe(
      'Дина может сказать, что ответ не снимает возражение, до 15:40 10 марта.',
    )
    const refused = item({ state: 'objection', standing: [standing({ status: 'rejected' })] })
    expect(itemReason(refused, 'answering')).toBe('Ответ автора не снял возражение: Дина.')
    expect(itemReason(item({ state: 'no_majority', yes: 1 }), 'voting')).toBe(
      'Не хватает голосов: 3.',
    )
    expect(itemReason(item(), 'voting')).toBe('Возражений нет.')
    const settled = item({ objections: 1, standing: [standing({ status: 'answered' })] })
    expect(itemReason(settled, 'voting')).toBe('На возражение автор ответил.')
  })

  const replyUntil = new Date('2027-03-11T21:00:00Z')
  const refusedReply = (
    more: Partial<Item['standing'][number]>,
    of: Partial<Item> = {},
  ): string => {
    const one = standing({ status: 'rejected', replied: true, replyUntil, ...more })
    return itemReason(item({ state: 'objection', standing: [one], ...of }), 'answering')
  }

  it('EARS-1027/1028: after a rejection it is the author again, after a further reply the objector', () => {
    expect(refusedReply({ awaits: 'author' })).toBe(
      'Ответ автора не снял возражение: Дина. Автор может дополнить ответ до конца 11 марта.',
    )
    expect(refusedReply({ awaits: 'objector' })).toBe(
      'Автор ответил ещё раз. Дина может снять возражение до конца 11 марта.',
    )
    const two = ['Дина', 'Егор'].map((objector, index) =>
      standing({
        status: 'rejected',
        awaits: 'objector',
        replied: true,
        replyUntil,
        objector,
        byReader: index === 1,
      }),
    )
    expect(itemReason(item({ state: 'objection', standing: two }), 'answering')).toBe(
      'Автор ответил ещё раз. Снять возражение до конца 11 марта могут: Дина, вы.',
    )
  })

  it('EARS-1027/1031: whoever reads about their own act is addressed, everyone else is named', () => {
    expect(refusedReply({ awaits: 'objector', byReader: true })).toBe(
      'Автор ответил ещё раз. Вы можете снять возражение до конца 11 марта.',
    )
    expect(refusedReply({ awaits: 'objector', replyByReader: true }, { authorReads: true })).toBe(
      'Вы ответили ещё раз. Дина может снять возражение до конца 11 марта.',
    )
    expect(refusedReply({ awaits: 'author', replyByReader: true }, { authorReads: true })).toBe(
      'Ваш ответ не снял возражение: Дина. Вы можете дополнить ответ до конца 11 марта.',
    )
    expect(refusedReply({ awaits: 'author', byReader: true })).toBe(
      'Ответ автора не снял ваше возражение. Автор может дополнить ответ до конца 11 марта.',
    )
    const open = standing({ awaits: 'author', replyUntil })
    expect(
      itemReason(item({ state: 'objection', standing: [open], authorReads: true }), 'voting'),
    ).toBe('Вы можете ответить до конца 11 марта.')
  })

  it('EARS-1027/1042: an author appointed later is not told that they wrote the earlier reply', () => {
    expect(refusedReply({ awaits: 'objector' }, { authorReads: true })).toBe(
      'Автор ответил ещё раз. Дина может снять возражение до конца 11 марта.',
    )
    expect(refusedReply({ awaits: 'author' }, { authorReads: true })).toBe(
      'Ответ автора не снял возражение: Дина. Вы можете дополнить ответ до конца 11 марта.',
    )
    // Whoever wrote it is addressed about it, also when somebody else is the author now.
    expect(refusedReply({ awaits: 'author', replyByReader: true })).toBe(
      'Ваш ответ не снял возражение: Дина. Автор может дополнить ответ до конца 11 марта.',
    )
    // Two objections, and only one of the replies is the reader's.
    const mixed = ['Дина', 'Егор'].map((objector, index) =>
      standing({
        status: 'rejected',
        awaits: 'objector',
        replied: true,
        replyUntil,
        objector,
        replyByReader: index === 0,
      }),
    )
    expect(
      itemReason(item({ state: 'objection', standing: mixed, authorReads: true }), 'answering'),
    ).toBe('Автор ответил ещё раз. Снять возражение до конца 11 марта могут: Дина, Егор.')
  })

  it('EARS-1028: a refused article waits for nobody once the deadline has passed', () => {
    const few = item({ state: 'no_majority', yes: 3 })
    expect(itemReason(few, 'answering')).toBe(
      'Не хватило голосов: 1. Срок голосования прошёл, ответы больше не меняются.',
    )
    const closed = item({ yes: 3, state: 'replied', standing: [standing({ status: 'replied' })] })
    expect(itemReason(closed, 'answering')).toBe(
      'Не хватило голосов: 1. Срок голосования прошёл, ответы больше не меняются.',
    )
  })

  it('EARS-1021: a withdrawn round has no result to explain', () => {
    expect(itemReason(item(), 'withdrawn')).toBe('Голосование отозвано, итога нет.')
  })
})

describe('the result in the history (spec 746 §C)', () => {
  const by = (cause: 'vote' | 'reply' | 'objection_withdrawn' | 'reply_rejected') => ({
    cause,
    person: 'Борис',
  })

  it('EARS-1031: a result by time names no person, only the round, its deadline and its stage', () => {
    const plain = { number: 1 as const, deadlineOn: '2027-03-08', answeringEndedAt: null }
    expect(resultWords({ ...plain, by: null })).toEqual({
      title: 'Итог по сроку',
      detail: 'Первое голосование, до конца 8 марта.',
    })
    const later = { ...plain, answeringEndedAt: new Date('2027-03-11T21:00:00Z') }
    expect(resultWords({ ...later, by: null }).detail).toBe(
      'Первое голосование, до конца 8 марта, ответы на возражения до конца 11 марта.',
    )
  })

  it('EARS-1031: a result by an act names the act', () => {
    const of = (cause: Parameters<typeof by>[0]) =>
      resultWords({
        number: 1,
        deadlineOn: '2027-03-08',
        answeringEndedAt: null,
        by: by(cause),
      })
    expect(of('vote')).toEqual({
      title: 'Итог после последнего голоса',
      detail: 'Первое голосование. Последний ответ: Борис.',
    })
    expect(of('objection_withdrawn').title).toBe('Итог после снятого возражения')
    expect(of('reply_rejected').title).toBe('Итог после отклонённого ответа')
    expect(of('reply').title).toBe('Итог после ответа автора')
  })

  it('EARS-1017/1021: what the author did with the round names its days', () => {
    const { detail } = roundActWords(2, { kind: 'opened', deadlineOn: '2027-03-08' })
    expect(detail).toBe('Повторный раунд, до конца 8 марта.')
    expect(
      roundActWords(1, { kind: 'deadline_moved', from: '2027-02-28', to: '2027-03-01' }),
    ).toEqual({ title: 'Срок перенесён', detail: 'Первое голосование: с 28 февраля на 1 марта.' })
    expect(roundActWords(1, { kind: 'withdrawn' }).title).toBe('Голосование отозвано')
  })

  it('EARS-1017: a moment at midnight belongs to the day that ends there', () => {
    expect(untilWords(DEADLINE)).toBe('до конца 8 марта')
    expect(untilWords(new Date('2026-12-31T21:00:00Z'))).toBe('до конца 31 декабря')
    expect(untilWords(new Date('2027-03-10T12:40:00Z'))).toBe('до 15:40 10 марта')
  })
})
