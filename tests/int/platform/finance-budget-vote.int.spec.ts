// @vitest-environment node
import { eq, sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  appointBudgetAuthor,
  castBudgetVotes,
  changeParticipations,
  createBudget,
  createCategory,
  createCurrency,
  createProject,
  createVotedBudget,
  DEFAULT_APPROVAL_SETTINGS,
  deleteBudgetDraft,
  FinanceAccessRefusal,
  FinanceRefusal,
  FinanceStaleDraftRefusal,
  getBudgetRound,
  getVotedBudget,
  getRoundPreview,
  liftObjection,
  moveRoundDeadline,
  openBudgetRound,
  rejectReply,
  replyToObjection,
  retireReferenceRow,
  saveBudgetDraft,
  updateCategory,
  withdrawBudgetRound,
  type ApprovalSettings,
  type BudgetRoundView,
  type FinanceActor,
  type VotedBudgetView,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetReaction,
  financeBudgetReply,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import {
  ADMIN,
  APPROVER,
  fixtureWrite,
  fundProjectId,
  seedMember,
  truncateFinanceTables,
} from './finance-helpers'

/**
 * The acts of a vote — spec 746 §B, §C, §E (issue #768), against the really migrated
 * database. Invented people, articles and figures.
 *
 * Only `Date` is replaced, so the clock stands where a test puts it: the round opens
 * on 1 March 2027 at noon in Moscow. A vote and a reply move it a minute on first.
 */
const db = getPlatformDb()
const OPENED = new Date('2027-03-01T09:00:00Z')
/** The end of 8 March in Moscow: seven days ahead of the opening. */
const DEADLINE = new Date('2027-03-08T21:00:00Z')
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const after = (from: Date, ms: number) => new Date(from.getTime() + ms)

const PEOPLE = {
  author: 'Автор Бюджета',
  anna: 'Анна',
  boris: 'Борис',
  vera: 'Вера',
  gleb: 'Глеб',
  dina: 'Дина',
}
type Person = keyof typeof PEOPLE
const mail = (who: string) => `${who}@example.test`
const signedIn = (who: string): FinanceActor => ({ email: mail(who), roles: ['platform-user'] })
const AUTHOR = signedIn('author')
/** An investor, an author and a co-author of the project. */
const ANNA = signedIn('anna')
const BORIS = signedIn('boris')
const VERA = signedIn('vera')
/** A contractor of the project, and a member with no role on it. */
const GLEB = signedIn('gleb')
const DINA = signedIn('dina')

let ids: Record<Person, number>
let project: number
let servers: number
let design: number

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: OPENED })
  await truncateFinanceTables()
  await saveSettings(DEFAULT_APPROVAL_SETTINGS)
  const seeded: Partial<Record<Person, number>> = {}
  for (const [who, name] of Object.entries(PEOPLE)) {
    seeded[who as Person] = await seedMember(mail(who), name)
  }
  ids = seeded as Record<Person, number>
  await seedMember(ADMIN.email, 'Администратор')
  await seedMember(APPROVER.email, 'Финансист')
  await createCurrency(ADMIN, { code: 'RUB', name: 'Рубль', precision: 2 })
  project = (await createProject(ADMIN, { name: 'Проект X' })).id
  servers = (await createCategory(ADMIN, { name: 'Серверы', allocable: false })).id
  design = (await createCategory(ADMIN, { name: 'Дизайн', allocable: false })).id
  await createBudget(APPROVER, {
    name: 'Общий лимит',
    limitAmount: 9_000_00n,
    currency: 'RUB',
    startsOn: '2026-01-01',
  })
  await assign(
    ['anna', 'investor'],
    ['boris', 'author'],
    ['vera', 'co_author'],
    ['gleb', 'contractor'],
  )
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(async () => {
  await saveSettings(DEFAULT_APPROVAL_SETTINGS)
  await closePlatformDb()
})

const clockAt = (moment: Date) => vi.setSystemTime(moment)
const tick = (ms = MINUTE) => clockAt(after(new Date(), ms))

function saveSettings(values: Partial<ApprovalSettings>) {
  return fixtureWrite((tx) => tx.update(financeApprovalSettings).set(values))
}

const changeRoles = (...changes: unknown[]) =>
  changeParticipations(ADMIN, changes, { source: 'cli:finance-participation', apply: true })

