import { describe, expect, it } from 'vitest'

import {
  cancelledVoteOf,
  daysAfter,
  evaluateBudget,
  evaluateProposal,
  itemsPassingWith,
  moscowDayEnd,
  moscowDayOf,
  votesNeeded,
  WHOLE_PROPOSAL,
  type BudgetFacts,
  type ItemFacts,
  type LineVersionFacts,
  type ProposalFacts,
  type RoundFacts,
  type VoteFacts,
} from '@/lib/finance/approval/result'
import { DEFAULT_APPROVAL_SETTINGS } from '@/lib/finance/approval/settings'
import { passTitle } from '@/lib/finance/approval/words'

/**
 * The function that computes a vote (spec 746 EARS-1031) on the worked examples of
 * the spec, with moments on both sides of every boundary. Invented figures.
 *
 * Day 0 is 1 March 2027 and the vote opens at noon in Moscow. Day 7 is 8 March, so the
 * term is over at 9 March 00:00 Moscow time, 8 March 21:00 UTC.
 */
const OPENED = new Date('2027-03-01T09:00:00Z')
const TERM = new Date('2027-03-08T21:00:00Z')
const MS = 1
const HOUR = 3_600_000
const DAY = 24 * HOUR
const LATER = new Date('2027-06-01T00:00:00Z')
const at = (from: Date, offset: number): Date => new Date(from.getTime() + offset)
/** A Moscow time on day `n` of the vote. */
const day = (n: number, time = '12:00'): Date =>
  new Date(`${daysAfter('2027-03-01', n)}T${time}:00+03:00`)
/** The end of day `n`. */
const endOf = (n: number): Date => moscowDayEnd(daysAfter('2027-03-01', n))

let nextId = 1
const id = (): number => nextId++

type VoteOverrides = Partial<Pick<VoteFacts, 'votedAt' | 'replies' | 'liftings'>>

function vote(voterId: number, answer: VoteFacts['answer'], more: VoteOverrides = {}): VoteFacts {
  return { id: id(), voterId, answer, votedAt: day(1), replies: [], liftings: [], ...more }
}
const replied = (...moments: Date[]) => moments.map((repliedAt) => ({ id: id(), repliedAt }))
const lifted = (liftedAt: Date) => [{ id: id(), liftedAt }]

const people = (count: number): number[] => Array.from({ length: count }, (_, index) => index + 1)

/** `yes` voters first, then one voter per objection, then the abstentions; the rest are silent. */
function ballots(
  yes: number,
  objections: VoteOverrides[] = [],
  abstentions = 0,
  votedAt = day(1),
): VoteFacts[] {
  return [
    ...people(yes).map((voter) => vote(voter, 'yes', { votedAt })),
    ...objections.map((more, index) => vote(yes + index + 1, 'objection', { votedAt, ...more })),
    ...people(abstentions).map((n) => vote(yes + objections.length + n, 'abstention', { votedAt })),
  ]
}

function version(votes: VoteFacts[], more: Partial<LineVersionFacts> = {}): LineVersionFacts {
  return {
    lineId: id(),
    version: 1,
    amount: 100n,
    putAt: OPENED,
    termEndsOn: '2027-03-08',
    votes,
    ...more,
  }
}
const item = (key: string, ...versions: LineVersionFacts[]): ItemFacts => ({ key, versions })

function round(items: ItemFacts[], more: Partial<RoundFacts> = {}): RoundFacts {
  return { id: 1, openedAt: OPENED, withdrawnAt: null, items, ...more }
}

function proposal(
  voters: number,
  items: ItemFacts[],
  more: Partial<ProposalFacts> = {},
): ProposalFacts {
  return {
    kind: 'initial',
    total: 100n,
    lastDay: '2027-12-31',
    settings: DEFAULT_APPROVAL_SETTINGS,
    voterIds: people(voters),
    round: round(items),
    ...more,
  }
}
/** One article, voted on once. */
const single = (voters: number, votes: VoteFacts[], more: Partial<ProposalFacts> = {}) =>
  proposal(voters, [item('content', version(votes))], more)

const look = (facts: ProposalFacts, now: Date) => evaluateProposal(facts, now).items[0]

const BY_TERM = { cause: 'time', ended: 'term' }
const BY_RECONSIDERING = { cause: 'time', ended: 'reconsideration' }
const byAct = (act: 'vote' | 'reply' | 'lifting') => ({ cause: 'act', act })

/** Open a moment before, passed at the moment itself, and the same when read much later. */
function expectPasses(facts: ProposalFacts, moment: Date, by: object): void {
  expect(look(facts, at(moment, -MS))).toMatchObject({ status: 'open', closedAt: null })
  for (const now of [moment, LATER]) {
    const result = look(facts, now)
    expect(result).toMatchObject({ status: 'accepted', state: null, closedAt: moment })
    expect(result.passedBy).toMatchObject(by)
  }
}
function expectOpen(facts: ProposalFacts, state: string): void {
  expect(look(facts, LATER)).toMatchObject({ status: 'open', state, closedAt: null })
  expect(evaluateProposal(facts, LATER)).toMatchObject({ state: 'voting', open: true })
}

