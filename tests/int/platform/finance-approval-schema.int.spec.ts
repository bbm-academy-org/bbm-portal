// @vitest-environment node
import { readFileSync } from 'node:fs'

import { eq, sql } from 'drizzle-orm'
import type { Client } from 'pg'
import { afterAll, beforeEach, describe, expect, expectTypeOf, it } from 'vitest'

import {
  createBudget,
  createCategory,
  createCurrency,
  createProject,
  deleteReferenceRow,
  FinanceRefusal,
  getBudgetReading,
  getLiveBudget,
  postIntakeItem,
  retireBudget,
  updateBudget,
  uploadFinanceDocument,
} from '@/lib/finance'
import { loadBudgetFacts } from '@/lib/finance/approval/facts'
import { evaluateBudget, evaluateProposal, RESERVE_LINE } from '@/lib/finance/approval/result'
import {
  APPROVAL_SETTINGS,
  DEFAULT_APPROVAL_SETTINGS,
  type ApprovalSettingName,
} from '@/lib/finance/approval/settings'
import { closePlatformDb, getPlatformDb, type PlatformDb } from '@/lib/platform/db/client'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetMove,
  financeBudgetProposal,
  financeBudgetReaction,
  financeBudgetReply,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
  type FinanceBudgetRoundRow,
  type FinanceVoteAnswer,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { auditEventsFor, auditWatermark } from './audit-helpers'
import {
  ADMIN,
  APPROVER,
  ENTRY,
  fixtureWrite,
  fundProjectId,
  MEMBER,
  seedIntakeItemFor,
  seedIntakeReferences,
  seedMember,
  truncateFinanceTables,
} from './finance-helpers'
import { asMigrator } from './privilege-helpers'

/**
 * The tables of the budget vote against a real database — spec 746 «Data model»
 * (issues #765, #788): what the CHECKs refuse, that a voted budget never reads as
 * the overall limit, that migration `0024` leaves today's limit alone and `0025` what
 * was voted on under it, and that the stored rows reach the pure function unchanged.
 * Invented figures.
 */
const db = getPlatformDb()
let author: number

beforeEach(async () => {
  await truncateFinanceTables()
  author = await seedMember(APPROVER.email, 'Approver Person')
  await createCurrency(ADMIN, { code: 'RUB', name: 'Рубль', precision: 2 })
})

afterAll(async () => {
  await closePlatformDb()
})

const LIMIT = {
  name: 'Общий лимит',
  limitAmount: 5_000_00n,
  currency: 'RUB',
  startsOn: '2026-01-01',
}

async function refusalOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('expected a refusal')
}

/** The name of the CHECK or index that refused a raw write. */
async function constraintOf(promise: Promise<unknown>): Promise<string | undefined> {
  let node = (await refusalOf(promise)) as { constraint?: string; cause?: unknown } | undefined
  while (node !== undefined && node.constraint === undefined) {
    node = node.cause as typeof node
  }
  return node?.constraint
}

async function votedBudget(
  projectId: number,
  more: Partial<typeof financeBudget.$inferInsert> = {},
): Promise<number> {
  return fixtureWrite(async (tx) => {
    const [row] = await tx
      .insert(financeBudget)
      .values({
        projectId,
        name: 'Бюджет на голосовании',
        mode: 'voted',
        currency: 'RUB',
        startsOn: '2027-01-01',
        endsOn: '2027-12-31',
        authorMemberId: author,
        ...more,
      })
      .returning({ id: financeBudget.id })
    return row.id
  })
}

