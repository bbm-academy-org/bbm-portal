// @vitest-environment node
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appointBudgetAuthor,
  castBudgetVotes,
  checkBudgetVotes,
  checkObjectionLift,
  checkReplyRejection,
  createProject,
  DEFAULT_APPROVAL_SETTINGS,
  FinanceAccessRefusal,
  FinanceRoundEndingRefusal,
  getBudgetBoard,
  liftObjection,
  moveRoundDeadline,
  rejectReply,
  withdrawBudgetRound,
  type BudgetRoundView,
  type FinanceActor,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeBudgetVote } from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { member } from '@/lib/platform/db/schema/member/member'

import { ADMIN, fixtureWrite, fundProjectId } from './finance-helpers'
import {
  after,
  ANNA,
  answerOf,
  assign,
  AUTHOR,
  BORIS,
  clockAt,
  DEADLINE,
  design,
  DINA,
  drafted,
  expectAccessRefusal,
  expectRefusal,
  GLEB,
  HOUR,
  ids,
  MINUTE,
  objected,
  objection,
  open,
  openedOne,
  openedTwo,
  OPENED,
  refusalOf,
  reply,
  saveSettings,
  seedVote,
  servers,
  VERA,
  vote,
  YES,
} from './finance-vote-fixture'

/**
 * What the board of a vote reads, and answering a whole budget at once — spec 746 §B,
 * §C, §E (issue #769), against the really migrated database. Invented people and figures.
 */
const db = getPlatformDb()

beforeEach(seedVote)
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
afterAll(async () => {
  await saveSettings(DEFAULT_APPROVAL_SETTINGS)
  await closePlatformDb()
})

const boardOf = async (actor: FinanceActor, budgetId: number) =>
  (await getBudgetBoard(actor, budgetId))!

const answers = (round: BudgetRoundView, who: 'anna' | 'boris') =>
  round.items.map((_, item) => {
    const { answer, comment } = answerOf(round, who, item)
    return comment === null ? answer : `${answer}: ${comment}`
  })

describe('answering the whole budget (spec 746 §B)', () => {
  it('EARS-1019: «Согласен со всем бюджетом» is one act on every item', async () => {
    const round = await openedTwo()
    const voted = await castBudgetVotes(ANNA, round.id, { whole: { answer: 'yes' } })
    expect(answers(voted, 'anna')).toEqual(['yes', 'yes'])
    const moments = voted.items.map(({ votes }) => votes[0].votedAt.getTime())
    expect(new Set(moments).size).toBe(1)
  })

  it('EARS-1019: the same with exceptions: the named articles have their own answer', async () => {
    const round = await openedTwo()
    const exception = { lineId: round.items[1].lineId, answer: 'objection' as const }
    const ballot = { whole: { answer: 'yes' as const }, answers: [exception] }
    // EARS-1018: without a reason the objection is refused, and so is all the rest.
    await expectRefusal(castBudgetVotes(ANNA, round.id, ballot), /причин/, /EARS-1018/)
    expect(await db.$count(financeBudgetVote)).toBe(0)
    const voted = await castBudgetVotes(ANNA, round.id, {
      ...ballot,
      answers: [{ ...exception, comment: 'дорого' }],
    })
    expect(answers(voted, 'anna')).toEqual(['yes', 'objection: дорого'])
  })

  it('EARS-1019: «Возражаю против бюджета целиком» records the same objection on every item', async () => {
    const round = await openedTwo()
    const whole = { answer: 'objection' as const, comment: 'не тот период' }
    const voted = await castBudgetVotes(ANNA, round.id, { whole })
    expect(answers(voted, 'anna')).toEqual(['objection: не тот период', 'objection: не тот период'])
    await expectRefusal(
      castBudgetVotes(BORIS, round.id, { whole: { answer: 'objection' } }),
      /причин/,
    )
  })

  it('EARS-1019: an objection to the whole budget has no exceptions, and an abstention no whole', async () => {
    const round = await openedTwo()
    const exception = { lineId: round.items[0].lineId, answer: 'yes' as const }
    await expectRefusal(
      castBudgetVotes(ANNA, round.id, {
        whole: { answer: 'objection', comment: 'дорого' },
        answers: [exception],
      }),
      /каждую/,
      /EARS-1019/,
    )
    const abstention = { whole: { answer: 'abstention' } } as never
    await expectRefusal(castBudgetVotes(ANNA, round.id, abstention), /EARS-1019/)
  })
})

