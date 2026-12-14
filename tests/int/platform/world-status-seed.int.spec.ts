// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { ensureMemberByEmail, findMemberByEmail } from '@/lib/member'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import {
  readSavedStatuses,
  seedWorkStatuses,
  writeWorkStatus,
  type ProposedWorkStatus,
  type SeedAuthor,
} from '@/lib/world/status-store'

import { auditEventsFor, auditWatermark } from './audit-helpers'
import { fixtureWrite } from './hours-core-helpers'
import { truncateAsFixture } from './privilege-helpers'

/**
 * The one-time initial status seed of a team world (#732) against the REAL
 * `core` table: the author the database stamps, the journal rows, the row lock
 * that keeps a person's own status out of the seed's reach, and the rerun that
 * writes nothing. Runs in CI's `platform-int` job.
 */

const KEY = 'bbm-academy-org/maps@main · seed-world.yaml'
const AUTHOR: SeedAuthor = {
  email: 'world-status-seed-int@bbmka.invalid',
  name: 'BBMka (по встречам)',
  slug: 'bbmka-world-status-seed-int',
  role: 'Служебная запись, не человек (int test)',
}
const YULIA = { actorEmail: 'world-seed-yulia@bbm.academy', source: 'portal' } as const
const SOURCE = 'cli:world-status-seed' as const

const db = getPlatformDb()

const DEC_7 = new Date('2026-12-07T06:59:00Z')
const DEC_9 = new Date('2026-12-09T06:58:00Z')

const PLAN: ProposedWorkStatus[] = [
  { workId: 'w-script', status: 'waiting', statusChangedAt: DEC_7 },
  { workId: 'w-site', status: 'in_progress', statusChangedAt: DEC_9 },
  { workId: 'w-lesson', status: 'not_started', statusChangedAt: null },
]

const seed = (rows: ProposedWorkStatus[], apply = true) =>
  seedWorkStatuses({ worldKey: KEY, author: AUTHOR, source: SOURCE, rows, apply })

async function updatedBy(workId: string): Promise<number | null> {
  const { rows } = await db.execute<{ updated_by: number | null }>(
    sql`select updated_by from core.world_work_status where world_key = ${KEY} and work_id = ${workId}`,
  )
  return rows[0]?.updated_by ?? null
}

beforeAll(async () => {
  await fixtureWrite(async (tx) => {
    await ensureMemberByEmail({ email: YULIA.actorEmail, name: 'Юлия Сид' }, { db: tx })
  })
})

beforeEach(async () => {
  await truncateAsFixture('truncate table core.world_work_status restart identity')
  await fixtureWrite(async (tx) => {
    await tx.execute(sql`delete from core.member where email = ${AUTHOR.email}`)
  })
})

afterAll(async () => {
  await closePlatformDb()
})

describe('the one-time world status seed (#732)', () => {
  it('writes the planned statuses with their evidence dates, authored by the service member', async () => {
    const result = await seed(PLAN)
    expect(result.applied).toBe(true)
    expect(result.author.created).toBe(true)
    expect(result.rows.map((r) => [r.planned.workId, r.decision])).toEqual([
      ['w-script', 'insert'],
      ['w-site', 'insert'],
      ['w-lesson', 'in_place'],
    ])

    const saved = await readSavedStatuses(KEY)
    expect(saved.get('w-script')).toMatchObject({
      status: 'waiting',
      version: 1,
      changedAt: DEC_7,
      changedBy: AUTHOR.name,
    })
    expect(saved.get('w-site')).toMatchObject({ status: 'in_progress', changedAt: DEC_9 })
    // «Не начато» with no row stays without a row (EARS-859).
    expect(saved.has('w-lesson')).toBe(false)

    const service = await findMemberByEmail(AUTHOR.email)
    expect(service).toMatchObject({ name: AUTHOR.name, status: 'inactive', role: AUTHOR.role })
    expect(await updatedBy('w-script')).toBe(service?.id)
  })

  it('EARS-864: every seeded write is journalled with the service member and the cli source', async () => {
    const mark = await auditWatermark(db)
    await seed(PLAN)
    const events = await auditEventsFor(db, mark, 'world_work_status')
    expect(events).toHaveLength(2)
    for (const event of events) {
      expect(event.actor_email).toBe(AUTHOR.email)
      expect(event.source).toBe(SOURCE)
    }
  })

  it('never overwrites a status a person set — not before the seed, not after it', async () => {
    // A person set w-site before the seed ran.
    await writeWorkStatus(YULIA, {
      worldKey: KEY,
      workId: 'w-site',
      status: 'done',
      expectedVersion: 0,
    })
    const first = await seed(PLAN)
    expect(first.rows.find((r) => r.planned.workId === 'w-site')).toMatchObject({
      decision: 'kept',
      before: { status: 'done', version: 1, changedBy: 'Юлия Сид' },
    })

    // A person changes a seeded status afterwards; a rerun leaves it alone too.
    await writeWorkStatus(YULIA, {
      worldKey: KEY,
      workId: 'w-script',
      status: 'in_progress',
      expectedVersion: 1,
    })
    const mark = await auditWatermark(db)
    const rerun = await seed(PLAN)
    expect(rerun.rows.find((r) => r.planned.workId === 'w-script')?.decision).toBe('kept')
    expect(await auditEventsFor(db, mark, 'world_work_status')).toEqual([])

    const saved = await readSavedStatuses(KEY)
    expect(saved.get('w-site')).toMatchObject({ status: 'done', version: 1, changedBy: 'Юлия Сид' })
    expect(saved.get('w-script')).toMatchObject({
      status: 'in_progress',
      version: 2,
      changedBy: 'Юлия Сид',
    })
  })

  it('a rerun of the same plan writes nothing and journals nothing', async () => {
    await seed(PLAN)
    const mark = await auditWatermark(db)
    const rerun = await seed(PLAN)
    expect(rerun.author.created).toBe(false)
    expect(rerun.rows.every((r) => r.decision === 'in_place')).toBe(true)
    expect(await auditEventsSinceAny(mark)).toEqual([])
    expect((await readSavedStatuses(KEY)).get('w-script')?.version).toBe(1)
  })

  it("updates the seed's own earlier status when the plan changes, raising the version (EARS-865)", async () => {
    await seed(PLAN)
    const changed = PLAN.map((r) =>
      r.workId === 'w-script'
        ? { ...r, status: 'in_progress' as const, statusChangedAt: DEC_9 }
        : r,
    )
    const result = await seed(changed)
    expect(result.rows.find((r) => r.planned.workId === 'w-script')?.decision).toBe('update')
    expect((await readSavedStatuses(KEY)).get('w-script')).toMatchObject({
      status: 'in_progress',
      version: 2,
      changedAt: DEC_9,
      changedBy: AUTHOR.name,
    })
  })

  it('a dry run decides the same, then rolls everything back — no rows, no member, no journal', async () => {
    const mark = await auditWatermark(db)
    const dry = await seed(PLAN, false)
    expect(dry.applied).toBe(false)
    expect(dry.author.created).toBe(true)
    expect(dry.rows.map((r) => r.decision)).toEqual(['insert', 'insert', 'in_place'])
    expect((await readSavedStatuses(KEY)).size).toBe(0)
    expect(await findMemberByEmail(AUTHOR.email)).toBeNull()
    expect(await auditEventsSinceAny(mark)).toEqual([])
  })
})

async function auditEventsSinceAny(mark: string) {
  const { rows } = await db.execute<{ id: string }>(
    sql`select id::text as id from core.audit_event where id > ${mark}::bigint`,
  )
  return rows
}
