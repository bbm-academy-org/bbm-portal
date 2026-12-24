/**
 * The locks every act on a voted budget takes, and what is asked once they are held —
 * spec 746 «Data model» (issues #766 and #768).
 *
 * The order is always the node's project row, then budgets by id, then the rest. The
 * moment of an act is taken only after the lock on its budget, and after every other lock
 * the moment decides about: whoever waited acts at the moment they got through, not at the
 * one they asked at. Saving a draft takes it before it locks the articles: nothing the
 * save checks about an article depends on the time.
 */
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm'

import { findMemberByEmail, getMemberById, type Member } from '@/lib/member'
import {
  financeBudget,
  type FinanceBudgetRow,
} from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeCategory,
  type FinanceCategoryRow,
} from '@/lib/platform/db/schema/finance/finance-category'
import {
  financeProject,
  type FinanceProjectRow,
} from '@/lib/platform/db/schema/finance/finance-project'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import type { FinanceActor } from '../core/actor'
import { FinanceAccessRefusal, financeMemberRecordRefusal, FinanceRefusal } from '../core/errors'
import type { BudgetResult } from './result'
import { evaluateStored } from './views'

/**
 * The node, locked against another budget being created there. `no key update`: it
 * excludes itself and an archiving of the project, and lets postings to it through.
 */
export async function lockNode(tx: PlatformTx, projectId: number): Promise<FinanceProjectRow> {
  const [project] = await lockNodes(tx, [projectId])
  return requireLiveNode(project, projectId)
}

/** Several nodes in the order of their ids, archived ones too: a budget may be moved off one. */
export async function lockNodes(
  tx: PlatformTx,
  projectIds: readonly number[],
): Promise<FinanceProjectRow[]> {
  return tx
    .select()
    .from(financeProject)
    .where(inArray(financeProject.id, [...projectIds]))
    .orderBy(asc(financeProject.id))
    .for('no key update')
}

export function requireLiveNode(
  project: FinanceProjectRow | undefined,
  projectId: number,
): FinanceProjectRow {
  if (project === undefined) {
    throw new FinanceRefusal(`Проекта #${projectId} нет в справочнике (EARS-1001).`)
  }
  if (project.retiredAt !== null) {
    throw new FinanceRefusal(
      `Проект «${project.name}» в архиве — новый бюджет на него не заводится (EARS-1001).`,
    )
  }
  return project
}

/**
 * The other budgets of the node with a day in common, held as they are: a deletion or
 * an opening under way is over before they are read. The node is locked first.
 */
export async function lockBudgetsSharingDays(
  tx: PlatformTx,
  projectId: number,
  period: { startsOn: string; endsOn: string },
): Promise<FinanceBudgetRow[]> {
  return tx
    .select()
    .from(financeBudget)
    .where(
      and(
        eq(financeBudget.projectId, projectId),
        eq(financeBudget.mode, 'voted'),
        lte(financeBudget.startsOn, period.endsOn),
        gte(financeBudget.endsOn, period.startsOn),
      ),
    )
    .orderBy(asc(financeBudget.id))
    .for('share')
}

/** One voted budget, held for a change. Every act on it, its rounds included, starts here. */
export async function lockBudget(tx: PlatformTx, budgetId: number): Promise<FinanceBudgetRow> {
  const [budget] = await tx
    .select()
    .from(financeBudget)
    .where(eq(financeBudget.id, budgetId))
    .for('update')
  if (budget?.mode !== 'voted') {
    throw new FinanceRefusal(`Бюджета #${budgetId} нет среди тех, что утверждают голосованием.`)
  }
  return budget
}

/** The articles, held so that none is archived or renamed while its line is written. */
export async function lockArticles(
  tx: PlatformTx,
  ids: number[],
): Promise<Map<number, FinanceCategoryRow>> {
  const articles = await tx
    .select()
    .from(financeCategory)
    .where(inArray(financeCategory.id, ids))
    .orderBy(asc(financeCategory.id))
    .for('share')
  return new Map(articles.map((article) => [article.id, article]))
}

/**
 * The moment of the act and what the votes give at it. Called after the last lock. A
 * closed budget is read, not changed (EARS-1040).
 */
export async function momentOf(
  tx: PlatformTx,
  budget: FinanceBudgetRow,
): Promise<{ now: Date; result: BudgetResult }> {
  const now = new Date()
  const result = await evaluateStored(tx, budget.id, now)
  assertNotClosed(budget, result)
  return { now, result }
}

export function assertNotClosed(budget: FinanceBudgetRow, { state }: BudgetResult): void {
  if (state === 'closed') {
    throw new FinanceRefusal(
      `Бюджет «${budget.name}» закрыт: его можно читать, но не менять (EARS-1040).`,
    )
  }
}

/**
 * The acting member, who has to be the author of the budget (EARS-1042) — of the
 * budget and not of the proposal, which keeps the name of whoever put it forward.
 * `duty` reads before «только его автор».
 */
export async function requireBudgetAuthor(
  tx: PlatformTx,
  actor: FinanceActor,
  budget: FinanceBudgetRow,
  duty: string,
): Promise<Member> {
  const member = await requireMember(tx, actor, `${duty} его автор`)
  if (member.id !== budget.authorMemberId) {
    const author = await getMemberById(budget.authorMemberId!, { db: tx })
    throw new FinanceAccessRefusal(
      `Бюджет «${budget.name}»: ${duty} только его автор — ${author?.name} (EARS-1042). ` +
        'Другого автора может назначить администратор платформы.',
    )
  }
  return member
}

/** The registry record of whoever is signed in. */
export async function requireMember(
  tx: PlatformTx,
  actor: FinanceActor,
  obligation: string,
): Promise<Member> {
  const member = await findMemberByEmail(actor.email, { db: tx })
  if (member === null) throw financeMemberRecordRefusal(actor.email, obligation)
  return member
}
