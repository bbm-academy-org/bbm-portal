// @vitest-environment node
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  changeBudgetDetails,
  changeOpenAmount,
  createProject,
  DEFAULT_APPROVAL_SETTINGS,
  FinanceStaleDraftRefusal,
  getBudgetBoard,
  listVotedBudgets,
  retireReferenceRow,
  saveBudgetDraft,
  startBudgetOver,
  withdrawBudgetRound,
  type BudgetRoundView,
  type VotedBudgetView,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeBudgetProposal } from '@/lib/platform/db/schema/finance/finance-budget-proposal'

import { ADMIN, APPROVER } from './finance-helpers'
import {
  after,
  ANNA,
  assign,
  AUTHOR,
  BORIS,
  clockAt,
  DEADLINE,
  design,
  drafted,
  expectAccessRefusal,
  expectRefusal,
  objection,
  open,
  openedTwo,
  project,
  refusalOf,
  saveSettings,
  seedVote,
  servers,
  tick,
  vote,
  YES,
} from './finance-vote-fixture'

/**
 * Starting over after a vote cancelled with nothing in force — spec 746 EARS-1004 (issue #770),
 * against the really migrated database. Invented people, articles and figures.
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

const boardOf = async (id: number) => (await getBudgetBoard(AUTHOR, id))!
const detailsOf = (budget: VotedBudgetView) => ({
  version: budget.draft!.version,
  name: budget.name,
  projectId: budget.project.id,
  startsOn: budget.startsOn,
  endsOn: budget.endsOn,
  currency: budget.currency,
})

/** Two articles; Anna objects to the first. Then the author cancels. */
async function cancelled(): Promise<BudgetRoundView> {
  const round = await openedTwo()
  await vote(ANNA, round, objection('дорого'), YES)
  tick()
  return withdrawBudgetRound(AUTHOR, round.id)
}

