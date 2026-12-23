import { eq, sql } from 'drizzle-orm'
import { expect, vi } from 'vitest'

import {
  castBudgetVotes,
  changeParticipations,
  createBudget,
  createCategory,
  createCurrency,
  createProject,
  createVotedBudget,
  DEFAULT_APPROVAL_SETTINGS,
  FinanceAccessRefusal,
  FinanceRefusal,
  openBudgetRound,
  replyToObjection,
  saveBudgetDraft,
  type ApprovalSettings,
  type BudgetRoundView,
  type FinanceActor,
  type VotedBudgetView,
} from '@/lib/finance'
import { getPlatformDb } from '@/lib/platform/db/client'
import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { ADMIN, APPROVER, fixtureWrite, seedMember, truncateFinanceTables } from './finance-helpers'

/**
 * A vote to play through — spec 746 (issues #768, #769 and #788). Invented people, articles
 * and figures.
 *
 * Only `Date` is replaced, so the clock stands where a test puts it: the vote opens
 * on 1 March 2027 at noon in Moscow. A vote and a reply move it a minute on first.
 */
export const OPENED = new Date('2027-03-01T09:00:00Z')
/** The end of the term, 8 March in Moscow: seven days ahead of the opening. */
export const DEADLINE = new Date('2027-03-08T21:00:00Z')
export const MINUTE = 60_000
export const HOUR = 60 * MINUTE
export const after = (from: Date, ms: number) => new Date(from.getTime() + ms)

export const PEOPLE = {
  author: 'Автор Бюджета',
  anna: 'Анна',
  boris: 'Борис',
  vera: 'Вера',
  gleb: 'Глеб',
  dina: 'Дина',
}
export type Person = keyof typeof PEOPLE
export const mail = (who: string) => `${who}@example.test`
export const signedIn = (who: string): FinanceActor => ({
  email: mail(who),
  roles: ['platform-user'],
})
export const AUTHOR = signedIn('author')
/** An investor, an author and a co-author of the project. */
export const ANNA = signedIn('anna')
export const BORIS = signedIn('boris')
export const VERA = signedIn('vera')
/** A contractor of the project, and a member with no role on it. */
export const GLEB = signedIn('gleb')
export const DINA = signedIn('dina')

export let ids: Record<Person, number>
export let project: number
export let servers: number
export let design: number

/** The tables empty, the people, the roles and the directory seeded, the clock at the opening. */
export async function seedVote(): Promise<void> {
  vi.useFakeTimers({ toFake: ['Date'], now: OPENED })
  await truncateFinanceTables()
  await saveSettings(DEFAULT_APPROVAL_SETTINGS)
  const seeded: Partial<Record<Person, number>> = {}
  for (const [who, name] of Object.entries(PEOPLE)) {
    seeded[who as Person] = await seedMember(mail(who), name)
  }
  ids = seeded as Record<Person, number>
  await seedMember(ADMIN.email, 'Администратор')
  await seedMember(APPROVER.email, 'Финансист')
  await createCurrency(ADMIN, { code: 'RUB', name: 'Рубль', precision: 2 })
  project = (await createProject(ADMIN, { name: 'Проект X' })).id
  servers = (await createCategory(ADMIN, { name: 'Серверы', allocable: false })).id
  design = (await createCategory(ADMIN, { name: 'Дизайн', allocable: false })).id
  await createBudget(APPROVER, {
    name: 'Общий лимит',
    limitAmount: 9_000_00n,
    currency: 'RUB',
    startsOn: '2026-01-01',
  })
  await assign(
    ['anna', 'investor'],
    ['boris', 'author'],
    ['vera', 'co_author'],
    ['gleb', 'contractor'],
  )
}

export const clockAt = (moment: Date) => vi.setSystemTime(moment)
export const tick = (ms = MINUTE) => clockAt(after(new Date(), ms))

export function saveSettings(values: Partial<ApprovalSettings>) {
  return fixtureWrite((tx) => tx.update(financeApprovalSettings).set(values))
}

export const changeRoles = (...changes: unknown[]) =>
  changeParticipations(ADMIN, changes, { source: 'cli:finance-participation', apply: true })

export const assign = (...roles: [who: Person, role: string, project?: string][]) =>
  changeRoles(
    ...roles.map(([who, role, on = 'Проект X']) => ({
      act: 'add',
      member: mail(who),
      project: on,
      role,
      from: '2027-01-01',
      basis: 'решение владельца',
    })),
  )