describe('the settings row of the vote (spec 746 «Data model»)', () => {
  const save = (values: Partial<Record<ApprovalSettingName, number>>) =>
    fixtureWrite((tx) => tx.update(financeApprovalSettings).set(values))

  it('EARS-1047: neither term may be below two days', async () => {
    expect(await constraintOf(save({ minVotingDays: 1 }))).toBe(
      'finance_approval_settings_min_voting_days',
    )
    expect(await constraintOf(save({ votingDays: 1, minVotingDays: 1 }))).toMatch(
      /^finance_approval_settings_(min_)?voting_days$/,
    )
  })

  it.each(Object.keys(APPROVAL_SETTINGS) as ApprovalSettingName[])(
    'EARS-1047: the CHECK of %s holds exactly the range the module names',
    async (name) => {
      const { min, max } = APPROVAL_SETTINGS[name]
      // The three terms keep their order, so the others give way at each end.
      const terms = ['minVotingDays', 'votingDays', 'maxVotingDays'] as const
      const place = terms.findIndex((term) => term === name)
      const other = Object.fromEntries(
        place === -1
          ? []
          : terms.map((term, at) => [term, APPROVAL_SETTINGS[term][at < place ? 'min' : 'max']]),
      )
      const lowest = place === -1 ? {} : { minVotingDays: 2, votingDays: 2 }
      const column = name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
      await save({ ...other, ...lowest, [name]: min })
      await save({ ...other, [name]: max })
      // Beyond an end of the usual term the order of the terms is broken too.
      for (const beyond of [min - 1, max + 1]) {
        expect(await constraintOf(save({ ...other, [name]: beyond }))).toMatch(
          /^finance_approval_settings_/,
        )
      }
      // So the CHECK of the range is also read by itself.
      const { rows } = await db.execute<{ definition: string }>(
        sql`select pg_get_constraintdef(oid) as definition from pg_constraint
            where conname = ${`finance_approval_settings_${column}`}`,
      )
      expect(rows.map(({ definition }) => definition)).toEqual([
        `CHECK (((${column} >= ${min}) AND (${column} <= ${max})))`,
      ])
      const [row] = await db.select().from(financeApprovalSettings)
      expect(row[name]).toBe(max)
    },
  )

  it('EARS-1047: refuses a voting term above the longest one', async () => {
    expect(await constraintOf(save({ votingDays: 61 }))).toBe(
      'finance_approval_settings_longest_term_ordered',
    )
  })

  it('EARS-1047: refuses a voting term below the shortest one, and a second row', async () => {
    expect(await constraintOf(save({ votingDays: 4, minVotingDays: 5 }))).toBe(
      'finance_approval_settings_terms_ordered',
    )
    expect(
      await constraintOf(
        fixtureWrite((tx) =>
          tx.insert(financeApprovalSettings).values({ id: 2, ...DEFAULT_APPROVAL_SETTINGS }),
        ),
      ),
    ).toBe('finance_approval_settings_single_row')
  })

  it('a change is in the edit audit with the old and the new value', async () => {
    const mark = await auditWatermark(db)
    await save({ votingDays: 5, maxVotingDays: 21 })
    const [event] = await auditEventsFor(db, mark, 'finance_approval_settings')
    expect(event.diff).toEqual({
      voting_days: { old: 7, new: 5 },
      max_voting_days: { old: 60, new: 21 },
    })
  })
})

describe('a voted budget is never the overall limit (spec 746 «Data model»)', () => {
  it('is not returned as the limit, alone or beside it, whichever came first', async () => {
    const fund = await fundProjectId()
    await votedBudget(fund)
    expect(await getLiveBudget(MEMBER)).toBeNull()
    expect(await getBudgetReading(MEMBER)).toBeNull()

    const limit = await createBudget(APPROVER, LIMIT)
    await votedBudget(fund, { startsOn: '2028-01-01', endsOn: '2028-12-31' })

    expect(await getLiveBudget(MEMBER)).toEqual(limit)
    expect((await getBudgetReading(MEMBER))?.limit).toBe(LIMIT.limitAmount)
  })

  it('a second direct limit beside a voted budget is still refused, also by the index', async () => {
    const fund = await fundProjectId()
    await votedBudget(fund)
    await createBudget(APPROVER, LIMIT)
    expect(await refusalOf(createBudget(APPROVER, LIMIT))).toBeInstanceOf(FinanceRefusal)
    expect(
      await constraintOf(
        fixtureWrite((tx) => tx.insert(financeBudget).values({ ...LIMIT, projectId: fund })),
      ),
    ).toBe('finance_budget_one_live_per_project')
  })

  it('its id is refused by the edit and the retirement of the limit, and nothing changes', async () => {
    const id = await votedBudget(await fundProjectId())
    const before = await db.select().from(financeBudget)

    for (const act of [
      () => updateBudget(APPROVER, id, { limitAmount: 1n }),
      () => updateBudget(APPROVER, id, { name: 'Другое имя' }),
      () => retireBudget(APPROVER, id),
    ]) {
      const refusal = await refusalOf(act())
      expect(refusal).toBeInstanceOf(FinanceRefusal)
      expect(String(refusal)).toContain('голосован')
    }
    expect(await db.select().from(financeBudget)).toEqual(before)
  })

  it('a row of one mode cannot carry the facts of the other', async () => {
    const fund = await fundProjectId()
    const direct = { ...LIMIT, projectId: fund }
    const insert = (values: typeof financeBudget.$inferInsert) =>
      constraintOf(fixtureWrite((tx) => tx.insert(financeBudget).values(values)))

    expect(await insert({ ...direct, limitAmount: null })).toBe('finance_budget_limit_by_mode')
    expect(await insert({ ...direct, limitAmount: 0n })).toBe('finance_budget_limit_by_mode')
    expect(await insert({ ...direct, endsOn: '2026-12-31' })).toBe('finance_budget_facts_by_mode')
    expect(await constraintOf(votedBudget(fund, { limitAmount: 1n }))).toBe(
      'finance_budget_limit_by_mode',
    )
    expect(await constraintOf(votedBudget(fund, { endsOn: null }))).toBe(
      'finance_budget_facts_by_mode',
    )
    expect(await constraintOf(votedBudget(fund, { authorMemberId: null }))).toBe(
      'finance_budget_facts_by_mode',
    )
    expect(await constraintOf(votedBudget(fund, { endsOn: '2026-12-31' }))).toBe(
      'finance_budget_period_ordered',
    )
    expect(await constraintOf(votedBudget(fund, { closedOn: '2027-02-01' }))).toBe(
      'finance_budget_close_agreement',
    )
  })
})

