// @vitest-environment node
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appointBudgetAuthor,
  castBudgetVotes,
  checkBudgetVotes,
  checkObjectionLift,
  createProject,
  DEFAULT_APPROVAL_SETTINGS,
  FinanceAccessRefusal,
  FinancePassRefusal,
  getBudgetBoard,
  liftObjection,
  listVotedBudgets,
  replyToObjection,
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
  everyLine,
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
 * §C, §E (issues #769 and #788), against the really migrated database. Invented people and figures.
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
    // Without the version read, nobody could tell an amount changed since.
    const nameless = { whole: { answer: 'yes' } } as never
    await expectRefusal(castBudgetVotes(ANNA, round.id, nameless), /версию/, /EARS-1020/)
    const voted = await castBudgetVotes(ANNA, round.id, { whole: { answer: 'yes', version: 1 } })
    expect(answers(voted, 'anna')).toEqual(['yes', 'yes'])
    const moments = voted.items.map(({ votes }) => votes[0].votedAt.getTime())
    expect(new Set(moments).size).toBe(1)
  })

  it('EARS-1019: the same with exceptions: the named articles have their own answer', async () => {
    const round = await openedTwo()
    const exception = { lineId: round.items[1].lineId, answer: 'objection' as const }
    const ballot = { whole: { answer: 'yes' as const, version: 1 }, answers: [exception] }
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
    const whole = { answer: 'objection' as const, comment: 'не тот период', version: 1 }
    const voted = await castBudgetVotes(ANNA, round.id, { whole })
    expect(answers(voted, 'anna')).toEqual(['objection: не тот период', 'objection: не тот период'])
    await expectRefusal(
      castBudgetVotes(BORIS, round.id, { whole: { answer: 'objection', version: 1 } }),
      /причин/,
    )
  })

  it('EARS-1019: an objection to the whole budget has no exceptions, and an abstention no whole', async () => {
    const round = await openedTwo()
    const exception = { lineId: round.items[0].lineId, answer: 'yes' as const }
    await expectRefusal(
      castBudgetVotes(ANNA, round.id, {
        whole: { answer: 'objection', comment: 'дорого', version: 1 },
        answers: [exception],
      }),
      /каждую/,
      /EARS-1019/,
    )
    const abstention = { whole: { answer: 'abstention', version: 1 } } as never
    await expectRefusal(castBudgetVotes(ANNA, round.id, abstention), /EARS-1019/)
  })
})

