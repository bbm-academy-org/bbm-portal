// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FinanceAccessRefusal,
  FinanceRefusal,
  FinancePassRefusal,
  FinanceStaleDraftRefusal,
  type VotedBudgetView,
} from '@/lib/finance'

/** The addresses of the board, its draft and its vote (spec 746, issues #767, #769 and #788). */
const state = vi.hoisted(() => ({ session: null as unknown }))
const lib = vi.hoisted(() => ({
  listVotedBudgets: vi.fn(),
  createVotedBudget: vi.fn(),
  getBudgetBoard: vi.fn(),
  saveBudgetDraft: vi.fn(),
  deleteBudgetDraft: vi.fn(),
  appointBudgetAuthor: vi.fn(),
  openBudgetRound: vi.fn(),
  withdrawBudgetRound: vi.fn(),
  castBudgetVotes: vi.fn(),
  checkBudgetVotes: vi.fn(),
  replyToObjection: vi.fn(),
  liftObjection: vi.fn(),
  checkObjectionLift: vi.fn(),
  checkObjectionReply: vi.fn(),
  changeOpenAmount: vi.fn(),
  checkOpenAmount: vi.fn(),
  startBudgetOver: vi.fn(),
  changeBudgetDetails: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: async () => state.session }))
vi.mock('@/lib/finance', async (original) => ({
  ...(await original<typeof import('@/lib/finance')>()),
  ...lib,
}))

import * as author from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/author/route'
import * as details from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/details/route'
import * as startOver from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/draft/route'
import * as opening from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/round/route'
import * as one from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/route'
import * as lifting from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/lift/route'
import * as liftCheck from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/lift/check/route'
import * as replyCheck from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/replies/check/route'
import * as replies from '@/app/(platform)/p/(workspace)/finance/api/budgets/objections/[voteId]/replies/route'
import * as many from '@/app/(platform)/p/(workspace)/finance/api/budgets/route'
import * as amounts from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/amounts/route'
import * as amountCheck from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/amounts/check/route'
import * as check from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/votes/check/route'
import * as votes from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/votes/route'
import * as withdrawal from '@/app/(platform)/p/(workspace)/finance/api/budgets/rounds/[roundId]/withdraw/route'

const BASE = 'https://portal.bbm.academy/p/finance/api/budgets'
const actor = { email: 'member@example.test', roles: ['platform-user'] }
const at = (id: string) => ({ params: Promise.resolve({ id }) })
const round = (roundId: string) => ({ params: Promise.resolve({ roundId }) })
const objection = (voteId: string) => ({ params: Promise.resolve({ voteId }) })
const send = (method: string, body?: unknown) =>
  new Request(BASE, { method, body: body === undefined ? undefined : JSON.stringify(body) })

