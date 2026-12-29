// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  changeParticipations,
  createProject,
  eligibleVoters,
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  listParticipations,
  retireReferenceRow,
  type ParticipationChanged,
  type ParticipationPage,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'

import { auditEventsFor, auditWatermark } from './audit-helpers'
import { ADMIN, fixtureWrite, seedMember, truncateFinanceTables } from './finance-helpers'

/**
 * «Роли в проектах» through its address — spec 748 §F (issue #760), from the session to the row
 * and the audit. Invented people and projects.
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
const DAY = '2027-03-10'
const ANNA = 'anna@example.test'
const BORIS = 'boris@example.test'
const signIn = (...roles: string[]) => {
  state.session = { user: { email: ADMIN.email, roles: ['platform-user', ...roles] } }
}

const ADDRESS = 'https://portal.example.test/api/p/finance/admin/participation'
const route = () => import('@/app/(platform)/api/p/finance/admin/participation/route')
const get = async () => (await route()).GET(new Request(ADDRESS))
const post = async (body: unknown) =>
  (await route()).POST(new Request(ADDRESS, { method: 'POST', body: JSON.stringify(body) }))
const dataOf = async <T>(response: Response) => {
  expect(response.status).toBe(200)
  return ((await response.json()) as { data: T }).data
}
const page = async () => dataOf<ParticipationPage>(await get())
const change = async (body: unknown) => dataOf<ParticipationChanged>(await post(body))
const add = (member: string, more: Record<string, unknown> = {}) => ({
  act: 'add',
  member,
  project: 'Проект X',
  role: 'author',
  from: '2027-01-01',
  basis: 'Решение администратора портала',
  ...more,
})
const projectOf = (read: ParticipationPage, name = 'Проект X') =>
  read.projects.find((project) => project.name === name)!

let x: number
let y: number

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${DAY}T09:00:00Z`), toFake: ['Date'] })
  await truncateFinanceTables()
  await seedMember(ADMIN.email, 'Администратор')
  await seedMember(BORIS, 'Борис')
  await seedMember(ANNA, 'Анна')
  x = (await createProject(ADMIN, { name: 'Проект X' })).id
  y = (await createProject(ADMIN, { name: 'Проект Y' })).id
  signIn('platform-admin')
})
afterEach(async () => {
  vi.useRealTimers()
  await fixtureWrite((tx) => tx.update(financeApprovalSettings).set({ minVoters: 2 }))
})
afterAll(async () => {
  await closePlatformDb()
})

describe('who gets the page and its address (spec 748 EARS-1140)', () => {
  it.each([[], [FINANCE_ENTRY_ROLE], [FINANCE_APPROVE_ROLE]])(
    'EARS-1140: the address refuses a member with %s, reading and changing alike',
    async (...roles: string[]) => {
      signIn(...roles)
      expect((await get()).status).toBe(403)
      expect((await post(add(ANNA))).status).toBe(403)
      expect(await listParticipations()).toEqual([])
    },
  )

  it('EARS-1140: nobody signed in is refused', async () => {
    state.session = null
    expect((await get()).status).toBe(403)
    expect((await post(add(ANNA))).status).toBe(403)
  })

  it('EARS-1140: the page itself refuses finance-entry and opens for the administrator', async () => {
    const { default: Page } =
      await import('@/app/(platform)/p/(workspace)/admin/finance/participation/page')
    signIn(FINANCE_ENTRY_ROLE)
    await expect(Page()).rejects.toThrow(refusedPage)
    signIn('platform-admin')
    expect(await Page()).toBeTruthy()
  })
})

describe('what the page is told (spec 748 EARS-1141…1143)', () => {
  it('EARS-1141: every project by name and the fund apart; a retired one only with records', async () => {
    const old = await createProject(ADMIN, { name: 'Архив с ролями' })
    const empty = await createProject(ADMIN, { name: 'Архив пустой' })
    await change(add(ANNA, { project: 'Архив с ролями' }))
    for (const { id } of [old, empty]) await retireReferenceRow(ADMIN, 'project', id)
    const read = await page()
    expect(read.projects.map(({ name, retired }) => [name, retired])).toEqual([
      ['Архив с ролями', true],
      ['Проект X', false],
      ['Проект Y', false],
    ])
    expect(read.whole.voters).toEqual(['Анна'])
  })

  it('EARS-1142: the voters of today by the rule of the vote, and the smallest number from the settings', async () => {
    await fixtureWrite((tx) => tx.update(financeApprovalSettings).set({ minVoters: 3 }))
    await change(add(BORIS, { role: 'contractor' }))
    await change(add(BORIS, { project: 'Проект Y', role: 'investor' }))
    await change(add(ANNA))
    await change(add(ADMIN.email, { from: '2027-03-11' }))
    const read = await page()
    expect(read).toMatchObject({ day: DAY, minVoters: 3 })
    expect(projectOf(read).voters).toEqual(['Анна'])
    expect(projectOf(read, 'Проект Y').voters).toEqual(['Борис'])
    expect(read.whole.voters).toEqual(['Анна', 'Борис'])
  })

  it('EARS-1142: today is the day in Moscow', async () => {
    vi.setSystemTime(new Date('2027-03-10T21:00:00Z'))
    expect((await page()).day).toBe('2027-03-11')
  })

  it('EARS-1144: only active members are offered; a record of an inactive one says so', async () => {
    await change(add(ANNA))
    await fixtureWrite((tx) =>
      tx.execute(sql`update core.member set status = 'inactive' where email = ${ANNA}`),
    )
    const read = await page()
    expect(read.members).toEqual([
      { name: 'Администратор', email: ADMIN.email },
      { name: 'Борис', email: BORIS },
    ])
    expect(projectOf(read)).toMatchObject({
      voters: [],
      records: [{ member: { name: 'Анна', email: ANNA, active: false } }],
    })
  })
})

describe('the three acts (spec 748 EARS-1144…1146)', () => {
  it('EARS-1143/1144: adds, ends and cancels, each with its author, its time and a line of the audit', async () => {
    const mark = await auditWatermark(db)
    const added = projectOf((await change(add(ANNA))).page)
    expect(added.voters).toEqual(['Анна'])
    expect(added.records).toMatchObject([
      {
        member: { name: 'Анна', email: ANNA, active: true },
        kind: 'author',
        startsOn: '2027-01-01',
        endsOn: null,
        basis: 'Решение администратора портала',
        entered: { by: 'Администратор' },
        changed: null,
        cancelled: null,
      },
    ])
    const number = added.records[0].id

    const ended = projectOf((await change({ act: 'end', number, lastDay: '2027-03-09' })).page)
    expect(ended.voters).toEqual([])
    expect(ended.records).toMatchObject([
      { endsOn: '2027-03-09', changed: { by: 'Администратор' }, cancelled: null },
    ])

    const cancelled = projectOf(
      (await change({ act: 'cancel', number, reason: 'не тот проект' })).page,
    )
    expect(cancelled.records).toMatchObject([
      { cancelled: 'не тот проект', changed: { by: 'Администратор' } },
    ])

    const events = await auditEventsFor(db, mark, 'finance_participation')
    expect(events.map((event) => [event.source, event.actor_email])).toEqual(
      Array(3).fill(['portal', ADMIN.email]),
    )
  })

  it('EARS-1144: a record repeated in full is accepted and told about, and gives one vote', async () => {
    expect((await change(add(ANNA))).repeated).toBe(false)
    const again = await change(add(ANNA))
    expect(again.repeated).toBe(true)
    expect(projectOf(again.page)).toMatchObject({ voters: ['Анна'], records: [{}, {}] })
  })

  it('EARS-1146: a refusal of the module comes back in its words and changes nothing', async () => {
    const { page: before } = await change(add(ANNA))
    const number = projectOf(before).records[0].id
    for (const [body, said] of [
      [{ act: 'end', number, lastDay: '2026-12-31' }, 'раньше первого'],
      [{ act: 'cancel', number, reason: '  ' }, 'причина отмены'],
      [add(ANNA, { project: 'Фонд BBM' }), 'BBM в целом'],
      [add('nobody@example.test'), 'нет в реестре'],
      [{ act: 'edit', number }, 'add, end, cancel'],
      [null, ''],
    ] as const) {
      const response = await post(body)
      expect(response.status).toBe(400)
      const { error } = (await response.json()) as { error: { message: string } }
      expect(error.message).toContain(said)
    }
    expect(await page()).toEqual(before)
  })

  it('EARS-1140: what the page adds is what the vote and the command read', async () => {
    await change(add(ANNA, { role: 'investor' }))
    expect(await eligibleVoters({ projectId: x, day: DAY })).toMatchObject([
      { name: 'Анна', roles: [{ kind: 'investor' }] },
    ])
    await changeParticipations(ADMIN, [add(BORIS, { project: 'Проект Y' })], {
      source: 'cli:finance-participation',
      apply: true,
    })
    expect(projectOf(await page(), 'Проект Y')).toMatchObject({ id: y, voters: ['Борис'] })
  })
})
