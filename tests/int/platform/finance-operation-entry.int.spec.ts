// @vitest-environment node
import { randomUUID } from 'node:crypto'

import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  accountBalances,
  attachFinanceDocument,
  enterOperation,
  FinanceAccessRefusal,
  FinanceRefusal,
  findSimilarOperations,
  financeOperationRights,
  getBudgetDashboard,
  getOperationCard,
  getOperationsRegister,
  lastOperationWith,
  listFinanceDocuments,
  listWaitingOperations,
  postEnteredOperation,
  readFinanceDocument,
  recordConversion,
  recordOperation,
  retireReferenceRow,
  reverseOperation,
  systemAccount,
  transitionIntakeItem,
  type EnterOperationInput,
  type EnterOperationOutcome,
  type FinanceActor,
} from '@/lib/finance'
import { DEFAULT_REGISTER_ADDRESS, EMPTY_REGISTER_FILTERS } from '@/lib/finance/register/address'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import {
  BOTH,
  bill,
  enter,
  exchange,
  freshLedger,
  fund,
  spend,
  storedReceipt,
  type CorrectionRefs,
} from './finance-correction-fixture'
import { ADMIN, APPROVER, ENTRY, MEMBER, MISTAKE, reverseAsBefore736 } from './finance-helpers'
import { paidRequest, pinMoscowDay } from './finance-register-fixture'

/** Entering an operation that has no request — spec 736 §B (issue #389), on a real database. */
let refs: CorrectionRefs
beforeEach(async () => {
  pinMoscowDay('2026-06-10')
  refs = await freshLedger()
}, 30_000)
afterAll(async () => {
  vi.useRealTimers()
  await closePlatformDb()
})

const expense = (patch: Partial<EnterOperationInput> = {}): EnterOperationInput => ({
  kind: 'expense',
  entryKey: randomUUID(),
  occurredOn: '2026-06-01',
  accountId: refs.rub,
  amount: 10_000n,
  currency: 'RUB',
  purposeId: refs.hosting,
  projectId: refs.school,
  counterpartyId: refs.vendor,
  ...patch,
})
const recorded = (outcome: EnterOperationOutcome) => {
  if (outcome.status !== 'recorded') throw new Error('nothing was recorded')
  return outcome
}
const counted = async () => {
  const result = await getPlatformDb().execute(sql`
    select (select count(*)::int from core.finance_intake_item) as items,
           (select count(*)::int from core.finance_operation) as operations`)
  return result.rows[0]
}
const totals = async () =>
  (
    await getOperationsRegister(MEMBER, {
      ...DEFAULT_REGISTER_ADDRESS,
      filters: EMPTY_REGISTER_FILTERS,
    })
  ).totals