const budget: VotedBudgetView = {
  id: 7,
  name: 'Бюджет X',
  project: { id: 2, name: 'Проект X', isFund: false },
  startsOn: '2026-10-01',
  endsOn: '2026-12-31',
  currency: 'RUB',
  author: { id: 3, name: 'Author Person', left: false },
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
  ['withdraw', () => withdrawal.POST(send('POST'), round('5')), lib.withdrawBudgetRound],
  ['vote', () => votes.POST(send('POST', {}), round('5')), lib.castBudgetVotes],
  ['check', () => check.POST(send('POST', {}), round('5')), lib.checkBudgetVotes],
  ['reply', () => replies.POST(send('POST', {}), objection('9')), lib.replyToObjection],
  ['lift', () => lifting.POST(send('POST'), objection('9')), lib.liftObjection],
  ['lift check', () => liftCheck.POST(send('POST'), objection('9')), lib.checkObjectionLift],
  ['details', () => details.PUT(send('PUT', {}), at('7')), lib.changeBudgetDetails],
  ['start over', () => startOver.POST(send('POST'), at('7')), lib.startBudgetOver],
  ['amount', () => amounts.POST(send('POST', {}), round('5')), lib.changeOpenAmount],
  ['amount check', () => amountCheck.POST(send('POST', {}), round('5')), lib.checkOpenAmount],
  ['reply check', () => replyCheck.POST(send('POST'), objection('9')), lib.checkObjectionReply],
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

  it('EARS-1004: starting over and correcting the period answer with the budget as it is then', async () => {
    lib.startBudgetOver.mockResolvedValue(budget)
    const started = await startOver.POST(send('POST'), at('7'))
    expect([started.status, await started.json()]).toEqual([201, { budget: wire }])
    expect(lib.startBudgetOver).toHaveBeenCalledWith(actor, 7)

    const asked = { version: '17', endsOn: '2027-06-30' }
    lib.changeBudgetDetails.mockResolvedValue(budget)
    const changed = await details.PUT(send('PUT', asked), at('7'))
    expect([changed.status, await changed.json()]).toEqual([200, { budget: wire }])
    expect(lib.changeBudgetDetails).toHaveBeenCalledWith(actor, 7, asked)
  })

  it('EARS-1022: the question before a new amount answers with exact amounts', async () => {
    lib.checkOpenAmount.mockResolvedValue({ free: 2n ** 60n, obstacles: [] })
    const asked = await amountCheck.POST(send('POST', { lineId: 1 }), round('5'))
    expect([asked.status, await asked.json()]).toEqual([
      200,
      { free: '1152921504606846976', obstacles: [] },
    ])
    expect(lib.checkOpenAmount).toHaveBeenCalledWith(actor, 5, { lineId: 1 })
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
        votes.POST(
          send('POST', { whole: { answer: 'yes', version: 1 }, passAccepted: [1] }),
          round('5'),
        ),
      [5, { whole: { answer: 'yes', version: 1 }, passAccepted: [1] }],
      200,
    ],
    [
      'EARS-1027',
      lib.replyToObjection,
      () => replies.POST(send('POST', { body: 'обоснование', passAccepted: [1] }), objection('9')),
      [9, { body: 'обоснование', passAccepted: [1] }],
      201,
    ],
    [
      'EARS-1027',
      lib.liftObjection,
      () => lifting.POST(send('POST', { passAccepted: [1] }), objection('9')),
      [9, { passAccepted: [1] }],
      200,
    ],
    [
      'EARS-1022',
      lib.changeOpenAmount,
      () => amounts.POST(send('POST', { lineId: 1, amount: '90', reason: 'дешевле' }), round('5')),
      [5, { lineId: 1, amount: '90', reason: 'дешевле' }],
      201,
    ],
  ])('%s: an act answers with the round as it stands after it', async (_id, fn, call, args, ok) => {
    fn.mockResolvedValue(view)
    const response = await call()
    expect(fn).toHaveBeenCalledWith(actor, ...args)
    expect([response.status, await response.json()]).toEqual([ok, answered])
  })

  const told = { passes: [{ lineId: 1, articleName: 'Серверы' }], message: 'Пройдёт статья.' }

  it('EARS-1029: the question answers what the vote would do; the vote unconfirmed is a 409', async () => {
    const asked = { ...told, replaces: [] }
    lib.checkBudgetVotes.mockResolvedValue(asked)
    const ballot = { whole: { answer: 'yes', version: 1 } }
    const answer = await check.POST(send('POST', ballot), round('5'))
    expect(lib.checkBudgetVotes).toHaveBeenCalledWith(actor, 5, ballot)
    expect([answer.status, await answer.json()]).toEqual([200, asked])

    lib.castBudgetVotes.mockRejectedValue(new FinancePassRefusal('vote', ['Серверы']))
    const refused = await votes.POST(send('POST', ballot), round('5'))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/^Голос ещё не записан.*«Серверы».*EARS-1029/)
  })

  it('EARS-1029: a lifted objection is asked about and refused unconfirmed the same way', async () => {
    lib.checkObjectionLift.mockResolvedValue(told)
    const asked = await liftCheck.POST(send('POST'), objection('9'))
    expect(lib.checkObjectionLift).toHaveBeenCalledWith(actor, 9)
    expect([asked.status, await asked.json()]).toEqual([200, told])

    lib.liftObjection.mockRejectedValue(new FinancePassRefusal('lift', ['Серверы']))
    const refused = await lifting.POST(send('POST'), objection('9'))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/^Возражение ещё не снято/)
  })

  it('EARS-1029: so is a reply', async () => {
    lib.checkObjectionReply.mockResolvedValue(told)
    const asked = await replyCheck.POST(send('POST'), objection('9'))
    expect(lib.checkObjectionReply).toHaveBeenCalledWith(actor, 9)
    expect([asked.status, await asked.json()]).toEqual([200, told])

    lib.replyToObjection.mockRejectedValue(new FinancePassRefusal('reply', ['Серверы']))
    const refused = await replies.POST(send('POST', { body: 'ответ' }), objection('9'))
    expect(refused.status).toBe(409)
    expect(await refused.text()).toMatch(/^Ответ ещё не записан/)
  })

  it('EARS-1018: a number that cannot be one is 404, and no body at all is judged by the module', async () => {
    for (const id of ['0', 'x', '1.5', '99999999999']) {
      const calls = [
        opening.POST(send('POST', {}), at(id)),
        votes.POST(send('POST', {}), round(id)),
        lifting.POST(send('POST'), objection(id)),
        replyCheck.POST(send('POST'), objection(id)),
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
