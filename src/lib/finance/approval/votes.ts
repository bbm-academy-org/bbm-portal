/**
 * Answering the articles of a vote, replying to an objection and lifting one — spec 746
 * EARS-1018, 1019, 1020, 1027, 1029, 1043 (issues #768, #769 and #788).
 *
 * Votes, replies and liftings are only ever added. Every act locks the budget, takes the
 * moment, asks `./result` whether it still counts, and is written with that very moment, so
 * an act that waited until its article passed is refused.
 *
 * An act that would make an article pass at once is written only when whoever makes it has
 * confirmed that very article (EARS-1029). The question before it writes nothing; the act
 * asks again under its lock.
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
  type FinanceBudgetLineRow,
  type FinanceVoteAnswer,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'
import {
  platformReadTransaction,
  platformTransaction,
  type PlatformTx,
} from '@/lib/platform/db/transaction'

import { assertVotedBudgetReadAccess, financeAuditContext, type FinanceActor } from '../core/actor'
import { FinanceAccessRefusal, FinanceRefusal } from '../core/errors'
import { formatMinorUnits } from '../intake/account-placement'
import { lineKey, loadBudgetFacts } from './facts'
import { id, parseOrRefuse } from './input'
import { requireBudgetAuthor, requireMember } from './locks'
import { itemsPassingWith, type GivenAct, type ItemResult } from './result'
import {
  assertOpen,
  lockRound,
  readRound,
  viewOfRound,
  type BudgetRoundView,
  type RoundAtMoment,
} from './round-view'
import { NOT_ON_THE_LIST, passWarning, type ActToConfirm } from './words'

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
    /** The line row, which is one version of an article: its amount is what is answered. */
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
    /** The version of the vote as the voter read it: no amount changed since is answered. */
    version: id('Укажите версию бюджета, на которую отвечаете (EARS-1020).'),
    comment,
  })
  .superRefine(checkComment)

/** The articles whoever acts has been told would pass at once, and agrees to (EARS-1029). */
const passAccepted = z
  .array(id('Подтвердите статьи их номерами строк (EARS-1029).'), {
    error: 'Подтверждённые статьи передайте списком (EARS-1029).',
  })
  .default([])

const ballotSchema = z
  .strictObject({
    /** The answer to every open item that `answers` does not name (EARS-1019). */
    whole: wholeSchema.optional(),
    answers: z
      .array(answerSchema, { error: 'Передайте ответы списком (EARS-1018).' })
      .refine(
        (answers) => new Set(answers.map(({ lineId }) => lineId)).size === answers.length,
        'На одну строку ответили дважды (EARS-1018).',
      )
      .default([]),
    passAccepted,
  })
  .superRefine(({ whole, answers }, context) => {
    const refuse = (message: string) => context.addIssue({ code: 'custom', message })
    if (whole === undefined && answers.length === 0) refuse('Нет ни одного ответа (EARS-1018).')
    if (whole?.answer === 'objection' && answers.length > 0) {
      refuse(
        'Возражение против бюджета целиком относится к каждой открытой строке: чтобы ответить ' +
          'на часть строк иначе, ответьте на каждую отдельно (EARS-1019).',
      )
    }
  })

const replySchema = z.strictObject({
  body: z
    .string({ error: 'Ответ на возражение — текст (EARS-1027).' })
    .trim()
    .min(1, 'Напишите ответ на возражение (EARS-1027).'),
  passAccepted,
})
export type BudgetReplyInput = z.input<typeof replySchema>

const liftSchema = z.strictObject({ passAccepted })
export type BudgetLiftInput = z.input<typeof liftSchema>

export type BudgetBallotInput = z.input<typeof ballotSchema>
type Ballot = z.output<typeof ballotSchema>

/** What an act would do at once, told before it is made (EARS-1029). */
export type BudgetPassCheck = {
  /** The articles that would pass with it; `lineId` is what the act then confirms. */
  passes: { lineId: number; articleName: string }[]
  /** The same in words; null when nothing would pass. */
  message: string | null
}

/** What an answer would do, told before it is given. */
export type BudgetVotesCheck = BudgetPassCheck & {
  /** The voter's own earlier answers that the one to the whole budget would replace. */
  replaces: { lineId: number; articleName: string; answer: FinanceVoteAnswer }[]
}

const NOT_DONE: Record<ActToConfirm, string> = {
  vote: 'Голос ещё не записан.',
  lift: 'Возражение ещё не снято.',
  reply: 'Ответ ещё не записан.',
}

/** The act would make an article pass that whoever makes it has not confirmed (EARS-1029). */
export class FinancePassRefusal extends FinanceRefusal {
  constructor(act: ActToConfirm, articles: readonly string[]) {
    super(`${NOT_DONE[act]} ${passWarning(act, articles)} Подтвердите, если согласны.`)
    this.name = 'FinancePassRefusal'
  }
}

type Passing = BudgetPassCheck['passes']