describe('the answer that ends the round (spec 746 §C)', () => {
  /** Anna and Vera have said yes; Boris's answer is the last one waited for. */
  async function oneLeft() {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(VERA, round, YES, YES)
    return round
  }
  const agree = { whole: { answer: 'yes' as const } }

  it('EARS-1029: the voter is told before confirming, and nothing is written by the question', async () => {
    const round = await openedTwo()
    expect(await checkBudgetVotes(BORIS, round.id, agree)).toEqual({
      endsRound: false,
      message: null,
      replaces: [],
    })
    await vote(ANNA, round, YES, YES)
    await vote(VERA, round, YES, YES)
    const told = await checkBudgetVotes(BORIS, round.id, agree)
    expect(told).toMatchObject({ endsRound: true, message: expect.stringMatching(/EARS-1029/) })
    // An objection, or an answer to one article only, leaves the round running.
    const against = { whole: { answer: 'objection' as const, comment: 'дорого' } }
    expect((await checkBudgetVotes(BORIS, round.id, against)).endsRound).toBe(false)
    const one = { answers: [{ lineId: round.items[0].lineId, answer: 'yes' as const }] }
    expect((await checkBudgetVotes(BORIS, round.id, one)).endsRound).toBe(false)
    expect(await db.$count(financeBudgetVote)).toBe(4)
  })

  it('EARS-1029: a vote that would end it is refused until the voter has confirmed that', async () => {
    const round = await oneLeft()
    const refusal = await refusalOf(castBudgetVotes(BORIS, round.id, agree))
    expect(refusal).toBeInstanceOf(FinanceRoundEndingRefusal)
    expect(refusal.message).toMatch(/голосование закончится.*EARS-1029/)
    expect(await db.$count(financeBudgetVote)).toBe(4)
    const ended = await castBudgetVotes(BORIS, round.id, { ...agree, endingAccepted: true })
    expect(ended).toMatchObject({ stage: 'finished', finishedBy: { cause: 'act', act: 'vote' } })
  })

  it('EARS-1029: it holds when another vote came between the question and the answer', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    expect((await checkBudgetVotes(BORIS, round.id, agree)).endsRound).toBe(false)
    await vote(VERA, round, YES, YES)
    await expect(castBudgetVotes(BORIS, round.id, agree)).rejects.toThrow(FinanceRoundEndingRefusal)
  })

  it('EARS-1029: lifting the last objection is told and confirmed the same way', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(BORIS, round, YES, YES)
    const read = await vote(VERA, round, objection('дорого'), objection('зачем'))
    const [first, second] = [0, 1].map((item) => answerOf(read, 'vera', item).id)
    await expect(checkObjectionLift(ANNA, first)).rejects.toThrow(/EARS-1027/)
    expect(await checkObjectionLift(VERA, second)).toEqual({ endsRound: false, message: null })
    // Between that question and the act the other objection is lifted.
    await liftObjection(VERA, first)
    const refusal = await refusalOf(liftObjection(VERA, second))
    expect(refusal).toBeInstanceOf(FinanceRoundEndingRefusal)
    expect(refusal.message).toMatch(/^Возражение ещё не снято.*EARS-1029/)
    expect(await checkObjectionLift(VERA, second)).toMatchObject({ endsRound: true })
    expect(answerOf((await boardOf(VERA, round.budgetId)).round!, 'vera', 1).reactions).toEqual([])
    const ended = await liftObjection(VERA, second, { endingAccepted: true })
    expect(ended).toMatchObject({ stage: 'finished', finishedBy: { act: 'reaction' } })
  })

  it('EARS-1029: a rejected reply that ends it is told and confirmed the same way', async () => {
    const round = await objected()
    clockAt(after(DEADLINE, 48 * HOUR))
    const [{ id: replyId }] = answerOf(await reply(round), 'anna').replies
    // A minute before the author's time is over the vote would still go on.
    clockAt(after(DEADLINE, 72 * HOUR - 2 * MINUTE))
    expect(await checkReplyRejection(ANNA, replyId)).toEqual({ endsRound: false, message: null })
    await expect(checkReplyRejection(BORIS, replyId)).rejects.toThrow(/EARS-1027/)
    // Between that question and the act the time runs out.
    clockAt(after(DEADLINE, 73 * HOUR))
    const refusal = await refusalOf(rejectReply(ANNA, replyId))
    expect(refusal).toBeInstanceOf(FinanceRoundEndingRefusal)
    expect(refusal.message).toMatch(/^Отметка ещё не записана.*EARS-1029/)
    expect(await checkReplyRejection(ANNA, replyId)).toMatchObject({ endsRound: true })
    expect(answerOf((await boardOf(ANNA, round.budgetId)).round!, 'anna').reactions).toEqual([])
    const ended = await rejectReply(ANNA, replyId, { endingAccepted: true })
    expect(ended).toMatchObject({ stage: 'finished', finishedBy: { act: 'reaction' } })
    expect(ended.items[0]).toMatchObject({ accepted: false })
  })

  it('EARS-1019: the voter is told which earlier answers one to the whole budget replaces', async () => {
    const round = await openedTwo()
    const [first, second] = round.items
    await vote(BORIS, round, { answer: 'yes_with_wish', comment: 'дешевле' }, objection('дорого'))
    const wished = { lineId: first.lineId, articleName: 'Серверы', answer: 'yes_with_wish' }
    const objectedTo = { lineId: second.lineId, articleName: 'Дизайн', answer: 'objection' }
    const replacedBy = async (ballot: object) =>
      (await checkBudgetVotes(BORIS, round.id, ballot)).replaces
    expect(await replacedBy(agree)).toEqual([wished, objectedTo])
    // An article answered separately, or in the same words again, is not among them.
    const exception = { lineId: second.lineId, answer: 'abstention' }
    expect(await replacedBy({ ...agree, answers: [exception] })).toEqual([wished])
    const against = { whole: { answer: 'objection', comment: 'дорого' } }
    expect(await replacedBy(against)).toEqual([wished])
    // Nobody else's answers count as the voter's own.
    expect((await checkBudgetVotes(ANNA, round.id, agree)).replaces).toEqual([])
  })

  it('EARS-1043: the question is refused to whoever has no vote, and after the deadline', async () => {
    const round = await openedTwo()
    await expectAccessRefusal(checkBudgetVotes(DINA, round.id, agree), /EARS-1043/)
    clockAt(DEADLINE)
    await expectRefusal(checkBudgetVotes(BORIS, round.id, agree), /EARS-10(20|28)/)
  })
})

