import { describe, expect, it } from 'vitest'

import {
  awaitedBy,
  evaluateBudget,
  evaluateProposal,
  reactionWouldEnd,
  daysAfter,
  moscowDayEnd,
  moscowDayOf,
  votesNeeded,
  votesWouldEnd,
  WHOLE_PROPOSAL,
  type BudgetFacts,
  type ProposalFacts,
  type RoundFacts,
  type VoteFacts,
} from '@/lib/finance/approval/result'
import { DEFAULT_APPROVAL_SETTINGS } from '@/lib/finance/approval/settings'

/**
 * The function that computes a vote (spec 746 EARS-1031) on the worked examples of
 * the spec, with moments on both sides of every boundary. Invented figures.
 *
 * Clock used throughout: the round opens on 1 March 2027 and its deadline day is
 * 8 March, so it ends at 9 March 00:00 Moscow time, 8 March 21:00 UTC.
 */
const OPENED = new Date('2027-03-01T09:00:00Z')
const DEADLINE = new Date('2027-03-08T21:00:00Z')
const MS = 1
const HOUR = 3_600_000
const DAY = 24 * HOUR
const at = (from: Date, offset: number): Date => new Date(from.getTime() + offset)
const DURING = at(OPENED, DAY)

let nextId = 1
const id = (): number => nextId++

type Reaction = VoteFacts['reactions'][number]
type VoteOverrides = Partial<Pick<VoteFacts, 'votedAt' | 'item' | 'replies' | 'reactions'>>

function vote(voterId: number, answer: VoteFacts['answer'], more: VoteOverrides = {}): VoteFacts {
  return {
    id: id(),
    voterId,
    answer,
    item: 'content',
    votedAt: DURING,
    replies: [],
    reactions: [],
    ...more,
  }
}
const reply = (repliedAt: Date) => ({ id: id(), repliedAt })
const rejected = (reactedAt: Date): Reaction => ({ id: id(), kind: 'reply_rejected', reactedAt })
const withdrawn = (reactedAt: Date): Reaction => ({
  id: id(),
  kind: 'objection_withdrawn',
  reactedAt,
})

const people = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1)

/** `yes` voters first, then one voter per objection, then the abstentions; the rest are silent. */
function ballots(
  yes: number,
  objections: VoteOverrides[] = [],
  abstentions = 0,
  item = 'content',
): VoteFacts[] {
  return [
    ...people(yes).map((voter) => vote(voter, 'yes', { item })),
    ...objections.map((more, index) => vote(yes + index + 1, 'objection', { item, ...more })),
    ...people(abstentions).map((n) => vote(yes + objections.length + n, 'abstention', { item })),
  ]
}

function round(more: Partial<RoundFacts> = {}): RoundFacts {
  return {
    id: more.number ?? 1,
    number: 1,
    openedAt: OPENED,
    deadlineOn: '2027-03-08',
    withdrawnAt: null,
    givenUpAt: null,
    items: [{ key: 'content', amount: 100n }],
    votes: [],
    ...more,
  }
}

function proposal(
  voters: number,
  votes: VoteFacts[],
  more: Partial<ProposalFacts> = {},
): ProposalFacts {
  return {
    kind: 'initial',
    total: 100n,
    lastDay: '2027-12-31',
    settings: DEFAULT_APPROVAL_SETTINGS,
    voterIds: people(voters),
    rounds: [round({ votes })],
    ...more,
  }
}

/** One round's one item at `now`. */
function look(facts: ProposalFacts, now: Date, roundIndex = 0) {
  const standing = evaluateProposal(facts, now)
  const current = standing.rounds[roundIndex]
  return { proposal: standing, round: current, item: current.items[0] }
}