describe('starting over (spec 746 §A)', () => {
  it('EARS-1004: the new draft holds the previous total and lines, each with its last amount', async () => {
    const noted = [
      { categoryId: servers, amount: 600n, note: 'оценка в долларах' },
      { categoryId: design, amount: 300n },
      { categoryId: null, amount: 100n },
    ]
    const round = await open(await drafted(noted))
    const amounts = [450n, 0n].entries()
    for (const [item, amount] of amounts) {
      tick()
      const { lineId } = round.items[item]
      await changeOpenAmount(AUTHOR, round.id, { lineId, amount, reason: 'дорого' })
    }
    tick()
    await withdrawBudgetRound(AUTHOR, round.id)
    const again = await startBudgetOver(AUTHOR, round.budgetId)
    expect(again).toMatchObject({
      state: 'draft',
      limit: null,
      draft: {
        total: 1000n,
        // What was given up inside the vote stays there.
        undistributed: 450n,
        lines: [
          { categoryId: servers, amount: 450n, note: 'оценка в долларах' },
          { categoryId: design, amount: 0n },
          { categoryId: null, amount: 100n },
        ],
      },
    })
  })

  it('EARS-1004: all of it is edited and voted on anew, and the first vote stays in the history', async () => {
    const first = await cancelled()
    expect((await boardOf(first.budgetId)).rights).toMatchObject({ startOver: true })
    // A voter from now on, so the new vote takes a list of its own.
    await assign(['dina', 'investor'])
    const draft = await startBudgetOver(AUTHOR, first.budgetId)
    const moved = await changeBudgetDetails(AUTHOR, draft.id, {
      ...detailsOf(draft),
      startsOn: '2027-02-01',
      endsOn: '2027-06-30',
    })
    expect(moved).toMatchObject({ startsOn: '2027-02-01', endsOn: '2027-06-30' })
    const saved = await saveBudgetDraft(AUTHOR, draft.id, {
      version: moved.draft!.version,
      total: 900n,
      lines: [
        { categoryId: servers, amount: 500n },
        { categoryId: design, amount: 400n },
      ],
    })
    tick()
    const second = await open(saved, '2027-03-11')
    expect(second).toMatchObject({
      openedVersion: 2,
      startsOn: '2027-02-01',
      deadlineOn: '2027-03-11',
      money: { total: 900n, inVote: 900n },
      items: [
        { amount: 500n, yes: 0, silent: 4, earlier: [], earlierObjections: [] },
        { amount: 400n, yes: 0, silent: 4 },
      ],
    })
    expect(second.voters).toHaveLength(4)

    const board = await boardOf(first.budgetId)
    expect(board).toMatchObject({ round: { id: second.id }, budget: { state: 'in_approval' } })
    // As it was voted: its own period, amounts, answers and voters.
    expect(board.earlierRounds).toMatchObject([
      {
        id: first.id,
        state: 'withdrawn',
        startsOn: '2027-01-01',
        money: { total: 1000n, undistributed: 1000n, leftOut: 1000n },
        items: [{ amount: 600n, objections: 1, votes: [{ name: 'Анна', comment: 'дорого' }] }, {}],
      },
    ])
    expect(board.earlierRounds[0].voters).toHaveLength(3)
    expect(board.history).toMatchObject([
      { kind: 'opened', version: 1, title: 'Голосование открыто' },
      { kind: 'withdrawn', version: 1 },
      { kind: 'opened', version: 2, title: 'Открыто новое голосование' },
    ])
  })

  it('EARS-1004: the list has the money in the new draft, and the vote is not cancelled there', async () => {
    const { budgetId } = await cancelled()
    await startBudgetOver(AUTHOR, budgetId)
    const [listed] = await listVotedBudgets(ANNA)
    expect(listed).toMatchObject({
      state: 'draft',
      undistributed: 0n,
      voteWithdrawnAt: null,
      draft: { total: 1000n, undistributed: 0n },
    })
    expect(await boardOf(budgetId)).toMatchObject({
      money: null,
      rights: { editDraft: true, startOver: false },
    })
  })

  it('EARS-1004: only the author, once, and only after a cancelled vote', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    await expectRefusal(startBudgetOver(AUTHOR, budget.id), /черновик уже есть/, /EARS-1004/)
    const round = await open(budget)
    await expectRefusal(startBudgetOver(AUTHOR, budget.id), /идёт голосование/, /EARS-1004/)
    tick()
    await withdrawBudgetRound(AUTHOR, round.id)
    for (const actor of [ANNA, APPROVER, ADMIN]) {
      await expectAccessRefusal(startBudgetOver(actor, budget.id), /Автор Бюджета/, /EARS-1042/)
    }
    const results = await Promise.allSettled([
      startBudgetOver(AUTHOR, budget.id),
      startBudgetOver(AUTHOR, budget.id),
    ])
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await db.$count(financeBudgetProposal)).toBe(2)
  })

  it('EARS-1004: an article archived since comes along marked, and holds back the next vote', async () => {
    const { budgetId } = await cancelled()
    await retireReferenceRow(ADMIN, 'category', design)
    const { draft } = await startBudgetOver(AUTHOR, budgetId)
    expect(draft!.lines).toMatchObject([{ archived: false }, { archived: true }])
    expect((await boardOf(budgetId)).preview!.obstacles).toHaveLength(1)
  })

  it('EARS-1004: a line that comes along with zero holds back no vote, and is filled or removed', async () => {
    /** «Дизайн» was given up inside the vote, and the rest is distributed in full. */
    const withZero = async (startsOn: string, endsOn: string) => {
      const lines = [
        { categoryId: servers, amount: 600n },
        { categoryId: design, amount: 400n },
      ]
      const round = await open(await drafted(lines, { startsOn, endsOn }))
      tick()
      const { lineId } = round.items[1]
      await changeOpenAmount(AUTHOR, round.id, { lineId, amount: 0n, reason: 'не нужно' })
      tick()
      await withdrawBudgetRound(AUTHOR, round.id)
      const started = await startBudgetOver(AUTHOR, round.budgetId)
      expect(started.draft!.lines).toMatchObject([{ amount: 600n }, { amount: 0n }])
      return started
    }
    const save = (budget: VotedBudgetView, total: bigint, amounts: [number, bigint][]) =>
      saveBudgetDraft(AUTHOR, budget.id, {
        version: budget.draft!.version,
        total,
        lines: amounts.map(([categoryId, amount]) => ({ categoryId, amount })),
      })

    const other = await withZero('2027-07-01', '2027-12-31')
    const refilled = await save(other, 1000n, [
      [servers, 600n],
      [design, 400n],
    ])
    expect(refilled.draft).toMatchObject({ undistributed: 0n, lines: [{}, { amount: 400n }] })
    const removed = await save(refilled, 600n, [[servers, 600n]])
    expect(removed.draft!.lines).toHaveLength(1)
    expect((await open(removed)).items).toHaveLength(1)

    const kept = await withZero('2027-01-01', '2027-06-30')
    const lowered = await save(kept, 600n, [
      [servers, 600n],
      [design, 0n],
    ])
    expect((await boardOf(kept.id)).preview!.obstacles).toEqual([])
    // Nor when its article is archived: a line of zero is not voted on (EARS-1015).
    await retireReferenceRow(ADMIN, 'category', design)
    expect((await boardOf(kept.id)).rights.openRound).toBe(true)
    expect((await open(lowered)).items).toMatchObject([{ categoryId: servers, amount: 600n }])
  })

  it('EARS-1004: once anything is in force nothing of the budget is edited', async () => {
    const round = await openedTwo()
    await vote(ANNA, round, objection('дорого'), YES)
    await vote(BORIS, round, YES, YES)
    const read = await boardOf(round.budgetId)
    const details = { ...detailsOf({ ...read.budget, draft: { version: '1' } as never }) }
    const everyWay = [
      () => startBudgetOver(AUTHOR, round.budgetId),
      () => changeBudgetDetails(AUTHOR, round.budgetId, details),
      () => saveBudgetDraft(AUTHOR, round.budgetId, { version: '1', total: 1n, lines: [] }),
    ]
    for (const act of everyWay) await expectRefusal(act(), /голосован/)
    clockAt(after(DEADLINE, 1))
    await withdrawBudgetRound(AUTHOR, round.id)
    const board = await boardOf(round.budgetId)
    expect(board).toMatchObject({ budget: { limit: 400n }, rights: { startOver: false } })
    expect(board.money).toMatchObject({ undistributed: 600n, leftOut: 600n })
    for (const act of everyWay) await expectRefusal(act(), /EARS-10(04|40)/)
  })
})

