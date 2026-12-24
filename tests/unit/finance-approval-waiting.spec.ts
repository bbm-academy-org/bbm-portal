import { describe, expect, it } from 'vitest'

import { evaluateProposal, type VoteFacts } from '@/lib/finance/approval/result'
import { DEFAULT_APPROVAL_SETTINGS } from '@/lib/finance/approval/settings'
import {
  whatWaits,
  type Reader,
  type WaitingItem,
  type WaitingVote,
} from '@/lib/finance/approval/waiting'
import { tooFewLine, tooFewWords, waitLines } from '@/lib/finance/approval/words'

/** What an open vote waits for, and from whom (spec 746 EARS-1023, 1045, issue #790). Invented people. */
const NOW = new Date('2027-03-05T09:00:00Z')
const TERM = new Date('2027-03-08T21:00:00Z')
const PAST = new Date('2027-03-04T21:00:00Z')
const at = (hour: number) => new Date(Date.UTC(2027, 2, 2, hour))

const AUTHOR = 50
/** Voter 1 is member 11, and so on. */
const NAMES = ['Анна', 'Борис', 'Вера', 'Глеб', 'Дина']
const votersOf = (left: number[] = [], count = 5) =>
  NAMES.slice(0, count).map((name, index) => ({
    voterId: index + 1,
    memberId: index + 11,
    name,
    left: left.includes(index + 1),
  }))

type Answers = Partial<Record<number, 'yes' | 'yes_with_wish' | 'objection' | 'abstention'>>
/** The vote of voter N on line L has the id L * 10 + N and was given at N o'clock. */
const item = (lineId: number, answers: Answers, more: Partial<WaitingItem> = {}): WaitingItem => {
  const given = Object.entries(answers).map(([voterId, answer]) => ({
    voterId: Number(voterId),
    voteId: lineId * 10 + Number(voterId),
    answer: answer!,
  }))
  return {
    lineId,
    articleName: `Статья ${lineId}`,
    newAmount: false,
    status: 'open',
    termEndsAt: TERM,
    needed: 3,
    yes: given.filter(({ answer }) => answer.startsWith('yes')).length,
    answers: given,
    standing: given
      .filter(({ answer }) => answer === 'objection')
      .map(({ voterId, voteId }) => ({
        voterId,
        voteId,
        status: 'no_reply' as const,
        reconsiderUntil: null,
      })),
    ...more,
  }
}
const voteOf = (items: WaitingItem[], more: Partial<WaitingVote> = {}): WaitingVote => ({
  now: NOW,
  author: { memberId: AUTHOR, left: false },
  voters: votersOf(),
  items,
  votedAt: new Map(
    items.flatMap((one) => one.answers.map(({ voteId }) => [voteId, at(voteId % 10)])),
  ),
  repliedBy: new Map(),
  ...more,
})
const replied = (one: WaitingItem, until: Date): WaitingItem => ({
  ...one,
  standing: one.standing.map((objection) => ({
    ...objection,
    status: 'replied',
    reconsiderUntil: until,
  })),
})

const member = (memberId: number | null, isAdmin = false): Reader => ({ memberId, isAdmin })
const waitOf = (vote: WaitingVote, lineId = 1) => whatWaits(vote, member(null)).items.get(lineId)!
const turnsOf = (vote: WaitingVote, reader: Reader) =>
  whatWaits(vote, reader).turns.map(({ kind, articles }) => [kind, ...articles])
const names = (waiters: { name: string }[]) => waiters.map(({ name }) => name)

