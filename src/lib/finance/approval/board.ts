/**
 * Everything the page of one budget shows, in one read — spec 746 §B, §C, §E (issues #769 and
 * #788).
 *
 * One transaction and one moment, so around the end of a term the parts never contradict each
 * other. What the reader may do is answered here too, by the conditions the acts check
 * again under their locks: the screen derives no right and no rule of its own.
 */
import { asc, eq } from 'drizzle-orm'

import { findMemberByEmail } from '@/lib/member'
import { PLATFORM_ADMIN_ROLE } from '@/lib/platform/authGate'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetProposal,
  financeBudgetRound,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { platformReadTransaction } from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, type FinanceActor } from '../core/actor'
import type { BudgetMoney } from './result'
import { previewOf, readSettings, type RoundPreview } from './rounds'
import { viewOfRound, type BudgetRoundItem, type BudgetRoundView } from './round-view'
import { APPROVAL_SETTINGS, type ApprovalSettingName, type ApprovalSettings } from './settings'
import { spendingOf, type BudgetSpending } from './spending'
import { evaluateStored, readVotedBudget, type VotedBudgetView } from './views'
import {
  cancelledWords,
  NO_VOTE,
  openedWords,
  passedWords,
  passTitle,
  periodEndedWords,
} from './words'

/** What happened to the votes. Single answers and replies are in the vote itself. */
export type BudgetHistoryEntry = {
  /** `passed`: articles accepted at one moment. `period_ended`: the budget's last day did. */
  kind: 'opened' | 'passed' | 'withdrawn' | 'period_ended'
  at: Date
  /** The number of the budget's version it is about. */
  version: number
  /** Null for what came by time, and for whoever the registry does not know. */
  person: string | null
  /** The articles that passed, or that the vote ended without; none for an opening. */
  articles: string[]
  title: string
  detail: string
}

/** What whoever is reading may do now. */
export type BudgetRights = {
  /** Null: signed in, but not in the registry. */
  memberId: number | null
  editDraft: boolean
  openRound: boolean
  vote: boolean
  /** Why this reader does not vote; null when they do and when no vote is open. */
  noVote: string | null
  /** The objections they may reply to, by the id of the vote. */
  reply: number[]
  /** Their own objections they may lift, by the id of the vote. */
  lift: number[]
  /** Cancel the vote: its author, and an administrator once the usual term has run. */
  withdraw: boolean
  appointAuthor: boolean
}

export type BudgetBoard = {
  /** The one moment all of it is true at. */
  asOf: Date
  budget: VotedBudgetView
  /** Null for a draft: nobody has voted on its money. */
  money: BudgetMoney | null
  spending: BudgetSpending
  /** The settings in force today. */
  settings: ApprovalSettings
  /** Those of them the vote has another value of: it keeps the earlier one (EARS-1048). */
  earlierSettings: ApprovalSettingName[]
  /** What opening the draft today would mean; null when there is no draft. */
  preview: RoundPreview | null
  /** The latest vote; null while none was opened. */
  round: BudgetRoundView | null
  /** Oldest first. */
  history: BudgetHistoryEntry[]
  rights: BudgetRights
}

/** Null when no budget of this kind has the id. */
export async function getBudgetBoard(
  actor: FinanceActor,
  budgetId: number,
): Promise<BudgetBoard | null> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    // The first query fixes what is read, so the moment is taken right after it.
    const [row] = await tx.select().from(financeBudget).where(eq(financeBudget.id, budgetId))
    const now = new Date()
    const budget = await readVotedBudget(tx, budgetId, now)
    if (budget === null) return null

    const settings = await readSettings(tx)
    const preview = await previewOf(tx, row, settings, now)
    const opened = await tx
      .select({ id: financeBudgetRound.id })
      .from(financeBudgetRound)
      .innerJoin(financeBudgetProposal, eq(financeBudgetProposal.id, financeBudgetRound.proposalId))
      .where(eq(financeBudgetProposal.budgetId, budgetId))
      .orderBy(asc(financeBudgetRound.versionNumber))
    const member = await findMemberByEmail(actor.email, { db: tx })
    const rounds: BudgetRoundView[] = []
    for (const { id } of opened) rounds.push(await viewOfRound(tx, id, now, member?.id ?? null))
    const round = rounds.at(-1) ?? null

    return {
      asOf: now,
      budget,
      money: (await evaluateStored(tx, budgetId, now)).money,
      spending: await spendingOf(tx, actor, budget, budget.draft?.lines ?? round?.items ?? [], now),
      settings,
      earlierSettings: round === null ? [] : differing(settings, round.settings),
      preview,
      round,
      history: rounds.flatMap(historyOf),
      rights: rightsOf(actor, member?.id ?? null, { asOf: now, budget, preview, round }),
    }
  })
}

const differing = (today: ApprovalSettings, kept: ApprovalSettings) =>
  (Object.keys(APPROVAL_SETTINGS) as ApprovalSettingName[]).filter(
    (name) => today[name] !== kept[name],
  )

