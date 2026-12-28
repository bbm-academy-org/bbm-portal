// @vitest-environment node
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  approveExpenseRequest,
  createCategory,
  createExpenseRequest,
  createVotedBudget,
  FinanceAccessRefusal,
  getBudgetSpending,
  retireBudget,
  getLiveBudget,
  reverseOperation,
  saveBudgetDraft,
  submitExpenseRequest,
} from '@/lib/finance'
import { closePlatformDb } from '@/lib/platform/db/client'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'

import { ADMIN, APPROVER, fixtureWrite, MEMBER, seedMember } from './finance-helpers'
import {
  direct,
  paidRequest,
  pinMoscowDay,
  resetRegisterLedger,
  seedRegisterRefs,
  storeRates,
  type RegisterRefs,
} from './finance-register-fixture'

/**
 * Spent and promised beside each article — spec 746 EARS-1012 (issue #767), against
 * the really migrated database. The ledger is filled through the module's own doors;
 * the sums are invented. The overall limit is 100,000.00 RUB from 2026-02-01.
 */
const TODAY = '2026-12-14'
let refs: RegisterRefs

beforeEach(async () => {
  pinMoscowDay(TODAY)
  await resetRegisterLedger()
  await storeRates('2026-12-10')
  refs = await seedRegisterRefs()
})
afterEach(() => {
  vi.useRealTimers()
})
afterAll(async () => {
  await closePlatformDb()
})

const budgetOf = (projectId: number, period: { startsOn?: string; endsOn?: string } = {}) =>
  createVotedBudget(APPROVER, {
    name: `Бюджет ${projectId}`,
    projectId,
    startsOn: '2026-10-01',
    endsOn: '2026-12-31',
    currency: 'RUB',
    authorMemberId: refs.memberId,
    ...period,
  })

const spend = (amount: bigint, more: Partial<Parameters<typeof direct>[1]> = {}) =>
  direct(refs, {
    kind: 'expense',
    amount,
    occurredOn: '2026-10-05',
    projectId: refs.school,
    purposeId: refs.hosting,
    counterpartyId: refs.vendor,
    ...more,
  })

async function promise(
  amount: bigint,
  more: Partial<Parameters<typeof createExpenseRequest>[1]> = {},
): Promise<number> {
  const draft = await createExpenseRequest(MEMBER, {
    occurredOn: null,
    accountId: null,
    amount,
    currency: 'RUB',
    purposeId: refs.hosting,
    projectId: refs.school,
    counterpartyId: refs.vendor,
    ...more,
  })
  await submitExpenseRequest(MEMBER, draft.id)
  await approveExpenseRequest(APPROVER, draft.id)
  return draft.id
}

const known = (amount: bigint) => ({ status: 'known', amount })
const articleOf = async (budgetId: number, categoryId: number) =>
  (await getBudgetSpending(MEMBER, budgetId))!.articles.find((a) => a.categoryId === categoryId)

/** A finished round with one article everyone agreed to, written by hand: here only its result matters. */
async function acceptWhole(budgetId: number, categoryId: number, amount: bigint): Promise<void> {
  const voters = [
    await seedMember('voter-one@example.test', 'Voter One'),
    await seedMember('voter-two@example.test', 'Voter Two'),
  ]
  const at = (day: string) => new Date(`${day}T09:00:00Z`)
  await fixtureWrite(async (tx) => {
    const [proposal] = await tx
      .update(financeBudgetProposal)
      .set({
        totalAmount: amount,
        votingDays: 7,
        minVotingDays: 2,
        maxVotingDays: 60,
        reactionDays: 2,
        minVoters: 2,
      })
      .where(eq(financeBudgetProposal.budgetId, budgetId))
      .returning()
    const [round] = await tx
      .insert(financeBudgetRound)
      .values({
        proposalId: proposal.id,
        versionNumber: 1,
        openedAt: at('2026-12-01'),
        deadlineOn: '2026-12-08',
        projectId: refs.media,
        startsOn: '2026-10-01',
        endsOn: '2026-12-31',
      })
      .returning()
    const [line] = await tx
      .insert(financeBudgetLine)
      .values({
        proposalId: proposal.id,
        roundId: round.id,
        categoryId,
        articleName: 'Реклама',
        amount,
        versionNumber: round.versionNumber,
        putAt: round.openedAt,
        termEndsOn: round.deadlineOn,
      })
      .returning()
    const list = await tx
      .insert(financeBudgetVoter)
      .values(voters.map((memberId) => ({ proposalId: proposal.id, memberId, roles: [] })))
      .returning()
    await tx.insert(financeBudgetVote).values(
      list.map((voter) => ({
        roundId: round.id,
        lineId: line.id,
        voterId: voter.id,
        answer: 'yes' as const,
        votedAt: at('2026-12-02'),
      })),
    )
  })
}