describe('the pass rule (spec 746 §C)', () => {
  it('EARS-1025: more than half of all voters is ⌊N ÷ 2⌋ + 1', () => {
    expect([2, 3, 4, 5, 6, 7, 20].map(votesNeeded)).toEqual([2, 2, 3, 3, 4, 4, 11])
  })

  it('EARS-1025: example 1: 5 of 7 say yes, one abstains, one is silent: accepted at the deadline', () => {
    const facts = proposal(7, ballots(5, [], 1))
    const before = look(facts, at(DEADLINE, -MS))
    expect(before.round).toMatchObject({ stage: 'voting', finishedAt: null })
    expect(before.item).toMatchObject({ accepted: null, state: 'majority' })

    const after = look(facts, DEADLINE)
    expect(after.round).toMatchObject({
      stage: 'finished',
      finishedAt: DEADLINE,
      finishedBy: { cause: 'time' },
    })
    expect(after.item).toMatchObject({
      accepted: true,
      reasons: [],
      yes: 5,
      needed: 4,
      voters: 7,
      objections: 0,
      abstentions: 1,
      silent: 1,
    })
  })

  it('EARS-1026: example 2: 3 yes and 4 abstentions of 7: nobody is against, but it is no majority', () => {
    const { round: result, item } = look(proposal(7, ballots(3, [], 4)), at(DEADLINE, -MS))
    // Everybody has answered and nobody objects: the result does not wait for the deadline.
    expect(result.finishedAt).toEqual(DURING)
    expect(item).toMatchObject({ accepted: false, reasons: ['no_majority'], silent: 0 })
  })

  it('EARS-1025: example 3: a tie of 3 and 3 fails even with every objection answered', () => {
    const answered = { replies: [reply(at(DURING, HOUR))] }
    const { round: result, item } = look(
      proposal(6, ballots(3, [answered, answered, answered])),
      DEADLINE,
    )
    expect(result.finishedAt).toEqual(DEADLINE)
    expect(item).toMatchObject({
      accepted: false,
      reasons: ['no_majority'],
      objections: 3,
      unanswered: 0,
      needed: 4,
    })
  })

  it('EARS-1028: example 4: no reply: the round waits exactly three days after the deadline, then fails', () => {
    const facts = proposal(7, ballots(5, [{}]))
    expect(look(facts, DEADLINE).round.stage).toBe('answering')
    const waiting = look(facts, at(DEADLINE, 3 * DAY - MS))
    expect(waiting.proposal.state).toBe('answering')
    expect(waiting.item).toMatchObject({ accepted: null, state: 'objection' })

    const over = look(facts, at(DEADLINE, 3 * DAY))
    expect(over.round).toMatchObject({
      stage: 'finished',
      finishedAt: at(DEADLINE, 3 * DAY),
      finishedBy: { cause: 'time' },
    })
    expect(over.item).toMatchObject({ accepted: false, reasons: ['objection_unanswered'] })
  })

  it('EARS-1027: example 5: a reply and exactly 48 hours of silence answer the objection', () => {
    const repliedAt = at(DEADLINE, DAY)
    const facts = proposal(7, ballots(5, [{ replies: [reply(repliedAt)] }]))
    const waiting = look(facts, at(repliedAt, 48 * HOUR - MS))
    expect(waiting.round.stage).toBe('answering')
    expect(waiting.item.state).toBe('replied')

    const over = look(facts, at(repliedAt, 48 * HOUR))
    expect(over.round.finishedAt).toEqual(at(repliedAt, 48 * HOUR))
    expect(over.round.finishedBy).toEqual({ cause: 'time' })
    expect(over.item).toMatchObject({ accepted: true, objections: 1, unanswered: 0 })
  })

  it('EARS-1027: an early reply is settled by the deadline, never before it', () => {
    const early = proposal(7, ballots(5, [{ replies: [reply(at(DEADLINE, -5 * DAY))] }]))
    expect(look(early, at(DEADLINE, -MS)).item.state).toBe('replied')
    expect(look(early, DEADLINE).item.accepted).toBe(true)

    const exactly = proposal(7, ballots(5, [{ replies: [reply(at(DEADLINE, -2 * DAY))] }]))
    expect(look(exactly, DEADLINE).round.finishedAt).toEqual(DEADLINE)

    const late = proposal(7, ballots(5, [{ replies: [reply(at(DEADLINE, -2 * DAY + MS))] }]))
    expect(look(late, DEADLINE).round.stage).toBe('answering')
    expect(look(late, at(DEADLINE, MS)).round.finishedAt).toEqual(at(DEADLINE, MS))
  })

  it('EARS-1028: example 6: a rejected reply fails the item once the time to reply is over', () => {
    const repliedAt = at(DEADLINE, HOUR)
    const facts = proposal(
      7,
      ballots(5, [{ replies: [reply(repliedAt)], reactions: [rejected(at(repliedAt, HOUR))] }]),
    )
    expect(look(facts, at(DEADLINE, 3 * DAY - MS)).round.stage).toBe('answering')
    const over = look(facts, at(DEADLINE, 3 * DAY))
    expect(over.item).toMatchObject({ accepted: false, reasons: ['objection_unanswered'] })
    expect(over.proposal).toMatchObject({ open: true, awaitsRepeatDecision: true })
  })

  it('EARS-1027: a rejection counts until the last moment of the 48 hours and not after', () => {
    const repliedAt = at(DEADLINE, 2 * DAY)
    const facts = (offset: number) =>
      proposal(
        7,
        ballots(5, [{ replies: [reply(repliedAt)], reactions: [rejected(at(repliedAt, offset))] }]),
      )
    const inTime = look(facts(48 * HOUR - MS), at(DEADLINE, 9 * DAY))
    expect(inTime.item.accepted).toBe(false)
    // The time to reply was over by then, so this act itself brings the result.
    expect(inTime.round.finishedAt).toEqual(at(repliedAt, 48 * HOUR - MS))
    expect(inTime.round.finishedBy).toMatchObject({ cause: 'act', act: 'reaction' })
    expect(look(facts(48 * HOUR), at(DEADLINE, 9 * DAY)).item.accepted).toBe(true)
  })

  it('EARS-1027: a rejection after the 48 hours has no effect while another objection still waits', () => {
    const late = {
      replies: [reply(at(DEADLINE, HOUR))],
      reactions: [rejected(at(DEADLINE, 60 * HOUR))],
    }
    const other = { replies: [reply(at(DEADLINE, 70 * HOUR))] }
    const facts = proposal(7, ballots(5, [late, other]))
    expect(look(facts, at(DEADLINE, 61 * HOUR)).item).toMatchObject({
      objections: 2,
      unanswered: 1,
    })
    const over = look(facts, at(DEADLINE, 9 * DAY))
    expect(over.round.finishedAt).toEqual(at(DEADLINE, 118 * HOUR))
    expect(over.item).toMatchObject({ accepted: true, unanswered: 0 })
  })

  it('EARS-1027: a second reply does not restart the 48 hours', () => {
    const replies = [reply(at(DEADLINE, HOUR)), reply(at(DEADLINE, 40 * HOUR))]
    const facts = proposal(7, ballots(5, [{ replies }]))
    expect(look(facts, at(DEADLINE, 49 * HOUR - MS)).round.stage).toBe('answering')
    const over = look(facts, at(DEADLINE, 49 * HOUR))
    expect(over.round.finishedAt).toEqual(at(DEADLINE, 49 * HOUR))
    expect(over.item.accepted).toBe(true)
  })

  it('EARS-1028: a vote after the deadline does not count, the yes of the objector included', () => {
    const changedMind = vote(6, 'yes', { votedAt: at(DEADLINE, 5 * HOUR) })
    const facts = proposal(7, [...ballots(5, [{}]), changedMind])
    expect(look(facts, at(DEADLINE, 5 * HOUR)).round.stage).toBe('answering')
    const over = look(facts, at(DEADLINE, 9 * DAY))
    expect(over.round.finishedAt).toEqual(at(DEADLINE, 72 * HOUR))
    expect(over.item).toMatchObject({ accepted: false, yes: 5, objections: 1 })
  })

  it('EARS-1028: a rejected reply shows «Есть возражение» while the round runs', () => {
    const state = (from: Date) => {
      const objection = {
        replies: [reply(at(from, HOUR))],
        reactions: [rejected(at(from, 2 * HOUR))],
      }
      const facts = proposal(7, ballots(5, [objection]))
      const states = [at(from, 2 * HOUR - MS), at(from, 2 * HOUR)].map((now) => look(facts, now))
      return states.map(({ round: { stage }, item }) => [stage, item.state])
    }
    expect(state(DURING)).toEqual([
      ['voting', 'replied'],
      ['voting', 'objection'],
    ])
    expect(state(DEADLINE)).toEqual([
      ['answering', 'replied'],
      ['answering', 'objection'],
    ])
  })

  it('EARS-1028: a first reply counts until the last moment of the three days and not after', () => {
    const facts = (offset: number) =>
      proposal(7, ballots(5, [{ replies: [reply(at(DEADLINE, offset))] }]))
    const later = at(DEADLINE, 9 * DAY)
    expect(look(facts(3 * DAY - MS), later).item.accepted).toBe(true)
    expect(look(facts(3 * DAY - MS), later).round.finishedAt).toEqual(at(DEADLINE, 5 * DAY - MS))
    expect(look(facts(3 * DAY), later).item.accepted).toBe(false)
  })

  it('EARS-1027: a standing objection says where it is and until when its reply may be rejected', () => {
    const early = at(DEADLINE, -4 * DAY)
    const late = at(DEADLINE, HOUR)
    const standing = (more: VoteOverrides, now: Date) =>
      look(proposal(7, ballots(5, [more])), now).item.standing
    expect(standing({}, DEADLINE)).toMatchObject([{ status: 'no_reply', rejectUntil: null }])
    // The later of the two: the deadline, or 48 hours from the first reply.
    expect(standing({ replies: [reply(early)] }, at(DEADLINE, -MS))).toMatchObject([
      { status: 'replied', rejectUntil: DEADLINE },
    ])
    expect(standing({ replies: [reply(late)] }, late)).toMatchObject([
      { status: 'replied', rejectUntil: at(late, 2 * DAY) },
    ])
    const refused = { replies: [reply(late)], reactions: [rejected(at(late, HOUR))] }
    expect(standing(refused, at(late, HOUR))).toMatchObject([
      { status: 'rejected', rejectUntil: null },
    ])
    expect(standing({ reactions: [withdrawn(at(early, HOUR))] }, at(early, DAY))).toEqual([])
  })

  it('EARS-1028: after the deadline only an item with a majority and an open objection takes acts', () => {
    const items = ['waits', 'lost', 'agreed', 'refused'].map((key) => ({ key, amount: 100n }))
    const refusal = { replies: [reply(DURING)], reactions: [rejected(at(DURING, HOUR))] }
    const votes = [
      ...ballots(5, [{}], 0, 'waits'),
      ...ballots(3, [{}], 0, 'lost'),
      ...ballots(5, [], 0, 'agreed'),
      ...ballots(5, [refusal], 0, 'refused'),
    ]
    const openAt = (now: Date, more: Partial<RoundFacts> = {}) =>
      look(proposal(7, [], { rounds: [round({ items, votes, ...more })] }), now)
        .round.items.filter((item) => item.open)
        .map((item) => item.key)
    expect(openAt(at(DEADLINE, -MS))).toEqual(['waits', 'lost', 'agreed', 'refused'])
    expect(openAt(DEADLINE)).toEqual(['waits', 'refused'])
    expect(openAt(at(DEADLINE, 3 * DAY))).toEqual([])
    expect(openAt(DEADLINE, { withdrawnAt: DEADLINE })).toEqual([])
  })

  it('EARS-1027: examples 7 and 8: in the repeat round a reply is enough and cannot be rejected', () => {
    const reopened = at(DEADLINE, 4 * DAY)
    const voted = at(reopened, HOUR)
    const deadline = moscowDayEnd('2027-03-20')
    const first = round({ votes: ballots(5, [{}]) })
    const repeat = (votes: VoteFacts[]) =>
      proposal(7, [], {
        rounds: [first, round({ number: 2, openedAt: reopened, deadlineOn: '2027-03-20', votes })],
      })
    const others = [...ballots(4), vote(7, 'abstention')].map((one) => ({ ...one, votedAt: voted }))
    const objection = (voter: number, more: VoteOverrides = {}) =>
      vote(voter, 'objection', { votedAt: voted, ...more })
    const replies = [reply(at(voted, HOUR))]

    const seven = look(
      repeat([
        ...others,
        objection(5, { replies }),
        objection(6, { replies, reactions: [rejected(at(voted, 2 * HOUR))] }),
      ]),
      at(deadline, -MS),
      1,
    )
    // Everybody has answered and both objections have a reply: the last reply ends it.
    expect(seven.round.finishedBy).toMatchObject({ cause: 'act', act: 'reply' })
    expect(seven.item).toMatchObject({ accepted: true, yes: 4, objections: 2, abstentions: 1 })
    expect(seven.proposal).toMatchObject({ state: 'accepted', open: false })

    const eightFacts = repeat([...others, objection(5, { replies }), objection(6)])
    expect(look(eightFacts, at(deadline, 3 * DAY - MS), 1).round.stage).toBe('answering')
    const eight = look(eightFacts, at(deadline, 3 * DAY), 1)
    expect(eight.item).toMatchObject({ accepted: false, reasons: ['objection_unanswered'] })
    expect(eight.proposal).toMatchObject({
      state: 'not_accepted',
      open: false,
      awaitsRepeatDecision: false,
    })
  })

  it('EARS-1028: example 9: without a majority there is no answering stage', () => {
    const { round: result, item } = look(
      proposal(7, ballots(3, [{ replies: [reply(at(DEADLINE, -HOUR))] }], 2)),
      DEADLINE,
    )
    expect(result.finishedAt).toEqual(DEADLINE)
    expect(item).toMatchObject({
      accepted: false,
      yes: 3,
      unanswered: 1,
      silent: 1,
      reasons: ['no_majority', 'objection_unanswered'],
    })
  })

  it('EARS-1027: example 10: silence after a second reply does not answer a rejected objection', () => {
    const first = at(DEADLINE, HOUR)
    const facts = proposal(
      7,
      ballots(5, [
        {
          replies: [reply(first), reply(at(first, 2 * HOUR))],
          reactions: [rejected(at(first, HOUR))],
        },
      ]),
    )
    expect(look(facts, at(DEADLINE, 9 * DAY)).item).toMatchObject({
      accepted: false,
      reasons: ['objection_unanswered'],
    })
  })

  it('EARS-1028: example 11: an objection withdrawn after the second reply counts as an abstention', () => {
    const first = at(DEADLINE, HOUR)
    const facts = proposal(
      7,
      ballots(5, [
        {
          replies: [reply(first), reply(at(first, 2 * HOUR))],
          reactions: [rejected(at(first, HOUR)), withdrawn(at(first, 3 * HOUR))],
        },
      ]),
    )
    const { round: result, item } = look(facts, at(first, 3 * HOUR))
    expect(result.finishedBy).toMatchObject({ cause: 'act', act: 'reaction' })
    expect(item).toMatchObject({ accepted: true, yes: 5, objections: 0, abstentions: 1 })
  })

  /** Reply 1 is rejected; `between` happens; the objection of +4 h gets its reply after the deadline. */
  const objectsAgain = (
    between: { votes?: VoteFacts[]; reactions?: Reaction[] },
    reactions: Reaction[] = [],
  ) =>
    proposal(7, [
      ...ballots(5),
      vote(6, 'objection', {
        replies: [reply(at(DURING, HOUR))],
        reactions: [rejected(at(DURING, 2 * HOUR)), ...(between.reactions ?? [])],
      }),
      ...(between.votes ?? []),
      vote(6, 'objection', {
        votedAt: at(DURING, 4 * HOUR),
        replies: [reply(at(DEADLINE, HOUR))],
        reactions,
      }),
    ])
  const answered = (answer: VoteFacts['answer']) => ({
    votes: [vote(6, answer, { votedAt: at(DURING, 3 * HOUR) })],
  })

  it.each([
    ['yes', answered('yes')],
    ['a yes with a wish', answered('yes_with_wish')],
    ['an abstention', answered('abstention')],
    ['a withdrawal', { reactions: [withdrawn(at(DURING, 3 * HOUR))] }],
  ])('EARS-1027: example 14: an objection raised after %s is a new one', (_, between) => {
    // The first reply and its rejection are gone: the new objection waits for its own reply.
    expect(look(objectsAgain(between), DEADLINE).item.state).toBe('objection')
    const silent = objectsAgain(between)
    expect(look(silent, at(DEADLINE, 49 * HOUR - MS)).item.state).toBe('replied')
    const over = look(silent, at(DEADLINE, 49 * HOUR))
    expect(over.round.finishedAt).toEqual(at(DEADLINE, 49 * HOUR))
    expect(over.item).toMatchObject({ accepted: true, objections: 1, unanswered: 0 })

    const again = objectsAgain(between, [rejected(at(DEADLINE, 2 * HOUR))])
    expect(look(again, at(DEADLINE, 9 * DAY)).item.accepted).toBe(false)
  })

  it('EARS-1027: after the deadline an article nothing can change offers no rejection any more', () => {
    const late = at(DEADLINE, -HOUR)
    // Three yes votes of seven: no answering stage, though the reply is an hour old.
    const alone = [...ballots(3, [{ replies: [reply(late)] }])]
    expect(look(proposal(7, alone), at(DEADLINE, -MS)).item).toMatchObject({
      open: true,
      standing: [{ status: 'replied', rejectUntil: at(late, 2 * DAY) }],
    })
    // Another article keeps the round running, and this one is closed all the same.
    const facts = proposal(7, [], {
      rounds: [
        round({
          items: [
            { key: 'content', amount: 60n },
            { key: 'platform', amount: 40n },
          ],
          votes: [...alone, ...ballots(5, [{}], 0, 'platform')],
        }),
      ],
    })
    const after = look(facts, at(DEADLINE, HOUR))
    expect(after.round.stage).toBe('answering')
    expect(after.item).toMatchObject({
      open: false,
      standing: [{ status: 'replied', rejectUntil: null, replyUntil: null }],
    })
  })

  it('EARS-1028: an objection says until when the author may still answer it', () => {
    const until = (yes: number, more: VoteOverrides, now: Date) =>
      look(proposal(7, ballots(yes, [more])), now).item.standing[0].replyUntil
    // With a majority the author has three days more; without one the deadline ends it.
    expect(until(5, {}, DURING)).toEqual(at(DEADLINE, 3 * DAY))
    expect(until(3, {}, DURING)).toEqual(DEADLINE)
    expect(until(5, {}, at(DEADLINE, HOUR))).toEqual(at(DEADLINE, 3 * DAY))
    expect(until(5, {}, at(DEADLINE, 3 * DAY))).toBeNull()
    // Replied: the objector's turn. Rejected: a further reply may still persuade.
    const early = at(OPENED, 2 * DAY)
    expect(until(5, { replies: [reply(early)] }, at(early, HOUR))).toBeNull()
    const refused = { replies: [reply(early)], reactions: [rejected(at(early, MS))] }
    expect(until(5, refused, at(early, HOUR))).toEqual(at(DEADLINE, 3 * DAY))
  })

  it('EARS-1020: an item names the answer of every voter that counts, a lifted objection as an abstention', () => {
    const first = vote(1, 'yes')
    const changed = vote(1, 'yes_with_wish', { votedAt: at(DURING, HOUR) })
    const lifted = vote(2, 'objection', { reactions: [withdrawn(at(DURING, HOUR))] })
    const { item } = look(proposal(7, [first, lifted, changed]), at(DURING, DAY))
    expect(item.answers).toEqual([
      { voterId: 1, voteId: changed.id, answer: 'yes_with_wish' },
      { voterId: 2, voteId: lifted.id, answer: 'abstention' },
    ])
  })

  it('EARS-1027: rewording a standing objection keeps the rejection, so silence does not answer it', () => {
    const reworded = objectsAgain(answered('objection'))
    expect(look(reworded, at(DEADLINE, 49 * HOUR)).item.state).toBe('objection')
    expect(look(reworded, at(DEADLINE, 9 * DAY)).item).toMatchObject({
      accepted: false,
      reasons: ['objection_unanswered'],
    })
  })

  it('EARS-1025: example 12: a change proposal has one result and no repeat round', () => {
    const repliedAt = at(DEADLINE, HOUR)
    const objection = { replies: [reply(repliedAt)], reactions: [rejected(at(repliedAt, HOUR))] }
    const change = (votes: VoteFacts[]) =>
      proposal(7, [], {
        kind: 'change',
        total: null,
        rounds: [round({ items: [{ key: WHOLE_PROPOSAL, amount: null }], votes })],
      })
    const failed = change(ballots(5, [objection], 0, WHOLE_PROPOSAL))
    expect(evaluateProposal(failed, at(DEADLINE, 3 * DAY))).toMatchObject({
      state: 'not_accepted',
      open: false,
      awaitsRepeatDecision: false,
      overAt: at(DEADLINE, 3 * DAY),
    })
    const passed = change(ballots(5, [], 0, WHOLE_PROPOSAL))
    expect(evaluateProposal(passed, DEADLINE)).toMatchObject({ state: 'accepted', open: false })
  })

  it('EARS-1025: example 13: of two voters both have to say yes', () => {
    expect(look(proposal(2, ballots(1)), DEADLINE).item).toMatchObject({
      accepted: false,
      needed: 2,
      silent: 1,
    })
    expect(look(proposal(2, ballots(2)), DURING).item.accepted).toBe(true)
  })

  it('EARS-1025: a wish counts as a yes', () => {
    const facts = proposal(2, [vote(1, 'yes'), vote(2, 'yes_with_wish')])
    expect(look(facts, DURING).item).toMatchObject({ accepted: true, yes: 2 })
  })
})

