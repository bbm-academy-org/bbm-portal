// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { PLATFORM_USER_ROLE } from '@/lib/platform/authGate'

const state = vi.hoisted(() => ({
  session: null as unknown,
  listExpenseRequests: vi.fn(),
  listFinanceDocuments: vi.fn(),
  listFinanceDocumentsByItems: vi.fn(),
  listAccounts: vi.fn(),
  listCounterparties: vi.fn(),
  listCurrencies: vi.fn(),
  listProducts: vi.fn(),
  listProjects: vi.fn(),
  listPurposes: vi.fn(),
  listCategories: vi.fn(),
  listPurposeProposals: vi.fn(),
  listPendingPurposeProposalsForRequests: vi.fn(),
  liabilityBalances: vi.fn(),
  findMemberByEmail: vi.fn(),
  getMembersByIds: vi.fn(),
  listRegister: vi.fn(),
  registerEntriesByIds: vi.fn(),
  createCounterparty: vi.fn(),
  createExpenseRequest: vi.fn(),
  createPurposeProposal: vi.fn(),
  editExpenseRequest: vi.fn(),
  getExpenseRequest: vi.fn(),
  submitExpenseRequest: vi.fn(),
  cancelExpenseRequest: vi.fn(),
  approveExpenseRequest: vi.fn(),
  confirmExpenseRequest: vi.fn(),
  refuseExpenseRequest: vi.fn(),
  markExpenseRequestPaid: vi.fn(),
  markExpenseRequestReimbursed: vi.fn(),
  bulkMarkExpenseRequestsPaid: vi.fn(),
  // The queue's display conversion (#550): the CBR store and the ledger's
  // posting facts, read once per board.
  rateSeries: vi.fn(),
  rateOn: vi.fn(),
  latestRateDate: vi.fn(),
  operationDisplayFacts: vi.fn(),
  moscowToday: vi.fn(),
  // The details sheet's §J block (#551): the #558 valuation, read once per board.
  loadMarketValuation: vi.fn(),
}))

vi.mock('@/auth', () => ({ auth: async () => state.session }))
vi.mock('@/lib/member', () => ({
  findMemberByEmail: state.findMemberByEmail,
  getMembersByIds: state.getMembersByIds,
}))
vi.mock('@/lib/finance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance')>()
  return { ...actual, ...state }
})

const BASE = 'http://portal.test/p/finance/api/requests'

const request = {
  id: 41,
  source: 'request',
  sourceRef: null,
  kind: 'expense',
  status: 'approved',
  occurredOn: '2026-06-30',
  accountId: 7,
  counterAccountId: null,
  amount: 45_000_00n,
  currency: 'RUB',
  paidAmount: null,
  paidCurrency: null,
  feeAmount: null,
  feeCurrency: null,
  purposeId: 11,
  projectId: 12,
  productId: 13,
  counterpartyId: 14,
  memberId: null,
  note: 'Историческая аренда студии, документ ожидается',
  alreadyPaid: false,
  personalFunds: false,
  createdBy: 15,
  // «Подана» + where (#517). The instant is the audit column `0016` added; the
  // provenance object is what `0017` lifted out of `note` for the 47
  // reconstructed rows, and it is what the URL resolver dispatches on.
  createdAt: new Date('2026-04-20T14:21:39Z'),
  updatedAt: new Date('2026-07-01T12:00:00Z'),
  updatedBy: 16,
  provenance: null,
  decidedBy: 16,
  decidedAt: new Date('2026-07-01T12:00:00Z'),
  refusalReason: null,
  postedBy: null,
  postedAt: null,
  operationId: null,
}

// The first case to import a route paid the cold load of its whole module graph
// (the real finance module behind the partial mock above) — measured 2026-11-25
// on the Windows dev box at ~3.3 s of a case alone, past Vitest's 5 s default
// under machine load (#599). The cost is inherent, so it is paid once here, in
// a hook with its own budget; the cases then import from the module cache.
beforeAll(async () => {
  await Promise.all([
    import('@/app/(platform)/p/(workspace)/finance/api/requests/route'),
    import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route'),
    import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/actions/route'),
  ])
}, 60_000)

beforeEach(() => {
  state.session = {
    user: {
      email: 'owner@bbm.academy',
      roles: [PLATFORM_USER_ROLE, 'finance-approve'],
    },
  }
  for (const value of Object.values(state)) {
    if (typeof value === 'function') (value as ReturnType<typeof vi.fn>).mockReset()
  }
  state.submitExpenseRequest.mockResolvedValue({ ...request, status: 'submitted' })
  state.listExpenseRequests.mockResolvedValue([request])
  state.listFinanceDocuments.mockResolvedValue([])
  state.listFinanceDocumentsByItems.mockResolvedValue(new Map())
  state.listAccounts.mockResolvedValue([
    {
      id: 7,
      name: 'Основной банк',
      kind: 'bank',
      currency: 'RUB',
      isSystem: false,
      retiredAt: null,
    },
  ])
  state.listCounterparties.mockResolvedValue([
    { id: 14, name: 'ООО «Студия-7»', createdBy: 15, createdAt: new Date() },
  ])
  state.listCurrencies.mockResolvedValue([
    { code: 'RUB', name: 'Российский рубль', precision: 2, retiredAt: null },
  ])
  state.listProjects.mockResolvedValue([
    { id: 12, name: 'Doctor School', isFund: false, retiredAt: null },
  ])
  state.listProducts.mockResolvedValue([
    {
      id: 13,
      projectId: 12,
      name: 'Урок №14',
      salePrice: null,
      salePriceCurrency: null,
      retiredAt: null,
    },
  ])
  state.listPurposes.mockResolvedValue([
    {
      id: 11,
      name: 'Аренда студии',
      categoryId: 3,
      productBinding: 'required',
      retiredAt: null,
    },
  ])
  state.listCategories.mockResolvedValue([{ id: 3, name: 'Операционные расходы', retiredAt: null }])
  state.listPurposeProposals.mockResolvedValue([])
  state.listPendingPurposeProposalsForRequests.mockResolvedValue([])
  state.getExpenseRequest.mockResolvedValue(request)
  state.findMemberByEmail.mockResolvedValue({ id: 15 })
  state.getMembersByIds.mockResolvedValue([
    { id: 15, name: 'Мария Иванова' },
    { id: 16, name: 'Антон Сидоров' },
  ])
  state.listRegister.mockResolvedValue([])
  state.registerEntriesByIds.mockResolvedValue([])
  state.rateSeries.mockResolvedValue([])
  state.rateOn.mockResolvedValue(null)
  state.latestRateDate.mockResolvedValue(null)
  state.operationDisplayFacts.mockResolvedValue(new Map())
  state.moscowToday.mockReturnValue('2026-11-18')
  state.loadMarketValuation.mockResolvedValue({
    entries: [],
    context: { series: [], precisions: new Map([['RUB', 2]]) },
  })
  state.liabilityBalances.mockResolvedValue([
    {
      accountId: 99,
      memberId: 15,
      memberName: 'Мария Иванова',
      currency: 'RUB',
      balance: -720_00n,
    },
  ])
})