describe('the worked examples (spec 746 §C)', () => {
  const answered = { replies: replied(day(2)) }

  it('EARS-1025: example 1: one never answers: passes at the end of day 7', () => {
    const facts = single(7, ballots(5, [], 1))
    expectPasses(facts, endOf(7), BY_TERM)
    expect(endOf(7)).toEqual(TERM)
    expect(look(facts, TERM)).toMatchObject({
      voters: 7,
      needed: 4,
      yes: 5,
      objections: 0,
      abstentions: 1,
      silent: 1,
    })
    expect(look(facts, at(TERM, -MS)).state).toBe('majority')
  })

  it('EARS-1025: example 2: the last answer on day 3 passes it', () => {
    const last = vote(7, 'abstention', { votedAt: day(3) })
    const facts = single(7, [...ballots(5, [], 1), last])
    expectPasses(facts, day(3), { ...byAct('vote'), id: last.id })
  })

  it('EARS-1026: example 3: 3 yes and 4 abstentions of 7 stay open', () => {
    const facts = single(7, ballots(3, [], 4))
    expectOpen(facts, 'no_majority')
    expect(look(facts, LATER)).toMatchObject({ yes: 3, abstentions: 4, silent: 0, unanswered: 0 })
  })

  it('EARS-1017: example 4: an abstention that becomes a yes on day 12 passes it', () => {
    const late = vote(4, 'yes', { votedAt: day(12) })
    expectPasses(single(7, [...ballots(3, [], 4), late]), day(12), byAct('vote'))
  })

  it('EARS-1025: example 5: half is not a majority, with every objection answered', () => {
    const facts = single(6, ballots(3, [answered, answered, answered]))
    expectOpen(facts, 'no_majority')
    expect(look(facts, LATER)).toMatchObject({ needed: 4, objections: 3, unanswered: 0 })
  })

  it('EARS-1027: example 6: without a reply it waits for the author', () => {
    const facts = single(7, ballots(5, [{}]))
    expect(look(facts, day(20))).toMatchObject({ status: 'open', state: 'objection' })
    expectOpen(facts, 'objection')
  })

  it('EARS-1025: example 7: replied on day 2, still against: the majority decides on day 7', () => {
    const facts = single(7, ballots(5, [answered]))
    expectPasses(facts, endOf(7), BY_TERM)
    expect(look(facts, TERM)).toMatchObject({ objections: 1, unanswered: 0, silent: 1 })
  })

  it('EARS-1025: example 8: everybody has answered, but an objection stands: not before day 7', () => {
    const facts = single(7, ballots(6, [answered]))
    expect(look(facts, day(5))).toMatchObject({ state: 'majority', silent: 0 })
    expectPasses(facts, endOf(7), BY_TERM)
  })

  it('EARS-1027: example 9: as 8, the lifting of day 5 passes it', () => {
    const facts = single(7, ballots(6, [{ ...answered, liftings: lifted(day(5)) }]))
    expectPasses(facts, day(5), byAct('lifting'))
    expect(look(facts, day(5))).toMatchObject({ objections: 0, abstentions: 1 })
  })

  it('EARS-1027: example 10: first reply on day 9 at 10:00: passes on day 11 at 10:00', () => {
    const facts = single(7, ballots(5, [{ replies: replied(day(9, '10:00')) }]))
    expectPasses(facts, day(11, '10:00'), BY_RECONSIDERING)
  })

  it('EARS-1027: example 11: of two objectors the later time to reconsider counts', () => {
    const facts = single(
      7,
      ballots(4, [{ replies: replied(day(3)) }, { replies: replied(day(6, '12:00')) }], 1),
    )
    expectPasses(facts, day(8, '12:00'), BY_RECONSIDERING)
  })

  /** Reply on day 6 at 10:00, reworded on day 7, second reply at `second`. */
  const reworded = (second: Date) =>
    single(7, [
      ...ballots(5, [{ replies: replied(day(6, '10:00')) }]),
      vote(6, 'objection', { votedAt: day(7), replies: replied(second) }),
    ])

  it('EARS-1027: example 12: reworded and replied within the time, which runs from the first reply', () => {
    const facts = reworded(day(8, '09:00'))
    expect(look(facts, day(7))).toMatchObject({ state: 'objection' })
    expectPasses(facts, day(8, '10:00'), BY_RECONSIDERING)
  })

  it('EARS-1027: example 13: a second reply after that time passes it at once', () => {
    expectPasses(reworded(day(10)), day(10), byAct('reply'))
  })

  it('EARS-1027: example 14: lifted and raised anew: no second time to reconsider', () => {
    const facts = single(7, [
      ...ballots(5, [{ ...answered, liftings: lifted(day(3)) }]),
      vote(6, 'objection', { votedAt: day(6), replies: replied(day(9)) }),
    ])
    expect(look(facts, day(8))).toMatchObject({ state: 'objection' })
    expectPasses(facts, day(9), byAct('reply'))
  })

  it('EARS-1025: example 15: an answered objection does not add a fourth yes', () => {
    const facts = single(7, [
      ...ballots(4, [], 2),
      vote(4, 'objection', { votedAt: day(7), replies: replied(day(7, '13:00')) }),
    ])
    expectOpen(facts, 'no_majority')
    expect(look(facts, LATER)).toMatchObject({ yes: 3, objections: 1, abstentions: 2, silent: 1 })
  })

  it('EARS-1025: example 16: a changed amount is voted on anew, to the end of day 12', () => {
    const facts = proposal(7, [
      item(
        'content',
        version(ballots(5)),
        version(ballots(5, [], 0, day(6)), {
          version: 2,
          amount: 80n,
          putAt: day(5),
          termEndsOn: daysAfter('2027-03-01', 12),
        }),
      ),
    ])
    expect(look(facts, day(5))).toMatchObject({ version: 2, amount: 80n, yes: 0, silent: 7 })
    expectPasses(facts, endOf(12), BY_TERM)
    expect(look(facts, LATER)).toMatchObject({ version: 2, amount: 80n, yes: 5, silent: 2 })
  })

  it('EARS-1025: example 17: of two voters both have to say yes', () => {
    expectOpen(single(2, ballots(1)), 'no_majority')
    expectPasses(single(2, ballots(2)), day(1), byAct('vote'))
  })

  it.each(['change', 'limit'] as const)(
    'EARS-1025: example 18: one person does not stop a %s proposal',
    (kind) => {
      const one = item(
        WHOLE_PROPOSAL,
        version(ballots(5, [answered]), { amount: null, lineId: null }),
      )
      const more = { kind, total: null, ...(kind === 'limit' ? { lastDay: null } : {}) }
      const facts = proposal(7, [one], more)
      expectPasses(facts, endOf(7), BY_TERM)
      expect(evaluateProposal(facts, TERM)).toMatchObject({ state: 'accepted', overAt: TERM })
    },
  )
})

