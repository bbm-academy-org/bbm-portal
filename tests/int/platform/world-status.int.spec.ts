// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { ensureMemberByEmail } from '@/lib/member'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { platformTransaction } from '@/lib/platform/db/transaction'
import { overwriteWorkStatuses, readSavedStatuses, writeWorkStatus } from '@/lib/world/status-store'

import { auditEventsFor, auditWatermark } from './audit-helpers'
import { fixtureWrite } from './hours-core-helpers'
import { truncateAsFixture } from './privilege-helpers'

/**
 * Work status storage of the game world against the REAL `core` table (spec 633
 * slice 3, #639, migration `0022_world_work_status`).
 *
 * What a mock cannot assert: the version compare-and-set, the first write of a
 * work racing another first write on the (world_key, work_id) unique index, the
 * database-stamped author, the `core.audit_event` row the trigger writes, and a
 * row that outlives its work id in the file.
 *
 * Needs `PLATFORM_DATABASE_URL` (this worktree's branch DB). Runs in CI's
 * `platform-int` job; `pnpm exec vitest run tests/int/platform/world-status.int.spec.ts`.
 */

const YULIA = { actorEmail: 'world-yulia@bbm.academy', source: 'portal' } as const
const ANTON = { actorEmail: 'world-anton@bbm.academy', source: 'portal' } as const
const KEY = 'bbm-academy-org/maps@main · world.yaml'

const db = getPlatformDb()

beforeAll(async () => {
  await fixtureWrite(async (tx) => {
    await ensureMemberByEmail({ email: YULIA.actorEmail, name: 'Юлия Мир' }, { db: tx })
    await ensureMemberByEmail({ email: ANTON.actorEmail, name: 'Антон Мир' }, { db: tx })
  })
})

beforeEach(async () => {
  await truncateAsFixture('truncate table core.world_work_status restart identity')
})

afterAll(async () => {
  await closePlatformDb()
})

const write = (
  ctx: typeof YULIA | typeof ANTON,
  workId: string,
  status: string,
  expectedVersion: number,
) => writeWorkStatus(ctx, { worldKey: KEY, workId, status: status as never, expectedVersion })

async function rowCount(): Promise<number> {
  const { rows } = await db.execute<{ n: string }>(
    sql`select count(*)::text as n from core.world_work_status`,
  )
  return Number(rows[0].n)
}

describe('the world_work_status table on core', () => {
  it('carries the module columns and the four audit columns', async () => {
    const { rows } = await db.execute<{ column_name: string }>(sql`
      select column_name from information_schema.columns
      where table_schema = 'core' and table_name = 'world_work_status'
      order by column_name
    `)
    expect(rows.map((r) => r.column_name)).toEqual(
      [
        'created_at',
        'created_by',
        'id',
        'status',
        'status_changed_at',
        'updated_at',
        'updated_by',
        'version',
        'work_id',
        'world_key',
      ].sort(),
    )
  })

  it('EARS-851: the database refuses a status outside the five', async () => {
    await expect(
      fixtureWrite((tx) =>
        tx.execute(
          sql`insert into core.world_work_status (world_key, work_id, status, version)
              values (${KEY}, 'w-x', 'started', 1)`,
        ),
      ),
    ).rejects.toThrow()
  })
})

