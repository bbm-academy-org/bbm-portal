// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { enterOperationSchema } from '@/app/(platform)/p/(workspace)/finance/api/operations/operation-contract'
import { PLATFORM_USER_ROLE } from '@/lib/platform/authGate'

/** The addresses of the operation screens — spec 736 §B/§C (issue #389). */
const finance = vi.hoisted(() => ({
  card: vi.fn(),
  item: vi.fn(),
  documents: vi.fn(),
  enter: vi.fn(),
  member: vi.fn(),
}))
vi.mock('@/auth', () => ({
  auth: async () => ({
    user: { email: 'entry@bbm.academy', roles: [PLATFORM_USER_ROLE, 'finance-entry'] },
  }),
}))
vi.mock('@/lib/finance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/finance')>()),
  getOperationCard: finance.card,
  getIntakeItem: finance.item,
  listFinanceDocuments: finance.documents,
  enterOperation: finance.enter,
}))
vi.mock('@/lib/member', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/member')>()),
  findMemberByEmail: finance.member,
}))
const API = '@/app/(platform)/p/(workspace)/finance/api/operations'
const request = new Request('http://portal.test/p/finance/api/operations')

beforeEach(() => vi.clearAllMocks())

describe('what became of a record', () => {
  it('EARS-942: an operation that does not exist is 404, and so is an id that is none', async () => {
    const { GET } = await import(`${API}/[id]/route`)
    finance.card.mockResolvedValue(null)
    for (const id of ['999', 'x', '99999999999']) {
      const response = await GET(request, { params: Promise.resolve({ id }) })
      expect([id, response.status]).toEqual([id, 404])
      expect(((await response.json()) as { message: string }).message).toMatch(/не существует/)
    }
  })

  it('EARS-942: says whether the replacement is the reader’s own', async () => {
    const { GET } = await import(`${API}/[id]/route`)
    const by = (id: number) => ({
      closed: null,
      history: [
        { operationId: 8, reverses: 7, replaces: null, author: { id, name: '' } },
        { operationId: 9, reverses: null, replaces: 7, author: { id, name: '' } },
      ],
    })
    finance.member.mockResolvedValue({ id: 3 })
    for (const [author, byReader] of [
      [3, true],
      [4, false],
    ] as const) {
      finance.card.mockResolvedValue(by(author))
      const response = await GET(request, { params: Promise.resolve({ id: '7' }) })
      expect(await response.json()).toEqual({
        reversed: true,
        replacedBy: 9,
        byReader,
        closed: false,
      })
    }
  })

  it('EARS-925: a waiting item that does not exist is 404', async () => {
    const { GET } = await import(`${API}/waiting/[itemId]/route`)
    finance.item.mockResolvedValue(null)
    const response = await GET(request, { params: Promise.resolve({ itemId: '999' }) })
    expect(response.status).toBe(404)
    finance.item.mockResolvedValue({ status: 'posted', operationId: 12 })
    finance.documents.mockResolvedValue([])
    const found = await GET(request, { params: Promise.resolve({ itemId: '9' }) })
    expect(await found.json()).toEqual({ status: 'posted', operationId: 12, documents: [] })
  })
})

describe('entering', () => {
  const body = {
    kind: 'expense',
    entryKey: 'key',
    values: { accountId: 1 },
    documentIds: [1],
    note: null,
    confirmSimilar: false,
  }

  it('an id beyond what a row can have is not read', () => {
    const LARGEST = 2_147_483_647
    const reads = (patch: object) => enterOperationSchema.safeParse({ ...body, ...patch }).success
    expect(reads({ values: { accountId: LARGEST }, documentIds: [LARGEST] })).toBe(true)
    expect(reads({ values: { accountId: LARGEST + 1 } })).toBe(false)
    expect(reads({ documentIds: [LARGEST + 1] })).toBe(false)
  })

  it('EARS-927: a repeated key answers with the status of its record', async () => {
    const { POST } = await import(`${API}/route`)
    finance.enter.mockResolvedValue({
      status: 'recorded',
      item: {
        id: 5,
        status: 'refused',
        closedByReversal: true,
        operationId: 12,
        occurredOn: '2026-06-01',
        amount: 10_000n,
        currency: 'RUB',
        paidAmount: null,
        paidCurrency: null,
      },
      waitsFor: [],
      repeated: true,
      changed: false,
    })
    const init = { method: 'POST', body: JSON.stringify(body) }
    const response = await POST(new Request(request.url, init))
    expect(await response.json()).toMatchObject({
      itemStatus: 'reversed',
      record: { occurredOn: '2026-06-01', amount: '10000', currency: 'RUB' },
      repeated: true,
    })
  })
})
