// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getApprovalSettingsInForce,
  getBudgetDashboard,
  getLiveBudget,
  getVotedBudget,
  type FinanceActor,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import { ADMIN, APPROVER } from './finance-helpers'
import {
  ANNA,
  AUTHOR,
  BORIS,
  clockAt,
  design,
  DINA,
  expectAccessRefusal,
  OPENED,
  drafted,
  open,
  project,
  saveSettings,
  seedVote,
  servers,
  VERA,
  vote,
  YES,
} from './finance-vote-fixture'

/**
 * What the opening of budget approval leaves as it was — spec 746 EARS-1046 (issue #801): the
 * figures of the dashboard and the direct overall limit. Invented people and figures.
 */
const state = vi.hoisted(() => ({ session: null as unknown }))
vi.mock('@/auth', () => ({ auth: async () => state.session }))

const signIn = ({ email }: FinanceActor, ...roles: string[]) => {
  state.session = { user: { email, roles: ['platform-user', ...roles] } }
}
const ADDRESS = 'https://portal.example.test/p/finance/api/budget'
const sent = (method: string, body: unknown) =>
  new Request(ADDRESS, { method, body: JSON.stringify(body) })
const post = async (body: unknown) =>
  (await import('@/app/(platform)/p/(workspace)/finance/api/budget/route')).POST(sent('POST', body))
const patch = async (id: number, body: unknown) =>
  (await import('@/app/(platform)/p/(workspace)/finance/api/budget/[id]/route')).PATCH(
    sent('PATCH', body),
    { params: Promise.resolve({ id: String(id) }) },
  )
const retire = async (id: number) =>
  (await import('@/app/(platform)/p/(workspace)/finance/api/budget/[id]/retire/route')).POST(
    sent('POST', {}),
    { params: Promise.resolve({ id: String(id) }) },
  )
const directLimits = async () => {
  const { rows } = await getPlatformDb().execute(
    sql`select count(*)::int as n from core.finance_budget`,
  )
  return (rows[0] as { n: number }).n
}

beforeEach(seedVote)
afterEach(() => vi.useRealTimers())
afterAll(closePlatformDb)

describe('the opening of budget approval (spec 746 EARS-1046)', () => {
  it('EARS-1046: a budget voted into force changes no figure of the dashboard', async () => {
    const before = await getBudgetDashboard(DINA, { period: 'all' })
    expect(before).not.toBeNull()

    const round = await open(
      await drafted([
        { categoryId: servers, amount: 1_000_00n },
        { categoryId: design, amount: 2_000_00n },
      ]),
    )
    for (const voter of [ANNA, BORIS, VERA]) await vote(voter, round, YES, YES)
    expect(await getVotedBudget(DINA, round.budgetId)).toMatchObject({ limit: 3_000_00n })

    clockAt(OPENED)
    expect(await getBudgetDashboard(DINA, { period: 'all' })).toEqual(before)
  })

  it('EARS-1046: the overall limit is changed, closed and set directly, by finance-approve alone', async () => {
    const { id } = (await getLiveBudget(DINA))!
    const limit = { name: 'Новый лимит', limitAmount: '700000', currency: 'RUB' }
    for (const [who, ...roles] of [
      [ADMIN, 'platform-admin'],
      [AUTHOR],
      [ANNA, 'finance-entry'],
    ] as [FinanceActor, ...string[]][]) {
      signIn(who, ...roles)
      expect((await patch(id, { limitAmount: '800000' })).status).toBe(403)
      expect((await retire(id)).status).toBe(403)
      expect((await post({ ...limit, startsOn: '2026-01-01' })).status).toBe(403)
    }
    expect(await getLiveBudget(DINA)).toMatchObject({ id, limitAmount: 9_000_00n })

    signIn(APPROVER, 'finance-approve')
    expect((await patch(id, { limitAmount: '800000' })).status).toBe(200)
    expect(await getLiveBudget(DINA)).toMatchObject({ id, limitAmount: 8_000_00n })
    expect((await retire(id)).status).toBe(200)
    expect(await getLiveBudget(DINA)).toBeNull()
    expect((await post({ ...limit, startsOn: '2026-01-01' })).status).toBe(201)
    expect(await getLiveBudget(DINA)).toMatchObject({ limitAmount: 7_000_00n })
  })

  it('EARS-1046: a direct limit on a project is refused by the address too', async () => {
    signIn(APPROVER, 'finance-approve')
    const count = await directLimits()
    const response = await post({
      name: 'Лимит проекта',
      projectId: project,
      limitAmount: '100000',
      currency: 'RUB',
      startsOn: '2026-01-01',
    })
    expect(response.status).toBe(422)
    expect(await response.text()).toContain('EARS-338')
    expect(await directLimits()).toBe(count)
  })

  it('EARS-1046: every member reads the settings in force for the rules, nobody else does', async () => {
    await saveSettings({ votingDays: 5, minVoters: 3 })
    expect(await getApprovalSettingsInForce(DINA)).toEqual({
      votingDays: 5,
      minVotingDays: 2,
      maxVotingDays: 60,
      reactionDays: 2,
      minVoters: 3,
    })
    await expectAccessRefusal(getApprovalSettingsInForce({ ...DINA, roles: [] }))
  })
})