describe('whose word an open item waits for', () => {
  it('EARS-1045: the author, the missing votes, who has not answered and the term, all at once', () => {
    const wait = waitOf(voteOf([item(1, { 1: 'yes', 2: 'objection' })]))
    expect(names(wait.reply)).toEqual(['Борис'])
    expect(wait).toMatchObject({ reconsider: [], term: TERM, missing: 2 })
    expect(names(wait.silent)).toEqual(['Вера', 'Глеб', 'Дина'])
  })

  it('EARS-1045: the objector until the time to reconsider is over, and nobody after it', () => {
    const objected = item(1, { 1: 'yes', 2: 'objection', 3: 'yes', 4: 'yes' })
    const until = new Date('2027-03-06T10:00:00Z')
    const wait = waitOf(voteOf([replied(objected, until)]))
    expect(wait).toMatchObject({ reply: [], missing: 0, silent: [] })
    expect(wait.reconsider).toMatchObject([{ name: 'Борис', until }])
    const over = { ...objected.standing[0], status: 'answered' as const, reconsiderUntil: PAST }
    expect(waitOf(voteOf([{ ...objected, standing: [over] }]))).toMatchObject({
      reply: [],
      reconsider: [],
    })
  })

  it('EARS-1045: a term that is over is waited for no more, at its very end too', () => {
    expect(waitOf(voteOf([item(1, {}, { termEndsAt: PAST })])).term).toBeNull()
    expect(waitOf(voteOf([item(1, {}, { termEndsAt: NOW })])).term).toBeNull()
  })

  it('EARS-1045: a closed item waits for nobody', () => {
    const vote = voteOf([item(1, { 2: 'objection' }, { status: 'accepted' }), item(2, {})])
    expect([...whatWaits(vote, member(12)).items.keys()]).toEqual([2])
    expect(turnsOf(vote, member(AUTHOR))).toEqual([])
    expect(turnsOf(vote, member(12))).toEqual([['vote', 'Статья 2']])
  })
})