describe('the board in one read (spec 746 §E)', () => {
  it('EARS-1043: a draft shows who would vote, today’s settings, and who may open it', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { total: 150n })
    const board = await boardOf(AUTHOR, budget.id)
    expect(board).toMatchObject({
      budget: { id: budget.id, state: 'draft' },
      money: null,
      round: null,
      history: [],
      settings: DEFAULT_APPROVAL_SETTINGS,
      earlierSettings: [],
      preview: { needed: 2, voters: [{ name: 'Анна' }, { name: 'Борис' }, { name: 'Вера' }] },
      rights: { editDraft: true, openRound: false, vote: false },
    })
    expect(board.preview!.obstacles).toEqual([
      {
        short: 'Не распределено 0,50 RUB',
        text: expect.stringMatching(/^Не распределено .*«Резерв».*EARS-1015/),
      },
    ])
    const ready = await drafted([{ categoryId: servers, amount: 100n }], {
      startsOn: '2028-01-01',
      endsOn: '2028-12-31',
    })
    expect((await boardOf(AUTHOR, ready.id)).rights.openRound).toBe(true)
    for (const actor of [ANNA, ADMIN, DINA]) {
      expect((await boardOf(actor, ready.id)).rights).toMatchObject({
        editDraft: false,
        openRound: false,
        appointAuthor: actor === ADMIN,
      })
    }
  })

  it('EARS-1031: the whole answer is of one moment, however long the read takes', async () => {
    const { budgetId } = await openedOne()
    const RealDate = Date
    let clock = DEADLINE.getTime() - HOUR
    // Every look at the clock finds it half an hour on, so the deadline passes meanwhile.
    vi.stubGlobal(
      'Date',
      class extends RealDate {
        constructor(...given: [] | [string | number | Date]) {
          if (given.length === 0) super((clock += HOUR / 2))
          else super(given[0])
        }
      },
    )
    const board = await boardOf(DINA, budgetId)
    expect(board.asOf.getTime()).toBeLessThan(DEADLINE.getTime())
    expect(board).toMatchObject({
      budget: { state: 'in_approval' },
      money: { inVote: 100n },
      round: { stage: 'voting' },
      history: [{ kind: 'opened' }],
    })
  })

  it('EARS-1041: a vote shows its money, its list and the spending of its articles', async () => {
    const { budgetId } = await openedTwo()
    const board = await boardOf(DINA, budgetId)
    expect(board.preview).toBeNull()
    expect(board.money).toEqual({
      total: 1000n,
      inForce: 0n,
      inVote: 1000n,
      notAgreed: 0n,
      undistributed: 0n,
    })
    expect(board.round!.voters.map(({ name }) => name)).toEqual(['Анна', 'Борис', 'Вера'])
    expect(board.spending.articles.map(({ articleName }) => articleName)).toEqual([
      'Дизайн',
      'Серверы',
    ])
  })

  it('EARS-1048: the settings a vote keeps are named as earlier ones where today’s differ', async () => {
    const { budgetId } = await openedOne()
    expect((await boardOf(DINA, budgetId)).earlierSettings).toEqual([])
    await saveSettings({ votingDays: 5, reactionDays: 1 })
    const board = await boardOf(DINA, budgetId)
    expect(board.round!.settings).toMatchObject({ votingDays: 7, reactionDays: 2 })
    expect(board.settings).toMatchObject({ votingDays: 5, reactionDays: 1 })
    expect(board.earlierSettings).toEqual(['votingDays', 'reactionDays'])
  })

  it('EARS-1044: every member reads it, a session outside the platform does not', async () => {
    const { budgetId } = await openedOne()
    await expect(
      getBudgetBoard({ email: 'outsider@example.test', roles: [] }, budgetId),
    ).rejects.toThrow(FinanceAccessRefusal)
    expect(await getBudgetBoard(DINA, 999_999)).toBeNull()
  })
})

