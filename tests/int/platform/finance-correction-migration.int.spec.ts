// @vitest-environment node
import { readFileSync } from 'node:fs'

import { sql } from 'drizzle-orm'
import type { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  accountBalances,
  currentMoneyOverview,
  getBudgetDashboard,
  getLiveBudget,
} from '@/lib/finance'
import { buildBudgetDashboard, type BudgetOperationMeta } from '@/lib/finance/budget/dashboard'
import { getBudgetDisplayReading, provisionalValuer } from '@/lib/finance/budget/reading'
import { replayBudget, type BudgetOperationFact } from '@/lib/finance/budget/replay'
import { evaluateCurrentMoney, selectCurrentMoneyAccounts } from '@/lib/finance/current-money'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import { everyFigure } from './finance-correction-fixture'
import { fixtureWrite, MEMBER } from './finance-helpers'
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

const plain = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_, one) =>
      typeof one === 'bigint' ? `${one}n` : one instanceof Map ? [...one] : one,
    ),
  )

const CURRENCIES = ['RUB', 'USD', 'EUR']
const everyDashboard = async () =>
  Promise.all(
    CURRENCIES.map(async (currency) => {
      const view = (await getBudgetDashboard(MEMBER, { period: 'all', currency }))!
      return plain({ ...view, candidates: null, precisions: null })
    }),
  )

/** The function `name` as migration `file` last wrote it. */
const functionOf = (file: string, name: string) => {
  const text = readFileSync(`src/lib/platform/db/migrations/${file}.sql`, 'utf8')
  const start = text.indexOf(`CREATE OR REPLACE FUNCTION "core"."${name}"`)
  return text.slice(start, text.indexOf('$$;', start) + 3)
}
const triggerOf = (file: string, name: string) => {
  const text = readFileSync(`src/lib/platform/db/migrations/${file}.sql`, 'utf8')
  const start = text.indexOf(`CREATE OR REPLACE TRIGGER "${name}"`)
  return text.slice(start, text.indexOf(';', start) + 1)
}

/** Back to the schema of `0026`. */
async function undo0027(client: Client): Promise<void> {
  await client.query(`
    drop trigger finance_intake_operation_recorded on core.finance_intake_item;
    drop table core.finance_intake_operation;
    drop function core.finance_intake_operation_record();
    drop function core.finance_intake_operation_immutable();
    ${functionOf('0011_finance_document_lifecycle', 'finance_intake_document_retained')}
    ${functionOf('0012_finance_document_content_digest', 'finance_document_retained')}
    ${functionOf('0019_finance_settles_item', 'finance_document_link_retained')}
    ${triggerOf('0019_finance_settles_item', 'finance_intake_item_audit')}
    ${triggerOf('0016_audit_columns', 'finance_operation_audit')}
    drop function core.finance_operation_in_force(integer);
    alter table core.finance_intake_item drop column entry_key, drop column closed_by_reversal;
    alter table core.finance_operation drop column replaces, drop column day_order_of, drop column reason;
    create unique index finance_intake_item_source_ref_unique
      on core.finance_intake_item (source, source_ref) where source_ref is not null`)
}

