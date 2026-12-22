/**
 * The stored rows of a voted budget as the facts `./result` computes from —
 * spec 746 EARS-1031 (issues #765, #788).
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
  type FinanceBudgetLineRow,
  type FinanceBudgetProposalRow,
  type FinanceBudgetRoundRow,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import {
  RESERVE_LINE,
  WHOLE_PROPOSAL,
  type BudgetFacts,
  type ItemFacts,
  type ProposalFacts,
  type LineVersionFacts,
  type VoteFacts,
} from './result'
import { DEFAULT_APPROVAL_SETTINGS } from './settings'

/** The key of a line among the items of its vote. */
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
    .orderBy(asc(financeBudgetRound.id))
  const roundIds = rounds.map(({ id }) => id)
  // A line without a round is still a draft, and nobody votes on it. Versions in their order.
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

  const votesOf = (roundId: number, lineId: number | null): VoteFacts[] =>
    votes
      .filter((vote) => vote.roundId === roundId && vote.lineId === lineId)
      .map(({ id, voterId, answer, votedAt }) => ({
        id,
        voterId,
        answer,
        votedAt,
        replies: replies
          .filter((reply) => reply.voteId === id)
          .map((reply) => ({ id: reply.id, repliedAt: reply.repliedAt })),
        // `reply_rejected` is of the earlier rules and decides nothing any more.
        liftings: reactions
          .filter((reaction) => reaction.voteId === id && reaction.kind === 'objection_withdrawn')
          .map((reaction) => ({ id: reaction.id, liftedAt: reaction.reactedAt })),
      }))

  const itemsOf = (round: FinanceBudgetRoundRow): ItemFacts[] => {
    const versions = new Map<string, LineVersionFacts[]>()
    for (const line of lines.filter(({ roundId }) => roundId === round.id)) {
      const key = lineKey(line.categoryId)
      versions.set(key, [
        ...(versions.get(key) ?? []),
        {
          ...termsOf(line, round),
          lineId: line.id,
          amount: line.amount,
          votes: votesOf(round.id, line.id),
        },
      ])
    }
    return [...versions].map(([key, ofKey]) => ({ key, versions: ofKey }))
  }
  const wholeOf = (round: FinanceBudgetRoundRow): ItemFacts => ({
    key: WHOLE_PROPOSAL,
    versions: [
      {
        lineId: null,
        version: round.versionNumber,
        amount: null,
        putAt: round.openedAt,
        termEndsOn: round.deadlineOn,
        votes: votesOf(round.id, null),
      },
    ],
  })

  return proposals.map((proposal) => {
    const [round, second] = rounds.filter(({ proposalId }) => proposalId === proposal.id)
    if (second !== undefined) throw new Error(`Proposal #${proposal.id} has more than one vote.`)
    return {
      kind: proposal.kind,
      total: proposal.totalAmount,
      // The period as it was voted: a later correction of the budget's own period
      // must not reopen a proposal that is over (EARS-1016).
      lastDay: round?.endsOn ?? budgetLastDay,
      settings: settingsOf(proposal, round !== undefined),
      voterIds: voters.filter((voter) => voter.proposalId === proposal.id).map(({ id }) => id),
      round:
        round === undefined
          ? null
          : {
              id: round.id,
              openedAt: round.openedAt,
              withdrawnAt: round.withdrawnAt,
              items: proposal.kind === 'initial' ? itemsOf(round) : [wholeOf(round)],
            },
    }
  })
}

/**
 * The version, the moment and the term of a line. One frozen by the code before migration
 * `0025` has none of its own and was put to the vote when the vote opened (#791).
 */
function termsOf(
  line: FinanceBudgetLineRow,
  round: FinanceBudgetRoundRow,
): Pick<LineVersionFacts, 'version' | 'putAt' | 'termEndsOn'> {
  return line.versionNumber === null || line.putAt === null
    ? { version: round.versionNumber, putAt: round.openedAt, termEndsOn: round.deadlineOn }
    : { version: line.versionNumber, putAt: line.putAt, termEndsOn: line.termEndsOn }
}

/** The proposal's own copy (EARS-1048). A draft has none yet, and no rule reads it there. */
function settingsOf(proposal: FinanceBudgetProposalRow, opened: boolean) {
  const { votingDays, reactionDays } = proposal
  if (votingDays !== null && reactionDays !== null) return { votingDays, reactionDays }
  if (opened) throw new Error(`Proposal #${proposal.id} was opened without its settings.`)
  return DEFAULT_APPROVAL_SETTINGS
}