describe('the edit audit of a vote (spec 201)', () => {
  it('records who answered what by value, and of a free text only that it changed', async () => {
    const [member] = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    const mark = await auditWatermark(db)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      const [voter] = await addVoters(tx, proposal.id, [member])
      const round = await addRound(tx, proposal.id, project)
      const [line] = await addLines(tx, proposal.id, round, [[null, 1000n]])
      await addVote(tx, round.id, line.id, voter.id, 'objection')
      await tx
        .update(financeBudget)
        .set({ closedOn: '2027-04-01', closeReason: 'Личная причина' })
        .where(eq(financeBudget.id, budget))
    })
    const [vote] = await auditEventsFor(db, mark, 'finance_budget_vote')
    expect(vote.diff.answer).toEqual({ new: 'objection' })
    expect(vote.diff.comment).toEqual({ changed: true })
    const [closing] = await auditEventsFor(db, mark, 'finance_budget')
    expect(closing.diff).toEqual({
      closed_on: { old: null, new: '2027-04-01' },
      close_reason: { changed: true },
    })
  })
})

const migration = (name: string) =>
  readFileSync(`src/lib/platform/db/migrations/${name}.sql`, 'utf8')
const FIRST_RULES = migration('0024_finance_budget_approval')
const OPEN_VOTE = migration('0025_finance_budget_open_vote')
const LONGEST_TERM = migration('0026_finance_approval_longest_term')

/** The tables of `0024`, children first. */
const NEW_TABLES = [
  'finance_budget_reaction',
  'finance_budget_reply',
  'finance_budget_vote',
  'finance_budget_voter',
  'finance_budget_move',
  'finance_budget_line',
  'finance_budget_round',
  'finance_budget_proposal',
  'finance_approval_settings',
]

/** Back to the `finance_budget` of migrations `0021`–`0023`. */
async function undoMigrations(client: Client): Promise<void> {
  for (const table of NEW_TABLES) await client.query(`drop table core.${table}`)
  await client.query(`
    drop index core.finance_budget_one_live_per_project;
    alter table core.finance_budget
      drop constraint finance_budget_mode_allowed,
      drop constraint finance_budget_limit_by_mode,
      drop constraint finance_budget_facts_by_mode,
      drop constraint finance_budget_period_ordered,
      drop constraint finance_budget_close_agreement,
      drop column mode, drop column ends_on, drop column author_member_id,
      drop column closed_on, drop column close_reason,
      alter column limit_amount set not null,
      add constraint finance_budget_limit_positive check (limit_amount > 0);
    create unique index finance_budget_one_live_per_project
      on core.finance_budget (project_id) where retired_at is null`)
}

describe('migration 0024 on a database that holds a limit', () => {
  it('leaves the limit, its first day, what is spent and every budget row as they were', async () => {
    await truncateFinanceTables()
    const refs = await seedIntakeReferences()
    const retired = await createBudget(APPROVER, { ...LIMIT, name: 'Прежний лимит' })
    await retireBudget(APPROVER, retired.id)
    await createBudget(APPROVER, LIMIT)
    const item = await seedIntakeItemFor(ENTRY, refs)
    await fixtureWrite((tx) =>
      tx.execute(
        sql`update core.finance_intake_item set status = 'approved' where id = ${item.id}`,
      ),
    )
    await uploadFinanceDocument(
      ENTRY,
      {
        filename: 'receipt.pdf',
        mime: 'application/pdf',
        bytes: Buffer.from('%PDF-1.7 receipt'),
        kind: 'fiscal_receipt',
        intakeItemIds: [item.id],
      },
      {
        driver: 'local',
        bucket: null,
        put: async () => {},
        get: async () => Buffer.alloc(0),
        remove: async () => {},
      },
    )
    await postIntakeItem(APPROVER, item.id)

    const limitBefore = await getLiveBudget(MEMBER)
    const readingBefore = await getBudgetReading(MEMBER)
    expect(readingBefore?.spent).toEqual({ status: 'known', amount: 120_000n })

    const shipped = `select id, project_id, name, limit_amount, currency, starts_on, retired_at,
      created_at, created_by, updated_at, updated_by from core.finance_budget order by id`
    await asMigrator(async (client) => {
      await client.query('begin')
      try {
        const before = (await client.query(shipped)).rows
        await undoMigrations(client)
        // The files as they ship; their breakpoints are comments to Postgres.
        await client.query(FIRST_RULES)
        await client.query(OPEN_VOTE)
        await client.query(LONGEST_TERM)
        const after = await client.query(shipped)
        expect(after.rows).toEqual(before)
        expect(after.rows).toHaveLength(2)
        const modes = await client.query('select distinct mode from core.finance_budget')
        expect(modes.rows).toEqual([{ mode: 'direct' }])
        await client.query('commit')
      } catch (error) {
        await client.query('rollback')
        throw error
      }
    })

    expect(await getLiveBudget(MEMBER)).toEqual(limitBefore)
    expect(await getBudgetReading(MEMBER)).toEqual(readingBefore)
    // Together they write the one row of settings, with the defaults the module names.
    const settings = await db.select().from(financeApprovalSettings)
    expect(settings).toHaveLength(1)
    expect(settings[0]).toMatchObject({ id: 1, ...DEFAULT_APPROVAL_SETTINGS })
  })
})