/** The whole-budget example: total 1,200,000, seven voters. */
const PLATFORM_LOWERED = day(9)
const PLATFORM_PASSES = endOf(16)
const PROMOTION_PASSES = day(8, '12:00')
function wholeBudget(more: { round?: Partial<RoundFacts>; lastDay?: string } = {}): BudgetFacts {
  const six = (key: string, amount: bigint) => item(key, version(ballots(6), { amount }))
  const items = [
    six('content', 420_000n),
    six('experts', 300_000n),
    item(
      'platform',
      version(ballots(3, [{}, {}]), { amount: 200_000n }),
      version(ballots(5, [], 0, day(10)), {
        version: 2,
        amount: 120_000n,
        putAt: PLATFORM_LOWERED,
        termEndsOn: daysAfter('2027-03-01', 16),
      }),
    ),
    item(
      'promotion',
      version(ballots(5, [{ replies: replied(day(6, '12:00')) }]), { amount: 120_000n }),
    ),
    six('editing', 60_000n),
    six('support', 36_000n),
    item(
      'services',
      version([...ballots(6), vote(7, 'abstention', { votedAt: day(4) })], { amount: 24_000n }),
    ),
    six('reserve', 40_000n),
  ]
  const lastDay = more.lastDay ?? '2027-12-31'
  return {
    lastDay,
    closedOn: null,
    proposals: [proposal(7, [], { total: 1_200_000n, lastDay, round: round(items, more.round) })],
  }
}

