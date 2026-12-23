/**
 * What a vote has decided — spec 746 EARS-1025…1031, 1035 (issues #765, #788).
 *
 * PURE: recorded facts and a moment go in, results come out. Nothing here reads a
 * clock, a database or the settings row, and nothing returned is stored, so a
 * result that arrives by time needs no scheduler and two readers never disagree.
 * The facts come from `./facts`.
 *
 * Every item passes at its own moment. The acts and the clock are played forward
 * for each version of a line, up to the first moment EARS-1025 holds; whatever is
 * recorded later does not count for it.
 *
 * Every boundary is half-open: at the very moment a period ends it is already
 * over. So an item whose term ends has passed before an act of that moment, and 48
 * hours after the first reply the time to reconsider is over. One exception: an item
 * that passes when the budget's last day ends still counts (EARS-1023). Facts
 * recorded after `now` do not exist yet, so the same facts can be asked about any
 * past moment.
 *
 * Here are items, amounts in force and states of an INITIAL proposal and the
 * single result of any other. Applying an accepted change is #772, the overall
 * limit is #774.
 */
import type {
  FinanceProposalKind,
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
  answer: FinanceVoteAnswer
  votedAt: Date
  /** The author's replies, where the answer is an objection. */
  replies: readonly { id: number; repliedAt: Date }[]
  /** «Снимаю возражение». */
  liftings: readonly { id: number; liftedAt: Date }[]
}

/** What an item votes on: an amount, from the moment it was put to the vote (EARS-1016, 1022). */
export type LineVersionFacts = {
  /** The line row an answer points to; null for the one item of a change or limit proposal. */
  lineId: number | null
  version: number
  /** Zero takes the article out of the vote; null for a change or limit proposal. */
  amount: bigint | null
  putAt: Date
  /** The Moscow calendar day whose end is the end of the term; null for an amount of zero. */
  termEndsOn: string | null
  /** The answers given to THIS version. */
  votes: readonly VoteFacts[]
}

export type ItemFacts = {
  key: string
  /** Oldest first, never empty; the last one put is the one voted on. */
  versions: readonly LineVersionFacts[]
}

/** The one vote of a proposal. */
export type RoundFacts = {
  id: number
  openedAt: Date
  /** The moment it was cancelled (EARS-1021). */
  withdrawnAt: Date | null
  items: readonly ItemFacts[]
}

export type ProposalFacts = {
  kind: FinanceProposalKind
  /** The money an initial proposal distributes; null for the other kinds. */
  total: bigint | null
  /** The last day of the budget's period; null for a limit proposal. */
  lastDay: string | null
  /** The proposal's OWN settings, copied when its vote opened (EARS-1048). */
  settings: Pick<ApprovalSettings, 'votingDays' | 'reactionDays'>
  /** The voter list (EARS-1041). */
  voterIds: readonly number[]
  /** Null for a draft. */
  round: RoundFacts | null
}

export type BudgetFacts = {
  lastDay: string
  /** The day of a closing without a vote (EARS-1040). */
  closedOn: string | null
  /** Every proposal of the budget, drafts too, oldest first. */
  proposals: readonly ProposalFacts[]
}

// ── results ──────────────────────────────────────────────────────────────────

/** What passed an item: the act that did it, or the clock («Принято по сроку») and what ended. */
export type ResultCause =
  | { cause: 'time'; ended: 'term' | 'reconsideration' }
  | { cause: 'act'; act: 'vote' | 'reply' | 'lifting'; id: number }

/** An objection its voter has neither changed nor lifted (EARS-1027). */
export type StandingObjection = {
  voterId: number
  voteId: number
  /**
   * `no_reply`: waits for the author, as it is now worded. `replied`: the time to reconsider
   * runs. `answered`: it stands and is counted, and no longer holds the item.
   */
  status: 'no_reply' | 'replied' | 'answered'
  /**
   * The end of the time to reconsider, over or not; null until the author's first reply to
   * this voter at this amount. Set beside `no_reply` where the objection was reworded or
   * raised anew: it gets no new time.
   */
  reconsiderUntil: Date | null
}

/** The answer of a voter that counts (EARS-1020); a lifted objection is an abstention. */
export type StandingAnswer = { voterId: number; voteId: number; answer: FinanceVoteAnswer }

