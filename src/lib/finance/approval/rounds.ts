/**
 * Opening the vote of a budget and cancelling it — spec 746 §B, EARS-1041, 1043, 1048
 * (issues #768 and #788).
 *
 * An opening freezes the draft as the budget's next version, takes the voter list and
 * copies the settings, all in one transaction. The board reads the same obstacles
 * beforehand (`getRoundPreview`), so it never offers what the opening would refuse.
 *
 * Not here: a new amount inside the vote (`./amounts`), starting over (`./drafts`), a change
 * proposal (#772), a limit proposal (#774).
 */
import { and, asc, eq, isNull, max } from 'drizzle-orm'
import { z } from 'zod'

import { financeApprovalSettings } from '@/lib/platform/db/schema/finance/finance-approval-settings'
import {
  financeBudget,
  type FinanceBudgetRow,
} from '@/lib/platform/db/schema/finance/finance-budget'
import {
  financeBudgetLine,
  financeBudgetProposal,
  financeBudgetRound,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { financeCategory } from '@/lib/platform/db/schema/finance/finance-category'
import { PLATFORM_ADMIN_ROLE } from '@/lib/platform/authGate'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, financeAuditContext, type FinanceActor } from '../core/actor'
import { FinanceAccessRefusal, FinanceRefusal } from '../core/errors'
import { formatMinorUnits } from '../intake/account-placement'
import { eligibleVoters, type EligibleVoter } from '../participation/voters'
import { FinanceStaleDraftRefusal } from './drafts'
import { day, draftVersion, parseOrRefuse } from './input'
import { lockArticles, lockBudget, momentOf, requireBudgetAuthor, requireMember } from './locks'
import { daysAfter, moscowDayOf, votesNeeded } from './result'
import {
  assertOpen,
  lockRound,
  viewOfRound,
  type BudgetRoundView,
  type RoundAtMoment,
} from './round-view'
import type { ApprovalSettings } from './settings'
import { lateTermWarning, termBounds, type LateTermWarning, type TermBounds } from './term'
import { findDraftProposal, type DraftProposal } from './views'
import { untilWords } from './words'

/** Why a vote would not open: the reason by itself, and the same with what to do about it. */
export type RoundObstacle = { short: string; text: string }

/** What opening the vote today would mean. */
export type RoundPreview = {
  /** Who would vote today, with their roles (EARS-1043). */
  voters: EligibleVoter[]
  /** The yes votes an article would need. */
  needed: number
  /** The settings in force, which the proposal would take (EARS-1048). */
  settings: ApprovalSettings
  /** Null when fewer days are left in the period than the shortest term. */
  deadline: TermBounds | null
  /** For a term too near the end of the period (EARS-1023); null when none offered is. */
  lateTerm: LateTermWarning | null
  /** Why the vote would not open now, in words; empty when it would. */
  obstacles: RoundObstacle[]
}

const openSchema = z.strictObject({
  version: draftVersion,
  /** Omitted: the day offered. */
  deadlineOn: day('Срок голосования').optional(),
})
export type OpenBudgetRoundInput = z.input<typeof openSchema>

const ROUND_DUTY = 'голосование открывает'

/** What the author would open today; null when there is no such budget or it has no draft. */
export async function getRoundPreview(
  actor: FinanceActor,
  budgetId: number,
): Promise<RoundPreview | null> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const [budget] = await tx.select().from(financeBudget).where(eq(financeBudget.id, budgetId))
    if (budget?.mode !== 'voted') return null
    return previewOf(tx, budget, await readSettings(tx), new Date())
  })
}

/** The same inside the caller's transaction and at their moment. */
export async function previewOf(
  tx: PlatformTx,
  budget: FinanceBudgetRow,
  settings: ApprovalSettings,
  now: Date,
): Promise<RoundPreview | null> {
  const draft = await findDraftProposal(tx, budget.id)
  if (draft === null) return null
  return (await readOpening(tx, budget, draft, settings, now)).opening
}

/** The settings in force today (EARS-1047). */
export async function readSettings(tx: PlatformTx): Promise<ApprovalSettings> {
  const [row] = await tx.select().from(financeApprovalSettings)
  return settingsOf(row)
}