describe('the node and the period of a draft (spec 746 §A)', () => {
  it('EARS-1004: the name, the project and the period are the author’s to correct', async () => {
    const other = (await createProject(ADMIN, { name: 'Проект Y' })).id
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const asked = { ...detailsOf(budget), name: 'Бюджет Y', projectId: other, endsOn: '2027-06-30' }
    await expectAccessRefusal(changeBudgetDetails(APPROVER, budget.id, asked), /EARS-1042/)
    const changed = await changeBudgetDetails(AUTHOR, budget.id, asked)
    expect(changed).toMatchObject({
      name: 'Бюджет Y',
      project: { id: other },
      endsOn: '2027-06-30',
      draft: { total: 100n, lines: [{ amount: 100n }] },
    })
    // EARS-1011: a page opened before that saves nothing over it and opens no vote.
    // Started one at a time: a refusal nobody awaits yet fails the whole run.
    for (const act of [() => changeBudgetDetails(AUTHOR, budget.id, asked), () => open(budget)]) {
      expect(await refusalOf(act())).toBeInstanceOf(FinanceStaleDraftRefusal)
    }
  })

  it('EARS-1002: a corrected period or project may not share a day with another budget', async () => {
    const other = (await createProject(ADMIN, { name: 'Проект Y' })).id
    const lines = [{ categoryId: servers, amount: 100n }]
    await drafted(lines, { startsOn: '2027-01-01', endsOn: '2027-03-31' })
    await drafted(lines, { projectId: other })
    const budget = await drafted(lines, { startsOn: '2027-04-01', endsOn: '2027-06-30' })
    const asked = detailsOf(budget)
    const early = { ...asked, startsOn: '2027-03-31' }
    await expectRefusal(changeBudgetDetails(AUTHOR, budget.id, early), /EARS-1002/)
    const moved = { ...asked, projectId: other }
    await expectRefusal(changeBudgetDetails(AUTHOR, budget.id, moved), /«Проект Y»/, /EARS-1002/)
    // Its own days are no obstacle.
    const longer = { ...asked, endsOn: '2027-07-31' }
    expect(await changeBudgetDetails(AUTHOR, budget.id, longer)).toMatchObject({
      project: { id: project },
      endsOn: '2027-07-31',
    })
  })

  it('EARS-1002: of two budgets moved onto the same days at once one is refused', async () => {
    const other = (await createProject(ADMIN, { name: 'Проект Y' })).id
    const lines = [{ categoryId: servers, amount: 100n }]
    const here = await drafted(lines, { endsOn: '2027-06-30' })
    const there = await drafted(lines, { startsOn: '2027-07-01', projectId: other })
    const results = await Promise.allSettled([
      changeBudgetDetails(AUTHOR, here.id, { ...detailsOf(here), endsOn: '2027-07-31' }),
      changeBudgetDetails(AUTHOR, there.id, { ...detailsOf(there), projectId: project }),
    ])
    expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  })

  it('EARS-1003: the currency stays that of the overall limit, and a period already over is refused', async () => {
    const budget = await drafted([{ categoryId: servers, amount: 100n }])
    const asked = detailsOf(budget)
    const act = (more: object) => changeBudgetDetails(AUTHOR, budget.id, { ...asked, ...more })
    await expectRefusal(act({ currency: 'USD' }), /EARS-1003/)
    await expectRefusal(act({ endsOn: '2027-02-01' }), /уже прошёл/)
    await expectRefusal(act({ endsOn: '2026-12-01' }), /раньше первого/)
  })
})