describe('when a round has its result (spec 746 EARS-1029)', () => {
  it('EARS-1029: the last answer ends the round at once and names the act', () => {
    const last = vote(3, 'yes', { votedAt: at(DURING, HOUR) })
    const facts = proposal(3, [vote(1, 'yes'), vote(2, 'yes'), last])
    expect(look(facts, at(DURING, HOUR - MS)).round.stage).toBe('voting')
    expect(look(facts, at(DURING, HOUR)).round).toMatchObject({
      stage: 'finished',
      finishedAt: at(DURING, HOUR),
      finishedBy: { cause: 'act', act: 'vote', id: last.id },
    })
  })

  it('EARS-1029: an objection that only has a reply keeps the round open until the deadline', () => {
    const facts = proposal(3, ballots(2, [{ replies: [reply(at(DURING, HOUR))] }]))
    expect(look(facts, at(DEADLINE, -MS)).round.stage).toBe('voting')
    expect(look(facts, DEADLINE).item.accepted).toBe(true)
  })

  it('EARS-1029: an objection withdrawn before the deadline can end the round early', () => {
    const facts = proposal(3, ballots(2, [{ reactions: [withdrawn(at(DURING, HOUR))] }]))
    const { round: result, item } = look(facts, at(DURING, HOUR))
    expect(result.finishedAt).toEqual(at(DURING, HOUR))
    expect(item).toMatchObject({ accepted: true, abstentions: 1 })
  })

  it('EARS-1029: answers of one moment are one act, so a half-applied one ends nothing', () => {
    const later = at(DURING, HOUR)
    const votes = [
      vote(1, 'yes', { item: 'a' }),
      vote(1, 'yes', { item: 'b' }),
      vote(2, 'objection', { item: 'a' }),
      vote(2, 'yes', { item: 'b' }),
      vote(2, 'yes', { item: 'a', votedAt: later }),
      vote(2, 'objection', { item: 'b', votedAt: later }),
    ]
    const items = [
      { key: 'a', amount: 50n },
      { key: 'b', amount: 50n },
    ]
    const facts = proposal(2, [], { rounds: [round({ items, votes })] })
    expect(evaluateProposal(facts, later).rounds[0].stage).toBe('voting')
  })

  it('EARS-1029: all items get their result together, when the slowest has it', () => {
    const items = [
      { key: 'a', amount: 60n },
      { key: 'b', amount: 40n },
    ]
    const votes = [...ballots(3, [], 0, 'a'), ...ballots(2, [{}], 0, 'b')]
    const facts = proposal(3, [], { rounds: [round({ items, votes })] })
    const waiting = evaluateProposal(facts, at(DEADLINE, DAY)).rounds[0]
    expect(waiting.items.map((item) => item.accepted)).toEqual([null, null])
    const over = evaluateProposal(facts, at(DEADLINE, 3 * DAY)).rounds[0]
    expect(over.items.map((item) => item.accepted)).toEqual([true, false])
    expect(over.finishedAt).toEqual(at(DEADLINE, 3 * DAY))
  })

  it('EARS-1029: a late reply to one objection does not keep open an item another one has failed', () => {
    const facts = proposal(7, ballots(5, [{}, { replies: [reply(at(DEADLINE, 3 * DAY - HOUR))] }]))
    expect(look(facts, at(DEADLINE, 3 * DAY)).round.finishedAt).toEqual(at(DEADLINE, 3 * DAY))
  })
})