describe('what this reader may do (spec 746 §E)', () => {
  it('EARS-1043: only the list votes; everyone else is told why not', async () => {
    const { budgetId } = await openedOne()
    expect((await boardOf(ANNA, budgetId)).rights).toMatchObject({
      memberId: ids.anna,
      vote: true,
      noVote: null,
      withdraw: false,
      moveDeadline: null,
    })
    for (const actor of [GLEB, DINA, ADMIN]) {
      const { rights } = await boardOf(actor, budgetId)
      expect(rights.vote).toBe(false)
      expect(rights.noVote).toMatch(/списке голосующих.*EARS-1043/)
    }
    const stranger = { email: 'nobody@example.test', roles: ['platform-user'] }
    const { rights } = await boardOf(stranger, budgetId)
    expect(rights).toMatchObject({ memberId: null, vote: false, withdraw: false })
    expect(rights.noVote).toMatch(/реестр/)
  })

  it('EARS-1042: the author moves the deadline within its bounds and withdraws, while it runs', async () => {
    const { budgetId, id } = await openedOne()
    const rights = async () => (await boardOf(AUTHOR, budgetId)).rights
    expect(await rights()).toMatchObject({
      moveDeadline: { earliest: '2027-03-09', latest: '2027-12-31' },
      withdraw: true,
      vote: false,
    })
    await moveRoundDeadline(AUTHOR, id, '2027-12-31')
    expect(await rights()).toMatchObject({ moveDeadline: null, withdraw: true })
    await withdrawBudgetRound(AUTHOR, id)
    expect(await rights()).toMatchObject({ moveDeadline: null, withdraw: false })
    expect((await boardOf(ANNA, budgetId)).rights).toMatchObject({ vote: false, noVote: null })
  })

  it('EARS-1027: a reply is the author’s, lifting and rejecting the objector’s, and only while they count', async () => {
    const round = await objected()
    const objectionId = answerOf(round, 'anna').id
    const rights = async (actor: FinanceActor) => (await boardOf(actor, round.budgetId)).rights
    expect(await rights(AUTHOR)).toMatchObject({ reply: [objectionId], lift: [], reject: [] })
    expect(await rights(ANNA)).toMatchObject({ reply: [], lift: [objectionId], reject: [] })
    expect(await rights(BORIS)).toMatchObject({ reply: [], lift: [], reject: [] })

    const replied = await reply(round)
    const [{ id: replyId }] = answerOf(replied, 'anna').replies
    expect(await rights(ANNA)).toMatchObject({ lift: [objectionId], reject: [replyId] })
    await rejectReply(ANNA, replyId)
    expect(await rights(ANNA)).toMatchObject({ lift: [objectionId], reject: [] })

    // The answering stage: votes are closed, a further reply and a lifting are not.
    clockAt(after(DEADLINE, HOUR))
    expect(await rights(ANNA)).toMatchObject({ vote: false, lift: [objectionId] })
    expect((await rights(ANNA)).noVote).toMatch(/EARS-1028/)
    expect(await rights(AUTHOR)).toMatchObject({ reply: [objectionId], moveDeadline: null })
    await liftObjection(ANNA, objectionId, { endingAccepted: true })
    expect(await rights(ANNA)).toMatchObject({ lift: [], reject: [], noVote: null })
    expect(await rights(AUTHOR)).toMatchObject({ reply: [], withdraw: false })
  })
})