/** Refused with nothing recorded; the answer says which field. */
const fieldOf = async (input: EnterOperationInput, actor: FinanceActor = BOTH) => {
  const before = await counted()
  const error = await enterOperation(actor, input).then(
    () => null,
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(FinanceRefusal)
  expect((error as Error).message).toMatch(/[а-я]/i)
  expect(await counted()).toEqual(before)
  return (error as FinanceRefusal).field
}

describe('who enters and who posts', () => {
  it('EARS-921: a session without a finance role is refused however it comes', async () => {
    for (const actor of [MEMBER, ADMIN]) {
      await expect(enterOperation(actor, expense())).rejects.toThrow(FinanceAccessRefusal)
      await expect(findSimilarOperations(actor, expense())).rejects.toThrow(FinanceAccessRefusal)
      await expect(listWaitingOperations(actor)).rejects.toThrow(FinanceAccessRefusal)
      await expect(postEnteredOperation(actor, 1)).rejects.toThrow(FinanceAccessRefusal)
    }
    // Filing is finance-entry's (EARS-924), and approving alone does not give it.
    await expect(enterOperation(APPROVER, expense())).rejects.toThrow(FinanceAccessRefusal)
    expect(await counted()).toEqual({ items: 0, operations: 0 })
  })

  it('EARS-922/924: scenario 5: one person with both roles files, approves and posts in one act', async () => {
    await fund(refs)
    const outcome = recorded(
      await enterOperation(
        BOTH,
        expense({ documentIds: [await storedReceipt()], note: 'за июнь' }),
      ),
    )
    expect(outcome).toMatchObject({ waitsFor: [], repeated: false })
    const { item } = outcome
    const [author] = (
      await getPlatformDb().execute(sql`select id from core.member where email = ${BOTH.email}`)
    ).rows as { id: number }[]
    expect(item).toMatchObject({
      source: 'manual',
      status: 'posted',
      createdBy: author.id,
      decidedBy: author.id,
      postedBy: author.id,
      note: 'за июнь',
    })
    const card = await getOperationCard(MEMBER, item.operationId!)
    expect(card).toMatchObject({
      kind: 'expense',
      source: 'manual',
      requestId: null,
      noteHidden: true,
      postedBy: { name: 'Approver Person' },
    })
  })

  it('EARS-924: two people file and post; approving alone does not approve and post in one act', async () => {
    const { item, waitsFor } = recorded(
      await enterOperation(ENTRY, expense({ documentIds: [await storedReceipt()] })),
    )
    expect(item.status).toBe('submitted')
    expect(waitsFor).toEqual(['approval'])
    await expect(postEnteredOperation(ENTRY, item.id)).rejects.toThrow(FinanceAccessRefusal)
    await expect(postEnteredOperation(APPROVER, item.id)).rejects.toThrow('обе роли')
    await transitionIntakeItem(APPROVER, item.id, 'approve')
    expect(await listWaitingOperations(APPROVER)).toMatchObject([{ waitsFor: ['posting'] }])
    expect(await postEnteredOperation(APPROVER, item.id)).toMatchObject({ status: 'posted' })
  })
})

describe('what waits', () => {
  it('EARS-925: scenario 5: without a document it is kept, listed with what it waits for, and is in no total', async () => {
    await fund(refs)
    const before = await totals()
    const { item, waitsFor } = recorded(
      await enterOperation(BOTH, expense({ feeAmount: 50n, feeCurrency: 'RUB', note: 'без чека' })),
    )
    expect(item).toMatchObject({ status: 'submitted', operationId: null })
    expect(waitsFor).toEqual(['document', 'approval'])
    expect(await totals()).toEqual(before)
    await paidRequest(refs, { amount: 1n }, { occurredOn: '2026-06-01', accountId: refs.rub })
    const waiting = {
      itemId: item.id,
      kind: 'expense',
      source: 'manual',
      occurredOn: '2026-06-01',
      account: { id: refs.rub, name: 'Расчётный счёт' },
      counterAccount: null,
      amount: { amount: 10_000n, currency: 'RUB' },
      paid: null,
      fee: { amount: 50n, currency: 'RUB' },
      purpose: { id: refs.hosting, name: 'Хостинг' },
      project: { id: refs.school, name: 'Школа' },
      counterparty: { id: refs.vendor, name: 'Вендор' },
      note: 'без чека',
      filedBy: { name: 'Approver Person' },
      waitsFor: ['document', 'approval'],
    }
    for (const actor of [ENTRY, APPROVER]) {
      expect(await listWaitingOperations(actor)).toMatchObject([waiting])
    }
    await expect(postEnteredOperation(BOTH, item.id)).rejects.toThrow('подтверждающий документ')
    await attachFinanceDocument(ENTRY, { documentId: await storedReceipt(), intakeItemId: item.id })
    expect(await listWaitingOperations(ENTRY)).toMatchObject([{ waitsFor: ['approval'] }])
    expect(await postEnteredOperation(BOTH, item.id)).toMatchObject({
      status: 'posted',
      decidedBy: item.createdBy,
      postedBy: item.createdBy,
    })
    expect(await listWaitingOperations(ENTRY)).toEqual([])
  })

  it('EARS-506/925: who posts sees the documents of an item another person filed, before the act', async () => {
    const receipt = await storedReceipt()
    const { item } = recorded(await enterOperation(ENTRY, expense({ documentIds: [receipt] })))
    const bare = recorded(await enterOperation(ENTRY, expense({ amount: 20_000n }))).item
    const documentsFor = async (actor: FinanceActor) =>
      Object.fromEntries(
        (await listWaitingOperations(actor)).map(({ itemId, documents }) => [
          itemId,
          documents.map(({ id, kind }) => ({ id, kind })),
        ]),
      )
    const [file] = await listFinanceDocuments(ENTRY, { intakeItemId: item.id })
    for (const actor of [APPROVER, ENTRY]) {
      expect(await documentsFor(actor)).toEqual({
        [item.id]: [{ id: receipt, kind: file!.kind }],
        [bare.id]: [],
      })
    }
    const second = await storedReceipt()
    await attachFinanceDocument(ENTRY, { documentId: second, intakeItemId: item.id })
    expect((await documentsFor(APPROVER))[item.id]!.map(({ id }) => id)).toEqual([receipt, second])
    // The content stays with those the card admits (EARS-523).
    await expect(readFinanceDocument(MEMBER, receipt)).rejects.toThrow(FinanceAccessRefusal)
    await expect(listFinanceDocuments(MEMBER, { intakeItemId: item.id })).rejects.toThrow(
      FinanceAccessRefusal,
    )
  })

  it('EARS-925: approved and not posted, it is in no total, spending or balance, and in «одобрено к оплате»', async () => {
    await fund(refs)
    const read = async () => {
      const dashboard = (await getBudgetDashboard(MEMBER, { period: 'all', currency: 'RUB' }))!
      const { committed } = dashboard.runway
      return {
        committed: committed.status === 'known' ? committed.amount : null,
        rest: [await totals(), await accountBalances(), dashboard.glass.spent, dashboard.months],
      }
    }
    const before = await read()
    const { item } = recorded(await enterOperation(ENTRY, expense()))
    expect(await read()).toEqual(before)
    await transitionIntakeItem(APPROVER, item.id, 'approve')
    const after = await read()
    expect(after.rest).toEqual(before.rest)
    expect(after.committed! - before.committed!).toBe(10_000n)
  })

  it('EARS-924/925: each item says what this reader may do with it, and the acts agree', async () => {
    await fund(refs)
    const bare = recorded(await enterOperation(ENTRY, expense())).item.id
    const documented = recorded(
      await enterOperation(
        ENTRY,
        expense({ amount: 20_000n, documentIds: [await storedReceipt()] }),
      ),
    ).item.id
    const actsFor = async (actor: FinanceActor) =>
      Object.fromEntries(
        (await listWaitingOperations(actor)).map(({ itemId, acts }) => [itemId, acts]),
      )
    const none = { attach: false, approve: false, post: false, refuse: false }
    expect(await actsFor(ENTRY)).toEqual({
      [bare]: { ...none, attach: true },
      [documented]: { ...none, attach: true },
    })
    // One role alone: first the approval, then the posting, and no document of its own.
    expect(await actsFor(APPROVER)).toEqual({
      [bare]: { ...none, approve: true, refuse: true },
      [documented]: { ...none, approve: true, refuse: true },
    })
    expect(await actsFor(BOTH)).toEqual({
      [bare]: { ...none, attach: true, refuse: true },
      [documented]: { ...none, attach: true, post: true, refuse: true },
    })
    await transitionIntakeItem(APPROVER, documented, 'approve')
    await transitionIntakeItem(APPROVER, bare, 'approve')
    expect(await actsFor(APPROVER)).toEqual({
      [bare]: { ...none, refuse: true },
      [documented]: { ...none, post: true, refuse: true },
    })
    expect((await postEnteredOperation(APPROVER, documented)).status).toBe('posted')
    await transitionIntakeItem(APPROVER, bare, 'refuse', { reason: 'введена дважды' })
    expect(await actsFor(BOTH)).toEqual({})
  })

  it('EARS-921/925: what the register offers follows the roles', () => {
    expect(financeOperationRights(MEMBER)).toEqual({
      enter: false,
      post: false,
      waiting: false,
      accounts: false,
    })
    expect(financeOperationRights(ENTRY)).toEqual({
      enter: true,
      post: false,
      waiting: true,
      accounts: true,
    })
    expect(financeOperationRights(APPROVER)).toEqual({
      enter: false,
      post: true,
      waiting: true,
      accounts: false,
    })
    expect(financeOperationRights(ADMIN)).toMatchObject({ enter: false, post: false })
  })

  it('EARS-927: the same key records nothing the second time, a double click included', async () => {
    const input = expense({ documentIds: [await storedReceipt()] })
    const [one, two] = await Promise.all([
      enterOperation(BOTH, input),
      enterOperation(BOTH, input),
    ]).then((outcomes) => outcomes.map(recorded))
    expect(one.item.id).toBe(two.item.id)
    expect([one.repeated, two.repeated].sort()).toEqual([false, true])
    expect(await counted()).toEqual({ items: 1, operations: 1 })
    // Even with other values: the form that was opened has done its work.
    const again = recorded(await enterOperation(BOTH, { ...input, amount: 1n }))
    expect(again).toMatchObject({ repeated: true, waitsFor: [], item: { status: 'posted' } })
    expect(again.item.amount).toBe(10_000n)
    expect(await fieldOf(expense({ entryKey: ' ' }))).toBe('entryKey')
  })
})

describe('the same key with something changed', () => {
  it('EARS-927/931: says whether what came now is what was recorded', async () => {
    await fund(refs)
    const receipt = await storedReceipt()
    const first = expense({ documentIds: [receipt], note: 'за июнь' })
    const made = recorded(await enterOperation(BOTH, first))
    expect(made).toMatchObject({ repeated: false, changed: false })
    const again = async (patch: Partial<EnterOperationInput>) =>
      recorded(await enterOperation(BOTH, { ...first, ...patch }))
    expect(await again({})).toMatchObject({ repeated: true, changed: false })
    expect(await again({ note: ' за июнь ' })).toMatchObject({ changed: false })
    for (const patch of [
      { amount: 20_000n },
      { occurredOn: '2026-06-02' },
      { projectId: refs.fund },
      { feeAmount: 100n, feeCurrency: 'RUB' },
      { note: null },
      { documentIds: [] },
      { documentIds: [receipt, await storedReceipt()] },
      // The form sends no link; the entry through the agent does (#815).
      { sourceRef: 'https://chat.example/1' },
      { sourceRef: 'https://chat.example/2 ' },
    ]) {
      expect(await again(patch)).toMatchObject({
        repeated: true,
        changed: true,
        item: { id: made.item.id, amount: 10_000n },
      })
    }
    // Compared as it is stored: trimmed, and an empty one as none.
    expect(await again({ sourceRef: '  ' })).toMatchObject({ changed: false })
    const linked = expense({ amount: 30_000n, sourceRef: ' https://chat.example/3 ' })
    recorded(await enterOperation(ENTRY, linked))
    expect(recorded(await enterOperation(ENTRY, linked))).toMatchObject({ changed: false })
    const moved = expense({ kind: 'transfer', counterAccountId: refs.reserve })
    const { kind, entryKey, occurredOn, accountId, counterAccountId, amount, currency } = moved
    const transfer = { kind, entryKey, occurredOn, accountId, counterAccountId, amount, currency }
    recorded(await enterOperation(BOTH, transfer))
    // Booked on the fund, which the form does not ask for: no change of the person's.
    expect(recorded(await enterOperation(BOTH, transfer))).toMatchObject({
      repeated: true,
      changed: false,
    })
  })
})

describe('the same key after the record was closed', () => {
  it('EARS-927: the answer carries what the record is by now', async () => {
    const input = expense()
    const { item } = recorded(await enterOperation(ENTRY, input))
    await transitionIntakeItem(APPROVER, item.id, 'refuse', { reason: 'введена дважды' })
    expect(recorded(await enterOperation(ENTRY, input))).toMatchObject({
      repeated: true,
      changed: false,
      waitsFor: [],
      item: { id: item.id, status: 'refused', operationId: null },
    })
    const anew = recorded(await enterOperation(ENTRY, { ...input, entryKey: randomUUID() }))
    expect(anew).toMatchObject({ repeated: false, item: { status: 'submitted' } })
  })

  it('EARS-927/944: posted and reversed since, it is told from a refused one and is entered anew', async () => {
    await fund(refs)
    const input = expense({ documentIds: [await storedReceipt()] })
    const { item } = recorded(await enterOperation(BOTH, input))
    await reverseOperation(BOTH, item.operationId!, { reason: 'не было' })
    expect(recorded(await enterOperation(BOTH, input))).toMatchObject({
      repeated: true,
      item: { id: item.id, status: 'refused', closedByReversal: true },
    })
    const anew = recorded(await enterOperation(BOTH, { ...input, entryKey: randomUUID() }))
    expect(anew).toMatchObject({ repeated: false, item: { status: 'posted' } })
    expect(anew.item.id).not.toBe(item.id)
  })
})

describe('an operation that looks like the same one', () => {
  const similar = async (patch: Partial<EnterOperationInput>) => {
    const before = await counted()
    const outcome = await enterOperation(BOTH, expense(patch))
    if (outcome.status !== 'similar') return []
    expect(await counted()).toEqual(before)
    return outcome.similar.map(({ itemId }) => itemId)
  }

  it('EARS-928: within three days it is shown and asked about, and never refused', async () => {
    const { item, operation } = await spend(refs, '2026-06-01', 10_000n)
    for (const occurredOn of ['2026-05-29', '2026-06-01', '2026-06-04']) {
      expect(await similar({ occurredOn }), occurredOn).toEqual([item])
    }
    expect(
      await findSimilarOperations(ENTRY, { ...expense(), entryKey: undefined } as never),
    ).toMatchObject([
      { itemId: item, operationId: operation, source: 'manual', counterparty: 'Вендор' },
    ])
    recorded(await enterOperation(BOTH, expense({ confirmSimilar: true })))
  })

  it('EARS-928: another kind, account, currency, amount or week is not similar, nor a cancelled one', async () => {
    const { operation } = await spend(refs, '2026-06-01', 10_000n)
    for (const patch of [
      { occurredOn: '2026-05-28' },
      { occurredOn: '2026-06-05' },
      { accountId: refs.reserve },
      { amount: 10_001n },
      { accountId: refs.usd, currency: 'USD' },
    ]) {
      recorded(await enterOperation(BOTH, expense(patch)))
    }
    await reverseAsBefore736(operation)
    recorded(await enterOperation(BOTH, expense()))
  })

  it('EARS-928: what waits and what a request has paid count too, by the sum the account was charged', async () => {
    const waiting = recorded(await enterOperation(ENTRY, expense()))
    expect(await similar({})).toEqual([waiting.item.id])
    const request = await paidRequest(
      refs,
      { amount: 1_000n, currency: 'USD' },
      { occurredOn: '2026-05-20', accountId: refs.rub, paidAmount: 92_000n, paidCurrency: 'RUB' },
    )
    expect(await similar({ occurredOn: '2026-05-21', amount: 92_000n })).toEqual([request.item])
  })
})

describe('an operation recorded without an item', () => {
  it('EARS-928: it is found as well, by its kind, account and sum without the fee', async () => {
    const spent = await systemAccount(ADMIN, 'expense', 'RUB')
    const { id } = await recordOperation(APPROVER, {
      occurredOn: '2026-06-01',
      source: 'manual',
      postings: [
        { accountId: spent.id, amount: 10_000n, currency: 'RUB', projectId: refs.fund },
        { accountId: refs.rub, amount: -10_000n, currency: 'RUB' },
      ],
    })
    const exchanged = await recordConversion(APPROVER, {
      occurredOn: '2026-06-01',
      sourceAccountId: refs.rub,
      targetAccountId: refs.usd,
      steps: [
        {
          fromCurrency: 'RUB',
          toCurrency: 'USD',
          fromAmount: 9_000n,
          toAmount: 100n,
          rate: '0.0111',
          fee: { amount: 50n, currency: 'RUB' },
        },
      ],
    })
    const found = async (input: Partial<EnterOperationInput>) =>
      (await findSimilarOperations(ENTRY, expense(input))).map(({ itemId, operationId }) => [
        itemId,
        operationId,
      ])
    expect(await found({})).toEqual([[null, id]])
    expect(await enterOperation(BOTH, expense())).toMatchObject({
      status: 'similar',
      similar: [{ itemId: null, operationId: id, amount: 10_000n, currency: 'RUB' }],
    })
    const conversion = {
      kind: 'conversion' as const,
      purposeId: null,
      projectId: null,
      counterpartyId: null,
      counterAccountId: refs.usd,
      amount: 9_000n,
      paidAmount: 100n,
      paidCurrency: 'USD',
    }
    expect(await found(conversion)).toEqual([[null, exchanged.id]])
    for (const other of [
      { amount: 9_000n },
      { occurredOn: '2026-06-05' },
      { accountId: refs.reserve },
      { ...conversion, amount: 9_050n },
    ]) {
      expect(await found(other)).toEqual([])
    }
    await reverseOperation(APPROVER, id, MISTAKE)
    expect(await found({})).toEqual([])
  })
})

describe('the kinds', () => {
  it('EARS-922/926: scenario 6: income, transfer, conversion and contribution, with what the kind needs', async () => {
    const income = await enter({
      kind: 'income',
      occurredOn: '2026-06-01',
      accountId: refs.rub,
      amount: 40_000n,
      currency: 'RUB',
      projectId: refs.school,
    })
    const transfer = await enter({
      kind: 'transfer',
      occurredOn: '2026-06-01',
      accountId: refs.rub,
      counterAccountId: refs.reserve,
      amount: 5_000n,
      currency: 'RUB',
      feeAmount: 100n,
      feeCurrency: 'RUB',
    })
    const conversion = await exchange(refs, '2026-06-01', [9_000n, 'RUB'], 100n)
    const contribution = await fund(refs, '2026-06-01', 1_000n)
    const card = async ({ operation }: { operation: number }) =>
      (await getOperationCard(MEMBER, operation))!
    expect(await card(income)).toMatchObject({ kind: 'income', article: null, purpose: null })
    const { panel } = await getOperationsRegister(MEMBER, {
      ...DEFAULT_REGISTER_ADDRESS,
      filters: EMPTY_REGISTER_FILTERS,
    })
    expect(panel.income.operations).toBe(1)
    // The fee of a transfer is the fund's: the form asks for no project.
    expect(await card(transfer)).toMatchObject({ kind: 'transfer', project: { id: refs.fund } })
    const exchanged = await card(conversion)
    expect(exchanged.kind).toBe('conversion')
    expect(exchanged.steps).toHaveLength(1)
    expect(await card(contribution)).toMatchObject({
      kind: 'contribution',
      project: { id: refs.fund },
      contributor: { id: refs.memberId },
    })
  })

  it('EARS-922/926: a field the kind does not have is refused by name', async () => {
    const income: EnterOperationInput = { ...expense(), kind: 'income', purposeId: null }
    expect(await fieldOf({ ...income, purposeId: refs.hosting })).toBe('purposeId')
    expect(await fieldOf({ ...income, paidAmount: 1n })).toBe('paidAmount')
    const transfer: EnterOperationInput = {
      kind: 'transfer',
      entryKey: randomUUID(),
      occurredOn: '2026-06-01',
      accountId: refs.rub,
      counterAccountId: refs.reserve,
      amount: 1n,
      currency: 'RUB',
    }
    expect(await fieldOf({ ...transfer, projectId: refs.school })).toBe('projectId')
    expect(await fieldOf({ ...transfer, counterAccountId: refs.rub })).toBe('counterAccountId')
    expect(await fieldOf({ ...transfer, counterAccountId: refs.usd })).toBe('counterAccountId')
    expect(await fieldOf({ ...transfer, kind: 'conversion' })).toBe('paidAmount')
    const given = { ...transfer, kind: 'contribution' as const, counterAccountId: null }
    expect(await fieldOf(given)).toBe('memberId')
    expect(await fieldOf({ ...given, memberId: 9_999 })).toBe('memberId')
  })

  it('EARS-922: the fee of an income is less than its amount', async () => {
    const income: EnterOperationInput = {
      kind: 'income',
      entryKey: randomUUID(),
      occurredOn: '2026-06-01',
      accountId: refs.rub,
      amount: 5_000n,
      currency: 'RUB',
      feeAmount: 5_000n,
      feeCurrency: 'RUB',
      projectId: refs.school,
    }
    await expect(enterOperation(BOTH, income)).rejects.toMatchObject({
      field: 'feeAmount',
      message: expect.stringContaining('Комиссия дохода должна быть меньше его суммы'),
    })
    expect(await enterOperation(BOTH, { ...income, feeAmount: 4_999n })).toMatchObject({
      status: 'recorded',
    })
  })

  it('EARS-959: neither a request’s payment, a reimbursement nor a spend of a member’s own money', async () => {
    expect(await fieldOf({ ...expense(), kind: 'reimbursement' as never })).toBe('kind')
    expect(await fieldOf({ ...expense(), personalFunds: true } as never)).toBe('personalFunds')
    expect(await fieldOf(expense({ accountId: null }))).toBe('accountId')
    const debts = await systemAccount(ADMIN, 'liability', 'RUB')
    expect(
      await fieldOf({
        kind: 'transfer',
        entryKey: randomUUID(),
        occurredOn: '2026-06-01',
        accountId: refs.rub,
        counterAccountId: debts.id,
        amount: 1n,
        currency: 'RUB',
      }),
    ).toBe('counterAccountId')
    const request = await paidRequest(
      refs,
      { amount: 1_000n },
      { occurredOn: '2026-06-01', accountId: refs.rub },
    )
    await expect(postEnteredOperation(BOTH, request.item)).rejects.toThrow('странице заявок')
  })
})

describe('a refusal names its field', () => {
  it('EARS-922: every missing, wrong or archived value, with nothing recorded', async () => {
    await retireReferenceRow(ADMIN, 'purpose', refs.banner)
    await retireReferenceRow(ADMIN, 'project', refs.media)
    await retireReferenceRow(ADMIN, 'account', refs.reserve)
    const cases: [Partial<EnterOperationInput> & Record<string, unknown>, string][] = [
      [{ occurredOn: undefined }, 'occurredOn'],
      [{ occurredOn: '2026-02-30' }, 'occurredOn'],
      [{ occurredOn: '01.06.2026' }, 'occurredOn'],
      [{ amount: undefined }, 'amount'],
      [{ amount: 0n }, 'amount'],
      [{ amount: 100 as never }, 'amount'],
      [{ currency: undefined }, 'currency'],
      [{ currency: 'XXX' }, 'currency'],
      [{ currency: 'USD' }, 'paidAmount'],
      [{ currency: 'USD', paidAmount: 5n }, 'paidCurrency'],
      [{ currency: 'USD', paidAmount: 5n, paidCurrency: 'THB' }, 'paidCurrency'],
      [{ paidAmount: 5n, paidCurrency: 'RUB' }, 'paidAmount'],
      [{ feeAmount: 5n }, 'feeCurrency'],
      [{ feeAmount: -5n, feeCurrency: 'RUB' }, 'feeAmount'],
      [{ feeAmount: 5n, feeCurrency: 'USD' }, 'feeCurrency'],
      [{ accountId: 9_999 }, 'accountId'],
      [{ accountId: refs.reserve }, 'accountId'],
      [{ purposeId: undefined }, 'purposeId'],
      [{ purposeId: refs.banner }, 'purposeId'],
      [{ productId: refs.lesson }, 'productId'],
      [{ purposeId: refs.course, productId: refs.lesson, projectId: refs.fund }, 'productId'],
      [{ projectId: undefined }, 'projectId'],
      [{ projectId: refs.media }, 'projectId'],
      [{ counterpartyId: 9_999 }, 'counterpartyId'],
      [{ documentIds: [9_999] }, 'documentIds'],
      [{ article: 5 }, 'article'],
    ]
    for (const [patch, field] of cases) {
      const said = Object.entries(patch).map(([key, value]) => `${key}=${String(value)}`)
      expect(await fieldOf(expense(patch)), said.join(' ')).toBe(field)
    }
    const link = { sourceRef: 'https://chat/7' }
    recorded(await enterOperation(ENTRY, expense(link)))
    expect(await fieldOf(expense({ ...link, amount: 1n }))).toBe('sourceRef')
  })
})

describe('an earlier foreign payment', () => {
  it('EARS-930: a new one dated before a standing one of its pair is refused, before it is even filed', async () => {
    await fund(refs)
    const later = await bill(refs, '2026-05-20', 1_000n, 90_000n)
    const early = expense({
      occurredOn: '2026-05-19',
      amount: 1_000n,
      currency: 'USD',
      paidAmount: 89_000n,
      paidCurrency: 'RUB',
      documentIds: [await storedReceipt()],
    })
    expect(await fieldOf(early)).toBe('occurredOn')
    expect(await fieldOf(early, ENTRY)).toBe('occurredOn')
    await expect(enterOperation(BOTH, early)).rejects.toThrow('2026-05-20')
    // The same day is fine, and so is any day once the later one is fully reversed.
    await bill(refs, '2026-05-20', 1_000n, 91_000n)
    const { rows } = await getOperationsRegister(MEMBER, {
      ...DEFAULT_REGISTER_ADDRESS,
      filters: EMPTY_REGISTER_FILTERS,
    })
    for (const row of rows.filter(({ occurredOn }) => occurredOn === '2026-05-20')) {
      if (row.operationId === later.operation) {
        await reverseAsBefore736(row.operationId, { occurredOn: '2026-06-01' })
      } else await reverseOperation(APPROVER, row.operationId, MISTAKE)
    }
    recorded(await enterOperation(BOTH, early))
  })
})

describe('filling from the last operation with a payee', () => {
  it('EARS-932: answers with the latest one in force of that kind, and with nothing archived', async () => {
    await fund(refs)
    const ask = (kind: 'expense' | 'income' = 'expense') =>
      lastOperationWith(ENTRY, { kind, counterpartyId: refs.vendor })
    expect(await ask()).toBeNull()
    const old = await spend(refs, '2026-05-02', 1_000n)
    const later = await spend(refs, '2026-05-20', 2_000n, {
      purposeId: refs.course,
      productId: refs.lesson,
    })
    expect(await ask()).toEqual({
      operationId: later.operation,
      occurredOn: '2026-05-20',
      values: {
        accountId: refs.rub,
        purposeId: refs.course,
        projectId: refs.school,
        productId: refs.lesson,
      },
    })
    expect(await ask('income')).toBeNull()
    // One dated ahead has not happened yet: nothing is taken from it.
    await spend(refs, '2026-06-20', 3_000n, { purposeId: refs.hosting })
    expect(await ask()).toMatchObject({ operationId: later.operation })
    await reverseOperation(APPROVER, later.operation, MISTAKE)
    expect(await ask()).toMatchObject({ operationId: old.operation })
    await retireReferenceRow(ADMIN, 'purpose', refs.hosting)
    expect((await ask())!.values).toMatchObject({ purposeId: null, projectId: refs.school })
    await expect(
      lastOperationWith(MEMBER, { kind: 'expense', counterpartyId: refs.vendor }),
    ).rejects.toThrow(FinanceAccessRefusal)
  })
})
