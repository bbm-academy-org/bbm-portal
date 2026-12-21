/**
 * What a vote has decided — spec 746 EARS-1025…1031, 1035 (issue #765).
 *
 * PURE: recorded facts and a moment go in, results come out. Nothing here reads a
 * clock, a database or the settings row, and nothing returned is stored, so a
 * result that arrives by time needs no scheduler and two readers never disagree.
 * The facts come from `./facts`.
 *
 * Every boundary is half-open: at the very moment a period ends it is already
 * over. A vote at the deadline is too late, and 48 hours after the first reply
 * the objection is answered. Facts recorded after `now` do not exist yet, so the
 * same facts can be asked about any past moment.
 *
 * Here are items, amounts in force and states of an INITIAL proposal and the
 * single result of any other. Applying an accepted change is #772, the overall
 * limit is #774.
 */
import type {
  FinanceProposalKind,
  FinanceReactionKind,
  FinanceVoteAnswer,
} from '@/lib/platform/db/schema/finance/finance-budget-proposal'

import type { ApprovalSettings } from './settings'

const DAY_MS = 24 * 60 * 60 * 1000
const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000

/** The key of the one item of a change or limit proposal (EARS-1025). */
export const WHOLE_PROPOSAL = 'whole'
/** The key of the line «Резерв»; any other line's key is its article's id. */
export const RESERVE_LINE = 'reserve'

// ── facts ────────────────────────────────────────────────────────────────────

export type VoteFacts = {
  id: number
  voterId: number
  /** The key of the item it answers. */
  item: string
  answer: FinanceVoteAnswer
  votedAt: Date
  replies: readonly { id: number; repliedAt: Date }[]
  reactions: readonly { id: number; kind: FinanceReactionKind; reactedAt: Date }[]
}

export type ItemFacts = {
  key: string
  /** Null for the one item of a change or limit proposal. */
  amount: bigint | null
}

export type RoundFacts = {
  id: number
  number: 1 | 2
  openedAt: Date
  /** The Moscow calendar day at whose end the voting stops. */
  deadlineOn: string
  withdrawnAt: Date | null
  givenUpAt: Date | null
  items: readonly ItemFacts[]
  votes: readonly VoteFacts[]
}

export type ProposalFacts = {
  kind: FinanceProposalKind
  /** The money an initial proposal distributes; null for the other kinds. */
  total: bigint | null
  /** The last day of the budget's period; null for a limit proposal. */
  lastDay: string | null
  /** The proposal's OWN settings, copied when its first round opened (EARS-1048). */
  settings: Pick<ApprovalSettings, 'replyDays' | 'reactionDays'>
  /** The voter list of every round (EARS-1041). */
  voterIds: readonly number[]
  /** In order; empty for a draft. */
  rounds: readonly RoundFacts[]
}

export type BudgetFacts = {
  lastDay: string
  /** The day of a closing without a vote (EARS-1040). */
  closedOn: string | null
  /** Every proposal of the budget, drafts too, oldest first. */
  proposals: readonly ProposalFacts[]
}

// ── results ──────────────────────────────────────────────────────────────────

/** What a result is owed to: an act somebody made, or the clock («Итог по сроку»). */
export type ResultCause =
  { cause: 'time' } | { cause: 'act'; act: 'vote' | 'reply' | 'reaction'; id: number }

type ObjectionStatus = 'answered' | 'replied' | 'rejected' | 'no_reply'

/** An objection its voter has neither changed nor lifted (EARS-1027). */
export type StandingObjection = {
  voteId: number
  status: ObjectionStatus
  /** Until when «Ответ не снимает возражение» is accepted; null when it is not offered. */
  rejectUntil: Date | null
  /**
   * Until when a reply still counts, as the votes stand (EARS-1028). A rejected objection
   * can be lifted for the same time: `awaitedBy` says whose word it is. Null when it waits
   * for nobody or for the word of `rejectUntil`.
   */
  replyUntil: Date | null
}

/**
 * Whose word decides about an objection now; null when nobody's does (EARS-1027, 1028). A
 * rejection holds for the objection, so a further reply after it leaves one act that
 * answers the objection: the objector lifting it.
 */
