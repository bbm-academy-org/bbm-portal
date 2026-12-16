// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FinanceAccessRefusal,
  FinanceRefusal,
  FinanceStaleDraftRefusal,
  type VotedBudgetView,
} from '@/lib/finance'

/** The addresses of the draft board (spec 746, issue #767) over the module of #766. */
const state = vi.hoisted(() => ({ session: null as unknown }))
const lib = vi.hoisted(() => ({
  listVotedBudgets: vi.fn(),
  createVotedBudget: vi.fn(),
  getVotedBudget: vi.fn(),
  getBudgetSpending: vi.fn(),
  saveBudgetDraft: vi.fn(),
  deleteBudgetDraft: vi.fn(),
  appointBudgetAuthor: vi.fn(),
}))
vi.mock('@/auth', () => ({ auth: async () => state.session }))
vi.mock('@/lib/finance', async (original) => ({
  ...(await original<typeof import('@/lib/finance')>()),
  ...lib,
}))

import * as author from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/author/route'
import * as one from '@/app/(platform)/p/(workspace)/finance/api/budgets/[id]/route'
import * as many from '@/app/(platform)/p/(workspace)/finance/api/budgets/route'

const BASE = 'https://portal.bbm.academy/p/finance/api/budgets'
const actor = { email: 'member@example.test', roles: ['platform-user'] }
const at = (id: string) => ({ params: Promise.resolve({ id }) })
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
  ['read', () => one.GET(send('GET'), at('7')), lib.getVotedBudget],
  ['save', () => one.PUT(send('PUT', {}), at('7')), lib.saveBudgetDraft],
  ['delete', () => one.DELETE(send('DELETE'), at('7')), lib.deleteBudgetDraft],
  ['author', () => author.PUT(send('PUT', { memberId: 4 }), at('7')), lib.appointBudgetAuthor],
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
  it('EARS-1005: amounts travel as exact decimal strings', async () => {
    lib.getVotedBudget.mockResolvedValue(budget)
    lib.getBudgetSpending.mockResolvedValue({
      articles: [],
      withoutArticle: {
        spent: { status: 'known', amount: 5n },
        promised: { status: 'withheld', currencies: ['THB'] },
      },
      overallRest: -3n,
    })
    const response = await one.GET(send('GET'), at('7'))
    expect(await response.json()).toEqual({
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
    lib.getVotedBudget.mockResolvedValue(null)
    for (const id of ['8', '0', 'x', '1.5', '99999999999']) {
      expect((await one.GET(send('GET'), at(id))).status, id).toBe(404)
    }
    lib.createVotedBudget.mockRejectedValue(new FinanceRefusal('Бюджет не записан.'))
    expect((await many.POST(send('POST'))).status).toBe(422)
    lib.createVotedBudget.mockRejectedValue(new Error('broken'))
    await expect(many.POST(send('POST'))).rejects.toThrow('broken')
  })
})
