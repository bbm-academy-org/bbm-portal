/**
 * Answering the items of a round, replying to an objection, lifting one and rejecting
 * a reply — spec 746 EARS-1018, 1020, 1027, 1028, 1043 (issue #768).
 *
 * Votes, replies and reactions are only ever added. Every act locks the budget, takes
 * the moment, asks `./result` whether it still counts, and is written with that very
 * moment, so an act that waited past the result is refused.
 */
import { and, asc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import {
  FINANCE_VOTE_ANSWERS,
  financeBudgetLine,
  financeBudgetReaction,
  financeBudgetReply,
  financeBudgetVote,
  financeBudgetVoter,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import { platformTransaction, type PlatformTx } from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, financeAuditContext, type FinanceActor } from '../core/actor'
import { FinanceAccessRefusal, FinanceRefusal } from '../core/errors'
import { id, parseOrRefuse } from './input'
import { requireBudgetAuthor, requireMember } from './locks'
import type { StandingObjection } from './result'
import {
  assertRunning,
  lockRound,
  viewOfRound,
  type BudgetRoundView,
  type LockedRound,
} from './round-view'

const answerSchema = z
  .strictObject({
    lineId: id('Укажите строку бюджета, на которую отвечаете (EARS-1018).'),
    answer: z.enum(FINANCE_VOTE_ANSWERS, {
      error:
        'Ответ — «Согласен», «Согласен, есть пожелание», «Возражаю» или «Воздерживаюсь» (EARS-1018).',
    }),
    comment: z
      .string({ error: 'Пожелание или причина — текст (EARS-1018).' })
      .trim()
      .nullish()
      .transform((comment) => comment || null),
  })
  .superRefine(({ answer, comment }, context) => {
    const refuse = (message: string) => context.addIssue({ code: 'custom', message })
    if (answer === 'objection' && comment === null) {
      refuse('Возражение принимается только с указанием причины (EARS-1018).')
    }
    if (answer === 'yes_with_wish' && comment === null) {
      refuse('К ответу «Согласен, есть пожелание» напишите само пожелание (EARS-1018).')
    }
    if ((answer === 'yes' || answer === 'abstention') && comment !== null) {
      refuse(
        'Текст пишут к пожеланию или к возражению: выберите «Согласен, есть пожелание» или ' +
          '«Возражаю» (EARS-1018).',
      )
    }
  })

const votesSchema = z
  .array(answerSchema, { error: 'Передайте ответы списком (EARS-1018).' })
  .min(1, 'Нет ни одного ответа (EARS-1018).')
  .refine(
    (answers) => new Set(answers.map(({ lineId }) => lineId)).size === answers.length,
    'На одну строку ответили дважды (EARS-1018).',
  )

const replySchema = z
  .string({ error: 'Ответ на возражение — текст (EARS-1027).' })
  .trim()
  .min(1, 'Напишите ответ на возражение (EARS-1027).')

export type BudgetAnswerInput = z.input<typeof answerSchema>

/**
 * Give or change the answers of whoever is signed in to one or several items, all in
 * one act. An answer already given in the same words is left as it is, so the reply
 * to it stands (EARS-1020).
 */
export async function castBudgetVotes(
  actor: FinanceActor,
  roundId: number,
  answers: BudgetAnswerInput[],
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const refused = 'Голос не записан'
  const given = parseOrRefuse(votesSchema, answers, refused)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, roundId)
    const { round, now, result } = locked
    const voterId = await requireVoter(tx, actor, locked)
    assertRunning(result, refused)
    if (result.stage !== 'voting') {
      throw new FinanceRefusal(
        `${refused}: срок голосования ${round.deadlineOn} прошёл, голоса больше не принимаются ` +
          '(EARS-1020, EARS-1028).',
      )
    }

    const lines = await tx
      .select({ id: financeBudgetLine.id })
      .from(financeBudgetLine)
      .where(eq(financeBudgetLine.roundId, round.id))
    const stranger = given.find(({ lineId }) => !lines.some((line) => line.id === lineId))
    if (stranger !== undefined) {
      throw new FinanceRefusal(
        `${refused}: строки #${stranger.lineId} в этом раунде нет (EARS-1018).`,
      )
    }

    const standing = await standingAnswers(tx, round.id, voterId)
    const changed = given.filter(({ lineId, answer, comment }) => {
      const before = standing.get(lineId)
      return before === undefined || before.answer !== answer || before.comment !== comment
    })
    if (changed.length > 0) {
      await tx
        .insert(financeBudgetVote)
        .values(changed.map((one) => ({ ...one, roundId: round.id, voterId, votedAt: now })))
    }
    return viewOfRound(tx, round.id)
  })
}