export function awaitedBy(
  { status, rejectUntil, replyUntil }: StandingObjection,
  said: {
    replies: readonly { id: number }[]
    reactions: readonly { kind: string; replyId: number | null }[]
  },
): 'author' | 'objector' | null {
  if (rejectUntil === null && replyUntil === null) return null
  if (status !== 'rejected') return status === 'replied' ? 'objector' : 'author'
  const last = said.replies.at(-1)
  const refused = said.reactions.some(
    ({ kind, replyId }) => kind === 'reply_rejected' && replyId === last?.id,
  )
  return last === undefined || refused ? 'author' : 'objector'
}

/** The answer of a voter that counts (EARS-1020); a lifted objection is an abstention. */
export type StandingAnswer = { voterId: number; voteId: number; answer: FinanceVoteAnswer }

export type ItemResult = {
  key: string
  amount: bigint | null
  /**
   * Whether an act on this item still counts: on every item until the deadline, then
   * only on one whose answering stage is running (EARS-1028).
   */
  open: boolean
  voters: number
  needed: number
  yes: number
  /** Standing objections, the answered ones too. */
  objections: number
  standing: StandingObjection[]
  /** The objections among them that nothing has answered. */
  unanswered: number
  abstentions: number
  silent: number
  /** One per voter who has answered: what the counts above are counted from. */
  answers: StandingAnswer[]
  /** The state of an article while a round runs (spec 746 «States»). */
  state: 'objection' | 'replied' | 'no_majority' | 'majority'
  /** Null until the round has its result. */
  accepted: boolean | null
  /** Why it was not accepted; empty otherwise. */
  reasons: ('no_majority' | 'objection_unanswered')[]
}

export type RoundResult = {
  id: number
  number: 1 | 2
  stage: 'voting' | 'answering' | 'finished' | 'withdrawn'
  deadline: Date
  finishedAt: Date | null
  finishedBy: ResultCause | null
  /** In the answering stage: the moment its result comes at the latest, whoever still acts. */
  latestResultAt: Date | null
  items: ItemResult[]
}

export type ProposalLine = {
  key: string
  amount: bigint
  status: 'in_vote' | 'accepted' | 'not_accepted'
}

export type ProposalResult = {
  kind: FinanceProposalKind
  state:
    'draft' | 'voting' | 'answering' | 'accepted' | 'partly_accepted' | 'not_accepted' | 'withdrawn'
  /** From the opening of the first round until the proposal is over. */
  open: boolean
  overAt: Date | null
  /** «Ждёт решения о повторном раунде». */
  awaitsRepeatDecision: boolean
  rounds: RoundResult[]
  /** The lines still in an initial proposal, with their latest amounts. */
  lines: ProposalLine[]
}

export type BudgetMoney = {
  total: bigint
  inForce: bigint
  /** In the first round, so nothing is decided about it yet. */
  inVote: bigint
  /** «Не согласовано»: refused by the first round while the proposal is open. */
  notAgreed: bigint
  /** «Не распределено». */
  undistributed: bigint
}

export type BudgetResult = {
  state: 'draft' | 'in_approval' | 'approved' | 'partly_approved' | 'not_approved' | 'closed'
  /** The sum of the amounts in force; null until something is. */
  limit: bigint | null
  inForce: { key: string; amount: bigint }[]
  /** Null for a draft: its money is in its own lines, which nobody has voted on. */
  money: BudgetMoney | null
  proposals: ProposalResult[]
}

// ── the rules ────────────────────────────────────────────────────────────────

/** More than half of all voters on the list (EARS-1025). */
export function votesNeeded(voters: number): number {
  return Math.floor(voters / 2) + 1
}

/** The moment a Moscow calendar day ends. Moscow has kept UTC+3 all year since 2014. */
export function moscowDayEnd(day: string): Date {
  return new Date(moscowDayStart(day) + DAY_MS)
}

/** The Moscow calendar day of a moment, `YYYY-MM-DD`. */
export function moscowDayOf(moment: Date): string {
  return new Date(moment.getTime() + MOSCOW_OFFSET_MS).toISOString().slice(0, 10)
}

