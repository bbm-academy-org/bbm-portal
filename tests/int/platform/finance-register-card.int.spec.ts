// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { getOperationCard, reverseOperation } from '@/lib/finance'
import { closePlatformDb } from '@/lib/platform/db/client'

import { APPROVER, ENTRY, MEMBER } from './finance-helpers'
import {
  pinMoscowDay,
  receipt,
  resetRegisterLedger,
  seedRichLedger,
  TODAY,
} from './finance-register-fixture'

/** The card of one operation — spec 736 EARS-911 and 958 (issue #737). */
const STRANGER = { email: 'stranger@bbm.academy', roles: ['platform-user'] }

afterAll(async () => {
  await closePlatformDb()
})
afterEach(() => vi.useRealTimers())

describe('the operation card', () => {
  let ledger: Awaited<ReturnType<typeof seedRichLedger>>
  beforeAll(async () => {
    pinMoscowDay(TODAY)
    await resetRegisterLedger()
    ledger = await seedRichLedger()
  }, 120_000)

  const card = async (id: number, actor = MEMBER) => {
    pinMoscowDay(TODAY)
    const found = await getOperationCard(actor, id)
    if (found === null) throw new Error(`no card for #${id}`)
    return found
  }

  it('EARS-911: shows the facts of its row, the value, the author, the time and the request', async () => {
    const { ops } = ledger
    const paid = await card(ops.subscription.operation)
    expect(paid).toMatchObject({
      operationId: ops.subscription.operation,
      kind: 'expense',
      purpose: { name: 'Хостинг' },
      article: { name: 'Сервисы' },
      amounts: [{ currency: 'USD', amount: 1_000n }],
      value: { status: 'known', amount: 90_000n },
      requestId: ops.subscription.item,
      requestPaymentReversed: false,
      postedBy: { name: 'Approver Person' },
    })
    expect(paid.postedAt).toBeInstanceOf(Date)
    expect((await card(ops.income)).requestId).toBeNull()
    // A reimbursement leads to the request it settles.
    expect((await card(ops.repaidWhole)).requestId).toBe(ops.ownRub.item)
    expect(await getOperationCard(MEMBER, 999_999)).toBeNull()
  })

  it('EARS-911: shows the recorded rate of each step of a conversion, and its fee', async () => {
    const { ops } = ledger
    const bought = await card(ops.bought)
    expect(bought.steps).toHaveLength(1)
    expect(bought.steps[0]).toMatchObject({
      stepNo: 1,
      from: { currency: 'RUB', amount: 900_000n },
      to: { currency: 'USD', amount: 10_000n },
    })
    expect(Number(bought.steps[0].rate)).toBeCloseTo(1 / 90, 6)
    expect(bought.fee).toEqual({ currency: 'RUB', amount: 5_000n })
    expect(bought.feeValue).toMatchObject({ amount: 5_000n })
    expect((await card(ops.banner)).steps).toEqual([])
  })

  it('EARS-911: the note is for its author and the finance roles', async () => {
    const { operation } = ledger.ops.subscription
    expect((await card(operation, MEMBER)).note).toBe('Секретная заметка')
    expect((await card(operation, ENTRY)).note).toBe('Секретная заметка')
    expect((await card(operation, APPROVER)).note).toBe('Секретная заметка')
    const strange = await card(operation, STRANGER)
    expect(strange.note).toBeNull()
    expect(strange.noteHidden).toBe(true)
    expect((await card(ledger.ops.banner, STRANGER)).noteHidden).toBe(false)
  })

  it('EARS-911: everyone learns that a document exists, only those admitted see which', async () => {
    const { ops } = ledger
    expect((await card(ops.subscription.operation)).documents).toEqual({ count: 0, files: [] })
    expect(await card(ops.subscription.operation)).toMatchObject({
      noReceipt: true,
      documented: false,
    })
    await receipt(ops.subscription.item)
    const paid = ops.subscription.operation
    for (const actor of [MEMBER, ENTRY, APPROVER]) {
      const { documents, noReceipt, documented } = await card(paid, actor)
      expect(noReceipt).toBe(false)
      expect(documented).toBe(true)
      expect(documents.count).toBe(1)
      expect(documents.files).toHaveLength(1)
    }
    const strange = await card(paid, STRANGER)
    expect(strange.documents).toEqual({ count: 1, files: null })
    expect(
      JSON.stringify(strange, (_key, value) => (typeof value === 'bigint' ? 0 : value)),
    ).not.toContain('receipt-')
    // A direct item’s receipt is not its member’s to open (spec 339 EARS-523).
    expect((await card(ops.banner, MEMBER)).documents).toEqual({ count: 1, files: null })
  })

  it('EARS-911: a reversal and what it reverses point at each other, however long the chain', async () => {
    const { ops } = ledger
    const chain = [ops.restored.id, ops.restored.reversal, ops.again]
    for (const id of chain) {
      const one = await card(id)
      expect(one.history.map((step) => step.operationId)).toEqual(chain)
      expect(one.history.map((step) => step.reverses)).toEqual([null, chain[0], chain[1]])
      // Reversing the reversal moves the money the first way again.
      expect(one.turned).toBe(id === ops.restored.reversal)
    }
    expect(await card(ops.cancelled.id)).toMatchObject({
      reversed: true,
      reversedBy: ops.cancelled.reversal,
      reverses: null,
    })
    expect(await card(ops.cancelled.reversal)).toMatchObject({
      reversed: true,
      reversedBy: null,
      reverses: ops.cancelled.id,
      kind: 'expense',
      postedBy: { name: 'Approver Person' },
    })
    expect((await card(ops.restored.id)).reversed).toBe(false)
    expect((await card(ops.banner)).history).toHaveLength(1)
    // Dated ahead: the original still counts, and already names its reversal.
    expect(await card(ops.cancelledAhead.id)).toMatchObject({
      reversed: false,
      reversedBy: ops.cancelledAhead.reversal,
    })
    expect(await card(ops.cancelledAhead.reversal)).toMatchObject({ ahead: true, reversed: false })
  })

  it('EARS-958: a request’s payment already reversed says so on both cards and keeps its request', async () => {
    const { subscription, repaidWhole, ownRub } = ledger.ops
    pinMoscowDay(TODAY)
    const back = await reverseOperation(APPROVER, subscription.operation)
    for (const id of [subscription.operation, back.id]) {
      expect(await card(id)).toMatchObject({
        reversed: true,
        requestPaymentReversed: true,
        requestId: subscription.item,
      })
    }
    // A reimbursement reversed: both are marked, and the request's own payment stands.
    const refund = await reverseOperation(APPROVER, repaidWhole)
    expect(await card(refund.id)).toMatchObject({
      reversed: true,
      kind: 'reimbursement',
      requestPaymentReversed: false,
      requestId: ownRub.item,
    })
    expect((await card(ownRub.operation)).requestPaymentReversed).toBe(false)
  })
})
