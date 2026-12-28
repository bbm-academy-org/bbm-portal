/**
 * The vote of a proposal as people see it: what it votes on, the voter list, every answer
 * by name with its replies, and what the votes give at the moment of the read — spec 746
 * EARS-1016, 1020, 1023, 1041, 1044, 1045, 1048 (issues #768, #769, #788, #770 and #790).
 *
 * The counts, the states, the answer that counts and the state of an objection come from
 * `./result`, whose word it waits for from `./waiting`, and why an article stands as it does
 * from `./words`; nothing here decides them again.
 */
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'

import { getMembersByIds } from '@/lib/member'
import {
  financeBudget,
  type FinanceBudgetRow,
} from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetReaction,
  financeBudgetReply,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
  type FinanceBudgetLineRow,
  type FinanceBudgetProposalRow,
  type FinanceBudgetRoundRow,
  type FinanceVoteAnswer,
  type FinanceVoterRole,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, type FinanceActor } from '../core/actor'
import { FinanceRefusal } from '../core/errors'
import { assertNotClosed, lockBudget, momentOf } from './locks'
import {
  moneyOf,
  moscowDayEnd,
  votesNeeded,
  type BudgetMoney,
  type BudgetResult,
  type ItemResult,
  type ProposalResult,
  type StandingObjection,
} from './result'
import type { ApprovalSettings } from './settings'
import { evaluateStored } from './views'
import { whatWaits, type ItemWait, type Reader, type Turn } from './waiting'
import { itemReason, markedName, objectionStep, tooFewWords } from './words'

type Named = { id: number; name: string }

export type BudgetVoteView = {
  id: number
  memberId: number
  name: string
  /** Not an active member any more; the answer counts all the same (EARS-1023). */
  left: boolean
  answer: FinanceVoteAnswer
  /** The wish, or the reason of the objection. */
  comment: string | null
  votedAt: Date
  /**
   * The last answer of this voter to this amount: the one that counts or, under an earlier
   * amount, that counted until it was changed (EARS-1020).
   */
  current: boolean
  /**
   * Where the objection stands; null for another answer, for one replaced or lifted and for one
   * to an earlier amount.
   */
  objection:
    | (Omit<StandingObjection, 'voteId' | 'voterId'> & {
        /** What it waits for, said to this reader. */
        next: string
      })
    | null
  replies: { id: number; author: Named; body: string; repliedAt: Date }[]
  /** «Снимаю возражение»: from then on it counted as an abstention. */
  lifting: { id: number; liftedAt: Date } | null
}

/** An amount the author has changed since, with everything said about it (EARS-1022). */
export type EarlierAmount = {
  lineId: number
  version: number
  amount: bigint
  putAt: Date
  termEndsAt: Date
  /** Why and by whom it had been put there; null for the one the vote opened with. */
  changeReason: string | null
  changedBy: string | null
  votes: BudgetVoteView[]
}

/** An objection that stood when the amount was changed; it counts no more (EARS-1022). */
export type EarlierObjection = Pick<
  BudgetVoteView,
  'memberId' | 'name' | 'left' | 'comment' | 'votedAt' | 'replies'
> & {
  voteId: number
  /** The amount it was said about. */
  amount: bigint
}

/**
 * An article at its own moment: `closedAt`, `passedBy` and `termEndsAt` are its own, and
 * `status` alone says whether it still takes answers.
 */
export type BudgetRoundItem = Omit<ItemResult, 'key' | 'standing' | 'answers' | 'amount'> & {
  /** The version of the article voted on; an answer names it (EARS-1020). */
  lineId: number
  /** Null: «Резерв». */
  categoryId: number | null
  /** As it read when the vote opened. */
  articleName: string
  amount: bigint
  note: string | null
  /** When this amount was put to the vote: the opening, or the change that made it. */
  putAt: Date
  /** Why the author changed the amount inside the vote; null for the one it opened with. */
  changeReason: string | null
  /** Who did; null also when the registry has no such member. */
  changedBy: string | null
  /** The amount before that change. */
  amountBefore: bigint | null
  /** Why it was or was not accepted or, while it is open, what it waits for (EARS-1031). */
  reason: string
  /** Everything it still waits for; null once it is closed (EARS-1045). */
  waiting: ItemWait | null
  /** Every answer given to this amount, in order, the replaced ones too. */
  votes: BudgetVoteView[]
  /** The amounts before this one, oldest first. */
  earlier: EarlierAmount[]
  /** Shown by name beside the new amount; oldest first. */
  earlierObjections: EarlierObjection[]
}