describe('voters who left', () => {
  const few = (answers: Answers, left: number[]) =>
    waitOf(voteOf([item(1, answers)], { voters: votersOf(left) })).tooFew
  const told = (items: WaitingItem[], left: number[]) => {
    const vote = voteOf(items, { voters: votersOf(left) })
    return tooFewWords(
      [...whatWaits(vote, member(null)).items].map(([lineId, wait]) => ({
        articleName: `Статья ${lineId}`,
        wait,
      })),
    )
  }

  it('EARS-1023: too few when the yes votes and the active voters without one are under the majority', () => {
    // Two yes and nobody else active, of five with three needed.
    expect(few({ 1: 'yes', 2: 'yes' }, [3, 4, 5])).toBe(true)
    expect(few({ 1: 'yes', 2: 'yes' }, [4, 5])).toBe(false)
  })

  it('EARS-1023: a yes of a voter who left counts', () => {
    expect(few({ 1: 'yes', 3: 'yes_with_wish' }, [3, 4, 5])).toBe(false)
  })

  it('EARS-1023: an active voter who objects or abstains may still say yes', () => {
    expect(few({ 1: 'objection', 2: 'abstention' }, [4, 5])).toBe(false)
    expect(few({ 1: 'objection', 2: 'abstention' }, [3, 4, 5])).toBe(true)
  })

  it('EARS-1023: it is said once for all the articles, with who left and the way out', () => {
    const said = told([item(1, {}), item(2, {})], [3, 4, 5])!
    expect(said.title).toBe('Голосов действующих участников не хватит: «Статья 1», «Статья 2»')
    expect(said.detail).toMatch(/только если .*Вера, Глеб, Дина.*отменить голосование.*новое/)
    expect(tooFewWords([])).toBeNull()
  })

  it('EARS-1023: whoever left and has said yes is not among those who could still bring it through', () => {
    // Анна said yes and left: 1 + 1 active of the 3 needed.
    const said = told([item(1, { 1: 'yes', 2: 'objection' })], [1, 2, 3, 4])!
    expect(said.detail).toContain('тех, кто больше не участник: Борис, Вера, Глеб. Другой выход')
    expect(said.detail).not.toContain('Анна')
  })

  it('EARS-1023: articles that wait for different people each name their own', () => {
    const two = [item(1, { 3: 'yes' }), item(2, { 4: 'yes_with_wish' }), item(3, { 3: 'yes' })]
    expect(told(two, [2, 3, 4, 5])!.detail).toBe(
      'Эти статьи пройдут, только если «за» проголосует кто-то из тех, кто больше не участник. ' +
        '«Статья 1», «Статья 3»: Борис, Глеб, Дина. «Статья 2»: Борис, Вера, Дина. ' +
        'Другой выход — отменить голосование и открыть новое: список голосующих составят заново.',
    )
  })

  it('EARS-1023: by the count itself somebody who left can always still say yes then', () => {
    const answers = [undefined, 'yes', 'objection'] as const
    let short = 0
    for (let count = 2; count <= 5; count += 1) {
      for (let code = 0; code < 6 ** count; code += 1) {
        const states = Array.from({ length: count }, (_, at) => Math.floor(code / 6 ** at) % 6)
        const given = Object.fromEntries(
          states.flatMap((state, at) => {
            const answer = answers[state % 3]
            return answer === undefined ? [] : [[at + 1, answer]]
          }),
        )
        const left = states.flatMap((state, at) => (state >= 3 ? [at + 1] : []))
        const wait = waitOf(
          voteOf([item(1, given, { needed: Math.floor(count / 2) + 1 })], {
            voters: votersOf(left, count),
          }),
        )
        if (wait.tooFew) {
          short += 1
          expect(wait.goneMayAgree.length).toBeGreaterThan(0)
        }
      }
    }
    expect(short).toBeGreaterThan(0)
  })

  it('EARS-1023: the list says how many of the open articles it holds for', () => {
    const line = (items: WaitingItem[], left: number[]) =>
      tooFewLine([
        ...whatWaits(voteOf(items, { voters: votersOf(left) }), member(null)).items.values(),
      ])
    const passing = item(3, { 1: 'yes', 2: 'yes', 3: 'yes' })
    const FEW = 'Голосов действующих участников не хватит'
    expect(line([item(1, {}), item(2, {})], [3, 4, 5])).toBe(FEW)
    expect(line([item(1, {}), passing], [3, 4, 5])).toBe(`${FEW}: одна статья из 2`)
    expect(line([item(1, {}), item(2, {}), passing], [3, 4, 5])).toBe(`${FEW}: 2 статьи из 3`)
    expect(line([passing], [3, 4, 5])).toBeNull()
  })
})

