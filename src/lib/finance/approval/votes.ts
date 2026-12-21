/**
 * Answering the items of a round, replying to an objection, lifting one and rejecting
 * a reply — spec 746 EARS-1018, 1019, 1020, 1027, 1028, 1043 (issues #768 and #769).
 *
 * Votes, replies and reactions are only ever added. Every act locks the budget, takes
 * the moment, asks `./result` whether it still counts, and is written with that very
 * moment, so an act that waited past the result is refused.
 *
 * An answer, a lifted objection or a rejected reply that would end the round is written only
 * once whoever gives it has confirmed that (EARS-1029). The question before it writes nothing;
 * the act asks again under its lock.
 */
import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'

import {
  FINANCE_VOTE_ANSWERS,
  financeBudgetLine,
  financeBudgetReaction,
  financeBudgetReply,
  financeBudgetVote,
  financeBudgetVoter,
  type FinanceVoteAnswer,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, financeAuditContext, type FinanceActor } from '../core/actor'
import { FinanceAccessRefusal, FinanceRefusal } from '../core/errors'
import { lineKey, loadBudgetFacts } from './facts'
import { id, parseOrRefuse } from './input'
import { requireBudgetAuthor, requireMember } from './locks'
import { reactionWouldEnd, votesWouldEnd, type StandingObjection } from './result'
import {
  assertRunning,
  lockRound,
  readRound,
  viewOfRound,
  type BudgetRoundView,
  type RoundAtMoment,
} from './round-view'
import { ENDS_ROUND, LIFT_ENDS_ROUND, NOT_ON_THE_LIST, REJECT_ENDS_ROUND } from './words'

const comment = z
  .string({ error: 'Пожелание или причина — текст (EARS-1018).' })
  .trim()
  .nullish()
  .transform((text) => text || null)

function checkComment(
  { answer, comment }: { answer: FinanceVoteAnswer; comment: string | null },
  context: z.RefinementCtx,
): void {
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
}

const answerSchema = z
  .strictObject({
    lineId: id('Укажите строку бюджета, на которую отвечаете (EARS-1018).'),
    answer: z.enum(FINANCE_VOTE_ANSWERS, {
      error:
        'Ответ — «Согласен», «Согласен, есть пожелание», «Возражаю» или «Воздерживаюсь» (EARS-1018).',
    }),
    comment,
  })
  .superRefine(checkComment)

const wholeSchema = z
  .strictObject({
    answer: z.enum(['yes', 'objection'], {
      error:
        'На весь бюджет сразу отвечают «Согласен со всем бюджетом» или «Возражаю против бюджета ' +
        'целиком» (EARS-1019).',
    }),
    comment,
  })
  .superRefine(checkComment)

const ballotSchema = z
  .strictObject({
    /** The answer to every item that `answers` does not name (EARS-1019). */
    whole: wholeSchema.optional(),
    answers: z
      .array(answerSchema, { error: 'Передайте ответы списком (EARS-1018).' })
      .refine(
        (answers) => new Set(answers.map(({ lineId }) => lineId)).size === answers.length,
        'На одну строку ответили дважды (EARS-1018).',
      )
      .default([]),
    /** The voter has read that this ends the round and agrees (EARS-1029). */
    endingAccepted: z
      .boolean({ error: 'Подтверждение конца голосования — да или нет (EARS-1029).' })
      .default(false),
  })
  .superRefine(({ whole, answers }, context) => {
    const refuse = (message: string) => context.addIssue({ code: 'custom', message })
    if (whole === undefined && answers.length === 0) refuse('Нет ни одного ответа (EARS-1018).')
    if (whole?.answer === 'objection' && answers.length > 0) {
      refuse(
        'Возражение против бюджета целиком относится к каждой строке: чтобы ответить на часть ' +
          'строк иначе, ответьте на каждую отдельно (EARS-1019).',
      )
    }
  })

const replySchema = z
  .string({ error: 'Ответ на возражение — текст (EARS-1027).' })
  .trim()
  .min(1, 'Напишите ответ на возражение (EARS-1027).')