describe('the act that passes an article (spec 746 §C)', () => {
  const agree = { whole: { answer: 'yes' as const, version: 1 } }
  const both = (round: BudgetRoundView) =>
    round.items.map(({ lineId, articleName }) => ({ lineId, articleName }))
  /** Anna and Vera have said yes to both; Boris's answer is the last one waited for. */
  async function oneLeft() {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(VERA, round, YES, YES)
    return round
  }

  it('EARS-1029: the voter is told which articles pass, and nothing is written by the question', async () => {
    const round = await openedTwo()
    expect(await checkBudgetVotes(BORIS, round.id, agree)).toEqual({
      passes: [],
      message: null,
      replaces: [],
    })
    await vote(ANNA, round, YES, YES)
    await vote(VERA, round, YES, YES)
    expect(await checkBudgetVotes(BORIS, round.id, agree)).toEqual({
      passes: both(round),
      message: expect.stringMatching(/«Серверы», «Дизайн».*EARS-1029/),
      replaces: [],
    })
    // Each article passes by itself: an answer to one passes that one, an objection none.
    const one = { answers: [{ lineId: round.items[1].lineId, answer: 'yes' as const }] }
    expect((await checkBudgetVotes(BORIS, round.id, one)).passes).toEqual([both(round)[1]])
    const against = { whole: { answer: 'objection' as const, comment: 'дорого', version: 1 } }
    expect((await checkBudgetVotes(BORIS, round.id, against)).passes).toEqual([])
    expect(await db.$count(financeBudgetVote)).toBe(4)
  })

  it('EARS-1029: a vote is refused until every article it would pass has been confirmed', async () => {
    const round = await oneLeft()
    const [first] = everyLine(round)
    for (const passAccepted of [undefined, [first]]) {
      const refusal = await refusalOf(castBudgetVotes(BORIS, round.id, { ...agree, passAccepted }))
      expect(refusal).toBeInstanceOf(FinancePassRefusal)
      expect(refusal.message).toMatch(/^Голос ещё не записан.*«Дизайн».*EARS-1029/)
    }
    expect(await db.$count(financeBudgetVote)).toBe(4)
    const passed = await castBudgetVotes(BORIS, round.id, {
      ...agree,
      passAccepted: everyLine(round),
    })
    expect(passed).toMatchObject({ open: false, state: 'accepted' })
  })

  it('EARS-1029: it holds when another vote came between the question and the answer', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    expect((await checkBudgetVotes(BORIS, round.id, agree)).passes).toEqual([])
    await vote(VERA, round, YES, YES)
    await expect(castBudgetVotes(BORIS, round.id, agree)).rejects.toThrow(FinancePassRefusal)
  })

  it('EARS-1029: lifting an objection is told and confirmed the same way', async () => {
    const round = await openedOne()
    await vote(ANNA, round, YES)
    const lone = answerOf(await vote(VERA, round, objection('дорого')), 'vera').id
    await expect(checkObjectionLift(ANNA, lone)).rejects.toThrow(/EARS-1027/)
    expect(await checkObjectionLift(VERA, lone)).toEqual({ passes: [], message: null })
    // Between that question and the act the last voter says yes.
    await vote(BORIS, round, YES)
    const refusal = await refusalOf(liftObjection(VERA, lone))
    expect(refusal).toBeInstanceOf(FinancePassRefusal)
    expect(refusal.message).toMatch(/^Возражение ещё не снято.*EARS-1029/)
    expect((await checkObjectionLift(VERA, lone)).passes).toEqual(both(round))
    expect(answerOf((await boardOf(VERA, round.budgetId)).round!, 'vera').lifting).toBeNull()
    const passed = await liftObjection(VERA, lone, { passAccepted: everyLine(round) })
    expect(passed.items).toMatchObject([
      { status: 'accepted', passedBy: { cause: 'act', act: 'lifting' } },
    ])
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
    const against = { whole: { answer: 'objection', comment: 'дорого', version: 1 } }
    expect(await replacedBy(against)).toEqual([wished])
    // Nobody else's answers count as the voter's own.
    expect((await checkBudgetVotes(ANNA, round.id, agree)).replaces).toEqual([])
  })

  it('EARS-1043: the question is refused to whoever has no vote, and is answered after the term too', async () => {
    const round = await openedTwo()
    await expectAccessRefusal(checkBudgetVotes(DINA, round.id, agree), /EARS-1043/)
    clockAt(DEADLINE)
    expect((await checkBudgetVotes(BORIS, round.id, agree)).passes).toEqual([])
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
    const round = await openedOne()
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    const { budgetId } = round
    const RealDate = Date
    let clock = DEADLINE.getTime() - HOUR
    // Every look at the clock finds it half an hour on, so the article passes meanwhile.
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
      round: { open: true },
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
      undistributed: 0n,
      leftOut: 0n,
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

  it('EARS-1017/1021: the list votes after the term too, and then an administrator may cancel', async () => {
    const { budgetId, id } = await openedOne()
    const rights = async (actor: FinanceActor) => (await boardOf(actor, budgetId)).rights
    expect(await rights(AUTHOR)).toMatchObject({ withdraw: true, vote: false })
    clockAt(after(DEADLINE, -1))
    expect((await rights(ADMIN)).withdraw).toBe(false)
    clockAt(DEADLINE)
    expect((await rights(ADMIN)).withdraw).toBe(true)
    // The history names whoever cancels, so it takes a record in the registry.
    expect((await rights({ ...ADMIN, email: 'nobody@example.test' })).withdraw).toBe(false)
    expect(await rights(ANNA)).toMatchObject({ vote: true, noVote: null, withdraw: false })
    await withdrawBudgetRound(AUTHOR, id)
    for (const actor of [AUTHOR, ADMIN]) expect((await rights(actor)).withdraw).toBe(false)
    expect(await rights(ANNA)).toMatchObject({ vote: false, noVote: null })
  })

  it('EARS-1027: a reply is the author’s and lifting the objector’s, while the article is open', async () => {
    const round = await objected()
    const objectionId = answerOf(round, 'anna').id
    const rights = async (actor: FinanceActor) => (await boardOf(actor, round.budgetId)).rights
    clockAt(after(DEADLINE, HOUR))
    for (const said of ['обоснование', 'ещё довод']) {
      expect(await rights(AUTHOR)).toMatchObject({ reply: [objectionId], lift: [] })
      expect(await rights(ANNA)).toMatchObject({ reply: [], lift: [objectionId], vote: true })
      expect(await rights(BORIS)).toMatchObject({ reply: [], lift: [] })
      await reply(round, said)
    }
    await liftObjection(ANNA, objectionId, { passAccepted: everyLine(round) })
    expect(await rights(ANNA)).toMatchObject({ lift: [], vote: false, noVote: null })
    expect(await rights(AUTHOR)).toMatchObject({ reply: [], withdraw: false })
  })
})

describe('what an objection waits for (spec 746 §C)', () => {
  it('EARS-1027/1031: the word is the author’s, then the objector’s, then the majority’s', async () => {
    const round = await objected()
    /** What a reader is told of the one objection: in the row and in the thread. */
    const told = async (actor: FinanceActor) => {
      const { round: read } = await boardOf(actor, round.budgetId)
      return [read!.items[0].reason, answerOf(read!, 'anna').objection!.next]
    }
    clockAt(after(DEADLINE, HOUR))
    expect(await told(DINA)).toEqual([
      'Ждёт ответа автора на возражение: Анна.',
      'Ждёт ответа автора',
    ])
    expect(await told(AUTHOR)).toEqual([
      'Ждёт вашего ответа на возражение: Анна.',
      'Ждёт вашего ответа',
    ])

    await reply(round)
    const time = 'Время подумать над ответом — до 01:01 11 марта'
    expect(await told(DINA)).toEqual([
      `${time}: Анна.`,
      'Анна может подумать над ответом до 01:01 11 марта',
    ])
    expect(await told(ANNA)).toEqual([
      'Вы можете подумать над ответом до 01:01 11 марта.',
      'Вы можете подумать над ответом до 01:01 11 марта',
    ])
    expect((await told(AUTHOR))[0]).toBe(`${time}: Анна.`)
    // It names no author, so another one from now on changes nothing in it.
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    expect((await told(DINA))[0]).toBe(`${time}: Анна.`)
    expect((await told(AUTHOR))[0]).toBe(`${time}: Анна.`)

    clockAt(after(DEADLINE, 49 * HOUR + MINUTE))
    expect((await told(DINA))[0]).toBe(
      'Принято по сроку. 2 из 3 за, на возражение автор ответил, решило большинство.',
    )
  })
})

describe('what has passed and the history (spec 746 §C, §D)', () => {
  const historyFor = async ({ budgetId }: BudgetRoundView) =>
    (await boardOf(DINA, budgetId)).history

  it('EARS-1031/1035: one article is in force with the last vote, the other waits past the term', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(BORIS, round, YES, YES)
    await vote(VERA, round, YES, objection('дорого'))
    const passedAt = new Date()
    clockAt(after(DEADLINE, 3 * 24 * HOUR))
    const board = await boardOf(DINA, round.budgetId)
    expect(board.budget).toMatchObject({ state: 'partly_approved', limit: 600n })
    expect(board.money).toEqual({
      total: 1000n,
      inForce: 600n,
      inVote: 400n,
      undistributed: 0n,
      leftOut: 0n,
    })
    expect(board.round!.items.map(({ reason }) => reason)).toEqual([
      'Принято досрочно: ответили все. 3 из 3 за, возражений нет.',
      'Ждёт ответа автора на возражение: Вера.',
    ])
    expect(board.history).toEqual([
      {
        kind: 'opened',
        at: OPENED,
        version: 1,
        person: 'Автор Бюджета',
        articles: [],
        title: 'Голосование открыто',
        detail: 'Срок — до конца 8 марта.',
      },
      {
        kind: 'passed',
        at: passedAt,
        version: 1,
        person: 'Вера',
        articles: ['Серверы'],
        title: 'Принято досрочно: ответили все',
        detail: '«Серверы». Последний ответ: Вера.',
      },
    ])
  })

  it('EARS-1031: what passes by time names no person, and what ended', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    await vote(BORIS, round, YES, YES)
    clockAt(after(DEADLINE, -HOUR))
    const read = await vote(VERA, round, { answer: 'abstention' }, objection('дорого'))
    clockAt(after(DEADLINE, HOUR - MINUTE))
    await replyToObjection(AUTHOR, answerOf(read, 'vera', 1).id, { body: 'смета' })
    clockAt(after(DEADLINE, 100 * HOUR))
    expect(await historyFor(round)).toMatchObject([
      { kind: 'opened' },
      { kind: 'passed', person: 'Вера', articles: ['Серверы'] },
      {
        kind: 'passed',
        at: after(DEADLINE, 49 * HOUR - MINUTE),
        person: null,
        articles: ['Дизайн'],
        title: 'Принято по сроку',
        detail: '«Дизайн». Закончилось время подумать над ответом автора.',
      },
    ])
  })

  it('EARS-1031: the articles that one moment or one ballot passed stand together', async () => {
    const byTime = await openedTwo()
    await vote(ANNA, byTime, YES, YES)
    await vote(BORIS, byTime, YES, YES)
    clockAt(DEADLINE)
    expect((await historyFor(byTime)).slice(1)).toMatchObject([
      {
        at: DEADLINE,
        person: null,
        articles: ['Серверы', 'Дизайн'],
        title: 'Принято по сроку',
        detail: '«Серверы», «Дизайн». Закончился срок голосования.',
      },
    ])
    clockAt(OPENED)
    const lines = [servers, design].map((categoryId) => ({ categoryId, amount: 100n }))
    const byBallot = await open(await drafted(lines, { projectId: await fundProjectId() }))
    for (const actor of [ANNA, VERA, BORIS]) await vote(actor, byBallot, YES, YES)
    expect((await historyFor(byBallot)).slice(1)).toMatchObject([
      {
        person: 'Борис',
        articles: ['Серверы', 'Дизайн'],
        detail: '«Серверы», «Дизайн». Последний ответ: Борис.',
      },
    ])
  })

  it('EARS-1031: an answer changed before the term says what it brought to each article', async () => {
    const round = await openedTwo()
    const abstention = { answer: 'abstention' } as const
    await vote(ANNA, round, YES, YES)
    await vote(VERA, round, abstention, YES)
    await vote(BORIS, round, abstention, objection('дорого'))
    await vote(BORIS, round, YES, YES)
    expect((await historyFor(round)).slice(1)).toMatchObject([
      {
        person: 'Борис',
        articles: ['Серверы'],
        title: 'Принято досрочно: ответили все, набралось большинство',
      },
      {
        person: 'Борис',
        articles: ['Дизайн'],
        title: 'Принято досрочно: ответили все, возражение заменили другим ответом',
      },
    ])
    const { items } = (await boardOf(ANNA, round.budgetId)).round!
    expect(items[0].reason).toMatch(/^Принято досрочно: ответили все, набралось большинство\. /)
  })

  it('EARS-1031: a lifted objection names the objector, and a reply its author', async () => {
    const lifted = await objected()
    await liftObjection(ANNA, answerOf(lifted, 'anna').id, { passAccepted: everyLine(lifted) })
    expect((await historyFor(lifted)).at(-1)).toMatchObject({
      person: 'Анна',
      title: 'Принято досрочно: ответили все, возражение снято',
    })
    clockAt(OPENED)
    const projectId = await fundProjectId()
    const round = await open(await drafted([{ categoryId: servers, amount: 100n }], { projectId }))
    for (const actor of [BORIS, VERA]) await vote(actor, round, YES)
    await reply(await vote(ANNA, round, objection('дорого')))
    // Said again in other words before the term is over, so it waits for a second reply.
    clockAt(after(DEADLINE, -HOUR))
    const reworded = await vote(ANNA, round, objection('всё ещё дорого'))
    clockAt(after(DEADLINE, HOUR))
    await reply(reworded, 'смета')
    expect((await historyFor(round)).at(-1)).toMatchObject({
      person: 'Автор Бюджета',
      title: 'Принято после срока: автор ответил на возражение',
      detail: '«Серверы». Ответ на возражение: Автор Бюджета.',
    })
  })

  it('EARS-1021: a vote cancelled by an administrator names them and what was left out', async () => {
    const round = await openedTwo()
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    clockAt(after(DEADLINE, HOUR))
    await withdrawBudgetRound(ADMIN, round.id)
    const board = await boardOf(DINA, round.budgetId)
    expect(board.money).toEqual({
      total: 1000n,
      inForce: 600n,
      inVote: 0n,
      undistributed: 400n,
      leftOut: 400n,
    })
    // EARS-1035: the list has the figure of the board.
    expect(await listVotedBudgets(DINA)).toMatchObject([
      {
        state: 'partly_approved',
        limit: 600n,
        undistributed: 400n,
        voteWithdrawnAt: board.round!.withdrawnAt,
        draft: null,
      },
    ])
    expect(board.history).toMatchObject([
      { kind: 'opened' },
      { kind: 'passed', at: DEADLINE, person: null },
      {
        kind: 'withdrawn',
        at: after(DEADLINE, HOUR),
        person: 'Администратор',
        articles: ['Дизайн'],
        title: 'Голосование отменено',
        detail: 'Не согласованы: «Дизайн». Принятое остаётся в силе.',
      },
    ])
  })

  it('EARS-1021/1042: a cancelling names who made it, also under a later author', async () => {
    const { id, budgetId } = await openedOne()
    await withdrawBudgetRound(AUTHOR, id)
    await appointBudgetAuthor(ADMIN, budgetId, ids.dina)
    const board = await boardOf(ANNA, budgetId)
    expect(board.budget.author.name).toBe('Дина')
    // Nothing is in force: the money is back in the lines of a new proposal.
    expect(await listVotedBudgets(ANNA)).toMatchObject([
      {
        state: 'draft',
        limit: null,
        undistributed: null,
        voteWithdrawnAt: board.round!.withdrawnAt,
        draft: null,
      },
    ])
    expect(board.history.at(-1)).toMatchObject({ kind: 'withdrawn', person: 'Автор Бюджета' })
  })

  it('EARS-1021: whoever is not in the registry any more has no name there, and never an address', async () => {
    const { id, budgetId } = await openedOne()
    await withdrawBudgetRound(AUTHOR, id)
    await fixtureWrite((tx) =>
      tx.update(member).set({ email: 'renamed@example.test' }).where(eq(member.id, ids.author)),
    )
    const board = await boardOf(DINA, budgetId)
    expect(board.round!.withdrawnBy).toBeNull()
    expect(board.history[1]).toMatchObject({ kind: 'withdrawn', person: null })
    expect(JSON.stringify(board, (_, v) => (typeof v === 'bigint' ? `${v}` : v))).not.toContain('@')
  })

  it('EARS-1025: the end of the period leaves out what has not passed, and what passes at that very moment counts', async () => {
    const lines = [servers, design].map((categoryId) => ({ categoryId, amount: 100n }))
    const round = await open(await drafted(lines, { endsOn: '2027-03-08' }))
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    clockAt(DEADLINE)
    const board = await boardOf(ANNA, round.budgetId)
    expect(board.budget).toMatchObject({ state: 'closed', limit: 100n })
    expect(board.round).toMatchObject({ open: false, state: 'partly_accepted' })
    expect(board.round!.items[1].reason).toMatch(/^Период бюджета закончился раньше/)
    expect(board.rights).toMatchObject({ vote: false, noVote: null })
    expect(board.history.slice(1)).toMatchObject([
      { kind: 'passed', at: DEADLINE, articles: ['Серверы'] },
      {
        kind: 'period_ended',
        at: DEADLINE,
        person: null,
        articles: ['Дизайн'],
        title: 'Период бюджета закончился',
      },
    ])
    await expectRefusal(vote(VERA, round, YES), /закрыт/, /EARS-1040/)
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
    expect(board.budget.state).toBe('in_approval')
    expect(board.round!.items[0].reason).toBe(
      'Не хватает голосов: 1. Ровно половина — не большинство.',
    )
    const whole = await drafted([{ categoryId: design, amount: 100n }], {
      projectId: await fundProjectId(),
    })
    const { voters } = (await boardOf(DINA, whole.id)).preview!
    expect(voters.map(({ name }) => name)).toEqual(['Анна', 'Борис', 'Вера', 'Дина'])
  })
})