describe('/p/finance/api/requests read model', () => {
  it('EARS-509/527: exposes the four-status board, classification fields and liabilities through the public module API', async () => {
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')
    const response = await route.GET()

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(state.listExpenseRequests).toHaveBeenCalledWith({
      email: 'owner@bbm.academy',
      roles: [PLATFORM_USER_ROLE, 'finance-approve'],
    })
    expect(await response.json()).toMatchObject({
      permissions: { canApprove: true, canEnter: false },
      requests: [
        {
          id: 41,
          own: true,
          status: 'approved',
          amount: '4500000',
          purpose: {
            id: 11,
            name: 'Аренда студии',
            categoryId: 3,
            categoryName: 'Операционные расходы',
          },
          project: { id: 12, name: 'Doctor School' },
          product: { id: 13, name: 'Урок №14' },
          account: { id: 7, name: 'Основной банк', currency: 'RUB' },
          counterparty: { id: 14, name: 'ООО «Студия-7»' },
          documents: [],
        },
      ],
      liabilities: [{ memberName: 'Мария Иванова', currency: 'RUB', balance: '-72000' }],
    })
  })

  it('EARS-549/551: carries each request in ₽, $ and €, the payee member and the rate store’s age', async () => {
    state.listCurrencies.mockResolvedValue([
      { code: 'RUB', name: 'Российский рубль', precision: 2, retiredAt: null },
      { code: 'USD', name: 'Доллар США', precision: 2, retiredAt: null },
      { code: 'DAI', name: 'Dai', precision: 2, retiredAt: null },
    ])
    state.listExpenseRequests.mockResolvedValue([
      { ...request, id: 41, stage: 'pay', hasDocument: false, settledBy: null, snapshot: 'tok-41' },
      {
        ...request,
        id: 42,
        amount: 100_00n,
        // A coin no peg rule maps to a CBR currency (USDT / USDC are asked as USD, #559).
        currency: 'DAI',
        memberId: 16,
        stage: 'pay',
        hasDocument: false,
        settledBy: null,
        snapshot: 'tok-42',
      },
    ])
    state.rateSeries.mockResolvedValue([
      { currency: 'USD', rateDate: '2026-11-18', nominal: 1, valueRub: '80' },
    ])
    state.latestRateDate.mockResolvedValue('2026-11-18')
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const body = await (await route.GET()).json()

    expect(body.fx).toEqual({ latestRateDate: '2026-11-18', today: '2026-11-18' })
    expect(body.requests[0]).toMatchObject({
      stage: 'pay',
      snapshot: 'tok-41',
      display: {
        RUB: { kind: 'converted', amount: '4500000', basis: 'same_currency' },
        USD: { kind: 'converted', amount: '56250', basis: 'cbr', rateDate: '2026-11-18' },
        // EUR is not quoted in this series: no rate, never a zero.
        EUR: { kind: 'no_rate' },
      },
    })
    expect(body.requests[1]).toMatchObject({
      memberId: 16,
      memberName: 'Антон Сидоров',
      display: { RUB: { kind: 'no_rate', currency: 'DAI' } },
    })
  })

  it('EARS-563: carries the fee and the §J «Курс против рынка» block of each request, valued once per board', async () => {
    const { measureIntakeItem } = await import('@/lib/finance')
    const context = {
      series: [{ currency: 'USD', rateDate: '2026-11-13', nominal: 1, valueRub: '92.0000' }],
      precisions: new Map([
        ['RUB', 2],
        ['USD', 2],
        ['EUR', 2],
      ]),
    }
    const entry = measureIntakeItem(
      {
        itemId: 41,
        kind: 'expense',
        status: 'posted',
        alreadyPaid: true,
        personalFunds: false,
        occurredOn: '2026-11-13',
        submittedOn: '2026-11-10',
        amount: 100_00n,
        currency: 'USD',
        paidAmount: 9_334_00n,
        paidCurrency: 'RUB',
        feeAmount: 50_00n,
        feeCurrency: 'RUB',
        accountName: 'Основной банк',
        accountCurrency: 'RUB',
        operationId: 70,
        operationReversed: false,
        counterpartyName: null,
        memberName: null,
      },
      context,
    )
    state.loadMarketValuation.mockResolvedValue({ entries: [entry], context })
    state.listExpenseRequests.mockResolvedValue([
      { ...request, id: 41, feeAmount: 50_00n, feeCurrency: 'RUB' },
      { ...request, id: 43 },
    ])
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const body = await (await route.GET()).json()

    expect(state.loadMarketValuation).toHaveBeenCalledTimes(1)
    expect(body.requests[0]).toMatchObject({
      feeAmount: '5000',
      feeCurrency: 'RUB',
      market: {
        kind: 'measured',
        wording: 'хуже рынка на 2,0%',
        display: { RUB: { fact: '938400', market: '920000', overpayment: '18400' } },
      },
    })
    // A request outside the §J set carries no block — the sheet then shows none.
    expect(body.requests[1]).toMatchObject({ feeAmount: null, market: null })
  })

  it('#470: reads the documents of the whole board in ONE call, not one transaction per row', async () => {
    // The pool deadlock of the acceptance stand: `Promise.all` over the rows
    // opened one transaction each, and with ten of them the pg default pool was
    // exhausted by transactions all waiting for an eleventh client.
    const rows = Array.from({ length: 30 }, (_, index) => ({ ...request, id: 100 + index }))
    state.listExpenseRequests.mockResolvedValue(rows)
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.GET()

    expect(response.status).toBe(200)
    expect(state.listFinanceDocuments).not.toHaveBeenCalled()
    expect(state.listFinanceDocumentsByItems).toHaveBeenCalledTimes(1)
    expect(state.listFinanceDocumentsByItems).toHaveBeenCalledWith(
      { email: 'owner@bbm.academy', roles: [PLATFORM_USER_ROLE, 'finance-approve'] },
      rows.map((row) => row.id),
    )
  })

  it('EARS-534/526: carries ANOTHER member’s pending proposal text on the open-book board', async () => {
    // #480: the board used to combine the open-book request list with the
    // OWN-ONLY cabinet read `listPurposeProposals`, so a request filed by
    // someone else arrived with `proposal: null` and the row printed a bare
    // «Назначение предложено». The board asks a read scoped to the
    // requests this reader can already see (owner decision, Антон, 2026-09-16).
    state.listExpenseRequests.mockResolvedValue([
      { ...request, id: 55, status: 'draft', createdBy: 16, purposeId: null },
    ])
    state.listPendingPurposeProposalsForRequests.mockResolvedValue([
      {
        id: 9,
        intakeItemId: 55,
        text: 'Подписка на AI-инструменты',
        proposedBy: 16,
        createdAt: new Date('2026-09-10T10:00:00Z'),
        resolvedPurposeId: null,
        resolvedAt: null,
        status: 'pending',
      },
    ])
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.GET()

    expect(state.listPurposeProposals).not.toHaveBeenCalled()
    expect(state.listPendingPurposeProposalsForRequests).toHaveBeenCalledWith([55])
    expect(await response.json()).toMatchObject({
      requests: [
        {
          id: 55,
          own: false,
          purpose: null,
          proposal: { id: 9, text: 'Подписка на AI-инструменты', status: 'pending' },
        },
      ],
    })
  })

  it('EARS-502: refuses a handler request before touching finance when the platform claim is absent', async () => {
    state.session = { user: { email: 'outsider@bbm.academy', roles: [] } }
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.GET()

    expect(response.status).toBe(403)
    expect(state.listExpenseRequests).not.toHaveBeenCalled()
  })

  it('scenario 2: resolves human actors and the linked operation through an ID-scoped public module API', async () => {
    state.listExpenseRequests.mockResolvedValue([
      { ...request, status: 'posted', postedBy: 16, operationId: 71 },
    ])
    state.registerEntriesByIds.mockResolvedValue([
      {
        operationId: 71,
        occurredOn: '2026-06-30',
        source: 'request',
        sourceRef: null,
        purposeId: 11,
        purposeName: 'Аренда студии',
        backdated: false,
        reverses: null,
        reversedBy: null,
        postings: [
          {
            id: 1,
            accountId: 7,
            accountName: 'Основной банк',
            amount: -45_000_00n,
            currency: 'RUB',
            projectId: 12,
            categoryId: 3,
            productId: 13,
            memberId: null,
          },
        ],
      },
    ])
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.GET()

    expect(state.getMembersByIds).toHaveBeenCalledWith([15, 16])
    expect(state.registerEntriesByIds).toHaveBeenCalledWith([71])
    expect(state.listRegister).not.toHaveBeenCalled()
    expect(await response.json()).toMatchObject({
      requests: [
        {
          createdByName: 'Мария Иванова',
          decidedByName: 'Антон Сидоров',
          postedByName: 'Антон Сидоров',
          operation: {
            id: 71,
            occurredOn: '2026-06-30',
            postings: [{ accountName: 'Основной банк', amount: '-4500000', currency: 'RUB' }],
          },
        },
      ],
    })
  })

  it('scenario 2: keeps operation affordances for more than 200 posted requests', async () => {
    const postedRequests = Array.from({ length: 201 }, (_, index) => ({
      ...request,
      id: 1_000 + index,
      status: 'posted',
      postedBy: 16,
      operationId: index + 1,
    }))
    state.listExpenseRequests.mockResolvedValue(postedRequests)
    state.registerEntriesByIds.mockResolvedValue([
      {
        operationId: 1,
        occurredOn: '2026-01-01',
        source: 'request',
        sourceRef: null,
        purposeId: 11,
        purposeName: 'Аренда студии',
        backdated: false,
        reverses: null,
        reversedBy: null,
        postings: [
          {
            id: 1,
            accountId: 7,
            accountName: 'Основной банк',
            amount: -45_000_00n,
            currency: 'RUB',
            projectId: 12,
            categoryId: 3,
            productId: 13,
            memberId: null,
          },
        ],
      },
    ])
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.GET()
    const body = (await response.json()) as {
      requests: Array<{ operationId: number; operation: unknown }>
    }

    expect(state.registerEntriesByIds).toHaveBeenCalledWith(
      Array.from({ length: 201 }, (_, index) => index + 1),
    )
    expect(body.requests.find((item) => item.operationId === 1)?.operation).toMatchObject({ id: 1 })
  })
})

