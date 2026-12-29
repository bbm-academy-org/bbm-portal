import { randomUUID } from 'node:crypto'

import { sql } from 'drizzle-orm'

import {
  castBudgetVotes,
  changeOpenAmount,
  changeParticipations,
  createCategory,
  createProject,
  createVotedBudget,
  deleteReferenceRow,
  getBudgetBoard,
  getLiveBudget,
  listParticipations,
  listProjects,
  openBudgetRound,
  replyToObjection,
  saveBudgetDraft,
  withdrawBudgetRound,
  type BudgetRoundView,
  type FinanceActor,
} from '@/lib/finance'
import { upsertMemberWithAliases } from '@/lib/member'
import { platformTransaction } from '@/lib/platform/db/transaction'

/**
 * People, projects, articles and budgets for the browser cases of a vote (spec 746, issue
 * #769 and #788), written by the module's own functions and removed by `removeAll`. All invented, and
 * every name or address carries the mark of the run, so a run touches only rows of its own.
 *
 * Two things have no address of the portal and are why this is not done over HTTP: roles in a
 * project, and a vote whose term is over. For the second the clock of THIS process is
 * set for the length of one call, so no stored moment is ever updated.
 */
export const run = randomUUID().slice(0, 6)
const CONTEXT = { actorEmail: null, source: 'cli:e2e-budget-vote' } as const
const BASIS = `e2e budget vote ${run}`
const DAY_MS = 86_400_000

export const PEOPLE = {
  anna: `Анна Примерова ${run}`,
  boris: `Борис Образцов ${run}`,
  vera: `Вера Тестова ${run}`,
  gleb: `Глеб Макетов ${run}`,
  dina: `Дина Условная ${run}`,
  egor: `Егор Пробный ${run}`,
  zhanna: `Жанна Черновикова ${run}`,
  /** An investor, but of another project. */
  zakhar: `Захар Соседов ${run}`,
  /** A contractor of the project of the seven. */
  kirill: `Кирилл Подрядов ${run}`,
  /** The author of the budgets, with no role in any project. */
  igor: `Игорь Набросков ${run}`,
} as const
export type Who = keyof typeof PEOPLE
export const SEVEN = ['anna', 'boris', 'vera', 'gleb', 'dina', 'egor', 'zhanna'] as const

export const signedIn = (who: Who, ...roles: string[]) => ({
  email: `${who}-${run}@dev.bbm.invalid`,
  name: PEOPLE[who],
  roles: ['platform-user', ...roles],
})
const OFFICE: FinanceActor = signedIn('igor', 'platform-admin', 'finance-approve')

const PROJECTS = {
  seven: `Курс ${run}`,
  six: `Практикум ${run}`,
  two: `Пилот на двоих ${run}`,
  one: `Соседний проект ${run}`,
  nobody: `Проект без ролей ${run}`,
} as const
type OwnProject = keyof typeof PROJECTS
/** `whole` is BBM as a whole, which the stand already has. */
type Project = OwnProject | 'whole'
const ROLES: [who: Who, role: string, project: OwnProject][] = [
  ['anna', 'co_author', 'seven'],
  ['boris', 'investor', 'seven'],
  ['vera', 'investor', 'seven'],
  ['gleb', 'author', 'seven'],
  ['dina', 'co_author', 'seven'],
  ['egor', 'co_author', 'seven'],
  ['zhanna', 'investor', 'seven'],
  ['kirill', 'contractor', 'seven'],
  ...SEVEN.slice(0, 6).map((who): [Who, string, OwnProject] => [who, 'investor', 'six']),
  ['anna', 'author', 'two'],
  ['zhanna', 'investor', 'two'],
  ['zakhar', 'investor', 'one'],
]

const ARTICLES = {
  content: `Контент ${run}`,
  experts: `Эксперты ${run}`,
  platform: `Платформа ${run}`,
  promotion: `Продвижение ${run}`,
  editing: `Монтаж ${run}`,
  support: `Поддержка ${run}`,
  services: `Сервисы ${run}`,
} as const
export type Article = keyof typeof ARTICLES | 'reserve'
export const article = (key: Article) => (key === 'reserve' ? 'Резерв' : ARTICLES[key])
type Lines = Partial<Record<Article, number>>
/** The whole budget of the worked examples of the spec, in roubles. */
const EXAMPLE: Lines = {
  content: 420_000,
  experts: 300_000,
  platform: 200_000,
  promotion: 120_000,
  editing: 60_000,
  support: 36_000,
  services: 24_000,
  reserve: 40_000,
}

const keysOf = <K extends string>(of: Partial<Record<K, unknown>>) => Object.keys(of) as K[]

// ── days and moments of Moscow ───────────────────────────────────────────────

