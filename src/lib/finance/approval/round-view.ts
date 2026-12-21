/**
 * One round as people see it: the frozen version, the voter list, every answer by
 * name with its replies, and what the votes give at the moment of the read — spec 746
 * EARS-1016, 1020, 1041, 1044, 1048 (issues #768 and #769).
 *
 * The counts, the stage, the answer that counts and the state of an objection come from
 * `./result`, and why an item stands as it does from `./words`; nothing here decides them
 * again.
 */
import { asc, desc, eq, inArray, sql } from 'drizzle-orm'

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
  type FinanceBudgetProposalRow,
  type FinanceBudgetRoundRow,
  type FinanceReactionKind,
  type FinanceVoteAnswer,
  type FinanceVoterRole,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, type FinanceActor } from '../core/actor'
import { FinanceRefusal } from '../core/errors'
import { lineKey } from './facts'
import { assertNotClosed, lockBudget, momentOf } from './locks'
import {
  awaitedBy,
  votesNeeded,
  type BudgetResult,
  type ItemResult,
  type RoundResult,
  type StandingObjection,
} from './result'
import type { ApprovalSettings } from './settings'
import { evaluateStored } from './views'
import { itemReason, objectionStep } from './words'

type Named = { id: number; name: string }

export type BudgetVoteView = {
  id: number
  memberId: number
  name: string
  answer: FinanceVoteAnswer
  /** The wish, or the reason of the objection. */
  comment: string | null
  votedAt: Date
  /** The last answer of this voter to this item, the one that counts (EARS-1020). */
  current: boolean
  /** Where the objection stands; null for another answer and for one replaced or lifted. */
  objection:
    | (Omit<StandingObjection, 'voteId'> & {
        /** Whose word decides about it now; null when nobody's does. */
        awaits: ReturnType<typeof awaitedBy>
        /** What they may do and until when, said to this reader. */
        next: string | null
      })
    | null
  replies: { id: number; author: Named; body: string; repliedAt: Date }[]
  /** «Снимаю возражение» and «Ответ не снимает возражение». */
  reactions: { id: number; kind: FinanceReactionKind; replyId: number | null; reactedAt: Date }[]
}

export type BudgetRoundItem = Omit<ItemResult, 'key' | 'standing' | 'answers' | 'amount'> & {
  lineId: number
  /** Null: «Резерв». */
  categoryId: number | null
  /** As it read when the round opened. */
  articleName: string
  amount: bigint
  note: string | null
  /** Why it was or was not accepted or, while the round runs, what it waits for (EARS-1031). */
  reason: string
  /** Every answer ever given here, in order, the replaced ones too. */
  votes: BudgetVoteView[]
}

export type BudgetRoundView = {
  id: number
  budgetId: number
  number: 1 | 2
  /** The number of the budget's version it votes on. */
  version: number
  stage: RoundResult['stage']
  openedAt: Date
  /** The round runs to the end of this Moscow day. */
  deadlineOn: string
  /** Every time it was moved later; `by` is null when the registry has no such member. */
  deadlineMoves: { from: string; to: string; movedAt: Date; by: string | null }[]
  finishedAt: Date | null
  finishedBy: RoundResult['finishedBy']
  latestResultAt: RoundResult['latestResultAt']
  withdrawnAt: Date | null
  /** Null also when the registry has no such member. */
  withdrawnBy: string | null
  project: { id: number; name: string; isFund: boolean }
  startsOn: string
  endsOn: string
  currency: string
  /** Whoever put the proposal forward; the budget may have another author since. */
  author: Named
  /** The proposal's own settings (EARS-1048). */
  settings: ApprovalSettings
  /** The list taken at the opening, with the roles of that day (EARS-1041). */
  voters: { memberId: number; name: string; roles: FinanceVoterRole[] }[]
  /** The yes votes an item needs. */
  needed: number
  items: BudgetRoundItem[]
}

/** The latest round of a budget; null while it has opened none. */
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

// ── a round and the moment it is asked about ─────────────────────────────────

export type RoundAtMoment = {
  budget: FinanceBudgetRow
  proposal: FinanceBudgetProposalRow
  round: FinanceBudgetRoundRow
  /** For an act: taken after the lock, and what is written carries it. */
  now: Date
  result: RoundResult
}