export type BudgetRoundView = {
  id: number
  budgetId: number
  /** The number of the budget's version it opened with. */
  openedVersion: number
  /** Its latest version; an answer to the whole budget names it (EARS-1019, 1020). */
  version: number
  state: ProposalResult['state']
  /** Something in it is open, so it takes answers, also after the term. */
  open: boolean
  openedAt: Date
  /** The term chosen on opening runs to the end of this Moscow day and closes nothing. */
  deadlineOn: string
  /** From when an administrator may cancel it too (EARS-1021). */
  usualTermEndsAt: Date
  overAt: Date | null
  withdrawnAt: Date | null
  /** Whoever cancelled it; null also when the registry has no such member. */
  withdrawnBy: string | null
  project: { id: number; name: string; isFund: boolean }
  startsOn: string
  endsOn: string
  currency: string
  /** Whoever put the proposal forward; the budget may have another author since. */
  author: Named
  /** The proposal's own settings (EARS-1048). */
  settings: ApprovalSettings
  /**
   * The list taken at the opening, with the roles of that day (EARS-1041). Whoever has `left` is
   * no active member any more and stays on it (EARS-1023).
   */
  voters: { memberId: number; name: string; left: boolean; roles: FinanceVoterRole[] }[]
  /** The yes votes an item needs. */
  needed: number
  /** The money of this vote; null for a proposal that distributes none. */
  money: BudgetMoney | null
  items: BudgetRoundItem[]
  /** Said when the active voters alone are too few; else null (EARS-1023). */
  tooFew: { title: string; detail: string } | null
  /** What of it waits for whoever reads (EARS-1045); empty where the read names no reader. */
  turns: Turn[]
}

const NOBODY: Reader = { memberId: null, isAdmin: false }

/** The latest vote of a budget; null while it has opened none. */
export async function getBudgetRound(
  actor: FinanceActor,
  budgetId: number,
): Promise<BudgetRoundView | null> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const [latest] = await tx
      .select({ id: financeBudgetRound.id })
      .from(financeBudgetRound)
      .innerJoin(financeBudgetProposal, eq(financeBudgetProposal.id, financeBudgetRound.proposalId))
      .where(eq(financeBudgetProposal.budgetId, budgetId))
      .orderBy(desc(financeBudgetRound.versionNumber))
      .limit(1)
    return latest === undefined ? null : viewOfRound(tx, latest.id, new Date())
  })
}

// ── a vote and the moment it is asked about ─────────────────────────────────

export type RoundAtMoment = {
  budget: FinanceBudgetRow
  proposal: FinanceBudgetProposalRow
  round: FinanceBudgetRoundRow
  /** For an act: taken after the lock, and what is written carries it. */
  now: Date
  result: ProposalResult
}

/** Lock the budget of a vote, and only then ask what the vote has come to. */
export async function lockRound(tx: PlatformTx, roundId: number): Promise<RoundAtMoment> {
  const found = await requireRound(tx, roundId)
  const budget = await lockBudget(tx, found.proposal.budgetId!)
  const { now, result } = await momentOf(tx, budget)
  // Read again: it may have been cancelled while the lock was waited for.
  const { proposal, round } = await requireRound(tx, roundId)
  return { budget, proposal, round, now, result: resultOf(result, roundId) }
}

/** The same without a lock, for a question that writes nothing. */
export async function readRound(tx: PlatformTx, roundId: number): Promise<RoundAtMoment> {
  const { proposal, round } = await requireRound(tx, roundId)
  const now = new Date()
  const [budget] = await tx
    .select()
    .from(financeBudget)
    .where(eq(financeBudget.id, proposal.budgetId!))
  const result = await evaluateStored(tx, budget.id, now)
  assertNotClosed(budget, result)
  return { budget, proposal, round, now, result: resultOf(result, roundId) }
}

async function requireRound(tx: PlatformTx, roundId: number) {
  const found = await findRound(tx, roundId)
  if (found === null) throw new FinanceRefusal(`Голосования #${roundId} нет.`)
  return found
}

