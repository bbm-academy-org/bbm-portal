/**
 * What is already spent and promised on the articles of a budget — spec 746 EARS-1012
 * (issues #767 and #769).
 *
 * The figures are the budget dashboard's own reading, cut by article
 * (`../budget/reading`); the warnings they lead to are in `./warnings`.
 */
import { and, asc, eq, inArray, ne } from 'drizzle-orm'

import { financeBudget } from '@/lib/platform/db/schema/finance/finance-budget'
import { financeCategory } from '@/lib/platform/db/schema/finance/finance-category'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { platformReadTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { getLiveBudget } from '../budget/budgets'
import { articleMoneyOf, type ArticleMoney } from '../budget/reading'
import { assertVotedBudgetReadAccess, type FinanceActor } from '../core/actor'
import { moscowDayOf } from './result'
import { evaluateStored, readVotedBudget, type VotedBudgetView } from './views'

export type BudgetSpending = {
  /** The articles of the budget and any other one with money on it, by name. */
  articles: ({ categoryId: number; articleName: string } & ArticleMoney)[]
  /** Money whose purpose names no article. It is not «Резерв», which has no spending. */
  withoutArticle: ArticleMoney
  /** What the total is compared with; null while no overall limit is in force. */
  overallRest: bigint | null
}

/** Null when no budget of this kind has the id. */
export async function getBudgetSpending(
  actor: FinanceActor,
  budgetId: number,
): Promise<BudgetSpending | null> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const now = new Date()
    const budget = await readVotedBudget(tx, budgetId, now)
    if (budget === null) return null
    return spendingOf(tx, actor, budget, budget.draft?.lines ?? [], now)
  })
}

/** The same inside the caller's transaction and at their moment, on the lines they show. */
export async function spendingOf(
  tx: PlatformTx,
  actor: FinanceActor,
  budget: VotedBudgetView,
  lines: readonly { categoryId: number | null }[],
  now: Date,
): Promise<BudgetSpending> {
  const isArticle = (id: number | null): id is number => id !== null
  const money = await articleMoneyOf(
    {
      currency: budget.currency,
      startsOn: budget.startsOn,
      endsOn: budget.endsOn,
      projectId: budget.project.isFund ? null : budget.project.id,
      articles: lines.map((line) => line.categoryId).filter(isArticle),
    },
    { db: tx, today: moscowDayOf(now) },
  )
  const articles = await tx
    .select({ categoryId: financeCategory.id, articleName: financeCategory.name })
    .from(financeCategory)
    .where(inArray(financeCategory.id, [...money.keys()].filter(isArticle)))
    .orderBy(asc(financeCategory.name), asc(financeCategory.id))
  const limit = await getLiveBudget(actor, { db: tx })
  const carved = budget.project.isFund ? 0n : await votedElsewhere(tx, budget.id, now)
  return {
    articles: articles.map((article) => ({ ...article, ...money.get(article.categoryId)! })),
    withoutArticle: money.get(null)!,
    overallRest: limit === null ? null : limit.limitAmount - carved,
  }
}

/**
 * The voted limits of the other project budgets: until #706 builds the carving, that is
 * what is taken off the overall limit. A budget of BBM as a whole is a plan inside the
 * limit and never carves it (EARS-1052).
 */
async function votedElsewhere(tx: PlatformTx, budgetId: number, now: Date): Promise<bigint> {
  const others = await tx
    .select({ id: financeBudget.id })
    .from(financeBudget)
    .innerJoin(financeProject, eq(financeProject.id, financeBudget.projectId))
    .where(
      and(
        eq(financeBudget.mode, 'voted'),
        eq(financeProject.isFund, false),
        ne(financeBudget.id, budgetId),
      ),
    )
  let held = 0n
  for (const { id } of others) held += (await evaluateStored(tx, id, now)).limit ?? 0n
  return held
}