describe('what is in force (spec 746 EARS-1035)', () => {
  it('EARS-1035: the whole-budget example: every line passes at its own moment', () => {
    const [result] = evaluateBudget(wholeBudget(), LATER).proposals
    expect(result.items.map(({ key, closedAt, amount }) => [key, closedAt, amount])).toEqual([
      ['content', endOf(7), 420_000n],
      ['experts', endOf(7), 300_000n],
      ['platform', PLATFORM_PASSES, 120_000n],
      ['promotion', PROMOTION_PASSES, 120_000n],
      ['editing', endOf(7), 60_000n],
      ['support', endOf(7), 36_000n],
      ['services', day(4), 24_000n],
      ['reserve', endOf(7), 40_000n],
    ])
    expect(result).toMatchObject({ state: 'accepted', open: false, overAt: PLATFORM_PASSES })
  })

  it.each([
    [at(day(4), -MS), 'in_approval', null, 1_200_000n, 0n],
    [day(4), 'partly_approved', 24_000n, 1_176_000n, 0n],
    [at(endOf(7), -MS), 'partly_approved', 24_000n, 1_176_000n, 0n],
    [endOf(7), 'partly_approved', 880_000n, 320_000n, 0n],
    [at(PROMOTION_PASSES, -MS), 'partly_approved', 880_000n, 320_000n, 0n],
    [PROMOTION_PASSES, 'partly_approved', 1_000_000n, 200_000n, 0n],
    [PLATFORM_LOWERED, 'partly_approved', 1_000_000n, 120_000n, 80_000n],
    [at(PLATFORM_PASSES, -MS), 'partly_approved', 1_000_000n, 120_000n, 80_000n],
    [PLATFORM_PASSES, 'approved', 1_120_000n, 0n, 80_000n],
  ])('EARS-1035: the whole-budget example at %s', (now, state, limit, inVote, undistributed) => {
    const result = evaluateBudget(wholeBudget(), now)
    expect(result).toMatchObject({ state, limit })
    expect(result.money).toEqual({
      total: 1_200_000n,
      inForce: limit ?? 0n,
      inVote,
      undistributed,
      leftOut: 0n,
    })
  })

  it('EARS-1022: the lowered article is voted on anew: old answers are gone, and 80,000 stays undistributed', () => {
    const platform = (now: Date) =>
      evaluateBudget(wholeBudget(), now).proposals[0].items.find(({ key }) => key === 'platform')
    expect(platform(at(PLATFORM_LOWERED, -MS))).toMatchObject({ yes: 3, objections: 2, silent: 2 })
    expect(platform(PLATFORM_LOWERED)).toMatchObject({
      version: 2,
      amount: 120_000n,
      yes: 0,
      objections: 0,
      silent: 7,
      termEndsAt: PLATFORM_PASSES,
    })
    expect(platform(at(PLATFORM_PASSES, -MS))).toMatchObject({ status: 'open', yes: 5, silent: 2 })
    expect(platform(PLATFORM_PASSES)).toMatchObject({ status: 'accepted', passedBy: BY_TERM })
    expect(evaluateBudget(wholeBudget(), PLATFORM_PASSES)).toMatchObject({
      state: 'approved',
      limit: 1_120_000n,
      money: { total: 1_200_000n, undistributed: 80_000n, leftOut: 0n },
    })
  })

  it('EARS-1021: cancelled at 1,000,000: the 200,000 of the open article is «Не распределено»', () => {
    const facts = wholeBudget({ round: { withdrawnAt: day(8, '18:00') } })
    const after = evaluateBudget(facts, LATER)
    expect(after).toMatchObject({ state: 'partly_approved', limit: 1_000_000n })
    expect(after.money).toMatchObject({ inVote: 0n, undistributed: 200_000n, leftOut: 200_000n })
  })

  it('EARS-1035: money given up and money of the articles left out are told apart', () => {
    // 80,000 was given up on day 9 and belongs to no article; 120,000 is the article’s own.
    const facts = wholeBudget({ round: { withdrawnAt: day(10) } })
    const { money } = evaluateBudget(facts, LATER)
    expect(money).toMatchObject({ undistributed: 200_000n, leftOut: 120_000n })
  })

  it('EARS-1035: the period ends with an article open: closed, not accepted, the rest in force', () => {
    const facts = wholeBudget({ lastDay: daysAfter('2027-03-01', 8) })
    const after = evaluateBudget(facts, endOf(8))
    expect(after).toMatchObject({ state: 'closed', limit: 1_000_000n })
    expect(after.proposals[0].items[2]).toMatchObject({ status: 'not_accepted', version: 1 })
  })

  it('EARS-1004: a new proposal after one cancelled with nothing in force counts by itself', () => {
    const facts = wholeBudget({ round: { withdrawnAt: day(2) } })
    const draft = proposal(7, [], { total: 900n, round: null })
    const started = evaluateBudget({ ...facts, proposals: [...facts.proposals, draft] }, day(3))
    expect(started).toMatchObject({ state: 'draft', limit: null, money: null })

    const opened = proposal(3, [], {
      total: 900n,
      round: round([item('content', version(ballots(3, [], 0, day(5)), { amount: 900n }))], {
        id: 2,
        openedAt: day(4),
      }),
    })
    const both = { ...facts, proposals: [...facts.proposals, opened] }
    expect(evaluateBudget(both, at(day(5), -MS))).toMatchObject({
      state: 'in_approval',
      limit: null,
      money: { total: 900n, inVote: 900n },
    })
    const after = evaluateBudget(both, LATER)
    expect(after).toMatchObject({ state: 'approved', limit: 900n })
    expect(after.proposals.map(({ state }) => state)).toEqual(['withdrawn', 'accepted'])
  })

  it('EARS-1021: the list is told of a cancelled vote alone, with a part in force or with nothing', () => {
    const told = (round: Partial<RoundFacts>, now: Date, lastDay?: string) => {
      const { state, proposals } = evaluateBudget(wholeBudget({ round, lastDay }), now)
      return [state, cancelledVoteOf(proposals)]
    }
    const late = day(10, '18:00')
    expect(told({ withdrawnAt: late }, LATER)).toEqual(['partly_approved', late])
    expect(told({ withdrawnAt: day(2) }, LATER)).toEqual(['draft', day(2)])
    expect(told({}, day(2))).toEqual(['in_approval', null])
    expect(told({}, day(5))).toEqual(['partly_approved', null])
    expect(told({}, LATER, daysAfter('2027-03-01', 8))).toEqual(['closed', null])
  })

  it('EARS-1021: cancelling keeps what is in force and releases the rest', () => {
    const withdrawnAt = day(10, '18:00')
    const facts = wholeBudget({ round: { withdrawnAt } })
    expect(evaluateBudget(facts, at(withdrawnAt, -MS)).proposals[0].open).toBe(true)
    const after = evaluateBudget(facts, LATER)
    expect(after).toMatchObject({ state: 'partly_approved', limit: 1_000_000n })
    expect(after.money).toMatchObject({ inVote: 0n, undistributed: 200_000n })
    const [result] = after.proposals
    expect(result).toMatchObject({ state: 'partly_accepted', open: false, overAt: withdrawnAt })
    // The votes given until then stay readable, with the counts of that moment.
    expect(result.items.find(({ key }) => key === 'platform')).toMatchObject({
      status: 'not_accepted',
      state: null,
      yes: 5,
    })
  })

  it('EARS-1021: a vote cancelled with nothing in force makes the budget a draft again', () => {
    const withdrawnAt = day(2)
    const after = evaluateBudget(wholeBudget({ round: { withdrawnAt } }), LATER)
    expect(after).toMatchObject({ state: 'draft', limit: null, inForce: [] })
    expect(after.money).toMatchObject({ inVote: 0n, undistributed: 1_200_000n })
    expect(after.proposals[0]).toMatchObject({ state: 'withdrawn', overAt: withdrawnAt })
  })

  it('EARS-1021: an item that passes at the moment of the cancelling counts', () => {
    const after = evaluateBudget(wholeBudget({ round: { withdrawnAt: endOf(7) } }), LATER)
    expect(after.limit).toBe(880_000n)
  })

  it.each(['change', 'limit'] as const)(
    'EARS-1021: a cancelled %s proposal is «Отменено»',
    (kind) => {
      const one = item(WHOLE_PROPOSAL, version(ballots(5), { amount: null, lineId: null }))
      const facts = proposal(7, [], { kind, round: round([one], { withdrawnAt: day(3) }) })
      expect(evaluateProposal(facts, LATER)).toMatchObject({ state: 'withdrawn', open: false })
    },
  )

  it('EARS-1021: an administrator may cancel once the usual term has run since the opening', () => {
    const settings = { ...DEFAULT_APPROVAL_SETTINGS, votingDays: 3 }
    // Neither the longer term chosen nor a changed amount moves that day.
    const changed = version([], { version: 2, putAt: day(2), termEndsOn: '2027-03-20' })
    const facts = proposal(7, [item('content', version([]), changed)], { settings })
    expect(evaluateProposal(facts, day(4)).usualTermEndsAt).toEqual(endOf(3))
  })

  it('EARS-1035: a new initial proposal after a cancelled one is the one that is read', () => {
    const [cancelled] = wholeBudget({ round: { withdrawnAt: day(2) } }).proposals
    const draft = proposal(0, [], { round: null })
    const facts = { ...wholeBudget(), proposals: [cancelled, draft] }
    expect(evaluateBudget(facts, LATER)).toMatchObject({ state: 'draft', money: null })
    const again = { ...facts, proposals: [cancelled, ...wholeBudget().proposals] }
    expect(evaluateBudget(again, LATER)).toMatchObject({ state: 'approved', limit: 1_120_000n })
    expect(evaluateBudget({ ...facts, proposals: [] }, LATER).state).toBe('draft')
  })

  it('EARS-1035: the end of the period leaves the amounts in force and returns the rest to «Не распределено»', () => {
    const lastDay = daysAfter('2027-03-01', 12)
    const facts = wholeBudget({ lastDay })
    expect(evaluateBudget(facts, at(endOf(12), -MS))).toMatchObject({ state: 'partly_approved' })
    const after = evaluateBudget(facts, endOf(12))
    expect(after).toMatchObject({ state: 'closed', limit: 1_000_000n })
    expect(after.money).toMatchObject({ inVote: 0n, undistributed: 200_000n })
    expect(after.proposals[0]).toMatchObject({
      state: 'partly_accepted',
      open: false,
      overAt: endOf(12),
    })
    expect(evaluateBudget(facts, LATER)).toEqual(after)
  })

  it('a budget closed without a vote is closed from that Moscow day', () => {
    const facts: BudgetFacts = { lastDay: '2027-12-31', closedOn: '2027-03-05', proposals: [] }
    expect(evaluateBudget(facts, at(moscowDayEnd('2027-03-04'), -MS)).state).toBe('draft')
    expect(evaluateBudget(facts, moscowDayEnd('2027-03-04')).state).toBe('closed')
  })

  it('EARS-1031: a budget with an accepted change is refused, never read with the old amounts', () => {
    const one = item(WHOLE_PROPOSAL, version(ballots(5), { amount: null, lineId: null }))
    const change = proposal(7, [one], { kind: 'change', total: null })
    const facts = wholeBudget()
    const both = { ...facts, proposals: [...facts.proposals, change] }
    expect(evaluateBudget(both, at(endOf(7), -MS)).limit).toBe(24_000n)
    expect(() => evaluateBudget(both, endOf(7))).toThrow('#772')
  })
})