describe('migration 0025 on a database filled under 0024', () => {
  /** Every row of the tables of the vote, without the columns `0025` adds or stamps. */
  async function rowsOf(client: Client): Promise<Record<string, unknown[]>> {
    const rows: Record<string, unknown[]> = {}
    for (const table of NEW_TABLES) {
      const { rows: found } = await client.query(
        `select to_jsonb(t) - array['updated_at', 'updated_by', 'version_number', 'put_at',
           'term_ends_on', 'change_reason'] as row from core.${table} t order by id`,
      )
      rows[table] = found.map(({ row }) => row)
    }
    return rows
  }

  it.each([
    { stored: [7, 1], raised: [7, 2] },
    { stored: [1, 1], raised: [2, 2] },
    { stored: [10, 5], raised: [10, 5] },
  ])(
    'keeps every row, gives the lines their version and raises the terms $stored to $raised',
    async ({ stored, raised }) => {
      const project = (await createProject(ADMIN, { name: 'Курс' })).id
      const content = (await createCategory(ADMIN, { name: 'Контент', allocable: true })).id

      await asMigrator(async (client) => {
        await client.query('begin')
        try {
          await undoMigrations(client)
          await client.query(FIRST_RULES)
          const {
            rows: [{ id: budget }],
          } = await client.query(
            `insert into core.finance_budget
               (project_id, name, mode, currency, starts_on, ends_on, author_member_id)
             values ($1, 'Бюджет', 'voted', 'RUB', '2027-01-01', '2027-12-31', $2)
             returning id`,
            [project, author],
          )
          await client.query(
            'update core.finance_approval_settings set voting_days = $1, min_voting_days = $2',
            stored,
          )
          // Proposal 1 is cancelled, 2 is voted on, 3 is a draft.
          await client.query(
            `insert into core.finance_budget_proposal
               (id, kind, budget_id, author_member_id, total_amount,
                voting_days, min_voting_days, reply_days, reaction_days, min_voters)
             values (1, 'initial', $1, $2, 1000, 7, 1, 3, 2, 2),
                    (2, 'initial', $1, $2, 1000, 7, 1, 3, 2, 2),
                    (3, 'initial', $1, $2, 1000, null, null, null, null, null)`,
            [budget, author],
          )
          await client.query(
            `insert into core.finance_budget_round
               (id, proposal_id, round_number, version_number, opened_at, deadline_on,
                project_id, starts_on, ends_on, withdrawn_at)
             values (1, 1, 1, 1, '2027-02-01T09:00:00Z', '2027-02-08', $1,
                     '2027-01-01', '2027-12-31', '2027-02-02T09:00:00Z'),
                    (2, 2, 1, 2, '2027-03-01T09:00:00Z', '2027-03-08', $1,
                     '2027-01-01', '2027-12-31', null)`,
            [project],
          )
          await client.query(
            `insert into core.finance_budget_line
               (id, proposal_id, round_id, category_id, article_name, amount)
             values (1, 1, 1, $1, 'Контент', 1000), (2, 2, 2, $1, 'Контент', 1000),
                    (3, 2, 2, null, 'Резерв', 0), (4, 3, null, $1, null, 1000)`,
            [content],
          )
          await client.query(
            `insert into core.finance_budget_voter (id, proposal_id, member_id, roles)
             values (1, 2, $1, '[]')`,
            [author],
          )
          await client.query(`
            insert into core.finance_budget_vote
              (id, round_id, line_id, voter_id, answer, comment, voted_at)
              values (1, 2, 2, 1, 'objection', 'Причина', '2027-03-02T09:00:00Z');
            insert into core.finance_budget_reply (id, vote_id, author_member_id, body, replied_at)
              values (1, 1, ${author}, 'Ответ', '2027-03-03T09:00:00Z');
            insert into core.finance_budget_reaction (id, vote_id, reply_id, kind, reacted_at)
              values (1, 1, 1, 'reply_rejected', '2027-03-04T09:00:00Z')`)

          const before = await rowsOf(client)
          await client.query(OPEN_VOTE)
          const after = await rowsOf(client)
          const [settings] = before.finance_approval_settings as Record<string, unknown>[]
          expect(after).toEqual({
            ...before,
            finance_approval_settings: [
              { ...settings, voting_days: raised[0], min_voting_days: raised[1] },
            ],
          })

          const lines = await client.query(
            `select id, version_number, put_at, term_ends_on::text, change_reason
               from core.finance_budget_line order by id`,
          )
          const fresh = { version_number: null, put_at: null, term_ends_on: null }
          expect(lines.rows).toEqual([
            {
              id: 1,
              version_number: 1,
              put_at: new Date('2027-02-01T09:00:00Z'),
              term_ends_on: '2027-02-08',
              change_reason: null,
            },
            {
              id: 2,
              version_number: 2,
              put_at: OPENED,
              term_ends_on: '2027-03-08',
              change_reason: null,
            },
            { id: 3, version_number: 2, put_at: OPENED, term_ends_on: null, change_reason: null },
            { id: 4, ...fresh, change_reason: null },
          ])

          // The release before it may come back: what it writes is still accepted.
          await client.query(`
            insert into core.finance_budget_proposal
              (id, kind, budget_id, author_member_id, total_amount,
               voting_days, min_voting_days, reply_days, reaction_days, min_voters)
              values (4, 'initial', ${budget}, ${author}, 1000, 7, 1, 3, 2, 2);
            insert into core.finance_budget_round
              (id, proposal_id, round_number, version_number, opened_at, deadline_on)
              values (4, 4, 1, 3, now(), '2027-04-08');
            insert into core.finance_budget_line (id, proposal_id, round_id, article_name, amount)
              values (5, 4, 4, 'Резерв', 1000)`)
        } finally {
          await client.query('rollback')
        }
      })
    },
  )
})