// ── what this reader may do ──────────────────────────────────────────────────

function rightsOf(
  actor: FinanceActor,
  memberId: number | null,
  { asOf, budget, preview, round }: Pick<BudgetBoard, 'asOf' | 'budget' | 'preview' | 'round'>,
): BudgetRights {
  // A closed budget is read, not changed (EARS-1040).
  const changeable = budget.state !== 'closed'
  const isAuthor = changeable && memberId === budget.author.id
  const drafting = isAuthor && budget.draft !== null
  const isAdmin = actor.roles.includes(PLATFORM_ADMIN_ROLE)
  const base = {
    memberId,
    editDraft: drafting,
    openRound: drafting && preview !== null && preview.obstacles.length === 0,
    appointAuthor: changeable && isAdmin,
  }
  if (!changeable || round === null || !round.open) {
    return { ...base, vote: false, noVote: null, reply: [], lift: [], withdraw: false }
  }

  const noVote = noVoteReason(memberId, round)
  const objections = round.items.flatMap(({ status, votes }) =>
    status === 'open' ? votes.filter(({ objection }) => objection !== null) : [],
  )
  const own = objections.filter((vote) => vote.memberId === memberId)
  return {
    ...base,
    vote: noVote === null,
    noVote,
    reply: isAuthor ? objections.map(({ id }) => id) : [],
    lift: own.map(({ id }) => id),
    withdraw: isAuthor || (isAdmin && memberId !== null && asOf >= round.usualTermEndsAt),
  }
}

function noVoteReason(memberId: number | null, round: BudgetRoundView): string | null {
  if (memberId === null) return NO_VOTE.stranger
  if (!round.voters.some((voter) => voter.memberId === memberId)) return NO_VOTE.notListed
  return null
}

// ── the history ──────────────────────────────────────────────────────────────

/** The events of one vote in their order; those of one moment in the order written here. */
function historyOf(round: BudgetRoundView): BudgetHistoryEntry[] {
  const entries: BudgetHistoryEntry[] = [
    {
      kind: 'opened',
      at: round.openedAt,
      version: round.openedVersion,
      person: round.author.name,
      articles: [],
      ...openedWords(round.deadlineOn),
    },
    ...passedTogether(round.items),
  ]
  const left = round.items.filter(({ status }) => status === 'not_accepted')
  if (left.length > 0) {
    const articles = left.map(({ articleName }) => articleName)
    const inForce = round.items.some(({ status }) => status === 'accepted')
    const ending = { at: left[0].closedAt!, version: round.version, articles }
    entries.push(
      round.withdrawnAt === null
        ? {
            kind: 'period_ended',
            ...ending,
            person: null,
            ...periodEndedWords(articles, inForce),
          }
        : {
            kind: 'withdrawn',
            ...ending,
            person: round.withdrawnBy,
            ...cancelledWords(articles, inForce),
          },
    )
  }
  return entries.sort((a, b) => a.at.getTime() - b.at.getTime())
}

/**
 * One entry for the articles that one act, or the end of one period, made pass at one moment.
 * A ballot writes an answer to each of its articles, so it is told by who gave it. It can pass
 * one of them before its term and another after it: these are two reasons and two entries.
 */
function passedTogether(items: readonly BudgetRoundItem[]): BudgetHistoryEntry[] {
  const groups = new Map<string, BudgetRoundItem[]>()
  for (const item of items.filter(({ status }) => status === 'accepted')) {
    const by = item.passedBy!
    const what = by.cause === 'time' ? by.ended : `${by.act} ${passerOf(item)!.memberId}`
    const key = `${item.closedAt!.getTime()} ${item.version} ${what} ${passTitle(withVoters(item))}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  return [...groups.values()].map((group): BudgetHistoryEntry => {
    const [first] = group
    const articles = group.map(({ articleName }) => articleName)
    const person = passerOf(first)?.name ?? null
    return {
      kind: 'passed',
      at: first.closedAt!,
      version: first.version,
      person,
      articles,
      ...passedWords(articles, withVoters(first), person),
    }
  })
}

const withVoters = (item: BudgetRoundItem) => ({
  ...item,
  votes: item.votes.map(({ id, memberId, answer }) => ({ id, voterId: memberId, answer })),
})

/** Whoever made the act an article passed with; null when it passed by time. */
function passerOf({ passedBy, votes }: BudgetRoundItem): { memberId: number; name: string } | null {
  if (passedBy === null || passedBy.cause === 'time') return null
  const { act, id } = passedBy
  for (const vote of votes) {
    if (act === 'vote' && vote.id === id) return vote
    if (act === 'lifting' && vote.lifting?.id === id) return vote
    const reply = act === 'reply' ? vote.replies.find((one) => one.id === id) : undefined
    if (reply !== undefined) return { memberId: reply.author.id, name: reply.author.name }
  }
  throw new Error(`An article passed with ${act} #${id}, which is not in its vote.`)
}