describe('the same facts give the same result (spec 746 EARS-1031)', () => {
  it('EARS-1031: the deadline is the end of the Moscow day, whatever the zone of the server', () => {
    expect(moscowDayEnd('2027-03-08')).toEqual(new Date('2027-03-08T21:00:00.000Z'))
    expect(moscowDayEnd('2026-12-31')).toEqual(new Date('2026-12-31T21:00:00.000Z'))
  })

  it('EARS-1017: a moment belongs to its Moscow day, and days are counted over month ends', () => {
    expect(moscowDayOf(at(moscowDayEnd('2027-03-08'), -MS))).toBe('2027-03-08')
    expect(moscowDayOf(moscowDayEnd('2027-03-08'))).toBe('2027-03-09')
    expect(daysAfter('2027-02-26', 7)).toBe('2027-03-05')
    expect(daysAfter('2027-12-31', 1)).toBe('2028-01-01')
  })

  it('EARS-1031: a vote in the last moment counts, one at the deadline does not', () => {
    const facts = (votedAt: Date) => proposal(3, [vote(1, 'yes'), vote(2, 'yes', { votedAt })])
    expect(look(facts(at(DEADLINE, -MS)), DEADLINE).item.accepted).toBe(true)
    expect(look(facts(DEADLINE), at(DEADLINE, DAY)).item).toMatchObject({ accepted: false, yes: 1 })
  })

  it('EARS-1031: the latest answer counts, in any order of the rows', () => {
    const changed = [
      vote(2, 'yes', { votedAt: at(DURING, HOUR) }),
      vote(2, 'objection'),
      vote(1, 'yes'),
    ]
    expect(look(proposal(2, changed), DEADLINE).item).toMatchObject({ yes: 2, objections: 0 })
  })

  it('EARS-1031: what comes after the result, or from outside the list, changes nothing', () => {
    const base = [vote(1, 'yes'), vote(2, 'yes')]
    const extra = [
      vote(1, 'objection', { votedAt: at(DURING, HOUR) }),
      vote(99, 'objection', { votedAt: at(DURING, -HOUR) }),
    ]
    const now = at(DEADLINE, 30 * DAY)
    expect(evaluateProposal(proposal(2, [...base, ...extra]), now)).toEqual(
      evaluateProposal(proposal(2, base), now),
    )
  })

  it('EARS-1031: the result read years later is the one read at the deadline', () => {
    const facts = proposal(7, ballots(5, [], 1))
    expect(look(facts, at(DEADLINE, 900 * DAY)).round).toEqual(look(facts, DEADLINE).round)
  })

  it('EARS-1031: a reworded objection needs its own reply, and an earlier rejection stays', () => {
    const reworded = (reactions: Reaction[], replies: VoteFacts['replies']) =>
      proposal(3, [
        vote(1, 'yes'),
        vote(2, 'yes'),
        vote(3, 'objection', { replies: [reply(at(DURING, HOUR))], reactions }),
        vote(3, 'objection', { votedAt: at(DURING, 3 * HOUR), replies }),
      ])
    const late = at(DEADLINE, 9 * DAY)
    const second = [reply(at(DURING, 4 * HOUR))]
    expect(look(reworded([], []), late).item.accepted).toBe(false)
    expect(look(reworded([], second), late).item.accepted).toBe(true)
    expect(look(reworded([rejected(at(DURING, 2 * HOUR))], second), late).item.accepted).toBe(false)
  })

  it('EARS-1031: acts on a replaced objection do not touch the one that stands', () => {
    const facts = (act: VoteOverrides) =>
      proposal(7, [
        ...ballots(5),
        vote(6, 'objection', act),
        vote(6, 'objection', { votedAt: at(DURING, HOUR) }),
      ])
    const late = at(DEADLINE, 9 * DAY)
    const standing = { accepted: false, objections: 1, reasons: ['objection_unanswered'] }
    const after = at(DURING, 2 * HOUR)
    expect(look(facts({ replies: [reply(after)] }), late).item).toMatchObject(standing)
    expect(look(facts({ reactions: [withdrawn(after)] }), late).item).toMatchObject(standing)
  })

  it('EARS-1031: of two answers of one moment the one recorded last counts, in any order of the rows', () => {
    const yes = vote(2, 'yes')
    const objection = vote(2, 'objection')
    for (const votes of [
      [yes, objection],
      [objection, yes],
    ]) {
      expect(look(proposal(2, [vote(1, 'yes'), ...votes]), DEADLINE).item).toMatchObject({
        yes: 1,
        objections: 1,
      })
    }
  })

  it('EARS-1031: a vote, its reply and the rejection of one moment count in that order', () => {
    // Each kind has ids of its own, so the ids say nothing about the order between kinds.
    const objection: VoteFacts = {
      ...vote(6, 'objection'),
      id: 9003,
      replies: [{ id: 9002, repliedAt: DURING }],
      reactions: [{ id: 9001, kind: 'reply_rejected', reactedAt: DURING }],
    }
    const { item } = look(proposal(7, [...ballots(5), objection]), at(DEADLINE, 9 * DAY))
    expect(item).toMatchObject({ accepted: false, objections: 1, unanswered: 1 })
    const silent = proposal(7, [...ballots(5), { ...objection, reactions: [] }])
    expect(look(silent, DEADLINE).item.accepted).toBe(true)
  })

  it('EARS-1031: the times come from the settings the proposal keeps', () => {
    const settings = { ...DEFAULT_APPROVAL_SETTINGS, replyDays: 4, reactionDays: 1 }
    const silent = proposal(7, ballots(5, [{}]), { settings })
    expect(look(silent, at(DEADLINE, 4 * DAY - MS)).round.stage).toBe('answering')
    expect(look(silent, at(DEADLINE, 4 * DAY)).round.stage).toBe('finished')

    const repliedAt = at(DEADLINE, 3 * DAY + HOUR)
    const replied = proposal(7, ballots(5, [{ replies: [reply(repliedAt)] }]), { settings })
    expect(look(replied, at(repliedAt, DAY - MS)).round.stage).toBe('answering')
    expect(look(replied, at(repliedAt, DAY)).item.accepted).toBe(true)
  })

  it('EARS-1031: a proposal that never opened a round is a draft', () => {
    expect(evaluateProposal(proposal(0, [], { rounds: [] }), DURING)).toMatchObject({
      state: 'draft',
      open: false,
      overAt: null,
      rounds: [],
    })
  })
})