/** Lock the budget of a round, and only then ask what the round has come to. */
export async function lockRound(tx: PlatformTx, roundId: number): Promise<RoundAtMoment> {
  const found = await requireRound(tx, roundId)
  const budget = await lockBudget(tx, found.proposal.budgetId!)
  const { now, result } = await momentOf(tx, budget)
  // Read again: its deadline may have been moved while the lock was waited for.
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

/** Refuse an act on a round that was withdrawn or already has its result (EARS-1021, 1029). */
export function assertRunning({ stage }: RoundResult, refused: string): void {
  if (stage === 'withdrawn') {
    throw new FinanceRefusal(`${refused}: голосование отозвал автор бюджета (EARS-1021).`)
  }
  if (stage === 'finished') {
    throw new FinanceRefusal(`${refused}: у голосования уже есть итог (EARS-1020, EARS-1029).`)
  }
}

async function findRound(tx: PlatformTx, roundId: number) {
  const [found] = await tx
    .select({ round: financeBudgetRound, proposal: financeBudgetProposal })
    .from(financeBudgetRound)
    .innerJoin(financeBudgetProposal, eq(financeBudgetProposal.id, financeBudgetRound.proposalId))
    .where(eq(financeBudgetRound.id, roundId))
  return found ?? null
}

function resultOf(budget: BudgetResult, roundId: number): RoundResult {
  const result = budget.proposals
    .flatMap((proposal) => proposal.rounds)
    .find((round) => round.id === roundId)
  if (result === undefined) throw new Error(`Round #${roundId} has not opened yet by this clock.`)
  return result
}

// ── the view ─────────────────────────────────────────────────────────────────

/**
 * The round at the moment and inside the transaction of the caller. `readerId` is the member
 * the words are for: they are addressed about their own acts.
 */
export async function viewOfRound(
  tx: PlatformTx,
  roundId: number,
  now: Date,
  readerId: number | null = null,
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
  const name = await namesOf(tx, [
    proposal.authorMemberId,
    ...voters.map((voter) => voter.memberId),
    ...votes.flatMap(({ replies }) => replies.map((reply) => reply.authorMemberId)),
  ])
  const memberOf = new Map(voters.map((voter) => [voter.id, voter.memberId]))

  const authorReads = readerId !== null && budget.authorMemberId === readerId
  const objectionOf = (objection: StandingObjection) => {
    const { vote, replies, reactions } = votes.find((one) => one.vote.id === objection.voteId)!
    const memberId = memberOf.get(vote.voterId)!
    // A rejection outlives new words, so the reply it is about may stand under the words before.
    const lastReply = votes
      .filter((one) => one.vote.lineId === vote.lineId && one.vote.voterId === vote.voterId)
      .flatMap((one) => one.replies)
      .at(-1)
    return {
      ...objection,
      objector: name(memberId),
      byReader: memberId === readerId,
      replyByReader: lastReply !== undefined && lastReply.authorMemberId === readerId,
      awaits: awaitedBy(objection, { replies, reactions }),
      replied: replies.length > 0,
    }
  }

  const voteViews = (lineId: number, { answers, standing }: ItemResult): BudgetVoteView[] => {
    const own = votes.filter(({ vote }) => vote.lineId === lineId)
    return own.map(({ vote, replies, reactions }) => {
      const memberId = memberOf.get(vote.voterId)!
      const found = standing.find((one) => one.voteId === vote.id)
      const objection = found === undefined ? null : objectionOf(found)
      return {
        id: vote.id,
        memberId,
        name: name(memberId),
        answer: vote.answer,
        comment: vote.comment,
        votedAt: vote.votedAt,
        current: answers.some(({ voteId }) => voteId === vote.id),
        objection:
          objection === null
            ? null
            : {
                status: objection.status,
                rejectUntil: objection.rejectUntil,
                replyUntil: objection.replyUntil,
                awaits: objection.awaits,
                next: objectionStep(objection, authorReads),
              },
        replies: replies.map(({ id, authorMemberId, body, repliedAt }) => ({
          id,
          author: { id: authorMemberId, name: name(authorMemberId) },
          body,
          repliedAt,
        })),
        reactions: reactions.map(({ id, kind, replyId, reactedAt }) => ({
          id,
          kind,
          replyId,
          reactedAt,
        })),
      }
    })
  }

  const { deadlineMoves, withdrawnBy } = await readAuthorActs(tx, round)
  const reasonOf = (item: ItemResult) =>
    itemReason({ ...item, standing: item.standing.map(objectionOf), authorReads }, result.stage)

  return {
    id: round.id,
    budgetId: budget.id,
    number: result.number,
    version: round.versionNumber,
    stage: result.stage,
    openedAt: round.openedAt,
    deadlineOn: round.deadlineOn,
    deadlineMoves,
    finishedAt: result.finishedAt,
    finishedBy: result.finishedBy,
    latestResultAt: result.latestResultAt,
    withdrawnAt: round.withdrawnAt,
    withdrawnBy,
    project: { id: project.id, name: project.name, isFund: project.isFund },
    startsOn: round.startsOn!,
    endsOn: round.endsOn!,
    currency: budget.currency,
    author: { id: proposal.authorMemberId, name: name(proposal.authorMemberId) },
    settings: keptSettings(proposal),
    voters: voters.map(({ memberId, roles }) => ({ memberId, name: name(memberId), roles })),
    needed: votesNeeded(voters.length),
    items: result.items.map((item) => {
      const { key, standing: _standing, answers: _answers, ...counts } = item
      const line = lines.find((one) => lineKey(one.categoryId) === key)!
      return {
        ...counts,
        lineId: line.id,
        categoryId: line.categoryId,
        articleName: line.articleName!,
        amount: line.amount,
        note: line.note,
        reason: reasonOf(item),
        votes: voteViews(line.id, item),
      }
    }),
  }
}

/** The answers of a round in the order they were given, each with what was said to it. */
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
    .where(inArray(financeBudgetReaction.voteId, ids))
    .orderBy(asc(financeBudgetReaction.id))
  return votes.map((vote) => ({
    vote,
    replies: replies.filter((reply) => reply.voteId === vote.id),
    reactions: reactions.filter((reaction) => reaction.voteId === vote.id),
  }))
}

