// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FinanceAccessRefusal,
  FinanceRefusal,
  FinanceRoundEndingRefusal,
  FinanceStaleDraftRefusal,
  type VotedBudgetView,
} from '@/lib/finance'

/** The addresses of the board, its draft and its vote (spec 746, issues #767 and #769). */
const state = vi.hoisted(() => ({ session: null as unknown }))
const lib = vi.hoisted(() => ({
  listVotedBudgets: vi.fn(),
  createVotedBudget: vi.fn(),
  getBudgetBoard: vi.fn(),
  saveBudgetDraft: vi.fn(),
  deleteBudgetDraft: vi.fn(),
  appointBudgetAuthor: vi.fn(),
  openBudgetRound: vi.fn(),
  moveRoundDeadline: vi.fn(),
  withdrawBudgetRound: vi.fn(),
  castBudgetVotes: vi.fn(),
  checkBudgetVotes: vi.fn(),
  replyToObjection: vi.fn(),
  liftObjection: vi.fn(),
  checkObjectionLift: vi.fn(),
  rejectReply: vi.fn(),
  checkReplyRejection: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: async () => state.session }))
vi.mock('@/lib/finance', async (original) => ({
  ...(await original<typeof import('@/lib/finance')>()),
  ...lib,
}))

import * as author from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/author/route'
import * as opening from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/round/route'
import * as one from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/route'
import * as lifting from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/lift/route'
import * as liftCheck from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/lift/check/route'
import * as replies from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/replies/route'
import * as rejectionCheck from '@/app/(platform)/p/(workspace)/finance/api/budgets/replies/[replyId]/reject/check/route'
import * as rejection from '@/app/(platform)/p/(workspace)/finance/api/budgets/replies/[replyId]/reject/route'
import * as many from '@/app/(platform)/p/(workspace)/finance/api/budgets/route'
import * as deadline from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/deadline/route'
import * as check from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/votes/check/route'
import * as votes from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/votes/route'
import * as withdrawal from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/withdraw/route'

const BASE = 'https://portal.bbm.academy/p/finance/api/budgets'
const actor = { email: 'member@example.test', roles: ['platform-user'] }
const at = (id: string) => ({ params: Promise.resolve({ id }) })
const round = (roundId: string) => ({ params: Promise.resolve({ roundId }) })
const objection = (voteId: string) => ({ params: Promise.resolve({ voteId }) })
const reply = (replyId: string) => ({ params: Promise.resolve({ replyId }) })
const send = (method: string, body?: unknown) =>
  new Request(BASE, { method, body: body === undefined ? undefined : JSON.stringify(body) })

const budget: VotedBudgetView = {
  id: 7,
  name: 'Бюджет X',
  project: { id: 2, name: 'Проект X', isFund: false },
  startsOn: '2026-10-01',
  endsOn: '2026-12-31',
  currency: 'RUB',
  author: { id: 3, name: 'Author Person' },
  state: 'draft',
  limit: null,
  draft: {
    state: 'draft',
    version: '17',
    total: 2n ** 60n + 1n,
    undistributed: 2n ** 60n,
    lines: [{ categoryId: null, articleName: null, archived: false, amount: 1n, note: null }],
  },
}
const wire = {
  ...budget,
  draft: {
    ...budget.draft,
    total: '1152921504606846977',
    undistributed: '1152921504606846976',
    lines: [{ ...budget.draft!.lines[0], amount: '1' }],
  },
}

/** Every address with its call, for what holds for all of them. */
const ADDRESSES: [string, () => Promise<Response>, ReturnType<typeof vi.fn>][] = [
  ['the list', () => many.GET(), lib.listVotedBudgets],
  ['create', () => many.POST(send('POST', {})), lib.createVotedBudget],
  ['read', () => one.GET(send('GET'), at('7')), lib.getBudgetBoard],
  ['save', () => one.PUT(send('PUT', {}), at('7')), lib.saveBudgetDraft],
  ['delete', () => one.DELETE(send('DELETE'), at('7')), lib.deleteBudgetDraft],
  ['author', () => author.PUT(send('PUT', { memberId: 4 }), at('7')), lib.appointBudgetAuthor],
  ['open', () => opening.POST(send('POST', {}), at('7')), lib.openBudgetRound],
  ['deadline', () => deadline.PUT(send('PUT', {}), round('5')), lib.moveRoundDeadline],
  ['withdraw', () => withdrawal.POST(send('POST'), round('5')), lib.withdrawBudgetRound],
  ['vote', () => votes.POST(send('POST', {}), round('5')), lib.castBudgetVotes],
  ['check', () => check.POST(send('POST', {}), round('5')), lib.checkBudgetVotes],
  ['reply', () => replies.POST(send('POST', {}), objection('9')), lib.replyToObjection],
  ['lift', () => lifting.POST(send('POST'), objection('9')), lib.liftObjection],
  ['lift check', () => liftCheck.POST(send('POST'), objection('9')), lib.checkObjectionLift],
  ['reject', () => rejection.POST(send('POST'), reply('4')), lib.rejectReply],
  ['reject check', () => rejectionCheck.POST(send('POST'), reply('4')), lib.checkReplyRejection],
]