/** Reply in writing to a standing objection; a further reply may follow (EARS-1027). */
export async function replyToObjection(
  actor: FinanceActor,
  voteId: number,
  body: string,
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const refused = 'Ответ не записан'
  const text = parseOrRefuse(replySchema, body, refused)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    const author = await requireBudgetAuthor(tx, actor, locked.budget, 'на возражения отвечает')
    await requireOpenObjection(tx, locked, voteId, refused)
    await tx
      .insert(financeBudgetReply)
      .values({ voteId, authorMemberId: author.id, body: text, repliedAt: locked.now })
    return viewOfRound(tx, locked.round.id)
  })
}

/** «Снимаю возражение»: from then on it counts as an abstention (EARS-1027, 1028). */
export async function liftObjection(actor: FinanceActor, voteId: number): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    await requireObjector(tx, actor, locked, voteId)
    await requireOpenObjection(tx, locked, voteId, 'Возражение не снято')
    await tx
      .insert(financeBudgetReaction)
      .values({ voteId, kind: 'objection_withdrawn', reactedAt: locked.now })
    return viewOfRound(tx, locked.round.id)
  })
}

/** «Ответ не снимает возражение»: from then on only the objector can lift it (EARS-1027). */
export async function rejectReply(actor: FinanceActor, replyId: number): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const refused = 'Отметка не записана'
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const [reply] = await tx
      .select({ voteId: financeBudgetReply.voteId })
      .from(financeBudgetReply)
      .where(eq(financeBudgetReply.id, replyId))
    if (reply === undefined) throw new FinanceRefusal(`Ответа автора #${replyId} нет.`)
    const { voteId } = reply
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    await requireObjector(tx, actor, locked, voteId)
    if (locked.result.number === 2) {
      throw new FinanceRefusal(
        `${refused}: в повторном раунде письменного ответа автора достаточно, решают голоса ` +
          '(EARS-1027).',
      )
    }
    const { status } = await requireOpenObjection(tx, locked, voteId, refused)
    if (status === 'rejected') {
      throw new FinanceRefusal(
        `${refused}: вы уже сказали, что ответ не снимает возражение (EARS-1027).`,
      )
    }
    if (status !== 'replied') {
      throw new FinanceRefusal(`${refused}: время на реакцию прошло (EARS-1027).`)
    }
    await tx
      .insert(financeBudgetReaction)
      .values({ voteId, replyId, kind: 'reply_rejected', reactedAt: locked.now })
    return viewOfRound(tx, locked.round.id)
  })
}

// ── who may, and on what ─────────────────────────────────────────────────────

/** The place of whoever is signed in on the list of the proposal (EARS-1043). */
async function requireVoter(
  tx: PlatformTx,
  actor: FinanceActor,
  { budget, proposal }: LockedRound,
): Promise<number> {
  const member = await requireMember(tx, actor, 'голосует участник из списка голосующих')
  const [voter] = await tx
    .select({ id: financeBudgetVoter.id })
    .from(financeBudgetVoter)
    .where(
      and(
        eq(financeBudgetVoter.proposalId, proposal.id),
        eq(financeBudgetVoter.memberId, member.id),
      ),
    )
  if (voter === undefined) {
    throw new FinanceAccessRefusal(
      `${member.name}, вас нет в списке голосующих за бюджет «${budget.name}» (EARS-1043). ` +
        'Список взят из ролей в проектах в день открытия и не меняется: роль, полученная ' +
        'позже, даст голос в следующем голосовании.',
    )
  }
  return voter.id
}

