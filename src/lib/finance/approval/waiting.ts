/**
 * Whose word an open vote waits for, and what of it waits for one member — spec 746
 * EARS-1023, 1045 (issue #790). Pure.
 *
 * The board and the list of the budgets both read it from here. The counts, the standing
 * objections and the terms are those of `./result`; nothing here decides them again.
 */
import type { ItemResult, StandingObjection } from './result'

/** A voter as the list of the vote names them, whether or not they are still a member. */
export type Waiter = {
  memberId: number
  name: string
  /** Not an active member any more: they stay on the list and in the count (EARS-1023). */
  left: boolean
}

/** What one open item still waits for. All of it at once, so every part may be there. */
export type ItemWait = {
  /** The objectors the author has not replied to. */
  reply: Waiter[]
  /** The objectors who may still reconsider, the first to run out first. */
  reconsider: (Waiter & { until: Date })[]
  /** The end of the term; null once it is over. */
  term: Date | null
  /** How many yes votes are missing; 0 with a majority. */
  missing: number
  /** Whoever has not answered, while votes are missing. */
  silent: Waiter[]
  /**
   * The members whose answer to its present amount counts, with a majority too: `silent` is empty
   * then, so it cannot tell who has answered nothing at all.
   */
  answered: number[]
  /**
   * Even if every active voter said yes there would be no majority: it passes only with a yes
   * of somebody who left (EARS-1023).
   */
  tooFew: boolean
  /** Whoever left and has not said yes, so only they can still bring such an item through. */
  goneMayAgree: Waiter[]
}

/**
 * `reply`: an objection without a reply, for the author. `reconsider`: a reply to an objection
 * of the reader's own. `vote`: no answer yet. `no_majority`: the term is over without one, for
 * the author. `author_left`: for an administrator. `objection_since`: raised after the reader
 * said yes, unless they owe the reply to it or gave one.
 */
export type TurnKind =
  'reply' | 'reconsider' | 'vote' | 'no_majority' | 'author_left' | 'objection_since'

/** One thing the vote waits for from the reader, over all the items it is about. */
export type Turn = {
  kind: TurnKind
  /** The items it is about, each once, in their order. */
  lineIds: number[]
  articles: string[]
  /** The objections it is about; none for the other kinds. */
  voteIds: number[]
  /** The first moment something of it runs out; null where nothing does. */
  until: Date | null
  /** The last such moment: another one than `until` where its items have different times. */
  untilLast: Date | null
  /** `vote`: how many of its items are past their term. */
  over: number
  /** `vote`: how many of these amounts were changed inside the vote (EARS-1022). */
  newAmounts: number
}

export type Reader = {
  /** Null: signed in, but not in the registry. */
  memberId: number | null
  isAdmin: boolean
}

/** An item with what a read adds to its result. */
export type WaitingItem = Pick<
  ItemResult,
  'status' | 'termEndsAt' | 'yes' | 'needed' | 'standing' | 'answers'
> & {
  lineId: number
  articleName: string
  /** Its amount was changed inside the vote. */
  newAmount: boolean
}

export type WaitingVote = {
  now: Date
  /** The author of the budget now, who replies and cancels. */
  author: { memberId: number; left: boolean }
  /** The list of the vote; `voterId` is what an answer names. */
  voters: readonly (Waiter & { voterId: number })[]
  items: readonly WaitingItem[]
  /** When an answer was given, by its id. */
  votedAt: ReadonlyMap<number, Date>
  /** The members who replied to an objection, by the id of its answer. */
  repliedBy: ReadonlyMap<number, readonly number[]>
}

const isYes = (answer: string) => answer === 'yes' || answer === 'yes_with_wish'
/** The first and the last of these moments. */
function spanOf(moments: readonly Date[]): Pick<Turn, 'until' | 'untilLast'> {
  if (moments.length === 0) return { until: null, untilLast: null }
  const times = moments.map((moment) => moment.getTime())
  return { until: new Date(Math.min(...times)), untilLast: new Date(Math.max(...times)) }
}

/** Both answers of one moment: by the line for the items, in the order of urgency for the reader. */
export function whatWaits(
  vote: WaitingVote,
  reader: Reader,
): { items: Map<number, ItemWait>; turns: Turn[] } {
  const open = vote.items.filter(({ status }) => status === 'open')
  const items = new Map(open.map((item) => [item.lineId, waitOf(item, vote)]))
  return { items, turns: open.length === 0 ? [] : turnsOf(open, items, vote, reader) }
}

