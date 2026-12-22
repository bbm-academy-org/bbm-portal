// @vitest-environment node
import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appointBudgetAuthor,
  castBudgetVotes,
  checkObjectionReply,
  createProject,
  DEFAULT_APPROVAL_SETTINGS,
  deleteBudgetDraft,
  FinanceRefusal,
  FinanceStaleDraftRefusal,
  getBudgetRound,
  getVotedBudget,
  getRoundPreview,
  liftObjection,
  replyToObjection,
  retireReferenceRow,
  saveBudgetDraft,
  updateCategory,
  withdrawBudgetRound,
  type ApprovalSettings,
  type BudgetRoundView,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetReply,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { ADMIN, APPROVER, fixtureWrite, fundProjectId } from './finance-helpers'
import {
  ANNA,
  AUTHOR,
  BORIS,
  DEADLINE,
  DINA,
  GLEB,
  HOUR,
  MINUTE,
  OPENED,
  PEOPLE,
  type Person,
  VERA,
  YES,
  after,
  answerOf,
  assign,
  changeRoles,
  clockAt,
  design,
  drafted,
  everyLine,
  expectAccessRefusal,
  expectRefusal,
  ids,
  objected,
  objection,
  open,
  openedOne,
  openedTwo,
  project,
  refusalOf,
  reply,
  saveSettings,
  seedVote,
  servers,
  signedIn,
  tick,
  vote,
} from './finance-vote-fixture'

/**
 * The acts of a vote — spec 746 §B, §C, §E (issues #768 and #788), against the really migrated
 * database. Invented people, articles and figures.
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

async function untilSomebodyWaits(): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const { rows } = await db.execute(
      sql`select pid from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`,
    )
    if (rows.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('nobody waited for a lock')
}

/**
 * Run `act` while somebody else holds the budget, and `meanwhile` once it waits: the
 * act then goes on with whatever clock and rows `meanwhile` has left.
 */
async function whileLocked<T>(
  budgetId: number,
  act: () => Promise<T>,
  meanwhile: (tx: PlatformTx) => unknown,
): Promise<PromiseSettledResult<T>> {
  let waiting: Promise<PromiseSettledResult<T>[]> | undefined
  await fixtureWrite(async (tx) => {
    await tx.select().from(financeBudget).where(eq(financeBudget.id, budgetId)).for('update')
    waiting = Promise.allSettled([act()])
    await untilSomebodyWaits()
    await meanwhile(tx)
  })
  return (await waiting!)[0]
}

const refusedWith = (word: RegExp, name = 'FinanceRefusal') => ({
  status: 'rejected',
  reason: { name, message: expect.stringMatching(word) },
})

/** A new amount of an article of the vote. The act itself is #770, so it is put in by hand. */
async function changeAmount(tx: PlatformTx, round: BudgetRoundView, amount: bigint) {
  const [item] = round.items
  const [stored] = await tx
    .select()
    .from(financeBudgetRound)
    .where(eq(financeBudgetRound.id, round.id))
  await tx.insert(financeBudgetLine).values({
    proposalId: stored.proposalId,
    roundId: round.id,
    categoryId: item.categoryId,
    articleName: item.articleName,
    amountBefore: item.amount,
    amount,
    versionNumber: round.version + 1,
    putAt: new Date(),
    termEndsOn: '2027-03-20',
    changeReason: 'нашли дешевле',
  })
}
const latest = async (round: BudgetRoundView) => (await getBudgetRound(DINA, round.budgetId))!

