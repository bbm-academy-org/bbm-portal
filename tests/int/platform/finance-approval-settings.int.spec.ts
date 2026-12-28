// @vitest-environment node
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createProject,
  DEFAULT_APPROVAL_SETTINGS,
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  FinanceAccessRefusal,
  getApprovalSettings,
  getBudgetRound,
  saveApprovalSettings,
  type ApprovalSettingsRecord,
} from '@/lib/finance'
import { APPROVAL_SETTINGS, type ApprovalSettingName } from '@/lib/finance/approval/settings'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { member } from '@/lib/platform/db/schema/member/member'

import { auditEventsFor, auditWatermark } from './audit-helpers'
import { ADMIN, fixtureWrite, seedMember } from './finance-helpers'
import {
  ANNA,
  assign,
  drafted,
  objected,
  open,
  openedOne,
  reply,
  seedVote,
  servers,
  vote,
  YES,
} from './finance-vote-fixture'

/**
 * The settings of the vote through their address — spec 746 EARS-1047 (issue #771), from the
 * session to the row and the audit. Invented people and projects.
 */
const state = vi.hoisted(() => ({ session: null as unknown }))
vi.mock('@/auth', () => ({ auth: async () => state.session }))
const refusedPage = 'the bare refusal'
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  forbidden: () => {
    throw new Error(refusedPage)
  },
}))

const db = getPlatformDb()
const sessionOf = (email: string, ...roles: string[]) => ({
  user: { email, roles: ['platform-user', ...roles] },
})
const signIn = (email: string) => {
  state.session = sessionOf(email, 'platform-admin')
}

const ADDRESS = 'https://portal.example.test/api/p/finance/admin/approval-settings'
const route = () => import('@/app/(platform)/api/p/finance/admin/approval-settings/route')
const get = async () => (await route()).GET(new Request(ADDRESS))
const put = async (body: unknown) =>
  (await route()).PUT(new Request(ADDRESS, { method: 'PUT', body: JSON.stringify(body) }))

const recordOf = async (response: Response) => {
  expect(response.status).toBe(200)
  return ((await response.json()) as { data: ApprovalSettingsRecord }).data
}
const refusalOf = async (response: Response) =>
  ((await response.json()) as { error: { message: string } }).error.message
const stored = async () => (await db.select().from(financeApprovalSettings))[0]

const OTHER = { votingDays: 5, minVotingDays: 3, maxVotingDays: 21, reactionDays: 1, minVoters: 3 }

beforeEach(async () => {
  await seedVote()
  signIn(ADMIN.email)
})
afterEach(() => vi.useRealTimers())
afterAll(async () => {
  await closePlatformDb()
})