export type ItemResult = {
  key: string
  /** The version voted on or, once the item is closed, the one it closed with. */
  lineId: number | null
  version: number
  amount: bigint | null
  /**
   * `accepted`: passed and in force. `not_accepted`: left out by a cancelled vote or by the end
   * of the period. `removed`: set to zero inside the vote. Only an open item takes acts.
   */
  status: 'open' | 'accepted' | 'not_accepted' | 'removed'
  /** What an open item is at (spec 746 «States»); null once it is closed. */
  state: 'objection' | 'replied' | 'no_majority' | 'majority' | null
  /** The end of the term of this version; null for an amount of zero. */
  termEndsAt: Date | null
  /** The moment it was accepted, left out or removed; null while it is open. */
  closedAt: Date | null
  /** Null unless it is accepted. */
  passedBy: ResultCause | null
  voters: number
  needed: number
  yes: number
  /** Standing objections, the answered ones too. */
  objections: number
  standing: StandingObjection[]
  /** The objections among them that still hold the item. */
  unanswered: number
  abstentions: number
  silent: number
  /** One per voter who has answered: what the counts above are counted from. */
  answers: StandingAnswer[]
}

export type ProposalResult = {
  kind: FinanceProposalKind
  /** Null for a draft. */
  roundId: number | null
  state: 'draft' | 'voting' | 'accepted' | 'partly_accepted' | 'not_accepted' | 'withdrawn'
  /** From the opening of the vote until the proposal is over. */
  open: boolean
  overAt: Date | null
  /** When its vote was cancelled; null for a draft and for every other end. */
  withdrawnAt: Date | null
  /** From when an administrator may cancel the vote too (EARS-1021); null for a draft. */
  usualTermEndsAt: Date | null
  items: ItemResult[]
}

export type BudgetMoney = {
  total: bigint
  inForce: bigint
  /** «На голосовании»: the latest amounts of the open lines. */
  inVote: bigint
  /** «Не распределено»: all that is neither in force nor voted on. */
  undistributed: bigint
  /**
   * The part of it that is the amounts of the articles left out. The rest belongs to no
   * article: it was given up inside the vote (EARS-1022).
   */
  leftOut: bigint
}