export type BudgetBallotInput = z.input<typeof ballotSchema>
type Ballot = z.output<typeof ballotSchema>

/** What an answer would do, told before it is given. */
export type BudgetVotesCheck = {
  /** The result would arrive with it (EARS-1029). */
  endsRound: boolean
  /** The same in words; null when the round would go on. */
  message: string | null
  /** The voter's own earlier answers that the one to the whole budget would replace. */
  replaces: { lineId: number; articleName: string; answer: FinanceVoteAnswer }[]
}

/** What lifting an objection or rejecting a reply would do, told before it is recorded. */
export type BudgetReactionCheck = Pick<BudgetVotesCheck, 'endsRound' | 'message'>

const ENDING = {
  vote: `Голос ещё не записан. ${ENDS_ROUND} Подтвердите ответ, если согласны.`,
  lift: `Возражение ещё не снято. ${LIFT_ENDS_ROUND} Подтвердите, если согласны.`,
  reject: `Отметка ещё не записана. ${REJECT_ENDS_ROUND} Подтвердите, если согласны.`,
}

/** The act would end the round and whoever makes it has not confirmed that (EARS-1029). */
export class FinanceRoundEndingRefusal extends FinanceRefusal {
  constructor(act: keyof typeof ENDING) {
    super(ENDING[act])
    this.name = 'FinanceRoundEndingRefusal'
  }
}

const VOTE_REFUSED = 'Голос не записан'

/** What `castBudgetVotes` would do with this ballot now, refusals included. Writes nothing. */
export async function checkBudgetVotes(
  actor: FinanceActor,
  roundId: number,
  input: BudgetBallotInput,
): Promise<BudgetVotesCheck> {
  assertVotedBudgetReadAccess(actor)
  const ballot = parseOrRefuse(ballotSchema, input, VOTE_REFUSED)
  return platformReadTransaction(async (tx) => {
    const { endsRound, changed } = await countBallot(
      tx,
      actor,
      await readRound(tx, roundId),
      ballot,
    )
    return {
      endsRound,
      message: endsRound ? ENDS_ROUND : null,
      replaces: changed.flatMap(({ lineId, articleName, byWhole, before }) =>
        byWhole && before !== null ? [{ lineId, articleName, answer: before }] : [],
      ),
    }
  })
}

/**
 * Give or change the answers of whoever is signed in, to the whole budget or to some of
 * its items, all in one act. An answer already given in the same words is left as it is,
 * so the reply to it stands (EARS-1020).
 */
export async function castBudgetVotes(
  actor: FinanceActor,
  roundId: number,
  input: BudgetBallotInput,
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const ballot = parseOrRefuse(ballotSchema, input, VOTE_REFUSED)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, roundId)
    const { round, now } = locked
    const { voterId, changed, endsRound } = await countBallot(tx, actor, locked, ballot)
    if (endsRound && !ballot.endingAccepted) throw new FinanceRoundEndingRefusal('vote')
    if (changed.length > 0) {
      await tx.insert(financeBudgetVote).values(
        changed.map(({ lineId, answer, comment }) => ({
          lineId,
          answer,
          comment,
          roundId: round.id,
          voterId,
          votedAt: now,
        })),
      )
    }
    return viewOfRound(tx, round.id, now)
  })
}

type ChangedAnswer = {
  lineId: number
  articleName: string
  answer: FinanceVoteAnswer
  comment: string | null
  /** Said about the whole budget, not about this item. */
  byWhole: boolean
  /** The answer that counted until now; null for a first one. */
  before: FinanceVoteAnswer | null
}