describe('spent and promised of a draft (spec 746 §A)', () => {
  it('EARS-1012: spent counts the project and the days of the budget, both ends included', async () => {
    const budget = await budgetOf(refs.school)
    await spend(1_000n, { occurredOn: '2026-09-30' })
    await spend(20n, { occurredOn: '2026-10-01' })
    await spend(300n, { occurredOn: '2026-12-14' })
    await spend(4_000n, { projectId: refs.media })
    await spend(50_000n, { purposeId: refs.banner })
    const mistake = await spend(700n)
    await reverseOperation(APPROVER, mistake, { occurredOn: '2026-10-06' })

    expect(await getBudgetSpending(MEMBER, budget.id)).toEqual({
      articles: [
        {
          categoryId: refs.ads,
          articleName: 'Реклама',
          spent: known(50_000n),
          promised: known(0n),
        },
        {
          categoryId: refs.services,
          articleName: 'Сервисы',
          spent: known(320n),
          promised: known(0n),
        },
      ],
      withoutArticle: { spent: known(0n), promised: known(0n) },
      overallRest: 10_000_000n,
    })
  })

  it('EARS-1012: the last day of a budget that is over bounds what it spent', async () => {
    const budget = await budgetOf(refs.school)
    const later = await budgetOf(refs.school, { startsOn: '2027-01-01', endsOn: '2027-03-31' })
    await spend(20n, { occurredOn: '2026-12-31' })
    await spend(500n, { occurredOn: '2027-01-01' })
    pinMoscowDay('2027-01-02')
    expect((await articleOf(budget.id, refs.services))?.spent).toEqual(known(20n))
    expect((await articleOf(later.id, refs.services))?.spent).toEqual(known(500n))
  })

  it('EARS-1012: a budget of BBM as a whole counts every project, and money without an article', async () => {
    const budget = await budgetOf(refs.fund)
    await spend(20n)
    await spend(4_000n, { projectId: refs.media })
    await spend(7n, { projectId: refs.fund, purposeId: refs.misc })
    await promise(90n, { projectId: refs.media })
    const spending = (await getBudgetSpending(MEMBER, budget.id))!
    expect(spending.articles).toMatchObject([
      { categoryId: refs.services, spent: known(4_020n), promised: known(90n) },
    ])
    expect(spending.withoutArticle).toEqual({ spent: known(7n), promised: known(0n) })
  })

  it('EARS-1012: promised is every approved request not yet posted, a paid one too', async () => {
    const budget = await budgetOf(refs.school)
    await promise(1_000n)
    await promise(200n, {
      alreadyPaid: true,
      personalFunds: true,
      occurredOn: '2026-11-01',
    })
    await promise(40_000n, { projectId: refs.media })
    const waiting = await createExpenseRequest(MEMBER, {
      occurredOn: null,
      accountId: null,
      amount: 9n,
      currency: 'RUB',
      purposeId: refs.hosting,
      projectId: refs.school,
      counterpartyId: refs.vendor,
    })
    await submitExpenseRequest(MEMBER, waiting.id)

    expect(await articleOf(budget.id, refs.services)).toMatchObject({
      spent: known(0n),
      promised: known(1_200n),
    })
  })

  it('EARS-1012: a posted request is spent and no longer promised', async () => {
    const budget = await budgetOf(refs.school)
    await paidRequest(refs, { amount: 600n }, { occurredOn: '2026-12-01', accountId: refs.rub })
    expect(await articleOf(budget.id, refs.services)).toMatchObject({
      spent: known(600n),
      promised: known(0n),
    })
  })

  it('EARS-1012: a promise in another currency counts at the rate of the payment queue', async () => {
    const budget = await budgetOf(refs.school)
    await promise(100n, { currency: 'USD' })
    expect((await articleOf(budget.id, refs.services))?.promised).toEqual(known(9_000n))
  })

  it('EARS-1012: without a rate a promise is withheld and named, not taken for zero', async () => {
    await resetRegisterLedger()
    refs = await seedRegisterRefs()
    const budget = await budgetOf(refs.school)
    await promise(100n, { currency: 'USD' })
    await promise(5n, { purposeId: refs.banner })
    expect((await articleOf(budget.id, refs.services))?.promised).toEqual({
      status: 'withheld',
      currencies: ['USD'],
    })
    expect((await articleOf(budget.id, refs.ads))?.promised).toEqual(known(5n))
  })

  it('EARS-1012: an article of the draft stands there with nothing spent, «Резерв» does not', async () => {
    const budget = await budgetOf(refs.school)
    const empty = (await createCategory(ADMIN, { name: 'Аренда', allocable: false })).id
    await saveBudgetDraft(MEMBER, budget.id, {
      version: budget.draft!.version,
      total: 100n,
      lines: [
        { categoryId: empty, amount: 10n },
        { categoryId: null, amount: 10n },
      ],
    })
    expect((await getBudgetSpending(MEMBER, budget.id))!.articles).toEqual([
      { categoryId: empty, articleName: 'Аренда', spent: known(0n), promised: known(0n) },
    ])
  })
})

describe('the rest of the overall limit (spec 746 §A)', () => {
  it('EARS-1012: there is none to compare with while no limit is in force', async () => {
    const budget = await budgetOf(refs.school)
    await retireBudget(APPROVER, (await getLiveBudget(APPROVER))!.id)
    expect((await getBudgetSpending(MEMBER, budget.id))!.overallRest).toBeNull()
  })

  it('EARS-1012: the voted limits of the other projects are taken off; a draft is not', async () => {
    const budget = await budgetOf(refs.school)
    const other = await budgetOf(refs.media)
    expect((await getBudgetSpending(MEMBER, budget.id))!.overallRest).toBe(10_000_000n)

    await acceptWhole(other.id, refs.ads, 2_500_000n)
    expect((await getBudgetSpending(MEMBER, budget.id))!.overallRest).toBe(7_500_000n)
    expect((await getBudgetSpending(MEMBER, other.id))!.overallRest).toBe(10_000_000n)

    const whole = await budgetOf(refs.fund)
    expect((await getBudgetSpending(MEMBER, whole.id))!.overallRest).toBe(10_000_000n)
  })
})

describe('who reads it (spec 746 §E)', () => {
  it('EARS-1044: every member reads it, a session outside the platform does not', async () => {
    const budget = await budgetOf(refs.school)
    expect(await getBudgetSpending(MEMBER, budget.id)).not.toBeNull()
    expect(await getBudgetSpending(MEMBER, 999_999)).toBeNull()
    await expect(
      getBudgetSpending({ email: 'outsider@example.test', roles: [] }, budget.id),
    ).rejects.toThrow(FinanceAccessRefusal)
  })
})