export type Line = { categoryId: number | null; amount: bigint; note?: string }

export async function drafted(
  lines: Line[],
  more: { total?: bigint; projectId?: number; startsOn?: string; endsOn?: string } = {},
): Promise<VotedBudgetView> {
  const budget = await createVotedBudget(APPROVER, {
    name: 'Бюджет X',
    projectId: more.projectId ?? project,
    startsOn: more.startsOn ?? '2027-01-01',
    endsOn: more.endsOn ?? '2027-12-31',
    currency: 'RUB',
    authorMemberId: ids.author,
  })
  const total = more.total ?? lines.reduce((sum, line) => sum + line.amount, 0n)
  return saveBudgetDraft(AUTHOR, budget.id, { version: budget.draft!.version, total, lines })
}

export const open = (budget: VotedBudgetView, deadlineOn?: string, actor = AUTHOR) =>
  openBudgetRound(actor, budget.id, { version: budget.draft!.version, deadlineOn })

export const openedOne = async () => open(await drafted([{ categoryId: servers, amount: 100n }]))
export const openedTwo = async () =>
  open(
    await drafted([
      { categoryId: servers, amount: 600n },
      { categoryId: design, amount: 400n },
    ]),
  )

export type Given = {
  answer: 'yes' | 'yes_with_wish' | 'objection' | 'abstention'
  comment?: string
}
export const YES: Given = { answer: 'yes' }
export const objection = (comment: string): Given => ({ answer: 'objection', comment })

/** The articles whoever acts has been told about and agrees to: here all of them (EARS-1029). */
export const everyLine = (round: BudgetRoundView) => round.items.map(({ lineId }) => lineId)

/** The answers of one person to the items, in the order of the items. */
export function vote(actor: FinanceActor, round: BudgetRoundView, ...given: Given[]) {
  tick()
  return castBudgetVotes(actor, round.id, {
    answers: given.map((one, index) => ({ lineId: round.items[index].lineId, ...one })),
    passAccepted: everyLine(round),
  })
}

/** The answer of one person that counts on one item. */
export const answerOf = (round: BudgetRoundView, who: Person, item = 0) =>
  round.items[item].votes.find((one) => one.current && one.memberId === ids[who])!

/** One article: Boris and Vera say yes and Anna objects. */
export async function objected() {
  const round = await openedOne()
  await vote(BORIS, round, YES)
  await vote(VERA, round, YES)
  return vote(ANNA, round, objection('дорого'))
}

/** A written reply to Anna's objection. */
export function reply(round: BudgetRoundView, body = 'обоснование', actor = AUTHOR) {
  tick()
  return replyToObjection(actor, answerOf(round, 'anna').id, {
    body,
    passAccepted: everyLine(round),
  })
}

export async function refusalOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise
  } catch (error) {
    return error as Error
  }
  throw new Error('expected a refusal')
}

export async function expectRefusal(promise: Promise<unknown>, ...words: RegExp[]) {
  const refusal = await refusalOf(promise)
  expect(refusal).toBeInstanceOf(FinanceRefusal)
  for (const word of words) expect(refusal.message).toMatch(word)
}

export async function expectAccessRefusal(promise: Promise<unknown>, ...words: RegExp[]) {
  const refusal = await refusalOf(promise)
  expect(refusal).toBeInstanceOf(FinanceAccessRefusal)
  for (const word of words) expect(refusal.message).toMatch(word)
}

export async function untilSomebodyWaits(): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const { rows } = await getPlatformDb().execute(
      sql`select pid from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`,
    )
    if (rows.length > 0) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('nobody waited for a lock')
}

/**
 * Run `act` while somebody else holds the budget, and `meanwhile` once it waits: the
 * act then goes on with whatever clock and rows `meanwhile` has left.
 */
export async function whileLocked<T>(
  budgetId: number,
  act: () => Promise<T>,
  meanwhile: (tx: PlatformTx) => unknown,
): Promise<PromiseSettledResult<T>> {
  let waiting: Promise<PromiseSettledResult<T>[]> | undefined
  await fixtureWrite(async (tx) => {
    await tx.select().from(financeBudget).where(eq(financeBudget.id, budgetId)).for('update')
    waiting = Promise.allSettled([act()])
    await untilSomebodyWaits()
    await meanwhile(tx)
  })
  return (await waiting!)[0]
}

export const refusedWith = (word: RegExp, name = 'FinanceRefusal') => ({
  status: 'rejected',
  reason: { name, message: expect.stringMatching(word) },
})
