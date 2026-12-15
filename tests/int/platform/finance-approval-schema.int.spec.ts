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
 * (issue #765): what the CHECKs refuse, that a voted budget never reads as the
 * overall limit, that migration `0024` leaves today's limit alone, and that the
 * stored rows reach the pure function unchanged. Invented figures.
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

  it('the migration writes one row with the defaults the module names', async () => {
    // Read from the migration itself: the fixture reset writes this row again.
    const migration = readFileSync(MIGRATION, 'utf8')
    const { votingDays, minVotingDays, replyDays, reactionDays, minVoters } =
      DEFAULT_APPROVAL_SETTINGS
    expect(migration).toContain(
      `VALUES (1, ${votingDays}, ${minVotingDays}, ${replyDays}, ${reactionDays}, ${minVoters});`,
    )
    const rows = await db.select().from(financeApprovalSettings)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: 1, ...DEFAULT_APPROVAL_SETTINGS })
  })

  it.each(Object.keys(APPROVAL_SETTINGS) as ApprovalSettingName[])(
    'the CHECK of %s holds exactly the range the module names',
    async (name) => {
      const { min, max } = APPROVAL_SETTINGS[name]
      // The voting term may not be below the shortest one, so the other gives way.
      const other = {
        ...(name === 'minVotingDays' ? { votingDays: APPROVAL_SETTINGS.votingDays.max } : {}),
        ...(name === 'votingDays' ? { minVotingDays: APPROVAL_SETTINGS.minVotingDays.min } : {}),
      }
      const column = name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
      await save({ ...other, [name]: min })
      await save({ ...other, [name]: max })
      expect(await constraintOf(save({ ...other, [name]: max + 1 }))).toBe(
        `finance_approval_settings_${column}`,
      )
      // One below a minimum of the voting term also breaks the order of the terms.
      expect(await constraintOf(save({ ...other, [name]: min - 1 }))).toMatch(
        /^finance_approval_settings_/,
      )
      const [row] = await db.select().from(financeApprovalSettings)
      expect(row[name]).toBe(max)
    },
  )

  it('refuses a voting term below the shortest one, and a second row', async () => {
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
    await save({ votingDays: 5 })
    const [event] = await auditEventsFor(db, mark, 'finance_approval_settings')
    expect(event.diff).toEqual({ voting_days: { old: 7, new: 5 } })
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
      const round = await addRound(tx, proposal.id, 1, project)
      const [line] = await addLines(tx, proposal.id, round.id, [[null, 1000n]])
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

const MIGRATION = 'src/lib/platform/db/migrations/0024_finance_budget_approval.sql'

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
async function undoMigration(client: Client): Promise<void> {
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
        await undoMigration(client)
        // The file as it ships; its breakpoints are comments to Postgres.
        await client.query(readFileSync(MIGRATION, 'utf8'))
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
  })
})

// ── the stored facts and the function ────────────────────────────────────────