const moscowToday = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10)
export const dayAt = (offset: number) =>
  new Date(Date.parse(`${moscowToday()}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10)
export const at = (offset: number, time: string) => new Date(`${dayAt(offset)}T${time}:00+03:00`)
/** «21 декабря» */
export const dayWords = (day: string) =>
  new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  )

const RealDate = Date
/** Runs one call with `Date` standing at a moment, as the integration specs do with vitest. */
async function clockAt<T>(moment: Date | undefined, call: () => Promise<T>): Promise<T> {
  if (moment === undefined) return call()
  const fixed = moment.getTime()
  class StandingDate extends RealDate {
    constructor(...given: unknown[]) {
      super(...((given.length === 0 ? [fixed] : given) as [number]))
    }
    static override now() {
      return fixed
    }
    static override [Symbol.hasInstance](value: unknown) {
      return value instanceof RealDate
    }
  }
  globalThis.Date = StandingDate as unknown as DateConstructor
  try {
    return await call()
  } finally {
    globalThis.Date = RealDate
  }
}

// ── people and the directory ─────────────────────────────────────────────────

const memberIds = new Map<Who, number>()
const projectIds = new Map<Project, number>()
const articleIds = new Map<Article, number>()
const budgetIds: number[] = []

export async function seedAll(): Promise<void> {
  if ((await getLiveBudget(OFFICE))?.currency !== 'RUB') {
    throw new Error('No overall limit in RUB is in force: run pnpm dev:seed against this stand')
  }
  await platformTransaction(CONTEXT, async (tx) => {
    for (const who of keysOf(PEOPLE)) {
      const { email, name } = signedIn(who)
      const { member } = await upsertMemberWithAliases(
        { email, name, status: 'active' },
        { db: tx },
      )
      memberIds.set(who, member.id)
    }
  })
  projectIds.set('whole', (await listProjects()).find(({ isFund }) => isFund)!.id)
  for (const key of keysOf(PROJECTS)) {
    projectIds.set(key, (await createProject(OFFICE, { name: PROJECTS[key] })).id)
  }
  for (const key of keysOf(ARTICLES)) {
    const made = await createCategory(OFFICE, { name: ARTICLES[key], allocable: false })
    articleIds.set(key, made.id)
  }
  await changeParticipations(
    OFFICE,
    ROLES.map(([who, role, project]) => ({
      act: 'add',
      member: signedIn(who).email,
      project: PROJECTS[project],
      role,
      from: dayAt(-60),
      basis: BASIS,
    })),
    { source: CONTEXT.source, apply: true },
  )
}

/** They stop being members of BBM, as the registry keeps it (EARS-1023). */
export async function leave(...whos: Who[]): Promise<void> {
  await platformTransaction(CONTEXT, async (tx) => {
    for (const who of whos) {
      const { email, name } = signedIn(who)
      await upsertMemberWithAliases({ email, name, status: 'inactive' }, { db: tx })
    }
  })
}

/** One person's role in a project ended yesterday, and another has the same one from today. */
export async function handOverRole(project: OwnProject, from: Who, to: Who): Promise<void> {
  const held = (await listParticipations({ projectId: projectIds.get(project)! })).find(
    ({ member }) => member.id === memberIds.get(from),
  )!
  await changeParticipations(
    OFFICE,
    [
      { act: 'end', number: held.id, lastDay: dayAt(-1) },
      {
        act: 'add',
        member: signedIn(to).email,
        project: PROJECTS[project],
        role: held.kind,
        from: dayAt(0),
        basis: BASIS,
      },
    ],
    { source: CONTEXT.source, apply: true },
  )
}

/** A budget that was voted on has no address that deletes it, so its rows go here. */
export async function removeAll(): Promise<void> {
  await platformTransaction(CONTEXT, async (tx) => {
    for (const id of budgetIds) {
      const proposals = sql`(select id from core.finance_budget_proposal where budget_id = ${id})`
      const rounds = sql`(select id from core.finance_budget_round where proposal_id in ${proposals})`
      const votes = sql`(select id from core.finance_budget_vote where round_id in ${rounds})`
      await tx.execute(sql`delete from core.finance_budget_reaction where vote_id in ${votes}`)
      await tx.execute(sql`delete from core.finance_budget_reply where vote_id in ${votes}`)
      await tx.execute(sql`delete from core.finance_budget_vote where round_id in ${rounds}`)
      for (const table of ['voter', 'line', 'move', 'round']) {
        await tx.execute(
          sql`delete from ${sql.raw(`core.finance_budget_${table}`)} where proposal_id in ${proposals}`,
        )
      }
      await tx.execute(sql`delete from core.finance_budget_proposal where budget_id = ${id}`)
      await tx.execute(sql`delete from core.finance_budget where id = ${id}`)
    }
    await tx.execute(sql`delete from core.finance_participation where basis = ${BASIS}`)
  })
  for (const id of articleIds.values()) await deleteReferenceRow(OFFICE, 'category', id)
  for (const [key, id] of projectIds) {
    if (key !== 'whole') await deleteReferenceRow(OFFICE, 'project', id)
  }
  await platformTransaction(CONTEXT, (tx) =>
    tx.execute(sql`delete from core.member where email like ${`%-${run}@dev.bbm.invalid`}`),
  )
}

// ── budgets and votes ────────────────────────────────────────────────────────

/**
 * Far years nobody plans: the days of a project may be taken once (EARS-1002). Every budget of a
 * run takes the next one, across the three specs one worker runs, and 2100 is the last the module
 * accepts, so there is room for forty.
 */
let year = 2040 + Math.floor(Math.random() * 20)
const rub = (whole: number) => BigInt(whole) * 100n

type Plan = {
  project?: Project
  author?: Who
  lines?: Lines
  /** The sum of the lines unless said otherwise. */
  total?: number
  /** The first and the last day; a whole year nobody plans unless said otherwise. */
  days?: [startsOn: string, endsOn: string]
}

export async function drafted({
  project = 'seven',
  author = 'igor',
  lines = EXAMPLE,
  total = Object.values(lines).reduce((sum, amount) => sum + amount, 0),
  days,
}: Plan = {}) {
  year += 1
  const [startsOn, endsOn] = days ?? [`${year}-01-01`, `${year}-12-31`]
  const budget = await createVotedBudget(OFFICE, {
    name: `Пример ${run}`,
    projectId: projectIds.get(project)!,
    startsOn,
    endsOn,
    currency: 'RUB',
    authorMemberId: memberIds.get(author)!,
  })
  budgetIds.push(budget.id)
  return saveBudgetDraft(signedIn(author), budget.id, {
    version: budget.draft!.version,
    total: rub(total),
    lines: keysOf(lines).map((key) => ({
      categoryId: key === 'reserve' ? null : articleIds.get(key)!,
      amount: rub(lines[key]!),
    })),
  })
}

type Answer = {
  answer: 'yes' | 'yes_with_wish' | 'objection' | 'abstention'
  comment?: string
}
const YES: Answer = { answer: 'yes' }
export const ABSTAINS: Answer = { answer: 'abstention' }
export const objects = (comment: string): Answer => ({ answer: 'objection', comment })

/** An open vote, and the acts of its people at the moments given, now when none is. */
export async function voteOn(plan: Plan = {}, past?: { opened: Date; deadlineOn: string }) {
  const author = signedIn(plan.author ?? 'igor')
  // Drafted at that moment too: a period that is over by now takes no new budget (EARS-1040).
  const budget = await clockAt(past?.opened, () => drafted(plan))
  let round: BudgetRoundView = await clockAt(past?.opened, () =>
    openBudgetRound(author, budget.id, {
      version: budget.draft!.version,
      deadlineOn: past?.deadlineOn,
    }),
  )
  const objectionOf = (who: Who, key: Article) =>
    round.items
      .find(({ articleName }) => articleName === article(key))!
      .votes.find((vote) => vote.current && vote.memberId === memberIds.get(who))!
  /** Here nobody is asked: whatever an act makes pass has been agreed to (EARS-1029). */
  const passAccepted = () => round.items.map(({ lineId }) => lineId)
  return {
    id: budget.id,
    roundId: round.id,
    /** «Да» to every open article that `except` does not name; null leaves one unanswered. */
    async says(who: Who, except: Partial<Record<Article, Answer | null>> = {}, moment?: Date) {
      const other = new Map(keysOf(except).map((key) => [article(key), except[key]!]))
      const answers = round.items.flatMap(({ lineId, articleName, status }) => {
        if (status !== 'open') return []
        const given = other.has(articleName) ? other.get(articleName)! : YES
        return given === null ? [] : [{ lineId, ...given }]
      })
      round = await clockAt(moment, () =>
        castBudgetVotes(signedIn(who), round.id, { answers, passAccepted: passAccepted() }),
      )
    },
    async replies(to: Who, key: Article, body: string, moment?: Date) {
      const vote = objectionOf(to, key)
      round = await clockAt(moment, () =>
        replyToObjection(author, vote.id, { body, passAccepted: passAccepted() }),
      )
    },
    /** The author's new amount of an open article; zero takes it out (EARS-1022). */
    async changes(key: Article, whole: number, reason: string, moment?: Date) {
      const { lineId } = round.items.find(({ articleName }) => articleName === article(key))!
      round = await clockAt(moment, () =>
        changeOpenAmount(author, round.id, { lineId, amount: rub(whole), reason }),
      )
    },
    async cancels(moment?: Date) {
      await clockAt(moment, () => withdrawBudgetRound(author, round.id))
    },
  }
}

/** The answers of one person that count, as the server keeps them: «article: answer». */
export async function answersOf(who: Who, budgetId: number): Promise<string[]> {
  const board = await getBudgetBoard(signedIn(who), budgetId)
  return (board?.round?.items ?? []).flatMap(({ articleName, votes }) =>
    votes
      .filter((vote) => vote.current && vote.memberId === memberIds.get(who))
      .map(({ answer }) => `${articleName}: ${answer}`),
  )
}