describe('what waits for the reader', () => {
  it('EARS-1045: a voter: an article without their answer, until its term', () => {
    const vote = voteOf([
      item(1, { 1: 'yes' }),
      item(2, {}, { newAmount: true, termEndsAt: new Date('2027-03-10T21:00:00Z') }),
      item(3, {}),
    ])
    const [turn, ...rest] = whatWaits(vote, member(11)).turns
    expect(turn).toEqual({
      kind: 'vote',
      lineIds: [2, 3],
      articles: ['Статья 2', 'Статья 3'],
      voteIds: [],
      until: TERM,
      untilLast: new Date('2027-03-10T21:00:00Z'),
      over: 0,
      newAmounts: 1,
    })
    expect(rest).toEqual([])
    // Whoever is not on the list, and whoever the registry does not know, has no vote.
    expect(turnsOf(vote, member(99))).toEqual([])
    expect(turnsOf(vote, member(null))).toEqual([])
  })

  it('EARS-1045: an objector: a reply to their objection, with the time left', () => {
    const until = new Date('2027-03-06T10:00:00Z')
    const vote = voteOf([replied(item(1, { 2: 'objection' }), until)])
    expect(whatWaits(vote, member(12)).turns).toMatchObject([
      { kind: 'reconsider', voteIds: [12], until },
    ])
    expect(turnsOf(voteOf([item(1, { 2: 'objection' })]), member(12))).toEqual([])
  })

  it('EARS-1045: a voter who said yes: an objection raised since, and none raised before', () => {
    const vote = voteOf([item(1, { 1: 'yes', 2: 'objection', 3: 'yes_with_wish' })])
    expect(whatWaits(vote, member(11)).turns).toMatchObject([
      { kind: 'objection_since', voteIds: [12] },
    ])
    expect(turnsOf(vote, member(13))).toEqual([])
    const lifted = { ...vote, items: [{ ...vote.items[0], standing: [] }] }
    expect(turnsOf(lifted, member(11))).toEqual([])
  })

  it('EARS-1045: an objection the reader owes a reply to, or gave one, is no news to them', () => {
    // Voter 1 said yes first and is the author; voters 2 and 3 object after that.
    const author = { memberId: 11, left: false }
    const owed = item(1, { 1: 'yes', 2: 'objection' })
    const answered = replied(item(2, { 1: 'yes', 3: 'objection' }), TERM)
    const vote = voteOf([owed, answered], { author, repliedBy: new Map([[23, [11]]]) })
    expect(turnsOf(vote, member(11))).toEqual([['reply', 'Статья 1']])
    // A reply of the author before them is still news.
    const before = { ...vote, repliedBy: new Map([[23, [AUTHOR]]]) }
    expect(turnsOf(before, member(11))).toEqual([
      ['reply', 'Статья 1'],
      ['objection_since', 'Статья 2'],
    ])
    // To another voter who said yes first both are news.
    const other = { ...vote, author: { memberId: AUTHOR, left: false }, repliedBy: new Map() }
    expect(turnsOf(other, member(11))).toEqual([['objection_since', 'Статья 1', 'Статья 2']])
  })

  it('EARS-1045: the author: an objection without a reply, and no majority once the term is over', () => {
    const vote = voteOf([
      item(1, { 2: 'objection' }),
      item(2, { 1: 'yes' }, { termEndsAt: PAST }),
      item(3, { 1: 'yes', 2: 'yes', 3: 'yes' }, { termEndsAt: PAST }),
    ])
    expect(turnsOf(vote, member(AUTHOR))).toEqual([
      ['reply', 'Статья 1'],
      ['no_majority', 'Статья 2'],
    ])
    expect(turnsOf(vote, member(99, true))).toEqual([])
  })

  it('EARS-1045: an administrator: an open vote whose author left', () => {
    const vote = voteOf([item(1, {})], { author: { memberId: AUTHOR, left: true } })
    expect(turnsOf(vote, member(null, true))).toEqual([['author_left', 'Статья 1']])
    expect(turnsOf(vote, member(99))).toEqual([])
  })
})