describe('opening the vote (spec 746 §B)', () => {
  it('EARS-1015: the author opens it, and the budget is in approval', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    for (const actor of [ADMIN, APPROVER, ANNA]) {
      await expectAccessRefusal(open(budget, undefined, actor), /Автор Бюджета/, /EARS-1042/)
    }
    const round = await open(budget)
    expect(round).toMatchObject({
      openedVersion: 1,
      version: 1,
      state: 'voting',
      open: true,
      openedAt: OPENED,
      overAt: null,
    })
    expect(await getVotedBudget(DINA, budget.id)).toMatchObject({
      state: 'in_approval',
      draft: null,
      limit: null,
    })
  })

  it('EARS-1015: undistributed money is refused with the two ways out, and nothing is written', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100_00n }], { total: 150_00n })
    await expectRefusal(open(budget), /50,00/, /«Резерв»/, /100,00/, /EARS-1015/)
    expect(await db.$count(financeBudgetRound)).toBe(0)
    expect(await db.$count(financeBudgetVoter)).toBe(0)
    const [proposal] = await db.select().from(financeBudgetProposal)
    expect(proposal.votingDays).toBeNull()
    expect((await getVotedBudget(DINA, budget.id))?.draft).toEqual(budget.draft)
  })

  it('EARS-1015: a budget with no line above zero does not open', async () => {
    const zero = await drafted([{ categoryId: servers, amount: 0n }])
    await expectRefusal(open(zero), /больше нуля/, /EARS-1015/)
  })

  it('EARS-1015: an article archived since the draft was saved is named', async () => {
    const budget = await drafted([
      { categoryId: servers, amount: 1n },
      { categoryId: design, amount: 1n },
    ])
    await retireReferenceRow(ADMIN, 'category', design)
    await expectRefusal(open(budget), /«Дизайн»/, /архив/, /EARS-1015/)
  })

  it('EARS-1015: every reason is named at once', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 1n }], { total: 2n })
    await retireReferenceRow(ADMIN, 'category', servers)
    await saveSettings({ minVoters: 4 })
    await expectRefusal(open(budget, '2027-03-01'), /Резерв/, /Серверы/, /EARS-1043/, /EARS-1017/)
  })

  it('EARS-1015: a line of zero is left out and not voted on', async () => {
    const round = await open(
      await drafted([
        { categoryId: servers, amount: 100n },
        { categoryId: design, amount: 0n },
        { categoryId: null, amount: 5n },
      ]),
    )
    expect(round.items.map((item) => [item.articleName, item.amount])).toEqual([
      ['Серверы', 100n],
      ['Резерв', 5n],
    ])
    expect(await db.$count(financeBudgetLine)).toBe(2)
  })

  it('EARS-1015: a draft changed in another window is not the one put to the vote', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    await saveBudgetDraft(AUTHOR, budget.id, {
      version: budget.draft!.version,
      total: 200n,
      lines: [{ categoryId: servers, amount: 200n }],
    })
    expect(await refusalOf(open(budget))).toBeInstanceOf(FinanceStaleDraftRefusal)
    expect(await db.$count(financeBudgetRound)).toBe(0)
  })

  it('EARS-1015: of two openings at the same moment one is refused, and so is a later one', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const results = await Promise.allSettled([open(budget), open(budget)])
    const refused = results.filter((result) => result.status === 'rejected')
    expect(refused).toMatchObject([refusedWith(/уже выносился/)])
    await expectRefusal(open(budget), /уже выносился/)
    expect(await db.$count(financeBudgetRound)).toBe(1)
  })

  it('EARS-1016: the version keeps the node, the period, the lines and the names of that day', async () => {
    const budget = await drafted([
      { categoryId: servers, amount: 600n, note: 'оценка' },
      { categoryId: null, amount: 400n },
    ])
    const round = await open(budget)
    await updateCategory(ADMIN, servers, { name: 'Хостинг' })
    await expectRefusal(
      saveBudgetDraft(AUTHOR, budget.id, { version: budget.draft!.version, total: 1n, lines: [] }),
      /голосован/,
    )
    expect(await getBudgetRound(DINA, budget.id)).toMatchObject({
      id: round.id,
      version: 1,
      project: { id: project, name: 'Проект X' },
      startsOn: '2027-01-01',
      endsOn: '2027-12-31',
      author: { id: ids.author },
      items: [
        { categoryId: servers, articleName: 'Серверы', amount: 600n, note: 'оценка' },
        { categoryId: null, articleName: 'Резерв', amount: 400n, note: null },
      ],
    })
  })

  it('EARS-1016: the next proposal of the budget is its next version', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const first = await open(budget)
    // An amount changed inside the vote has taken a number of its own.
    await fixtureWrite((tx) => changeAmount(tx, first, 90n))
    await withdrawBudgetRound(AUTHOR, first.id)
    // Drawing up the next initial proposal is #770, so this one is put in by hand.
    await fixtureWrite(async (tx) => {
      const [{ id: proposalId }] = await tx
        .insert(financeBudgetProposal)
        .values({
          kind: 'initial',
          budgetId: budget.id,
          authorMemberId: ids.author,
          totalAmount: 7n,
        })
        .returning()
      await tx.insert(financeBudgetLine).values({ proposalId, categoryId: design, amount: 7n })
    })
    tick()
    const again = (await getVotedBudget(AUTHOR, budget.id))!
    expect(await open(again)).toMatchObject({ openedVersion: 3, version: 3, state: 'voting' })
  })
})