/** The whole-budget example: article, amount, yes votes, objections. */
const LINES = [
  ['content', 420_000n, 6, 0],
  ['experts', 300_000n, 6, 0],
  ['platform', 200_000n, 4, 1],
  ['promotion', 120_000n, 5, 1],
  ['editing', 60_000n, 6, 0],
  ['support', 36_000n, 6, 0],
  ['services', 24_000n, 6, 0],
  ['reserve', 40_000n, 6, 0],
] as const
const FIRST_RESULT = at(DEADLINE, 3 * DAY)
const REPEAT_OPENED = at(DEADLINE, 4 * DAY)
const REPEAT_DEADLINE = moscowDayEnd('2027-03-22')

/** «Platform»'s reply is rejected, «Promotion»'s is met with silence. */
function wholeBudget(
  more: { first?: Partial<RoundFacts>; repeat?: RoundFacts; lastDay?: string } = {},
): BudgetFacts {
  const repliedAt = at(DEADLINE, HOUR)
  const votes = LINES.flatMap(([key, , yes, objections]) => {
    const reactions = key === 'platform' ? [rejected(at(repliedAt, HOUR))] : []
    const objection = { replies: [reply(repliedAt)], reactions }
    return ballots(yes, objections === 0 ? [] : [objection], 0, key)
  })
  const items = LINES.map(([key, amount]) => ({ key, amount }))
  const lastDay = more.lastDay ?? '2027-12-31'
  const rounds = [round({ items, votes, ...more.first })]
  if (more.repeat !== undefined) rounds.push(more.repeat)
  return {
    lastDay,
    closedOn: null,
    proposals: [proposal(7, [], { total: 1_200_000n, lastDay, rounds })],
  }
}
const repeatOfPlatform = (yes: number, more: Partial<RoundFacts> = {}): RoundFacts =>
  round({
    number: 2,
    openedAt: REPEAT_OPENED,
    deadlineOn: '2027-03-22',
    items: [{ key: 'platform', amount: 120_000n }],
    votes: ballots(yes, [], 0, 'platform').map((one) => ({
      ...one,
      votedAt: at(REPEAT_OPENED, HOUR),
    })),
    ...more,
  })