/** Refuse an act on a vote that is over: cancelled, or with every article closed. */
export function assertOpen({ open, state }: ProposalResult, refused: string): void {
  if (open) return
  if (state === 'withdrawn' || state === 'partly_accepted') {
    throw new FinanceRefusal(`${refused}: голосование отменено (EARS-1021).`)
  }
  throw new FinanceRefusal(
    `${refused}: у голосования уже есть итог по каждой статье (EARS-1020, EARS-1029).`,
  )
}

async function findRound(tx: PlatformTx, roundId: number) {
  const [found] = await tx
    .select({ round: financeBudgetRound, proposal: financeBudgetProposal })
    .from(financeBudgetRound)
    .innerJoin(financeBudgetProposal, eq(financeBudgetProposal.id, financeBudgetRound.proposalId))
    .where(eq(financeBudgetRound.id, roundId))
  return found ?? null
}

function resultOf(budget: BudgetResult, roundId: number): ProposalResult {
  const result = budget.proposals.find((proposal) => proposal.roundId === roundId)
  if (result === undefined) throw new Error(`Round #${roundId} has not opened yet by this clock.`)
  return result
}

// ── the view ─────────────────────────────────────────────────────────────────

/**
 * The vote at the moment and inside the transaction of the caller. `reader` is whoever the
 * words are for: they are addressed about their own acts.
 */