describe('migration 0026 on a database filled under 0025', () => {
  it('EARS-1048: writes 60 where settings are held, and nowhere else', async () => {
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    await asMigrator(async (client) => {
      await client.query('begin')
      try {
        await undoMigrations(client)
        await client.query(FIRST_RULES)
        await client.query(OPEN_VOTE)
        const {
          rows: [{ id: budget }],
        } = await client.query(
          `insert into core.finance_budget
             (project_id, name, mode, currency, starts_on, ends_on, author_member_id)
           values ($1, 'Бюджет', 'voted', 'RUB', '2027-01-01', '2027-12-31', $2) returning id`,
          [project, author],
        )
        // Proposal 1 keeps the settings of its vote, 2 is a draft.
        await client.query(
          `insert into core.finance_budget_proposal
             (id, kind, budget_id, author_member_id, total_amount,
              voting_days, min_voting_days, reaction_days, min_voters)
           values (1, 'initial', $1, $2, 1000, 50, 2, 2, 2),
                  (2, 'initial', $1, $2, 1000, null, null, null, null)`,
          [budget, author],
        )
        const read = async (table: string) =>
          (
            await client.query(
              `select to_jsonb(t) - array['updated_at', 'updated_by'] as row
                 from core.${table} t order by id`,
            )
          ).rows.map(({ row }) => row)
        const settings = await read('finance_approval_settings')
        const proposals = await read('finance_budget_proposal')

        await client.query(LONGEST_TERM)

        expect(await read('finance_approval_settings')).toEqual([
          { ...settings[0], max_voting_days: 60 },
        ])
        expect(await read('finance_budget_proposal')).toEqual([
          { ...proposals[0], max_voting_days: 60 },
          { ...proposals[1], max_voting_days: null },
        ])
      } finally {
        await client.query('rollback')
      }
    })
  })
})

describe('an amount changed inside the vote (spec 746 «Data model»)', () => {
  it('EARS-1016: is a new row of the same article with a version of its own', async () => {
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    const { proposal, round } = await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      const round = await addRound(tx, proposal.id, project)
      await addLines(tx, proposal.id, round, [[null, 1000n]])
      return { proposal, round }
    })
    const add = (more: Partial<typeof financeBudgetLine.$inferInsert>) =>
      fixtureWrite((tx) =>
        tx.insert(financeBudgetLine).values({
          proposalId: proposal.id,
          roundId: round.id,
          articleName: 'Резерв',
          amount: 800n,
          versionNumber: 2,
          putAt: DURING,
          termEndsOn: '2027-03-09',
          changeReason: 'Дешевле',
          ...more,
        }),
      )
    const mark = await auditWatermark(db)
    await add({})
    const [event] = await auditEventsFor(db, mark, 'finance_budget_line')
    expect(event.diff).toMatchObject({
      version_number: { new: 2 },
      term_ends_on: { new: '2027-03-09' },
      change_reason: { changed: true },
    })

    expect(await constraintOf(add({}))).toBe('finance_budget_line_one_per_article')
    const whole = 'finance_budget_line_version_whole'
    expect(await constraintOf(add({ versionNumber: 3, putAt: null }))).toBe(whole)
    expect(await constraintOf(add({ versionNumber: 3, termEndsOn: null }))).toBe(whole)
    expect(await constraintOf(add({ versionNumber: 3, amount: 0n }))).toBe(whole)
    expect(await constraintOf(add({ versionNumber: 3, roundId: null }))).toBe(whole)
    expect(await constraintOf(add({ versionNumber: 3, changeReason: ' ' }))).toBe(
      'finance_budget_line_change_reason_present',
    )
    await add({ versionNumber: 3, amount: 0n, termEndsOn: null })
  })

  it('a proposal has one vote, and its settings are whole without the days to reply', async () => {
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    const proposal = await fixtureWrite(async (tx) => {
      const opened = await openedProposal(tx, budget)
      await addRound(tx, opened.id, project)
      return opened
    })
    expect(proposal.replyDays).toBeNull()
    expect(await constraintOf(fixtureWrite((tx) => addRound(tx, proposal.id, project)))).toBe(
      'finance_budget_round_one_per_proposal',
    )
    expect(
      await constraintOf(fixtureWrite((tx) => openedProposal(tx, budget, { reactionDays: null }))),
    ).toBe('finance_budget_proposal_settings_whole')
  })
})

