// @vitest-environment node
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appointBudgetAuthor,
  castBudgetVotes,
  changeOpenAmount,
  checkOpenAmount,
  DEFAULT_APPROVAL_SETTINGS,
  getBudgetBoard,
  getVotedBudget,
  liftObjection,
  replyToObjection,
  withdrawBudgetRound,
  type BudgetRoundView,
  type FinanceActor,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import {
  financeBudgetLine,
  financeBudgetMove,
  financeBudgetProposal,
  financeBudgetRound,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { ADMIN, APPROVER, fixtureWrite } from './finance-helpers'
import {
  after,
  ANNA,
  answerOf,
  AUTHOR,
  BORIS,
  clockAt,
  DEADLINE,
  design,
  DINA,
  drafted,
  expectAccessRefusal,
  expectRefusal,
  HOUR,
  ids,
  objected,
  objection,
  open,
  openedOne,
  openedTwo,
  refusedWith,
  reply,
  saveSettings,
  seedVote,
  servers,
  tick,
  VERA,
  vote,
  whileLocked,
  YES,
} from './finance-vote-fixture'

/**
 * A new amount for an open article inside the vote — spec 746 EARS-1022 (issue #770), against
 * the really migrated database. Invented people, articles and figures.
 */
const db = getPlatformDb()
beforeEach(seedVote)
afterEach(() => {
  vi.useRealTimers()
})
afterAll(async () => {
  await saveSettings(DEFAULT_APPROVAL_SETTINGS)
  await closePlatformDb()
})

const DAY = 24 * HOUR
const REASON = 'нашли дешевле'

/** The author's new amount for one article, a minute later. */
function change(
  round: BudgetRoundView,
  amount: bigint,
  { item = 0, reason = REASON, actor = AUTHOR }: Partial<ChangeOptions> = {},
) {
  tick()
  return changeOpenAmount(actor, round.id, { lineId: round.items[item].lineId, amount, reason })
}
type ChangeOptions = { item: number; reason: string; actor: FinanceActor }

const check = (round: BudgetRoundView, amount?: bigint, item = 0) =>
  checkOpenAmount(AUTHOR, round.id, { lineId: round.items[item].lineId, amount })
const lines = () => db.$count(financeBudgetLine)
const boardOf = async (round: BudgetRoundView, actor = AUTHOR) =>
  (await getBudgetBoard(actor, round.budgetId))!

/** «Серверы» 6.00 and «Дизайн» 4.00; Anna objects to the first and agrees with the second. */
async function disputed(): Promise<BudgetRoundView> {
  const round = await openedTwo()
  await vote(BORIS, round, YES, YES)
  return vote(ANNA, round, objection('дорого'), YES)
}

describe('a new amount (spec 746 §B)', () => {
  it('EARS-1022: only this article is voted on anew, and the money goes to «Не распределено»', async () => {
    const round = await disputed()
    clockAt(after(DEADLINE, 2 * DAY))
    const changed = await change(round, 450n)
    expect(changed).toMatchObject({ openedVersion: 1, version: 2, open: true })
    // Anna's yes to «Дизайн» and the term over made that one pass; it is left as it is.
    expect(changed.items).toMatchObject([
      {
        version: 2,
        status: 'open',
        amount: 450n,
        amountBefore: 600n,
        changeReason: REASON,
        changedBy: 'Автор Бюджета',
        putAt: new Date(),
        // As many days as were chosen on opening: from 11 March in Moscow to the end of 18 March.
        termEndsAt: new Date('2027-03-18T21:00:00Z'),
        yes: 0,
        objections: 0,
        silent: 3,
        votes: [],
      },
      { version: 1, status: 'accepted', yes: 2, amountBefore: null, changedBy: null, earlier: [] },
    ])
    expect(changed.money).toEqual({
      total: 1000n,
      inForce: 400n,
      inVote: 450n,
      undistributed: 150n,
      leftOut: 0n,
    })
  })

  it('EARS-1022: the earlier answers stay readable under the old amount, the objections by name', async () => {
    const round = await disputed()
    await reply(round, 'дешевле не бывает')
    const [item] = (await change(round, 450n)).items
    expect(item.earlier).toMatchObject([
      {
        lineId: round.items[0].lineId,
        version: 1,
        amount: 600n,
        changeReason: null,
        changedBy: null,
        votes: [
          { name: 'Борис', answer: 'yes', current: true },
          {
            name: 'Анна',
            answer: 'objection',
            comment: 'дорого',
            current: true,
            objection: null,
            replies: [{ body: 'дешевле не бывает', author: { name: 'Автор Бюджета' } }],
          },
        ],
      },
    ])
    expect(item.earlierObjections).toMatchObject([
      { name: 'Анна', comment: 'дорого', amount: 600n, replies: [{ body: 'дешевле не бывает' }] },
    ])
  })

  it('EARS-1022: an objection replaced or lifted before the change is not shown beside the new amount', async () => {
    const round = await objected()
    const { id } = answerOf(round, 'anna')
    await vote(BORIS, round, objection('не то'))
    await vote(BORIS, round, YES)
    tick()
    await vote(VERA, round, { answer: 'abstention' })
    await liftObjection(ANNA, id)
    const [item] = (await change(round, 90n)).items
    expect(item.earlierObjections).toEqual([])
    expect(item.earlier[0].votes).toHaveLength(6)
  })

  it('EARS-1022: going back to an earlier amount brings no answer back', async () => {
    const round = await disputed()
    const back = await change(await change(round, 450n), 600n)
    expect(back.version).toBe(3)
    expect(back.items[0]).toMatchObject({ amount: 600n, version: 3, yes: 0, silent: 3 })
    expect(back.items[0].earlier.map(({ amount }) => amount)).toEqual([600n, 450n])
    expect(back.money).toMatchObject({ undistributed: 0n })
    // Neither does time: with nobody answering again it stays open for good.
    clockAt(after(DEADLINE, 60 * DAY))
    const { round: later } = await boardOf(round)
    expect(later!.items[0]).toMatchObject({ status: 'open', yes: 0 })
  })

  it('EARS-1022: the new amount is voted on, passes after its own term and the budget is approved', async () => {
    const round = await disputed()
    clockAt(after(DEADLINE, 2 * DAY))
    const changed = await change(round, 450n)
    await vote(ANNA, changed, YES)
    await vote(BORIS, changed, YES)
    clockAt(new Date('2027-03-18T20:59:59Z'))
    expect((await boardOf(round)).budget).toMatchObject({ state: 'partly_approved', limit: 400n })
    clockAt(new Date('2027-03-18T21:00:00Z'))
    const board = await boardOf(round)
    expect(board.budget).toMatchObject({ state: 'approved', limit: 850n })
    expect(board.money).toMatchObject({ total: 1000n, undistributed: 150n, leftOut: 0n })
  })

  it('EARS-1020: an answer to the amount on an old page is refused with the new one', async () => {
    const round = await disputed()
    await change(round, 450n)
    const stale = { lineId: round.items[0].lineId, answer: 'yes' as const }
    await expectRefusal(
      castBudgetVotes(VERA, round.id, { answers: [stale] }),
      /«Серверы» изменили/,
      /4,50/,
      /EARS-1020/,
    )
    const whole = { answer: 'yes' as const, version: 1 }
    await expectRefusal(castBudgetVotes(VERA, round.id, { whole }), /4,50/)
    const body = { body: 'поздно' }
    await expectRefusal(replyToObjection(AUTHOR, answerOf(round, 'anna').id, body), /4,50/)
  })
})

describe('the new term (spec 746 §B)', () => {
  it('EARS-1022: it is as long as the one chosen on opening', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const round = await open(budget, '2027-03-21')
    clockAt(new Date('2027-03-10T09:00:00Z'))
    expect((await change(round, 90n)).items[0].termEndsAt).toEqual(new Date('2027-03-30T21:00:00Z'))
  })

  it('EARS-1022: never shorter than the time to reconsider the proposal keeps', async () => {
    await saveSettings({ reactionDays: 5 })
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const round = await open(budget, '2027-03-03')
    // EARS-1048: the settings of today say nothing about a vote already open.
    await saveSettings({ reactionDays: 1, minVotingDays: 7 })
    expect((await change(round, 90n)).items[0].termEndsAt).toEqual(new Date('2027-03-06T21:00:00Z'))
  })

  it('EARS-1022: never past the last day of the period, and refused when too few days are left', async () => {
    const lineOf = { categoryId: servers, amount: 100n }
    const budget = await drafted([lineOf], { endsOn: '2027-03-12' })
    const round = await open(budget)
    clockAt(new Date('2027-03-10T09:00:00Z'))
    const last = await change(round, 90n)
    expect(last.items[0].termEndsAt).toEqual(new Date('2027-03-12T21:00:00Z'))
    clockAt(new Date('2027-03-11T09:00:00Z'))
    const before = await lines()
    await expectRefusal(change(last, 80n), /2027-03-12/, /EARS-1022/)
    expect(await lines()).toBe(before)
    expect(await check(last, 80n)).toMatchObject({
      term: null,
      obstacles: [{ short: expect.stringMatching(/мало времени/) }],
    })
  })

  it('EARS-1022: the longer of the shortest term and the time to reconsider has to be left', async () => {
    await saveSettings({ reactionDays: 4 })
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-12' })
    const round = await open(budget)
    clockAt(new Date('2027-03-08T09:00:00Z'))
    expect((await check(round, 90n)).term).toEqual({ endsOn: '2027-03-12', days: 4 })
    clockAt(new Date('2027-03-09T09:00:00Z'))
    await expectRefusal(change(round, 90n), /дней: 4/, /EARS-1022/)
  })

  it('EARS-1022/1045: the author is told a new amount is possible for as long as it is taken', async () => {
    const two = [
      { categoryId: servers, amount: 600n },
      { categoryId: design, amount: 400n },
    ]
    // The term ends with 8 March, and a new amount needs two days.
    const round = await open(await drafted(two, { endsOn: '2027-03-10' }))
    const own = round.items.map(({ lineId }) => lineId)
    const refusals = async () => (await check(round, 590n)).obstacles.length
    const rightsOf = async (actor = AUTHOR) => (await boardOf(round, actor)).rights
    clockAt(new Date('2027-03-08T20:59:59Z'))
    expect(await refusals()).toBe(0)
    expect(await rightsOf()).toMatchObject({ newAmount: true, changeAmount: own, takeOut: own })
    expect(await rightsOf(ANNA)).toMatchObject({ newAmount: false })
    // The Moscow day changes: the term is over, and only zero is taken.
    clockAt(DEADLINE)
    expect(await refusals()).toBe(1)
    expect(await rightsOf()).toMatchObject({ newAmount: false, changeAmount: own, takeOut: own })
    await expectRefusal(change(round, 590n), /мало времени/, /EARS-1022/)
    expect((await change(round, 0n)).items[0]).toMatchObject({ status: 'removed' })
    // The last article while nothing is in force: neither is taken now.
    expect(await rightsOf()).toMatchObject({
      newAmount: false,
      changeAmount: [own[1]],
      takeOut: [],
    })
  })

  it('EARS-1022: a term too near the end of the period is warned about and not refused', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-18' })
    const round = await open(budget)
    clockAt(new Date('2027-03-09T09:00:00Z'))
    // Two days are left after the 16th to think an answer over.
    expect(await check(round, 90n)).toMatchObject({
      term: { endsOn: '2027-03-16', days: 7 },
      lateTerm: null,
    })
    clockAt(new Date('2027-03-10T09:00:00Z'))
    expect(await check(round, 90n)).toMatchObject({
      term: { endsOn: '2027-03-17', days: 7 },
      lateTerm: expect.stringMatching(/2027-03-18/),
      obstacles: [],
    })
    expect((await change(round, 90n)).items[0]).toMatchObject({ amount: 90n, status: 'open' })
  })
})