describe('whose word an objection waits for (spec 746 §C)', () => {
  it('EARS-1027/1028: it goes with the last reply, the same in the row and in the panel', async () => {
    const round = await objected()
    const objectionId = answerOf(round, 'anna').id
    /** What a reader is told of the one objection: whose word, the row, and the thread. */
    const told = async (actor: FinanceActor) => {
      const board = await boardOf(actor, round.budgetId)
      const { awaits, next } = answerOf(board.round!, 'anna').objection!
      return [awaits, board.round!.items[0].reason, next]
    }
    clockAt(after(DEADLINE, HOUR))
    expect(await told(DINA)).toEqual([
      'author',
      'Автор может ответить до конца 11 марта.',
      'Автор может ответить до конца 11 марта',
    ])
    expect((await told(AUTHOR))[2]).toBe('Вы можете ответить до конца 11 марта')

    const [{ id: first }] = answerOf(await reply(round), 'anna').replies
    const react = 'сказать, что ответ не снимает возражение, до 01:01 11 марта'
    expect(await told(DINA)).toEqual(['objector', `Анна может ${react}.`, `Анна может ${react}`])
    expect((await told(ANNA))[1]).toBe(`Вы можете ${react}.`)

    await rejectReply(ANNA, first)
    const add = 'дополнить ответ до конца 11 марта'
    expect(await told(DINA)).toEqual([
      'author',
      `Ответ автора не снял возражение: Анна. Автор может ${add}.`,
      `Автор может ${add}`,
    ])
    expect((await told(AUTHOR))[1]).toBe(`Ваш ответ не снял возражение: Анна. Вы можете ${add}.`)

    const twice = await reply(round, 'вот смета')
    const lift = 'снять возражение до конца 11 марта'
    expect(await told(DINA)).toEqual([
      'objector',
      `Автор ответил ещё раз. Анна может ${lift}.`,
      `Анна может ${lift}`,
    ])
    expect((await told(ANNA))[1]).toBe(`Автор ответил ещё раз. Вы можете ${lift}.`)
    expect((await boardOf(ANNA, round.budgetId)).rights).toMatchObject({
      lift: [objectionId],
      reject: [],
    })
    // A rejection holds for the objection, so there is no second one: silence says the same.
    const second = answerOf(twice, 'anna').replies[1].id
    await expectRefusal(rejectReply(ANNA, second), /уже сказали/, /EARS-1027/)
    expect((await told(DINA))[0]).toBe('objector')

    // Another author from now on: neither of those replies is theirs.
    expect((await told(AUTHOR))[1]).toBe(`Вы ответили ещё раз. Анна может ${lift}.`)
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    expect((await told(DINA))[1]).toBe(`Автор ответил ещё раз. Анна может ${lift}.`)
    expect((await told(AUTHOR))[1]).toBe(`Вы ответили ещё раз. Анна может ${lift}.`)

    clockAt(after(DEADLINE, 3 * 24 * HOUR))
    expect(await told(DINA)).toEqual([null, '2 за из 3, но ответ автора не снял возражение.', null])
  })
})