describe('/p/finance/api/requests writes', () => {
  /** The body every #517 case below varies one field of. */
  function body(extra: Record<string, unknown> = {}) {
    return JSON.stringify({
      amount: '4500000',
      currency: 'RUB',
      purposeId: 11,
      projectId: 12,
      productId: 13,
      counterpartyId: 14,
      alreadyPaid: false,
      personalFunds: false,
      ...extra,
    })
  }

  it('EARS-504: a link another request already names is refused with 409, not a 500', async () => {
    // The refusal is the module's real class, so the route has to recognise
    // it by what it IS — before #525 review N2 its name fell through
    // `requestApiError` and the member got a server error for a plain refusal.
    const { FinanceIntakeDuplicate } = await import('@/lib/finance')
    state.createExpenseRequest.mockRejectedValue(
      new FinanceIntakeDuplicate(
        { ...request, id: 7, createdBy: 99 } as never,
        'Эта ссылка на источник уже указана в другой заявке.',
      ),
    )
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: body({ sourceRef: 'https://chat.bbm.academy/bbm/pl/once' }),
      }),
    )

    expect(response.status).toBe(409)
    expect(await response.text()).toBe('Эта ссылка на источник уже указана в другой заявке.')
  })

  it('#517: stores the source link the form collected', async () => {
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 52, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: body({ sourceRef: '  https://chat.bbm.academy/bbm/pl/abc  ' }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      // Trimmed by the schema, stored verbatim by the spine.
      expect.objectContaining({ sourceRef: 'https://chat.bbm.academy/bbm/pl/abc' }),
    )
  })

  it('#517: files a request with no source link at all — the field is optional', async () => {
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 53, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(new Request(BASE, { method: 'POST', body: body() }))

    expect(response.status).toBe(201)
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ sourceRef: null }),
    )
  })

  it('#517: refuses a source that is not an http(s) address, before anything is filed', async () => {
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, { method: 'POST', body: body({ sourceRef: 'см. в чате' }) }),
    )

    expect(response.status).toBe(400)
    expect(await response.text()).toMatch(/адрес/i)
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
  })

  it('EARS-555: an edit leaves the source link out of the patch instead of refusing the edit', async () => {
    state.editExpenseRequest.mockResolvedValue({ ...request, id: 41, status: 'submitted' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route')

    // `sourceRef: null` is exactly what the edit form sends (request-form-model
    // clears the field on a reopened request), so it must not cost the edit.
    const response = await route.PATCH(
      new Request(`${BASE}/41`, { method: 'PATCH', body: body({ sourceRef: null }) }),
      { params: Promise.resolve({ id: '41' }) },
    )

    expect(response.status).toBe(200)
    const patch = state.editExpenseRequest.mock.calls[0]?.[2] as Record<string, unknown>
    expect(patch).toMatchObject({ amount: 4_500_000n })
    expect(Object.keys(patch)).not.toContain('sourceRef')
  })

  it('EARS-555: an edit that names a source link is refused — provenance is immutable after submit', async () => {
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route')

    const response = await route.PATCH(
      new Request(`${BASE}/41`, {
        method: 'PATCH',
        body: body({ sourceRef: 'https://chat.bbm.academy/bbm/pl/rewritten' }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )

    expect(response.status).toBe(400)
    expect(await response.text()).toMatch(/источник/i)
    expect(state.editExpenseRequest).not.toHaveBeenCalled()
  })

  it('EARS-508/532: creates an inline counterparty before the draft request', async () => {
    state.createCounterparty.mockResolvedValue({ id: 24, name: 'Новый поставщик' })
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 51, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '4500000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyName: 'Новый поставщик',
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.createCounterparty).toHaveBeenCalledWith(expect.any(Object), {
      name: 'Новый поставщик',
    })
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ counterpartyId: 24, amount: 4_500_000n, purposeId: 11 }),
    )
  })

  it('EARS-508/532: reuses the normalized counterparty when create is retried after the request write fails', async () => {
    state.listCounterparties
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 24, name: 'НОВЫЙ ПОСТАВЩИК', createdBy: 15, createdAt: new Date() },
      ])
    state.createCounterparty.mockResolvedValue({ id: 24, name: 'Новый поставщик' })
    state.createExpenseRequest
      .mockRejectedValueOnce(
        Object.assign(new Error('Заявку не удалось сохранить.'), { name: 'FinanceRefusal' }),
      )
      .mockResolvedValueOnce({ ...request, id: 51, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')
    const body = JSON.stringify({
      amount: '4500000',
      currency: 'RUB',
      purposeId: 11,
      projectId: 12,
      productId: 13,
      counterpartyName: '  Новый поставщик  ',
      alreadyPaid: false,
      personalFunds: false,
    })

    const failed = await route.POST(new Request(BASE, { method: 'POST', body }))
    const retried = await route.POST(new Request(BASE, { method: 'POST', body }))

    expect(failed.status).toBe(422)
    expect(retried.status).toBe(201)
    expect(state.createCounterparty).toHaveBeenCalledTimes(1)
    expect(state.createExpenseRequest).toHaveBeenCalledTimes(2)
    expect(state.createExpenseRequest).toHaveBeenLastCalledWith(
      expect.any(Object),
      expect.objectContaining({ counterpartyId: 24 }),
    )
  })

  it('EARS-532: re-reads and reuses a counterparty created by a concurrent request', async () => {
    state.listCounterparties
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 24, name: 'НОВЫЙ ПОСТАВЩИК', createdBy: 15, createdAt: new Date() },
      ])
    state.createCounterparty.mockRejectedValue(
      Object.assign(new Error('Контрагент уже создаётся.'), { name: 'FinanceRefusal' }),
    )
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 51, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '4500000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyName: 'Новый поставщик',
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.createCounterparty).toHaveBeenCalledTimes(1)
    expect(state.listCounterparties).toHaveBeenCalledTimes(2)
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ counterpartyId: 24 }),
    )
  })

  it('EARS-508/509: files and submits in one act, so the request reaches the approvers’ queue', async () => {
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 55, status: 'draft' })
    state.submitExpenseRequest.mockResolvedValue({ ...request, id: 55, status: 'submitted' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '120000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.submitExpenseRequest).toHaveBeenCalledWith(expect.any(Object), 55)
    expect(await response.json()).toMatchObject({ request: { id: 55, status: 'submitted' } })
  })

  it('EARS-509: answers with the draft it really kept when the submit transition refuses', async () => {
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 56, status: 'draft' })
    state.submitExpenseRequest.mockRejectedValue(
      Object.assign(new Error('Нет платёжного счёта.'), { name: 'FinanceRefusal' }),
    )
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '120000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({ request: { id: 56, status: 'draft' } })
  })

  it('EARS-526: keeps a missing-purpose request as a draft and binds its proposal', async () => {
    state.createExpenseRequest.mockResolvedValue({
      ...request,
      id: 52,
      status: 'draft',
      purposeId: null,
    })
    state.createPurposeProposal.mockResolvedValue({ id: 9, intakeItemId: 52, status: 'pending' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '120000',
          currency: 'RUB',
          purposeProposal: 'Новая статья для площадки',
          projectId: 12,
          productId: null,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ purposeId: null }),
    )
    expect(state.createPurposeProposal).toHaveBeenCalledWith(expect.any(Object), {
      intakeItemId: 52,
      text: 'Новая статья для площадки',
    })
    expect(state.submitExpenseRequest).not.toHaveBeenCalled()
    expect(await response.json()).toMatchObject({
      request: { id: 52, status: 'draft' },
      proposal: { id: 9 },
    })
  })

  it('EARS-508/526: rejects a request that supplies both a purpose and a proposal', async () => {
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 53, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '120000',
          currency: 'RUB',
          purposeId: 11,
          purposeProposal: 'A second, contradictory purpose',
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(400)
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
    expect(state.createPurposeProposal).not.toHaveBeenCalled()
  })

  // WHY: the two exclusive pairs were not treated alike. A body naming both a
  // purpose and a proposal is refused (above); a body naming both a
  // counterparty and a new counterparty's name was ACCEPTED, and
  // `resolveRequestCounterpartyId` then silently preferred the NAME — filing
  // the request against a counterparty the member never picked (EARS-508/532:
  // picked from the reference OR created inline).
  it('EARS-508/532: rejects a request that supplies both a counterparty and a new name', async () => {
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 55 })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '120000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          counterpartyName: 'ООО «Тень»',
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(400)
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
  })

  it('EARS-526: exposes the durable draft and a proposal-only recovery when proposal creation fails', async () => {
    state.createExpenseRequest.mockResolvedValue({
      ...request,
      id: 54,
      status: 'draft',
      purposeId: null,
    })
    state.createPurposeProposal.mockRejectedValue(new Error('temporary proposal failure'))
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '120000',
          currency: 'RUB',
          purposeProposal: 'Новая статья для площадки',
          projectId: 12,
          productId: null,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      status: 'saved-draft',
      request: { id: 54, status: 'draft', purposeId: null },
      proposal: null,
      message: 'Черновик сохранён, но предложение назначения не создано.',
      recovery: {
        method: 'PATCH',
        href: '/p/finance/api/requests/54',
        purposeProposal: 'Новая статья для площадки',
      },
    })
  })

  it('EARS-526: PATCH recovery adds only the missing proposal to the existing draft', async () => {
    state.createPurposeProposal.mockResolvedValue({ id: 10, intakeItemId: 54, status: 'pending' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route')

    const response = await route.PATCH(
      new Request(`${BASE}/54`, {
        method: 'PATCH',
        body: JSON.stringify({ purposeProposal: 'Новая статья для площадки' }),
      }),
      { params: Promise.resolve({ id: '54' }) },
    )

    expect(response.status).toBe(200)
    expect(state.createPurposeProposal).toHaveBeenCalledWith(expect.any(Object), {
      intakeItemId: 54,
      text: 'Новая статья для площадки',
    })
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
    expect(await response.json()).toMatchObject({ requestId: 54, proposal: { id: 10 } })
  })

  it('EARS-510/511/512: exposes approve, refuse and one-act confirmation without a generic status setter', async () => {
    state.approveExpenseRequest.mockResolvedValue({ ...request, status: 'approved' })
    state.confirmExpenseRequest.mockResolvedValue({ ...request, status: 'posted' })
    state.refuseExpenseRequest.mockResolvedValue({ ...request, status: 'refused' })
    const route =
      await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/actions/route')

    const approve = await route.POST(
      new Request(`${BASE}/41/actions`, {
        method: 'POST',
        body: JSON.stringify({ act: 'approve' }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )
    const confirm = await route.POST(
      new Request(`${BASE}/41/actions`, {
        method: 'POST',
        body: JSON.stringify({ act: 'confirm', occurredOn: '2026-09-01' }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )
    const refuse = await route.POST(
      new Request(`${BASE}/41/actions`, {
        method: 'POST',
        body: JSON.stringify({ act: 'refuse', reason: 'Уже оплачено другим способом' }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )

    expect([approve.status, confirm.status, refuse.status]).toEqual([200, 200, 200])
    // Both decision acts take the EARS-533 money details; a bare approve names none.
    expect(state.approveExpenseRequest).toHaveBeenCalledWith(expect.any(Object), 41, {})
    expect(state.confirmExpenseRequest).toHaveBeenCalledWith(expect.any(Object), 41, {
      occurredOn: '2026-09-01',
    })
    expect(state.refuseExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      41,
      'Уже оплачено другим способом',
    )
  })

  it('EARS-502/524: scenario 3 — PATCH edits through the request facade and returns the approved bounce', async () => {
    state.editExpenseRequest.mockResolvedValue({
      ...request,
      status: 'submitted',
      amount: 46_000_00n,
      decidedBy: null,
      decidedAt: null,
    })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route')

    const response = await route.PATCH(
      new Request(`${BASE}/41`, {
        method: 'PATCH',
        body: JSON.stringify({
          amount: '4600000',
          currency: 'RUB',
          paidAmount: null,
          paidCurrency: null,
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          note: 'Изменённая сумма',
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )

    expect(response.status).toBe(200)
    expect(state.editExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      41,
      expect.objectContaining({ amount: 4_600_000n, productId: 13 }),
    )
    expect(await response.json()).toMatchObject({ id: 41, status: 'submitted', bounced: true })
  })

  it('EARS-524/532: reuses the normalized counterparty when edit is retried after the request write fails', async () => {
    state.listCounterparties
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 25, name: 'ПОСТАВЩИК ДЛЯ ПРАВКИ', createdBy: 15, createdAt: new Date() },
      ])
    state.createCounterparty.mockResolvedValue({ id: 25, name: 'Поставщик для правки' })
    state.editExpenseRequest
      .mockRejectedValueOnce(
        Object.assign(new Error('Изменения не сохранены.'), { name: 'FinanceRefusal' }),
      )
      .mockResolvedValueOnce({ ...request, status: 'submitted', counterpartyId: 25 })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route')
    const body = JSON.stringify({
      amount: '4600000',
      currency: 'RUB',
      paidAmount: null,
      paidCurrency: null,
      purposeId: 11,
      projectId: 12,
      productId: 13,
      counterpartyName: '  Поставщик для правки  ',
      note: 'Изменённая сумма',
      alreadyPaid: false,
      personalFunds: false,
    })
    const params = { params: Promise.resolve({ id: '41' }) }

    const failed = await route.PATCH(new Request(`${BASE}/41`, { method: 'PATCH', body }), params)
    const retried = await route.PATCH(new Request(`${BASE}/41`, { method: 'PATCH', body }), {
      params: Promise.resolve({ id: '41' }),
    })

    expect(failed.status).toBe(422)
    expect(retried.status).toBe(200)
    expect(state.createCounterparty).toHaveBeenCalledTimes(1)
    expect(state.editExpenseRequest).toHaveBeenCalledTimes(2)
    expect(state.editExpenseRequest).toHaveBeenLastCalledWith(
      expect.any(Object),
      41,
      expect.objectContaining({ counterpartyId: 25 }),
    )
  })
})

/**
 * EARS-533 — the paying account and the money date are the POSTING act's input.
 *
 * Owner ruling (Антон, 2026-09-03, #388). The API is where that separation is
 * enforceable for every client at once: a pre-spend body may not carry them,
 * and the acts that post must be able to.
 */
describe('/p/finance/api/requests — a request is an intent (EARS-508/533)', () => {
  it('EARS-508/533: files a pre-spend request that names no paying account and no money date', async () => {
    state.createExpenseRequest.mockResolvedValue({
      ...request,
      id: 61,
      status: 'draft',
      accountId: null,
      occurredOn: null,
    })
    state.submitExpenseRequest.mockResolvedValue({
      ...request,
      id: 61,
      status: 'submitted',
      accountId: null,
      occurredOn: null,
    })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '4500000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ accountId: null, occurredOn: null }),
    )
  })

  it('EARS-533: refuses a pre-spend body that names a paying account or a money date anyway', async () => {
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')
    const body = {
      amount: '4500000',
      currency: 'RUB',
      purposeId: 11,
      projectId: 12,
      productId: 13,
      counterpartyId: 14,
      alreadyPaid: false,
      personalFunds: false,
    }

    const withAccount = await route.POST(
      new Request(BASE, { method: 'POST', body: JSON.stringify({ ...body, accountId: 7 }) }),
    )
    const withDate = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({ ...body, occurredOn: '2026-09-01' }),
      }),
    )

    expect([withAccount.status, withDate.status]).toEqual([400, 400])
    expect(await withAccount.text()).toMatch(/уже потрачен/i)
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
  })

  it('EARS-508: an «уже потрачено» body still carries the date and how it was paid', async () => {
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '4500000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          alreadyPaid: true,
          personalFunds: false,
          accountId: 7,
        }),
      }),
    )

    expect(response.status).toBe(400)
    expect(await response.text()).toMatch(/дат/i)
  })

  it('EARS-533: the posting acts carry the paying account, the money date and the charged amount', async () => {
    state.confirmExpenseRequest.mockResolvedValue({ ...request, status: 'posted' })
    state.approveExpenseRequest.mockResolvedValue({ ...request, status: 'posted' })
    const route =
      await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/actions/route')

    const confirm = await route.POST(
      new Request(`${BASE}/41/actions`, {
        method: 'POST',
        body: JSON.stringify({
          act: 'confirm',
          accountId: 7,
          occurredOn: '2026-09-01',
          paidAmount: '350000',
          paidCurrency: 'THB',
        }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )
    const approve = await route.POST(
      new Request(`${BASE}/41/actions`, {
        method: 'POST',
        body: JSON.stringify({ act: 'approve', accountId: 7, occurredOn: '2026-09-01' }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )

    expect([confirm.status, approve.status]).toEqual([200, 200])
    expect(state.confirmExpenseRequest).toHaveBeenCalledWith(expect.any(Object), 41, {
      accountId: 7,
      occurredOn: '2026-09-01',
      paidAmount: 350_000n,
      paidCurrency: 'THB',
    })
    expect(state.approveExpenseRequest).toHaveBeenCalledWith(expect.any(Object), 41, {
      accountId: 7,
      occurredOn: '2026-09-01',
    })
  })

  it('EARS-533: refuses a posting act that names the charged amount without its currency', async () => {
    state.confirmExpenseRequest.mockResolvedValue({ ...request, status: 'posted' })
    const route =
      await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/actions/route')

    async function act(body: Record<string, unknown>) {
      return route.POST(
        new Request(`${BASE}/41/actions`, {
          method: 'POST',
          body: JSON.stringify({ act: 'confirm', accountId: 7, occurredOn: '2026-09-01', ...body }),
        }),
        { params: Promise.resolve({ id: '41' }) },
      )
    }

    // The ledger's own CHECK (`finance_intake_item_paid_pair`) says the two are
    // null together or set together; a half-named pair must come back as a
    // readable 400 from the route, never as a 500 from the database.
    const amountOnly = await act({ paidAmount: '350000' })
    const currencyOnly = await act({ paidCurrency: 'THB' })
    const halfCleared = await act({ paidAmount: null, paidCurrency: 'THB' })

    expect([amountOnly.status, currencyOnly.status, halfCleared.status]).toEqual([400, 400, 400])
    expect(await amountOnly.text()).toMatch(/вместе/i)
    expect(await currencyOnly.text()).toMatch(/вместе/i)
    expect(state.confirmExpenseRequest).not.toHaveBeenCalled()
  })
})

/**
 * DECISION 36 (owner Антон, 2026-09-14, #115), spec 339 EARS-508 revision
 * 2026-09-14: the company-account branch of the already-paid path is
 * `finance-entry` / `finance-approve`'s. HIDING THE CONTROL IS NOT THE GATE —
 * the handler refuses the claim however the API is reached.
 */
describe('/p/finance/api/requests — who may say the company paid (decision 36, EARS-508)', () => {
  const spent = {
    amount: '4500000',
    currency: 'RUB',
    purposeId: 11,
    projectId: 12,
    productId: 13,
    counterpartyId: 14,
    occurredOn: '2026-09-01',
    alreadyPaid: true,
  }

  function roleless() {
    state.session = { user: { email: 'member@bbm.academy', roles: [PLATFORM_USER_ROLE] } }
  }

  it('decision 36: refuses an already-paid create from a role-less submitter that claims company money', async () => {
    roleless()
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({ ...spent, accountId: 7, personalFunds: false }),
      }),
    )

    expect(response.status).toBe(403)
    expect(await response.text()).toMatch(/корпоративн/i)
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
  })

  it('decision 36: `personal_funds` merely unset is refused too, by the older clause that already owned it', async () => {
    roleless()
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({ ...spent, personalFunds: false }),
      }),
    )

    // 400, not 403, and deliberately so: an already-paid body that names
    // neither an account nor own funds never reaches the role gate — EARS-508's
    // own clause refuses the SHAPE first, and it names the same way out
    // («отметьте «оплачено своими средствами»»). Two refusals for one body
    // would be two messages to keep true; this asserts which one owns it.
    expect(response.status).toBe(400)
    expect(await response.text()).toMatch(/своими средствами/i)
    expect(state.createExpenseRequest).not.toHaveBeenCalled()
  })

  it('decision 36: a role-less submitter still files an already-paid request on their own money', async () => {
    roleless()
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 91, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({ ...spent, personalFunds: true }),
      }),
    )

    expect(response.status).toBe(201)
    expect(state.createExpenseRequest).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ alreadyPaid: true, personalFunds: true, accountId: null }),
    )
  })

  it('decision 36: `finance-entry` keeps the company-account path, and so does `finance-approve`', async () => {
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')
    for (const role of ['finance-entry', 'finance-approve']) {
      state.createExpenseRequest.mockResolvedValue({ ...request, id: 92, status: 'draft' })
      state.session = { user: { email: 'entry@bbm.academy', roles: [PLATFORM_USER_ROLE, role] } }

      const response = await route.POST(
        new Request(BASE, {
          method: 'POST',
          body: JSON.stringify({ ...spent, accountId: 7, personalFunds: false }),
        }),
      )

      expect(response.status).toBe(201)
    }
  })

  it('decision 36: a pre-spend request from a role-less submitter is untouched by the gate', async () => {
    roleless()
    state.createExpenseRequest.mockResolvedValue({ ...request, id: 93, status: 'draft' })
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.POST(
      new Request(BASE, {
        method: 'POST',
        body: JSON.stringify({
          amount: '4500000',
          currency: 'RUB',
          purposeId: 11,
          projectId: 12,
          productId: 13,
          counterpartyId: 14,
          alreadyPaid: false,
          personalFunds: false,
        }),
      }),
    )

    expect(response.status).toBe(201)
  })

  it('decision 36: the EDIT path carries the same refusal — a create gate a PATCH walks around is none', async () => {
    roleless()
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/route')

    const response = await route.PATCH(
      new Request(`${BASE}/41`, {
        method: 'PATCH',
        body: JSON.stringify({ ...spent, accountId: 7, personalFunds: false }),
      }),
      { params: Promise.resolve({ id: '41' }) },
    )

    expect(response.status).toBe(403)
    expect(state.editExpenseRequest).not.toHaveBeenCalled()
  })
})

