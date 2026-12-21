/**
 * The stored rows of a voted budget as the facts `./result` computes from —
 * spec 746 EARS-1031 (issue #765).
 *
 * It only reads and renames: no rule of the vote is applied here. Pass the
 * caller's transaction in `db`, so a writer asks about the rows it holds locked;
 * without one the facts are read from one snapshot. The type refuses a plain
 * connection: its queries would see different moments, and a vote read without
 * its line would drop out of the count.
 */
import { asc, eq, inArray } from 'drizzle-orm'

import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetReaction,
  financeBudgetReply,
  financeBudgetRound,
  financeBudgetVote,
  financeBudgetVoter,
  type FinanceBudgetProposalRow,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import {
  RESERVE_LINE,
  WHOLE_PROPOSAL,
  type BudgetFacts,
  type ItemFacts,
  type ProposalFacts,
  type RoundFacts,
  type VoteFacts,
} from './result'
import { DEFAULT_APPROVAL_SETTINGS } from './settings'

/** The key of a line among the items of its round. */
export function lineKey(categoryId: number | null): string {
  return categoryId === null ? RESERVE_LINE : String(categoryId)
}

/** The facts of one voted budget; null when there is none with this id, a direct limit included. */
export async function loadBudgetFacts(
  budgetId: number,
  options: { db?: PlatformTx } = {},
): Promise<BudgetFacts | null> {
  return options.db === undefined
    ? platformReadTransaction((tx) => readBudgetFacts(tx, budgetId))
    : readBudgetFacts(options.db, budgetId)
}

async function readBudgetFacts(db: PlatformTx, budgetId: number): Promise<BudgetFacts | null> {
  const [budget] = await db.select().from(financeBudget).where(eq(financeBudget.id, budgetId))
  if (budget === undefined || budget.mode !== 'voted') return null
  if (budget.endsOn === null) throw new Error(`Voted budget #${budgetId} has no last day.`)

  const proposals = await db
    .select()
    .from(financeBudgetProposal)
    .where(eq(financeBudgetProposal.budgetId, budgetId))
    .orderBy(asc(financeBudgetProposal.id))
  return {
    lastDay: budget.endsOn,
    closedOn: budget.closedOn,
    proposals: await readProposals(db, proposals, budget.endsOn),
  }
}

async function readProposals(
  db: PlatformTx,
  proposals: readonly FinanceBudgetProposalRow[],
  budgetLastDay: string,
): Promise<ProposalFacts[]> {
  const proposalIds = proposals.map(({ id }) => id)
  const voters = await db
    .select({ id: financeBudgetVoter.id, proposalId: financeBudgetVoter.proposalId })
    .from(financeBudgetVoter)
    .where(inArray(financeBudgetVoter.proposalId, proposalIds))
    .orderBy(asc(financeBudgetVoter.id))
  const rounds = await db
    .select()
    .from(financeBudgetRound)
    .where(inArray(financeBudgetRound.proposalId, proposalIds))
    .orderBy(asc(financeBudgetRound.roundNumber))
  const roundIds = rounds.map(({ id }) => id)
  // A line without a round is still a draft, and nobody votes on it.
  const lines = await db
    .select()
    .from(financeBudgetLine)
    .where(inArray(financeBudgetLine.roundId, roundIds))
    .orderBy(asc(financeBudgetLine.id))
  const votes = await db
    .select()
    .from(financeBudgetVote)
    .where(inArray(financeBudgetVote.roundId, roundIds))
    .orderBy(asc(financeBudgetVote.id))
  const voteIds = votes.map(({ id }) => id)
  const replies = await db
    .select()
    .from(financeBudgetReply)
    .where(inArray(financeBudgetReply.voteId, voteIds))
    .orderBy(asc(financeBudgetReply.id))
  const reactions = await db
    .select()
    .from(financeBudgetReaction)
    .where(inArray(financeBudgetReaction.voteId, voteIds))
    .orderBy(asc(financeBudgetReaction.id))

  const lineKeys = new Map(lines.map((line) => [line.id, lineKey(line.categoryId)]))
  const voteFacts = (vote: (typeof votes)[number]): VoteFacts => ({
    id: vote.id,
    voterId: vote.voterId,
    item: vote.lineId === null ? WHOLE_PROPOSAL : lineKeys.get(vote.lineId)!,
    answer: vote.answer,
    votedAt: vote.votedAt,
    replies: replies
      .filter((reply) => reply.voteId === vote.id)
      .map(({ id, repliedAt }) => ({ id, repliedAt })),
    reactions: reactions
      .filter((reaction) => reaction.voteId === vote.id)
      .map(({ id, kind, reactedAt }) => ({ id, kind, reactedAt })),
  })

  return proposals.map((proposal) => {
    const own = rounds.filter((round) => round.proposalId === proposal.id)
    const itemsOf = (roundId: number): ItemFacts[] =>
      proposal.kind === 'initial'
        ? lines
            .filter((line) => line.roundId === roundId)
            .map((line) => ({ key: lineKey(line.categoryId), amount: line.amount }))
        : [{ key: WHOLE_PROPOSAL, amount: null }]
    return {
      kind: proposal.kind,
      total: proposal.totalAmount,
      // The period as it was voted: a later correction of the budget's own period
      // must not reopen a proposal that is over (EARS-1016).
      lastDay: own[0]?.endsOn ?? budgetLastDay,
      settings: settingsOf(proposal, own.length > 0),
      voterIds: voters.filter((voter) => voter.proposalId === proposal.id).map(({ id }) => id),
      rounds: own.map((round): RoundFacts => ({
        id: round.id,
        number: round.roundNumber === 1 ? 1 : 2,
        openedAt: round.openedAt,
        deadlineOn: round.deadlineOn,
        withdrawnAt: round.withdrawnAt,
        givenUpAt: round.givenUpAt,
        items: itemsOf(round.id),
        votes: votes.filter((vote) => vote.roundId === round.id).map(voteFacts),
      })),
    }
  })
}

/** The proposal's own copy (EARS-1048). A draft has none yet, and no rule reads it there. */
function settingsOf(proposal: FinanceBudgetProposalRow, opened: boolean) {
  const { replyDays, reactionDays } = proposal
  if (replyDays !== null && reactionDays !== null) return { replyDays, reactionDays }
  if (opened) throw new Error(`Proposal #${proposal.id} was opened without its settings.`)
  return DEFAULT_APPROVAL_SETTINGS
}