describe('the end of the period (spec 746 §B)', () => {
  const lastDay = daysAfter('2027-03-01', 7)

  it('EARS-1025: an item whose term ends with the period still passes', () => {
    const facts = single(7, ballots(5), { lastDay })
    expectPasses(facts, endOf(7), BY_TERM)
    expect(evaluateProposal(facts, LATER)).toMatchObject({ state: 'accepted', overAt: endOf(7) })
  })

  it('EARS-1027: a time to reconsider that ends with the period counts, one that ends later does not', () => {
    const answeredAt = (moment: Date) =>
      single(7, ballots(5, [{ replies: replied(moment) }]), { lastDay })
    expectPasses(answeredAt(at(endOf(7), -2 * DAY)), endOf(7), BY_TERM)
    const late = evaluateProposal(answeredAt(at(endOf(7), -2 * DAY + MS)), LATER)
    expect(late).toMatchObject({ state: 'not_accepted', open: false, overAt: endOf(7) })
    expect(late.items[0]).toMatchObject({
      status: 'not_accepted',
      closedAt: endOf(7),
      passedBy: null,
      unanswered: 1,
    })
  })

  it('EARS-1025: an act at the end of the period or later is too late', () => {
    const facts = (votedAt: Date) =>
      single(7, [...ballots(3), vote(4, 'yes', { votedAt })], { lastDay })
    expect(evaluateProposal(facts(at(endOf(7), -MS)), LATER).state).toBe('accepted')
    expect(evaluateProposal(facts(endOf(7)), LATER).state).toBe('not_accepted')
    expect(evaluateProposal(facts(day(9)), LATER).state).toBe('not_accepted')
  })

  it('EARS-1021: cancelling after the period changes nothing', () => {
    const facts = single(7, ballots(3), { lastDay })
    const cancelled = { ...facts, round: { ...facts.round!, withdrawnAt: day(9) } }
    expect(evaluateProposal(cancelled, LATER)).toMatchObject({
      state: 'not_accepted',
      overAt: endOf(7),
    })
  })

  it('EARS-1017: the term closes nothing, so a limit proposal, which has no period, stays open', () => {
    const one = item(WHOLE_PROPOSAL, version(ballots(3), { amount: null, lineId: null }))
    const facts = proposal(7, [one], { kind: 'limit', total: null, lastDay: null })
    expect(evaluateProposal(facts, new Date('2035-01-01T00:00:00Z')).state).toBe('voting')
  })
})