describe('the result and the history (spec 746 §C, §D)', () => {
  it('EARS-1031/1035: after the deadline the accepted money is in force, and each article says why', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(BORIS, round, YES, YES)
    await vote(VERA, round, YES, objection('дорого'))
    // Everyone has answered, but the objection still waits: three days for the author.
    clockAt(after(DEADLINE, 3 * 24 * HOUR))
    const board = await boardOf(DINA, round.budgetId)
    expect(board.budget).toMatchObject({ state: 'partly_approved', limit: 600n })
    expect(board.money).toMatchObject({ inForce: 600n, notAgreed: 400n, inVote: 0n })
    expect(board.round!.items.map(({ reason }) => reason)).toEqual([
      '3 за из 3, возражений нет.',
      '2 за из 3, но автор не ответил на возражение.',
    ])
    expect(board.history).toMatchObject([
      { kind: 'opened', at: OPENED, person: 'Автор Бюджета', version: 1 },
      {
        kind: 'result',
        at: after(DEADLINE, 3 * 24 * HOUR),
        person: null,
        title: 'Итог по сроку',
        detail: 'Первое голосование, до конца 8 марта, ответы на возражения до конца 11 марта.',
      },
    ])
  })

  it('EARS-1031: a result by the last vote names that act and who made it', async () => {
    const round = await openedOne()
    for (const actor of [ANNA, VERA, BORIS]) await vote(actor, round, YES)
    expect((await boardOf(DINA, round.budgetId)).history.at(-1)).toMatchObject({
      kind: 'result',
      person: 'Борис',
      title: 'Итог после последнего голоса',
    })
  })

  it('EARS-1031: a result by a lifted objection names the objector', async () => {
    const round = await objected()
    await liftObjection(ANNA, answerOf(round, 'anna').id, { endingAccepted: true })
    expect((await boardOf(DINA, round.budgetId)).history.at(-1)).toMatchObject({
      person: 'Анна',
      title: 'Итог после снятого возражения',
    })
  })

  it('EARS-1017/1021: a moved deadline and a withdrawal stand there with who did them', async () => {
    const { id, budgetId } = await openedOne()
    await moveRoundDeadline(AUTHOR, id, '2027-03-10')
    await withdrawBudgetRound(AUTHOR, id)
    expect((await boardOf(DINA, budgetId)).history).toMatchObject([
      { kind: 'opened' },
      {
        kind: 'deadline_moved',
        person: 'Автор Бюджета',
        title: 'Срок перенесён',
        detail: 'Первое голосование: с 8 марта на 10 марта.',
      },
      { kind: 'withdrawn', person: 'Автор Бюджета', title: 'Голосование отозвано' },
    ])
  })

  it('EARS-1021/1042: a withdrawal names who made it, also under a later author', async () => {
    const { id, budgetId } = await openedOne()
    await withdrawBudgetRound(AUTHOR, id)
    await appointBudgetAuthor(ADMIN, budgetId, ids.dina)
    const board = await boardOf(ANNA, budgetId)
    expect(board.budget.author.name).toBe('Дина')
    expect(board.history.at(-1)).toMatchObject({ kind: 'withdrawn', person: 'Автор Бюджета' })
  })

  it('EARS-1017: whoever is not in the registry any more has no name there, and never an address', async () => {
    const { id, budgetId } = await openedOne()
    const moved = await moveRoundDeadline(AUTHOR, id, '2027-03-10')
    expect(moved.deadlineMoves).toMatchObject([{ by: 'Автор Бюджета' }])
    await fixtureWrite((tx) =>
      tx.update(member).set({ email: 'renamed@example.test' }).where(eq(member.id, ids.author)),
    )
    const board = await boardOf(DINA, budgetId)
    expect(board.round!.deadlineMoves).toMatchObject([{ by: null }])
    expect(board.history[1]).toMatchObject({ kind: 'deadline_moved', person: null })
    expect(JSON.stringify(board, (_, v) => (typeof v === 'bigint' ? `${v}` : v))).not.toContain('@')
  })

  it('EARS-1025/1043: of two voters both have to say yes, and for BBM as a whole each votes once', async () => {
    const small = (await createProject(ADMIN, { name: 'Проект Y' })).id
    await assign(['anna', 'investor', 'Проект Y'], ['dina', 'author', 'Проект Y'])
    const round = await open(
      await drafted([{ categoryId: design, amount: 100n }], { projectId: small }),
    )
    await vote(ANNA, round, YES)
    clockAt(DEADLINE)
    const board = await boardOf(DINA, round.budgetId)
    expect(board.budget.state).toBe('not_approved')
    expect(board.round!.items[0].reason).toBe(
      '1 за из 2, а нужно 2: ровно половина — не большинство.',
    )
    const whole = await drafted([{ categoryId: design, amount: 100n }], {
      projectId: await fundProjectId(),
    })
    const { voters } = (await boardOf(DINA, whole.id)).preview!
    expect(voters.map(({ name }) => name)).toEqual(['Анна', 'Борис', 'Вера', 'Дина'])
  })
})
