// @vitest-environment node
import { readFileSync } from 'node:fs'

import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import { everyFigure } from './finance-correction-fixture'
import { fixtureWrite } from './finance-helpers'
import {
  pinMoscowDay,
  resetRegisterLedger,
  seedRichLedger,
  TODAY,
} from './finance-register-fixture'
import { asMigrator, truncateAsFixture } from './privilege-helpers'

/**
 * Migration 1 of spec 736 (`0027`, issue #389) on a ledger as production's: reversals,
 * exchanges, a debt repaid in part and debts repaid whole.
 *
 * Its data step is run again here over a table that is empty, as it was on the day.
 */
const MIGRATION = readFileSync(
  'src/lib/platform/db/migrations/0027_finance_operation_correction.sql',
  'utf8',
)
const BACKFILL = /-- data-step:begin\n([\s\S]*?)-- data-step:end/.exec(MIGRATION)![1]

const rowsOf = async (query: ReturnType<typeof sql>) =>
  (await getPlatformDb().execute(query)).rows as Record<string, unknown>[]

beforeAll(async () => {
  pinMoscowDay(TODAY)
  await resetRegisterLedger()
  await seedRichLedger()
}, 120_000)
afterAll(async () => {
  vi.useRealTimers()
  await closePlatformDb()
})

describe('0027_finance_operation_correction', () => {
  it('EARS-942/949: the backfill names every operation an item stands for, reversed ones and requests too, and moves no figure', async () => {
    const figures = await everyFigure()
    const expected = await rowsOf(sql`
      select i.id as intake_item_id, i.operation_id, i.counterparty_id, o.created_at, o.created_by
        from core.finance_intake_item i join core.finance_operation o on o.id = i.operation_id
       order by i.operation_id`)
    const [{ reversed, requests }] = await rowsOf(sql`
      select count(*) filter (where exists (select 1 from core.finance_operation r where r.reverses = i.operation_id))::int as reversed,
             count(*) filter (where i.source = 'request')::int as requests
        from core.finance_intake_item i where i.operation_id is not null`)
    expect(Number(reversed)).toBeGreaterThan(0)
    expect(Number(requests)).toBeGreaterThan(0)

    await truncateAsFixture('truncate table core.finance_intake_operation restart identity')
    expect(await everyFigure()).not.toEqual(figures)
    await asMigrator((client) => client.query(BACKFILL))

    expect(
      await rowsOf(sql`
        select intake_item_id, operation_id, counterparty_id, created_at, created_by
          from core.finance_intake_operation order by operation_id`),
    ).toEqual(expected)
    expect(await everyFigure()).toEqual(figures)
  }, 60_000)

  it('EARS-947: operations recorded before it keep their order by number and carry no reason', async () => {
    const [row] = await rowsOf(sql`
      select count(*)::int as all, count(reason)::int as reason, count(replaces)::int as replaces,
             count(day_order_of)::int as place from core.finance_operation`)
    expect(row).toMatchObject({ reason: 0, replaces: 0, place: 0 })
    expect(Number(row.all)).toBeGreaterThan(20)
  })

  it('EARS-942: an operation belongs to one item, whichever code points an item at it', async () => {
    const [{ id, operation_id: operation }] = await rowsOf(sql`
      select id, operation_id from core.finance_intake_item where status = 'posted' and source = 'manual'
       order by id limit 1`)
    await fixtureWrite((tx) =>
      tx.execute(sql`
        insert into core.finance_operation (occurred_on, source, reverses)
        select occurred_on, 'reversal', id from core.finance_operation where id = ${operation}`),
    )
    await fixtureWrite((tx) =>
      tx.execute(sql`
        update core.finance_intake_item
           set status = 'refused', operation_id = null, closed_by_reversal = true, refusal_reason = 'x'
         where id = ${id}`),
    )
    await expect(
      fixtureWrite((tx) =>
        tx.execute(sql`
          insert into core.finance_intake_item
                 (source, kind, status, occurred_on, amount, currency, project_id, account_id, created_by,
                  posted_by, posted_at, operation_id)
          select 'manual', 'income', 'posted', occurred_on, amount, currency, project_id, account_id,
                 created_by, created_by, now(), ${operation}
            from core.finance_intake_item where id = ${id}`),
      ),
    ).rejects.toMatchObject({
      cause: expect.objectContaining({
        message: expect.stringContaining('another item produced it'),
      }),
    })
  })
})