async function namesOf(tx: PlatformTx, ids: number[]): Promise<(id: number) => string> {
  const members = await getMembersByIds([...new Set(ids)], { db: tx })
  const names = new Map(members.map((member) => [member.id, member.name]))
  return (id) => names.get(id)!
}

/**
 * The round keeps only its deadline of today and not who withdrew it; the edit audit is
 * the record of both, read here for display only (spec 201 EARS-23). It has no table
 * object on purpose, hence the raw query. Every member reads this, so whoever the registry
 * does not know stays without a name: their address is not shown in its place.
 */
async function readAuthorActs(
  tx: PlatformTx,
  round: FinanceBudgetRoundRow,
): Promise<Pick<BudgetRoundView, 'deadlineMoves' | 'withdrawnBy'>> {
  const { rows } = await tx.execute<{
    from_day: string | null
    to_day: string | null
    withdrawn: boolean
    acted_at: string
    acted_by: string | null
  }>(sql`
    select event.diff -> 'deadline_on' ->> 'old' as from_day,
           event.diff -> 'deadline_on' ->> 'new' as to_day,
           floor(extract(epoch from event.created_at) * 1000)::bigint::text as acted_at,
           event.diff -> 'withdrawn_at' ->> 'new' is not null as withdrawn,
           member.name as acted_by
    from core.audit_event event
    left join core.member member on member.email = event.actor_email
    where event.table_name = 'finance_budget_round'
      and event.event_type = 'data.finance_budget_round.update'
      and event.pk = jsonb_build_object('id', ${round.id}::int)
      and event.created_at >= ${round.createdAt.toISOString()}::timestamptz
      and event.diff ?| array['deadline_on', 'withdrawn_at']
    order by event.id`)
  return {
    deadlineMoves: rows.flatMap(({ from_day, to_day, acted_at, acted_by }) =>
      from_day === null || to_day === null
        ? []
        : [{ from: from_day, to: to_day, movedAt: new Date(Number(acted_at)), by: acted_by }],
    ),
    withdrawnBy: rows.find(({ withdrawn }) => withdrawn)?.acted_by ?? null,
  }
}

function keptSettings(proposal: FinanceBudgetProposalRow): ApprovalSettings {
  const { votingDays, minVotingDays, replyDays, reactionDays, minVoters } = proposal
  if (
    votingDays === null ||
    minVotingDays === null ||
    replyDays === null ||
    reactionDays === null ||
    minVoters === null
  ) {
    throw new Error(`Proposal #${proposal.id} was opened without its settings.`)
  }
  return { votingDays, minVotingDays, replyDays, reactionDays, minVoters }
}