/** The calendar day `days` after `day`. */
export function daysAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

function moscowDayStart(day: string): number {
  return new Date(`${day}T00:00:00+03:00`).getTime()
}

/** The standing answer of one voter to one item. */
type Answer = {
  voteId: number
  answer: FinanceVoteAnswer
  firstReplyAt: number | null
  /** «Ответ не снимает возражение» was said to THIS objection, whatever its wording (EARS-1027). */
  rejected: boolean
}
type Ballots = Map<number, Answer>

type Act = {
  at: number
  order: number
  id: number
  kind: 'vote' | 'reply' | FinanceReactionKind
  vote: VoteFacts
}

type Clock = {
  repeat: boolean
  deadline: number
  /** A first reply is accepted before this moment (EARS-1028). */
  replyUntil: number
  reactionMs: number
}

/** Until when the objector may reject a reply: from the FIRST reply, or the deadline if later. */
function rejectUntil(firstReplyAt: number, clock: Clock): number {
  return Math.max(firstReplyAt + clock.reactionMs, clock.deadline)
}

/** EARS-1027. A changed or withdrawn objection is no longer one and never gets here. */
function objectionStatus(answer: Answer, at: number, clock: Clock): ObjectionStatus {
  if (clock.repeat) return answer.firstReplyAt === null ? 'no_reply' : 'answered'
  if (answer.rejected) return 'rejected'
  if (answer.firstReplyAt === null) return 'no_reply'
  return at >= rejectUntil(answer.firstReplyAt, clock) ? 'answered' : 'replied'
}

function openObjections(ballots: Ballots, at: number, clock: Clock): Answer[] {
  return [...ballots.values()].filter(
    (answer) => answer.answer === 'objection' && objectionStatus(answer, at, clock) !== 'answered',
  )
}

function yesVotes(ballots: Ballots): number {
  return [...ballots.values()].filter(
    ({ answer }) => answer === 'yes' || answer === 'yes_with_wish',
  ).length
}

function apply(ballots: Ballots, act: Act, clock: Clock): void {
  const { vote } = act
  const standing = ballots.get(vote.voterId)
  if (act.kind === 'vote') {
    ballots.set(vote.voterId, {
      voteId: vote.id,
      answer: vote.answer,
      // A reworded objection needs a reply of its own; a rejection said before it stays.
      // One raised after any other answer, or after a withdrawal, is a new objection.
      firstReplyAt: null,
      rejected:
        vote.answer === 'objection' && standing?.answer === 'objection' && standing.rejected,
    })
    return
  }
  // A reply or a reaction to an answer that has been replaced or withdrawn since.
  if (standing?.voteId !== vote.id || standing.answer !== 'objection') return
  if (act.kind === 'reply') standing.firstReplyAt ??= act.at
  if (act.kind === 'objection_withdrawn') standing.answer = 'abstention'
  if (
    act.kind === 'reply_rejected' &&
    !clock.repeat &&
    standing.firstReplyAt !== null &&
    act.at < rejectUntil(standing.firstReplyAt, clock)
  ) {
    standing.rejected = true
  }
}

function causeOf(act: Act): ResultCause {
  const kind = act.kind === 'vote' || act.kind === 'reply' ? act.kind : 'reaction'
  return { cause: 'act', act: kind, id: act.id }
}

/** The acts of one moment together: one act may answer several items (EARS-1019). */
function byMoment(acts: readonly Act[]): Act[][] {
  const moments: Act[][] = []
  for (const act of acts) {
    const last = moments.at(-1)
    if (last !== undefined && last[0].at === act.at) last.push(act)
    else moments.push([act])
  }
  return moments
}

type Settled = { at: number; by: ResultCause }

/**
 * The answering stage of one item that has its majority (EARS-1028): plays the
 * acts and the clock forward from the deadline until every objection is answered
 * or one of them no longer can be. Null: still running at `now`.
 */