const assign = (...roles: [who: Person, role: string, project?: string][]) =>
  changeRoles(
    ...roles.map(([who, role, on = 'Проект X']) => ({
      act: 'add',
      member: mail(who),
      project: on,
      role,
      from: '2027-01-01',
      basis: 'решение владельца',
    })),
  )

type Line = { categoryId: number | null; amount: bigint; note?: string }

async function drafted(
  lines: Line[],
  more: { total?: bigint; projectId?: number; startsOn?: string; endsOn?: string } = {},
): Promise<VotedBudgetView> {
  const budget = await createVotedBudget(APPROVER, {
    name: 'Бюджет X',
    projectId: more.projectId ?? project,
    startsOn: more.startsOn ?? '2027-01-01',
    endsOn: more.endsOn ?? '2027-12-31',
    currency: 'RUB',
    authorMemberId: ids.author,
  })
  const total = more.total ?? lines.reduce((sum, line) => sum + line.amount, 0n)
  return saveBudgetDraft(AUTHOR, budget.id, { version: budget.draft!.version, total, lines })
}

const open = (budget: VotedBudgetView, deadlineOn?: string, actor = AUTHOR) =>
  openBudgetRound(actor, budget.id, { version: budget.draft!.version, deadlineOn })

const openedOne = async () => open(await drafted([{ categoryId: servers, amount: 100n }]))
const openedTwo = async () =>
  open(
    await drafted([
      { categoryId: servers, amount: 600n },
      { categoryId: design, amount: 400n },
    ]),
  )

type Given = { answer: 'yes' | 'yes_with_wish' | 'objection' | 'abstention'; comment?: string }
const YES: Given = { answer: 'yes' }
const objection = (comment: string): Given => ({ answer: 'objection', comment })

/** The answers of one person to the items, in the order of the items. */
function vote(actor: FinanceActor, round: BudgetRoundView, ...given: Given[]) {
  tick()
  return castBudgetVotes(
    actor,
    round.id,
    given.map((one, index) => ({ lineId: round.items[index].lineId, ...one })),
  )
}

/** The answer of one person that counts on one item. */
const answerOf = (round: BudgetRoundView, who: Person, item = 0) =>
  round.items[item].votes.find((one) => one.current && one.memberId === ids[who])!

/** One article: Boris and Vera say yes and Anna objects. */
async function objected() {
  const round = await openedOne()
  await vote(BORIS, round, YES)
  await vote(VERA, round, YES)
  return vote(ANNA, round, objection('дорого'))
}

/** A written reply to Anna's objection. */
function reply(round: BudgetRoundView, body = 'обоснование', actor = AUTHOR) {
  tick()
  return replyToObjection(actor, answerOf(round, 'anna').id, body)
}

async function refusalOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (error) {
    return error as Error
  }
  throw new Error('expected a refusal')
}

async function expectRefusal(promise: Promise<unknown>, ...words: RegExp[]) {
  const refusal = await refusalOf(promise)
  expect(refusal).toBeInstanceOf(FinanceRefusal)
  for (const word of words) expect(refusal.message).toMatch(word)
}

async function expectAccessRefusal(promise: Promise<unknown>, ...words: RegExp[]) {
  const refusal = await refusalOf(promise)
  expect(refusal).toBeInstanceOf(FinanceAccessRefusal)
  for (const word of words) expect(refusal.message).toMatch(word)
}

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

const refusedWith = (word: RegExp) => ({
  status: 'rejected',
  reason: { name: 'FinanceRefusal', message: expect.stringMatching(word) },
})

describe('opening the first round (spec 746 §B)', () => {
  it('EARS-1015: the author opens it, and the budget is in approval', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    for (const actor of [ADMIN, APPROVER, ANNA]) {
      await expectAccessRefusal(open(budget, undefined, actor), /Автор Бюджета/, /EARS-1042/)
    }
    const round = await open(budget)
    expect(round).toMatchObject({ number: 1, version: 1, stage: 'voting', openedAt: OPENED })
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
    expect(await open(again)).toMatchObject({ number: 1, version: 2, stage: 'voting' })
  })
})