const checkOf = (act: ActToConfirm, passes: Passing): BudgetPassCheck => ({
  passes,
  message:
    passes.length === 0
      ? null
      : passWarning(
          act,
          passes.map(({ articleName }) => articleName),
        ),
})

function assertConfirmed(act: ActToConfirm, passes: Passing, confirmed: readonly number[]): void {
  if (passes.every(({ lineId }) => confirmed.includes(lineId))) return
  throw new FinancePassRefusal(
    act,
    passes.map(({ articleName }) => articleName),
  )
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
    const { passes, changed } = await countBallot(tx, actor, await readRound(tx, roundId), ballot)
    return {
      ...checkOf('vote', passes),
      replaces: changed.flatMap(({ lineId, articleName, byWhole, before }) =>
        byWhole && before !== null ? [{ lineId, articleName, answer: before }] : [],
      ),
    }
  })
}

/**
 * Give or change the answers of whoever is signed in, to the whole budget or to some of
 * its open items, all in one act. An answer already given in the same words is left as it is,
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
    const { voterId, changed, passes } = await countBallot(tx, actor, locked, ballot)
    assertConfirmed('vote', passes, ballot.passAccepted)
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

/** The answers of a ballot that are new, and the articles that pass with them. */
async function countBallot(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  { whole, answers }: Ballot,
): Promise<{ voterId: number; changed: ChangedAnswer[]; passes: Passing }> {
  const { result } = held
  const voterId = await requireVoter(tx, actor, held)
  assertOpen(result, VOTE_REFUSED)
  const lines = await linesOf(tx, held)
  for (const { lineId } of answers) requireOpenLine(held, lines, lineId, VOTE_REFUSED)
  const open = lines.filter(({ id }) =>
    result.items.some((item) => item.status === 'open' && item.lineId === id),
  )
  const isNamed = (line: FinanceBudgetLineRow) => answers.some(({ lineId }) => lineId === line.id)
  const changedSince = open.find(
    (line) => whole !== undefined && !isNamed(line) && itemOf(held, line)!.version > whole.version,
  )
  if (changedSince !== undefined) throw changedAmount(held, changedSince, VOTE_REFUSED)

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
  const changed = open.flatMap((line): ChangedAnswer[] => {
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

  const given = changed.map(({ lineId, answer }) => ({
    act: 'vote' as const,
    voterId,
    lineId,
    answer,
  }))
  return { voterId, changed, passes: await passingWith(tx, held, lines, given) }
}

/** The articles these acts would make pass at the moment they are asked about. */
async function passingWith(
  tx: PlatformTx,
  { budget, round, now, result }: RoundAtMoment,
  lines: readonly FinanceBudgetLineRow[],
  acts: readonly GivenAct[],
): Promise<Passing> {
  const facts = (await loadBudgetFacts(budget.id, { db: tx }))!
  const proposal = facts.proposals.find((one) => one.round?.id === round.id)!
  const keys = itemsPassingWith(proposal, acts, now)
  return result.items
    .filter(({ key }) => keys.includes(key))
    .map(({ lineId }) => ({
      lineId: lineId!,
      articleName: lines.find(({ id }) => id === lineId)!.articleName!,
    }))
}

const REPLY_REFUSED = 'Ответ не записан'

/** What `replyToObjection` would do now, refusals included. Writes nothing. */
export async function checkObjectionReply(
  actor: FinanceActor,
  voteId: number,
): Promise<BudgetPassCheck> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const held = await readRound(tx, await roundOfVote(tx, voteId))
    return checkOf('reply', (await countReply(tx, actor, held, voteId)).passes)
  })
}

/** Who replies, once it is known that they may, and the articles that pass with it. */
async function countReply(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  voteId: number,
): Promise<{ authorId: number; passes: Passing }> {
  const author = await requireBudgetAuthor(tx, actor, held.budget, 'на возражения отвечает')
  const lines = await requireOpenObjection(tx, held, voteId, REPLY_REFUSED)
  return {
    authorId: author.id,
    passes: await passingWith(tx, held, lines, [{ act: 'reply', voteId }]),
  }
}

/** Reply in writing to a standing objection; a further reply may follow (EARS-1027). */
export async function replyToObjection(
  actor: FinanceActor,
  voteId: number,
  input: BudgetReplyInput,
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const reply = parseOrRefuse(replySchema, input, REPLY_REFUSED)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    const { authorId, passes } = await countReply(tx, actor, locked, voteId)
    assertConfirmed('reply', passes, reply.passAccepted)
    await tx
      .insert(financeBudgetReply)
      .values({ voteId, authorMemberId: authorId, body: reply.body, repliedAt: locked.now })
    return viewOfRound(tx, locked.round.id, locked.now)
  })
}

const LIFT_REFUSED = 'Возражение не снято'

/** What `liftObjection` would do now, refusals included. Writes nothing. */
export async function checkObjectionLift(
  actor: FinanceActor,
  voteId: number,
): Promise<BudgetPassCheck> {
  assertVotedBudgetReadAccess(actor)
  return platformReadTransaction(async (tx) => {
    const held = await readRound(tx, await roundOfVote(tx, voteId))
    return checkOf('lift', await countLift(tx, actor, held, voteId))
  })
}