function settle(ballots: Ballots, acts: readonly Act[], clock: Clock, now: number): Settled | null {
  const moments = byMoment(acts)
  let current: Settled = { at: clock.deadline, by: { cause: 'time' } }
  for (;;) {
    const open = openObjections(ballots, current.at, clock)
    if (open.length === 0) return current
    const waits = open.map((answer) =>
      answer.firstReplyAt !== null && !answer.rejected
        ? { until: rejectUntil(answer.firstReplyAt, clock), fails: false }
        : { until: clock.replyUntil, fails: true },
    )
    if (waits.some((wait) => wait.fails && wait.until <= current.at)) return current

    const nextTime = Math.min(...waits.map((wait) => wait.until))
    const next = moments[0]
    if (next !== undefined && next[0].at < nextTime) {
      moments.shift()
      for (const act of next) apply(ballots, act, clock)
      current = { at: next[0].at, by: causeOf(next[next.length - 1]) }
    } else if (nextTime <= now) {
      current = { at: nextTime, by: { cause: 'time' } }
    } else {
      return null
    }
  }
}

const ACT_ORDER = { vote: 0, reply: 1, reply_rejected: 2, objection_withdrawn: 2 } as const

/** The recorded acts that count, in the order they happened. */
function actsOf(round: RoundFacts, voters: ReadonlySet<number>, until: number): Act[] {
  const keys = new Set(round.items.map((item) => item.key))
  const acts: Act[] = []
  const add = (kind: Act['kind'], id: number, at: Date, vote: VoteFacts) =>
    acts.push({ kind, id, at: at.getTime(), order: ACT_ORDER[kind], vote })
  for (const vote of round.votes) {
    if (!voters.has(vote.voterId) || !keys.has(vote.item)) continue
    add('vote', vote.id, vote.votedAt, vote)
    for (const reply of vote.replies) add('reply', reply.id, reply.repliedAt, vote)
    for (const reaction of vote.reactions) add(reaction.kind, reaction.id, reaction.reactedAt, vote)
  }
  return acts
    .filter((act) => act.at <= until)
    .sort((a, b) => a.at - b.at || a.order - b.order || a.id - b.id)
}

function evaluateRound(facts: ProposalFacts, given: RoundFacts, nowDate: Date): RoundResult {
  // A line of zero is left out of the vote (EARS-1015, 1030).
  const round = { ...given, items: given.items.filter((item) => item.amount !== 0n) }
  const withdrawnAt = round.withdrawnAt?.getTime() ?? Infinity
  // A withdrawal ends the round where it stood, unless the result was there first.
  const now = Math.min(nowDate.getTime(), withdrawnAt)
  const voters = new Set(facts.voterIds)
  const deadline = moscowDayEnd(round.deadlineOn).getTime()
  const clock: Clock = {
    repeat: round.number === 2,
    deadline,
    replyUntil: deadline + facts.settings.replyDays * DAY_MS,
    reactionMs: facts.settings.reactionDays * DAY_MS,
  }
  const needed = votesNeeded(voters.size)
  const ballots = new Map<string, Ballots>(round.items.map((item) => [item.key, new Map()]))
  const acts = actsOf(round, voters, now)

  const result = (
    stage: RoundResult['stage'],
    settled: Settled | null,
    at: number,
    isOpen: (key: string) => boolean = () => false,
  ) => ({
    id: round.id,
    number: round.number,
    stage,
    deadline: new Date(deadline),
    finishedAt: settled === null ? null : new Date(settled.at),
    finishedBy: settled === null ? null : settled.by,
    latestResultAt: null as Date | null,
    items: round.items.map((item) =>
      itemResult(item, ballots.get(item.key)!, {
        voters: voters.size,
        at,
        clock,
        finished: settled !== null,
        open: isOpen(item.key),
      }),
    ),
  })
  const running = (stage: 'voting' | 'answering', isOpen: (key: string) => boolean): RoundResult =>
    withdrawnAt <= nowDate.getTime()
      ? result('withdrawn', null, now)
      : result(stage, null, now, isOpen)

  // Until the deadline: the round ends early once everybody has answered every
  // item and no objection is unanswered (EARS-1029).
  for (const moment of byMoment(acts.filter((act) => act.at < deadline))) {
    for (const act of moment) apply(ballots.get(act.vote.item)!, act, clock)
    const at = moment[0].at
    const complete = [...ballots.values()].every(
      (item) => item.size === voters.size && openObjections(item, at, clock).length === 0,
    )
    if (complete) return result('finished', { at, by: causeOf(moment[moment.length - 1]) }, at)
  }
  if (now < deadline) return running('voting', () => true)

  // From the deadline on only an item with a majority and an unanswered objection waits.
  const late = acts.filter((act) => act.at >= deadline && act.kind !== 'vote')
  let last: Settled = { at: deadline, by: { cause: 'time' } }
  const waiting = new Set<string>()
  for (const item of round.items) {
    const own = ballots.get(item.key)!
    if (yesVotes(own) < needed) continue
    const settled = settle(
      own,
      late.filter((act) => act.vote.item === item.key),
      clock,
      now,
    )
    if (settled === null) waiting.add(item.key)
    else if (settled.at > last.at) last = settled
  }
  if (waiting.size === 0) return result('finished', last, last.at)
  const answering = running('answering', (key) => waiting.has(key))
  if (answering.stage !== 'answering') return answering
  const latest = Math.max(...[...waiting].map((key) => latestEnd(ballots.get(key)!, now, clock)))
  return { ...answering, latestResultAt: new Date(latest) }
}