const OPENED = new Date('2027-03-01T09:00:00Z')
const DURING = new Date('2027-03-02T09:00:00Z')
/** The round's deadline day is 8 March: it ends at 9 March 00:00 in Moscow. */
const DEADLINE = new Date('2027-03-08T21:00:00Z')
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
  roundNumber: number,
  projectId: number,
  more: Partial<typeof financeBudgetRound.$inferInsert> = {},
) {
  const [round] = await tx
    .insert(financeBudgetRound)
    .values({
      proposalId,
      roundNumber,
      versionNumber: roundNumber,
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
  roundId: number | null,
  amounts: readonly (readonly [number | null, bigint])[],
) {
  return tx
    .insert(financeBudgetLine)
    .values(
      amounts.map(([categoryId, amount]) => ({
        proposalId,
        roundId,
        categoryId,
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
  it('EARS-1031: an initial proposal with its repeat round, through every table', async () => {
    const members = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const content = (await createCategory(ADMIN, { name: 'Контент', allocable: true })).id
    const platform = (await createCategory(ADMIN, { name: 'Платформа', allocable: true })).id
    const budget = await votedBudget(project)
    const draft = await factsOf(budget)
    expect(evaluateBudget(draft, OPENED).state).toBe('draft')

    const repeatOpened = hoursAfter(DEADLINE, 80)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      const voters = await addVoters(tx, proposal.id, members)
      const first = await addRound(tx, proposal.id, 1, project)
      const [a, b, reserve] = await addLines(tx, proposal.id, first.id, [
        [content, 600n],
        [platform, 300n],
        [null, 100n],
      ])
      for (const line of [a, b, reserve]) {
        await addVote(tx, first.id, line.id, voters[0].id, 'yes')
        await addVote(tx, first.id, line.id, voters[1].id, 'yes_with_wish')
      }
      // «Контент»: objected, then withdrawn after a reply. «Платформа»: the reply is rejected.
      const lifted = await addVote(tx, first.id, a.id, voters[2].id, 'objection')
      const kept = await addVote(tx, first.id, b.id, voters[2].id, 'objection')
      const replies = await tx
        .insert(financeBudgetReply)
        .values(
          [lifted, kept].map((vote) => ({
            voteId: vote.id,
            authorMemberId: author,
            body: 'Ответ автора',
            repliedAt: hoursAfter(DEADLINE, 1),
          })),
        )
        .returning()
      await tx.insert(financeBudgetReaction).values([
        {
          voteId: lifted.id,
          replyId: replies[0].id,
          kind: 'objection_withdrawn',
          reactedAt: hoursAfter(DEADLINE, 2),
        },
        {
          voteId: kept.id,
          replyId: replies[1].id,
          kind: 'reply_rejected',
          reactedAt: hoursAfter(DEADLINE, 3),
        },
      ])
      const repeat = await addRound(tx, proposal.id, 2, project, {
        openedAt: repeatOpened,
        deadlineOn: '2027-03-20',
      })
      const [again] = await addLines(tx, proposal.id, repeat.id, [[platform, 200n]])
      for (const voter of voters) {
        await addVote(tx, repeat.id, again.id, voter.id, 'yes', hoursAfter(repeatOpened, 1))
      }
    })
    const facts = await factsOf(budget)

    const answering = evaluateBudget(facts, hoursAfter(DEADLINE, 71))
    expect(answering.state).toBe('in_approval')
    expect(answering.proposals[0].state).toBe('answering')
    expect(answering.limit).toBeNull()

    const afterFirst = evaluateBudget(facts, hoursAfter(DEADLINE, 72))
    expect(afterFirst.state).toBe('partly_approved')
    expect(afterFirst.inForce).toEqual([
      { key: String(content), amount: 600n },
      { key: RESERVE_LINE, amount: 100n },
    ])
    expect(afterFirst.limit).toBe(700n)
    expect(afterFirst.money).toMatchObject({ notAgreed: 300n, undistributed: 0n })

    const afterRepeat = evaluateBudget(facts, hoursAfter(repeatOpened, 1))
    expect(afterRepeat.state).toBe('approved')
    expect(afterRepeat.limit).toBe(900n)
    expect(afterRepeat.money).toMatchObject({ inForce: 900n, undistributed: 100n })
  })

  it('EARS-1031: a change proposal is one item, and its own settings decide', async () => {
    const members = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget, {
        kind: 'change',
        totalAmount: null,
        replyDays: 1,
      })
      const voters = await addVoters(tx, proposal.id, members)
      const round = await addRound(tx, proposal.id, 1, project)
      await addVote(tx, round.id, null, voters[0].id, 'yes')
      await addVote(tx, round.id, null, voters[1].id, 'yes')
      await addVote(tx, round.id, null, voters[2].id, 'objection')
    })
    // The settings in force today are different and must not matter (EARS-1048).
    await fixtureWrite((tx) => tx.update(financeApprovalSettings).set({ replyDays: 9 }))

    const [proposal] = (await factsOf(budget)).proposals
    expect(evaluateProposal(proposal, hoursAfter(DEADLINE, 23)).state).toBe('answering')
    const over = evaluateProposal(proposal, hoursAfter(DEADLINE, 24))
    expect(over).toMatchObject({ state: 'not_accepted', open: false })
    expect(over.rounds[0].items).toHaveLength(1)
    expect(over.rounds[0].items[0]).toMatchObject({ yes: 2, needed: 2, unanswered: 1 })
  })

  it('EARS-1031: a corrected period does not reopen a proposal whose voted period is over', async () => {
    const members = await threeMembers()
    const project = (await createProject(ADMIN, { name: 'Курс' })).id
    const budget = await votedBudget(project)
    await fixtureWrite(async (tx) => {
      const proposal = await openedProposal(tx, budget)
      await addVoters(tx, proposal.id, members)
      const round = await addRound(tx, proposal.id, 1, project, { endsOn: '2027-03-31' })
      await addLines(tx, proposal.id, round.id, [[null, 1000n]])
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
      const none = { votingDays: null, minVotingDays: null, replyDays: null, reactionDays: null }
      const proposal = await openedProposal(tx, budget, { ...none, minVoters: null })
      await addLines(tx, proposal.id, null, [[null, 1000n]])
      return proposal.id
    })
    expect((await factsOf(budget)).proposals[0].rounds).toEqual([])

    await fixtureWrite((tx) => addRound(tx, proposalId, 1, project))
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
      // Voted on one node, then withdrawn and moved to another (EARS-1004).
      await addRound(tx, proposal.id, 1, formerProject)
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
