// @vitest-environment node
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import {
  appointBudgetAuthor,
  changeParticipations,
  createBudget,
  createCategory,
  createCurrency,
  createProject,
  createVotedBudget,
  deleteBudgetDraft,
  FinanceAccessRefusal,
  FinanceRefusal,
  FinanceStaleDraftRefusal,
  getLiveBudget,
  getVotedBudget,
  listVotedBudgets,
  retireReferenceRow,
  saveBudgetDraft,
  type CreateVotedBudgetInput,
  type FinanceActor,
  type VotedBudgetView,
} from '@/lib/finance'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { auditEventsFor, auditEventsSince, auditWatermark } from './audit-helpers'
import {
  ADMIN,
  APPROVER,
  ENTRY,
  fixtureWrite,
  fundProjectId,
  MEMBER,
  seedMember,
  truncateFinanceTables,
} from './finance-helpers'

/**
 * Creating a budget and keeping its draft — spec 746 (issue #766), against the
 * really migrated database. Invented people, articles and figures.
 */
const db = getPlatformDb()
const DAY_MS = 24 * 3600_000

const AUTHOR: FinanceActor = { email: 'author@example.test', roles: ['platform-user'] }
/** Signed in, but not let into the platform. */
const OUTSIDER: FinanceActor = { email: 'outsider@example.test', roles: [] }

let author: number
let other: number
let voters: number[]
let project: number
let servers: number
let design: number

beforeEach(async () => {
  await truncateFinanceTables()
  author = await seedMember(AUTHOR.email, 'Author Person')
  other = await seedMember(MEMBER.email, 'Other Person')
  voters = [
    await seedMember(ADMIN.email, 'Admin Person'),
    await seedMember(APPROVER.email, 'Approver Person'),
    await seedMember(ENTRY.email, 'Entry Person'),
  ]
  await createCurrency(ADMIN, { code: 'RUB', name: 'Рубль', precision: 2 })
  await createCurrency(ADMIN, { code: 'USD', name: 'Доллар', precision: 2 })
  project = (await createProject(ADMIN, { name: 'Проект X' })).id
  servers = (await createCategory(ADMIN, { name: 'Серверы', allocable: false })).id
  design = (await createCategory(ADMIN, { name: 'Дизайн', allocable: false })).id
  await createBudget(APPROVER, {
    name: 'Общий лимит',
    limitAmount: 9_000_00n,
    currency: 'RUB',
    startsOn: '2026-01-01',
  })
})

afterAll(async () => {
  await closePlatformDb()
})

/** The Moscow calendar day `days` from now. */
const day = (days: number) =>
  new Date(Date.now() + days * DAY_MS + 3 * 3600_000).toISOString().slice(0, 10)

const create = (more: Partial<CreateVotedBudgetInput> = {}, actor: FinanceActor = APPROVER) =>
  createVotedBudget(actor, {
    name: 'Бюджет X',
    projectId: project,
    startsOn: day(0),
    endsOn: day(90),
    currency: 'RUB',
    authorMemberId: author,
    ...more,
  })

type Draft = {
  total: bigint
  lines: { categoryId: number | null; amount: bigint; note?: string }[]
}

const save = (budget: VotedBudgetView, draft: Draft, actor: FinanceActor = AUTHOR) =>
  saveBudgetDraft(actor, budget.id, { version: budget.draft!.version, ...draft })

async function refusalOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (error) {
    return error as Error
  }
  throw new Error('expected a refusal')
}

async function expectRefusal(promise: Promise<unknown>, ...words: RegExp[]) {
  const refusal = await refusalOf(promise)
  expect(refusal).toBeInstanceOf(FinanceRefusal)
  for (const word of words) expect(refusal.message).toMatch(word)
}

async function expectAccessRefusal(promise: Promise<unknown>, ...words: RegExp[]) {
  const refusal = await refusalOf(promise)
  expect(refusal).toBeInstanceOf(FinanceAccessRefusal)
  for (const word of words) expect(refusal.message).toMatch(word)
}