/** What the readings were made of before `0027`: their own queries, copied from that release. */
async function readAsOf0026(client: Client) {
  const rows = async (text: string) => (await client.query(text)).rows as Record<string, unknown>[]
  const nullable = (value: unknown) => (value === null ? null : Number(value))
  const operations = new Map<number, BudgetOperationFact>()
  for (const row of await rows(`
    select o.id, o.occurred_on::text as occurred_on, o.reverses, i.id as item, i.settles_item_id
      from core.finance_operation o left join core.finance_intake_item i on i.operation_id = o.id
     order by o.occurred_on, o.id`)) {
    operations.set(Number(row.id), {
      operationId: Number(row.id),
      occurredOn: String(row.occurred_on),
      reverses: nullable(row.reverses),
      intakeItemId: nullable(row.item),
      settlesItemId: nullable(row.settles_item_id),
      steps: [],
      postings: [],
    })
  }
  for (const row of await rows(`
    select * from core.finance_conversion_step order by operation_id, step_no`)) {
    operations.get(Number(row.operation_id))!.steps.push({
      stepNo: Number(row.step_no),
      fromCurrency: String(row.from_currency),
      toCurrency: String(row.to_currency),
    })
  }
  for (const row of await rows(`
    select p.*, a.kind, a.is_system, cs.step_no
      from core.finance_posting p join core.finance_account a on a.id = p.account_id
      left join core.finance_conversion_step cs on cs.id = p.conversion_step_id
     order by p.operation_id, p.id`)) {
    operations.get(Number(row.operation_id))!.postings.push({
      postingId: Number(row.id),
      accountId: Number(row.account_id),
      accountKind: String(row.kind),
      isSystem: row.is_system === true,
      currency: String(row.currency),
      amount: BigInt(String(row.amount)),
      projectId: nullable(row.project_id),
      memberId: nullable(row.member_id),
      categoryId: nullable(row.category_id),
      conversionStepNo: nullable(row.step_no),
    })
  }
  const metas = new Map<number, BudgetOperationMeta>()
  for (const row of await rows(`
    select o.id, coalesce(ip.name, op.name) as purpose, i.counterparty_id,
           coalesce(i.settles_item_id, i.id) as request_item_id
      from core.finance_operation o
      left join core.finance_intake_item i on i.operation_id = o.id
      left join core.finance_purpose ip on ip.id = i.purpose_id
      left join core.finance_purpose op on op.id = o.purpose_id`)) {
    metas.set(Number(row.id), {
      purpose: row.purpose === null ? null : String(row.purpose),
      counterpartyId: nullable(row.counterparty_id),
      requestItemId: nullable(row.request_item_id),
    })
  }
  const balances = await rows(`
    select a.id, coalesce(sum(p.amount), 0)::text as balance
      from core.finance_account a left join core.finance_posting p on p.account_id = a.id
     group by a.id order by a.id`)
  return {
    operations: [...operations.values()],
    metas,
    balances: balances.map((row) => [Number(row.id), BigInt(String(row.balance))]),
  }
}

/** The dashboard of those facts. Its rates and names are not the migration's to touch. */
async function oldDashboards(old: Awaited<ReturnType<typeof readAsOf0026>>) {
  const names = async (table: string) =>
    new Map(
      (await rowsOf(sql`select id, name from ${sql.raw(`core.${table}`)}`)).map((row) => [
        Number(row.id),
        String(row.name),
      ]),
    )
  const [projects, categories, counterparties] = [
    await names('finance_project'),
    await names('finance_category'),
    await names('finance_counterparty'),
  ]
  const budget = (await getLiveBudget(MEMBER))!
  const provisionalValue = await provisionalValuer(budget.currency, old.operations)
  return Promise.all(
    CURRENCIES.map(async (currency) => {
      const now = (await getBudgetDisplayReading(MEMBER, currency))!
      const reading = replayBudget({
        budget,
        operations: old.operations,
        provisionalValue,
        asOf: now.today,
      })
      const dashboard = buildBudgetDashboard({
        reading,
        committed: now.committed,
        today: now.today,
        display: now.display,
        period: 'all',
        operations: old.metas,
        names: { projects, categories, counterparties },
      })
      return plain({ ...dashboard, candidates: null, precisions: null })
    }),
  )
}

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

  it('EARS-942/947: across 0026 and 0027 every balance and every figure stays, read before by the queries of 0026', async () => {
    const figures = await everyFigure()
    const shown = await everyDashboard()
    await asMigrator(async (client) => {
      await client.query('begin')
      try {
        await undo0027(client)
        const old = await readAsOf0026(client)
        await client.query(MIGRATION)
        await client.query('commit')
        // The readers of 0026 and today's, each over its own schema.
        expect(await oldDashboards(old)).toEqual(shown)
        expect(old.balances).toEqual(
          (await accountBalances()).map(({ accountId, balance }) => [accountId, balance]),
        )
        for (const reportingCurrency of ['RUB', 'USD']) {
          expect(
            plain(
              evaluateCurrentMoney({
                reportingCurrency,
                accounts: selectCurrentMoneyAccounts(await accountBalances()),
                operations: old.operations,
              }),
            ),
          ).toEqual(plain(await currentMoneyOverview(reportingCurrency)))
        }
      } catch (error) {
        await client.query('rollback')
        throw error
      }
    })
    expect(await everyFigure()).toEqual(figures)
    expect(await everyDashboard()).toEqual(shown)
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
