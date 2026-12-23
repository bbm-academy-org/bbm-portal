/**
 * A new amount for an open article, inside the vote — spec 746 EARS-1022, 1023 (issue #770).
 *
 * It is a new line row of the same vote with a term of its own, so only this article is voted
 * on anew; the earlier row and everything said about it stay as they are. The money moves only
 * between the article and «Не распределено». Zero takes the article out.
 *
 * The question before it writes nothing and lists what would be refused; the act asks again
 * under its lock.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import {
  financeBudgetLine,
  financeBudgetMove,
  financeBudgetProposal,
  financeBudgetRound,
  type FinanceBudgetLineRow,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, financeAuditContext, type FinanceActor } from '../core/actor'
import { FinanceRefusal } from '../core/errors'
import { formatMinorUnits } from '../intake/account-placement'
import { amount, id, parseOrRefuse } from './input'
import { requireBudgetAuthor } from './locks'
import { linesOf, requireOpenLine } from './open-lines'
import { moscowDayOf, type ProposalResult } from './result'
import { nextVersion, type RoundObstacle } from './rounds'
import {
  assertOpen,
  keptSettings,
  lockRound,
  readRound,
  viewOfRound,
  type BudgetRoundView,
  type RoundAtMoment,
} from './round-view'
import { lateTermText, leastNewTermDays, newAmountTerm, type NewAmountTerm } from './term'
import { evaluateStored } from './views'

/** The line row: the amount the author was looking at. */
const lineId = id('Укажите строку бюджета, сумму которой меняете (EARS-1022).')
const newAmount = amount('Новая сумма')
const REASON_MISSING = 'Напишите, почему меняете сумму (EARS-1022).'

const checkSchema = z.strictObject({
  lineId,
  /** Omitted: nothing is entered yet. */
  amount: newAmount.optional(),
})
const changeSchema = z.strictObject({
  lineId,
  amount: newAmount,
  reason: z.string({ error: REASON_MISSING }).trim().min(1, REASON_MISSING),
})
export type CheckOpenAmountInput = z.input<typeof checkSchema>
export type ChangeOpenAmountInput = z.input<typeof changeSchema>

/** What a new amount would mean, told before it is recorded. */
export type OpenAmountCheck = {
  lineId: number
  articleName: string
  /** The amount voted on now. */
  amount: bigint
  /** «Не распределено». */
  undistributed: bigint
  /** The part of it that no other open proposal holds (EARS-1037). */
  free: bigint
  /** The most the article can have: its amount and what is free. */
  most: bigint
  /** The amount asked about is zero: the article leaves the vote for good. */
  takesOut: boolean
  /** The new term; null for zero and when too few days are left. */
  term: NewAmountTerm | null
  /** That the term ends too near the end of the period (EARS-1023). It refuses nothing. */
  lateTerm: string | null
  /** Why the amount would not be recorded; empty when it would. */
  obstacles: RoundObstacle[]
}

const REFUSED = 'Сумма не изменена'

/**
 * What `changeOpenAmount` would do now. Who may not, and an article that takes no new amount,
 * are refused as there; what the author can still correct is listed in `obstacles`.
 */
export async function checkOpenAmount(
  actor: FinanceActor,
  roundId: number,
  input: CheckOpenAmountInput,
): Promise<OpenAmountCheck> {
  assertVotedBudgetReadAccess(actor)
  const asked = parseOrRefuse(checkSchema, input, REFUSED)
  return platformReadTransaction(async (tx) => {
    const held = await readRound(tx, roundId)
    return (await consider(tx, actor, held, asked)).check
  })
}

/** Put a new amount of an open article to the vote; zero takes the article out (EARS-1022). */
export async function changeOpenAmount(
  actor: FinanceActor,
  roundId: number,
  input: ChangeOpenAmountInput,
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const asked = parseOrRefuse(changeSchema, input, REFUSED)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, roundId)
    const { check, line } = await consider(tx, actor, locked, asked)
    if (check.obstacles.length > 0) {
      throw new FinanceRefusal(`${REFUSED}. ${check.obstacles.map(({ text }) => text).join(' ')}`)
    }
    await tx.insert(financeBudgetLine).values({
      proposalId: line.proposalId,
      roundId: line.roundId,
      categoryId: line.categoryId,
      articleName: line.articleName,
      note: line.note,
      amountBefore: line.amount,
      amount: asked.amount,
      changeReason: asked.reason,
      versionNumber: await nextVersion(tx, locked.budget.id),
      putAt: locked.now,
      termEndsOn: check.term?.endsOn ?? null,
    })
    return viewOfRound(tx, locked.round.id, locked.now)
  })
}