export async function viewOfRound(
  tx: PlatformTx,
  roundId: number,
  now: Date,
  reader: Reader = NOBODY,
): Promise<BudgetRoundView> {
  const found = await findRound(tx, roundId)
  if (found === null) throw new Error(`Round #${roundId} was written and cannot be read.`)
  const { round, proposal } = found
  const [{ budget, project }] = await tx
    .select({ budget: financeBudget, project: financeProject })
    .from(financeBudget)
    .innerJoin(financeProject, eq(financeProject.id, round.projectId!))
    .where(eq(financeBudget.id, proposal.budgetId!))
  const result = resultOf(await evaluateStored(tx, budget.id, now), round.id)

  const voters = await tx
    .select()
    .from(financeBudgetVoter)
    .where(eq(financeBudgetVoter.proposalId, proposal.id))
    .orderBy(asc(financeBudgetVoter.id))
  const lines = await tx
    .select()
    .from(financeBudgetLine)
    .where(eq(financeBudgetLine.roundId, round.id))
    .orderBy(asc(financeBudgetLine.id))
  const votes = await readVotes(tx, round.id)
  const { name, left } = await membersOf(tx, [
    proposal.authorMemberId,
    budget.authorMemberId!,
    ...voters.map((voter) => voter.memberId),
    ...votes.flatMap(({ replies }) => replies.map((reply) => reply.authorMemberId)),
    ...lines.flatMap(({ createdBy }) => (createdBy === null ? [] : [createdBy])),
  ])
  const memberOf = new Map(voters.map((voter) => [voter.id, voter.memberId]))

  const { memberId: readerId } = reader
  const waiters = voters.map(({ id, memberId }) => ({
    voterId: id,
    memberId,
    name: name(memberId),
    left: left(memberId),
  }))
  const lineAt = new Map(lines.map((line) => [line.id, line]))
  const waits = whatWaits(
    {
      now,
      author: { memberId: budget.authorMemberId!, left: left(budget.authorMemberId!) },
      voters: waiters,
      items: result.items.map((item) => {
        const { articleName, changeReason } = lineAt.get(item.lineId!)!
        return {
          ...item,
          lineId: item.lineId!,
          articleName: articleName!,
          newAmount: changeReason !== null,
        }
      }),
      votedAt: new Map(votes.map(({ vote }) => [vote.id, vote.votedAt])),
      repliedBy: new Map(
        votes.map(({ vote, replies }) => [vote.id, replies.map((reply) => reply.authorMemberId)]),
      ),
    },
    reader,
  )

  const authorReads = readerId !== null && budget.authorMemberId === readerId
  const objectionOf = ({ status, reconsiderUntil, voterId }: StandingObjection) => {
    const memberId = memberOf.get(voterId)!
    return {
      status,
      reconsiderUntil,
      objector: markedName({ name: name(memberId), left: left(memberId) }),
      byReader: memberId === readerId,
    }
  }

  const voteViews = ({
    lineId,
    answers,
    standing,
  }: Pick<ItemResult, 'lineId' | 'answers' | 'standing'>): BudgetVoteView[] =>
    votes
      .filter(({ vote }) => vote.lineId === lineId)
      .map(({ vote, replies, lifting }) => {
        const memberId = memberOf.get(vote.voterId)!
        const objection = standing.find((one) => one.voteId === vote.id)
        return {
          id: vote.id,
          memberId,
          name: name(memberId),
          left: left(memberId),
          answer: vote.answer,
          comment: vote.comment,
          votedAt: vote.votedAt,
          current: answers.some(({ voteId }) => voteId === vote.id),
          objection:
            objection === undefined
              ? null
              : {
                  status: objection.status,
                  reconsiderUntil: objection.reconsiderUntil,
                  next: objectionStep(objectionOf(objection), authorReads),
                },
          replies: replies.map(({ id, authorMemberId, body, repliedAt }) => ({
            id,
            author: { id: authorMemberId, name: name(authorMemberId) },
            body,
            repliedAt,
          })),
          lifting,
        }
      })

  // The row of a changed amount is written once, by whoever changed it.
  const changedBy = ({ changeReason, createdBy }: FinanceBudgetLineRow) =>
    changeReason === null || createdBy === null ? null : name(createdBy)

  const earlierOf = (line: FinanceBudgetLineRow): EarlierAmount[] =>
    lines
      .filter(({ id, categoryId }) => categoryId === line.categoryId && id < line.id)
      .map((before) => {
        const last = new Map(
          votes
            .filter(({ vote }) => vote.lineId === before.id)
            .map(({ vote }) => [
              vote.voterId,
              { voterId: vote.voterId, voteId: vote.id, answer: vote.answer },
            ]),
        )
        return {
          lineId: before.id,
          version: before.versionNumber ?? round.versionNumber,
          amount: before.amount,
          putAt: before.putAt ?? round.openedAt,
          termEndsAt: moscowDayEnd(before.termEndsOn ?? round.deadlineOn),
          changeReason: before.changeReason,
          changedBy: changedBy(before),
          votes: voteViews({ lineId: before.id, answers: [...last.values()], standing: [] }),
        }
      })

  const withdrawn = result.withdrawnAt !== null
  const reasonOf = (item: ItemResult) =>
    itemReason({
      ...item,
      votes: votes.map(({ vote }) => vote).filter(({ lineId }) => lineId === item.lineId),
      standing: item.standing.map(objectionOf),
      authorReads,
      withdrawn,
      termRuns: waits.items.get(item.lineId!)?.term != null,
    })

  return {
    id: round.id,
    budgetId: budget.id,
    openedVersion: round.versionNumber,
    version: latestVersion(round, result),
    state: result.state,
    open: result.open,
    openedAt: round.openedAt,
    deadlineOn: round.deadlineOn,
    usualTermEndsAt: result.usualTermEndsAt!,
    overAt: result.overAt,
    withdrawnAt: result.withdrawnAt,
    withdrawnBy: withdrawn ? await cancelledBy(tx, round) : null,
    project: { id: project.id, name: project.name, isFund: project.isFund },
    startsOn: round.startsOn!,
    endsOn: round.endsOn!,
    currency: budget.currency,
    author: { id: proposal.authorMemberId, name: name(proposal.authorMemberId) },
    settings: keptSettings(proposal),
    voters: voters.map(({ memberId, roles }) => ({
      memberId,
      name: name(memberId),
      left: left(memberId),
      roles,
    })),
    needed: votesNeeded(voters.length),
    money: moneyOf(proposal.totalAmount, result),
    items: result.items.map((item) => {
      const { key: _key, standing: _standing, answers: _answers, ...counts } = item
      const line = lines.find(({ id }) => id === item.lineId)!
      const earlier = earlierOf(line)
      return {
        ...counts,
        lineId: line.id,
        categoryId: line.categoryId,
        articleName: line.articleName!,
        amount: line.amount,
        note: line.note,
        putAt: line.putAt ?? round.openedAt,
        changeReason: line.changeReason,
        changedBy: changedBy(line),
        amountBefore: line.amountBefore,
        reason: reasonOf(item),
        waiting: waits.items.get(line.id) ?? null,
        votes: voteViews(item),
        earlier,
        earlierObjections: earlier.flatMap(stoodAgainst),
      }
    }),
    tooFew: tooFewWords(
      [...waits.items].map(([lineId, wait]) => ({
        articleName: lineAt.get(lineId)!.articleName!,
        wait,
      })),
    ),
    turns: waits.turns,
  }
}