/** The articles that pass with it, once it is known that this person may lift it. */
async function countLift(
  tx: PlatformTx,
  actor: FinanceActor,
  held: RoundAtMoment,
  voteId: number,
): Promise<Passing> {
  await requireObjector(tx, actor, held, voteId)
  const lines = await requireOpenObjection(tx, held, voteId, LIFT_REFUSED)
  return passingWith(tx, held, lines, [{ act: 'lift', voteId }])
}

/** «Снимаю возражение»: from then on it counts as an abstention (EARS-1027). */
export async function liftObjection(
  actor: FinanceActor,
  voteId: number,
  input: BudgetLiftInput = {},
): Promise<BudgetRoundView> {
  assertVotedBudgetReadAccess(actor)
  const { passAccepted } = parseOrRefuse(liftSchema, input, LIFT_REFUSED)
  return platformTransaction(financeAuditContext(actor), async (tx) => {
    const locked = await lockRound(tx, await roundOfVote(tx, voteId))
    assertConfirmed('lift', await countLift(tx, actor, locked, voteId), passAccepted)
    await tx
      .insert(financeBudgetReaction)
      .values({ voteId, kind: 'objection_withdrawn', reactedAt: locked.now })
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
  const member = await requireMember(tx, actor, 'возражение снимает тот, кто его высказал')
  const [vote] = await tx
    .select({ memberId: financeBudgetVoter.memberId })
    .from(financeBudgetVote)
    .innerJoin(financeBudgetVoter, eq(financeBudgetVoter.id, financeBudgetVote.voterId))
    .where(eq(financeBudgetVote.id, voteId))
  if (vote.memberId !== member.id) {
    throw new FinanceAccessRefusal(
      `Бюджет «${budget.name}»: снять возражение может только тот, кто его высказал (EARS-1027).`,
    )
  }
}

/** Refuse an act on what is no standing objection to an open amount; the lines of the vote. */
async function requireOpenObjection(
  tx: PlatformTx,
  held: RoundAtMoment,
  voteId: number,
  refused: string,
): Promise<FinanceBudgetLineRow[]> {
  assertOpen(held.result, refused)
  const lines = await linesOf(tx, held)
  const [vote] = await tx.select().from(financeBudgetVote).where(eq(financeBudgetVote.id, voteId))
  const { standing } = requireOpenLine(held, lines, vote.lineId!, refused)
  if (!standing.some((one) => one.voteId === voteId)) {
    throw new FinanceRefusal(
      `${refused}: это не возражение, или его уже изменили либо сняли (EARS-1027).`,
    )
  }
  return lines
}

/** Every version of every article of the vote. */
const linesOf = (tx: PlatformTx, { round }: RoundAtMoment) =>
  tx
    .select()
    .from(financeBudgetLine)
    .where(eq(financeBudgetLine.roundId, round.id))
    .orderBy(asc(financeBudgetLine.id))

const itemOf = ({ result }: RoundAtMoment, { categoryId }: FinanceBudgetLineRow) =>
  result.items.find(({ key }) => key === lineKey(categoryId))

/** The article of a line, if it is open and the line is the amount voted on (EARS-1020, 1029). */
function requireOpenLine(
  held: RoundAtMoment,
  lines: readonly FinanceBudgetLineRow[],
  lineId: number,
  refused: string,
): ItemResult {
  const line = lines.find(({ id }) => id === lineId)
  const item = line && itemOf(held, line)
  if (line === undefined || item === undefined) {
    throw new FinanceRefusal(`${refused}: строки #${lineId} в этом голосовании нет (EARS-1018).`)
  }
  if (item.status === 'removed') {
    throw new FinanceRefusal(
      `${refused}: статью «${line.articleName}» автор снял с голосования (EARS-1022).`,
    )
  }
  if (item.status !== 'open') {
    throw new FinanceRefusal(
      `${refused}: статья «${line.articleName}» уже согласована, и по ней ничего не изменится ` +
        '(EARS-1020, EARS-1029).',
    )
  }
  if (item.lineId !== line.id) throw changedAmount(held, line, refused)
  return item
}

function changedAmount(
  held: RoundAtMoment,
  line: FinanceBudgetLineRow,
  refused: string,
): FinanceRefusal {
  const amount = formatMinorUnits(itemOf(held, line)!.amount!, held.budget.currency)
  return new FinanceRefusal(
    `${refused}: сумму статьи «${line.articleName}» изменили после того, как вы открыли ` +
      `страницу. Теперь это ${amount}: посмотрите её и ответьте заново (EARS-1020).`,
  )
}

async function roundOfVote(tx: PlatformTx, voteId: number): Promise<number> {
  const [vote] = await tx
    .select({ roundId: financeBudgetVote.roundId })
    .from(financeBudgetVote)
    .where(eq(financeBudgetVote.id, voteId))
  if (vote === undefined) throw new FinanceRefusal(`Возражения #${voteId} нет.`)
  return vote.roundId
}