async function consider(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  asked: { lineId: number; amount?: bigint },
): Promise<{ check: OpenAmountCheck; line: FinanceBudgetLineRow }> {
  const { budget, proposal, round, result, now } = held
  await requireBudgetAuthor(tx, actor, budget, 'сумму открытой статьи меняет')
  assertOpen(result, REFUSED)
  const lines = await linesOf(tx, held)
  requireOpenLine(held, lines, asked.lineId, REFUSED)
  const line = lines.find(({ id }) => id === asked.lineId)!
  const { limit, money, proposals } = await evaluateStored(tx, budget.id, now)
  const { undistributed } = money!
  const others = proposals.filter(({ open, roundId }) => open && roundId !== round.id)
  const heldElsewhere = await heldBy(tx, others)
  const free = undistributed > heldElsewhere ? undistributed - heldElsewhere : 0n
  const most = line.amount + free

  const takesOut = asked.amount === 0n
  const settings = keptSettings(proposal)
  const lastDay = round.endsOn!
  const term = takesOut
    ? null
    : newAmountTerm(moscowDayOf(now), {
        openedOn: moscowDayOf(round.openedAt),
        deadlineOn: round.deadlineOn,
        lastDay,
        settings,
      })

  const obstacles: RoundObstacle[] = []
  const refuse = (short: string, more: string) => obstacles.push({ short, text: `${short}${more}` })
  const print = (value: bigint) => formatMinorUnits(value, budget.currency)
  if (asked.amount === line.amount) {
    refuse('Сумма та же', `: у статьи «${line.articleName}» уже ${print(line.amount)} (EARS-1022).`)
  } else if (takesOut) {
    const open = result.items.filter(({ status }) => status === 'open')
    if (open.length === 1 && limit === null) {
      refuse(
        'Это последняя открытая статья, а в силе ещё ничего нет',
        '. Снять её нельзя: вместо этого отмените голосование (EARS-1021, EARS-1022).',
      )
    }
  } else {
    if (term === null) {
      refuse(
        `До последнего дня бюджета, ${lastDay}, слишком мало времени`,
        `. На новую сумму нужно не меньше дней: ${leastNewTermDays(settings)}. Статья может ` +
          'пройти с прежней суммой, или снимите её с голосования (EARS-1022).',
      )
    }
    if (asked.amount !== undefined && asked.amount > most) {
      const taken =
        heldElsewhere > 0n ? ` Ещё ${print(heldElsewhere)} держит другое предложение.` : ''
      refuse(
        `В «Не распределено» свободно ${print(free)}, а нужно ${print(asked.amount - line.amount)}`,
        `.${taken} Сумма статьи может быть не больше ${print(most)} (EARS-1022).`,
      )
    }
  }

  return {
    line,
    check: {
      lineId: line.id,
      articleName: line.articleName!,
      amount: line.amount,
      undistributed,
      free,
      most,
      takesOut,
      term,
      lateTerm: term === null ? null : lateTermText(term.endsOn, lastDay, settings.reactionDays),
      obstacles,
    },
  }
}

/**
 * What other open proposals on this budget hold of «Не распределено» (EARS-1015, 1037).
 * Within one proposal a raise of the total counts before its moves and a cut after them.
 */
async function heldBy(tx: PlatformTx, others: readonly ProposalResult[]): Promise<bigint> {
  const roundIds = others.flatMap(({ roundId }) => (roundId === null ? [] : [roundId]))
  const holding = await tx
    .select({ id: financeBudgetProposal.id, totalChange: financeBudgetProposal.totalChange })
    .from(financeBudgetProposal)
    .innerJoin(financeBudgetRound, eq(financeBudgetRound.proposalId, financeBudgetProposal.id))
    .where(and(eq(financeBudgetProposal.kind, 'change'), inArray(financeBudgetRound.id, roundIds)))
  const moves = await tx
    .select()
    .from(financeBudgetMove)
    .where(
      inArray(
        financeBudgetMove.proposalId,
        holding.map(({ id }) => id),
      ),
    )
  return holding.reduce((sum, { id, totalChange }) => {
    const own = moves.filter(({ proposalId }) => proposalId === id)
    const moved = (side: 'sourceSide' | 'targetSide') =>
      own.reduce(
        (total, move) => (move[side] === 'undistributed' ? total + move.amount : total),
        0n,
      )
    const change = totalChange ?? 0n
    const forMoves = moved('sourceSide') - (change > 0n ? change : 0n)
    const forCut = moved('sourceSide') - moved('targetSide') - change
    return sum + [0n, forMoves, forCut].reduce((most, one) => (one > most ? one : most))
  }, 0n)
}