// ── the stored facts and the function ────────────────────────────────────────

const OPENED = new Date('2027-03-01T09:00:00Z')
const DURING = new Date('2027-03-02T09:00:00Z')
/** The term's last day is 8 March: it is over at 9 March 00:00 in Moscow. */
const TERM = new Date('2027-03-08T21:00:00Z')
const hoursAfter = (from: Date, hours: number) => new Date(from.getTime() + hours * 3_600_000)

async function openedProposal(
  tx: PlatformTx,
  budgetId: number,
  more: Partial<typeof financeBudgetProposal.$inferInsert> = {},
) {
  const [proposal] = await tx
    .insert(financeBudgetProposal)
    .values({
      kind: 'initial',
      budgetId,
      authorMemberId: author,
      totalAmount: 1000n,
      ...DEFAULT_APPROVAL_SETTINGS,
      ...more,
    })
    .returning()
  return proposal
}

async function addRound(
  tx: PlatformTx,
  proposalId: number,
  projectId: number,
  more: Partial<typeof financeBudgetRound.$inferInsert> = {},
) {
  const [round] = await tx
    .insert(financeBudgetRound)
    .values({
      proposalId,
      versionNumber: 1,
      openedAt: OPENED,
      deadlineOn: '2027-03-08',
      projectId,
      startsOn: '2027-01-01',
      endsOn: '2027-12-31',
      ...more,
    })
    .returning()
  return round
}

async function addLines(
  tx: PlatformTx,
  proposalId: number,
  round: FinanceBudgetRoundRow | null,
  amounts: readonly (readonly [number | null, bigint])[],
) {
  return tx
    .insert(financeBudgetLine)
    .values(
      amounts.map(([categoryId, amount]) => ({
        proposalId,
        categoryId,
        ...(round === null
          ? {}
          : {
              roundId: round.id,
              versionNumber: round.versionNumber,
              putAt: round.openedAt,
              termEndsOn: round.deadlineOn,
            }),
        articleName: categoryId === null ? 'Резерв' : `Статья ${categoryId}`,
        amount,
      })),
    )
    .returning()
}

async function addVoters(tx: PlatformTx, proposalId: number, memberIds: readonly number[]) {
  return tx
    .insert(financeBudgetVoter)
    .values(memberIds.map((memberId) => ({ proposalId, memberId, roles: [] })))
    .returning()
}

async function addVote(
  tx: PlatformTx,
  roundId: number,
  lineId: number | null,
  voterId: number,
  answer: FinanceVoteAnswer,
  votedAt = DURING,
) {
  const [vote] = await tx
    .insert(financeBudgetVote)
    .values({ roundId, lineId, voterId, answer, comment: 'Причина', votedAt })
    .returning()
  return vote
}

async function factsOf(budgetId: number) {
  const facts = await loadBudgetFacts(budgetId)
  if (facts === null) throw new Error('no voted budget')
  return facts
}

async function threeMembers(): Promise<number[]> {
  return [
    author,
    await seedMember('second@bbm.academy', 'Second Person'),
    await seedMember('third@bbm.academy', 'Third Person'),
  ]
}