/** Open the vote on the draft the author was looking at (EARS-1015). */
export async function openBudgetRound(
  actor: FinanceActor,
  budgetId: number,
  input: OpenBudgetRoundInput,
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const values = parseOrRefuse(openSchema, input, 'Голосование не открыто')
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const budget = await lockBudget(tx, budgetId)
    await requireBudgetAuthor(tx, actor, budget, ROUND_DUTY)
    const draft = await findDraftProposal(tx, budget.id)
    if (draft === null) {
      throw new FinanceRefusal(
        `Бюджет «${budget.name}» уже выносился на голосование: открывать нечего (EARS-1015).`,
      )
    }
    if (draft.version !== values.version) {
      throw new FinanceStaleDraftRefusal(
        `Черновик бюджета «${budget.name}» изменили после того, как вы его открыли. ` +
          'Голосование не открыто: загрузите черновик заново (EARS-1011).',
      )
    }
    // Shared: a save of the settings under way is wholly before this or wholly after.
    const [row] = await tx.select().from(financeApprovalSettings).for('share')
    const settings = settingsOf(row)
    await lockArticles(tx, await articlesOf(tx, draft.id))

    const { now } = await momentOf(tx, budget)
    const { opening, lines } = await readOpening(tx, budget, draft, settings, now)
    const { deadline, voters } = opening
    const obstacles = opening.obstacles.map(({ text }) => text)
    const deadlineOn = values.deadlineOn ?? deadline?.offered
    if (
      deadline !== null &&
      deadlineOn !== undefined &&
      (deadlineOn < deadline.earliest || deadlineOn > deadline.latest)
    ) {
      const tooLong =
        deadlineOn > daysAfter(moscowDayOf(now), settings.maxVotingDays)
          ? `. Самый длинный срок голосования, дней: ${settings.maxVotingDays}`
          : ''
      obstacles.push(
        `Срок голосования — с ${deadline.earliest} по ${deadline.latest}, а выбрано ` +
          `${deadlineOn}${tooLong} (EARS-1017).`,
      )
    }
    if (obstacles.length > 0 || deadlineOn === undefined) {
      throw new FinanceRefusal(`Голосование не открыто. ${obstacles.join(' ')}`)
    }

    await tx
      .update(financeBudgetProposal)
      .set(settings)
      .where(eq(financeBudgetProposal.id, draft.id))
    const versionNumber = await nextVersion(tx, budget.id)
    const [round] = await tx
      .insert(financeBudgetRound)
      .values({
        proposalId: draft.id,
        versionNumber,
        openedAt: now,
        deadlineOn,
        projectId: budget.projectId,
        startsOn: budget.startsOn,
        endsOn: budget.endsOn,
      })
      .returning({ id: financeBudgetRound.id })
    await freezeLines(tx, lines, {
      roundId: round.id,
      versionNumber,
      putAt: now,
      termEndsOn: deadlineOn,
    })
    await tx
      .insert(financeBudgetVoter)
      .values(voters.map(({ memberId, roles }) => ({ proposalId: draft.id, memberId, roles })))
    return viewOfRound(tx, round.id, now)
  })
}

/**
 * Cancel a vote while something in it is open; what has passed stays in force and the answers
 * are kept (EARS-1021). By its author at any time, and by an administrator once the usual term
 * of the proposal's own settings has run.
 */
export async function withdrawBudgetRound(
  actor: FinanceActor,
  roundId: number,
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, roundId)
    await requireCanceller(tx, actor, locked)
    assertOpen(locked.result, CANCEL_REFUSED)
    await tx
      .update(financeBudgetRound)
      .set({ withdrawnAt: locked.now })
      .where(eq(financeBudgetRound.id, locked.round.id))
    return viewOfRound(tx, locked.round.id, locked.now)
  })
}

const CANCEL_REFUSED = 'Голосование не отменено'

/** Whoever cancels is in the registry: the history names them. */
async function requireCanceller(
  tx: PlatformTx,
  actor: FinanceActor,
  { budget, result, now }: RoundAtMoment,
): Promise<void> {
  const member = await requireMember(tx, actor, 'голосование отменяет участник')
  if (member.id === budget.authorMemberId) return
  if (!actor.roles.includes(PLATFORM_ADMIN_ROLE)) {
    throw new FinanceAccessRefusal(
      `Бюджет «${budget.name}»: голосование отменяет его автор, а после обычного срока ещё и ` +
        'администратор платформы (EARS-1021).',
    )
  }
  if (now < result.usualTermEndsAt!) {
    throw new FinanceRefusal(
      `${CANCEL_REFUSED}: администратор может сделать это, когда пройдёт обычный срок ` +
        `голосования, ${untilWords(result.usualTermEndsAt!)}. Раньше отменить его может ` +
        'только автор бюджета (EARS-1021).',
    )
  }
}

// ── what an opening looks at ─────────────────────────────────────────────────

type OpeningLine = { id: number; amount: bigint; articleName: string; archived: boolean }

