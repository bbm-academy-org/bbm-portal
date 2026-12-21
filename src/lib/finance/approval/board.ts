/**
 * Everything the page of one budget shows, in one read — spec 746 §B, §C, §E (issue #769).
 *
 * One transaction and one moment, so around a deadline the parts never contradict each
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
import { moscowDayEnd, type BudgetMoney } from './result'
import { laterDays, previewOf, readSettings, type RoundPreview } from './rounds'
import { viewOfRound, type BudgetRoundView, type BudgetVoteView } from './round-view'
import { APPROVAL_SETTINGS, type ApprovalSettingName, type ApprovalSettings } from './settings'
import { spendingOf, type BudgetSpending } from './spending'
import { evaluateStored, readVotedBudget, type VotedBudgetView } from './views'
import { NO_VOTE, resultWords, roundActWords, type EndingAct } from './words'

/** What happened to the rounds. Single answers and replies are in the round itself. */
export type BudgetHistoryEntry = {
  kind: 'opened' | 'deadline_moved' | 'withdrawn' | 'result'
  at: Date
  /** The number of the budget's version the round votes on. */
  version: number
  /** Null for a result by time, and for whoever the registry does not know. */
  person: string | null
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
  /** Why this reader does not vote; null when they do and when no round is running. */
  noVote: string | null
  /** The objections they may reply to, by the id of the vote. */
  reply: number[]
  /** Their own objections they may lift, by the id of the vote. */
  lift: number[]
  /** The replies they may say do not lift their objection. */
  reject: number[]
  /** The days the deadline may be moved to; null when it may not. */
  moveDeadline: { earliest: string; latest: string } | null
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
  /** Those of them the round has another value of: it keeps the earlier one (EARS-1048). */
  earlierSettings: ApprovalSettingName[]
  /** What opening the draft today would mean; null when there is no draft. */
  preview: RoundPreview | null
  /** The latest round; null while none was opened. */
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
      rights: rightsOf(actor, member?.id ?? null, { budget, preview, round }),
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
  { budget, preview, round }: Pick<BudgetBoard, 'budget' | 'preview' | 'round'>,
): BudgetRights {
  // A closed budget is read, not changed (EARS-1040).
  const changeable = budget.state !== 'closed'
  const isAuthor = changeable && memberId === budget.author.id
  const drafting = isAuthor && budget.draft !== null
  const running = round !== null && (round.stage === 'voting' || round.stage === 'answering')
  const base = {
    memberId,
    editDraft: drafting,
    openRound: drafting && preview !== null && preview.obstacles.length === 0,
    appointAuthor: changeable && actor.roles.includes(PLATFORM_ADMIN_ROLE),
  }
  if (!changeable || !running) {
    return {
      ...base,
      vote: false,
      noVote: null,
      reply: [],
      lift: [],
      reject: [],
      moveDeadline: null,
      withdraw: false,
    }
  }

  const noVote = noVoteReason(memberId, round)
  const objections = round.items.flatMap(({ open, votes }) =>
    open ? votes.filter(({ objection }) => objection !== null) : [],
  )
  const own = objections.filter((vote) => vote.memberId === memberId)
  const days = laterDays(round.deadlineOn, round.endsOn)
  const movable = isAuthor && round.stage === 'voting' && days.earliest <= days.latest
  return {
    ...base,
    vote: noVote === null,
    noVote,
    reply: isAuthor ? objections.map(({ id }) => id) : [],
    lift: own.map(({ id }) => id),
    reject: own.flatMap(rejectable),
    moveDeadline: movable ? days : null,
    withdraw: isAuthor,
  }
}

function noVoteReason(memberId: number | null, round: BudgetRoundView): string | null {
  if (memberId === null) return NO_VOTE.stranger
  if (!round.voters.some((voter) => voter.memberId === memberId)) return NO_VOTE.notListed
  return round.stage === 'voting' ? null : NO_VOTE.votingOver
}

/** The latest reply, which is the one the objector has read last. */
function rejectable({ objection, replies }: BudgetVoteView): number[] {
  const latest = replies.at(-1)
  return objection?.rejectUntil == null || latest === undefined ? [] : [latest.id]
}

// ── the history ──────────────────────────────────────────────────────────────

/** The events of one round in their own order: nothing comes after its end. */
function historyOf(round: BudgetRoundView): BudgetHistoryEntry[] {
  const { number, version, deadlineOn, deadlineMoves } = round
  const entries: BudgetHistoryEntry[] = [
    {
      kind: 'opened',
      at: round.openedAt,
      version,
      person: round.author.name,
      ...roundActWords(number, {
        kind: 'opened',
        deadlineOn: deadlineMoves[0]?.from ?? deadlineOn,
      }),
    },
    ...deadlineMoves.map(({ from, to, movedAt, by }) => ({
      kind: 'deadline_moved' as const,
      at: movedAt,
      version,
      person: by,
      ...roundActWords(number, { kind: 'deadline_moved', from, to }),
    })),
  ]
  if (round.stage === 'withdrawn') {
    entries.push({
      kind: 'withdrawn',
      at: round.withdrawnAt!,
      version,
      person: round.withdrawnBy,
      ...roundActWords(number, { kind: 'withdrawn' }),
    })
  }
  if (round.finishedAt !== null) {
    const by = endingOf(round)
    const answered = round.finishedAt > moscowDayEnd(deadlineOn)
    entries.push({
      kind: 'result',
      at: round.finishedAt,
      version,
      person: by?.person ?? null,
      ...resultWords({
        number,
        deadlineOn,
        answeringEndedAt: answered ? round.finishedAt : null,
        by,
      }),
    })
  }
  return entries
}

/** The act a result arrived with and who made it; null when it arrived by time. */
function endingOf(round: BudgetRoundView): { cause: EndingAct; person: string } | null {
  const by = round.finishedBy
  if (by === null || by.cause === 'time') return null
  for (const vote of round.items.flatMap(({ votes }) => votes)) {
    if (by.act === 'vote' && vote.id === by.id) return { cause: 'vote', person: vote.name }
    const reply = vote.replies.find(({ id }) => id === by.id)
    if (by.act === 'reply' && reply !== undefined) {
      return { cause: 'reply', person: reply.author.name }
    }
    const reaction = vote.reactions.find(({ id }) => id === by.id)
    if (by.act === 'reaction' && reaction !== undefined) {
      return { cause: reaction.kind, person: vote.name }
    }
  }
  throw new Error(`Round #${round.id} was ended by an act that is not in it.`)
}