describe('the same in short, for the list', () => {
  const lines = (vote: WaitingVote) =>
    waitLines([...whatWaits(vote, member(null)).items.values()], {
      name: 'Игорь',
      left: false,
    }).map(({ who, what }) => (who === null ? what : `${who}: ${what}`))

  it('EARS-1045: everybody it waits for is named once, whoever left apart from the rest', () => {
    const one = item(1, { 1: 'yes', 2: 'objection' })
    expect(
      lines(voteOf([one, item(2, { 1: 'yes', 2: 'yes' })], { voters: votersOf([3]) })),
    ).toEqual([
      'Игорь: ответ на возражение',
      'Глеб, Дина: нет ответа',
      'Вера: нет ответа, больше не участник',
      'Не хватает голосов: от 1 до 2 на статью',
      'Срок: до конца 8 марта',
    ])
  })

  it('EARS-1045: articles that lack the same number of votes say it once for each', () => {
    const same = voteOf([item(1, { 1: 'yes' }), item(2, { 2: 'yes' })], {
      voters: votersOf([4, 5]),
    })
    expect(lines(same)).toContain('Не хватает голосов: 2 на каждую статью')
    expect(lines(same)).toContain('Глеб, Дина: нет ответа, больше не участники')
  })

  it('EARS-1045: where only some of the open articles lack votes it says how many of them do', () => {
    const passing = (lineId: number) => item(lineId, { 1: 'yes', 2: 'yes', 3: 'yes' })
    const lacking = (lineId: number, yes = 1) =>
      item(lineId, yes === 1 ? { 1: 'yes' } : { 1: 'yes', 2: 'yes' })
    const said = (items: WaitingItem[]) =>
      lines(voteOf(items)).find((line) => line.startsWith('Не хватает голосов'))
    expect(said([lacking(1), passing(2), passing(3), passing(4)])).toBe(
      'Не хватает голосов: 2 в одной статье из 4',
    )
    expect(said([lacking(1), lacking(2), lacking(3), passing(4)])).toBe(
      'Не хватает голосов: по 2 в 3 статьях из 4',
    )
    expect(said([lacking(1), lacking(2, 2), passing(3)])).toBe(
      'Не хватает голосов: от 1 до 2 в 2 статьях из 3',
    )
    const many = Array.from({ length: 21 }, (_, index) => lacking(index + 1))
    expect(said([...many, passing(22)])).toBe('Не хватает голосов: по 2 в 21 статье из 22')
  })

  it('EARS-1045: what is about nobody has no name to lead it', () => {
    const waits = [...whatWaits(voteOf([item(1, {})]), member(null)).items.values()]
    const said = waitLines(waits, { name: 'Игорь', left: false })
    expect(said.map(({ who }) => who === null)).toEqual([false, true, true])
  })

  it('EARS-1045: the time to reconsider, and only the term when nothing else is missing', () => {
    const until = new Date('2027-03-06T10:00:00Z')
    const objected = item(1, { 1: 'yes', 2: 'objection', 3: 'yes', 4: 'yes' })
    expect(lines(voteOf([replied(objected, until)]))).toEqual([
      'Борис: время подумать над ответом, до 13:00 6 марта',
      'Срок: до конца 8 марта',
    ])
  })

  it('EARS-1045: a long list of people is cut to three names and a count', () => {
    const people = (count: number) => ({
      voters: Array.from({ length: count }, (_, index) => ({
        voterId: index + 1,
        memberId: index + 11,
        name: `Имя ${index + 1}`,
        left: false,
      })),
    })
    expect(lines(voteOf([item(1, {})], people(4)))[0]).toBe(
      'Имя 1, Имя 2, Имя 3, Имя 4: нет ответа',
    )
    expect(lines(voteOf([item(1, {})], people(9)))[0]).toBe(
      'Имя 1, Имя 2, Имя 3 и ещё 6: нет ответа',
    )
  })

  it('EARS-1045: after the term without a majority it says so', () => {
    expect(lines(voteOf([item(1, { 1: 'yes', 2: 'abstention' }, { termEndsAt: PAST })]))).toEqual([
      'Вера, Глеб, Дина: нет ответа',
      'Не хватает голосов: 2',
      'Срок закончился, большинства нет',
    ])
  })

  /** Анна alone said yes, so every article lacks two, unless it has its majority. */
  const ending = (lineId: number, termEndsAt: Date, answers: Answers = { 1: 'yes' }) =>
    item(lineId, answers, { termEndsAt })
  const MAJORITY: Answers = { 1: 'yes', 2: 'yes', 3: 'yes' }
  const OBJECTED: Answers = { ...MAJORITY, 4: 'objection' }
  const ON_12 = new Date('2027-03-12T21:00:00Z')
  const ON_15 = new Date('2027-03-15T21:00:00Z')
  const OVER = 'Срок закончился, большинства нет'
  const terms = (...items: WaitingItem[]) =>
    lines(voteOf(items)).filter((line) => line.startsWith('Срок'))

  it('EARS-1045: one term for all the articles is named once', () => {
    expect(terms(ending(1, TERM), ending(2, TERM, MAJORITY))).toEqual(['Срок: до конца 8 марта'])
  })

  it('EARS-1022/1045: of two terms that run the first is named, and how many articles have the later one', () => {
    const first = [ending(1, TERM), ending(2, TERM)]
    expect(terms(ending(3, ON_12), ...first)).toEqual([
      'Срок: до конца 8 марта, у одной статьи из 3 до конца 12 марта',
    ])
    expect(terms(ending(3, ON_12), ending(4, ON_12, MAJORITY), ...first)).toEqual([
      'Срок: до конца 8 марта, у 2 статей из 4 до конца 12 марта',
    ])
    // The same moment «Ждёт вас» gives whoever has not answered.
    const { turns } = whatWaits(voteOf([ending(3, ON_12), ...first]), member(12))
    expect(turns).toMatchObject([{ kind: 'vote', until: TERM, untilLast: ON_12, over: 0 }])
  })

  it('EARS-1045: of more terms than two the nearest and the last are named', () => {
    expect(terms(ending(1, ON_12), ending(2, ON_15), ending(3, TERM))).toEqual([
      'Срок: ближайший до конца 8 марта, последний до конца 15 марта',
    ])
  })

  it('EARS-1045: one term over and another running are both told', () => {
    expect(terms(ending(1, PAST), ending(2, ON_12))).toEqual([
      `${OVER}: одна статья из 2`,
      'Срок ещё идёт у одной статьи из 2: до конца 12 марта',
    ])
    expect(terms(ending(1, PAST), ending(2, PAST), ending(3, ON_12), ending(4, ON_15))).toEqual([
      `${OVER}: 2 статьи из 4`,
      'Срок ещё идёт у 2 статей из 4: ближайший до конца 12 марта, последний до конца 15 марта',
    ])
  })

  it('EARS-1045: an article past its term with a majority is not among those without one', () => {
    expect(terms(ending(1, PAST), ending(2, PAST, OBJECTED))).toEqual([`${OVER}: одна статья из 2`])
    expect(terms(ending(1, PAST, OBJECTED), ending(2, ON_12))).toEqual([
      'Срок ещё идёт у одной статьи из 2: до конца 12 марта',
    ])
    expect(terms(ending(1, PAST, OBJECTED))).toEqual([])
  })

  it('EARS-1045: all the terms over, however different they were', () => {
    const earlier = new Date('2027-03-02T21:00:00Z')
    expect(terms(ending(1, PAST), ending(2, earlier))).toEqual([OVER])
  })

  const SIXTH = new Date('2027-03-06T10:00:00Z')
  const SEVENTH = new Date('2027-03-07T10:00:00Z')
  /** Each named voter objects and got a reply; their time to reconsider ends then. */
  const thinking = (lineId: number, until: Partial<Record<number, Date>>) => {
    const objected = item(
      lineId,
      Object.fromEntries(Object.keys(until).map((voterId) => [voterId, 'objection' as const])),
    )
    return {
      ...objected,
      standing: objected.standing.map((objection) => ({
        ...objection,
        status: 'replied' as const,
        reconsiderUntil: until[objection.voterId]!,
      })),
    }
  }
  const times = (...items: WaitingItem[]) =>
    lines(voteOf(items)).filter((line) => line.includes('время подумать'))

  it('EARS-1045: two objectors have each their own time to reconsider', () => {
    expect(times(thinking(1, { 3: SEVENTH, 2: SIXTH }))).toEqual([
      'Борис: время подумать над ответом, до 13:00 6 марта',
      'Вера: время подумать над ответом, до 13:00 7 марта',
    ])
    expect(times(thinking(1, { 3: SEVENTH }), thinking(2, { 2: SIXTH }))).toHaveLength(2)
    expect(times(thinking(1, { 3: SIXTH, 2: SIXTH }))).toEqual([
      'Борис, Вера: время подумать над ответом, до 13:00 6 марта',
    ])
  })

  it('EARS-1045: more times than two are told by the nearest and the last', () => {
    expect(times(thinking(1, { 2: SEVENTH, 3: SIXTH, 4: TERM }))).toEqual([
      'Вера, Борис, Глеб: время подумать над ответом, ближайшее до 13:00 6 марта, ' +
        'последнее до конца 8 марта',
    ])
  })

  it('EARS-1045: whoever runs out of time first is named first, with a later time of their own too', () => {
    const [EIGHTH, NINTH] = [8, 9].map((day) => new Date(Date.UTC(2027, 2, day, 10)))
    expect(
      times(
        thinking(1, { 1: SEVENTH, 3: SEVENTH, 4: EIGHTH, 5: SIXTH }),
        thinking(2, { 5: NINTH }),
      ),
    ).toEqual([
      'Дина, Анна, Вера, Глеб: время подумать над ответом, ближайшее до 13:00 6 марта, ' +
        'последнее до 13:00 9 марта',
    ])
    const voters = [...votersOf(), { voterId: 6, memberId: 16, name: 'Егор', left: false }]
    const five = [
      thinking(1, { 1: SEVENTH, 2: SEVENTH, 3: SEVENTH, 4: EIGHTH, 6: SIXTH }),
      thinking(2, { 6: NINTH }),
    ]
    expect(lines(voteOf(five, { voters }))).toContain(
      'Егор, Анна, Борис и ещё 2: время подумать над ответом, ближайшее до 13:00 6 марта, ' +
        'последнее до 13:00 9 марта',
    )
  })

  it('EARS-1045: one objector with two times has both', () => {
    expect(times(thinking(1, { 2: SEVENTH }), thinking(2, { 2: SIXTH }))).toEqual([
      'Борис: время подумать над ответом, ближайшее до 13:00 6 марта, последнее до 13:00 7 марта',
    ])
    const { turns } = whatWaits(
      voteOf([thinking(1, { 2: SEVENTH }), thinking(2, { 2: SIXTH })]),
      member(12),
    )
    expect(turns[0]).toMatchObject({ kind: 'reconsider', until: SIXTH, untilLast: SEVENTH })
  })

  it('EARS-1045: whoever answered some of the articles is not told to have answered none', () => {
    const said = lines(voteOf([item(1, { 1: 'yes', 2: 'yes' }), item(2, { 1: 'yes' })]))
    expect(said).toContain('Вера, Глеб, Дина: нет ответа')
    expect(said).toContain('Борис: нет ответа по части статей')
    const gone = voteOf([item(1, { 1: 'yes', 2: 'yes' }), item(2, { 1: 'yes' })], {
      voters: votersOf([2, 5]),
    })
    expect(lines(gone)).toContain('Дина: нет ответа, больше не участник')
    expect(lines(gone)).toContain('Борис: нет ответа по части статей, больше не участник')
  })

  describe('with an article that has its majority while another still lacks votes', () => {
    const NONE = 'нет ответа'
    const PART = 'нет ответа по части статей'
    const unanswered = (vote: WaitingVote) =>
      lines(vote).filter((line) => line.includes('нет ответа'))
    /** What the entry of voter N in «Ждёт вас» asks to answer. */
    const asked = (vote: WaitingVote, voterId: number) =>
      whatWaits(vote, member(voterId + 10)).turns.find(({ kind }) => kind === 'vote')?.articles
    /** Whom the board names as silent on the article. */
    const silentOn = (vote: WaitingVote, lineId: number) => names(waitOf(vote, lineId).silent)

    it('EARS-1045: whoever is silent on every article has no answer at all', () => {
      const vote = voteOf([
        item(1, { 1: 'yes', 2: 'yes', 4: 'yes', 5: 'yes' }),
        item(2, { 1: 'yes', 2: 'yes', 4: 'abstention', 5: 'abstention' }),
      ])
      expect(unanswered(vote)).toEqual([`Вера: ${NONE}`])
      expect(asked(vote, 3)).toEqual(['Статья 1', 'Статья 2'])
      expect(silentOn(vote, 2)).toEqual(['Вера'])
    })

    it('EARS-1045: whoever answered only the article with the majority is awaited on a part', () => {
      const vote = voteOf([item(1, MAJORITY), item(2, { 1: 'yes' })])
      expect(unanswered(vote)).toEqual([`Глеб, Дина: ${NONE}`, `Борис, Вера: ${PART}`])
      expect(asked(vote, 2)).toEqual(['Статья 2'])
      expect(asked(vote, 4)).toEqual(['Статья 1', 'Статья 2'])
      expect(silentOn(vote, 2)).toEqual(['Борис', 'Вера', 'Глеб', 'Дина'])
    })

    it('EARS-1045: so is whoever answered one of the articles that lack votes and not the other', () => {
      const vote = voteOf([
        item(1, { 1: 'yes', 2: 'yes', 3: 'yes' }),
        item(2, { 1: 'yes', 4: 'objection' }),
        item(3, { 1: 'yes' }),
      ])
      expect(unanswered(vote)).toEqual([`Дина: ${NONE}`, `Борис, Вера, Глеб: ${PART}`])
      expect(asked(vote, 4)).toEqual(['Статья 1', 'Статья 3'])
      expect(asked(vote, 5)).toEqual(['Статья 1', 'Статья 2', 'Статья 3'])
      expect(silentOn(vote, 2)).toEqual(['Борис', 'Вера', 'Дина'])
      expect(silentOn(vote, 3)).toEqual(['Борис', 'Вера', 'Глеб', 'Дина'])
    })

    it('EARS-1023/1045: the same holds for whoever left', () => {
      const vote = voteOf([item(1, MAJORITY), item(2, { 1: 'yes', 4: 'yes' })], {
        voters: votersOf([2, 5]),
      })
      expect(unanswered(vote)).toEqual([
        `Вера: ${PART}`,
        `Дина: ${NONE}, больше не участник`,
        `Борис: ${PART}, больше не участник`,
      ])
      expect(asked(vote, 2)).toEqual(['Статья 2'])
      expect(asked(vote, 5)).toEqual(['Статья 1', 'Статья 2'])
      expect(silentOn(vote, 2)).toEqual(['Борис', 'Вера', 'Дина'])
    })

    it('EARS-1022/1045: an answer to a former amount is no answer', () => {
      const yes = (id: number, voterId: number): VoteFacts => ({
        id,
        voterId,
        answer: 'yes',
        votedAt: at(voterId),
        replies: [],
        liftings: [],
      })
      const version = (lineId: number, votes: VoteFacts[], number = 1) => ({
        lineId,
        version: number,
        amount: 100n,
        putAt: number === 1 ? at(0) : at(12),
        termEndsOn: '2027-03-08',
        votes,
      })
      // Борис answered the first article alone, and then its amount changed.
      const { items } = evaluateProposal(
        {
          kind: 'initial',
          total: 200n,
          lastDay: '2027-12-31',
          settings: DEFAULT_APPROVAL_SETTINGS,
          voterIds: [1, 2, 3, 4, 5],
          round: {
            id: 1,
            openedAt: at(0),
            withdrawnAt: null,
            items: [
              { key: 'one', versions: [version(1, [yes(1, 1), yes(2, 2)]), version(2, [], 2)] },
              { key: 'two', versions: [version(3, [yes(3, 1), yes(4, 3), yes(5, 4)])] },
            ],
          },
        },
        NOW,
      )
      const vote = voteOf(
        items.map((one) => ({
          ...one,
          lineId: one.lineId!,
          articleName: `Статья ${one.key}`,
          newAmount: one.version > 1,
        })),
      )
      expect(unanswered(vote)).toEqual([`Борис, Дина: ${NONE}`, `Анна, Вера, Глеб: ${PART}`])
      expect(asked(vote, 2)).toEqual(['Статья one', 'Статья two'])
      expect(asked(vote, 1)).toEqual(['Статья one'])
      expect(silentOn(vote, 2)).toEqual(NAMES)
    })
  })
})