/** The end of an answering stage that uses all of its time, as its objections stand now. */
function latestEnd(ballots: Ballots, now: number, clock: Clock): number {
  const ends = openObjections(ballots, now, clock).map((answer) => {
    // Rejected, or it may still be: then it waits for a further reply to the end of that time.
    if (answer.rejected) return clock.replyUntil
    if (answer.firstReplyAt !== null) {
      return Math.max(rejectUntil(answer.firstReplyAt, clock), clock.replyUntil)
    }
    return clock.replyUntil + (clock.repeat ? 0 : clock.reactionMs)
  })
  return Math.max(...ends)
}

function itemResult(
  item: ItemFacts,
  ballots: Ballots,
  context: { voters: number; at: number; clock: Clock; finished: boolean; open: boolean },
): ItemResult {
  const { voters, clock, finished } = context
  const answers = [...ballots.values()]
  const needed = votesNeeded(voters)
  const yes = yesVotes(ballots)
  const open = openObjections(ballots, context.at, clock)
  const standing = answers
    .filter(({ answer }) => answer === 'objection')
    .map((answer): StandingObjection => {
      const status = objectionStatus(answer, context.at, clock)
      const waitsForAuthor = status === 'no_reply' || status === 'rejected'
      return {
        voteId: answer.voteId,
        status,
        rejectUntil:
          context.open && status === 'replied'
            ? new Date(rejectUntil(answer.firstReplyAt!, clock))
            : null,
        // Only an article with a majority has an answering stage after the deadline.
        replyUntil:
          context.open && waitsForAuthor
            ? new Date(yes >= needed ? clock.replyUntil : clock.deadline)
            : null,
      }
    })
  const reasons: ItemResult['reasons'] = []
  if (finished && yes < needed) reasons.push('no_majority')
  if (finished && open.length > 0) reasons.push('objection_unanswered')
  return {
    key: item.key,
    amount: item.amount,
    open: context.open,
    voters,
    needed,
    yes,
    objections: standing.length,
    standing,
    unanswered: open.length,
    abstentions: answers.filter(({ answer }) => answer === 'abstention').length,
    silent: voters - answers.length,
    answers: [...ballots].map(([voterId, { voteId, answer }]) => ({ voterId, voteId, answer })),
    state: runningState(open, yes >= needed, context.at, clock),
    accepted: finished ? reasons.length === 0 : null,
    reasons,
  }
}

function runningState(
  open: readonly Answer[],
  majority: boolean,
  at: number,
  clock: Clock,
): ItemResult['state'] {
  if (open.some((answer) => objectionStatus(answer, at, clock) !== 'replied')) return 'objection'
  if (open.length > 0) return 'replied'
  return majority ? 'majority' : 'no_majority'
}