function waitOf(
  { termEndsAt, yes, needed, standing, answers }: WaitingItem,
  { now, voters }: WaitingVote,
): ItemWait {
  const waiter = (voterId: number): Waiter => {
    const { memberId, name, left } = voters.find((voter) => voter.voterId === voterId)!
    return { memberId, name, left }
  }
  const answerBy = new Map(answers.map(({ voterId, answer }) => [voterId, answer]))
  const missing = Math.max(0, needed - yes)
  const mayStillAgree = voters.filter(({ voterId }) => !isYes(answerBy.get(voterId) ?? ''))
  const goneMayAgree = mayStillAgree.filter(({ left }) => left)
  return {
    reply: standing
      .filter(({ status }) => status === 'no_reply')
      .map(({ voterId }) => waiter(voterId)),
    reconsider: standing
      .filter(({ status }) => status === 'replied')
      .map(({ voterId, reconsiderUntil }) => ({ ...waiter(voterId), until: reconsiderUntil! }))
      .sort((a, b) => a.until.getTime() - b.until.getTime()),
    term: termEndsAt !== null && now < termEndsAt ? termEndsAt : null,
    missing,
    silent:
      missing === 0
        ? []
        : voters.flatMap(({ voterId }) => (answerBy.has(voterId) ? [] : [waiter(voterId)])),
    answered: voters.flatMap(({ voterId, memberId }) => (answerBy.has(voterId) ? [memberId] : [])),
    tooFew: yes + mayStillAgree.length - goneMayAgree.length < needed,
    goneMayAgree: goneMayAgree.map(({ voterId }) => waiter(voterId)),
  }
}

function turnsOf(
  open: readonly WaitingItem[],
  waits: ReadonlyMap<number, ItemWait>,
  { author, voters, votedAt, repliedBy }: WaitingVote,
  { memberId, isAdmin }: Reader,
): Turn[] {
  const isAuthor = memberId !== null && memberId === author.memberId
  const voterId = voters.find((voter) => voter.memberId === memberId)?.voterId ?? null

  const turn = (
    kind: TurnKind,
    about: readonly { item: WaitingItem; voteId?: number; until?: Date | null }[],
  ): Turn[] =>
    about.length === 0
      ? []
      : [
          {
            kind,
            lineIds: [...new Set(about.map(({ item }) => item.lineId))],
            articles: [...new Set(about.map(({ item }) => item.articleName))],
            voteIds: about.flatMap(({ voteId }) => voteId ?? []),
            ...spanOf(about.flatMap(({ until }) => until ?? [])),
            over: kind === 'vote' ? about.filter(({ until }) => until === null).length : 0,
            newAmounts: kind === 'vote' ? about.filter(({ item }) => item.newAmount).length : 0,
          },
        ]
  const objections = open.flatMap((item) => item.standing.map((objection) => ({ item, objection })))
  const mine = (item: WaitingItem) => item.answers.find((answer) => answer.voterId === voterId)
  const owesReply = ({ status }: StandingObjection) => isAuthor && status === 'no_reply'
  const knows = (objection: StandingObjection) =>
    owesReply(objection) ||
    (memberId !== null && (repliedBy.get(objection.voteId)?.includes(memberId) ?? false))

  return [
    ...turn(
      'reply',
      objections
        .filter(({ objection }) => owesReply(objection))
        .map(({ item, objection }) => ({ item, voteId: objection.voteId })),
    ),
    ...turn(
      'reconsider',
      objections
        .filter(({ objection }) => objection.voterId === voterId && objection.status === 'replied')
        .map(({ item, objection: { voteId, reconsiderUntil: until } }) => ({ item, voteId, until }))
        .sort((a, b) => a.until!.getTime() - b.until!.getTime()),
    ),
    ...turn(
      'vote',
      open
        .filter((item) => voterId !== null && mine(item) === undefined)
        .map((item) => ({ item, until: waits.get(item.lineId)!.term })),
    ),
    ...turn(
      'no_majority',
      open
        .filter(({ lineId }) => {
          const { term, missing } = waits.get(lineId)!
          return isAuthor && term === null && missing > 0
        })
        .map((item) => ({ item })),
    ),
    ...turn(
      'author_left',
      open.filter(() => isAdmin && author.left).map((item) => ({ item })),
    ),
    ...turn(
      'objection_since',
      objections
        .filter(({ item, objection }) => {
          const own = mine(item)
          return (
            own !== undefined &&
            isYes(own.answer) &&
            !knows(objection) &&
            votedAt.get(objection.voteId)! > votedAt.get(own.voteId)!
          )
        })
        .map(({ item, objection }) => ({ item, voteId: objection.voteId })),
    ),
  ]
}