beforeEach(() => {
  for (const mock of Object.values(lib)) mock.mockReset()
  state.session = { user: { email: ' Member@Example.test ', roles: ['platform-user'] } }
})

describe('who reaches the addresses (spec 746 §E)', () => {
  it.each(ADDRESSES)('EARS-1044: %s is refused without `platform-user`', async (_n, call, fn) => {
    for (const session of [null, { user: { email: 'x@example.test', roles: [] } }]) {
      state.session = session
      expect((await call()).status).toBe(403)
    }
    expect(fn).not.toHaveBeenCalled()
  })

  it.each(ADDRESSES)(
    'EARS-1042: %s answers the refusal of the module in its words',
    async (...a) => {
      const [, call, fn] = a
      fn.mockRejectedValue(new FinanceAccessRefusal('Черновик ведёт только его автор.'))
      const response = await call()
      expect(response.status).toBe(403)
      expect(await response.text()).toBe('Черновик ведёт только его автор.')
      expect(response.headers.get('cache-control')).toBe('no-store')
    },
  )

  it('EARS-1042: the author is appointed through the module with the session, not the body', async () => {
    lib.appointBudgetAuthor.mockResolvedValue(budget)
    const response = await author.PUT(send('PUT', { memberId: 4, actor: 'x' }), at('7'))
    expect(lib.appointBudgetAuthor).toHaveBeenCalledWith(actor, 7, 4)
    expect(await response.json()).toEqual({ budget: wire })
  })
})

describe('a draft over the wire (spec 746 §A)', () => {
  it('EARS-1005: amounts travel as exact decimal strings, and moments as ISO ones', async () => {
    lib.getBudgetBoard.mockResolvedValue({
      asOf: new Date('2027-03-01T09:00:00Z'),
      budget,
      spending: {
        articles: [],
        withoutArticle: {
          spent: { status: 'known', amount: 5n },
          promised: { status: 'withheld', currencies: ['THB'] },
        },
        overallRest: -3n,
      },
    })
    const response = await one.GET(send('GET'), at('7'))
    expect(lib.getBudgetBoard).toHaveBeenCalledWith(actor, 7)
    expect(await response.json()).toEqual({
      asOf: '2027-03-01T09:00:00.000Z',
      budget: wire,
      spending: {
        articles: [],
        withoutArticle: {
          spent: { status: 'known', amount: '5' },
          promised: { status: 'withheld', currencies: ['THB'] },
        },
        overallRest: '-3',
      },
    })
  })

  it('EARS-1005: create answers 201 with the empty draft; save and delete answer their own', async () => {
    const body = { name: 'Бюджет X' }
    lib.createVotedBudget.mockResolvedValue(budget)
    const created = await many.POST(send('POST', body))
    expect([created.status, await created.json()]).toEqual([201, { budget: wire }])
    expect(lib.createVotedBudget).toHaveBeenCalledWith(actor, body)

    const draft = { version: '17', total: '1', lines: [] }
    lib.saveBudgetDraft.mockResolvedValue(budget)
    expect(await (await one.PUT(send('PUT', draft), at('7'))).json()).toEqual({ budget: wire })
    expect(lib.saveBudgetDraft).toHaveBeenCalledWith(actor, 7, draft)

    expect((await one.DELETE(send('DELETE'), at('7'))).status).toBe(204)
    expect(lib.deleteBudgetDraft).toHaveBeenCalledWith(actor, 7)
  })

  it('EARS-1011: a stale save is a conflict of its own, apart from every other refusal', async () => {
    lib.saveBudgetDraft.mockRejectedValue(new FinanceStaleDraftRefusal('Загрузите заново.'))
    const stale = await one.PUT(send('PUT', {}), at('7'))
    expect([stale.status, await stale.text()]).toEqual([409, 'Загрузите заново.'])
    lib.saveBudgetDraft.mockRejectedValue(new FinanceRefusal('Статья в архиве.'))
    expect((await one.PUT(send('PUT', {}), at('7'))).status).toBe(422)
  })

  it('EARS-1005: an unknown number is 404, and no body at all is a refusal, not a crash', async () => {
    lib.getBudgetBoard.mockResolvedValue(null)
    for (const id of ['8', '0', 'x', '1.5', '99999999999']) {
      expect((await one.GET(send('GET'), at(id))).status, id).toBe(404)
    }
    lib.createVotedBudget.mockRejectedValue(new FinanceRefusal('Бюджет не записан.'))
    expect((await many.POST(send('POST'))).status).toBe(422)
    lib.createVotedBudget.mockRejectedValue(new Error('broken'))
    await expect(many.POST(send('POST'))).rejects.toThrow('broken')
  })
})