describe('objections and replies (spec 746 EARS-1027)', () => {
  it('EARS-1027: the time to reconsider is over after exactly 48 hours', () => {
    const first = day(9, '10:00')
    const facts = single(7, ballots(5, [{ replies: replied(first) }]))
    expect(look(facts, at(first, 48 * HOUR - MS))).toMatchObject({
      state: 'replied',
      unanswered: 1,
      standing: [{ voterId: 6, status: 'replied', reconsiderUntil: at(first, 48 * HOUR) }],
    })
    expectPasses(facts, at(first, 48 * HOUR), BY_RECONSIDERING)
    expect(look(facts, LATER).standing).toMatchObject([{ status: 'answered' }])
  })

  it('EARS-1027: a further reply does not restart the time', () => {
    const facts = single(7, ballots(5, [{ replies: replied(day(9), day(10, '23:00')) }]))
    expectPasses(facts, day(11), BY_RECONSIDERING)
  })

  it('EARS-1027: a reworded objection waits for its own reply but keeps the time that runs', () => {
    const facts = single(7, [
      ...ballots(5, [{ replies: replied(day(6)) }]),
      vote(6, 'objection', { votedAt: day(7) }),
    ])
    expect(look(facts, day(7)).standing).toMatchObject([
      { status: 'no_reply', reconsiderUntil: day(8) },
    ])
    expectOpen(facts, 'objection')
  })

  it.each(['yes', 'yes_with_wish', 'abstention'] as const)(
    'EARS-1027: an objection raised again after %s gets no second time',
    (answer) => {
      const facts = single(7, [
        ...ballots(5, [{ replies: replied(day(2)) }]),
        vote(6, answer, { votedAt: day(3) }),
        vote(6, 'objection', { votedAt: day(5), replies: replied(day(9)) }),
      ])
      expectPasses(facts, day(9), byAct('reply'))
    },
  )

  it('EARS-1027: a reply to one objector does not start the time of another', () => {
    const facts = single(
      7,
      ballots(5, [{ replies: replied(day(2)) }, { replies: replied(day(9)) }]),
    )
    expectPasses(facts, day(11), BY_RECONSIDERING)
  })

  it('EARS-1027: acts on a replaced objection do not touch the one that stands', () => {
    const facts = single(7, [
      ...ballots(5, [{ replies: replied(day(2)), liftings: lifted(day(6)) }]),
      vote(6, 'objection', { votedAt: day(5) }),
    ])
    expectOpen(facts, 'objection')
  })

  it('EARS-1025: during the time to reconsider those who said yes may change their answer', () => {
    const facts = single(7, [
      ...ballots(4, [{ replies: replied(day(9)) }]),
      vote(4, 'abstention', { votedAt: day(10) }),
    ])
    expectOpen(facts, 'no_majority')
  })

  it('EARS-1027: a changed amount gives the objector a new time to reconsider', () => {
    const second = version(
      ballots(5, [{ votedAt: day(10), replies: replied(day(11)) }], 0, day(10)),
      { version: 2, putAt: day(9), termEndsOn: daysAfter('2027-03-01', 12) },
    )
    const first = version(ballots(3, [{}, {}, { replies: replied(day(2)) }]))
    expectPasses(proposal(7, [item('content', first, second)]), day(13), BY_RECONSIDERING)
  })
})

describe('changed amounts (spec 746 §B)', () => {
  const changed = (putAt: Date, amount = 80n, votes: VoteFacts[] = []) =>
    version(votes, {
      version: 2,
      amount,
      putAt,
      termEndsOn: amount === 0n ? null : daysAfter('2027-03-01', 14),
    })

  it('EARS-1029: a change recorded after the item has passed does not count', () => {
    for (const putAt of [endOf(7), day(9)]) {
      const facts = proposal(7, [item('content', version(ballots(5)), changed(putAt))])
      expectPasses(facts, endOf(7), BY_TERM)
      expect(look(facts, LATER)).toMatchObject({ version: 1, amount: 100n })
    }
  })

  it('EARS-1025: a vote of the moment of the change counts first', () => {
    const facts = proposal(2, [
      item('content', version(ballots(2, [], 0, day(5))), changed(day(5))),
    ])
    expectPasses(facts, day(5), byAct('vote'))
  })

  it('EARS-1022: going back to the earlier amount revives none of its answers', () => {
    const back = version([], {
      version: 3,
      putAt: day(6),
      termEndsOn: daysAfter('2027-03-01', 13),
    })
    const facts = proposal(7, [item('content', version(ballots(5)), changed(day(5)), back)])
    expect(look(facts, day(6))).toMatchObject({ version: 3, amount: 100n, yes: 0, silent: 7 })
    expectOpen(facts, 'no_majority')
  })

  it('EARS-1020: an answer to the earlier amount recorded later counts nowhere', () => {
    const facts = proposal(2, [
      item('content', version(ballots(2, [], 0, day(6))), changed(day(5))),
    ])
    expect(look(facts, LATER)).toMatchObject({ status: 'open', yes: 0, silent: 2 })
  })

  it('EARS-1031: before its moment the change is not there yet', () => {
    const facts = proposal(7, [item('content', version(ballots(3)), changed(day(5)))])
    expect(look(facts, at(day(5), -MS))).toMatchObject({ version: 1, amount: 100n, yes: 3 })
    expect(look(facts, day(5))).toMatchObject({ version: 2, amount: 80n, termEndsAt: endOf(14) })
  })

  it('EARS-1035: an article set to zero is out at once, and the rest makes it «Утверждён»', () => {
    const facts: BudgetFacts = {
      lastDay: '2027-12-31',
      closedOn: null,
      proposals: [
        proposal(3, [
          item('a', version(ballots(3), { amount: 60n })),
          item('b', version(ballots(1), { amount: 40n }), changed(day(9), 0n)),
        ]),
      ],
    }
    expect(evaluateBudget(facts, at(day(9), -MS))).toMatchObject({
      state: 'partly_approved',
      money: { inVote: 40n, undistributed: 0n },
    })
    const after = evaluateBudget(facts, day(9))
    expect(after).toMatchObject({ state: 'approved', limit: 60n })
    expect(after.money).toMatchObject({ inVote: 0n, undistributed: 40n })
    expect(after.proposals[0]).toMatchObject({ state: 'accepted', open: false, overAt: day(9) })
    expect(after.proposals[0].items[1]).toMatchObject({
      status: 'removed',
      state: null,
      amount: 0n,
      termEndsAt: null,
      closedAt: day(9),
      passedBy: null,
    })
  })

  it('EARS-1021: an article set to zero before the cancelling stays «Снята с голосования»', () => {
    const items = [item('a', version([])), item('b', version([]), changed(day(3), 0n))]
    const facts = proposal(3, [], { round: round(items, { withdrawnAt: day(4) }) })
    const result = evaluateProposal(facts, LATER)
    expect(result.state).toBe('withdrawn')
    expect(result.items.map(({ status }) => status)).toEqual(['not_accepted', 'removed'])
  })

  it('EARS-1015: a line opened with zero is no item', () => {
    const facts = proposal(2, [
      item('a', version(ballots(2))),
      item('b', version([], { amount: 0n })),
    ])
    expect(evaluateProposal(facts, LATER).items.map(({ key }) => key)).toEqual(['a'])
  })
})