describe('the term (spec 746 §B)', () => {
  it('EARS-1017: it is seven days by default, and answers are taken after it as before', async () => {
    const round = await openedOne()
    expect(round).toMatchObject({ deadlineOn: '2027-03-08', items: [{ termEndsAt: DEADLINE }] })
    clockAt(after(DEADLINE, 24 * HOUR))
    const voted = await vote(ANNA, round, objection('дорого'))
    expect(voted).toMatchObject({ open: true, items: [{ status: 'open', objections: 1 }] })
    expect((await vote(ANNA, round, YES)).items[0]).toMatchObject({ yes: 1, status: 'open' })
    // The term is over, so the answer that makes the majority passes the article.
    const passed = await vote(BORIS, round, YES)
    expect(passed).toMatchObject({
      open: false,
      state: 'accepted',
      items: [{ closedAt: new Date(), passedBy: { cause: 'act', act: 'vote' }, silent: 1 }],
    })
  })

  it('EARS-1017: the day is the Moscow one, also while UTC still has the day before', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    clockAt(new Date('2027-03-01T21:00:00Z'))
    expect((await open(budget)).deadlineOn).toBe('2027-03-09')
  })

  it('EARS-1017: a term of one day and one of 61 days are refused, two and 60 are not', async () => {
    const short = await drafted([{ categoryId: servers, amount: 100n }])
    for (const day of ['2027-03-01', '2027-03-02', '2027-05-01']) {
      await expectRefusal(open(short, day), /2027-03-03/, /2027-04-30/, /EARS-1017/)
    }
    await expectRefusal(open(short, 'завтра'), /ГГГГ-ММ-ДД/)
    expect(await db.$count(financeBudgetRound)).toBe(0)
    expect((await open(short, '2027-03-03')).deadlineOn).toBe('2027-03-03')
    const long = await drafted([{ categoryId: servers, amount: 100n }], {
      projectId: await fundProjectId(),
    })
    expect((await open(long, '2027-04-30')).deadlineOn).toBe('2027-04-30')
  })

  it('EARS-1017: it does not end after the last day of the period, which is offered instead', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-04' })
    expect((await getRoundPreview(AUTHOR, budget.id))?.deadline).toEqual({
      earliest: '2027-03-03',
      offered: '2027-03-04',
      latest: '2027-03-04',
    })
    await expectRefusal(open(budget, '2027-03-05'), /2027-03-04/, /EARS-1017/)
    expect((await open(budget)).deadlineOn).toBe('2027-03-04')
  })

  it('EARS-1017: with fewer days left than the shortest term the vote does not open', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-02' })
    expect(await getRoundPreview(AUTHOR, budget.id)).toMatchObject({
      deadline: null,
      lateTerm: null,
      obstacles: [{ text: expect.stringMatching(/EARS-1017/) }],
    })
    await expectRefusal(open(budget), /2027-03-02/, /EARS-1017/)
  })

  it('EARS-1017: the term may end with the last day of the period; that it is late is warned about, not refused', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-10' })
    expect(await getRoundPreview(AUTHOR, budget.id)).toMatchObject({
      lateTerm: { after: '2027-03-08', text: expect.stringMatching(/2027-03-10.*EARS-1023/) },
      obstacles: [],
    })
    expect((await open(budget, '2027-03-10')).open).toBe(true)
  })
})