const votedCount = () => db.$count(financeBudget, eq(financeBudget.mode, 'voted'))

/**
 * A round of the budget's draft, inserted by hand so that its clock may stand in the
 * past: one frozen line and three voters, two of whom said yes and one objected.
 */
async function writeRound(
  tx: PlatformTx,
  budget: VotedBudgetView,
  deadlineOn: string,
): Promise<void> {
  const [{ startsOn, endsOn }] = await tx
    .select()
    .from(financeBudget)
    .where(eq(financeBudget.id, budget.id))
  const [proposal] = await tx
    .update(financeBudgetProposal)
    .set({ votingDays: 7, minVotingDays: 2, maxVotingDays: 60, reactionDays: 2, minVoters: 2 })
    .where(eq(financeBudgetProposal.budgetId, budget.id))
    .returning()
  const [round] = await tx
    .insert(financeBudgetRound)
    .values({
      proposalId: proposal.id,
      versionNumber: 1,
      openedAt: new Date(Date.now() - 20 * DAY_MS),
      deadlineOn,
      projectId: budget.project.id,
      startsOn,
      endsOn,
    })
    .returning()
  const [line] = await tx
    .insert(financeBudgetLine)
    .values({
      proposalId: proposal.id,
      roundId: round.id,
      categoryId: servers,
      articleName: 'Серверы',
      amount: 100n,
      versionNumber: round.versionNumber,
      putAt: round.openedAt,
      termEndsOn: deadlineOn,
    })
    .returning()
  const list = await tx
    .insert(financeBudgetVoter)
    .values(voters.map((memberId) => ({ proposalId: proposal.id, memberId, roles: [] })))
    .returning()
  await tx.insert(financeBudgetVote).values(
    list.map((voter, index) => ({
      roundId: round.id,
      lineId: line.id,
      voterId: voter.id,
      answer: index === 0 ? ('objection' as const) : ('yes' as const),
      comment: index === 0 ? 'дорого' : null,
      votedAt: new Date(Date.now() - 15 * DAY_MS),
    })),
  )
}

const insertRound = (budget: VotedBudgetView, deadlineOn: string) =>
  fixtureWrite((tx) => writeRound(tx, budget, deadlineOn))

async function untilSomebodyWaits(): Promise<void> {
  await expect
    .poll(async () => {
      const { rows } = await db.execute(
        sql`select pid from pg_stat_activity
            where datname = current_database() and wait_event_type = 'Lock'`,
      )
      return rows.length
    })
    .toBe(1)
}

/** Create a budget while somebody holds `held`, and let `meanwhile` change it first. */
async function createWhileHeld(
  held: VotedBudgetView,
  meanwhile: (tx: PlatformTx) => Promise<unknown>,
): Promise<PromiseSettledResult<VotedBudgetView>> {
  let waiting: Promise<PromiseSettledResult<VotedBudgetView>[]> | undefined
  await fixtureWrite(async (tx) => {
    await tx.select().from(financeBudget).where(eq(financeBudget.id, held.id)).for('update')
    waiting = Promise.allSettled([create({ name: 'Ждущий' })])
    await untilSomebodyWaits()
    await meanwhile(tx)
  })
  return (await waiting!)[0]
}

/** Move a budget's period by hand: the module creates none that is already over. */
const movePeriod = (id: number, startsOn: string, endsOn: string) =>
  fixtureWrite((tx) =>
    tx.update(financeBudget).set({ startsOn, endsOn }).where(eq(financeBudget.id, id)),
  )