/**
 * The owner's payment queue acts (spec 339 §I, #549): «Отметить оплату»,
 * «Отметить возврат» and the bulk retroactive act. The route validates the
 * body's SHAPE and forwards; every rule about the data is the module's, and
 * the role is asked before any of it (EARS-501).
 */
describe('/p/finance/api/requests — payment queue acts (EARS-543/544/547/548)', () => {
  const BULK = 'http://portal.test/p/finance/api/requests/bulk-mark-paid'

  function actOn(body: Record<string, unknown>) {
    return import('@/app/(platform)/p/(workspace)/finance/api/requests/[id]/actions/route').then(
      (route) =>
        route.POST(
          new Request(`${BASE}/41/actions`, { method: 'POST', body: JSON.stringify(body) }),
          { params: Promise.resolve({ id: '41' }) },
        ),
    )
  }

  function bulk(body: unknown) {
    return import('@/app/(platform)/p/(workspace)/finance/api/requests/bulk-mark-paid/route').then(
      (route) => route.POST(new Request(BULK, { method: 'POST', body: JSON.stringify(body) })),
    )
  }

  it('EARS-543: mark-paid forwards the date, the account, the debited amount and the receipts to the module', async () => {
    state.markExpenseRequestPaid.mockResolvedValue({ ...request, status: 'posted', operationId: 5 })

    const response = await actOn({
      act: 'mark-paid',
      snapshot: 'seen-token',
      occurredOn: '2026-09-01',
      accountId: 7,
      paidAmount: '900000',
      paidCurrency: 'RUB',
      documentIds: [3, 4],
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ id: 41, status: 'posted', operationId: 5 })
    expect(state.markExpenseRequestPaid).toHaveBeenCalledWith(expect.any(Object), 41, {
      snapshot: 'seen-token',
      occurredOn: '2026-09-01',
      accountId: 7,
      paidAmount: 900_000n,
      paidCurrency: 'RUB',
      documentIds: [3, 4],
    })
  })

  it('EARS-543: mark-paid without a money date or the snapshot it was read at is a 400; the amount pair travels together', async () => {
    const noDate = await actOn({ act: 'mark-paid', snapshot: 'seen-token', accountId: 7 })
    const noSnapshot = await actOn({ act: 'mark-paid', occurredOn: '2026-09-01', accountId: 7 })
    const halfPair = await actOn({
      act: 'mark-paid',
      snapshot: 'seen-token',
      occurredOn: '2026-09-01',
      accountId: 7,
      paidAmount: '900000',
    })

    expect([noDate.status, noSnapshot.status, halfPair.status]).toEqual([400, 400, 400])
    expect(state.markExpenseRequestPaid).not.toHaveBeenCalled()
  })

  it('EARS-543: a role-less member gets 403 from the module’s refusal', async () => {
    state.session = { user: { email: 'member@bbm.academy', roles: [PLATFORM_USER_ROLE] } }
    state.markExpenseRequestPaid.mockRejectedValue(
      Object.assign(new Error('Нужна роль finance-approve.'), { name: 'FinanceAccessRefusal' }),
    )

    const response = await actOn({
      act: 'mark-paid',
      snapshot: 'seen-token',
      occurredOn: '2026-09-01',
      accountId: 7,
    })

    expect(response.status).toBe(403)
  })

  it('EARS-544: mark-reimbursed forwards the snapshot, refund date, account and amount', async () => {
    state.markExpenseRequestReimbursed.mockResolvedValue({
      ...request,
      status: 'posted',
      operationId: 6,
    })

    const response = await actOn({
      act: 'mark-reimbursed',
      snapshot: 'seen-token',
      occurredOn: '2026-09-04',
      accountId: 7,
      amount: '900000',
    })
    const missingAmount = await actOn({
      act: 'mark-reimbursed',
      snapshot: 'seen-token',
      occurredOn: '2026-09-04',
      accountId: 7,
    })
    const missingSnapshot = await actOn({
      act: 'mark-reimbursed',
      occurredOn: '2026-09-04',
      accountId: 7,
      amount: '900000',
    })

    expect([response.status, missingAmount.status, missingSnapshot.status]).toEqual([200, 400, 400])
    expect(state.markExpenseRequestReimbursed).toHaveBeenCalledTimes(1)
    expect(state.markExpenseRequestReimbursed).toHaveBeenCalledWith(expect.any(Object), 41, {
      snapshot: 'seen-token',
      occurredOn: '2026-09-04',
      accountId: 7,
      amount: 900_000n,
    })
  })

  it('EARS-568: mark-reimbursed forwards the payment agent fee when the statement itemizes one', async () => {
    state.markExpenseRequestReimbursed.mockResolvedValue({
      ...request,
      status: 'posted',
      operationId: 6,
    })

    const response = await actOn({
      act: 'mark-reimbursed',
      snapshot: 'seen-token',
      occurredOn: '2026-09-04',
      accountId: 7,
      amount: '900000',
      agentFeeAmount: '10000',
    })
    const badFee = await actOn({
      act: 'mark-reimbursed',
      snapshot: 'seen-token',
      occurredOn: '2026-09-04',
      accountId: 7,
      amount: '900000',
      agentFeeAmount: '-5',
    })

    expect([response.status, badFee.status]).toEqual([200, 400])
    expect(state.markExpenseRequestReimbursed).toHaveBeenCalledTimes(1)
    expect(state.markExpenseRequestReimbursed).toHaveBeenCalledWith(expect.any(Object), 41, {
      snapshot: 'seen-token',
      occurredOn: '2026-09-04',
      accountId: 7,
      amount: 900_000n,
      agentFeeAmount: 10_000n,
    })
  })

  it('EARS-547: the bulk act refuses a role-less member with 403 before reading the body', async () => {
    state.session = { user: { email: 'member@bbm.academy', roles: [PLATFORM_USER_ROLE] } }

    const response = await bulk({ nonsense: true })

    expect(response.status).toBe(403)
    expect(state.bulkMarkExpenseRequestsPaid).not.toHaveBeenCalled()
  })

  it('EARS-547: the bulk act validates its body and forwards the explicit rows with their tokens', async () => {
    state.bulkMarkExpenseRequestsPaid.mockResolvedValue({
      posted: [{ id: 41, operationId: 5, occurredOn: '2026-09-01', settlementId: null }],
      excluded: [{ id: 42, reason: 'Валюта USD ≠ RUB' }],
    })

    const malformed = await bulk({ group: 'pay', accountId: 7, items: [] })
    const unknownGroup = await bulk({
      group: 'everything',
      accountId: 7,
      items: [{ id: 41, snapshot: 'a' }],
    })
    const ok = await bulk({
      group: 'pay',
      accountId: 7,
      occurredOn: '2026-09-01',
      items: [
        { id: 41, snapshot: 'a' },
        { id: 42, snapshot: 'b' },
      ],
    })

    expect([malformed.status, unknownGroup.status, ok.status]).toEqual([400, 400, 200])
    expect(state.bulkMarkExpenseRequestsPaid).toHaveBeenCalledTimes(1)
    expect(state.bulkMarkExpenseRequestsPaid).toHaveBeenCalledWith(expect.any(Object), {
      group: 'pay',
      accountId: 7,
      occurredOn: '2026-09-01',
      items: [
        { id: 41, snapshot: 'a' },
        { id: 42, snapshot: 'b' },
      ],
      preview: false,
    })
    expect(await ok.json()).toEqual({
      posted: [{ id: 41, operationId: 5, occurredOn: '2026-09-01', settlementId: null }],
      excluded: [{ id: 42, reason: 'Валюта USD ≠ RUB' }],
    })
  })

  it('EARS-548: a changed row makes the whole batch a 422 naming it', async () => {
    state.bulkMarkExpenseRequestsPaid.mockRejectedValue(
      Object.assign(new Error('Заявка #42 изменилась после открытия диалога (EARS-548).'), {
        name: 'FinanceRefusal',
      }),
    )

    const response = await bulk({
      group: 'reimburse',
      accountId: 7,
      items: [{ id: 42, snapshot: 'stale' }],
    })

    expect(response.status).toBe(422)
    expect(await response.text()).toContain('#42')
  })

  it('EARS-535: the list carries each request’s stage, «без чека» fact and snapshot token', async () => {
    state.listExpenseRequests.mockResolvedValue([
      { ...request, stage: 'pay', hasDocument: false, settledBy: null, snapshot: 'tok' },
    ])
    const route = await import('@/app/(platform)/p/(workspace)/finance/api/requests/route')

    const response = await route.GET()

    expect(await response.json()).toMatchObject({
      requests: [{ id: 41, stage: 'pay', hasDocument: false, settledBy: null, snapshot: 'tok' }],
    })
  })
})