/** Another open proposal that takes `amount` from «Не распределено»; its acts are #772. */
async function proposeChange(tx: PlatformTx, round: BudgetRoundView, amount: bigint) {
  const [{ id: proposalId }] = await tx
    .insert(financeBudgetProposal)
    .values({
      kind: 'change',
      budgetId: round.budgetId,
      authorMemberId: ids.author,
      reason: 'нужнее',
      ...DEFAULT_APPROVAL_SETTINGS,
    })
    .returning()
  await tx.insert(financeBudgetMove).values({
    proposalId,
    sourceSide: 'undistributed',
    targetSide: 'article',
    targetCategoryId: design,
    amount,
  })
  await tx
    .insert(financeBudgetVoter)
    .values([ids.anna, ids.boris].map((memberId) => ({ proposalId, memberId, roles: [] })))
  const [{ id }] = await tx
    .insert(financeBudgetRound)
    .values({
      proposalId,
      versionNumber: 90,
      openedAt: new Date(),
      deadlineOn: '2027-03-20',
      projectId: round.project.id,
      startsOn: round.startsOn,
      endsOn: round.endsOn,
    })
    .returning()
  return id
}

describe('its money (spec 746 §B)', () => {
  it('EARS-1022: an increase takes only what is «Не распределено», never from another article', async () => {
    const round = await disputed()
    await expectRefusal(change(round, 601n), /«Не распределено»/, /0,01/, /EARS-1022/)
    const lowered = await change(round, 450n)
    const before = await lines()
    await expectRefusal(change(lowered, 601n), /1,50/, /1,51/, /6,00/, /EARS-1022/)
    expect(await lines()).toBe(before)
    const raised = await change(lowered, 550n, { item: 1 })
    expect(raised.items.map(({ amount }) => amount)).toEqual([450n, 550n])
    expect(raised.money).toMatchObject({ total: 1000n, undistributed: 0n })
  })

  it('EARS-1022: of two increases at the same moment that need the same money one is refused', async () => {
    const round = await change(await openedTwo(), 500n)
    tick()
    const results = await Promise.allSettled(
      [580n, 480n].map((amount, item) =>
        changeOpenAmount(AUTHOR, round.id, {
          lineId: round.items[item].lineId,
          amount,
          reason: REASON,
        }),
      ),
    )
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject(
      refusedWith(/«Не распределено»/),
    )
    expect((await boardOf(round)).money).toMatchObject({ undistributed: 20n })
  })

  it('EARS-1022: an increase that waited while another proposal took the money is refused', async () => {
    const round = await change(await disputed(), 450n)
    const waited = await whileLocked(
      round.budgetId,
      () => change(round, 600n),
      (tx) => proposeChange(tx, round, 100n),
    )
    expect(waited).toMatchObject(refusedWith(/0,50.*другое предложение/))
    // What is held is not offered; what is left may be taken.
    expect(await check(round)).toMatchObject({ undistributed: 150n, free: 50n, most: 500n })
    expect((await change(round, 500n)).items[0]).toMatchObject({ amount: 500n })
  })

  it('EARS-1022: money another proposal held is free again once that one is cancelled', async () => {
    const round = await change(await disputed(), 450n)
    const other = await fixtureWrite((tx) => proposeChange(tx, round, 100n))
    expect(await check(round)).toMatchObject({ free: 50n })
    tick()
    await fixtureWrite((tx) =>
      tx
        .update(financeBudgetRound)
        .set({ withdrawnAt: new Date() })
        .where(eq(financeBudgetRound.id, other)),
    )
    expect(await check(round)).toMatchObject({ free: 150n, most: 600n })
  })
})