describe('creating a budget (spec 746 §A)', () => {
  it('EARS-1001: keeps the name, node, period, currency and author, and posts nothing', async () => {
    const mark = await auditWatermark(db)
    const budget = await create({ name: '  Бюджет X  ' })

    expect(budget).toMatchObject({
      name: 'Бюджет X',
      project: { id: project, name: 'Проект X', isFund: false },
      startsOn: day(0),
      endsOn: day(90),
      currency: 'RUB',
      author: { id: author, name: 'Author Person' },
      state: 'draft',
      limit: null,
    })
    const tables = (await auditEventsSince(db, mark)).map((event) => event.table_name)
    expect([...new Set(tables)].sort()).toEqual(['finance_budget', 'finance_budget_proposal'])
    const [event] = await auditEventsFor(db, mark, 'finance_budget')
    expect(event).toMatchObject({ actor_email: APPROVER.email, source: 'portal' })
  })

  it('EARS-1001: on the root node it is a budget of BBM as a whole, beside the overall limit', async () => {
    const limit = await getLiveBudget(MEMBER)
    const budget = await create({ projectId: await fundProjectId() })
    expect(budget.project.isFund).toBe(true)
    expect(await getLiveBudget(MEMBER)).toEqual(limit)
  })

  it('EARS-1001: refuses what is missing or malformed, all reasons at once, and writes nothing', async () => {
    await expectRefusal(
      create({ name: ' ', startsOn: '2027-02-30' }),
      /название бюджета/,
      /Первый день/,
    )
    await expectRefusal(create({ startsOn: day(5), endsOn: day(4) }), /раньше первого/)
    await expectRefusal(create({ projectId: 2_147_483_648 }), /Укажите проект/)
    await expectRefusal(create({ projectId: 999 }), /Проекта #999 нет/)
    await expectRefusal(create({ authorMemberId: 999 }), /Участника #999 нет/)
    await expectRefusal(createVotedBudget(APPROVER, undefined as never), /Бюджет не записан/)
    await expectRefusal(
      create({ limitAmount: 1n } as Partial<CreateVotedBudgetInput>),
      /лишние поля: limitAmount/,
    )
    expect(await votedCount()).toBe(0)
  })

  it('EARS-1001: refuses an archived project and a period that is already over', async () => {
    await expectRefusal(create({ startsOn: day(-9), endsOn: day(-1) }), /уже прошёл/)
    await create({ startsOn: day(-9), endsOn: day(0) })
    const archived = (await createProject(ADMIN, { name: 'Проект Z' })).id
    await retireReferenceRow(ADMIN, 'project', archived)
    await expectRefusal(create({ projectId: archived }), /«Проект Z»/, /архив/)
  })

  it('EARS-1002: refuses a period that shares even one day, naming the other budget', async () => {
    await create({ name: 'Первый', startsOn: day(10), endsOn: day(20) })
    for (const [startsOn, endsOn] of [
      [day(20), day(30)],
      [day(0), day(10)],
      [day(12), day(13)],
      [day(0), day(40)],
    ]) {
      await expectRefusal(create({ startsOn, endsOn }), /«Первый»/, /EARS-1002/)
    }
    await create({ startsOn: day(21), endsOn: day(30) })
    await create({ startsOn: day(0), endsOn: day(9) })
    expect(await votedCount()).toBe(3)
  })

  it('EARS-1002: another project and BBM as a whole do not take the days of this one', async () => {
    await create()
    await create({ projectId: (await createProject(ADMIN, { name: 'Проект Y' })).id })
    await create({ projectId: await fundProjectId() })
    expect(await votedCount()).toBe(3)
  })

  it('EARS-1002: a budget closed with nothing in force takes up no day', async () => {
    const closed = await create()
    await fixtureWrite((tx) =>
      tx
        .update(financeBudget)
        .set({ closedOn: day(0), closeReason: 'не понадобился' })
        .where(eq(financeBudget.id, closed.id)),
    )
    const over = await create()
    await movePeriod(over.id, day(-30), day(-1))
    expect((await getVotedBudget(MEMBER, over.id))?.state).toBe('closed')

    await create({ startsOn: day(-30), endsOn: day(90) })
  })

  it.each([
    ['before the end of its term', 3],
    ['after its term, waiting for a reply to an objection', -1],
  ])('EARS-1002: a budget with an open vote %s keeps its days', async (_stage, termEnds) => {
    const running = await create({ name: 'Ещё голосуют' })
    await movePeriod(running.id, day(-30), day(5))
    await insertRound(running, day(termEnds))
    expect((await getVotedBudget(MEMBER, running.id))?.state).toBe('in_approval')

    await expectRefusal(create({ startsOn: day(5), endsOn: day(30) }), /«Ещё голосуют»/)
    await create({ startsOn: day(6), endsOn: day(30) })
  })

  it('EARS-1002: a vote that ended with the period and put nothing in force frees the days', async () => {
    const over = await create({ name: 'Не успели' })
    await movePeriod(over.id, day(-30), day(-2))
    await insertRound(over, day(-3))
    expect((await getVotedBudget(MEMBER, over.id))?.state).toBe('closed')

    await create({ startsOn: day(-2), endsOn: day(30) })
  })

  it('EARS-1002: of two budgets created at the same moment for the same days one is refused', async () => {
    const results = await Promise.allSettled([
      create({ name: 'Левый' }),
      create({ name: 'Правый' }, ADMIN),
    ])
    const refused = results.filter((result) => result.status === 'rejected')
    expect(refused).toHaveLength(1)
    expect(refused[0].reason).toBeInstanceOf(FinanceRefusal)
    expect(refused[0].reason.message).toMatch(/EARS-1002/)
    expect(await votedCount()).toBe(1)
  })

  it('EARS-1002: a creation waits for the lock on the project before it looks at its budgets', async () => {
    let waiting: Promise<PromiseSettledResult<VotedBudgetView>[]> | undefined
    await fixtureWrite(async (tx) => {
      await tx
        .select()
        .from(financeProject)
        .where(eq(financeProject.id, project))
        .for('no key update')
      waiting = Promise.allSettled([create({ name: 'Ждущий' })])
      await untilSomebodyWaits()
      await tx.insert(financeBudget).values({
        projectId: project,
        name: 'Успевший',
        mode: 'voted',
        currency: 'RUB',
        startsOn: day(0),
        endsOn: day(1),
        authorMemberId: author,
      })
    })
    const [result] = await waiting!
    expect(result).toMatchObject({
      status: 'rejected',
      reason: { message: expect.stringContaining('«Успевший»') },
    })
  })

  it('EARS-1002: a creation waits for a deletion of the other budget under way, and then takes its days', async () => {
    const held = await create({ name: 'Удаляемый' })
    const result = await createWhileHeld(held, async (tx) => {
      await tx.delete(financeBudgetProposal).where(eq(financeBudgetProposal.budgetId, held.id))
      await tx.delete(financeBudget).where(eq(financeBudget.id, held.id))
    })
    expect(result).toMatchObject({ status: 'fulfilled', value: { name: 'Ждущий' } })
    expect(await votedCount()).toBe(1)
  })

  it('EARS-1002: a creation waits for a round of the other budget being opened, and is refused in words', async () => {
    const held = await create({ name: 'Открываемый' })
    const result = await createWhileHeld(held, (tx) => writeRound(tx, held, day(3)))
    expect(result).toMatchObject({
      status: 'rejected',
      reason: {
        name: 'FinanceRefusal',
        message: expect.stringMatching(/«Открываемый».*EARS-1002/s),
      },
    })
    expect(await votedCount()).toBe(1)
  })

  it('EARS-1003: refuses a currency other than that of the overall limit', async () => {
    await expectRefusal(create({ currency: 'USD' }), /USD/, /RUB/, /EARS-1003/)
    expect(await votedCount()).toBe(0)
  })

  it('EARS-1003: refuses a budget while no overall limit is in force', async () => {
    await fixtureWrite((tx) =>
      tx
        .update(financeBudget)
        .set({ retiredAt: new Date() })
        .where(eq(financeBudget.mode, 'direct')),
    )
    await expectRefusal(create(), /[Оо]бщего лимита/, /EARS-1003/)
    expect(await votedCount()).toBe(0)
  })

  it('EARS-1003: a cost in another currency is an estimate with a note on its line', async () => {
    const saved = await save(await create(), {
      total: 500n,
      lines: [{ categoryId: servers, amount: 500n, note: ' 5 USD по 1,00 ' }],
    })
    expect(saved.draft?.lines[0]).toMatchObject({ amount: 500n, note: '5 USD по 1,00' })
  })
})

describe('the draft (spec 746 §A)', () => {
  it('EARS-1005: the first draft has no lines and its whole total is undistributed', async () => {
    const created = await create()
    expect(created.draft).toMatchObject({ total: 0n, undistributed: 0n, lines: [] })
    const saved = await save(created, { total: 1_000_01n, lines: [] })
    expect(saved.draft).toMatchObject({ total: 1_000_01n, undistributed: 1_000_01n, lines: [] })
  })

  it('EARS-1005: amounts are exact minor units, also beyond what a float holds', async () => {
    const total = 9_007_199_254_740_993n
    const saved = await save(await create(), {
      total,
      lines: [{ categoryId: servers, amount: total - 1n }],
    })
    expect(saved.draft).toMatchObject({ total, undistributed: 1n })
    expect(saved.draft?.lines[0].amount).toBe(total - 1n)
  })

  it('EARS-1005: raising or lowering the total moves only what is undistributed', async () => {
    const lines = [
      { categoryId: servers, amount: 300n },
      { categoryId: design, amount: 200n },
    ]
    let budget = await save(await create(), { total: 600n, lines })
    const before = budget.draft!.lines
    for (const [total, undistributed] of [
      [900n, 400n],
      [500n, 0n],
    ]) {
      budget = await save(budget, { total, lines })
      expect(budget.draft).toMatchObject({ total, undistributed, lines: before })
    }
  })

  it('EARS-1005: a total below the lines is refused, saying how much to return first', async () => {
    const lines = [{ categoryId: servers, amount: 300_00n }]
    const budget = await save(await create(), { total: 400_00n, lines })
    await expectRefusal(
      save(budget, { total: 250_50n, lines }),
      /49,50 RUB/,
      /«Не распределено»/,
      /EARS-1005/,
    )
    expect(await getVotedBudget(MEMBER, budget.id)).toEqual(budget)
  })

  it('EARS-1005: an amount that is negative, fractional or too large is refused', async () => {
    const budget = await create()
    const { version } = budget.draft!
    for (const total of [-1n, 2n ** 63n, 1.5, '1,5']) {
      await expectRefusal(
        saveBudgetDraft(AUTHOR, budget.id, { version, total, lines: [] }),
        /Сумма бюджета/,
      )
    }
    await expectRefusal(
      save(budget, { total: 10n, lines: [{ categoryId: servers, amount: -1n }] }),
      /Сумма статьи/,
    )
    expect(await getVotedBudget(MEMBER, budget.id)).toEqual(budget)
  })

  it('EARS-1005: a save replaces the lines, and the edit audit names only what changed', async () => {
    const first = await save(await create(), {
      total: 900n,
      lines: [
        { categoryId: servers, amount: 300n },
        { categoryId: design, amount: 200n },
      ],
    })
    const mark = await auditWatermark(db)
    const second = await save(first, {
      total: 900n,
      lines: [
        { categoryId: null, amount: 100n },
        { categoryId: servers, amount: 300n },
      ],
    })
    expect(second.draft?.lines.map(({ categoryId, amount }) => [categoryId, amount])).toEqual([
      [servers, 300n],
      [null, 100n],
    ])
    const events = await auditEventsFor(db, mark, 'finance_budget_line')
    // «Дизайн» went, «Резерв» came, «Серверы» was not touched.
    expect(events).toHaveLength(2)
    expect(events.every((event) => event.actor_email === AUTHOR.email)).toBe(true)
  })

  it('EARS-1008: one line may be «Резерв», which names no article', async () => {
    const budget = await save(await create(), {
      total: 100n,
      lines: [{ categoryId: null, amount: 100n }],
    })
    expect(budget.draft?.lines).toMatchObject([
      { categoryId: null, articleName: null, amount: 100n },
    ])
    await expectRefusal(
      save(budget, {
        total: 100n,
        lines: [
          { categoryId: null, amount: 1n },
          { categoryId: null, amount: 2n },
        ],
      }),
      /«Резерв»/,
      /EARS-1008/,
    )
  })

  it('EARS-1008: refuses an article twice, an archived one and one the directory lacks', async () => {
    const budget = await create()
    await expectRefusal(
      save(budget, {
        total: 100n,
        lines: [
          { categoryId: servers, amount: 1n },
          { categoryId: servers, amount: 2n },
        ],
      }),
      /«Серверы»/,
      /EARS-1008/,
    )
    await expectRefusal(
      save(budget, { total: 100n, lines: [{ categoryId: 999, amount: 1n }] }),
      /#999/,
    )
    await retireReferenceRow(ADMIN, 'category', design)
    await expectRefusal(
      save(budget, { total: 100n, lines: [{ categoryId: design, amount: 1n }] }),
      /«Дизайн»/,
      /архив/,
      /EARS-1008/,
    )
    expect(await getVotedBudget(MEMBER, budget.id)).toEqual(budget)
  })

  it('EARS-1008: a line whose article was archived since is marked; the next save has to drop it', async () => {
    const lines = [{ categoryId: design, amount: 10n }]
    const budget = await save(await create(), { total: 10n, lines })
    expect(budget.draft?.lines[0].archived).toBe(false)
    await retireReferenceRow(ADMIN, 'category', design)
    expect((await getVotedBudget(MEMBER, budget.id))?.draft?.lines[0].archived).toBe(true)
    await expectRefusal(save(budget, { total: 20n, lines }), /«Дизайн»/)
    const saved = await save(budget, { total: 20n, lines: [] })
    expect(saved.draft?.undistributed).toBe(20n)
  })

  it('EARS-1011: of two windows with one draft the second save is refused and changes nothing', async () => {
    const opened = await create()
    const first = await save(opened, { total: 100n, lines: [] })
    const refusal = await refusalOf(save(opened, { total: 200n, lines: [] }))
    expect(refusal).toBeInstanceOf(FinanceStaleDraftRefusal)
    expect(refusal.message).toMatch(/EARS-1011/)
    expect(await getVotedBudget(MEMBER, opened.id)).toEqual(first)
  })

  it('EARS-1011: a newer save that touched only a line, or put everything back, still counts', async () => {
    const withServers = (amount: bigint) => ({
      total: 100n,
      lines: [{ categoryId: servers, amount }],
    })
    const opened = await save(await create(), withServers(10n))
    const changed = await save(opened, withServers(20n))
    const stale = { total: 100n, lines: [] }
    expect(await refusalOf(save(opened, stale))).toBeInstanceOf(FinanceStaleDraftRefusal)
    await save(changed, withServers(10n))
    expect(await refusalOf(save(opened, stale))).toBeInstanceOf(FinanceStaleDraftRefusal)
  })

  it('EARS-1011: two saves at the same moment do not both land', async () => {
    const opened = await create()
    const results = await Promise.allSettled([
      save(opened, { total: 100n, lines: [{ categoryId: servers, amount: 1n }] }),
      save(opened, { total: 200n, lines: [{ categoryId: servers, amount: 2n }] }),
    ])
    const refused = results.filter((result) => result.status === 'rejected')
    expect(refused).toHaveLength(1)
    expect(refused[0].reason).toBeInstanceOf(FinanceStaleDraftRefusal)
  })
})

describe('who may do what (spec 746 §E)', () => {
  it('EARS-1042: `finance-approve` and `platform-admin` create; nobody else does', async () => {
    await create({ endsOn: day(1) })
    await create({ startsOn: day(2) }, ADMIN)
    const fund = await fundProjectId()
    for (const actor of [ENTRY, MEMBER, AUTHOR]) {
      await expectAccessRefusal(create({ projectId: fund }, actor), /EARS-1042/)
    }
    await expectAccessRefusal(create({ projectId: fund }, OUTSIDER), /platform-user/)
    expect(await votedCount()).toBe(2)
  })

  it('EARS-1042: a contractor of the project may be the author and saves the draft', async () => {
    await changeParticipations(
      ADMIN,
      [
        {
          act: 'add',
          member: AUTHOR.email,
          project: 'Проект X',
          role: 'contractor',
          from: day(-10),
          basis: 'решение для теста',
        },
      ],
      { source: 'cli:finance-participation', apply: true },
    )
    const saved = await save(await create(), { total: 100n, lines: [] })
    expect(saved.draft?.total).toBe(100n)
  })

  it('EARS-1042: only the author saves or deletes the draft, whatever the role', async () => {
    const budget = await create()
    const change = { total: 1n, lines: [] }
    for (const actor of [ADMIN, APPROVER, ENTRY, MEMBER]) {
      await expectAccessRefusal(save(budget, change, actor), /Author Person/, /EARS-1042/)
      await expectAccessRefusal(deleteBudgetDraft(actor, budget.id), /Author Person/)
    }
    await expectAccessRefusal(save(budget, change, { ...AUTHOR, roles: [] }), /platform-user/)
    await expectAccessRefusal(
      save(budget, change, { ...MEMBER, email: 'nobody@example.test' }),
      /реестре участников/,
    )
    expect(await getVotedBudget(MEMBER, budget.id)).toEqual(budget)
  })

  it('EARS-1042: someone who has left the team is not made an author', async () => {
    const budget = await create({ endsOn: day(1) })
    await fixtureWrite((tx) =>
      tx.execute(sql`update core.member set status = 'inactive' where id = ${other}`),
    )
    await expectRefusal(create({ startsOn: day(2), authorMemberId: other }), /Other Person/)
    await expectRefusal(appointBudgetAuthor(ADMIN, budget.id, other), /Other Person/)
  })

  it('EARS-1042: a `platform-admin` appoints another author, who then keeps the draft alone', async () => {
    const budget = await save(await create(), { total: 100n, lines: [] })
    for (const actor of [APPROVER, ENTRY, AUTHOR]) {
      await expectAccessRefusal(appointBudgetAuthor(actor, budget.id, other), /EARS-1042/)
    }
    const passed = await appointBudgetAuthor(ADMIN, budget.id, other)
    expect(passed.author).toMatchObject({ id: other, name: 'Other Person' })
    expect(passed.draft).toMatchObject({ total: 100n })

    await expectAccessRefusal(save(passed, { total: 1n, lines: [] }), /Other Person/)
    const saved = await save(passed, { total: 200n, lines: [] }, MEMBER)
    expect(saved.draft?.total).toBe(200n)
    const [proposal] = await db.select().from(financeBudgetProposal)
    expect(proposal.authorMemberId).toBe(other)
  })

  it('EARS-1042: the author deletes a draft that never opened a round, and its days are free', async () => {
    const budget = await save(await create(), {
      total: 100n,
      lines: [{ categoryId: servers, amount: 1n }],
    })
    await deleteBudgetDraft(AUTHOR, budget.id)
    expect(await getVotedBudget(MEMBER, budget.id)).toBeNull()
    expect(await db.$count(financeBudgetLine)).toBe(0)
    expect(await db.$count(financeBudgetProposal)).toBe(0)
    await create()
  })

  it('EARS-1042: once a round was opened the budget is neither saved nor deleted', async () => {
    const budget = await create()
    await insertRound(budget, day(3))
    expect(await getVotedBudget(MEMBER, budget.id)).toMatchObject({
      state: 'in_approval',
      draft: null,
    })
    const saving = () =>
      saveBudgetDraft(AUTHOR, budget.id, { version: budget.draft!.version, total: 1n, lines: [] })
    await expectRefusal(saving(), /голосован/)
    await expectRefusal(deleteBudgetDraft(AUTHOR, budget.id), /голосован/)

    // Withdrawn, it reads «Черновик» again, but its vote is history and stays.
    await fixtureWrite((tx) => tx.update(financeBudgetRound).set({ withdrawnAt: new Date() }))
    expect((await getVotedBudget(MEMBER, budget.id))?.state).toBe('draft')
    await expectRefusal(deleteBudgetDraft(AUTHOR, budget.id), /голосован/)
  })

  it('EARS-1042: a closed budget is read, not changed', async () => {
    const budget = await create()
    await movePeriod(budget.id, day(-9), day(-1))
    await expectRefusal(save(budget, { total: 1n, lines: [] }), /закрыт/)
    await expectRefusal(deleteBudgetDraft(AUTHOR, budget.id), /закрыт/)
    await expectRefusal(appointBudgetAuthor(ADMIN, budget.id, other), /закрыт/)
    expect((await getVotedBudget(MEMBER, budget.id))?.state).toBe('closed')
  })

  it('EARS-1042: the overall limit is not a budget of this kind: neither read nor changed here', async () => {
    const limit = (await getLiveBudget(MEMBER))!
    expect(await getVotedBudget(MEMBER, limit.id)).toBeNull()
    for (const act of [
      () => saveBudgetDraft(AUTHOR, limit.id, { version: '1', total: 1n, lines: [] }),
      () => deleteBudgetDraft(AUTHOR, limit.id),
      () => appointBudgetAuthor(ADMIN, limit.id, other),
    ]) {
      await expectRefusal(act(), new RegExp(`#${limit.id}`))
    }
    expect(await getLiveBudget(MEMBER)).toEqual(limit)
  })

  it('EARS-1044: any signed-in member reads a budget and its draft, marked as a draft', async () => {
    const budget = await save(await create(), {
      total: 100n,
      lines: [{ categoryId: servers, amount: 60n }],
    })
    for (const actor of [MEMBER, ENTRY, APPROVER, ADMIN]) {
      expect(await getVotedBudget(actor, budget.id)).toEqual(budget)
    }
    expect(budget).toMatchObject({
      state: 'draft',
      draft: {
        state: 'draft',
        total: 100n,
        undistributed: 40n,
        lines: [{ categoryId: servers, articleName: 'Серверы', amount: 60n, note: null }],
      },
    })
    expect(await getVotedBudget(MEMBER, 999)).toBeNull()
  })

  it('EARS-1044: the list names every budget with its state, the latest period first', async () => {
    expect(await listVotedBudgets(MEMBER)).toEqual([])
    const early = await create({ name: 'Ранний', endsOn: day(1) })
    const late = await create({ name: 'Поздний', startsOn: day(2) })
    await save(late, { total: 100n, lines: [{ categoryId: servers, amount: 60n }] })
    await insertRound(early, day(1))

    expect(await listVotedBudgets(MEMBER)).toMatchObject([
      { id: late.id, name: 'Поздний', state: 'draft', draft: { total: 100n, undistributed: 40n } },
      { id: early.id, name: 'Ранний', state: 'in_approval', draft: null },
    ])
  })

  it('EARS-1044: a session without `platform-user` reads nothing', async () => {
    const budget = await create()
    for (const actor of [OUTSIDER, { ...APPROVER, roles: ['finance-approve'] }]) {
      await expectAccessRefusal(getVotedBudget(actor, budget.id), /platform-user/)
      await expectAccessRefusal(listVotedBudgets(actor), /platform-user/)
    }
  })
})