describe('the same facts give the same result (spec 746 EARS-1031)', () => {
  it('EARS-1025: more than half of all voters is ⌊N ÷ 2⌋ + 1', () => {
    expect([2, 3, 4, 5, 6, 7, 20].map(votesNeeded)).toEqual([2, 2, 3, 3, 4, 4, 11])
  })

  it('EARS-1031: the term ends with the Moscow day, whatever the zone of the server', () => {
    expect(moscowDayEnd('2027-03-08').toISOString()).toBe('2027-03-08T21:00:00.000Z')
  })

  it('EARS-1017: a moment belongs to its Moscow day, and days are counted over month ends', () => {
    expect(moscowDayOf(new Date('2027-03-08T20:59:59Z'))).toBe('2027-03-08')
    expect(moscowDayOf(new Date('2027-03-08T21:00:00Z'))).toBe('2027-03-09')
    expect(daysAfter('2027-02-27', 3)).toBe('2027-03-02')
  })

  it('EARS-1031: at the very end of the term the item has passed before an act of that moment', () => {
    const change = (votedAt: Date) => single(7, [...ballots(4), vote(4, 'objection', { votedAt })])
    expect(look(change(at(TERM, -MS)), LATER)).toMatchObject({ status: 'open', yes: 3 })
    expectPasses(change(TERM), TERM, BY_TERM)
    expect(look(change(TERM), LATER)).toMatchObject({ yes: 4, objections: 0 })
  })

  it('EARS-1031: an objection at the very end of the time to reconsider is too late', () => {
    const first = day(9)
    const facts = single(7, [
      ...ballots(5, [{ replies: replied(first) }]),
      vote(6, 'objection', { votedAt: at(first, 2 * DAY) }),
    ])
    expectPasses(facts, at(first, 2 * DAY), BY_RECONSIDERING)
  })

  it('EARS-1029: nothing recorded after an item has passed changes it, the others go on', () => {
    const late = [vote(1, 'objection', { votedAt: day(9) }), vote(7, 'yes', { votedAt: day(9) })]
    const facts = proposal(7, [
      item('a', version([...ballots(5), ...late])),
      item('b', version([...ballots(3), vote(4, 'yes', { votedAt: day(9) })])),
    ])
    const [a, b] = evaluateProposal(facts, LATER).items
    expect(a).toMatchObject({ closedAt: endOf(7), yes: 5, objections: 0, silent: 2 })
    expect(b).toMatchObject({ closedAt: day(9), yes: 4 })
  })

  it('EARS-1020: the latest answer counts, in any order of the rows', () => {
    const votes = [
      ...ballots(3),
      vote(4, 'yes', { votedAt: day(3) }),
      vote(4, 'abstention', { votedAt: day(2) }),
    ]
    expect(look(single(7, votes), LATER).yes).toBe(4)
    expect(look(single(7, [...votes].reverse()), LATER).yes).toBe(4)
  })

  it('EARS-1031: of two answers of one moment the one recorded last counts', () => {
    const votes = [vote(1, 'objection'), vote(1, 'yes')]
    expect(look(single(3, votes), LATER)).toMatchObject({ yes: 1, objections: 0 })
    expect(look(single(3, [...votes].reverse()), LATER)).toMatchObject({ yes: 1, objections: 0 })
  })

  it('EARS-1031: a vote, its reply and its lifting of one moment count in that order', () => {
    const moment = day(3)
    const objection = { votedAt: moment, replies: replied(moment), liftings: lifted(moment) }
    const facts = single(3, [...ballots(2), vote(3, 'objection', objection)])
    expectPasses(facts, moment, byAct('lifting'))
  })

  it('EARS-1041: only the people on the list count', () => {
    const facts = single(3, [...ballots(1), vote(8, 'yes'), vote(9, 'objection')])
    expect(look(facts, LATER)).toMatchObject({ voters: 3, yes: 1, objections: 0, silent: 2 })
  })

  it('EARS-1026: an item names the answer that counts, a lifted objection as an abstention', () => {
    const votes = [vote(1, 'yes_with_wish'), vote(2, 'objection', { liftings: lifted(day(2)) })]
    expect(look(single(4, votes), day(3))).toMatchObject({
      yes: 1,
      answers: [
        { voterId: 1, voteId: votes[0].id, answer: 'yes_with_wish' },
        { voterId: 2, voteId: votes[1].id, answer: 'abstention' },
      ],
    })
  })

  it('EARS-1048: the time to reconsider comes from the settings the proposal keeps', () => {
    const settings = { ...DEFAULT_APPROVAL_SETTINGS, reactionDays: 5 }
    const votes = ballots(5, [{ replies: replied(day(6)) }])
    expectPasses(single(7, votes, { settings }), day(11), BY_RECONSIDERING)
    expectPasses(single(7, votes), day(8), BY_RECONSIDERING)
  })

  it('EARS-1031: a proposal whose vote has not opened yet is a draft', () => {
    const draft = { state: 'draft', open: false, overAt: null, items: [], roundId: null }
    expect(evaluateProposal(proposal(0, [], { round: null }), LATER)).toMatchObject(draft)
    expect(evaluateProposal(single(7, []), at(OPENED, -MS))).toMatchObject(draft)
  })
})