describe('the answers (spec 746 §B)', () => {
  it('EARS-1018: four answers; a wish counts as a yes and an objection carries its reason', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, { answer: 'yes_with_wish', comment: ' дешевле ' }, objection('зачем'))
    const read = await vote(BORIS, round, YES, { answer: 'abstention' })
    expect(read.items).toMatchObject([
      { yes: 2, objections: 0, abstentions: 0, silent: 1, state: 'majority' },
      { yes: 0, objections: 1, abstentions: 1, silent: 1, state: 'objection' },
    ])
    expect(answerOf(read, 'anna')).toMatchObject({ answer: 'yes_with_wish', comment: 'дешевле' })
    expect(answerOf(read, 'anna', 1)).toMatchObject({
      answer: 'objection',
      comment: 'зачем',
      name: 'Анна',
      objection: { status: 'no_reply', reconsiderUntil: null, next: 'Ждёт ответа автора' },
    })
  })

  it('EARS-1018: an objection without a reason and a wish without a comment are refused', async () => {
    const round = await openedTwo()
    // The good answer beside the bad one is not kept either.
    await expectRefusal(vote(ANNA, round, YES, { answer: 'objection' }), /причин/, /EARS-1018/)
    await expectRefusal(vote(ANNA, round, objection('  ')), /причин/)
    await expectRefusal(vote(ANNA, round, { answer: 'yes_with_wish' }), /пожелани/)
    await expectRefusal(vote(ANNA, round, { answer: 'yes', comment: 'но' }), /пожелани/)
    await expectRefusal(vote(ANNA, round, { answer: 'no' as 'yes' }), /EARS-1018/)
    expect(await db.$count(financeBudgetVote)).toBe(0)
  })

  it('EARS-1018: an answer names an item of this round, once', async () => {
    const other = await openedOne()
    const fund = await fundProjectId()
    const round = await open(
      await drafted([{ categoryId: design, amount: 1n }], { projectId: fund }),
    )
    const foreign = { lineId: other.items[0].lineId, answer: 'yes' as const }
    const own = { lineId: round.items[0].lineId, answer: 'yes' as const }
    await expectRefusal(castBudgetVotes(ANNA, round.id, { answers: [foreign] }), /EARS-1018/)
    await expectRefusal(castBudgetVotes(ANNA, round.id, { answers: [own, own] }), /дважды/)
    await expectRefusal(castBudgetVotes(ANNA, round.id, { answers: [] }), /EARS-1018/)
    await expectRefusal(castBudgetVotes(ANNA, 9999, { answers: [own] }), /9999/)
  })

  it('EARS-1018: answers to several items are one act of one moment', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, objection('зачем'))
    const votes = await db.select().from(financeBudgetVote)
    expect(votes.map((one) => one.votedAt)).toEqual([new Date(), new Date()])
  })

  it('EARS-1020: an answer may be changed; the last one counts and the earlier ones are kept', async () => {
    const round = await openedOne()
    await vote(ANNA, round, YES)
    const read = await vote(ANNA, round, { answer: 'abstention' })
    expect(read.items[0]).toMatchObject({ yes: 0, abstentions: 1, silent: 2 })
    expect(read.items[0].votes.map((one) => [one.answer, one.current])).toEqual([
      ['yes', false],
      ['abstention', true],
    ])
  })

  it('EARS-1020: the same answer with the same text again records nothing, and the reply stands', async () => {
    const replied = await reply(await objected())
    const before = answerOf(replied, 'anna')
    expect(before.objection?.status).toBe('replied')
    tick(24 * HOUR)
    const again = await vote(ANNA, replied, objection(' дорого '))
    expect(answerOf(again, 'anna')).toEqual(before)
    await vote(BORIS, replied, YES)
    expect(await db.$count(financeBudgetVote)).toBe(3)
  })

  it('EARS-1020: of several answers only those that differ are recorded', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    const read = await vote(ANNA, round, YES, objection('зачем'))
    expect(read.items.map((item) => item.votes.length)).toEqual([1, 2])
  })

  it('EARS-1020/1027: a reworded objection needs a new reply and gives no new time to reconsider', async () => {
    const replied = await reply(await objected())
    const reconsiderUntil = after(new Date(), 48 * HOUR)
    clockAt(after(OPENED, 72 * HOUR))
    const reworded = await vote(ANNA, replied, objection('дорого и долго'))
    expect(answerOf(reworded, 'anna').objection).toMatchObject({
      status: 'no_reply',
      reconsiderUntil,
    })
    // That time is over already, so the reply answers it at once.
    const again = await reply(reworded, 'новый ответ')
    expect(answerOf(again, 'anna').objection).toEqual({
      status: 'answered',
      reconsiderUntil,
      next: 'Время подумать над ответом закончилось, решает большинство',
    })
    expect(again.items[0]).toMatchObject({ status: 'open', state: 'majority', unanswered: 0 })
  })

  it('EARS-1020: the same words after the objection was lifted are a new objection', async () => {
    const round = await openedOne()
    const first = await vote(ANNA, round, objection('дорого'))
    tick()
    const lifted = await liftObjection(ANNA, answerOf(first, 'anna').id)
    expect(lifted.items[0]).toMatchObject({ objections: 0, abstentions: 1 })
    const again = await vote(ANNA, round, objection('дорого'))
    expect(again.items[0]).toMatchObject({ objections: 1, abstentions: 0 })
    expect(answerOf(again, 'anna').objection?.status).toBe('no_reply')
  })

  it('EARS-1020: an answer after the article has passed is refused, though its term runs on', async () => {
    const round = await openedOne()
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    const over = await vote(VERA, round, YES)
    expect(over).toMatchObject({
      open: false,
      state: 'accepted',
      overAt: new Date(),
      items: [{ status: 'accepted', passedBy: { cause: 'act', act: 'vote' } }],
    })
    await expectRefusal(vote(ANNA, round, objection('поздно')), /итог/, /EARS-1020/)
    expect(await db.$count(financeBudgetVote)).toBe(3)
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({
      state: 'approved',
      limit: 100n,
    })
  })

  it('EARS-1019/1029: an act on the whole budget leaves the article that has passed as it is', async () => {
    const round = await openedTwo()
    const [first, second] = round.items
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    const passed = await vote(VERA, round, YES)
    expect(passed.items.map(({ status }) => status)).toEqual(['accepted', 'open'])
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({
      state: 'partly_approved',
      limit: 600n,
    })

    tick()
    const against = { answer: 'objection' as const, comment: 'не тот период', version: 1 }
    const said = await castBudgetVotes(ANNA, round.id, { whole: against })
    expect(said.items[0]).toEqual(passed.items[0])
    expect(answerOf(said, 'anna', 1)).toMatchObject({ comment: 'не тот период' })

    // Named, it is refused, and so is the rest of that ballot.
    const late = { lineId: first.lineId, answer: 'abstention' as const }
    const other = { lineId: second.lineId, answer: 'yes' as const }
    await expectRefusal(
      castBudgetVotes(BORIS, round.id, { answers: [other, late] }),
      /«Серверы» уже согласована/,
      /EARS-1029/,
    )
    expect(await db.$count(financeBudgetVote)).toBe(4)
  })

  it('EARS-1020: an answer that waited for the lock until the term passed the article is refused', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES)
    await vote(BORIS, round, YES)
    const waited = await whileLocked(
      round.budgetId,
      () => vote(VERA, round, objection('дорого')),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(refusedWith(/«Серверы» уже согласована/))
    expect(await db.$count(financeBudgetVote)).toBe(2)
    expect((await latest(round)).items).toMatchObject([
      { status: 'accepted', closedAt: DEADLINE, passedBy: { cause: 'time', ended: 'term' } },
      { status: 'open' },
    ])
  })

  it('EARS-1020: so is one that waited while another vote passed the article', async () => {
    const round = await openedOne()
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    const waited = await whileLocked(
      round.budgetId,
      () => vote(ANNA, round, objection('передумала')),
      async (tx) => {
        const voters = await tx.select().from(financeBudgetVoter)
        await tx.insert(financeBudgetVote).values({
          roundId: round.id,
          lineId: round.items[0].lineId,
          voterId: voters.find((voter) => voter.memberId === ids.vera)!.id,
          answer: 'yes',
          votedAt: new Date(),
        })
        tick()
      },
    )
    expect(waited).toMatchObject(refusedWith(/итог/))
    expect(await db.$count(financeBudgetVote)).toBe(3)
  })

  it('EARS-1020: an answer to an amount changed since is refused with the new one', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, YES, YES)
    tick()
    await fixtureWrite((tx) => changeAmount(tx, round, 550n))
    const [first, second] = round.items
    const named = { answers: [{ lineId: first.lineId, answer: 'yes' as const }] }
    const agree = (version: number) => ({ whole: { answer: 'yes' as const, version } })
    for (const ballot of [named, agree(1)]) {
      await expectRefusal(
        castBudgetVotes(BORIS, round.id, ballot),
        /«Серверы» изменили/,
        /5,50/,
        /EARS-1020/,
      )
    }
    // An article whose amount is the same is answered, whatever has changed beside it.
    const other = { answers: [{ lineId: second.lineId, answer: 'yes' as const }] }
    await castBudgetVotes(BORIS, round.id, other)

    const read = await latest(round)
    expect(read).toMatchObject({ openedVersion: 1, version: 2, voters: round.voters })
    expect(read.items).toMatchObject([
      {
        articleName: 'Серверы',
        version: 2,
        amount: 550n,
        putAt: new Date(),
        changeReason: 'нашли дешевле',
        termEndsAt: new Date('2027-03-20T21:00:00Z'),
        yes: 0,
        silent: 3,
      },
      { articleName: 'Дизайн', version: 1, changeReason: null, termEndsAt: DEADLINE, yes: 2 },
    ])
    const agreed = await castBudgetVotes(BORIS, round.id, agree(2))
    expect(agreed.items.map(({ yes }) => yes)).toEqual([1, 2])
  })

  it('EARS-1020: so is one that waited for the lock while the amount was changed', async () => {
    const round = await openedOne()
    const waited = await whileLocked(
      round.budgetId,
      () => castBudgetVotes(ANNA, round.id, { whole: { answer: 'yes', version: 1 } }),
      (tx) => {
        tick()
        return changeAmount(tx, round, 90n)
      },
    )
    expect(waited).toMatchObject(refusedWith(/0,90/))
    expect(await db.$count(financeBudgetVote)).toBe(0)
  })

  it('EARS-1020: a vote that waited in time carries the moment it got the lock', async () => {
    const round = await openedOne()
    const later = after(OPENED, 5 * HOUR)
    await whileLocked(
      round.budgetId,
      () => vote(ANNA, round, YES),
      () => clockAt(later),
    )
    const [stored] = await db.select().from(financeBudgetVote)
    expect(stored.votedAt).toEqual(later)
  })
})