/** The answers of a ballot that are new, and whether the round ends with them. */
async function countBallot(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  { whole, answers }: Ballot,
): Promise<{ voterId: number; changed: ChangedAnswer[]; endsRound: boolean }> {
  const { budget, round, now, result } = held
  const voterId = await requireVoter(tx, actor, held)
  assertRunning(result, VOTE_REFUSED)
  if (result.stage !== 'voting') {
    throw new FinanceRefusal(
      `${VOTE_REFUSED}: срок голосования ${round.deadlineOn} прошёл, голоса больше не ` +
        'принимаются (EARS-1020, EARS-1028).',
    )
  }

  const lines = await tx
    .select()
    .from(financeBudgetLine)
    .where(eq(financeBudgetLine.roundId, round.id))
  const stranger = answers.find(({ lineId }) => !lines.some((line) => line.id === lineId))
  if (stranger !== undefined) {
    throw new FinanceRefusal(
      `${VOTE_REFUSED}: строки #${stranger.lineId} в этом голосовании нет (EARS-1018).`,
    )
  }

  const standing = new Map(
    result.items.flatMap((item) =>
      item.answers.filter((one) => one.voterId === voterId).map((one) => [item.key, one]),
    ),
  )
  const written = await tx
    .select()
    .from(financeBudgetVote)
    .where(
      inArray(
        financeBudgetVote.id,
        [...standing.values()].map(({ voteId }) => voteId),
      ),
    )
  const changed = lines.flatMap((line): ChangedAnswer[] => {
    const named = answers.find(({ lineId }) => lineId === line.id)
    const given = named ?? whole
    if (given === undefined) return []
    const before = standing.get(lineKey(line.categoryId))
    const vote = written.find(({ id }) => id === before?.voteId)
    // A lifted objection counts as an abstention, and saying either again is a new answer
    // (EARS-1027): what counts and what was written both have to be these very words.
    const same =
      before?.answer === given.answer &&
      vote?.answer === given.answer &&
      vote.comment === given.comment
    if (same) return []
    return [
      {
        lineId: line.id,
        articleName: line.articleName!,
        answer: given.answer,
        comment: given.comment,
        byWhole: named === undefined,
        before: before?.answer ?? null,
      },
    ]
  })

  const facts = (await loadBudgetFacts(budget.id, { db: tx }))!
  const keyOf = new Map(lines.map((line) => [line.id, lineKey(line.categoryId)]))
  const votes = changed.map(({ lineId, answer }) => ({ voterId, item: keyOf.get(lineId)!, answer }))
  return { voterId, changed, endsRound: votesWouldEnd(facts, round.id, votes, now) }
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
    return viewOfRound(tx, locked.round.id, locked.now)
  })
}

const reactionSchema = z.strictObject({
  /** The objector has read that this ends the round and agrees (EARS-1029). */
  endingAccepted: z
    .boolean({ error: 'Подтверждение конца голосования — да или нет (EARS-1029).' })
    .default(false),
})
export type BudgetReactionInput = z.input<typeof reactionSchema>

const LIFT_REFUSED = 'Возражение не снято'
const REJECT_REFUSED = 'Отметка не записана'

/** What `liftObjection` would do now, refusals included. Writes nothing. */
export async function checkObjectionLift(
  actor: FinanceActor,
  voteId: number,
): Promise<BudgetReactionCheck> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const held = await readRound(tx, await roundOfVote(tx, voteId))
    const endsRound = await liftEndsRound(tx, actor, held, voteId)
    return { endsRound, message: endsRound ? LIFT_ENDS_ROUND : null }
  })
}

/** Whether the round ends with it, once it is known that this person may lift it. */
async function liftEndsRound(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  voteId: number,
): Promise<boolean> {
  await requireObjector(tx, actor, held, voteId)
  await requireOpenObjection(tx, held, voteId, LIFT_REFUSED)
  return reactionEndsRound(tx, held, { voteId, kind: 'objection_withdrawn' })
}

async function reactionEndsRound(
  tx: PlatformTx,
  { budget, round, now }: RoundAtMoment,
  said: Parameters<typeof reactionWouldEnd>[2],
): Promise<boolean> {
  const facts = (await loadBudgetFacts(budget.id, { db: tx }))!
  return reactionWouldEnd(facts, round.id, said, now)
}