/** The rounds, the result and the state of one proposal at `now`. */
export function evaluateProposal(facts: ProposalFacts, now: Date): ProposalResult {
  const opened = facts.rounds.filter((round) => round.openedAt <= now)
  const rounds = opened.map((round) => evaluateRound(facts, round, now))
  const base = { kind: facts.kind, rounds, awaitsRepeatDecision: false, overAt: null }
  const [first, repeat] = rounds
  if (first === undefined) return { ...base, state: 'draft', open: false, lines: [] }

  const initial = facts.kind === 'initial'
  const lines = initial ? linesOf(first, repeat) : []
  const last = repeat ?? first
  if (last.stage === 'voting' || last.stage === 'answering') {
    return { ...base, state: last.stage, open: true, lines }
  }
  if (first.stage === 'withdrawn') {
    return { ...base, state: 'withdrawn', open: false, overAt: opened[0].withdrawnAt, lines }
  }

  // A withdrawn repeat round leaves the state the first round gave (EARS-1021).
  const accepted = initial
    ? lines.map((line) => line.status === 'accepted')
    : first.items.map((item) => item.accepted === true)
  const byFirst = first.items.map((item) => item.accepted === true)
  const state = stateOf(last.stage === 'withdrawn' ? byFirst : accepted)
  if (!initial || repeat !== undefined || state === 'accepted') {
    const overAt = last.stage === 'withdrawn' ? opened[1].withdrawnAt : last.finishedAt
    return { ...base, state, open: false, overAt, lines }
  }

  // The first round left something out: over once the repeat round is given up or
  // the budget's last day has passed.
  const ends = [opened[0].givenUpAt, facts.lastDay === null ? null : moscowDayEnd(facts.lastDay)]
    .filter((end) => end !== null)
    .map((end) => Math.max(end.getTime(), first.finishedAt!.getTime()))
  const end = Math.min(...ends)
  const over = end <= now.getTime()
  return {
    ...base,
    state,
    open: !over,
    overAt: over ? new Date(end) : null,
    awaitsRepeatDecision: !over,
    lines,
  }
}

/**
 * Whether these answers of one voter, given at `now`, would end the round (EARS-1029).
 * Asked before they are recorded, of the same rules that will read them afterwards.
 */
export function votesWouldEnd(
  facts: BudgetFacts,
  roundId: number,
  given: readonly Pick<VoteFacts, 'voterId' | 'item' | 'answer'>[],
  now: Date,
): boolean {
  if (given.length === 0) return false
  // Later than any recorded vote, also one of this very moment.
  const votes = given.map((vote, index): VoteFacts => ({
    ...vote,
    id: Number.MAX_SAFE_INTEGER - index,
    votedAt: now,
    replies: [],
    reactions: [],
  }))
  return wouldEnd(facts, roundId, (recorded) => [...recorded, ...votes], now)
}

/** The same of what the objector says at `now`: the objection lifted, or the reply rejected. */
export function reactionWouldEnd(
  facts: BudgetFacts,
  roundId: number,
  { voteId, kind }: { voteId: number; kind: FinanceReactionKind },
  now: Date,
): boolean {
  const said = { id: Number.MAX_SAFE_INTEGER, kind, reactedAt: now }
  const after = (vote: VoteFacts): VoteFacts =>
    vote.id === voteId ? { ...vote, reactions: [...vote.reactions, said] } : vote
  return wouldEnd(facts, roundId, (recorded) => recorded.map(after), now)
}

function wouldEnd(
  facts: BudgetFacts,
  roundId: number,
  change: (votes: readonly VoteFacts[]) => readonly VoteFacts[],
  now: Date,
): boolean {
  const proposal = facts.proposals.find(({ rounds }) => rounds.some(({ id }) => id === roundId))
  if (proposal === undefined) throw new Error(`Round #${roundId} is not among these facts.`)
  const rounds = proposal.rounds.map((round) =>
    round.id === roundId ? { ...round, votes: change(round.votes) } : round,
  )
  const after = evaluateProposal({ ...proposal, rounds }, now)
  return after.rounds.some(({ id, stage }) => id === roundId && stage === 'finished')
}