describe('what is in force (spec 746 EARS-1035)', () => {
  it('EARS-1035: the whole-budget example: 1,000,000 after the first round, 1,120,000 after the repeat', () => {
    const facts = wholeBudget({ repeat: repeatOfPlatform(5) })

    const voting = evaluateBudget(facts, at(DEADLINE, -MS))
    expect(voting).toMatchObject({ state: 'in_approval', limit: null })
    expect(voting.money).toEqual({
      total: 1_200_000n,
      inForce: 0n,
      inVote: 1_200_000n,
      notAgreed: 0n,
      undistributed: 0n,
    })
    expect(evaluateBudget(facts, at(FIRST_RESULT, -MS)).limit).toBeNull()

    const first = evaluateBudget(facts, FIRST_RESULT)
    expect(first).toMatchObject({ state: 'partly_approved', limit: 1_000_000n })
    expect(first.money).toMatchObject({ notAgreed: 200_000n, undistributed: 0n })
    expect(first.inForce.map((line) => line.key)).not.toContain('platform')
    expect(first.proposals[0]).toMatchObject({
      state: 'partly_accepted',
      awaitsRepeatDecision: true,
      open: true,
    })

    const repeating = evaluateBudget(facts, at(REPEAT_OPENED, DAY))
    expect(repeating).toMatchObject({ state: 'partly_approved', limit: 1_000_000n })
    expect(repeating.money).toMatchObject({ notAgreed: 120_000n, undistributed: 80_000n })

    const second = evaluateBudget(facts, REPEAT_DEADLINE)
    expect(second).toMatchObject({ state: 'approved', limit: 1_120_000n })
    expect(second.money).toEqual({
      total: 1_200_000n,
      inForce: 1_120_000n,
      inVote: 0n,
      notAgreed: 0n,
      undistributed: 80_000n,
    })
    expect(second.inForce).toContainEqual({ key: 'platform', amount: 120_000n })
  })

  it('EARS-1035: a line refused in the repeat round too becomes «Не распределено»', () => {
    const after = evaluateBudget(wholeBudget({ repeat: repeatOfPlatform(3) }), REPEAT_DEADLINE)
    expect(after).toMatchObject({ state: 'partly_approved', limit: 1_000_000n })
    expect(after.money).toMatchObject({ notAgreed: 0n, undistributed: 200_000n })
    expect(after.proposals[0]).toMatchObject({ state: 'partly_accepted', open: false })
  })

  it('EARS-1035: giving the repeat round up releases the money at that moment', () => {
    const givenUpAt = at(FIRST_RESULT, DAY)
    const facts = wholeBudget({ first: { givenUpAt } })
    expect(evaluateBudget(facts, at(givenUpAt, -MS)).money?.notAgreed).toBe(200_000n)
    const after = evaluateBudget(facts, givenUpAt)
    expect(after.money).toMatchObject({ notAgreed: 0n, undistributed: 200_000n })
    expect(after.proposals[0]).toMatchObject({
      open: false,
      overAt: givenUpAt,
      awaitsRepeatDecision: false,
    })
  })

  it('EARS-1035: a withdrawn repeat round leaves what the first round accepted', () => {
    const withdrawnAt = at(REPEAT_OPENED, DAY)
    const facts = wholeBudget({ repeat: repeatOfPlatform(5, { withdrawnAt }) })
    const after = evaluateBudget(facts, at(REPEAT_DEADLINE, DAY))
    expect(after).toMatchObject({ state: 'partly_approved', limit: 1_000_000n })
    expect(after.money).toMatchObject({ notAgreed: 0n, undistributed: 200_000n })
    expect(after.proposals[0]).toMatchObject({ state: 'partly_accepted', overAt: withdrawnAt })
  })

  it('EARS-1035: a line set to zero for the repeat leaves the proposal, so the rest is «Утверждён»', () => {
    const items = [
      { key: 'a', amount: 60n },
      { key: 'b', amount: 30n },
      { key: 'c', amount: 10n },
    ]
    const second = round({
      number: 2,
      openedAt: at(DEADLINE, HOUR),
      deadlineOn: '2027-03-20',
      items: [
        { key: 'b', amount: 40n },
        { key: 'c', amount: 0n },
      ],
      votes: ballots(3, [], 0, 'b').map((one) => ({ ...one, votedAt: at(DEADLINE, DAY) })),
    })
    const first = round({ items, votes: ballots(2, [], 0, 'a') })
    const facts: BudgetFacts = {
      lastDay: '2027-12-31',
      closedOn: null,
      proposals: [proposal(3, [], { rounds: [first, second] })],
    }
    // Nobody votes on the zero line, so three answers to the other one are all answers.
    expect(evaluateBudget(facts, at(DEADLINE, DAY))).toMatchObject({
      state: 'approved',
      limit: 100n,
    })
  })

  it('EARS-1035: a withdrawn first round brings nothing into force and the budget is a draft again', () => {
    const withdrawnAt = at(DURING, DAY)
    const after = evaluateBudget(wholeBudget({ first: { withdrawnAt } }), at(DEADLINE, 9 * DAY))
    expect(after).toMatchObject({ state: 'draft', limit: null, inForce: [] })
    expect(after.proposals[0]).toMatchObject({
      state: 'withdrawn',
      open: false,
      overAt: withdrawnAt,
      awaitsRepeatDecision: false,
    })
  })

  it('EARS-1035: a withdrawal at the moment of the result changes nothing', () => {
    const facts = wholeBudget({ first: { withdrawnAt: FIRST_RESULT } })
    expect(evaluateBudget(facts, FIRST_RESULT).limit).toBe(1_000_000n)
  })

  it('EARS-1035: nothing accepted is «Не утверждён», and a new draft makes it «Черновик»', () => {
    const failed = proposal(7, ballots(2))
    const facts: BudgetFacts = { lastDay: '2027-12-31', closedOn: null, proposals: [failed] }
    expect(evaluateBudget(facts, DEADLINE)).toMatchObject({ state: 'not_approved', limit: null })
    const again = { ...facts, proposals: [failed, proposal(0, [], { rounds: [] })] }
    expect(evaluateBudget(again, DEADLINE)).toMatchObject({ state: 'draft', money: null })
    expect(evaluateBudget({ ...facts, proposals: [] }, DEADLINE).state).toBe('draft')
  })

  it('EARS-1035: the period ends: the budget closes and an undecided repeat round is over', () => {
    const facts = wholeBudget({ lastDay: '2027-03-25' })
    const end = moscowDayEnd('2027-03-25')
    expect(evaluateBudget(facts, at(end, -MS)).state).toBe('partly_approved')
    const closed = evaluateBudget(facts, end)
    expect(closed).toMatchObject({ state: 'closed', limit: 1_000_000n })
    expect(closed.proposals[0]).toMatchObject({ open: false, overAt: end })
    expect(closed.money).toMatchObject({ notAgreed: 0n, undistributed: 200_000n })
  })

  it('EARS-1035: the period ends during the answering stage: not closed until the result, which counts', () => {
    const facts = wholeBudget({ lastDay: '2027-03-08' })
    expect(evaluateBudget(facts, at(FIRST_RESULT, -MS)).state).toBe('in_approval')
    expect(evaluateBudget(facts, FIRST_RESULT)).toMatchObject({
      state: 'closed',
      limit: 1_000_000n,
    })
  })

  it('EARS-1035: a budget closed without a vote is closed from that Moscow day', () => {
    const facts: BudgetFacts = { lastDay: '2027-12-31', closedOn: '2027-03-05', proposals: [] }
    expect(evaluateBudget(facts, at(moscowDayEnd('2027-03-04'), -MS)).state).toBe('draft')
    expect(evaluateBudget(facts, moscowDayEnd('2027-03-04')).state).toBe('closed')
  })

  it('EARS-1031: a budget with an accepted change is refused, never read with the old amounts', () => {
    const facts = wholeBudget()
    const change = proposal(2, [], {
      kind: 'change',
      total: null,
      rounds: [
        round({
          items: [{ key: WHOLE_PROPOSAL, amount: null }],
          votes: ballots(2, [], 0, WHOLE_PROPOSAL),
        }),
      ],
    })
    expect(() =>
      evaluateBudget({ ...facts, proposals: [...facts.proposals, change] }, FIRST_RESULT),
    ).toThrow(/#772/)
  })
})

describe('what a vote would do before it is given (spec 746 §C)', () => {
  const facts: BudgetFacts = {
    lastDay: '2027-12-31',
    closedOn: null,
    proposals: [proposal(3, [vote(1, 'yes'), vote(2, 'yes')])],
  }
  const now = at(DURING, HOUR)
  const wouldEnd = (answer: VoteFacts['answer'], voterId = 3) =>
    votesWouldEnd(facts, 1, [{ voterId, item: 'content', answer }], now)

  it('EARS-1029: the last answer ends the round, an objection or a changed answer does not', () => {
    expect(wouldEnd('yes')).toBe(true)
    expect(wouldEnd('abstention')).toBe(true)
    expect(wouldEnd('objection')).toBe(false)
    expect(wouldEnd('abstention', 1)).toBe(false)
  })

  it('EARS-1029: a changed answer ends it where it was the only objection left', () => {
    const objected: BudgetFacts = {
      ...facts,
      proposals: [proposal(2, [vote(1, 'yes'), vote(2, 'objection', { votedAt: now })])],
    }
    const change = { voterId: 2, item: 'content', answer: 'yes' as const }
    // At the very moment of the answer it replaces, the later one still counts.
    expect(votesWouldEnd(objected, 1, [change], now)).toBe(true)
  })

  it('EARS-1029: nothing given ends nothing', () => {
    expect(votesWouldEnd(facts, 1, [], now)).toBe(false)
  })
})

describe('a word on an objection that ends the round (spec 746 §C)', () => {
  const now = at(DEADLINE, HOUR)
  const wouldEnd = (
    votes: VoteFacts[],
    voteId: number,
    moment = now,
    kind: 'objection_withdrawn' | 'reply_rejected' = 'objection_withdrawn',
  ) =>
    reactionWouldEnd(
      { lastDay: '2027-12-31', closedOn: null, proposals: [proposal(7, votes)] },
      1,
      { voteId, kind },
      moment,
    )

  it('EARS-1029: the last objection the answering stage waits for ends it, one of two does not', () => {
    const one = ballots(5, [{}])
    expect(wouldEnd(one, one[5]!.id)).toBe(true)
    const two = ballots(5, [{}, {}])
    expect(wouldEnd(two, two[5]!.id)).toBe(false)
  })

  it('EARS-1029: before the deadline it ends only a round everybody has answered', () => {
    const full = ballots(5, [{}], 1)
    expect(wouldEnd(full, full[5]!.id, at(DURING, HOUR))).toBe(true)
    const silent = ballots(5, [{}])
    expect(wouldEnd(silent, silent[5]!.id, at(DURING, HOUR))).toBe(false)
  })

  it('EARS-1029: a rejected reply ends it only once the author has no time left to add to it', () => {
    const replied = ballots(5, [{ replies: [reply(at(DEADLINE, 2 * DAY))] }])
    const rejectedAt = (moment: Date) => wouldEnd(replied, replied[5]!.id, moment, 'reply_rejected')
    expect(rejectedAt(at(DEADLINE, 3 * DAY - MS))).toBe(false)
    expect(rejectedAt(at(DEADLINE, 3 * DAY))).toBe(true)
  })
})

describe('when the answering stage has to be over (spec 746 §C)', () => {
  const now = at(DEADLINE, HOUR)
  const latest = (objections: VoteOverrides[], moment = now) =>
    look(proposal(7, ballots(4, objections)), moment).round.latestResultAt
  // The defaults: three days to reply, two days to react to it.
  const REPLY_UNTIL = at(DEADLINE, 3 * DAY)

  it('EARS-1028: a reply of the last minute still leaves the objector the time to react', () => {
    expect(latest([{}])).toEqual(at(REPLY_UNTIL, 2 * DAY))
  })

  it('EARS-1028: after a reply it is the time to react, or to reply again if that is later', () => {
    const early = { replies: [reply(at(DEADLINE, MS))] }
    expect(latest([early])).toEqual(REPLY_UNTIL)
    const late = { replies: [reply(at(DEADLINE, 2 * DAY))] }
    expect(latest([late], at(DEADLINE, 2 * DAY + HOUR))).toEqual(at(DEADLINE, 4 * DAY))
  })

  it('EARS-1028: a rejected reply waits to the end of the time to reply', () => {
    const refused = {
      replies: [reply(at(DEADLINE, MS))],
      reactions: [rejected(at(DEADLINE, 2 * MS))],
    }
    expect(latest([refused])).toEqual(REPLY_UNTIL)
  })

  it('EARS-1028: the latest of the articles counts, and outside that stage there is none', () => {
    const facts = proposal(7, [
      ...ballots(4, [{ replies: [reply(at(DEADLINE, MS))] }]),
      ...ballots(4, [{}], 0, 'experts'),
    ])
    const both = {
      ...facts,
      rounds: [
        {
          ...facts.rounds[0]!,
          items: [
            { key: 'content', amount: 60n },
            { key: 'experts', amount: 40n },
          ],
        },
      ],
    }
    expect(look(both, now).round.latestResultAt).toEqual(at(REPLY_UNTIL, 2 * DAY))
    expect(latest([{}], DURING)).toBeNull()
    expect(latest([{}], at(DEADLINE, 9 * DAY))).toBeNull()
  })
})

describe('whose word an objection waits for (spec 746 §C)', () => {
  type Act = 'reply' | 'reject' | 'lift'
  const REPLY_UNTIL = at(DEADLINE, 3 * DAY)

  /** Five of seven said yes and one objects; the acts come an hour apart from `start` on. */
  function played(acts: Act[], now: Date, start = DEADLINE) {
    const replies: { id: number; repliedAt: Date }[] = []
    const reactions: (Reaction & { replyId: number | null })[] = []
    acts.forEach((act, index) => {
      const moment = at(start, (index + 1) * HOUR)
      if (act === 'reply') replies.push(reply(moment))
      else if (act === 'lift') reactions.push({ ...withdrawn(moment), replyId: null })
      else reactions.push({ ...rejected(moment), replyId: replies.at(-1)!.id })
    })
    const { round, item } = look(proposal(7, ballots(5, [{ replies, reactions }])), now)
    const [standing] = item.standing
    return {
      stage: round.stage,
      accepted: item.accepted,
      awaits: standing === undefined ? null : awaitedBy(standing, { replies, reactions }),
    }
  }
  const TWICE: Act[] = ['reply', 'reject', 'reply']
  const REFUSED = { stage: 'finished', accepted: false, awaits: null }
  const ACCEPTED = { stage: 'finished', accepted: true, awaits: null }

  it.each<[Act[], 'author' | 'objector']>([
    [[], 'author'],
    [['reply'], 'objector'],
    [['reply', 'reply'], 'objector'],
    [['reply', 'reject'], 'author'],
    // Example 10: the objection is still «rejected», and the word is the objector's.
    [TWICE, 'objector'],
    // The server refuses a second rejection (EARS-1027), so no round comes to these states:
    // the rows, and those with one below, only complete the pure function.
    [[...TWICE, 'reject'], 'author'],
    [[...TWICE, 'reject', 'reply'], 'objector'],
  ])(
    'EARS-1027/1028: after %j it is the %s, while votes come in and after them',
    (acts, awaits) => {
      const running = { accepted: null, awaits }
      expect(played(acts, at(DURING, 9 * HOUR), DURING)).toEqual({ ...running, stage: 'voting' })
      expect(played(acts, at(DEADLINE, 9 * HOUR))).toEqual({ ...running, stage: 'answering' })
    },
  )

  it.each<[string, Act[], Date, object]>([
    ['no reply', [], REPLY_UNTIL, REFUSED],
    ['a reply met with silence', ['reply'], at(DEADLINE, HOUR + 2 * DAY), ACCEPTED],
    ['a rejection and no further reply', ['reply', 'reject'], REPLY_UNTIL, REFUSED],
    ['a further reply met with silence, example 10', TWICE, REPLY_UNTIL, REFUSED],
    ['a second rejection', [...TWICE, 'reject'], REPLY_UNTIL, REFUSED],
  ])('EARS-1028: time runs out after %s', (_, acts, end, result) => {
    expect(played(acts, at(end, -MS)).stage).toBe('answering')
    expect(played(acts, end)).toEqual(result)
  })

  it('EARS-1027: an objection lifted after the further reply waits for nobody, example 11', () => {
    expect(played([...TWICE, 'lift'], at(DEADLINE, 9 * HOUR))).toEqual(ACCEPTED)
    expect(played([...TWICE, 'reject', 'lift'], at(DEADLINE, 9 * HOUR))).toEqual(ACCEPTED)
  })

  it('EARS-1027: a rejection of the first reply that came after the second leaves the word to the objector', () => {
    const standing = {
      voteId: 1,
      status: 'rejected' as const,
      rejectUntil: null,
      replyUntil: REPLY_UNTIL,
    }
    const replies = [{ id: 1 }, { id: 2 }]
    const reactions = [{ kind: 'reply_rejected' as const, replyId: 1 }]
    expect(awaitedBy(standing, { replies, reactions })).toBe('objector')
  })
})

describe('the refused money of a proposal that is over (spec 746 §D)', () => {
  it('EARS-1035: with the deadline on the last day it is undistributed at once', () => {
    const facts = proposal(7, [...ballots(5), ...ballots(3, [], 0, 'experts')], {
      total: 100n,
      lastDay: '2027-03-08',
    })
    const items = [
      { key: 'content', amount: 60n },
      { key: 'experts', amount: 40n },
    ]
    const proposals = [{ ...facts, rounds: [{ ...facts.rounds[0]!, items }] }]
    const { money } = evaluateBudget({ lastDay: '2027-03-08', closedOn: null, proposals }, DEADLINE)
    expect(money).toMatchObject({ inForce: 60n, notAgreed: 0n, undistributed: 40n })
  })
})