async function readOpening(
  tx: PlatformTx,
  budget: FinanceBudgetRow,
  draft: DraftProposal,
  settings: ApprovalSettings,
  now: Date,
): Promise<{ opening: RoundPreview; lines: OpeningLine[] }> {
  const rows = await tx
    .select({ line: financeBudgetLine, article: financeCategory })
    .from(financeBudgetLine)
    .leftJoin(financeCategory, eq(financeCategory.id, financeBudgetLine.categoryId))
    .where(isDraftLine(draft.id))
    .orderBy(asc(financeBudgetLine.id))
  const lines = rows.map(({ line, article }) => ({
    id: line.id,
    amount: line.amount,
    articleName: article?.name ?? 'Резерв',
    archived: article !== null && article.retiredAt !== null,
  }))
  const today = moscowDayOf(now)
  const voters = await eligibleVoters({ projectId: budget.projectId, day: today }, { db: tx })
  const deadline = termBounds(today, budget.endsOn, settings)

  const obstacles: RoundObstacle[] = []
  const refuse = (short: string, more: string) => obstacles.push({ short, text: `${short}${more}` })
  const distributed = lines.reduce((sum, line) => sum + line.amount, 0n)
  if (distributed !== draft.total) {
    const money = (value: bigint) => formatMinorUnits(value, budget.currency)
    refuse(
      `Не распределено ${money(draft.total - distributed)}`,
      '. Перенесите эту сумму в «Резерв» или ' +
        `уменьшите сумму бюджета до ${money(distributed)} (EARS-1015).`,
    )
  }
  if (distributed === 0n) {
    refuse('В бюджете нет ни одной строки с суммой больше нуля', ' (EARS-1015).')
  }
  // A line of zero is left out of the proposal, so its article is not voted on.
  for (const { articleName } of lines.filter(({ archived, amount }) => archived && amount > 0n)) {
    refuse(
      `Статья «${articleName}» в архиве`,
      '. Уберите её строку или верните статью в справочник (EARS-1015).',
    )
  }
  if (voters.length < settings.minVoters) {
    refuse(
      `Голосовать сегодня могут: ${voters.length}, а нужно не меньше ${settings.minVoters}`,
      '. Роли участников в проектах назначает администратор платформы (EARS-1043).',
    )
  }
  if (deadline === null) {
    refuse(
      `До последнего дня бюджета, ${budget.endsOn}, слишком мало времени`,
      '. Голосование идёт не ' + `меньше дней: ${settings.minVotingDays} (EARS-1017).`,
    )
  }
  const needed = votesNeeded(voters.length)
  const lateTerm =
    deadline === null ? null : lateTermWarning(deadline, budget.endsOn, settings.reactionDays)
  return { opening: { voters, needed, settings, deadline, lateTerm, obstacles }, lines }
}

/** The five values and nothing else of the row. */
export function settingsOf(row: ApprovalSettings | undefined): ApprovalSettings {
  if (row === undefined) throw new Error('core.finance_approval_settings has lost its row.')
  const { votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters } = row
  return { votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters }
}

// ── what it writes ───────────────────────────────────────────────────────────

const isDraftLine = (proposalId: number) =>
  and(eq(financeBudgetLine.proposalId, proposalId), isNull(financeBudgetLine.roundId))

async function articlesOf(tx: PlatformTx, proposalId: number): Promise<number[]> {
  const lines = await tx
    .select({ categoryId: financeBudgetLine.categoryId })
    .from(financeBudgetLine)
    .where(isDraftLine(proposalId))
  return lines.flatMap(({ categoryId }) => (categoryId === null ? [] : [categoryId]))
}

/** The draft lines become the lines of the version; one of zero leaves the proposal. */
async function freezeLines(
  tx: PlatformTx,
  lines: readonly OpeningLine[],
  version: { roundId: number; versionNumber: number; putAt: Date; termEndsOn: string },
): Promise<void> {
  for (const line of lines) {
    const own = eq(financeBudgetLine.id, line.id)
    if (line.amount === 0n) {
      await tx.delete(financeBudgetLine).where(own)
    } else {
      await tx
        .update(financeBudgetLine)
        .set({ ...version, articleName: line.articleName })
        .where(own)
    }
  }
}

/** An amount changed inside a vote takes a number too, and has a line of its own (EARS-1016). */
export async function nextVersion(tx: PlatformTx, budgetId: number): Promise<number> {
  const ofBudget = eq(financeBudgetProposal.budgetId, budgetId)
  const [opened] = await tx
    .select({ last: max(financeBudgetRound.versionNumber) })
    .from(financeBudgetRound)
    .innerJoin(financeBudgetProposal, eq(financeBudgetProposal.id, financeBudgetRound.proposalId))
    .where(ofBudget)
  const [changed] = await tx
    .select({ last: max(financeBudgetLine.versionNumber) })
    .from(financeBudgetLine)
    .innerJoin(financeBudgetProposal, eq(financeBudgetProposal.id, financeBudgetLine.proposalId))
    .where(ofBudget)
  return Math.max(opened.last ?? 0, changed.last ?? 0) + 1
}