function stateOf(accepted: readonly boolean[]): 'accepted' | 'partly_accepted' | 'not_accepted' {
  if (accepted.every(Boolean)) return 'accepted'
  return accepted.some(Boolean) ? 'partly_accepted' : 'not_accepted'
}

/**
 * The lines of an initial proposal after its rounds. A line the first round did
 * not accept takes its amount and result from the repeat round; one the repeat
 * round does not have was set to zero and has left the proposal (EARS-1030).
 */
function linesOf(first: RoundResult, repeat: RoundResult | undefined): ProposalLine[] {
  const firstLines = first.items.map((item) => toLine(item, first.stage))
  if (repeat === undefined) return firstLines
  return firstLines.flatMap((line) => {
    if (line.status === 'accepted') return [line]
    const again = repeat.items.find((item) => item.key === line.key)
    if (again === undefined) return []
    return [toLine(again, 'finished')]
  })
}

function toLine(item: ItemResult, stage: RoundResult['stage']): ProposalLine {
  const decided = stage === 'finished' || stage === 'withdrawn'
  const status = decided ? (item.accepted === true ? 'accepted' : 'not_accepted') : 'in_vote'
  return { key: item.key, amount: item.amount ?? 0n, status }
}

/** The state, the limit and the money of one voted budget at `now` (EARS-1035). */
export function evaluateBudget(facts: BudgetFacts, now: Date): BudgetResult {
  const proposals = facts.proposals.map((proposal) => evaluateProposal(proposal, now))
  if (proposals.some(({ kind, state }) => kind !== 'initial' && state === 'accepted')) {
    // Amounts read without the accepted change would be wrong money, so none are given.
    throw new Error('An accepted change proposal is applied to a budget only since #772.')
  }

  const initial = facts.proposals.flatMap((proposal, index) =>
    proposal.kind === 'initial' ? [{ total: proposal.total, result: proposals[index] }] : [],
  )
  const inForceOf = (result: ProposalResult) =>
    result.lines.filter((line) => line.status === 'accepted')
  // At most one initial proposal ever has anything in force: no other opens after it.
  const current =
    initial.find(({ result }) => inForceOf(result).length > 0) ?? initial[initial.length - 1]
  const inForce = current === undefined ? [] : inForceOf(current.result)
  const limit = inForce.length === 0 ? null : sum(inForce)

  const running = proposals.some(({ state }) => state === 'voting' || state === 'answering')
  const closed =
    (facts.closedOn !== null && moscowDayStart(facts.closedOn) <= now.getTime()) ||
    (moscowDayEnd(facts.lastDay) <= now && !running)

  return {
    state: closed ? 'closed' : budgetState(current?.result),
    limit,
    inForce: inForce.map(({ key, amount }) => ({ key, amount })),
    money: current === undefined ? null : moneyOf(current.total, current.result),
    proposals,
  }
}

function budgetState(result: ProposalResult | undefined): BudgetResult['state'] {
  if (result === undefined) return 'draft'
  if (result.lines.some((line) => line.status === 'accepted')) {
    // While a repeat round runs its line is not accepted yet, so this stays «частично».
    return result.lines.every((line) => line.status === 'accepted') && !result.open
      ? 'approved'
      : 'partly_approved'
  }
  switch (result.state) {
    case 'draft':
    case 'withdrawn':
      return 'draft'
    case 'voting':
    case 'answering':
      return 'in_approval'
    default:
      return 'not_approved'
  }
}

function moneyOf(total: bigint | null, result: ProposalResult): BudgetMoney | null {
  if (total === null || result.state === 'draft') return null
  const of = (status: ProposalLine['status']) =>
    sum(result.lines.filter((line) => line.status === status))
  const inForce = of('accepted')
  const inVote = of('in_vote')
  // Once the proposal is over, the money of a refused line is nobody's again.
  const notAgreed = result.open ? of('not_accepted') : 0n
  return { total, inForce, inVote, notAgreed, undistributed: total - inForce - inVote - notAgreed }
}

function sum(lines: readonly { amount: bigint }[]): bigint {
  return lines.reduce((total, line) => total + line.amount, 0n)
}
