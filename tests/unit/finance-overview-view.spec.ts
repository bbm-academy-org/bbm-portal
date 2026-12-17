// Specifies the pure shaping of the finance overview's blocks (#703, option A of
// design-source/finance/visual-language/option-a.html?page=overview): the accounts
// table's share column, «Платежи впереди», «Последние операции» and the
// this-month / last-month spend of the KPI row. Real ledger data only — a block
// whose fact the ledger does not hold says so instead of inventing it.
import { describe, expect, it } from 'vitest'

import {
  accountRows,
  aheadLabel,
  monthSpend,
  paymentsAhead,
  recentOperations,
} from '@/app/(platform)/p/(workspace)/finance/overview-view'

describe('accountRows — the accounts table', () => {
  it('EARS-370: gives each account its reported value and its share of the total', () => {
    const rows = accountRows({
      accounts: [
        { accountId: 1, name: 'Банк', kind: 'bank', currency: 'RUB', balance: 75_00n },
        { accountId: 2, name: 'Карта', kind: 'card', currency: 'USD', balance: 3_00n },
      ],
      valued: [
        { accountId: 1, amount: 75_00n },
        { accountId: 2, amount: 25_00n },
      ],
      total: 100_00n,
    })
    expect(rows.map((row) => [row.name, row.reported, row.share])).toEqual([
      ['Банк', 75_00n, 75],
      ['Карта', 25_00n, 25],
    ])
  })

  it('EARS-370: a share is the account’s own percentage of the exact total, rounded to a whole one', () => {
    const share = (amount: bigint, total: bigint) =>
      accountRows({
        accounts: [{ accountId: 1, name: 'Банк', kind: 'bank', currency: 'RUB', balance: amount }],
        valued: [{ accountId: 1, amount }],
        total,
      })[0]!.share
    expect(share(12_49n, 100_00n)).toBe(12)
    expect(share(12_50n, 100_00n)).toBe(13)
    // A half goes up, not away from zero.
    expect(share(-12_50n, 100_00n)).toBe(-12)
    expect(share(0n, 100_00n)).toBe(0)
    // Nothing to be a share of.
    expect(share(0n, 0n)).toBeNull()
    expect(share(-5_00n, -5_00n)).toBeNull()
  })

  it('EARS-370: claims no share when the total or the account is not valued', () => {
    const rows = accountRows({
      accounts: [{ accountId: 2, name: 'Карта', kind: 'card', currency: 'THB', balance: 1n }],
      valued: [{ accountId: 2, amount: null }],
      total: null,
    })
    expect(rows[0]).toMatchObject({ reported: null, share: null })
  })
})

describe('paymentsAhead — the requests to pay or to record, then the ones awaiting a decision', () => {
  const base = {
    stage: 'pay' as const,
    status: 'approved' as const,
    note: null,
    purposeId: null,
    amount: 10_00n,
    currency: 'RUB',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    decidedAt: null as Date | null,
    occurredOn: null as string | null,
  }
  const decide = { ...base, stage: 'decide' as const, status: 'submitted' as const }
  /** Already paid from a company account, and nobody has approved it. */
  const paid = { ...base, status: 'submitted' as const }
  const noPurpose = () => null

  it('names a request by its note, then its purpose, then its number, and lists those awaiting a decision last', () => {
    const ahead = paymentsAhead(
      [
        { ...decide, id: 3, note: 'Реклама\nдекабрь' },
        { ...base, id: 1, purposeId: 7, decidedAt: new Date('2026-12-05T10:00:00Z') },
        { ...base, id: 2, decidedAt: new Date('2026-12-02T10:00:00Z') },
        { ...base, id: 4, stage: 'paid', status: 'posted' },
        { ...paid, id: 5, stage: 'reimburse' },
      ],
      (id) => (id === 7 ? 'Хостинг' : null),
    )
    expect(ahead.rows.map((row) => [row.id, row.title, row.state])).toEqual([
      [2, 'Заявка №2', 'approved'],
      [1, 'Хостинг', 'approved'],
      [3, 'Реклама', 'pending'],
    ])
    expect(ahead).toMatchObject({ toPay: 2, pending: 1 })
  })

  const labelOf = (request: Parameters<typeof paymentsAhead>[0][number]) =>
    aheadLabel(paymentsAhead([request], noPurpose).rows[0]!)

  it('EARS-371: an approved request says when it was approved, also when it is already paid', () => {
    const approved = { ...base, id: 1, decidedAt: new Date('2026-12-02T10:00:00Z') }
    expect(labelOf(approved)).toBe('одобрена 02.12.2026')
    expect(labelOf({ ...approved, occurredOn: '2026-11-20' })).toBe('одобрена 02.12.2026')
  })

  it('EARS-371: the decision is dated by its Moscow day, the payment by its recorded day', () => {
    const late = new Date('2026-12-02T22:30:00Z')
    expect(labelOf({ ...base, id: 1, decidedAt: late })).toBe('одобрена 03.12.2026')
    expect(labelOf({ ...paid, id: 1, occurredOn: '2026-12-02' })).toBe(
      'оплачена 02.12.2026, не проведена',
    )
  })

  it('EARS-371: a paid request nobody approved says when it was paid and that it is not posted', () => {
    expect(labelOf({ ...paid, id: 1, occurredOn: '2026-11-20' })).toBe(
      'оплачена 20.11.2026, не проведена',
    )
  })

  it('EARS-371: the filing date never stands in for a missing payment or decision date', () => {
    expect(labelOf({ ...paid, id: 1 })).toBe('оплачена, не проведена')
    expect(labelOf({ ...base, id: 1 })).toBe('одобрена')
  })

  it('EARS-371: a request awaiting a decision says so, with no date', () => {
    expect(labelOf({ ...decide, id: 1, occurredOn: '2026-11-20' })).toBe('на согласовании')
  })

  it('orders the requests to pay by the date each one shows, oldest first, an undated one last', () => {
    const ahead = paymentsAhead(
      [
        { ...decide, id: 1, createdAt: new Date('2026-10-01T10:00:00Z') },
        { ...paid, id: 2 },
        { ...base, id: 3, decidedAt: new Date('2026-12-05T10:00:00Z') },
        { ...paid, id: 4, occurredOn: '2026-12-03' },
        { ...base, id: 5, decidedAt: new Date('2026-12-02T10:00:00Z') },
      ],
      noPurpose,
    )
    expect(ahead.rows.map((row) => row.id)).toEqual([5, 4, 3, 2, 1])
    expect(ahead).toMatchObject({ toPay: 4, pending: 1 })
  })
})

