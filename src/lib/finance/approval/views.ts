/**
 * Reading the budgets approved by vote — spec 746 EARS-1005, 1044 (issue #766).
 *
 * Every signed-in member reads every budget and its draft. The state and the limit
 * come from `./result`, computed at the moment of the read; nothing here decides
 * them again. The overall limit is not a budget of this kind (`../budget/budgets`).
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm'

import { getMembersByIds } from '@/lib/member'
import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetRound,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { financeCategory } from '@/lib/platform/db/schema/finance/finance-category'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, type FinanceActor } from '../core/actor'
import { loadBudgetFacts } from './facts'
import { cancelledVoteOf, evaluateBudget, type BudgetResult } from './result'

export type BudgetDraftLine = {
  /** Null: «Резерв», which names no article (EARS-1008). */
  categoryId: number | null
  articleName: string | null
  /** Archived since the line was saved: the next save has to leave it out. */
  archived: boolean
  /** Minor units of the budget's currency. */
  amount: bigint
  note: string | null
}

export type BudgetDraftView = {
  /** Wherever a draft is shown it says so (EARS-1044). */
  state: 'draft'
  /** What a save sends back, so that a newer draft is never overwritten (EARS-1011). */
  version: string
  total: bigint
  /** «Не распределено». */
  undistributed: bigint
  lines: BudgetDraftLine[]
}

export type VotedBudgetView = {
  id: number
  name: string
  /** The root row is BBM as a whole. */
  project: { id: number; name: string; isFund: boolean }
  /** First and last day, Moscow calendar days. */
  startsOn: string
  endsOn: string
  currency: string
  author: { id: number; name: string }
  state: BudgetResult['state']
  /** The sum in force; null until something is. */
  limit: bigint | null
  /** Null once the lines were put to the vote. */
  draft: BudgetDraftView | null
}

export type VotedBudgetSummary = Omit<VotedBudgetView, 'draft'> & {
  /**
   * «Не распределено» as the board of the vote has it (EARS-1035). Null for a budget not put to
   * the vote yet, whose draft has its own, and after a vote cancelled with nothing in force:
   * that money goes back to the lines of a new proposal.
   */
  undistributed: bigint | null
  /** When the vote its board shows was cancelled; null where it was not. */
  voteWithdrawnAt: Date | null
  draft: Omit<BudgetDraftView, 'lines' | 'version'> | null
}

/** One budget with its draft; null when no budget of this kind has the id. */
export async function getVotedBudget(
  actor: FinanceActor,
  id: number,
): Promise<VotedBudgetView | null> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction((tx) => readVotedBudget(tx, id, new Date()))
}

/** Every budget, the latest period first. */
export async function listVotedBudgets(actor: FinanceActor): Promise<VotedBudgetSummary[]> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const views = await readViews(tx, new Date())
    return views.map(({ view: { draft, ...budget }, result: { money, proposals } }) => ({
      ...budget,
      undistributed:
        money === null || proposals.at(-1)?.state === 'withdrawn' ? null : money.undistributed,
      voteWithdrawnAt: cancelledVoteOf(proposals),
      draft:
        draft === null
          ? null
          : { state: draft.state, total: draft.total, undistributed: draft.undistributed },
    }))
  })
}

/** The same view inside the caller's transaction and at their moment. */
export async function readVotedBudget(
  tx: PlatformTx,
  id: number,
  now: Date,
): Promise<VotedBudgetView | null> {
  const [read] = await readViews(tx, now, id)
  return read?.view ?? null
}

async function readViews(
  tx: PlatformTx,
  now: Date,
  id?: number,
): Promise<{ view: VotedBudgetView; result: BudgetResult }[]> {
  const rows = await tx
    .select({ budget: financeBudget, project: financeProject })
    .from(financeBudget)
    .innerJoin(financeProject, eq(financeProject.id, financeBudget.projectId))
    .where(
      and(eq(financeBudget.mode, 'voted'), id === undefined ? undefined : eq(financeBudget.id, id)),
    )
    .orderBy(desc(financeBudget.startsOn), desc(financeBudget.id))
  const authorIds = rows.map(({ budget }) => budget.authorMemberId!)
  const authors = new Map(
    (await getMembersByIds([...new Set(authorIds)], { db: tx })).map(({ id, name }) => [
      id,
      { id, name },
    ]),
  )
  const views: { view: VotedBudgetView; result: BudgetResult }[] = []
  for (const { budget, project } of rows) {
    const result = await evaluateStored(tx, budget.id, now)
    const view: VotedBudgetView = {
      id: budget.id,
      name: budget.name,
      project: { id: project.id, name: project.name, isFund: project.isFund },
      startsOn: budget.startsOn,
      endsOn: budget.endsOn!,
      currency: budget.currency,
      author: authors.get(budget.authorMemberId!)!,
      state: result.state,
      limit: result.limit,
      draft: await readDraft(tx, budget.id),
    }
    views.push({ view, result })
  }
  return views
}

/** What the votes of a stored budget give at `now` (EARS-1031). */
export async function evaluateStored(
  tx: PlatformTx,
  budgetId: number,
  now: Date,
): Promise<BudgetResult> {
  const facts = await loadBudgetFacts(budgetId, { db: tx })
  if (facts === null) throw new Error(`Budget #${budgetId} is not approved by vote.`)
  return evaluateBudget(facts, now)
}

export type DraftProposal = { id: number; total: bigint; version: string }

/**
 * The initial proposal of a budget that has opened no round yet.
 *
 * Its version is the moment of the row's last write, which every save makes; as
 * digits of SQL, because a JavaScript date would drop the microseconds.
 */
export async function findDraftProposal(
  tx: PlatformTx,
  budgetId: number,
): Promise<DraftProposal | null> {
  const [latest] = await tx
    .select({
      id: financeBudgetProposal.id,
      total: financeBudgetProposal.totalAmount,
      version: sql<string>`(extract(epoch from ${financeBudgetProposal.updatedAt}) * 1000000)::bigint::text`,
    })
    .from(financeBudgetProposal)
    .where(
      and(eq(financeBudgetProposal.budgetId, budgetId), eq(financeBudgetProposal.kind, 'initial')),
    )
    .orderBy(desc(financeBudgetProposal.id))
    .limit(1)
  if (latest === undefined) return null
  const opened = await tx.$count(financeBudgetRound, eq(financeBudgetRound.proposalId, latest.id))
  return opened === 0 ? { ...latest, total: latest.total! } : null
}

async function readDraft(tx: PlatformTx, budgetId: number): Promise<BudgetDraftView | null> {
  const proposal = await findDraftProposal(tx, budgetId)
  if (proposal === null) return null
  const rows = await tx
    .select({ line: financeBudgetLine, category: financeCategory })
    .from(financeBudgetLine)
    .leftJoin(financeCategory, eq(financeCategory.id, financeBudgetLine.categoryId))
    .where(eq(financeBudgetLine.proposalId, proposal.id))
    .orderBy(asc(financeBudgetLine.id))
  return {
    state: 'draft',
    version: proposal.version,
    total: proposal.total,
    undistributed: rows.reduce((rest, { line }) => rest - line.amount, proposal.total),
    lines: rows.map(({ line, category }) => ({
      categoryId: line.categoryId,
      articleName: category?.name ?? null,
      archived: category !== null && category.retiredAt !== null,
      amount: line.amount,
      note: line.note,
    })),
  }
}