describe('writing a work status', () => {
  it('EARS-859: a work with no row has no saved status', async () => {
    expect((await readSavedStatuses(KEY)).size).toBe(0)
  })

  it('EARS-862: a save stores the member as author, the change time now and version + 1', async () => {
    const before = Date.now()
    const first = await write(YULIA, 'w-site', 'in_progress', 0)
    expect(first.kind).toBe('saved')
    expect(first.current).toMatchObject({
      status: 'in_progress',
      version: 1,
      changedBy: 'Юлия Мир',
    })
    expect(first.current.changedAt!.getTime()).toBeGreaterThanOrEqual(before - 5_000)

    const second = await write(ANTON, 'w-site', 'done', 1)
    expect(second.current).toMatchObject({ status: 'done', version: 2, changedBy: 'Антон Мир' })

    const read = (await readSavedStatuses(KEY)).get('w-site')
    expect(read).toMatchObject({ status: 'done', version: 2, changedBy: 'Антон Мир' })
  })

  it('EARS-866: an equal status saves and records nothing, even with a stale version', async () => {
    await write(YULIA, 'w-site', 'in_progress', 0)
    const mark = await auditWatermark(db)
    const result = await write(ANTON, 'w-site', 'in_progress', 0)
    expect(result.kind).toBe('unchanged')
    expect(result.current).toMatchObject({ version: 1, changedBy: 'Юлия Мир' })
    expect(await auditEventsFor(db, mark, 'world_work_status')).toEqual([])
  })

  it('EARS-866: «не начато» on a work with no row creates no row', async () => {
    const result = await write(YULIA, 'w-site', 'not_started', 0)
    expect(result.kind).toBe('unchanged')
    expect(await rowCount()).toBe(0)
  })

  it('EARS-865: an outdated version is refused with who and when, and the current status', async () => {
    await write(YULIA, 'w-site', 'in_progress', 0)
    const result = await write(ANTON, 'w-site', 'done', 0)
    expect(result.kind).toBe('conflict')
    expect(result.current).toMatchObject({
      status: 'in_progress',
      version: 1,
      changedBy: 'Юлия Мир',
    })
    expect(result.current.changedAt).toBeInstanceOf(Date)
    expect((await readSavedStatuses(KEY)).get('w-site')?.status).toBe('in_progress')
  })

  it('EARS-865: a first write needs version 0 — any other version on a work with no row is refused', async () => {
    const result = await write(YULIA, 'w-site', 'done', 1)
    expect(result.kind).toBe('conflict')
    expect(await rowCount()).toBe(0)
  })

  /**
   * The lost-insert race, made deterministic: a holder transaction inserts the
   * work's first row and does NOT commit; the service write then finds no row
   * under `FOR UPDATE`, passes `decide()` and blocks on the (world_key, work_id)
   * unique index inside its `ON CONFLICT DO NOTHING` insert. Only after the
   * database reports it waiting on the holder does the holder commit — so the
   * write must take the insert-lost branch and re-decide against the winner.
   */
  async function raceAgainstUncommittedFirstWrite(
    holderStatus: string,
    writerStatus: string,
  ): ReturnType<typeof write> {
    let release!: () => void
    const released = new Promise<void>((resolve) => (release = resolve))
    let holderPid!: (pid: number) => void
    const pidKnown = new Promise<number>((resolve) => (holderPid = resolve))

    const holder = fixtureHolder(holderStatus, holderPid, released)
    const pid = await pidKnown
    const pending = write(ANTON, 'w-race', writerStatus, 0)
    try {
      expect(await isBlockedBy(pid)).toBe(true)
    } finally {
      release()
    }
    await holder
    return pending
  }

  function fixtureHolder(
    status: string,
    onPid: (pid: number) => void,
    released: Promise<void>,
  ): Promise<void> {
    return platformTransaction(YULIA, async (tx) => {
      await tx.execute(sql`insert into core.world_work_status
          (world_key, work_id, status, status_changed_at, version)
          values (${KEY}, 'w-race', ${status}, now(), 1)`)
      const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)
      onPid(Number(rows[0].pid))
      await released
    })
  }

  async function isBlockedBy(pid: number, timeoutMs = 5_000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const { rows } = await db.execute<{ n: number }>(
        sql`select count(*)::int as n from pg_stat_activity
             where ${pid} = any(pg_blocking_pids(pid))`,
      )
      if (Number(rows[0].n) > 0) return true
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
    return false
  }

  it('EARS-865: a first write that loses the insert race to a different status is refused with who and when', async () => {
    const result = await raceAgainstUncommittedFirstWrite('in_progress', 'done')
    expect(result.kind).toBe('conflict')
    expect(result.current).toMatchObject({
      status: 'in_progress',
      version: 1,
      changedBy: 'Юлия Мир',
    })
    expect(result.current.changedAt).toBeInstanceOf(Date)
    expect(await rowCount()).toBe(1)
  })

  it('EARS-866: a first write that loses the insert race to the same status is unchanged', async () => {
    const result = await raceAgainstUncommittedFirstWrite('done', 'done')
    expect(result.kind).toBe('unchanged')
    expect(result.current).toMatchObject({ status: 'done', version: 1, changedBy: 'Юлия Мир' })
    expect(await rowCount()).toBe(1)
  })

  it('EARS-864: a change is recorded in core.audit_event with its author and old and new status', async () => {
    await write(YULIA, 'w-site', 'in_progress', 0)
    const mark = await auditWatermark(db)
    await write(ANTON, 'w-site', 'waiting', 1)
    const events = await auditEventsFor(db, mark, 'world_work_status')
    expect(events).toHaveLength(1)
    expect(events[0].actor_email).toBe(ANTON.actorEmail)
    expect(events[0].source).toBe('portal')
    expect(events[0].diff.status).toMatchObject({ old: 'in_progress', new: 'waiting' })
    expect(events[0].diff.version).toMatchObject({ old: 1, new: 2 })
  })

  it('EARS-867: a row whose work id left the file is kept and used again when the id returns', async () => {
    await write(YULIA, 'w-site', 'delivering', 0)
    // The file no longer has w-site: nothing deletes the row — storage is keyed by
    // (world file, work id), not by the works of the current file.
    await write(YULIA, 'w-deck', 'in_progress', 0)
    const saved = await readSavedStatuses(KEY)
    expect(saved.get('w-site')).toMatchObject({ status: 'delivering', version: 1 })
    // The id returns: its next change continues from the kept version.
    const back = await write(ANTON, 'w-site', 'done', 1)
    expect(back.current).toMatchObject({ status: 'done', version: 2 })
  })

  it('keeps worlds apart: the same work id in another world file is another row', async () => {
    await write(YULIA, 'w-site', 'done', 0)
    const other = await writeWorkStatus(YULIA, {
      worldKey: 'bbm-academy-org/maps@main · other.yaml',
      workId: 'w-site',
      status: 'in_progress',
      expectedVersion: 0,
    })
    expect(other.kind).toBe('saved')
    expect(await rowCount()).toBe(2)
  })

  it('the stand seed door puts a status in place with its own change time and raises an existing version (#644)', async () => {
    const SEED = { actorEmail: YULIA.actorEmail, source: 'cli:world-acceptance-seed' } as const
    const longAgo = new Date('2026-10-01T09:00:00Z')
    await write(ANTON, 'w-site', 'done', 0)
    await overwriteWorkStatuses(SEED, KEY, [
      { workId: 'w-site', status: 'not_started', statusChangedAt: longAgo },
      { workId: 'w-deck', status: 'in_progress', statusChangedAt: longAgo },
    ])
    const saved = await readSavedStatuses(KEY)
    expect(saved.get('w-site')).toMatchObject({ status: 'not_started', version: 2 })
    expect(saved.get('w-deck')).toMatchObject({ status: 'in_progress', version: 1 })
    expect(saved.get('w-deck')?.changedAt?.toISOString()).toBe(longAgo.toISOString())
    // A card opened before the seed is refused, not silently overwritten (EARS-865).
    const stale = await write(ANTON, 'w-site', 'in_progress', 1)
    expect(stale.kind).toBe('conflict')
  })
})