/** The objections that nobody had replaced or lifted when the amount was changed. */
const stoodAgainst = ({ amount, votes }: EarlierAmount): EarlierObjection[] =>
  votes
    .filter(({ current, answer, lifting }) => current && answer === 'objection' && lifting === null)
    .map(({ id, memberId, name, left, comment, votedAt, replies }) => ({
      voteId: id,
      memberId,
      name,
      left,
      comment,
      votedAt,
      replies,
      amount,
    }))

/** The number of the last version put to this vote. */
export const latestVersion = (round: FinanceBudgetRoundRow, { items }: ProposalResult): number =>
  Math.max(round.versionNumber, ...items.map(({ version }) => version))

/** The answers of a vote in the order they were given, each with what was said to it. */
async function readVotes(tx: PlatformTx, roundId: number) {
  const votes = await tx
    .select()
    .from(financeBudgetVote)
    .where(eq(financeBudgetVote.roundId, roundId))
    .orderBy(asc(financeBudgetVote.id))
  const ids = votes.map((vote) => vote.id)
  const replies = await tx
    .select()
    .from(financeBudgetReply)
    .where(inArray(financeBudgetReply.voteId, ids))
    .orderBy(asc(financeBudgetReply.id))
  const reactions = await tx
    .select()
    .from(financeBudgetReaction)
    .where(
      and(
        inArray(financeBudgetReaction.voteId, ids),
        // `reply_rejected` is of the earlier rules and is shown nowhere any more (#791).
        eq(financeBudgetReaction.kind, 'objection_withdrawn'),
      ),
    )
    .orderBy(asc(financeBudgetReaction.id))
  return votes.map((vote) => {
    const lifted = reactions.find((reaction) => reaction.voteId === vote.id)
    return {
      vote,
      replies: replies.filter((reply) => reply.voteId === vote.id),
      lifting: lifted === undefined ? null : { id: lifted.id, liftedAt: lifted.reactedAt },
    }
  })
}

async function membersOf(tx: PlatformTx, ids: number[]) {
  const members = await getMembersByIds([...new Set(ids)], { db: tx })
  const known = new Map(members.map((member) => [member.id, member]))
  return {
    name: (id: number): string => known.get(id)!.name,
    /** Not an active member any more (EARS-1023). */
    left: (id: number): boolean => known.get(id)!.status !== 'active',
  }
}

/**
 * The row keeps when the vote was cancelled and not by whom; the edit audit is the record of
 * that, read here for display only (spec 201 EARS-23). It has no table object on purpose,
 * hence the raw query. Every member reads this, so whoever the registry does not know stays
 * without a name: their address is not shown in its place.
 */
async function cancelledBy(tx: PlatformTx, round: FinanceBudgetRoundRow): Promise<string | null> {
  const { rows } = await tx.execute<{ name: string | null }>(sql`
    select member.name
    from core.audit_event event
    left join core.member member on member.email = event.actor_email
    where event.table_name = 'finance_budget_round'
      and event.event_type = 'data.finance_budget_round.update'
      and event.pk = jsonb_build_object('id', ${round.id}::int)
      and event.created_at >= ${round.createdAt.toISOString()}::timestamptz
      and event.diff -> 'withdrawn_at' ->> 'new' is not null
    order by event.id
    limit 1`)
  return rows[0]?.name ?? null
}

/** The settings the proposal took when its vote opened (EARS-1048). */
export function keptSettings(proposal: FinanceBudgetProposalRow): ApprovalSettings {
  const { votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters } = proposal
  if (
    votingDays === null ||
    minVotingDays === null ||
    maxVotingDays === null ||
    reactionDays === null ||
    minVoters === null
  ) {
    throw new Error(`Proposal #${proposal.id} was opened without its settings.`)
  }
  return { votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters }
}