async function requireObjector(
  tx: PlatformTx,
  actor: FinanceActor,
  { budget }: LockedRound,
  voteId: number,
): Promise<void> {
  const member = await requireMember(tx, actor, 'о возражении говорит тот, кто его высказал')
  const [vote] = await tx
    .select({ memberId: financeBudgetVoter.memberId })
    .from(financeBudgetVote)
    .innerJoin(financeBudgetVoter, eq(financeBudgetVoter.id, financeBudgetVote.voterId))
    .where(eq(financeBudgetVote.id, voteId))
  if (vote.memberId !== member.id) {
    throw new FinanceAccessRefusal(
      `Бюджет «${budget.name}»: снять возражение или не принять ответ на него может только ` +
        'тот, кто его высказал (EARS-1027).',
    )
  }
}

/** The objection, if it still stands and an act on its item still counts. */
async function requireOpenObjection(
  tx: PlatformTx,
  { result }: LockedRound,
  voteId: number,
  refused: string,
): Promise<StandingObjection> {
  assertRunning(result, refused)
  const item = result.items.find(({ standing }) => standing.some((one) => one.voteId === voteId))
  if (item === undefined) {
    throw new FinanceRefusal(
      `${refused}: это не возражение, или его уже изменили либо сняли (EARS-1027).`,
    )
  }
  if (!item.open) {
    throw new FinanceRefusal(
      `${refused}: срок голосования прошёл, и по строке «${await articleOf(tx, voteId)}» ничего ` +
        'уже не изменится (EARS-1028).',
    )
  }
  return item.standing.find((one) => one.voteId === voteId)!
}

async function articleOf(tx: PlatformTx, voteId: number): Promise<string | null> {
  const [line] = await tx
    .select({ name: financeBudgetLine.articleName })
    .from(financeBudgetVote)
    .innerJoin(financeBudgetLine, eq(financeBudgetLine.id, financeBudgetVote.lineId))
    .where(eq(financeBudgetVote.id, voteId))
  return line.name
}

async function roundOfVote(tx: PlatformTx, voteId: number): Promise<number> {
  const [vote] = await tx
    .select({ roundId: financeBudgetVote.roundId })
    .from(financeBudgetVote)
    .where(eq(financeBudgetVote.id, voteId))
  if (vote === undefined) throw new FinanceRefusal(`Возражения #${voteId} нет.`)
  return vote.roundId
}

/**
 * The last answer of a voter to each line. A lifted objection is left out: the same
 * words after it are a new objection (EARS-1027).
 */
async function standingAnswers(tx: PlatformTx, roundId: number, voterId: number) {
  const votes = await tx
    .select()
    .from(financeBudgetVote)
    .where(and(eq(financeBudgetVote.roundId, roundId), eq(financeBudgetVote.voterId, voterId)))
    .orderBy(asc(financeBudgetVote.id))
  const last = [...new Map(votes.map((vote) => [vote.lineId, vote])).values()]
  const lifted = await tx
    .select({ voteId: financeBudgetReaction.voteId })
    .from(financeBudgetReaction)
    .where(
      and(
        inArray(
          financeBudgetReaction.voteId,
          last.map((vote) => vote.id),
        ),
        eq(financeBudgetReaction.kind, 'objection_withdrawn'),
      ),
    )
  const isLifted = new Set(lifted.map(({ voteId }) => voteId))
  return new Map(last.filter(({ id }) => !isLifted.has(id)).map((vote) => [vote.lineId, vote]))
}