describe('recentOperations — the latest operations that moved money', () => {
  const posting = (
    accountId: number,
    amount: bigint,
    currency = 'RUB',
    projectId = null as number | null,
  ) => ({
    id: accountId * 100 + Number(amount % 97n),
    accountId,
    accountName: `acc${accountId}`,
    amount,
    currency,
    projectId,
    categoryId: null,
    productId: null,
    memberId: null,
  })
  const entry = (
    operationId: number,
    postings: ReturnType<typeof posting>[],
    purposeName: string | null = null,
  ) => ({
    operationId,
    occurredOn: `2026-12-0${operationId}`,
    source: 'manual',
    sourceRef: null,
    purposeId: null,
    purposeName,
    backdated: false,
    reverses: null,
    reversedBy: null,
    postings,
  })
  const money = new Set([1, 2])

  it('nets the money-account postings per currency, reads a zero net as a transfer, and skips the rest', () => {
    const rows = recentOperations(
      [
        entry(5, [posting(1, -12_00n, 'RUB', 9), posting(50, 12_00n, 'RUB', 9)], 'Сервисы'),
        entry(4, [posting(1, -30_00n), posting(2, 30_00n)]),
        entry(3, [posting(60, 5_00n), posting(61, -5_00n)], 'Начисление'),
      ],
      money,
      (id) => (id === 9 ? 'Портал' : null),
      5,
    )
    expect(rows).toEqual([
      {
        id: 5,
        date: '2026-12-05',
        title: 'Сервисы',
        project: 'Портал',
        amounts: [{ amount: -12_00n, currency: 'RUB' }],
        transfer: false,
      },
      {
        id: 4,
        date: '2026-12-04',
        title: 'Операция №4',
        project: null,
        amounts: [],
        transfer: true,
      },
    ])
  })

  it('keeps to the limit', () => {
    const many = [9, 8, 7, 6, 5, 4].map((id) => entry(id, [posting(1, -1_00n), posting(50, 1_00n)]))
    expect(recentOperations(many, money, () => null, 5)).toHaveLength(5)
  })
})

describe('monthSpend — this month and the one before, from the budget months', () => {
  it('takes the current (partial) month and its predecessor', () => {
    const known = (amount: bigint) => ({ status: 'known' as const, amount })
    expect(
      monthSpend([
        { month: '2026-10', gross: known(5n), partial: null },
        { month: '2026-11', gross: known(7n), partial: null },
        { month: '2026-12', gross: known(2n), partial: 'current' },
      ]),
    ).toEqual({
      current: { month: '2026-12', gross: known(2n) },
      previous: { month: '2026-11', gross: known(7n) },
    })
  })

  it('has nothing to say without months', () => {
    expect(monthSpend([])).toEqual({ current: null, previous: null })
  })
})