describe('taking an article out (spec 746 §B)', () => {
  it('EARS-1022: zero takes it out at once and for good, without a term', async () => {
    const round = await disputed()
    expect(await check(round, 0n)).toMatchObject({ takesOut: true, term: null, obstacles: [] })
    const out = await change(round, 0n)
    expect(out).toMatchObject({ version: 2, open: true, money: { undistributed: 600n } })
    expect(out.items[0]).toMatchObject({
      status: 'removed',
      amount: 0n,
      amountBefore: 600n,
      termEndsAt: null,
      closedAt: new Date(),
      earlierObjections: [{ name: 'Анна' }],
    })
    await expectRefusal(change(out, 100n), /снял с голосования/, /EARS-1022/)
    await expectRefusal(vote(VERA, out, YES), /снял с голосования/)
  })

  it('EARS-1022: allowed however few days are left in the period', async () => {
    const two = [
      { categoryId: servers, amount: 600n },
      { categoryId: design, amount: 400n },
    ]
    const round = await open(await drafted(two, { endsOn: '2027-03-12' }))
    clockAt(new Date('2027-03-12T20:00:00Z'))
    expect((await change(round, 0n)).items[0]).toMatchObject({ status: 'removed' })
  })

  it('EARS-1022: the last open article with nothing in force is refused, and cancelling is offered', async () => {
    const round = await change(await openedTwo(), 0n)
    const before = await lines()
    await expectRefusal(change(round, 0n, { item: 1 }), /отмените голосование/, /EARS-1022/)
    expect(await lines()).toBe(before)
    expect((await boardOf(round)).rights).toMatchObject({
      changeAmount: [round.items[1].lineId],
      takeOut: [],
    })
  })

  it('EARS-1022: of two zeros at the same moment for the last two open articles one is refused', async () => {
    const round = await openedTwo()
    tick()
    const results = await Promise.allSettled(
      round.items.map(({ lineId }) =>
        changeOpenAmount(AUTHOR, round.id, { lineId, amount: 0n, reason: REASON }),
      ),
    )
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject(
      refusedWith(/отмените голосование/),
    )
    const { rights } = await boardOf(round)
    expect(rights.changeAmount).toHaveLength(1)
    expect(rights.takeOut).toEqual([])
  })

  it('EARS-1022: with something in force the last one may go, and the budget is «Утверждён»', async () => {
    const round = await disputed()
    clockAt(after(DEADLINE, HOUR))
    const out = await change(round, 0n)
    expect(out).toMatchObject({ open: false, state: 'accepted', overAt: new Date() })
    const board = await boardOf(round)
    expect(board.budget).toMatchObject({ state: 'approved', limit: 400n })
    expect(board.money).toMatchObject({ total: 1000n, undistributed: 600n, leftOut: 0n })
  })
})