describe('the stored facts give the result (spec 746 EARS-1031)', () => {
  it('EARS-1031: an initial proposal with a changed amount, through every table', async () => {
    const members = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const content = (await createCategory(ADMIN, { name: 'Контент', allocable: true })).id
    const platform = (await createCategory(ADMIN, { name: 'Платформа', allocable: true })).id
    const budget = await votedBudget(project)
    expect(evaluateBudget(await factsOf(budget), OPENED).state).toBe('draft')

    const changedAt = hoursAfter(TERM, 80)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      const voters = await addVoters(tx, proposal.id, members)
      const round = await addRound(tx, proposal.id, project)
      const [a, b, reserve] = await addLines(tx, proposal.id, round, [
        [content, 600n],
        [platform, 300n],
        [null, 100n],
      ])
      for (const line of [a, b, reserve]) {
        await addVote(tx, round.id, line.id, voters[0].id, 'yes')
        await addVote(tx, round.id, line.id, voters[1].id, 'yes_with_wish')
      }
      // «Контент»: objected, then lifted after a reply. «Платформа»: nobody replies.
      const lifted = await addVote(tx, round.id, a.id, voters[2].id, 'objection')
      await addVote(tx, round.id, b.id, voters[2].id, 'objection')
      const [reply] = await tx
        .insert(financeBudgetReply)
        .values({
          voteId: lifted.id,
          authorMemberId: author,
          body: 'Ответ автора',
          repliedAt: hoursAfter(TERM, 1),
        })
        .returning()
      await tx.insert(financeBudgetReaction).values([
        // Of the earlier rules: it decides nothing any more.
        {
          voteId: lifted.id,
          replyId: reply.id,
          kind: 'reply_rejected',
          reactedAt: hoursAfter(TERM, 2),
        },
        {
          voteId: lifted.id,
          replyId: reply.id,
          kind: 'objection_withdrawn',
          reactedAt: hoursAfter(TERM, 3),
        },
      ])
      const [again] = await tx
        .insert(financeBudgetLine)
        .values({
          proposalId: proposal.id,
          roundId: round.id,
          categoryId: platform,
          articleName: 'Платформа',
          amount: 200n,
          versionNumber: 2,
          putAt: changedAt,
          termEndsOn: '2027-03-20',
          changeReason: 'Дешевле',
        })
        .returning()
      for (const voter of voters) {
        await addVote(tx, round.id, again.id, voter.id, 'yes', hoursAfter(changedAt, 1))
      }
    })
    const facts = await factsOf(budget)

    const atTerm = evaluateBudget(facts, TERM)
    expect(atTerm).toMatchObject({ state: 'partly_approved', limit: 100n })
    expect(atTerm.inForce).toEqual([{ key: RESERVE_LINE, amount: 100n }])

    const [before, passed] = [hoursAfter(TERM, 2), hoursAfter(TERM, 3)]
    expect(evaluateBudget(facts, before).limit).toBe(100n)
    const lifting = evaluateBudget(facts, passed)
    expect(lifting.limit).toBe(700n)
    expect(lifting.proposals[0].items[0]).toMatchObject({
      closedAt: passed,
      passedBy: { cause: 'act', act: 'lifting' },
    })
    expect(lifting.money).toMatchObject({ inVote: 300n, undistributed: 0n })

    const changed = evaluateBudget(facts, changedAt)
    expect(changed.money).toMatchObject({ inVote: 200n, undistributed: 100n })
    expect(changed.proposals[0].items[1]).toMatchObject({ version: 2, silent: 3 })

    const all = evaluateBudget(facts, hoursAfter(changedAt, 1))
    expect(all).toMatchObject({ state: 'approved', limit: 900n })
    expect(all.money).toMatchObject({ inForce: 900n, inVote: 0n, undistributed: 100n })
  })

  it('EARS-1048: a change proposal is one item, and its own settings decide', async () => {
    const members = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget, {
        kind: 'change',
        totalAmount: null,
        reactionDays: 1,
      })
      const voters = await addVoters(tx, proposal.id, members)
      const round = await addRound(tx, proposal.id, project)
      await addVote(tx, round.id, null, voters[0].id, 'yes')
      await addVote(tx, round.id, null, voters[1].id, 'yes')
      const objection = await addVote(tx, round.id, null, voters[2].id, 'objection')
      await tx.insert(financeBudgetReply).values({
        voteId: objection.id,
        authorMemberId: author,
        body: 'Ответ автора',
        repliedAt: TERM,
      })
    })
    // The settings in force today are different and must not matter (EARS-1048).
    await fixtureWrite((tx) =>
      tx.update(financeApprovalSettings).set({ votingDays: 20, reactionDays: 9 }),
    )

    const [proposal] = (await factsOf(budget)).proposals
    expect(evaluateProposal(proposal, hoursAfter(TERM, 23))).toMatchObject({
      state: 'voting',
      usualTermEndsAt: TERM,
    })
    const over = evaluateProposal(proposal, hoursAfter(TERM, 24))
    expect(over).toMatchObject({ state: 'accepted', open: false, overAt: hoursAfter(TERM, 24) })
    expect(over.items).toHaveLength(1)
    expect(over.items[0]).toMatchObject({ yes: 2, needed: 2, objections: 1, unanswered: 0 })
  })

  it('EARS-1031: a line frozen without a version was put to the vote when it opened', async () => {
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      const round = await addRound(tx, proposal.id, project)
      await tx.insert(financeBudgetLine).values({
        proposalId: proposal.id,
        roundId: round.id,
        articleName: 'Резерв',
        amount: 1000n,
      })
    })
    const [{ round }] = (await factsOf(budget)).proposals
    expect(round?.items[0].versions).toMatchObject([
      { version: 1, putAt: OPENED, termEndsOn: '2027-03-08', amount: 1000n },
    ])
  })

  it('EARS-1031: a corrected period does not reopen a proposal whose voted period is over', async () => {
    const members = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      await addVoters(tx, proposal.id, members)
      const round = await addRound(tx, proposal.id, project, { endsOn: '2027-03-31' })
      await addLines(tx, proposal.id, round, [[null, 1000n]])
    })
    const [proposal] = (await factsOf(budget)).proposals
    expect(proposal.lastDay).toBe('2027-03-31')
    expect(evaluateProposal(proposal, new Date('2027-04-01T00:00:00Z')).open).toBe(false)
  })

  it('EARS-1031: a draft line is not voted on, a direct limit has no facts, and lost settings are an error', async () => {
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    const limit = await createBudget(APPROVER, LIMIT)
    expect(await loadBudgetFacts(limit.id)).toBeNull()
    expect(await loadBudgetFacts(999_999)).toBeNull()

    const proposalId = await fixtureWrite(async (tx) => {
      const none = {
        votingDays: null,
        minVotingDays: null,
        maxVotingDays: null,
        reactionDays: null,
      }
      const proposal = await openedProposal(tx, budget, { ...none, minVoters: null })
      await addLines(tx, proposal.id, null, [[null, 1000n]])
      return proposal.id
    })
    expect((await factsOf(budget)).proposals[0].round).toBeNull()

    await fixtureWrite((tx) => addRound(tx, proposalId, project))
    await expect(loadBudgetFacts(budget)).rejects.toThrow('opened without its settings')
  })

  it('reads inside the transaction of the caller', async () => {
    // Checked by the type checker: a plain connection would read a torn set of facts.
    type Given = NonNullable<NonNullable<Parameters<typeof loadBudgetFacts>[1]>['db']>
    expectTypeOf<PlatformDb>().not.toExtend<Given>()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    await fixtureWrite(async (tx) => {
      await openedProposal(tx, budget)
      expect((await loadBudgetFacts(budget, { db: tx }))?.proposals).toHaveLength(1)
      expect((await loadBudgetFacts(budget))?.proposals).toHaveLength(0)
    })
  })
})