/** «Снимаю возражение»: from then on it counts as an abstention (EARS-1027, 1028). */
export async function liftObjection(
  actor: FinanceActor,
  voteId: number,
  input: BudgetReactionInput = {},
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const { endingAccepted } = parseOrRefuse(reactionSchema, input, LIFT_REFUSED)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    const endsRound = await liftEndsRound(tx, actor, locked, voteId)
    if (endsRound && !endingAccepted) throw new FinanceRoundEndingRefusal('lift')
    await tx
      .insert(financeBudgetReaction)
      .values({ voteId, kind: 'objection_withdrawn', reactedAt: locked.now })
    return viewOfRound(tx, locked.round.id, locked.now)
  })
}

/** What `rejectReply` would do now, refusals included. Writes nothing. */
export async function checkReplyRejection(
  actor: FinanceActor,
  replyId: number,
): Promise<BudgetReactionCheck> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const voteId = await voteOfReply(tx, replyId)
    const held = await readRound(tx, await roundOfVote(tx, voteId))
    const endsRound = await rejectionEndsRound(tx, actor, held, voteId)
    return { endsRound, message: endsRound ? REJECT_ENDS_ROUND : null }
  })
}

/** Whether the round ends with it, once it is known that this person may reject the reply. */
async function rejectionEndsRound(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  voteId: number,
): Promise<boolean> {
  await requireObjector(tx, actor, held, voteId)
  if (held.result.number === 2) {
    throw new FinanceRefusal(
      `${REJECT_REFUSED}: в повторном раунде письменного ответа автора достаточно, решают голоса ` +
        '(EARS-1027).',
    )
  }
  const { status } = await requireOpenObjection(tx, held, voteId, REJECT_REFUSED)
  if (status === 'rejected') {
    throw new FinanceRefusal(
      `${REJECT_REFUSED}: вы уже сказали, что ответ не снимает возражение (EARS-1027).`,
    )
  }
  if (status !== 'replied') {
    throw new FinanceRefusal(`${REJECT_REFUSED}: время на реакцию прошло (EARS-1027).`)
  }
  return reactionEndsRound(tx, held, { voteId, kind: 'reply_rejected' })
}

/** «Ответ не снимает возражение»: from then on only the objector can lift it (EARS-1027). */
export async function rejectReply(
  actor: FinanceActor,
  replyId: number,
  input: BudgetReactionInput = {},
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const { endingAccepted } = parseOrRefuse(reactionSchema, input, REJECT_REFUSED)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const voteId = await voteOfReply(tx, replyId)
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    const endsRound = await rejectionEndsRound(tx, actor, locked, voteId)
    if (endsRound && !endingAccepted) throw new FinanceRoundEndingRefusal('reject')
    await tx
      .insert(financeBudgetReaction)
      .values({ voteId, replyId, kind: 'reply_rejected', reactedAt: locked.now })
    return viewOfRound(tx, locked.round.id, locked.now)
  })
}

// ── who may, and on what ─────────────────────────────────────────────────────

/** The place of whoever is signed in on the list of the proposal (EARS-1043). */
async function requireVoter(
  tx: PlatformTx,
  actor: FinanceActor,
  { budget, proposal }: RoundAtMoment,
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
        NOT_ON_THE_LIST,
    )
  }
  return voter.id
}

async function requireObjector(
  tx: PlatformTx,
  actor: FinanceActor,
  { budget }: RoundAtMoment,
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
  { result }: RoundAtMoment,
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

async function voteOfReply(tx: PlatformTx, replyId: number): Promise<number> {
  const [reply] = await tx
    .select({ voteId: financeBudgetReply.voteId })
    .from(financeBudgetReply)
    .where(eq(financeBudgetReply.id, replyId))
  if (reply === undefined) throw new FinanceRefusal(`Ответа автора #${replyId} нет.`)
  return reply.voteId
}

async function roundOfVote(tx: PlatformTx, voteId: number): Promise<number> {
  const [vote] = await tx
    .select({ roundId: financeBudgetVote.roundId })
    .from(financeBudgetVote)
    .where(eq(financeBudgetVote.id, voteId))
  if (vote === undefined) throw new FinanceRefusal(`Возражения #${voteId} нет.`)
  return vote.roundId
}