describe('what is refused (spec 746 §B, §E)', () => {
  it('EARS-1042: only the author of the budget changes an amount, whatever the role', async () => {
    const round = await disputed()
    for (const actor of [ANNA, DINA, APPROVER, ADMIN]) {
      await expectAccessRefusal(change(round, 450n, { actor }), /Автор Бюджета/, /EARS-1042/)
      const input = { lineId: round.items[0].lineId }
      await expectAccessRefusal(checkOpenAmount(actor, round.id, input), /EARS-1042/)
      expect((await boardOf(round, actor)).rights).toMatchObject({ changeAmount: [], takeOut: [] })
    }
    const own = round.items.map(({ lineId }) => lineId)
    expect((await boardOf(round)).rights).toMatchObject({ changeAmount: own, takeOut: own })
    // EARS-1023 item 2: the author appointed since does it, and the history names them.
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    await expectAccessRefusal(change(round, 450n), /Дина/)
    expect((await change(round, 450n, { actor: DINA })).items[0].changedBy).toBe('Дина')
  })

  it('EARS-1042: the author of one budget reaches no article of another by its line', async () => {
    const foreign = await disputed()
    const own = await open(
      await drafted([{ categoryId: servers, amount: 100n }], {
        startsOn: '2028-01-01',
        endsOn: '2028-12-31',
      }),
    )
    await appointBudgetAuthor(ADMIN, own.budgetId, ids.dina)
    const before = await lines()
    const { lineId } = foreign.items[0]
    await expectRefusal(
      changeOpenAmount(DINA, own.id, { lineId, amount: 1n, reason: REASON }),
      /в этом голосовании нет/,
    )
    await expectRefusal(checkOpenAmount(DINA, own.id, { lineId }), /в этом голосовании нет/)
    expect(await lines()).toBe(before)
  })

  it('EARS-1022: a reason is required, and the same amount is no change', async () => {
    const round = await disputed()
    const before = await lines()
    const bare = { lineId: round.items[0].lineId, amount: 450n } as never
    await expectRefusal(changeOpenAmount(AUTHOR, round.id, bare), /почему/, /EARS-1022/)
    await expectRefusal(change(round, 450n, { reason: '  ' }), /почему/, /EARS-1022/)
    await expectRefusal(change(round, 600n), /та же/, /EARS-1022/)
    await expectRefusal(change(round, -1n), /от нуля/)
    expect(await lines()).toBe(before)
  })

  it('EARS-1022: an article that has passed is not changed, also when the act waited for the lock', async () => {
    const round = await disputed()
    clockAt(after(DEADLINE, -HOUR))
    const waited = await whileLocked(
      round.budgetId,
      () =>
        changeOpenAmount(AUTHOR, round.id, {
          lineId: round.items[1].lineId,
          amount: 1n,
          reason: REASON,
        }),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(refusedWith(/«Дизайн» уже согласована/))
    await withdrawBudgetRound(AUTHOR, round.id)
    await expectRefusal(change(round, 450n), /отменено/, /EARS-1021/)
    expect((await getVotedBudget(AUTHOR, round.budgetId))!.limit).toBe(400n)
  })

  it('EARS-1022: a change from a page with an earlier amount is refused with the new one', async () => {
    const round = await disputed()
    await change(round, 450n)
    await expectRefusal(change(round, 500n), /«Серверы» изменили/, /4,50/)
    await expectRefusal(check(round, 500n), /4,50/)
  })

  it('EARS-1022: the check says what is free and writes nothing', async () => {
    const round = await disputed()
    const before = await lines()
    expect(await check(round)).toEqual({
      lineId: round.items[0].lineId,
      articleName: 'Серверы',
      amount: 600n,
      undistributed: 0n,
      free: 0n,
      most: 600n,
      takesOut: false,
      term: { endsOn: '2027-03-08', days: 7 },
      lateTerm: null,
      obstacles: [],
    })
    expect((await check(round, 700n)).obstacles).toHaveLength(1)
    expect(await lines()).toBe(before)
  })
})

describe('the history (spec 746 EARS-1022, 1031)', () => {
  it('EARS-1022: a changed amount and an article taken out are told with who, how much and why', async () => {
    const round = await disputed()
    const changed = await change(round, 450n)
    await change(changed, 0n, { item: 1, reason: 'не нужен' })
    expect((await boardOf(round)).history).toMatchObject([
      { kind: 'opened', version: 1 },
      {
        kind: 'amount_changed',
        version: 2,
        person: 'Автор Бюджета',
        articles: ['Серверы'],
        title: 'Сумма статьи изменена',
        detail: expect.stringMatching(/6,00.*4,50.*до конца 8 марта.*нашли дешевле/),
      },
      {
        kind: 'taken_out',
        version: 3,
        person: 'Автор Бюджета',
        articles: ['Дизайн'],
        title: 'Статья снята с голосования',
        detail: expect.stringMatching(/4,00.*не нужен/),
      },
    ])
  })

  it('EARS-1021: a changed amount does not move the day an administrator may cancel from', async () => {
    const round = await openedOne()
    clockAt(after(DEADLINE, -HOUR))
    expect((await change(round, 90n)).usualTermEndsAt).toEqual(DEADLINE)
  })
})