describe('a vote over the wire (spec 746 §B, #769)', () => {
  const view = { id: 5, items: [{ lineId: 1, amount: 2n ** 60n + 1n }] }
  const answered = { round: { id: 5, items: [{ lineId: 1, amount: '1152921504606846977' }] } }

  /** The body and the number of the address reach the module as they are, and it judges them. */
  it.each([
    [
      'EARS-1015',
      lib.openBudgetRound,
      () => opening.POST(send('POST', { version: '17', deadlineOn: '2027-03-08' }), at('7')),
      [7, { version: '17', deadlineOn: '2027-03-08' }],
      201,
    ],
    [
      'EARS-1017',
      lib.moveRoundDeadline,
      () => deadline.PUT(send('PUT', { deadlineOn: '2027-03-10' }), round('5')),
      [5, '2027-03-10'],
      200,
    ],
    [
      'EARS-1021',
      lib.withdrawBudgetRound,
      () => withdrawal.POST(send('POST'), round('5')),
      [5],
      200,
    ],
    [
      'EARS-1019',
      lib.castBudgetVotes,
      () =>
        votes.POST(send('POST', { whole: { answer: 'yes' }, endingAccepted: true }), round('5')),
      [5, { whole: { answer: 'yes' }, endingAccepted: true }],
      200,
    ],
    [
      'EARS-1027',
      lib.replyToObjection,
      () => replies.POST(send('POST', { body: 'обоснование' }), objection('9')),
      [9, 'обоснование'],
      201,
    ],
    [
      'EARS-1027',
      lib.liftObjection,
      () => lifting.POST(send('POST', { endingAccepted: true }), objection('9')),
      [9, { endingAccepted: true }],
      200,
    ],
    [
      'EARS-1027',
      lib.rejectReply,
      () => rejection.POST(send('POST', { endingAccepted: true }), reply('4')),
      [4, { endingAccepted: true }],
      200,
    ],
  ])('%s: an act answers with the round as it stands after it', async (_id, fn, call, args, ok) => {
    fn.mockResolvedValue(view)
    const response = await call()
    expect(fn).toHaveBeenCalledWith(actor, ...args)
    expect([response.status, await response.json()]).toEqual([ok, answered])
  })

  it('EARS-1029: the question answers what the vote would do; the vote unconfirmed is a 409', async () => {
    const told = { endsRound: true, message: 'Голосование закончится.', replaces: [] }
    lib.checkBudgetVotes.mockResolvedValue(told)
    const ballot = { whole: { answer: 'yes' } }
    const asked = await check.POST(send('POST', ballot), round('5'))
    expect(lib.checkBudgetVotes).toHaveBeenCalledWith(actor, 5, ballot)
    expect([asked.status, await asked.json()]).toEqual([200, told])

    lib.castBudgetVotes.mockRejectedValue(new FinanceRoundEndingRefusal('vote'))
    const refused = await votes.POST(send('POST', ballot), round('5'))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/голосование закончится.*EARS-1029/)
  })

  it('EARS-1029: a lifted objection is asked about and refused unconfirmed the same way', async () => {
    const told = { endsRound: true, message: 'Голосование закончится.' }
    lib.checkObjectionLift.mockResolvedValue(told)
    const asked = await liftCheck.POST(send('POST'), objection('9'))
    expect(lib.checkObjectionLift).toHaveBeenCalledWith(actor, 9)
    expect([asked.status, await asked.json()]).toEqual([200, told])

    lib.liftObjection.mockRejectedValue(new FinanceRoundEndingRefusal('lift'))
    const refused = await lifting.POST(send('POST'), objection('9'))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/^Возражение ещё не снято/)
  })

  it('EARS-1029: so is a rejected reply', async () => {
    const told = { endsRound: true, message: 'Голосование закончится.' }
    lib.checkReplyRejection.mockResolvedValue(told)
    const asked = await rejectionCheck.POST(send('POST'), reply('4'))
    expect(lib.checkReplyRejection).toHaveBeenCalledWith(actor, 4)
    expect([asked.status, await asked.json()]).toEqual([200, told])

    lib.rejectReply.mockRejectedValue(new FinanceRoundEndingRefusal('reject'))
    const refused = await rejection.POST(send('POST'), reply('4'))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/^Отметка ещё не записана.*голосование закончится/)
  })

  it('EARS-1018: a number that cannot be one is 404, and no body at all is judged by the module', async () => {
    for (const id of ['0', 'x', '1.5', '99999999999']) {
      const calls = [
        opening.POST(send('POST', {}), at(id)),
        votes.POST(send('POST', {}), round(id)),
        lifting.POST(send('POST'), objection(id)),
        rejection.POST(send('POST'), reply(id)),
      ]
      for (const call of calls) expect((await call).status, id).toBe(404)
    }
    lib.castBudgetVotes.mockRejectedValue(new FinanceRefusal('Нет ни одного ответа.'))
    expect((await votes.POST(send('POST'), round('5'))).status).toBe(422)
    expect(lib.castBudgetVotes).toHaveBeenCalledWith(actor, 5, {})
    lib.replyToObjection.mockRejectedValue(new FinanceRefusal('Напишите ответ.'))
    expect((await replies.POST(send('POST', []), objection('9'))).status).toBe(422)
  })
})