describe('cancelling a vote (spec 746 §B)', () => {
  it('EARS-1021: the author cancels it; its answers are kept and nothing comes into force', async () => {
    const round = await openedOne()
    await vote(ANNA, round, YES)
    await expectAccessRefusal(withdrawBudgetRound(BORIS, round.id), /EARS-1021/)
    tick()
    const withdrawn = await withdrawBudgetRound(AUTHOR, round.id)
    expect(withdrawn).toMatchObject({
      state: 'withdrawn',
      open: false,
      withdrawnAt: new Date(),
      withdrawnBy: 'Автор Бюджета',
      items: [{ status: 'not_accepted', closedAt: new Date() }],
    })
    expect(withdrawn.items[0].votes).toHaveLength(1)
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({
      state: 'draft',
      limit: null,
    })
    await expectRefusal(vote(BORIS, round, YES), /отозвано/, /EARS-1021/)
    await expectRefusal(withdrawBudgetRound(AUTHOR, round.id), /отозвано/)
    await expectRefusal(deleteBudgetDraft(AUTHOR, round.budgetId), /голосован/)
  })

  it('EARS-1021: what has passed stays in force, also when an objection waits long after the term', async () => {
    const round = await openedTwo()
    await vote(BORIS, round, YES, YES)
    await vote(VERA, round, YES, YES)
    await vote(ANNA, round, YES, objection('дорого'))
    clockAt(after(DEADLINE, 1000 * HOUR))
    const cancelled = await withdrawBudgetRound(AUTHOR, round.id)
    expect(cancelled).toMatchObject({
      state: 'partly_accepted',
      open: false,
      items: [{ status: 'accepted' }, { status: 'not_accepted' }],
    })
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({
      state: 'partly_approved',
      limit: 600n,
    })
    await expectRefusal(withdrawBudgetRound(AUTHOR, round.id), /отозвано/)
  })

  it('EARS-1021: a vote whose last article passed while the act waited for the lock is not cancelled', async () => {
    const round = await openedOne()
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    const waited = await whileLocked(
      round.budgetId,
      () => withdrawBudgetRound(AUTHOR, round.id),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(refusedWith(/итог/))
    expect((await latest(round)).state).toBe('accepted')
  })

  it('EARS-1021: an administrator cancels it only once the usual term has run, whatever term was chosen', async () => {
    const round = await open(await drafted([{ categoryId: servers, amount: 100n }]), '2027-04-30')
    expect(round.usualTermEndsAt).toEqual(DEADLINE)
    // Neither the settings of today nor a changed amount moves that day.
    await saveSettings({ votingDays: 30 })
    tick()
    await fixtureWrite((tx) => changeAmount(tx, round, 90n))
    clockAt(after(DEADLINE, -1))
    await expectRefusal(withdrawBudgetRound(ADMIN, round.id), /до конца 8 марта/, /EARS-1021/)
    expect((await latest(round)).open).toBe(true)

    clockAt(DEADLINE)
    for (const actor of [ANNA, APPROVER]) {
      await expectAccessRefusal(withdrawBudgetRound(actor, round.id), /EARS-1021/)
    }
    const nobody = { ...ADMIN, email: 'nobody@example.test' }
    await expectAccessRefusal(withdrawBudgetRound(nobody, round.id), /реестре участников/)
    expect(await withdrawBudgetRound(ADMIN, round.id)).toMatchObject({
      state: 'withdrawn',
      withdrawnBy: 'Администратор',
    })
  })
})

describe('objections and replies (spec 746 §C)', () => {
  it('EARS-1027: only the author of the budget replies, in writing', async () => {
    const round = await objected()
    for (const actor of [ANNA, APPROVER]) {
      await expectAccessRefusal(reply(round, 'обоснование', actor), /EARS-1042/)
    }
    await expectRefusal(reply(round, '  '), /EARS-1027/)
    const replied = await reply(round)
    const reconsiderUntil = after(new Date(), 48 * HOUR)
    expect(answerOf(replied, 'anna')).toMatchObject({
      objection: { status: 'replied', reconsiderUntil },
      replies: [{ body: 'обоснование', author: { name: 'Автор Бюджета' }, repliedAt: new Date() }],
    })
    // A further one is added beside it, and the time to reconsider is still that of the first.
    tick(24 * HOUR)
    const further = answerOf(await reply(round, 'ещё довод'), 'anna')
    expect(further.replies).toHaveLength(2)
    expect(further.objection?.reconsiderUntil).toEqual(reconsiderUntil)
  })

  it('EARS-1027: a reply goes to an objection that stands and to no other answer', async () => {
    const round = await objected()
    await expectRefusal(
      replyToObjection(AUTHOR, answerOf(round, 'boris').id, { body: 'ответ' }),
      /возражени/,
    )
    const old = answerOf(round, 'anna').id
    await vote(ANNA, round, objection('дорого и долго'))
    await expectRefusal(replyToObjection(AUTHOR, old, { body: 'ответ' }), /возражени/)
    await expectRefusal(replyToObjection(AUTHOR, 9999, { body: 'ответ' }), /9999/)
    expect(await db.$count(financeBudgetReply)).toBe(0)
  })

  it('EARS-1025/1027: after a reply and the time to reconsider the majority decides', async () => {
    const round = await objected()
    await reply(round)
    clockAt(after(DEADLINE, -1))
    expect((await latest(round)).items[0]).toMatchObject({ status: 'open', state: 'majority' })
    clockAt(DEADLINE)
    expect((await latest(round)).items[0]).toMatchObject({
      status: 'accepted',
      objections: 1,
      unanswered: 0,
      closedAt: DEADLINE,
      passedBy: { cause: 'time', ended: 'term' },
    })
  })

  it('EARS-1027: without a reply the article never passes, and a first one after the term still counts', async () => {
    const round = await objected()
    clockAt(after(DEADLINE, 1000 * HOUR))
    expect((await latest(round)).items[0]).toMatchObject({ status: 'open', state: 'objection' })
    const replied = await reply(round)
    const over = after(new Date(), 48 * HOUR)
    expect(replied.items[0]).toMatchObject({ status: 'open', state: 'replied' })
    clockAt(after(over, -1))
    expect((await latest(round)).open).toBe(true)
    clockAt(over)
    expect((await latest(round)).items[0]).toMatchObject({
      status: 'accepted',
      closedAt: over,
      passedBy: { cause: 'time', ended: 'reconsideration' },
    })
  })

  it('EARS-1029: a reply that would pass the article is asked about, and again under the lock', async () => {
    const round = await objected()
    await reply(round)
    clockAt(after(OPENED, 72 * HOUR))
    const reworded = await vote(ANNA, round, objection('всё ещё дорого'))
    const voteId = answerOf(reworded, 'anna').id
    await expectAccessRefusal(checkObjectionReply(ANNA, voteId), /EARS-1042/)
    // Her time to reconsider is over, but the term still runs.
    clockAt(after(DEADLINE, -1))
    expect(await checkObjectionReply(AUTHOR, voteId)).toEqual({ passes: [], message: null })

    const waited = await whileLocked(
      round.budgetId,
      () => replyToObjection(AUTHOR, voteId, { body: 'смета' }),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(
      refusedWith(/^Ответ ещё не записан.*«Серверы».*EARS-1029/, 'FinancePassRefusal'),
    )
    expect(await db.$count(financeBudgetReply)).toBe(1)

    const { passes, message } = await checkObjectionReply(AUTHOR, voteId)
    expect(passes).toEqual([{ lineId: round.items[0].lineId, articleName: 'Серверы' }])
    expect(message).toMatch(/«Серверы».*EARS-1029/)
    const passAccepted = passes.map(({ lineId }) => lineId)
    const passed = await replyToObjection(AUTHOR, voteId, { body: 'смета', passAccepted })
    expect(passed.items[0]).toMatchObject({
      status: 'accepted',
      closedAt: DEADLINE,
      passedBy: { cause: 'act', act: 'reply' },
    })
    await expectRefusal(reply(round), /итог/, /EARS-1029/)
  })

  it('EARS-1027: only the objector lifts the objection, and then counts as an abstention', async () => {
    const round = await objected()
    const voteId = answerOf(round, 'anna').id
    for (const actor of [BORIS, AUTHOR, APPROVER]) {
      await expectAccessRefusal(liftObjection(actor, voteId), /EARS-1027/)
    }
    tick()
    const lifted = await liftObjection(ANNA, voteId, { passAccepted: everyLine(round) })
    // Everybody has answered and no objection is left, so the article passes with this act.
    expect(lifted.items[0]).toMatchObject({
      status: 'accepted',
      passedBy: { cause: 'act', act: 'lifting' },
      yes: 2,
      abstentions: 1,
    })
    expect(answerOf(lifted, 'anna')).toMatchObject({
      objection: null,
      lifting: { liftedAt: new Date() },
    })
    await expectRefusal(liftObjection(ANNA, voteId), /итог/)
  })
})

describe('who votes (spec 746 §E)', () => {
  it('EARS-1043: an investor, an author and a co-author vote; nobody else, whatever the role', async () => {
    const round = await openedOne()
    for (const actor of [GLEB, DINA, AUTHOR, APPROVER, ADMIN]) {
      await expectAccessRefusal(vote(actor, round, YES), /EARS-1043/)
    }
    await expectAccessRefusal(vote(signedIn('stranger'), round, YES), /реестре участников/)
    await expectAccessRefusal(vote({ ...ANNA, roles: [] }, round, YES), /platform-user/)
    expect(await db.$count(financeBudgetVote)).toBe(0)
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    expect((await vote(VERA, round, YES)).items[0].yes).toBe(3)
  })

  it('EARS-1043: the author of the budget votes with a voting role, like anyone else', async () => {
    await assign(['author', 'co_author'])
    const round = await openedOne()
    expect(round.needed).toBe(3)
    expect((await vote(AUTHOR, round, YES)).items[0].yes).toBe(1)
  })

  it('EARS-1043: before a vote opens it is known who would vote today and how many yes votes it takes', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const voter = (who: Person, kind: string) => ({
      memberId: ids[who],
      name: PEOPLE[who],
      roles: [{ kind, projectId: project, projectName: 'Проект X' }],
    })
    expect(await getRoundPreview(DINA, budget.id)).toEqual({
      voters: [voter('anna', 'investor'), voter('boris', 'author'), voter('vera', 'co_author')],
      needed: 2,
      settings: DEFAULT_APPROVAL_SETTINGS,
      deadline: { earliest: '2027-03-03', offered: '2027-03-08', latest: '2027-04-30' },
      lateTerm: null,
      obstacles: [],
    })
    expect(await getBudgetRound(DINA, budget.id)).toBeNull()
    await open(budget)
    expect(await getRoundPreview(DINA, budget.id)).toBeNull()
    expect(await getRoundPreview(DINA, 9999)).toBeNull()
    await expectAccessRefusal(getRoundPreview({ ...DINA, roles: [] }, budget.id), /EARS-1044/)
    await expectAccessRefusal(getBudgetRound({ ...DINA, roles: [] }, budget.id), /EARS-1044/)
  })

  it('EARS-1043: with fewer voters than the setting the vote does not open, and says who assigns roles', async () => {
    const lonely = (await createProject(ADMIN, { name: 'Проект Y' })).id
    await assign(['anna', 'investor', 'Проект Y'], ['gleb', 'contractor', 'Проект Y'])
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { projectId: lonely })
    await expectRefusal(open(budget), /EARS-1043/, /администратор/)
    expect((await getRoundPreview(AUTHOR, budget.id))?.obstacles).toHaveLength(1)
    await assign(['dina', 'author', 'Проект Y'])
    expect((await open(budget)).voters.map((voter) => voter.name)).toEqual(['Анна', 'Дина'])
  })

  it('EARS-1041/1134: a role ended, a role added and a member deactivated change neither the list nor the number needed', async () => {
    const round = await openedOne()
    const { rows } = await db.execute<{ id: number }>(
      sql`select id from core.finance_participation where member_id = ${ids.anna}`,
    )
    await changeRoles({ act: 'end', number: rows[0].id, lastDay: '2027-03-01' })
    await assign(['dina', 'investor'], ['gleb', 'co_author'])
    await fixtureWrite((tx) =>
      tx.execute(sql`update core.member set status = 'inactive' where id = ${ids.boris}`),
    )
    clockAt(after(OPENED, 24 * HOUR))

    for (const actor of [DINA, GLEB]) {
      await expectAccessRefusal(vote(actor, round, YES), /EARS-1043/)
    }
    await vote(ANNA, round, YES)
    const read = await vote(BORIS, round, YES)
    expect(read.voters.map((voter) => voter.name)).toEqual(['Анна', 'Борис', 'Вера'])
    expect(read.voters).toEqual(round.voters)
    expect(read).toMatchObject({ needed: 2, items: [{ yes: 2, voters: 3, silent: 1 }] })
  })

  it('EARS-1041: for BBM as a whole everyone with a voting role on any project is on the list once', async () => {
    await createProject(ADMIN, { name: 'Проект Y' })
    await assign(['anna', 'author', 'Проект Y'], ['dina', 'investor', 'Проект Y'])
    const fund = await fundProjectId()
    const round = await open(
      await drafted([{ categoryId: servers, amount: 100n }], { projectId: fund }),
    )
    expect(round.voters.map((voter) => voter.name)).toEqual(['Анна', 'Борис', 'Вера', 'Дина'])
    expect(round.voters[0].roles).toEqual([
      { kind: 'investor', projectId: project, projectName: 'Проект X' },
      expect.objectContaining({ kind: 'author', projectName: 'Проект Y' }),
    ])
    expect(round.needed).toBe(3)
  })

  it('EARS-1043: with another author appointed during the vote the rights pass, and the proposal keeps the old name', async () => {
    const round = await objected()
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    await expectAccessRefusal(reply(round), /Дина/)
    await expectAccessRefusal(withdrawBudgetRound(AUTHOR, round.id), /EARS-1021/)

    const replied = await reply(round, 'обоснование', DINA)
    expect(answerOf(replied, 'anna').replies).toMatchObject([{ author: { name: 'Дина' } }])
    expect(replied.author).toEqual({ id: ids.author, name: 'Автор Бюджета' })
    expect(await withdrawBudgetRound(DINA, round.id)).toMatchObject({
      state: 'withdrawn',
      withdrawnBy: 'Дина',
      author: { id: ids.author },
    })
  })
})