describe('the deadline (spec 746 §B)', () => {
  it('EARS-1017: by default it is seven days ahead, and the round runs to the end of that Moscow day', async () => {
    const round = await openedOne()
    expect(round.deadlineOn).toBe('2027-03-08')
    clockAt(after(DEADLINE, -MINUTE - 1))
    expect((await vote(ANNA, round, YES)).stage).toBe('voting')
    clockAt(after(DEADLINE, -MINUTE))
    await expectRefusal(vote(BORIS, round, YES), /EARS-1020/)
  })

  it('EARS-1017: the day is the Moscow one, also while UTC still has the day before', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    clockAt(new Date('2027-03-01T21:00:00Z'))
    expect((await open(budget)).deadlineOn).toBe('2027-03-09')
  })

  it('EARS-1017: it is at least one full day ahead and not after the last day of the period', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-20' })
    await expectRefusal(open(budget, '2027-03-01'), /2027-03-02/, /EARS-1017/)
    await expectRefusal(open(budget, '2027-03-21'), /2027-03-20/, /EARS-1017/)
    await expectRefusal(open(budget, 'завтра'), /ГГГГ-ММ-ДД/)
    expect((await open(budget, '2027-03-02')).deadlineOn).toBe('2027-03-02')
  })

  it('EARS-1017: where seven days would end after the period, its last day is offered instead', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-04' })
    expect((await getRoundPreview(AUTHOR, budget.id))?.deadline).toEqual({
      earliest: '2027-03-02',
      offered: '2027-03-04',
      latest: '2027-03-04',
    })
    expect((await open(budget)).deadlineOn).toBe('2027-03-04')
  })

  it('EARS-1017: with fewer days left than the shortest term the round does not open', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }], { endsOn: '2027-03-01' })
    expect(await getRoundPreview(AUTHOR, budget.id)).toMatchObject({
      deadline: null,
      obstacles: [expect.stringMatching(/EARS-1017/)],
    })
    await expectRefusal(open(budget), /2027-03-01/, /EARS-1017/)
  })

  it('EARS-1017: the author moves it later, and the round shows each move', async () => {
    const round = await openedOne()
    expect(round.deadlineMoves).toEqual([])
    await expectAccessRefusal(moveRoundDeadline(ANNA, round.id, '2027-03-10'), /EARS-1042/)
    for (const day of ['2027-03-07', '2027-03-08']) {
      await expectRefusal(moveRoundDeadline(AUTHOR, round.id, day), /2027-03-08/, /EARS-1017/)
    }
    await expectRefusal(moveRoundDeadline(AUTHOR, round.id, '2028-01-01'), /2027-12-31/)

    await moveRoundDeadline(AUTHOR, round.id, '2027-03-10')
    const moved = await moveRoundDeadline(AUTHOR, round.id, '2027-12-31')
    expect(moved.deadlineOn).toBe('2027-12-31')
    expect(moved.deadlineMoves).toMatchObject([
      { from: '2027-03-08', to: '2027-03-10', by: 'Автор Бюджета' },
      { from: '2027-03-10', to: '2027-12-31', by: 'Автор Бюджета' },
    ])
    clockAt(after(DEADLINE, HOUR))
    expect((await vote(ANNA, round, YES)).stage).toBe('voting')
  })

  it('EARS-1017: a deadline that passed while the act waited for the lock is not moved', async () => {
    const round = await objected()
    const waited = await whileLocked(
      round.budgetId,
      () => moveRoundDeadline(AUTHOR, round.id, '2027-03-20'),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(refusedWith(/EARS-1017/))
    expect((await getBudgetRound(ANNA, round.budgetId))?.deadlineOn).toBe('2027-03-08')
  })

  it('EARS-1017: nor is that of a round that already has its result', async () => {
    const round = await openedOne()
    for (const actor of [ANNA, BORIS, VERA]) await vote(actor, round, YES)
    await expectRefusal(moveRoundDeadline(AUTHOR, round.id, '2027-03-20'), /итог/)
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
      objection: { status: 'no_reply', rejectUntil: null },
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
    await expectRefusal(castBudgetVotes(ANNA, round.id, [foreign]), /EARS-1018/)
    await expectRefusal(castBudgetVotes(ANNA, round.id, [own, own]), /дважды/)
    await expectRefusal(castBudgetVotes(ANNA, round.id, []), /EARS-1018/)
    await expectRefusal(castBudgetVotes(ANNA, 9999, [own]), /9999/)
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

  it('EARS-1020: a changed text of a standing objection needs a new reply, and the 48 hours start again', async () => {
    const replied = await reply(await objected())
    clockAt(after(DEADLINE, -2 * HOUR))
    const reworded = await vote(ANNA, replied, objection('дорого и долго'))
    expect(answerOf(reworded, 'anna').objection?.status).toBe('no_reply')
    clockAt(after(DEADLINE, -HOUR - MINUTE))
    const again = await reply(reworded, 'новый ответ')
    expect(answerOf(again, 'anna').objection).toEqual({
      status: 'replied',
      rejectUntil: after(DEADLINE, 47 * HOUR),
    })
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

  it('EARS-1020: a vote after the result is refused, though the deadline is days away', async () => {
    const round = await openedOne()
    for (const actor of [ANNA, BORIS]) await vote(actor, round, YES)
    const over = await vote(VERA, round, YES)
    expect(over).toMatchObject({ stage: 'finished', finishedBy: { cause: 'act', act: 'vote' } })
    expect(over.items[0].accepted).toBe(true)
    await expectRefusal(vote(ANNA, round, objection('поздно')), /итог/, /EARS-1020/)
    expect(await db.$count(financeBudgetVote)).toBe(3)
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({
      state: 'approved',
      limit: 100n,
    })
  })

  it('EARS-1020: a vote that waited for the lock past the deadline is refused', async () => {
    const round = await openedOne()
    const waited = await whileLocked(
      round.budgetId,
      () => vote(ANNA, round, YES),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(refusedWith(/EARS-1020/))
    expect(await db.$count(financeBudgetVote)).toBe(0)
  })

  it('EARS-1020: so is one that waited while another vote gave the round its result', async () => {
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

describe('withdrawing a round (spec 746 §B)', () => {
  it('EARS-1021: the author withdraws it; its votes are kept and nothing comes into force', async () => {
    const round = await openedOne()
    await vote(ANNA, round, YES)
    await expectAccessRefusal(withdrawBudgetRound(BORIS, round.id), /EARS-1042/)
    tick()
    const withdrawn = await withdrawBudgetRound(AUTHOR, round.id)
    expect(withdrawn).toMatchObject({ stage: 'withdrawn', withdrawnAt: new Date() })
    expect(withdrawn.items[0].votes).toHaveLength(1)
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({
      state: 'draft',
      limit: null,
    })
    await expectRefusal(vote(BORIS, round, YES), /отозван/)
    await expectRefusal(withdrawBudgetRound(AUTHOR, round.id), /отозван/)
    await expectRefusal(deleteBudgetDraft(AUTHOR, round.budgetId), /голосован/)
  })

  it('EARS-1021: it may be withdrawn while an objection still waits for its answer', async () => {
    const round = await objected()
    clockAt(after(DEADLINE, HOUR))
    expect((await getBudgetRound(ANNA, round.budgetId))?.stage).toBe('answering')
    expect((await withdrawBudgetRound(AUTHOR, round.id)).stage).toBe('withdrawn')
  })

  it('EARS-1021: a round that got its result while the act waited for the lock is not withdrawn', async () => {
    const round = await openedOne()
    const waited = await whileLocked(
      round.budgetId,
      () => withdrawBudgetRound(AUTHOR, round.id),
      () => clockAt(DEADLINE),
    )
    expect(waited).toMatchObject(refusedWith(/итог/))
    expect((await getBudgetRound(ANNA, round.budgetId))?.stage).toBe('finished')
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
    expect(answerOf(replied, 'anna')).toMatchObject({
      objection: { status: 'replied', rejectUntil: DEADLINE },
      replies: [{ body: 'обоснование', author: { name: 'Автор Бюджета' }, repliedAt: new Date() }],
    })
    // A further one is added beside it, and the time to react is still that of the first.
    clockAt(after(DEADLINE, -HOUR))
    const further = answerOf(await reply(round, 'ещё довод'), 'anna')
    expect(further.replies).toHaveLength(2)
    expect(further.objection?.rejectUntil).toEqual(DEADLINE)
  })

  it('EARS-1027: a reply goes to an objection that stands and to no other answer', async () => {
    const round = await objected()
    await expectRefusal(replyToObjection(AUTHOR, answerOf(round, 'boris').id, 'ответ'), /возражени/)
    const old = answerOf(round, 'anna').id
    await vote(ANNA, round, objection('дорого и долго'))
    await expectRefusal(replyToObjection(AUTHOR, old, 'ответ'), /возражени/)
    await expectRefusal(replyToObjection(AUTHOR, 9999, 'ответ'), /9999/)
    expect(await db.$count(financeBudgetReply)).toBe(0)
  })

  it('EARS-1027: the objector alone rejects a reply, once, and the rejection survives a rewording', async () => {
    const replied = await reply(await objected())
    const replyId = answerOf(replied, 'anna').replies[0].id
    tick()
    for (const actor of [BORIS, AUTHOR, APPROVER]) {
      await expectAccessRefusal(rejectReply(actor, replyId), /EARS-1027/)
    }
    const rejected = await rejectReply(ANNA, replyId)
    expect(answerOf(rejected, 'anna').objection?.status).toBe('rejected')
    await expectRefusal(rejectReply(ANNA, replyId), /уже/)
    const reworded = await vote(ANNA, replied, objection('всё ещё дорого'))
    const again = await reply(reworded, 'ещё довод')
    expect(answerOf(again, 'anna').objection?.status).toBe('rejected')
    expect(await db.$count(financeBudgetReaction)).toBe(1)
  })

  it('EARS-1027: a reply is rejected within 48 hours of the first reply and not after', async () => {
    const round = await objected()
    clockAt(after(DEADLINE, HOUR - MINUTE))
    const replyId = answerOf(await reply(round), 'anna').replies[0].id
    const over = after(DEADLINE, 49 * HOUR)
    const waited = await whileLocked(
      round.budgetId,
      () => rejectReply(ANNA, replyId),
      () => clockAt(over),
    )
    expect(waited).toMatchObject(refusedWith(/итог/))
    clockAt(after(over, -1))
    expect(answerOf(await rejectReply(ANNA, replyId), 'anna').objection?.status).toBe('rejected')
  })

  it('EARS-1027: only the objector lifts the objection, and then counts as an abstention', async () => {
    const round = await objected()
    const voteId = answerOf(round, 'anna').id
    for (const actor of [BORIS, AUTHOR, APPROVER]) {
      await expectAccessRefusal(liftObjection(actor, voteId), /EARS-1027/)
    }
    tick()
    const lifted = await liftObjection(ANNA, voteId)
    // Everybody has answered and nothing is left unanswered, so this act ends the round.
    expect(lifted).toMatchObject({ stage: 'finished', finishedBy: { act: 'reaction' } })
    expect(lifted.items[0]).toMatchObject({ accepted: true, yes: 2, abstentions: 1 })
    expect(answerOf(lifted, 'anna')).toMatchObject({
      objection: null,
      reactions: [{ kind: 'objection_withdrawn', reactedAt: new Date() }],
    })
    await expectRefusal(liftObjection(ANNA, voteId), /итог/)
  })

  it('EARS-1028: after the deadline votes are closed, and a reply and a lifting still count', async () => {
    const round = await objected()
    clockAt(after(DEADLINE, HOUR))
    await expectRefusal(vote(ANNA, round, YES), /EARS-1020/)
    expect((await reply(round)).stage).toBe('answering')
    const lifted = await liftObjection(ANNA, answerOf(round, 'anna').id)
    expect(lifted).toMatchObject({ stage: 'finished', items: [{ accepted: true }] })
  })

  it('EARS-1028: a first reply three days after the deadline is too late', async () => {
    const round = await objected()
    clockAt(after(DEADLINE, 72 * HOUR - MINUTE))
    await expectRefusal(reply(round), /итог/)
    clockAt(after(DEADLINE, 72 * HOUR - MINUTE - 1))
    expect((await reply(round)).stage).toBe('answering')
  })

  it('EARS-1028: an article without a majority has no answering stage', async () => {
    const round = await openedTwo()
    await vote(BORIS, round, YES, YES)
    await vote(VERA, round, YES)
    const read = await vote(ANNA, round, objection('дорого'), objection('зачем'))
    clockAt(after(DEADLINE, HOUR))
    const [waits, lost] = [0, 1].map((item) => answerOf(read, 'anna', item).id)
    await expectRefusal(replyToObjection(AUTHOR, lost, 'ответ'), /«Дизайн»/, /EARS-1028/)
    await expectRefusal(liftObjection(ANNA, lost), /«Дизайн»/, /EARS-1028/)
    const replied = await replyToObjection(AUTHOR, waits, 'ответ')
    expect(replied.items.map((item) => item.open)).toEqual([true, false])
  })

  it('EARS-1027/1134: the repeat round keeps the first list, and a reply there is enough and not rejected', async () => {
    const first = await objected()
    clockAt(after(DEADLINE, 73 * HOUR))
    // Opening it is #770, so this one is put in by hand.
    await fixtureWrite(async (tx) => {
      const [stored] = await tx.select().from(financeBudgetRound)
      const [repeat] = await tx
        .insert(financeBudgetRound)
        .values({
          proposalId: stored.proposalId,
          roundNumber: 2,
          versionNumber: 2,
          openedAt: new Date(),
          deadlineOn: '2027-03-20',
          projectId: stored.projectId,
          startsOn: stored.startsOn,
          endsOn: stored.endsOn,
        })
        .returning()
      await tx.insert(financeBudgetLine).values({
        proposalId: stored.proposalId,
        roundId: repeat.id,
        categoryId: servers,
        articleName: 'Серверы',
        amount: 90n,
      })
    })
    await assign(['dina', 'investor'])
    const round = (await getBudgetRound(ANNA, first.budgetId))!
    expect(round).toMatchObject({ number: 2, version: 2, needed: 2, voters: first.voters })
    await expectAccessRefusal(vote(DINA, round, YES), /EARS-1043/)
    const answer = answerOf(await reply(await vote(ANNA, round, objection('дорого'))), 'anna')
    expect(answer.objection).toEqual({ status: 'answered', rejectUntil: null })
    await expectRefusal(rejectReply(ANNA, answer.replies[0].id), /повторн/, /EARS-1027/)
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

  it('EARS-1043: before a round opens it is known who would vote today and how many yes votes it takes', async () => {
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
      deadline: { earliest: '2027-03-02', offered: '2027-03-08', latest: '2027-12-31' },
      obstacles: [],
    })
    expect(await getBudgetRound(DINA, budget.id)).toBeNull()
    await open(budget)
    expect(await getRoundPreview(DINA, budget.id)).toBeNull()
    expect(await getRoundPreview(DINA, 9999)).toBeNull()
    await expectAccessRefusal(getRoundPreview({ ...DINA, roles: [] }, budget.id), /EARS-1044/)
    await expectAccessRefusal(getBudgetRound({ ...DINA, roles: [] }, budget.id), /EARS-1044/)
  })

  it('EARS-1043: with fewer voters than the setting the round does not open, and says who assigns roles', async () => {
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

  it('EARS-1043: with another author appointed during the round the rights pass, and the proposal keeps the old name', async () => {
    const round = await objected()
    await appointBudgetAuthor(ADMIN, round.budgetId, ids.dina)
    await expectAccessRefusal(reply(round), /Дина/)
    await expectAccessRefusal(moveRoundDeadline(AUTHOR, round.id, '2027-03-10'), /Дина/)
    await expectAccessRefusal(withdrawBudgetRound(AUTHOR, round.id), /Дина/)

    const replied = await reply(round, 'обоснование', DINA)
    expect(answerOf(replied, 'anna').replies).toMatchObject([{ author: { name: 'Дина' } }])
    expect(replied.author).toEqual({ id: ids.author, name: 'Автор Бюджета' })
    await moveRoundDeadline(DINA, round.id, '2027-03-10')
    expect(await withdrawBudgetRound(DINA, round.id)).toMatchObject({
      stage: 'withdrawn',
      author: { id: ids.author },
    })
  })
})

describe('the settings a proposal keeps (spec 746 §E)', () => {
  const OTHER: ApprovalSettings = {
    votingDays: 5,
    minVotingDays: 2,
    replyDays: 1,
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

    // One day to reply under the new settings, three under its own; then one day to
    // react, or two.
    clockAt(after(DEADLINE, 71 * HOUR))
    const replied = await reply(round)
    expect(answerOf(replied, 'anna').objection?.rejectUntil).toEqual(after(new Date(), 48 * HOUR))

    clockAt(after(DEADLINE, 130 * HOUR))
    expect((await getBudgetRound(ANNA, round.budgetId))?.items[0].accepted).toBe(true)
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