describe('a reference named by a voted budget is not deleted (spec 338 EARS-308)', () => {
  it('counts budgets, lines, both sides of a move and limit proposals', async () => {
    const usedProject = (await createProject(ADMIN, { name: 'Курс' })).id
    const names = ['Строка', 'Откуда', 'Куда']
    const articles: number[] = []
    for (const name of names)
      articles.push((await createCategory(ADMIN, { name, allocable: true })).id)
    const free = (await createCategory(ADMIN, { name: 'Свободная', allocable: true })).id
    const freeProject = (await createProject(ADMIN, { name: 'Пустой' })).id
    const formerProject = (await createProject(ADMIN, { name: 'Бывший узел' })).id
    for (const code of ['USD', 'EUR', 'THB']) {
      await createCurrency(ADMIN, { code, name: code, precision: 2 })
    }
    const budget = await votedBudget(usedProject, { currency: 'USD' })
    const fund = await fundProjectId()
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      // Voted on one node, then cancelled and moved to another (EARS-1004).
      await addRound(tx, proposal.id, formerProject)
      await addLines(tx, proposal.id, null, [[articles[0], 1n]])
      const change = await openedProposal(tx, budget, { kind: 'change', totalAmount: null })
      await tx.insert(financeBudgetMove).values({
        proposalId: change.id,
        sourceSide: 'article',
        sourceCategoryId: articles[1],
        targetSide: 'article',
        targetCategoryId: articles[2],
        amount: 1n,
      })
      await tx.insert(financeBudgetProposal).values({
        kind: 'limit',
        projectId: fund,
        authorMemberId: author,
        limitAmount: 1n,
        currency: 'EUR',
        startsOn: '2027-01-01',
      })
    })

    const used: ['category' | 'project' | 'currency', number | string][] = [
      ...articles.map((id): ['category', number] => ['category', id]),
      ['project', usedProject],
      ['project', formerProject],
      ['currency', 'USD'],
      ['currency', 'EUR'],
    ]
    for (const [table, id] of used) {
      const refusal = await refusalOf(deleteReferenceRow(ADMIN, table, id))
      expect(refusal, `${table} ${id}`).toBeInstanceOf(FinanceRefusal)
      expect(String(refusal)).toContain('EARS-308')
    }
    await deleteReferenceRow(ADMIN, 'category', free)
    await deleteReferenceRow(ADMIN, 'project', freeProject)
    await deleteReferenceRow(ADMIN, 'currency', 'THB')
    expect(await db.select().from(financeBudget).where(eq(financeBudget.id, budget))).toHaveLength(
      1,
    )
  })
})