describe('the settings of the vote (spec 746 EARS-1047)', () => {
  it('EARS-1047: shows the defaults, saves all five and says who saved them and when', async () => {
    const before = await recordOf(await get())
    expect(before).toMatchObject({ values: DEFAULT_APPROVAL_SETTINGS, changed: null })

    const mark = await auditWatermark(db)
    const saved = await recordOf(await put({ ...OTHER, version: before.version }))
    expect(saved.values).toEqual(OTHER)
    expect(saved.changed?.by).toBe('Администратор')
    expect(saved.changed?.at).toBe((await stored()).updatedAt.toISOString())
    expect(saved.version).not.toBe(before.version)
    expect(await recordOf(await get())).toEqual(saved)

    const events = await auditEventsFor(db, mark, 'finance_approval_settings')
    expect(events).toHaveLength(1)
    expect(events[0].diff).toEqual({
      voting_days: { old: 7, new: 5 },
      min_voting_days: { old: 2, new: 3 },
      max_voting_days: { old: 60, new: 21 },
      reaction_days: { old: 2, new: 1 },
      min_voters: { old: 2, new: 3 },
    })
  })

  it('EARS-1047: the same values again are not a change', async () => {
    const { version } = await recordOf(await get())
    const saved = await recordOf(await put({ ...DEFAULT_APPROVAL_SETTINGS, version }))
    expect(saved).toMatchObject({ version, changed: null })
  })

  it('EARS-1047: whoever saved them may leave the registry; the values stay', async () => {
    await seedMember('second@example.test', 'Второй Администратор')
    signIn('second@example.test')
    const { version } = await recordOf(await get())
    await recordOf(await put({ ...OTHER, version }))
    await fixtureWrite((tx) => tx.delete(member).where(eq(member.email, 'second@example.test')))
    signIn(ADMIN.email)
    expect(await recordOf(await get())).toMatchObject({ values: OTHER, changed: null })
  })

  const wrong: [string, Record<string, unknown>, ApprovalSettingName[]][] = [
    ['one voter', { minVoters: 1 }, ['minVoters']],
    ['a shortest term of one day', { minVotingDays: 1 }, ['minVotingDays']],
    ['a longest term of 181 days', { maxVotingDays: 181 }, ['maxVotingDays']],
    ['a usual term of 181 days', { votingDays: 181 }, ['votingDays']],
    ['no time to reconsider', { reactionDays: 0 }, ['reactionDays']],
    ['a fraction', { reactionDays: 1.5 }, ['reactionDays']],
    ['a number as text', { reactionDays: '2' }, ['reactionDays']],
    ['an empty field', { votingDays: null }, ['votingDays']],
    ['a missing field', { minVoters: undefined }, ['minVoters']],
    ['a shortest term above the usual one', { minVotingDays: 8 }, ['minVotingDays', 'votingDays']],
    ['a longest term below the usual one', { maxVotingDays: 6 }, ['votingDays', 'maxVotingDays']],
  ]
  it.each(wrong)('EARS-1047: refuses %s and saves nothing', async (_what, more, fields) => {
    const before = await stored()
    const { version } = await recordOf(await get())
    const response = await put({ ...DEFAULT_APPROVAL_SETTINGS, reactionDays: 3, ...more, version })
    expect(response.status).toBe(400)
    const said = await refusalOf(response)
    for (const name of Object.keys(APPROVAL_SETTINGS) as ApprovalSettingName[]) {
      expect(said.includes(`«${APPROVAL_SETTINGS[name].label}»`)).toBe(fields.includes(name))
    }
    expect(await stored()).toEqual(before)
  })

  it('EARS-1047: refuses what is not a set of settings', async () => {
    const { version } = await recordOf(await get())
    const all = { ...DEFAULT_APPROVAL_SETTINGS, version }
    for (const body of [null, [], 7, DEFAULT_APPROVAL_SETTINGS, { ...all, replyDays: 3 }]) {
      expect((await put(body)).status).toBe(400)
    }
  })

  it('EARS-1047: a save over somebody else’s is refused and names them', async () => {
    await seedMember('second@example.test', 'Второй Администратор')
    const { version } = await recordOf(await get())
    signIn('second@example.test')
    await recordOf(await put({ ...OTHER, version }))
    signIn(ADMIN.email)
    const response = await put({ ...DEFAULT_APPROVAL_SETTINGS, votingDays: 9, version })
    expect(response.status).toBe(409)
    expect(await refusalOf(response)).toContain('Второй Администратор')
    expect(await stored()).toMatchObject(OTHER)
  })

  it('EARS-1047: of two saves at once one is kept whole and the other refused', async () => {
    const { version } = await recordOf(await get())
    const both = await Promise.all([
      put({ ...OTHER, version }),
      put({ ...DEFAULT_APPROVAL_SETTINGS, votingDays: 9, version }),
    ])
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409])
  })

  it.each([
    ['finance-entry', [FINANCE_ENTRY_ROLE]],
    ['finance-approve', [FINANCE_APPROVE_ROLE]],
    ['a member', []],
  ])('EARS-1047: %s gets neither the address nor the form', async (_who, roles) => {
    const { version } = await recordOf(await get())
    state.session = sessionOf(ADMIN.email, ...roles)
    expect((await get()).status).toBe(403)
    expect((await put({ ...OTHER, version })).status).toBe(403)
    expect(await stored()).toMatchObject(DEFAULT_APPROVAL_SETTINGS)

    const { default: Page } =
      await import('@/app/(platform)/p/(workspace)/admin/finance/approval-settings/page')
    await expect(Page()).rejects.toThrow(refusedPage)
    signIn(ADMIN.email)
    await expect(Page()).resolves.toBeTruthy()
  })

  it('EARS-1047: the module refuses the same sessions by itself, whatever address calls it', async () => {
    const { version } = await recordOf(await get())
    const entry = { email: ADMIN.email, roles: [FINANCE_ENTRY_ROLE, FINANCE_APPROVE_ROLE] }
    await expect(getApprovalSettings(entry)).rejects.toThrow(FinanceAccessRefusal)
    await expect(saveApprovalSettings(entry, { ...OTHER, version })).rejects.toThrow(
      FinanceAccessRefusal,
    )
  })

  it('EARS-1047: an administrator outside the registry saves nothing: the change needs a name', async () => {
    signIn('nobody@example.test')
    const { version } = await recordOf(await get())
    const response = await put({ ...OTHER, version })
    expect(response.status).toBe(403)
    expect(await refusalOf(response)).toContain('nobody@example.test')
  })

  it('EARS-1047: tells the voters of BBM as a whole and of projects with a budget in force', async () => {
    await createProject(ADMIN, { name: 'Без бюджета' })
    const other = (await createProject(ADMIN, { name: 'Проект Y' })).id
    await assign(['dina', 'investor', 'Проект Y'], ['anna', 'author', 'Проект Y'])
    const placesNow = async () => (await recordOf(await get())).places
    // An open vote with nothing in force yet, and a draft, are not a budget in force.
    const round = await objected()
    await drafted([{ categoryId: servers, amount: 1n }], { projectId: other })
    const whole = { name: 'BBM в целом', voters: 4 }
    expect(await placesNow()).toEqual([whole])

    await vote(ANNA, await reply(round), YES)
    expect((await getBudgetRound(ANNA, round.budgetId))?.state).toBe('accepted')
    expect(await placesNow()).toEqual([whole, { name: 'проект «Проект X»', voters: 3 }])

    // More than may vote anywhere can be saved.
    const { version } = await recordOf(await get())
    await recordOf(await put({ ...DEFAULT_APPROVAL_SETTINGS, minVoters: 20, version }))
    await expect(
      open(
        await drafted([{ categoryId: servers, amount: 1n }], {
          startsOn: '2028-01-01',
          endsOn: '2028-12-31',
        }),
      ),
    ).rejects.toThrow(/не меньше 20/)
  })

  it('EARS-1047/1048: a save moves nothing of an open vote', async () => {
    const round = await openedOne()
    const { version } = await recordOf(await get())
    await recordOf(await put({ ...OTHER, version }))
    expect(await getBudgetRound(ANNA, round.budgetId)).toMatchObject({
      deadlineOn: round.deadlineOn,
      settings: DEFAULT_APPROVAL_SETTINGS,
    })
  })
})