describe('what an act would do before it is recorded (spec 746 EARS-1029)', () => {
  const now = day(3)

  it('EARS-1029: a vote names the articles it would make pass, and only those', () => {
    const a = version(ballots(6))
    const b = version(ballots(2, [], 4))
    const facts = proposal(7, [item('a', a), item('b', b)])
    const give = (answer: VoteFacts['answer'], when = now) =>
      itemsPassingWith(
        facts,
        [a, b].map(({ lineId }) => ({ act: 'vote', voterId: 7, lineId, answer })),
        when,
      )
    expect(give('yes')).toEqual(['a'])
    expect(give('abstention')).toEqual(['a'])
    expect(give('objection')).toEqual([])
    // «a» has passed by itself then: the act does nothing to it.
    expect(give('yes', day(9))).toEqual([])
    expect(itemsPassingWith(facts, [], now)).toEqual([])
  })

  it('EARS-1029: an answer to an earlier amount makes nothing pass', () => {
    const first = version(ballots(1))
    const second = version(ballots(1, [], 0, now), { version: 2, putAt: day(2) })
    const facts = proposal(2, [item('a', first, second)])
    const yesTo = ({ lineId }: LineVersionFacts) =>
      itemsPassingWith(facts, [{ act: 'vote', voterId: 2, lineId, answer: 'yes' }], now)
    expect(yesTo(first)).toEqual([])
    expect(yesTo(second)).toEqual(['a'])
  })

  it('EARS-1029: a lifting passes an item where it was the last objection', () => {
    const votes = ballots(5, [{}, {}])
    const lift = (given: VoteFacts[], voteId: number) =>
      itemsPassingWith(single(7, given), [{ act: 'lift', voteId }], now)
    expect(lift(votes, votes[6].id)).toEqual([])
    const one = ballots(6, [{}])
    expect(lift(one, one[6].id)).toEqual(['content'])
  })

  it('EARS-1029: a reply passes an item only when the time to reconsider is already over', () => {
    const first = ballots(5, [{}])
    const reply = (votes: VoteFacts[], when: Date) =>
      itemsPassingWith(single(7, votes), [{ act: 'reply', voteId: votes.at(-1)!.id }], when)
    expect(reply(first, day(9))).toEqual([])
    const reworded = [
      ...ballots(5, [{ replies: replied(day(6)) }]),
      vote(6, 'objection', { votedAt: day(7) }),
    ]
    expect(reply(reworded, at(day(8), -MS))).toEqual([])
    expect(reply(reworded, endOf(7))).toEqual([])
    expect(reply(reworded, day(9))).toEqual(['content'])
  })
})

describe('every way an act passes an item, in words (spec 746 §C)', () => {
  const silent = [{}]
  const early = 'Принято досрочно: ответили все'
  const late = 'Принято после срока'
  const reworded = { replies: replied(day(6)) }

  it.each<[string, VoteFacts[], string]>([
    [
      'the last answer inside the term',
      [...ballots(5, [], 1), vote(7, 'abstention', { votedAt: day(3) })],
      early,
    ],
    [
      'the last answer inside the term, which is the yes that was missing too',
      [...ballots(3, [], 3), vote(7, 'yes', { votedAt: day(3) })],
      early,
    ],
    [
      'an abstention that becomes the missing yes inside the term, when all had answered',
      [...ballots(3, [], 4), vote(4, 'yes', { votedAt: day(5) })],
      `${early}, набралось большинство`,
    ],
    [
      'an objector who says yes inside the term and completes the majority',
      [...ballots(3, silent, 3), vote(4, 'yes', { votedAt: day(5) })],
      `${early}, набралось большинство`,
    ],
    [
      'an objector who says yes inside the term, where the votes sufficed',
      [...ballots(4, silent, 2), vote(5, 'yes', { votedAt: day(5) })],
      `${early}, возражение заменили другим ответом`,
    ],
    [
      'an objector who abstains inside the term, where the votes just sufficed',
      [...ballots(4, silent, 2), vote(5, 'abstention', { votedAt: day(5) })],
      `${early}, возражение заменили другим ответом`,
    ],
    [
      'the last objection lifted inside the term, when all had answered',
      ballots(6, [{ liftings: lifted(day(5)) }]),
      `${early}, возражение снято`,
    ],
    [
      'the yes that completes the majority after the term, with somebody silent',
      [...ballots(3), vote(4, 'yes', { votedAt: day(12) })],
      `${late}: набралось большинство`,
    ],
    [
      'an objector who says yes after the term and completes the majority',
      [...ballots(3, silent), vote(4, 'yes', { votedAt: day(12) })],
      `${late}: набралось большинство`,
    ],
    [
      'an objector who says yes after the term, where the votes sufficed',
      [...ballots(4, silent), vote(5, 'yes', { votedAt: day(12) })],
      `${late}: возражение заменили другим ответом`,
    ],
    [
      'an objector who abstains after the term, where the votes just sufficed',
      [...ballots(4, silent), vote(5, 'abstention', { votedAt: day(12) })],
      `${late}: возражение заменили другим ответом`,
    ],
    [
      'an objection lifted after the term, with somebody silent',
      ballots(5, [{ liftings: lifted(day(12)) }]),
      `${late}: возражение снято`,
    ],
    [
      'a second reply once the time to reconsider is over',
      [
        ...ballots(5, [reworded]),
        vote(6, 'objection', { votedAt: day(7), replies: replied(day(10)) }),
      ],
      `${late}: автор ответил на возражение`,
    ],
  ])('EARS-1031: %s', (_, votes, title) => {
    const result = look(single(7, votes), LATER)
    expect(result.passedBy).toMatchObject({ cause: 'act' })
    expect(passTitle({ ...result, votes })).toBe(title)
  })
})