export type BudgetResult = {
  state: 'draft' | 'in_approval' | 'partly_approved' | 'approved' | 'closed'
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

/** How many calendar days `to` is after `from`. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS
}

function moscowDayStart(day: string): number {
  return new Date(`${day}T00:00:00+03:00`).getTime()
}

type Answer = { voteId: number; answer: FinanceVoteAnswer; replied: boolean }

/** How one version stands: the answers that count and the times to reconsider that have begun. */
type Ballots = {
  answers: Map<number, Answer>
  /** By voter: the first reply to ANY objection of theirs to this version (EARS-1027). */
  firstReplies: Map<number, number>
}

type Act = {
  at: number
  kind: 'vote' | 'reply' | 'lifting'
  id: number
  vote: VoteFacts
}

type Rules = { voters: ReadonlySet<number>; needed: number; reactionMs: number }

/** Acts of one moment count in this order (spec 746 «Data model»). */
const ACT_ORDER = { vote: 0, reply: 1, lifting: 2 } as const

/** The acts of the voter list, in the order they happened. */
function actsOf(votes: readonly VoteFacts[], voters: ReadonlySet<number>): Act[] {
  return votes
    .filter((vote) => voters.has(vote.voterId))
    .flatMap((vote): Act[] => [
      { kind: 'vote', id: vote.id, at: vote.votedAt.getTime(), vote },
      ...vote.replies.map(({ id, repliedAt }): Act => ({
        kind: 'reply',
        id,
        at: repliedAt.getTime(),
        vote,
      })),
      ...vote.liftings.map(({ id, liftedAt }): Act => ({
        kind: 'lifting',
        id,
        at: liftedAt.getTime(),
        vote,
      })),
    ])
    .sort((a, b) => a.at - b.at || ACT_ORDER[a.kind] - ACT_ORDER[b.kind] || a.id - b.id)
}

function apply({ answers, firstReplies }: Ballots, { kind, at, vote }: Act): void {
  if (kind === 'vote') {
    // A reworded objection, or one raised anew, needs a reply of its own.
    answers.set(vote.voterId, { voteId: vote.id, answer: vote.answer, replied: false })
    return
  }
  if (vote.answer !== 'objection') return
  if (kind === 'reply' && !firstReplies.has(vote.voterId)) firstReplies.set(vote.voterId, at)
  const standing = answers.get(vote.voterId)
  // Said to an objection that has been replaced or lifted since: it answers nothing.
  if (standing?.voteId !== vote.id || standing.answer !== 'objection') return
  if (kind === 'reply') standing.replied = true
  else standing.answer = 'abstention'
}

function standingObjections(
  { answers, firstReplies }: Ballots,
  at: number,
  { reactionMs }: Rules,
): StandingObjection[] {
  return [...answers].flatMap(([voterId, { voteId, answer, replied }]) => {
    if (answer !== 'objection') return []
    const firstReply = firstReplies.get(voterId)
    const until = firstReply === undefined ? null : firstReply + reactionMs
    const status = !replied || until === null ? 'no_reply' : at >= until ? 'answered' : 'replied'
    return [{ voterId, voteId, status, reconsiderUntil: until === null ? null : new Date(until) }]
  })
}

function yesVotes({ answers }: Ballots): number {
  return [...answers.values()].filter(
    ({ answer }) => answer === 'yes' || answer === 'yes_with_wish',
  ).length
}

/**
 * When a version passes if nobody does anything more after `from` (EARS-1025): never, at once,
 * or when the last of the term and the times to reconsider is over.
 */
function passesAt(
  ballots: Ballots,
  from: number,
  termEnd: number,
  rules: Rules,
): { at: number; ended: 'term' | 'reconsideration' } | null {
  if (yesVotes(ballots) < rules.needed) return null
  const standing = standingObjections(ballots, from, rules)
  if (standing.some(({ status }) => status === 'no_reply')) return null
  if (standing.length === 0 && ballots.answers.size === rules.voters.size) {
    return { at: from, ended: 'term' }
  }
  const reconsidered = Math.max(
    -Infinity,
    ...standing.map(({ reconsiderUntil }) => reconsiderUntil!.getTime()),
  )
  return {
    at: Math.max(from, termEnd, reconsidered),
    ended: reconsidered > termEnd ? 'reconsideration' : 'term',
  }
}

type Limits = {
  /** The last moment a pass counts. */
  passBy: number
  /** Whether an act of this moment still counts. */
  acts: (at: number) => boolean
}

type Played = { ballots: Ballots; passed: { at: number; by: ResultCause } | null }

/** An amount of zero is not voted on. */
const NOTHING_SAID: Played = {
  ballots: { answers: new Map(), firstReplies: new Map() },
  passed: null,
}

/** Plays one version forward to the moment it passes or to the end of its limits. */
function play(version: LineVersionFacts, rules: Rules, limits: Limits): Played {
  const ballots: Ballots = { answers: new Map(), firstReplies: new Map() }
  const termEnd =
    version.termEndsOn === null ? Infinity : moscowDayEnd(version.termEndsOn).getTime()
  const acts = actsOf(version.votes, rules.voters).filter(({ at }) => limits.acts(at))
  let last: Act | null = null
  for (const next of [...acts, null]) {
    const from: number = last?.at ?? version.putAt.getTime()
    const passes = passesAt(ballots, from, termEnd, rules)
    // At the moment a period ends it is already over, so the clock comes before an act.
    if (passes !== null && passes.at <= Math.min(next?.at ?? Infinity, limits.passBy)) {
      const by: ResultCause =
        last !== null && passes.at === last.at
          ? { cause: 'act', act: last.kind, id: last.id }
          : { cause: 'time', ended: passes.ended }
      return { ballots, passed: { at: passes.at, by } }
    }
    if (next !== null) apply(ballots, next)
    last = next
  }
  return { ballots, passed: null }
}

/** The moments that end a proposal's vote, seen at `now`. */
type Horizon = { now: number; withdrawnAt: number; periodEnd: number }

function evaluateItem(facts: ItemFacts, rules: Rules, horizon: Horizon): ItemResult {
  const { now, withdrawnAt, periodEnd } = horizon
  const ended = Math.min(withdrawnAt, periodEnd)
  const counts = (at: number) => at <= now && at <= withdrawnAt && at < periodEnd
  const versions = facts.versions.filter(
    ({ putAt }, index) => index === 0 || counts(putAt.getTime()),
  )
  for (const [index, version] of versions.entries()) {
    if (version.amount === 0n) {
      return itemResult(facts.key, version, NOTHING_SAID, 'removed', version.putAt.getTime(), rules)
    }
    // An act of the moment of a changed amount counts before it.
    const next = versions[index + 1]?.putAt.getTime() ?? Infinity
    const played = play(version, rules, {
      passBy: Math.min(now, ended, next),
      acts: (at) => counts(at) && at <= next,
    })
    if (played.passed !== null) {
      return itemResult(facts.key, version, played, 'accepted', played.passed.at, rules)
    }
    if (next === Infinity) {
      const status = ended <= now ? 'not_accepted' : 'open'
      return itemResult(facts.key, version, played, status, Math.min(now, ended), rules)
    }
  }
  throw new Error(`The item «${facts.key}» has no version to vote on.`)
}

function itemResult(
  key: string,
  { lineId, version, amount, termEndsOn }: LineVersionFacts,
  { ballots, passed }: Played,
  status: ItemResult['status'],
  at: number,
  rules: Rules,
): ItemResult {
  const { voters, needed } = rules
  const answers = [...ballots.answers].map(([voterId, { voteId, answer }]) => ({
    voterId,
    voteId,
    answer,
  }))
  const yes = yesVotes(ballots)
  const standing = standingObjections(ballots, at, rules)
  return {
    key,
    lineId,
    version,
    amount,
    status,
    state: status === 'open' ? openState(standing, yes >= needed) : null,
    termEndsAt: termEndsOn === null ? null : moscowDayEnd(termEndsOn),
    closedAt: status === 'open' ? null : new Date(at),
    passedBy: passed === null ? null : passed.by,
    voters: voters.size,
    needed,
    yes,
    objections: standing.length,
    standing,
    unanswered: standing.filter((objection) => objection.status !== 'answered').length,
    abstentions: answers.filter(({ answer }) => answer === 'abstention').length,
    silent: voters.size - answers.length,
    answers,
  }
}

function openState(standing: readonly StandingObjection[], majority: boolean): ItemResult['state'] {
  if (standing.some(({ status }) => status === 'no_reply')) return 'objection'
  if (standing.some(({ status }) => status === 'replied')) return 'replied'
  return majority ? 'majority' : 'no_majority'
}

/** The items, the result and the state of one proposal at `now`. */
export function evaluateProposal(facts: ProposalFacts, now: Date): ProposalResult {
  const { kind, round } = facts
  if (round === null || round.openedAt > now) {
    const none = {
      roundId: null,
      overAt: null,
      withdrawnAt: null,
      usualTermEndsAt: null,
      items: [],
    }
    return { kind, state: 'draft', open: false, ...none }
  }
  const voters = new Set(facts.voterIds)
  const rules: Rules = {
    voters,
    needed: votesNeeded(voters.size),
    reactionMs: facts.settings.reactionDays * DAY_MS,
  }
  const withdrawnAt = round.withdrawnAt?.getTime() ?? Infinity
  const periodEnd = facts.lastDay === null ? Infinity : moscowDayEnd(facts.lastDay).getTime()
  const horizon = { now: now.getTime(), withdrawnAt, periodEnd }
  const items = round.items
    // A line of zero is left out of the vote (EARS-1015).
    .filter(({ versions }) => versions[0]?.amount !== 0n)
    .map((item) => evaluateItem(item, rules, horizon))
  const open = items.some(({ status }) => status === 'open')
  return {
    kind,
    roundId: round.id,
    state: open ? 'voting' : overState(items, withdrawnAt < periodEnd),
    open,
    overAt: open
      ? null
      : new Date(Math.max(+round.openedAt, ...items.map(({ closedAt }) => +closedAt!))),
    withdrawnAt: round.withdrawnAt,
    usualTermEndsAt: moscowDayEnd(
      daysAfter(moscowDayOf(round.openedAt), facts.settings.votingDays),
    ),
    items,
  }
}

function overState(items: readonly ItemResult[], withdrawn: boolean): ProposalResult['state'] {
  const accepted = items.some(({ status }) => status === 'accepted')
  if (!items.some(({ status }) => status === 'not_accepted')) {
    return accepted ? 'accepted' : 'not_accepted'
  }
  if (accepted) return 'partly_accepted'
  return withdrawn ? 'withdrawn' : 'not_accepted'
}

/** An act somebody is about to make. */
export type GivenAct =
  | { act: 'vote'; voterId: number; lineId: number | null; answer: FinanceVoteAnswer }
  | { act: 'reply'; voteId: number }
  | { act: 'lift'; voteId: number }

/**
 * The keys of the items these acts, made at `now`, would pass at once (EARS-1029). Asked
 * before they are recorded, of the same rules that will read them afterwards. An act on a
 * closed item or on an earlier amount passes nothing.
 */
export function itemsPassingWith(
  facts: ProposalFacts,
  acts: readonly GivenAct[],
  now: Date,
): string[] {
  if (facts.round === null) return []
  const items = facts.round.items.map((item) => ({
    ...item,
    versions: item.versions.map((version) => ({
      ...version,
      votes: votesWith(version, acts, now),
    })),
  }))
  const after = evaluateProposal({ ...facts, round: { ...facts.round, items } }, now)
  const before = evaluateProposal(facts, now)
  return after.items
    .filter(({ status }, index) => status === 'accepted' && before.items[index].status === 'open')
    .map(({ key }) => key)
}

function votesWith(
  { lineId, votes }: LineVersionFacts,
  acts: readonly GivenAct[],
  now: Date,
): VoteFacts[] {
  // Recorded later than any other act, also one of this very moment.
  const id = (index: number) => Number.MAX_SAFE_INTEGER - acts.length + index
  const saidTo = (voteId: number, act: 'reply' | 'lift') =>
    acts.flatMap((given, index) =>
      given.act === act && given.voteId === voteId ? [id(index)] : [],
    )
  const given = acts.flatMap((act, index): VoteFacts[] =>
    act.act === 'vote' && act.lineId === lineId
      ? [
          {
            id: id(index),
            voterId: act.voterId,
            answer: act.answer,
            votedAt: now,
            replies: [],
            liftings: [],
          },
        ]
      : [],
  )
  const recorded = votes.map((vote): VoteFacts => ({
    ...vote,
    replies: [...vote.replies, ...saidTo(vote.id, 'reply').map((id) => ({ id, repliedAt: now }))],
    liftings: [...vote.liftings, ...saidTo(vote.id, 'lift').map((id) => ({ id, liftedAt: now }))],
  }))
  return [...recorded, ...given]
}

/** When the latest vote of a budget was cancelled; null for any other end and for a new draft. */
export function cancelledVoteOf(proposals: readonly ProposalResult[]): Date | null {
  return proposals.at(-1)?.withdrawnAt ?? null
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
  // At most one initial proposal ever has anything in force: no other opens after it.
  const current =
    initial.find(({ result }) => amountsOf(result, 'accepted').length > 0) ?? initial.at(-1)
  const inForce = current === undefined ? [] : amountsOf(current.result, 'accepted')
  const closed =
    (facts.closedOn !== null && moscowDayStart(facts.closedOn) <= now.getTime()) ||
    // Whatever is still open: its vote ends at the same moment (EARS-1023, 1040).
    moscowDayEnd(facts.lastDay) <= now

  return {
    state: closed ? 'closed' : budgetState(current?.result),
    limit: inForce.length === 0 ? null : sum(inForce),
    inForce,
    money: current === undefined ? null : moneyOf(current.total, current.result),
    proposals,
  }
}

function budgetState(result: ProposalResult | undefined): BudgetResult['state'] {
  const lines = result?.items.filter(({ status }) => status !== 'removed') ?? []
  if (lines.some(({ status }) => status === 'accepted')) {
    return lines.every(({ status }) => status === 'accepted') ? 'approved' : 'partly_approved'
  }
  return result?.open === true ? 'in_approval' : 'draft'
}

/** The money of one vote; null for a draft and for a proposal that distributes none. */
export function moneyOf(total: bigint | null, result: ProposalResult): BudgetMoney | null {
  if (total === null || result.state === 'draft') return null
  const inForce = sum(amountsOf(result, 'accepted'))
  const inVote = sum(amountsOf(result, 'open'))
  const leftOut = sum(amountsOf(result, 'not_accepted'))
  return { total, inForce, inVote, undistributed: total - inForce - inVote, leftOut }
}

function amountsOf(
  { items }: ProposalResult,
  wanted: ItemResult['status'],
): { key: string; amount: bigint }[] {
  return items
    .filter(({ status }) => status === wanted)
    .map(({ key, amount }) => ({ key, amount: amount ?? 0n }))
}

function sum(lines: readonly { amount: bigint }[]): bigint {
  return lines.reduce((total, line) => total + line.amount, 0n)
}