describe('the settings a proposal keeps (spec 746 §E)', () => {
  const OTHER: ApprovalSettings = {
    votingDays: 5,
    minVotingDays: 2,
    reactionDays: 1,
    minVoters: 3,
  }

  it('EARS-1048: a change of the settings moves nothing of an open proposal; the next one takes the new values', async () => {
    const round = await objected()
    await saveSettings(OTHER)
    expect(await getBudgetRound(ANNA, round.budgetId)).toMatchObject({
      deadlineOn: '2027-03-08',
      settings: DEFAULT_APPROVAL_SETTINGS,
    })

    // One day to reconsider under the new settings, two under its own.
    clockAt(after(DEADLINE, 71 * HOUR))
    const replied = await reply(round)
    expect(answerOf(replied, 'anna').objection?.reconsiderUntil).toEqual(
      after(new Date(), 48 * HOUR),
    )

    clockAt(after(DEADLINE, 130 * HOUR))
    expect((await getBudgetRound(ANNA, round.budgetId))?.state).toBe('accepted')
    const next = await drafted([{ categoryId: servers, amount: 1n }], {
      startsOn: '2028-01-01',
      endsOn: '2028-12-31',
    })
    // It is 14 March in Moscow.
    expect(await open(next)).toMatchObject({ settings: OTHER, deadlineOn: '2027-03-19' })
  })

  it('EARS-1048: an opening waits for a save of the settings under way, and then takes them and the moment', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    let opening: Promise<BudgetRoundView> | undefined
    await fixtureWrite(async (tx) => {
      await tx.update(financeApprovalSettings).set({ votingDays: 5 })
      opening = open(budget)
      await untilSomebodyWaits()
      clockAt(after(OPENED, 24 * HOUR))
    })
    expect(await opening).toMatchObject({
      openedAt: after(OPENED, 24 * HOUR),
      deadlineOn: '2027-03-07',
      settings: { votingDays: 5 },
    })
  })
})
