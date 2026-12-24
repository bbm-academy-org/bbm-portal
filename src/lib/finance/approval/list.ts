/**
 * The list of the budgets approved by vote — spec 746 EARS-1045 (issues #766 and #790): their
 * money, how long an open vote has been open, whose word it waits for and what of it waits
 * for whoever reads.
 */
import { findMemberByEmail } from '@/lib/member'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, type FinanceActor } from '../core/actor'
import { readerOf } from './board'
import { cancelledVoteOf, daysBetween, moscowDayOf, type BudgetResult } from './result'
import { viewOfRound } from './round-view'
import { readViews, type BudgetDraftView, type VotedBudgetView } from './views'
import type { Reader, Turn } from './waiting'
import { tooFewLine, waitLines, type WaitLine } from './words'

/** A vote that is open now. */
export type OpenVoteSummary = {
  /** Whole Moscow days since the day it opened: 0 on that day. */
  openDays: number
  /** Whose word it waits for, in short. */
  waits: WaitLine[]
  /** That some articles cannot pass with the active voters alone, and how many (EARS-1023). */
  tooFew: string | null
  /** What of it waits for whoever reads. */
  turns: Turn[]
}

export type VotedBudgetSummary = Omit<VotedBudgetView, 'draft'> & {
  /**
   * The full sum of the budget, the same in every state: the one the draft distributes, else the
   * one put to the vote, whatever of it has passed.
   */
  total: bigint
  /** The part of it that is in force, and the part still on the vote. */
  inForce: bigint
  inVote: bigint
  /**
   * «Не распределено» as the board of the vote has it (EARS-1035). Null after a vote cancelled
   * with nothing in force: that money goes back to the lines of a new proposal.
   */
  undistributed: bigint | null
  /** When the vote its board shows was cancelled; null where it was not. */
  voteWithdrawnAt: Date | null
  /** Null while no vote is open. */
  vote: OpenVoteSummary | null
  draft: Omit<BudgetDraftView, 'lines' | 'version'> | null
}

/** Every budget, the latest period first. */
export async function listVotedBudgets(actor: FinanceActor): Promise<VotedBudgetSummary[]> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const reader = readerOf(actor, await findMemberByEmail(actor.email, { db: tx }))
    const now = new Date()
    const listed: VotedBudgetSummary[] = []
    for (const { view, result } of await readViews(tx, now)) {
      const { draft, ...budget } = view
      const { money, proposals } = result
      const undistributed =
        money === null || proposals.at(-1)?.state === 'withdrawn' ? null : money.undistributed
      listed.push({
        ...budget,
        // A budget without a draft has put its sum to a vote.
        total: draft?.total ?? money!.total,
        inForce: money?.inForce ?? 0n,
        inVote: money?.inVote ?? 0n,
        undistributed: draft?.undistributed ?? undistributed,
        voteWithdrawnAt: cancelledVoteOf(proposals),
        vote: await openVoteOf(tx, view, result, now, reader),
        draft:
          draft === null
            ? null
            : { state: draft.state, total: draft.total, undistributed: draft.undistributed },
      })
    }
    return listed
  })
}

async function openVoteOf(
  tx: PlatformTx,
  { author }: VotedBudgetView,
  { proposals }: BudgetResult,
  now: Date,
  reader: Reader,
): Promise<OpenVoteSummary | null> {
  const roundId = proposals.find(({ open }) => open)?.roundId
  if (roundId == null) return null
  const round = await viewOfRound(tx, roundId, now, reader)
  const waits = round.items.flatMap(({ waiting }) => waiting ?? [])
  return {
    openDays: daysBetween(moscowDayOf(round.openedAt), moscowDayOf(now)),
    waits: waitLines(waits, author),
    tooFew: tooFewLine(waits),
    turns: round.turns,
  }
}
