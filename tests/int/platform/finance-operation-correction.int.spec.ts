// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  accountBalances,
  closeReversedOperation,
  correctOperation,
  createAccount,
  createCurrency,
  createIntakeItem,
  deleteFinanceDocument,
  detachFinanceDocument,
  FinanceAccessRefusal,
  FinanceLedgerCheckRefusal,
  FinanceRefusal,
  getBudgetDashboard,
  getIntakeItem,
  getOperationCard,
  getOperationsRegister,
  getOperationToCorrect,
  listFinanceDocuments,
  recordConversion,
  restoreAccount,
  retireReferenceRow,
  reverseOperation,
  setFinanceDocumentKind,
  updatePurpose,
  type FinanceActor,
  type OperationChanges,
} from '@/lib/finance'
import { DEFAULT_REGISTER_ADDRESS, EMPTY_REGISTER_FILTERS } from '@/lib/finance/register/address'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import {
  approved,
  bill,
  correct,
  enter,
  everyFigure,
  exchange,
  freshLedger,
  fund,
  posted,
  reconstructedDebt,
  reconstructedRepayment,
  spend,
  storage,
  type CorrectionRefs,
} from './finance-correction-fixture'
import {
  ADMIN,
  APPROVER,
  ENTRY,
  fixtureWrite,
  MEMBER,
  MISTAKE,
  reverseAsBefore736,
} from './finance-helpers'
import { paidRequest, pinMoscowDay, reimburse } from './finance-register-fixture'

/**
 * Correcting and cancelling an operation — spec 736 §C and «Boundary», «Required proof»
 * (issue #389), against a real database.
 */
let refs: CorrectionRefs
beforeEach(async () => {
  pinMoscowDay('2026-06-10')
  refs = await freshLedger()
}, 30_000)
afterAll(async () => {
  vi.useRealTimers()
  await closePlatformDb()
})

const rowsOf = async (query: ReturnType<typeof sql>) =>
  (await getPlatformDb().execute(query)).rows as Record<string, unknown>[]

/** The recorded facts themselves, byte for byte. */
const facts = async () => ({
  operations: await rowsOf(sql`select * from core.finance_operation order by id`),
  postings: await rowsOf(sql`select * from core.finance_posting order by id`),
  steps: await rowsOf(sql`select * from core.finance_conversion_step order by id`),
  items: await rowsOf(sql`select * from core.finance_intake_item order by id`),
  produced: await rowsOf(sql`select * from core.finance_intake_operation order by id`),
})

/** The act is refused, and the ledger is what it was. */
async function refused(act: () => Promise<unknown>): Promise<FinanceRefusal> {
  const before = await facts()
  const error = await act().then(
    () => null,
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(FinanceRefusal)
  expect(await facts()).toEqual(before)
  return error as FinanceRefusal
}
const breachOf = async (act: () => Promise<unknown>) => {
  const error = await refused(act)
  expect(error).toBeInstanceOf(FinanceLedgerCheckRefusal)
  const { breach } = error as FinanceLedgerCheckRefusal
  // It names no operation but the one of the breach: no order of steps is worked out.
  if (!(breach.line === 'cost' && breach.cause === 'own')) {
    const one = breach.line === 'archived-accounts' ? null : breach.operationId
    const item = breach.line === 'debts' && one === null ? breach.itemId : null
    const named = one ?? item
    expect(error.message.match(/#\d+/g) ?? []).toEqual(named === null ? [] : [`#${named}`])
  }
  return { ...breach, message: error.message }
}
/** The rule for an exchange result that would change, and what cannot be undone. */
const PAIR =
  'Чтобы исправить эту, пришлось бы сторнировать ту и все более поздние операции этой пары, ' +
  'начиная с последней, и потом ввести их заново. Сторно не отменить'
const OF_REQUEST =
  'Это оплата заявки или возврат сотруднику: такую операцию пока нельзя ни исправить, ни сторнировать'

const cancel = (operation: number) => reverseOperation(APPROVER, operation, MISTAKE)

const register = async (filters = {}) =>
  getOperationsRegister(MEMBER, {
    ...DEFAULT_REGISTER_ADDRESS,
    group: 'month',
    size: 200,
    filters: { ...EMPTY_REGISTER_FILTERS, ...filters },
  })
const spentOf = async (month: string) => {
  const { groups } = await register()
  const dashboard = await getBudgetDashboard(MEMBER, { period: 'all', currency: 'RUB' })
  return {
    register: groups.find(({ key }) => key === month)?.expenses,
    dashboard: dashboard?.months.find((one) => one.month === month)?.gross,
  }
}
const known = (amount: bigint) => expect.objectContaining({ status: 'known', amount })
const both = (amount: bigint) => ({ register: known(amount), dashboard: known(amount) })
const valueOf = async (operation: number) =>
  (await register()).rows.find(({ operationId }) => operationId === operation)?.value
const balance = async (id: number) =>
  (await accountBalances()).find(({ accountId }) => accountId === id)?.balance

/** The recorded exchange result: a gain is positive. */
const resultOf = async (operation: number) => {
  const [row] = await rowsOf(sql`
    select coalesce(-sum(p.amount), 0)::text as result from core.finance_posting p
      join core.finance_account a on a.id = p.account_id and a.kind = 'fx_result'
     where p.operation_id = ${operation}`)
  return BigInt(String(row.result))
}

describe('the acts an operation offers', () => {
  const actsOn = async (operation: number, actor: FinanceActor = APPROVER) =>
    (await getOperationCard(actor, operation))!.acts
  const none = { correct: false, cancel: false, close: false, unavailable: null }

  it('EARS-941: one in force offers both to a holder of finance-approve and nothing to anyone else', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    expect(await actsOn(operation)).toEqual({ ...none, correct: true, cancel: true })
    expect(await actsOn(operation, ENTRY)).toEqual(none)
    expect(await actsOn(operation, MEMBER)).toEqual(none)
    for (const actor of [ENTRY, MEMBER, ADMIN]) {
      await expect(reverseOperation(actor, operation, MISTAKE)).rejects.toThrow(
        FinanceAccessRefusal,
      )
      await expect(
        correctOperation(actor, operation, { ...MISTAKE, changes: { amount: 1n } }),
      ).rejects.toThrow(FinanceAccessRefusal)
    }
  })

  it('EARS-941: a reversal and an operation that has one offer neither; the replacement offers both', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    const { reversalId, replacementId } = await correct(operation, { amount: 900n })
    expect(await actsOn(operation)).toEqual(none)
    expect(await actsOn(reversalId)).toEqual(none)
    expect(await actsOn(replacementId)).toEqual({ ...none, correct: true, cancel: true })
    const again = await correct(replacementId, { amount: 800n })
    expect(await balance(refs.rub)).toBe(-800n)
    await cancel(again.replacementId)
    expect(await balance(refs.rub)).toBe(0n)
  })

  it('EARS-941: both acts ask for a reason and name the field', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    for (const reason of ['', '   ', undefined as unknown as string]) {
      expect(await refused(() => reverseOperation(APPROVER, operation, { reason }))).toMatchObject({
        field: 'reason',
      })
      expect(
        await refused(() =>
          correctOperation(APPROVER, operation, { reason, changes: { amount: 1n } }),
        ),
      ).toMatchObject({ field: 'reason' })
    }
  })

  it('EARS-951: the reversal of an operation that came from an item is not reversed, nor offered', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    const { reversalId } = await correct(operation, { amount: 900n })
    expect((await refused(() => cancel(reversalId))).message).toContain('EARS-951')
    expect((await refused(() => cancel(operation))).message).toContain('EARS-315')
  })

  it('EARS-944: an operation reversed before this wave offers the closing and nothing else', async () => {
    const { item, operation } = await spend(refs, '2026-03-10', 1_000n)
    await reverseAsBefore736(operation, { occurredOn: '2026-04-01' })
    expect(await actsOn(operation)).toEqual({ ...none, close: true })
    const figures = await everyFigure()
    const closed = await closeReversedOperation(APPROVER, operation, { reason: 'не состоялась' })
    expect(closed).toMatchObject({
      id: item,
      status: 'refused',
      closedByReversal: true,
      operationId: null,
      refusalReason: 'не состоялась',
    })
    expect(await everyFigure()).toEqual(figures)
    expect(await actsOn(operation)).toEqual(none)
    await refused(() => closeReversedOperation(APPROVER, operation, MISTAKE))
    const standing = await spend(refs, '2026-03-10', 1_000n)
    await refused(() => closeReversedOperation(APPROVER, standing.operation, MISTAKE))
  })
})

describe('what a correction leaves behind', () => {
  it('EARS-942/944/947/949: scenario 10: a slip in the amount and a duplicate', async () => {
    await fund(refs)
    const slip = await spend(refs, '2026-03-12', 100_000n)
    const duplicate = await spend(refs, '2026-03-20', 5_000n, { sourceRef: 'https://chat/1' })
    await spend(refs, '2026-06-02', 7_000n)
    expect(await spentOf('2026-03')).toEqual(both(105_000n))
    const june = await spentOf('2026-06')
    const before = (await balance(refs.rub))!

    const { reversalId, replacementId, item } = await correct(
      slip.operation,
      { amount: 10_000n, occurredOn: '2026-03-05' },
      'лишний ноль',
    )
    expect(item).toMatchObject({
      id: slip.item,
      status: 'posted',
      operationId: replacementId,
      amount: 10_000n,
      occurredOn: '2026-03-05',
    })
    expect(await spentOf('2026-03')).toEqual(both(15_000n))
    expect(await spentOf('2026-06')).toEqual(june)
    expect((await balance(refs.rub))! - before).toBe(90_000n)
    const { rows } = await register({ from: '2026-03-01', to: '2026-03-31' })
    const linked = rows.filter(({ operationId }) =>
      [slip.operation, reversalId, replacementId].includes(operationId),
    )
    expect(linked.map(({ operationId, reversed }) => [operationId, reversed]).sort()).toEqual([
      [slip.operation, true],
      [reversalId, true],
      [replacementId, false],
    ])

    await reverseOperation(APPROVER, duplicate.operation, { reason: 'внесена дважды' })
    expect(await spentOf('2026-03')).toEqual(both(10_000n))
    expect(await spentOf('2026-06')).toEqual(june)
    expect(await getIntakeItem(ENTRY, duplicate.item)).toMatchObject({
      status: 'refused',
      closedByReversal: true,
      refusalReason: 'внесена дважды',
    })
    const card = await getOperationCard(MEMBER, duplicate.operation)
    expect(card!.closed).toMatchObject({
      reason: 'внесена дважды',
      by: { name: 'Approver Person' },
    })
    // The link is free again, so a mistaken cancellation is put right by a new entry.
    await spend(refs, '2026-03-20', 5_000n, { sourceRef: 'https://chat/1' })
    expect(await spentOf('2026-03')).toEqual(both(15_000n))
  })

  it('EARS-949: every card of the chain links to the others, and the replaced one keeps its own facts', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n, {
      feeAmount: 50n,
      feeCurrency: 'RUB',
    })
    const first = await correct(
      operation,
      {
        counterpartyId: refs.agency,
        purposeId: refs.banner,
        projectId: refs.media,
        feeAmount: 70n,
      },
      'не тот поставщик',
    )
    const second = await correct(first.replacementId, { occurredOn: '2026-03-11' }, 'не тот день')

    const old = (await getOperationCard(MEMBER, operation))!
    expect(old).toMatchObject({
      counterparty: { name: 'Вендор' },
      purpose: { name: 'Хостинг' },
      article: { name: 'Сервисы' },
      project: { name: 'Школа' },
      fee: { amount: 50n },
      reversed: true,
      reversedBy: first.reversalId,
      replacedBy: first.replacementId,
    })
    const current = (await getOperationCard(MEMBER, second.replacementId))!
    expect(current).toMatchObject({
      counterparty: { name: 'Агентство' },
      article: { name: 'Реклама' },
      fee: { amount: 70n },
      reversed: false,
      replaces: first.replacementId,
    })
    expect(old.history).toEqual(current.history)
    expect(
      old.history.map(({ operationId, reverses, replaces, replacedBy, reason }) => ({
        operationId,
        reverses,
        replaces,
        replacedBy,
        reason,
      })),
    ).toEqual([
      {
        operationId: operation,
        reverses: null,
        replaces: null,
        replacedBy: first.replacementId,
        reason: null,
      },
      {
        operationId: first.reversalId,
        reverses: operation,
        replaces: null,
        replacedBy: null,
        reason: 'не тот поставщик',
      },
      {
        operationId: first.replacementId,
        reverses: null,
        replaces: operation,
        replacedBy: second.replacementId,
        reason: 'не тот поставщик',
      },
      {
        operationId: second.reversalId,
        reverses: first.replacementId,
        replaces: null,
        replacedBy: null,
        reason: 'не тот день',
      },
      {
        operationId: second.replacementId,
        reverses: null,
        replaces: first.replacementId,
        replacedBy: null,
        reason: 'не тот день',
      },
    ])
    for (const link of old.history) {
      expect(link.author).toMatchObject({ name: 'Approver Person' })
      expect(link.recordedAt.getTime()).toBeGreaterThan(0)
    }
    const { rows } = await register({ counterparty: refs.vendor })
    expect(rows.map(({ operationId }) => operationId).sort()).toEqual(
      [operation, first.reversalId].sort(),
    )
  })

  it('EARS-945/946: the form opens with what the operation was posted with, for each kind', async () => {
    await fund(refs)
    const paid = {
      kind: 'expense' as const,
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      amount: 1_500n,
      currency: 'USD',
      paidAmount: 140_000n,
      paidCurrency: 'RUB',
      feeAmount: 300n,
      feeCurrency: 'RUB',
      purposeId: refs.course,
      projectId: refs.school,
      productId: refs.lesson,
      counterpartyId: refs.vendor,
    }
    const { operation, item } = await enter(paid)
    const { kind, ...values } = paid
    expect(await getOperationToCorrect(APPROVER, operation)).toMatchObject({
      values,
      item: { id: item, kind, source: 'manual', personalFunds: false },
    })
    const moved = {
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      counterAccountId: refs.reserve,
      amount: 5_000n,
      currency: 'RUB',
      feeAmount: 100n,
      feeCurrency: 'RUB',
    }
    const transfer = await enter({ kind: 'transfer', ...moved })
    expect((await getOperationToCorrect(APPROVER, transfer.operation)).values).toMatchObject(moved)
    await expect(getOperationToCorrect(ENTRY, operation)).rejects.toThrow(FinanceAccessRefusal)
    await cancel(operation)
    await expect(getOperationToCorrect(APPROVER, operation)).rejects.toThrow('уже сторнирована')
  })

  it('EARS-945/952: what is not the act’s to change is refused by its name', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    for (const field of [
      'kind',
      'source',
      'sourceRef',
      'personalFunds',
      'createdBy',
      'split',
      'workPeriod',
      'hours',
    ]) {
      const changes = { [field]: 'x' } as OperationChanges
      expect(await refused(() => correct(operation, changes))).toMatchObject({ field })
    }
    // Of a purchase nobody asks which member; of an income, which purpose.
    expect(await refused(() => correct(operation, { memberId: refs.memberId }))).toMatchObject({
      field: 'memberId',
    })
    const debt = await reconstructedDebt(refs, '2026-03-10', 1_000n)
    expect(await refused(() => correct(debt.operation, { accountId: refs.rub }))).toMatchObject({
      field: 'accountId',
    })
    expect((await refused(() => correct(operation, { amount: 1_000n }))).message).toContain(
      'Ничего не изменено',
    )
    expect(await refused(() => correct(operation, { amount: 0n }))).toMatchObject({
      field: 'amount',
    })
    expect(await refused(() => correct(operation, { occurredOn: '2026-02-30' }))).toMatchObject({
      field: 'occurredOn',
    })
  })

  it('EARS-922/945: the fee of an income stays below its amount, whichever of the two is corrected', async () => {
    const income = await enter({
      kind: 'income',
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      amount: 5_000n,
      currency: 'RUB',
      feeAmount: 200n,
      feeCurrency: 'RUB',
      projectId: refs.school,
    })
    for (const changes of [{ feeAmount: 5_000n }, { amount: 200n }]) {
      const refusal = await refused(() => correct(income.operation, changes))
      expect(refusal).toMatchObject({ field: 'feeAmount' })
      expect(refusal.message).toContain('Комиссия дохода должна быть меньше его суммы')
    }
    await correct(income.operation, { feeAmount: 4_999n })
  })

  it('EARS-922/945: a fee as large as an older income stops no correction that leaves the sums alone', async () => {
    const item = await createIntakeItem(ENTRY, {
      source: 'manual',
      kind: 'income',
      occurredOn: '2026-03-10',
      accountId: refs.rub,
      amount: 5_000n,
      currency: 'RUB',
      feeAmount: 5_000n,
      feeCurrency: 'RUB',
      projectId: refs.school,
    })
    const old = await posted(item.id)
    const { replacementId } = await correct(old.operation, { projectId: refs.fund })
    for (const changes of [{ amount: 4_000n }, { feeAmount: 6_000n }]) {
      expect(await refused(() => correct(replacementId, changes))).toMatchObject({
        field: 'feeAmount',
      })
    }
    await correct(replacementId, { amount: 6_000n })
  })

  it('EARS-945: a new value follows the rules of its directory, an unchanged one is let be', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n, {
      purposeId: refs.course,
      productId: refs.lesson,
    })
    // The product rule of a new purpose (spec 338 EARS-320).
    expect(await refused(() => correct(operation, { purposeId: refs.hosting }))).toMatchObject({
      field: 'productId',
    })
    await retireReferenceRow(ADMIN, 'purpose', refs.banner)
    await retireReferenceRow(ADMIN, 'account', refs.reserve)
    expect(
      await refused(() => correct(operation, { purposeId: refs.banner, productId: null })),
    ).toMatchObject({ field: 'purposeId' })
    expect(await refused(() => correct(operation, { accountId: refs.reserve }))).toMatchObject({
      field: 'accountId',
    })
    // What the operation already had may be in the archive.
    await updatePurpose(ADMIN, refs.course, { productBinding: 'forbidden' })
    await retireReferenceRow(ADMIN, 'purpose', refs.course)
    await retireReferenceRow(ADMIN, 'product', refs.lesson)
    await retireReferenceRow(ADMIN, 'project', refs.school)
    await retireReferenceRow(ADMIN, 'account', refs.rub)
    const { replacementId } = await correct(operation, { counterpartyId: refs.agency })
    expect(await getOperationCard(MEMBER, replacementId)).toMatchObject({
      purpose: { name: 'Курс' },
      product: { name: 'Урок 1' },
      counterparty: { name: 'Агентство' },
    })
  })

  it('EARS-946: what is copied comes from the operation: its article stays though the purpose moved on', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    await updatePurpose(ADMIN, refs.hosting, { categoryId: refs.ads })
    const { replacementId } = await correct(operation, { amount: 900n })
    expect((await getOperationCard(MEMBER, replacementId))!.article).toMatchObject({
      name: 'Сервисы',
    })
    const chosen = await correct(replacementId, { purposeId: refs.banner })
    const back = await correct(chosen.replacementId, { purposeId: refs.hosting })
    expect((await getOperationCard(MEMBER, back.replacementId))!.article).toMatchObject({
      name: 'Реклама',
    })
  })
})

describe('the place of a corrected operation', () => {
  it('EARS-945/946/947: scenario 7: the article of an old foreign payment, with later ones beside it', async () => {
    await fund(refs)
    await exchange(refs, '2026-02-05', [900_000n, 'RUB'], 10_000n)
    const wrong = await bill(refs, '2026-03-12', 1_000n, 90_000n)
    const sameDay = await bill(refs, '2026-03-12', 1_000n, 95_000n)
    const later = await bill(refs, '2026-04-01', 2_000n, 170_000n)
    const sold = await exchange(refs, '2026-05-20', [3_000n, 'USD'], 290_000n)
    const others = [sameDay, later, sold].map(({ operation }) => operation)
    const amounts = (ids: number[]) =>
      rowsOf(sql`
        select p.operation_id, p.account_id, p.amount::text as amount, p.currency, s.rate
          from core.finance_posting p left join core.finance_conversion_step s on s.id = p.conversion_step_id
         where p.operation_id in (${sql.join(
           ids.map((id) => sql`${id}`),
           sql`, `,
         )}) order by p.id`)
    const [recorded, own, results] = [
      await amounts(others),
      await amounts([wrong.operation]),
      await Promise.all(others.map(resultOf)),
    ]
    const before = (await everyFigure()) as Record<string, Record<string, unknown>>
    const values = await Promise.all(others.map(valueOf))

    const { replacementId } = await correct(wrong.operation, { purposeId: refs.banner })

    expect(await amounts(others)).toEqual(recorded)
    expect(await Promise.all(others.map(resultOf))).toEqual(results)
    expect(await Promise.all(others.map(valueOf))).toEqual(values)
    expect((await amounts([replacementId])).map((row) => ({ ...row, operation_id: 0 }))).toEqual(
      own.map((row) => ({ ...row, operation_id: 0 })),
    )
    const after = (await everyFigure()) as Record<string, Record<string, unknown>>
    for (const same of ['balances', 'money', 'moneyInDollars', 'debts']) {
      expect(after[same], same).toEqual(before[same])
    }
    for (const view of ['dashboard', 'dashboardInDollars']) {
      const { breakdown: were, ...rest } = before[view] as { breakdown: Record<string, unknown> }
      const { breakdown: are, ...now } = after[view] as { breakdown: Record<string, unknown> }
      expect(now, view).toEqual(rest)
      expect({ ...are, category: null, project: null, counterparty: null }).toEqual({
        ...were,
        category: null,
        project: null,
        counterparty: null,
      })
    }
    expect((after.byMonth as { totals: unknown }).totals).toEqual(
      (before.byMonth as { totals: unknown }).totals,
    )
    const articles = async () =>
      Object.fromEntries(
        (await register()).panel.articles.map(({ name, expenses }) => [name, expenses]),
      )
    expect(await articles()).toMatchObject({
      Реклама: known(90_000n),
      Сервисы: known(95_000n + 170_000n),
    })
    // The next exchange earns what it would have earned without the correction.
    const next = await exchange(refs, '2026-06-01', [1_000n, 'USD'], 100_000n)
    const corrected = await resultOf(next.operation)

    refs = await freshLedger()
    await fund(refs)
    await exchange(refs, '2026-02-05', [900_000n, 'RUB'], 10_000n)
    await bill(refs, '2026-03-12', 1_000n, 90_000n)
    await bill(refs, '2026-03-12', 1_000n, 95_000n)
    await bill(refs, '2026-04-01', 2_000n, 170_000n)
    await exchange(refs, '2026-05-20', [3_000n, 'USD'], 290_000n)
    const untouched = await exchange(refs, '2026-06-01', [1_000n, 'USD'], 100_000n)
    expect(corrected).toBe(await resultOf(untouched.operation))
    expect(corrected).not.toBe(0n)
  }, 30_000)

  it('EARS-947: scenario 11: an exchange and a spend on one day', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    const spent = await spend(refs, '2026-03-10', 5_000n, { accountId: refs.usd, currency: 'USD' })
    expect(await valueOf(spent.operation)).toEqual(known(450_000n))

    const { replacementId } = await correct(bought.operation, { amount: 950_000n })
    expect(await valueOf(spent.operation)).toEqual(known(475_000n))
    // It stands in the register where the first one stood, before the spend of that day.
    const { rows } = await register()
    const day = rows
      .filter(({ occurredOn }) => occurredOn === '2026-03-10')
      .map((row) => row.operationId)
    expect(day.indexOf(replacementId)).toBeGreaterThan(day.indexOf(spent.operation))

    for (const act of [
      () => correct(replacementId, { paidAmount: 4_000n }),
      () => cancel(replacementId),
    ]) {
      const breach = await breachOf(act)
      expect(breach).toMatchObject({ line: 'cost', operationId: spent.operation, cause: 'later' })
      expect(breach.message).toContain(`#${spent.operation}`)
      expect(breach.message).toContain('Сначала исправьте или сторнируйте')
      expect(breach.message).not.toContain('введите заново')
    }
    const duplicate = await exchange(refs, '2026-03-10', [950_000n, 'RUB'], 10_000n)
    await cancel(duplicate.operation)
    expect(await valueOf(spent.operation)).toEqual(known(475_000n))
  })

  it('EARS-946/947: the result of a corrected sale is computed from what stands before it, not from what came later', async () => {
    await fund(refs)
    await exchange(refs, '2026-03-01', [900_000n, 'RUB'], 10_000n)
    const sold = await exchange(refs, '2026-03-10', [2_000n, 'USD'], 200_000n)
    await exchange(refs, '2026-04-01', [1_500_000n, 'RUB'], 10_000n)
    expect(await resultOf(sold.operation)).toBe(20_000n)
    const { replacementId } = await correct(sold.operation, { paidAmount: 190_000n })
    // 20 USD of the first purchase had cost 1 800 RUB.
    expect(await resultOf(replacementId)).toBe(10_000n)
  })

  it('EARS-946: a recorded result is taken over as it is, though today it would come out another', async () => {
    await fund(refs)
    await exchange(refs, '2026-03-01', [900_000n, 'RUB'], 10_000n)
    const sold = await exchange(refs, '2026-03-10', [2_000n, 'USD'], 200_000n)
    // The reconstruction may add an earlier purchase, and rewrites no recorded result.
    const late = await createIntakeItem(ENTRY, {
      source: 'backfill',
      sourceRef: 'late-purchase',
      kind: 'conversion',
      occurredOn: '2026-02-20',
      accountId: refs.rub,
      counterAccountId: refs.usd,
      amount: 500_000n,
      currency: 'RUB',
      paidAmount: 10_000n,
      paidCurrency: 'USD',
      projectId: refs.fund,
    })
    await posted(late.id)
    const moved = await correct(sold.operation, { accountId: refs.usdReserve })
    expect(await resultOf(moved.replacementId)).toBe(20_000n)
    // Another amount is another exchange: 20 USD of both purchases had cost 1 400 RUB.
    const again = await correct(moved.replacementId, { paidAmount: 210_000n })
    expect(await resultOf(again.replacementId)).toBe(70_000n)
  })

  it('EARS-947: a March payment corrected in June moves March alone, a later one dated ahead or not', async () => {
    await fund(refs)
    const paid = await bill(refs, '2026-03-12', 1_000n, 90_000n)
    await bill(refs, '2026-05-20', 1_000n, 92_000n)
    await bill(refs, '2026-07-01', 1_000n, 93_000n)
    const others = await Promise.all(['2026-04', '2026-05', '2026-06', '2026-07'].map(spentOf))
    const { reversalId, replacementId } = await correct(paid.operation, { paidAmount: 80_000n })
    expect(await spentOf('2026-03')).toEqual(both(80_000n))
    expect(await Promise.all(['2026-04', '2026-05', '2026-06', '2026-07'].map(spentOf))).toEqual(
      others,
    )
    const days = await rowsOf(sql`
      select occurred_on::text as day from core.finance_operation where id in (${reversalId}, ${replacementId})`)
    expect(days).toEqual([{ day: '2026-03-12' }, { day: '2026-03-12' }])
  })
})

describe('the check', () => {
  it('EARS-948: «Debts», scenario 12: a debt repaid before this wave', async () => {
    await fund(refs)
    const covered = await reconstructedDebt(refs, '2026-03-10', 10_000n)
    const repaid = await reconstructedRepayment(refs, '2026-03-20', 10_000n)
    const breach = await breachOf(() => cancel(covered.operation))
    expect(breach).toMatchObject({ line: 'debts', operationId: repaid.operation })
    expect(breach.message).toContain('пока нельзя ни исправить, ни сторнировать')
    // It names no debt, so what the member is owed at the time covers it: later is too late.
    expect(
      await breachOf(() => correct(covered.operation, { occurredOn: '2026-03-21' })),
    ).toMatchObject({ line: 'debts', operationId: repaid.operation })
    expect(await breachOf(() => correct(covered.operation, { amount: 9_000n }))).toMatchObject({
      line: 'debts',
    })
    const second = await reconstructedDebt(refs, '2026-03-10', 10_000n)
    await cancel(second.operation)
    const { debts } = (await everyFigure()) as { debts: unknown }
    expect(debts).toEqual([])
    await correct(covered.operation, { purposeId: refs.banner })
  })

  it('EARS-948: «Debts»: a debt named by a repayment dated before it is not cancelled either', async () => {
    await fund(refs)
    const debt = await reconstructedDebt(refs, '2026-03-10', 10_000n)
    const early = await reconstructedRepayment(refs, '2026-03-20', 10_000n, { settles: debt.item })
    // The module records no repayment before its debt; an old ledger may hold one.
    await fixtureWriteUnguarded(
      'finance_operation',
      sql`
      update core.finance_operation set occurred_on = '2026-03-09' where id = ${early.operation}`,
    )
    expect(await breachOf(() => cancel(debt.operation))).toMatchObject({
      line: 'debts',
      operationId: early.operation,
    })
    // Each condition is judged alone: the order had failed before, the sum had not.
    expect(await breachOf(() => correct(debt.operation, { amount: 11_000n }))).toMatchObject({
      line: 'debts',
    })
    await correct(debt.operation, { occurredOn: '2026-03-11' })
  })

  it('EARS-948: «Debts»: a repayment that waits to be posted holds its debt as well', async () => {
    await fund(refs)
    const debt = await reconstructedDebt(refs, '2026-03-10', 10_000n)
    await reconstructedDebt(refs, '2026-02-10', 10_000n)
    const { counter } = (
      await rowsOf(sql`select id as counter from core.finance_account where kind = 'liability'`)
    )[0] as { counter: number }
    const waiting = await createIntakeItem(ENTRY, {
      source: 'manual',
      kind: 'transfer',
      occurredOn: '2026-03-20',
      amount: 10_000n,
      currency: 'RUB',
      accountId: refs.rub,
      counterAccountId: counter,
      memberId: refs.memberId,
      projectId: refs.fund,
      settlesItemId: debt.item,
    })
    await approved(waiting.id)
    const breach = await breachOf(() => cancel(debt.operation))
    expect(breach).toMatchObject({ line: 'debts', operationId: null, itemId: waiting.id })
    expect(breach.message).toContain('Сначала отклоните')
  })

  it('EARS-903/948: scenario 13: the date of a foreign payment', async () => {
    await fund(refs)
    const only = await bill(refs, '2026-03-12', 1_000n, 90_000n)
    const moved = await correct(only.operation, { occurredOn: '2026-03-10' })
    const { rows } = await register()
    expect(rows.find(({ operationId }) => operationId === moved.replacementId)).toMatchObject({
      kind: 'expense',
      occurredOn: '2026-03-10',
      amounts: [{ currency: 'RUB', amount: 90_000n }],
      document: { currency: 'USD', amount: 1_000n },
    })
    await bill(refs, '2026-06-05', 1_000n, 90_000n)
    const again = await correct(moved.replacementId, { occurredOn: '2026-03-09' })
    expect(again.item.occurredOn).toBe('2026-03-09')
    const duplicate = await bill(refs, '2026-06-05', 1_000n, 90_000n)
    await cancel(duplicate.operation)
    expect(await spentOf('2026-03')).toEqual(both(90_000n))
  })

  it('EARS-946/948: «Exchange results» and «Archived accounts», scenario 14: what has to wait', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    const sold = await exchange(refs, '2026-04-01', [5_000n, 'USD'], 500_000n)
    expect(await resultOf(sold.operation)).toBe(50_000n)
    const breach = await breachOf(() => correct(bought.operation, { amount: 950_000n }))
    expect(breach).toMatchObject({ line: 'exchange-results', operationId: sold.operation })
    expect(breach.message).toContain(PAIR)

    // Its account is changed, and the exchange is copied as it is.
    const elsewhere = await correct(bought.operation, { accountId: refs.reserve })
    expect(elsewhere.item.accountId).toBe(refs.reserve)
    expect(await resultOf(sold.operation)).toBe(50_000n)

    const old = await spend(refs, '2026-04-02', 1_000n)
    await retireReferenceRow(ADMIN, 'account', refs.rub)
    const archived = await breachOf(() => correct(old.operation, { accountId: refs.reserve }))
    expect(archived).toMatchObject({ line: 'archived-accounts', accountId: refs.rub })
    expect(archived.message).toContain('Верните счёт из архива')
    expect(await breachOf(() => cancel(old.operation))).toMatchObject({ line: 'archived-accounts' })
    await correct(old.operation, { purposeId: refs.banner })
  })

  it('EARS-948/956: «Exchange results»: a later payment of a request is warned of, not named', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    const sold = await exchange(refs, '2026-04-01', [5_000n, 'USD'], 500_000n)
    await paidRequest(
      refs,
      { amount: 1_000n, currency: 'USD' },
      { occurredOn: '2026-04-05', accountId: refs.rub, paidAmount: 95_000n, paidCurrency: 'RUB' },
    )
    const breach = await breachOf(() => correct(bought.operation, { amount: 950_000n }))
    expect(breach).toMatchObject({ line: 'exchange-results', operationId: sold.operation })
    expect(breach.message).toContain(PAIR)
    expect(breach.message).toContain('оплату заявки и возврат сотруднику сторнировать нельзя')
  })

  it('EARS-948: «Exchange results»: a request’s bill paid before the operation in question is not in its way', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    await paidRequest(
      refs,
      { amount: 1_000n, currency: 'USD' },
      { occurredOn: '2026-03-20', accountId: refs.rub, paidAmount: 95_000n, paidCurrency: 'RUB' },
    )
    const sold = await exchange(refs, '2026-04-01', [5_000n, 'USD'], 500_000n)
    const fix = () => correct(bought.operation, { amount: 950_000n })
    const breach = await breachOf(fix)
    expect(breach).toMatchObject({ line: 'exchange-results', operationId: sold.operation })
    expect(breach.message).toContain(PAIR)
    // By the rule: cancelled, corrected, entered again.
    await cancel(sold.operation)
    await fix()
    await exchange(refs, '2026-04-01', [5_000n, 'USD'], 500_000n)
  })

  it('EARS-948/956: «Exchange results»: moved before a request’s payment whose result would change', async () => {
    await fund(refs)
    await exchange(refs, '2026-03-01', [900_000n, 'RUB'], 10_000n)
    const paid = await paidRequest(
      refs,
      { amount: 100_000n },
      { occurredOn: '2026-03-20', accountId: refs.usd, paidAmount: 1_000n, paidCurrency: 'USD' },
    )
    const bought = await exchange(refs, '2026-04-01', [990_000n, 'RUB'], 10_000n)
    const breach = await breachOf(() => correct(bought.operation, { occurredOn: '2026-03-10' }))
    expect(breach).toMatchObject({ line: 'exchange-results', operationId: paid.operation })
    expect(breach.message).not.toContain('Чтобы исправить')
    expect(breach.message).toContain(OF_REQUEST)
  })

  it('EARS-948: the way out of an archived account is there: it is restored, and the correction passes', async () => {
    const old = await spend(refs, '2026-04-02', 1_000n)
    await retireReferenceRow(ADMIN, 'account', refs.rub)
    await breachOf(() => correct(old.operation, { accountId: refs.reserve }))
    await expect(restoreAccount(MEMBER, refs.rub)).rejects.toThrow(FinanceAccessRefusal)
    expect(await restoreAccount(ENTRY, refs.rub)).toMatchObject({ id: refs.rub, retiredAt: null })
    expect(await restoreAccount(ADMIN, refs.rub)).toMatchObject({ retiredAt: null })
    await correct(old.operation, { accountId: refs.reserve })
    expect(await balance(refs.rub)).toBe(0n)
  })

  it('EARS-948: «Cost»: an operation that would land before its own funding is refused, and so is a request’s spend', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    const own = await spend(refs, '2026-03-12', 1_000n, { accountId: refs.usd, currency: 'USD' })
    const early = await breachOf(() => correct(own.operation, { occurredOn: '2026-03-09' }))
    expect(early).toMatchObject({ line: 'cost', cause: 'own' })
    expect(early.message).toContain('введите заново')
    await cancel(own.operation)

    const request = await paidRequest(
      refs,
      { amount: 1_000n, currency: 'USD' },
      { occurredOn: '2026-03-15', accountId: refs.usd },
    )
    const breach = await breachOf(() => cancel(bought.operation))
    expect(breach).toMatchObject({ line: 'cost', operationId: request.operation })
    expect(breach.message).toContain(`${OF_REQUEST}. Введите недостающий обмен`)
    expect(breach.message).not.toContain('Сначала')
  })

  it('EARS-948: operations dated ahead are part of the ledger that is compared', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    const ahead = await spend(refs, '2026-08-01', 5_000n, { accountId: refs.usd, currency: 'USD' })
    expect(await breachOf(() => cancel(bought.operation))).toMatchObject({
      line: 'cost',
      operationId: ahead.operation,
    })
  })

  describe('EARS-948: foreign money whose cost was never known', () => {
    const REENTER = 'Сторнируйте её и введите заново'
    const inflow = (kind: 'income' | 'contribution', amount: bigint) =>
      enter({
        kind,
        occurredOn: '2026-03-01',
        accountId: refs.usd,
        amount,
        currency: 'USD',
        ...(kind === 'income' ? { projectId: refs.school } : { memberId: refs.memberId }),
      })
    const dollars = (amount: bigint, occurredOn = '2026-03-05') =>
      spend(refs, occurredOn, amount, { accountId: refs.usd, currency: 'USD' })
    type Act = [string, (made: { inflow: number; use: number }) => Promise<unknown>]
    const cancelUse: Act = ['the use is cancelled', ({ use }) => cancel(use)]
    const cases: ['income' | 'contribution', 'spent' | 'sold', ...Act][] = [
      ['income', 'spent', ...cancelUse],
      [
        'income',
        'spent',
        'the spend is corrected down',
        ({ use }) => correct(use, { amount: 3_000n }),
      ],
      ['income', 'spent', 'the inflow is cancelled', (made) => cancel(made.inflow)],
      [
        'income',
        'spent',
        'the inflow is corrected down',
        (made) => correct(made.inflow, { amount: 4_000n }),
      ],
      [
        'income',
        'spent',
        'the inflow is corrected up',
        (made) => correct(made.inflow, { amount: 6_000n }),
      ],
      ['income', 'sold', ...cancelUse],
      [
        'income',
        'sold',
        'the sale is corrected down',
        ({ use }) => correct(use, { amount: 4_000n }),
      ],
      ['contribution', 'spent', ...cancelUse],
    ]
    it.each(cases)('EARS-948: %s, all of it %s: %s goes through', async (kind, how, _, act) => {
      await fund(refs)
      const came = await inflow(kind, 5_000n)
      const use =
        how === 'sold'
          ? await exchange(refs, '2026-03-05', [5_000n, 'USD'], 400_000n)
          : await dollars(5_000n)
      await act({ inflow: came.operation, use: use.operation })
    })

    type Mixed = { inflow: number; bought: number; use: number }
    const mixed: [string, bigint, bigint, 'later' | 'own', (made: Mixed) => Promise<unknown>][] = [
      [
        'income beside a purchase, the purchase is cancelled',
        5_000n,
        3_000n,
        'later',
        (made) => cancel(made.bought),
      ],
      [
        'income beside a purchase, the purchase is corrected down',
        5_000n,
        3_000n,
        'later',
        (made) => correct(made.bought, { amount: 9_000n, paidAmount: 1_000n }),
      ],
      [
        'a contribution beside a purchase, the purchase is cancelled',
        5_000n,
        3_000n,
        'later',
        (made) => cancel(made.bought),
      ],
      [
        'a dollar of income beside a thousand bought, the purchase is cancelled',
        100n,
        100_000n,
        'later',
        (made) => cancel(made.bought),
      ],
      [
        'income all spent, the spend is corrected up',
        5_000n,
        0n,
        'own',
        (made) => correct(made.use, { amount: 6_000n }),
      ],
      [
        'income all sold, the sale is corrected up',
        5_000n,
        0n,
        'own',
        (made) => correct(made.use, { amount: 6_000n }),
      ],
    ]
    it.each(mixed)('EARS-948: %s: refused', async (title, came, known, cause, act) => {
      await fund(refs)
      const { operation: first } = await inflow(
        title.startsWith('a contribution') ? 'contribution' : 'income',
        came,
      )
      const bought =
        known === 0n
          ? 0
          : (await exchange(refs, '2026-03-02', [known * 9n, 'RUB'], known)).operation
      const use = title.includes('all sold')
        ? await exchange(refs, '2026-03-05', [came, 'USD'], 400_000n)
        : await dollars(came + known)
      const before = await everyFigure()
      const breach = await breachOf(() => act({ inflow: first, bought, use: use.operation }))
      expect(breach).toMatchObject({ line: 'cost', cause })
      if (cause === 'later') {
        expect(breach).toMatchObject({ operationId: use.operation })
        expect(breach.message).toContain(
          `операция #${use.operation} от 2026-03-05 осталась бы без денег`,
        )
        expect(breach.message).toContain('Сначала исправьте или сторнируйте её')
      } else {
        expect(breach.message).toContain(`у операции #${use.operation} не осталось бы`)
        expect(breach.message).toContain(REENTER)
        expect(breach.message.includes('Обмен не введётся заново')).toBe(title.includes('all sold'))
      }
      expect(await everyFigure()).toEqual(before)
      // The way out it names works.
      await cancel(use.operation)
      if (bought !== 0) await cancel(bought)
    })

    it('EARS-948: income changed into a third currency that was then spent: the spend goes first', async () => {
      await fund(refs)
      await inflow('income', 5_000n)
      const changed = await enter({
        kind: 'conversion',
        occurredOn: '2026-03-02',
        accountId: refs.usd,
        counterAccountId: refs.thb,
        amount: 5_000n,
        currency: 'USD',
        paidAmount: 180_000n,
        paidCurrency: 'THB',
      })
      const lunch = await spend(refs, '2026-03-05', 180_000n, {
        accountId: refs.thb,
        currency: 'THB',
      })
      const breach = await breachOf(() => cancel(changed.operation))
      expect(breach).toMatchObject({ line: 'cost', cause: 'later', operationId: lunch.operation })
      expect(breach.message).toContain('Сначала исправьте или сторнируйте её')
      await cancel(lunch.operation)
      await cancel(changed.operation)
    })

    /** 10 dollars spent on 1 February with none there, and bought the day after: long made good. */
    const madeGood = async () => {
      await fund(refs)
      const old = await dollars(1_000n, '2026-02-01')
      await exchange(refs, '2026-02-02', [90_000n, 'RUB'], 1_000n)
      return old.operation
    }
    it.each<[string, (income: number) => Promise<unknown>]>([
      ['cancelled', (income) => cancel(income)],
      ['corrected down', (income) => correct(income, { amount: 4_000n })],
    ])(
      'EARS-948: a shortage made good before it refuses nothing: the spent income is %s',
      async (_, act) => {
        await madeGood()
        const income = await inflow('income', 5_000n)
        await dollars(5_000n)
        await act(income.operation)
      },
    )

    it('EARS-948: a shortage made good before it is not named: the purchase beside the income is cancelled', async () => {
      const old = await madeGood()
      await inflow('income', 5_000n)
      const bought = await exchange(refs, '2026-03-02', [270_000n, 'RUB'], 3_000n)
      const use = await dollars(8_000n)
      const breach = await breachOf(() => cancel(bought.operation))
      expect(breach).toMatchObject({ line: 'cost', cause: 'later', operationId: use.operation })
      expect(breach.message).toContain(`операция #${use.operation} от 2026-03-05 осталась бы`)
      expect(breach.message).toContain('Сначала исправьте или сторнируйте её')
      expect(breach.message).not.toContain(`#${old} `)
    })

    it('EARS-948: a shortage made good before it is not named: the spend itself is corrected up', async () => {
      const old = await madeGood()
      await inflow('income', 5_000n)
      const use = await dollars(5_000n)
      const breach = await breachOf(() => correct(use.operation, { amount: 6_000n }))
      expect(breach).toMatchObject({ line: 'cost', cause: 'own' })
      expect(breach.message).toContain(`у операции #${use.operation} не осталось бы`)
      expect(breach.message).toContain(REENTER)
      expect(breach.message).not.toContain(`#${old} `)
    })

    it('EARS-948: an old shortage covered with money to spare is named for what it was, not as one to come', async () => {
      await fund(refs)
      const old = await dollars(1_000n, '2026-03-01')
      await exchange(refs, '2026-03-02', [270_000n, 'RUB'], 3_000n)
      const last = await dollars(2_000n, '2026-03-05')
      const breach = await breachOf(() => cancel(last.operation))
      expect(breach).toMatchObject({ line: 'cost', cause: 'later', operationId: old.operation })
      expect(breach.message).toContain(
        `на операцию #${old.operation} от 2026-03-01 не хватило валюты счёта (USD)`,
      )
      expect(breach.message).toContain('Иначе исправьте или сторнируйте ту операцию')
      // The account holds enough after the act: nothing would be left without money.
      expect(breach.message).not.toContain('осталась бы без денег')
      await correct(old.operation, { occurredOn: '2026-03-03' })
      await cancel(last.operation)
    })

    it('EARS-930/948: an old shortage may miss an exchange: it is entered, and the correction passes', async () => {
      await fund(refs)
      const old = await dollars(1_000n, '2026-03-03')
      await exchange(refs, '2026-03-06', [180_000n, 'RUB'], 2_000n)
      const last = await dollars(1_000n, '2026-03-10')
      const was = await valueOf(old.operation)
      const raise = () => correct(last.operation, { amount: 2_000n })
      const breach = await breachOf(raise)
      expect(breach).toMatchObject({ line: 'cost', cause: 'later', operationId: old.operation })
      expect(breach.message).toContain('Если не хватает обмена, введите его')
      await exchange(refs, '2026-03-10', [90_000n, 'RUB'], 1_000n)
      await raise()
      // The operation named stays as it was, and what the money left is worth is known.
      expect(await valueOf(old.operation)).toEqual(was)
      const dashboard = await getBudgetDashboard(MEMBER, { period: 'all', currency: 'RUB' })
      expect(dashboard?.money.cashAtCost.status).toBe('known')
    })

    it('EARS-948: the controls go through as before: a part spent, and dollars bought for roubles', async () => {
      await fund(refs)
      await inflow('income', 5_000n)
      await cancel((await dollars(4_000n)).operation)
      refs = await freshLedger()
      await fund(refs)
      await exchange(refs, '2026-03-01', [450_000n, 'RUB'], 5_000n)
      await cancel((await dollars(5_000n)).operation)
    })

    it('EARS-948: an operation that would lose a cost it had still refuses the act, and its way out works', async () => {
      await fund(refs)
      await inflow('income', 5_000n)
      const sold = await exchange(refs, '2026-03-02', [5_000n, 'USD'], 400_000n)
      const bought = await exchange(refs, '2026-03-03', [900_000n, 'RUB'], 10_000n)
      const known = await dollars(1_000n)
      const breach = await breachOf(() => correct(sold.operation, { amount: 4_000n }))
      expect(breach).toMatchObject({ line: 'cost', cause: 'later', operationId: known.operation })
      expect(breach.message).toContain('Сначала исправьте или сторнируйте её')
      expect(breach.message).not.toContain(REENTER)
      await cancel(known.operation)
      // The purchase after it has a result of its own, so that line has its say next.
      expect(await breachOf(() => correct(sold.operation, { amount: 4_000n }))).toMatchObject({
        line: 'exchange-results',
        operationId: bought.operation,
      })
      await cancel(bought.operation)
      await correct(sold.operation, { amount: 4_000n })
    })

    it('EARS-948: a spend of money nobody had is named when the purchase that covered it goes', async () => {
      await fund(refs)
      const short = await dollars(1_000n, '2026-03-01')
      const bought = await exchange(refs, '2026-03-02', [90_000n, 'RUB'], 1_000n)
      const breach = await breachOf(() => cancel(bought.operation))
      expect(breach).toMatchObject({ line: 'cost', cause: 'later', operationId: short.operation })
      expect(breach.message).not.toContain(REENTER)
      // Its own correction leaves the same gap, and there cancelling it is a way out.
      const own = await breachOf(() => correct(short.operation, { amount: 500n }))
      expect(own).toMatchObject({ cause: 'own' })
      expect(own.message).toContain(REENTER)
      await cancel(short.operation)
      await cancel(bought.operation)
    })

    it('EARS-948: two such spends hold each other, and the refusal asks for the date of the money', async () => {
      await fund(refs)
      const one = await dollars(1_000n, '2026-03-01')
      const two = await dollars(2_000n, '2026-03-02')
      const bought = await exchange(refs, '2026-03-03', [270_000n, 'RUB'], 3_000n)
      for (const { operation } of [one, two]) {
        const { message } = await breachOf(() => cancel(operation))
        expect(message).not.toContain(REENTER)
        expect(message).toContain('Проверьте дату, которой валюта пришла на счёт')
      }
      // Where the dollars did come earlier, the right date undoes the circle.
      await correct(bought.operation, { occurredOn: '2026-02-28' })
      await cancel(one.operation)
      await cancel(two.operation)
    })

    it('EARS-948: «cancel and enter again» is not said where cancelling would be refused too', async () => {
      await fund(refs)
      await exchange(refs, '2026-03-05', [900_000n, 'RUB'], 10_000n)
      const changed = await enter({
        kind: 'conversion',
        occurredOn: '2026-03-06',
        accountId: refs.usd,
        counterAccountId: refs.thb,
        amount: 5_000n,
        currency: 'USD',
        paidAmount: 180_000n,
        paidCurrency: 'THB',
      })
      const lunch = await spend(refs, '2026-03-07', 10_000n, {
        accountId: refs.thb,
        currency: 'THB',
      })
      const breach = await breachOf(() => correct(changed.operation, { occurredOn: '2026-03-04' }))
      expect(breach).toMatchObject({ line: 'cost', cause: 'own' })
      expect(breach.message).not.toContain(REENTER)
      expect(breach.message).toContain('Сторнировать её сейчас тоже нельзя')
      expect(breach.message).toContain(`#${lunch.operation}`)
      // The way out it names is one: then cancelling passes.
      await cancel(lunch.operation)
      const free = await breachOf(() => correct(changed.operation, { occurredOn: '2026-03-04' }))
      expect(free.message).toContain(REENTER)
      await cancel(changed.operation)
    })

    it('EARS-930/948: an exchange that only the correction would make is warned of as well', async () => {
      await fund(refs)
      await exchange(refs, '2026-03-01', [900_000n, 'RUB'], 10_000n)
      await createCurrency(ADMIN, { code: 'EUR', name: 'Евро', precision: 2 })
      const euro = await createAccount(ADMIN, { name: 'Евро', kind: 'bank', currency: 'EUR' })
      const paid = await dollars(1_000n)
      const breach = await breachOf(() =>
        correct(paid.operation, { accountId: euro.id, paidAmount: 900n, paidCurrency: 'EUR' }),
      )
      expect(breach).toMatchObject({ line: 'cost', cause: 'own' })
      expect(breach.message).toContain(`${REENTER}. Обмен не введётся заново`)
    })

    it('EARS-945/948: roubles corrected to dollars lose their known value, and are cancelled and entered again', async () => {
      const income = await enter({
        kind: 'income',
        occurredOn: '2026-03-01',
        accountId: refs.rub,
        amount: 5_000n,
        currency: 'RUB',
        projectId: refs.school,
      })
      const breach = await breachOf(() =>
        correct(income.operation, { accountId: refs.usd, currency: 'USD' }),
      )
      expect(breach).toMatchObject({ line: 'cost', cause: 'own' })
      expect(breach.message).toContain(REENTER)
      await cancel(income.operation)
      await inflow('income', 5_000n)
    })
  })

  it('EARS-948: «Debts»: a debt does not get smaller than what was repaid of it by name', async () => {
    await fund(refs)
    const debt = await reconstructedDebt(refs, '2026-03-10', 5_000n)
    const half = await reconstructedRepayment(refs, '2026-03-20', 5_000n, { settles: debt.item })
    // The module repays a named debt whole; an old ledger may hold a part of one.
    await fixtureWriteUnguarded(
      'finance_posting',
      sql`update core.finance_posting set amount = amount * 2 where operation_id = ${debt.operation}`,
    )
    await fixtureWriteUnguarded(
      'finance_intake_item',
      sql`update core.finance_intake_item set amount = amount * 2 where id = ${debt.item}`,
    )
    expect(await breachOf(() => correct(debt.operation, { amount: 1_000n }))).toMatchObject({
      line: 'debts',
      operationId: half.operation,
    })
    await correct(debt.operation, { amount: 6_000n })
  })

  it('EARS-948: a reimbursement that names an already reversed debt refuses no unrelated correction', async () => {
    await fund(refs)
    const debt = await reconstructedDebt(refs, '2026-03-10', 5_000n)
    await reconstructedRepayment(refs, '2026-03-20', 5_000n, { settles: debt.item })
    await reverseAsBefore736(debt.operation)
    const plain = await spend(refs, '2026-03-12', 1_000n)
    const { replacementId } = await correct(plain.operation, { amount: 2_000n })
    await cancel(replacementId)
  })

  it('EARS-948: what was wrong before refuses nothing', async () => {
    await fund(refs)
    // A repayment without its debt, so the member is owed less than nothing, and a spend
    // of dollars that nobody bought.
    await reconstructedRepayment(refs, '2026-02-20', 10_000n)
    await spend(refs, '2026-02-21', 1_000n, { accountId: refs.usd, currency: 'USD' })
    const debt = await reconstructedDebt(refs, '2026-03-01', 4_000n)
    const plain = await spend(refs, '2026-03-10', 1_000n)
    await correct(plain.operation, { amount: 2_000n, occurredOn: '2026-02-19' })
    const { replacementId } = await correct(debt.operation, { purposeId: refs.banner })
    // Owed less still is another matter.
    expect(await breachOf(() => cancel(replacementId))).toMatchObject({ line: 'debts' })
  })
})

/** Rewrite a recorded fact as only an owner of the tables can: for a ledger the module cannot make. */
async function fixtureWriteUnguarded(table: string, statement: ReturnType<typeof sql>) {
  const { asMigrator } = await import('./privilege-helpers')
  const trigger = (state: string) =>
    asMigrator((client) => client.query(`alter table core.${table} ${state} trigger user`))
  await trigger('disable')
  try {
    await fixtureWrite((tx) => tx.execute(statement))
  } finally {
    await trigger('enable')
  }
}

describe('the boundary to requests, until #742', () => {
  it('EARS-956: scenario 6: a request’s payment and a reimbursement refuse both acts and say why', async () => {
    await fund(refs)
    const request = await paidRequest(
      refs,
      { amount: 1_000n },
      { occurredOn: '2026-03-10', accountId: refs.rub },
    )
    const own = await paidRequest(
      refs,
      { amount: 5_000n, occurredOn: '2026-03-05', alreadyPaid: true, personalFunds: true },
      { occurredOn: '2026-03-05' },
    )
    await reimburse(own.item, { occurredOn: '2026-03-20', accountId: refs.rub, amount: 5_000n })
    const [{ id: named }] = await rowsOf(sql`select max(id) as id from core.finance_operation`)
    await reconstructedDebt(refs, '2026-03-10', 2_000n)
    const unnamed = await reconstructedRepayment(refs, '2026-03-20', 2_000n)
    for (const operation of [request.operation, own.operation, Number(named), unnamed.operation]) {
      const card = await getOperationCard(APPROVER, operation)
      expect(card!.acts).toEqual({
        correct: false,
        cancel: false,
        close: false,
        unavailable:
          'Оплату заявки и возврат сотруднику пока нельзя ни исправить, ни сторнировать: такого действия в портале нет.',
      })
      for (const act of [
        () => cancel(operation),
        () => correct(operation, { amount: 1n }),
        () => closeReversedOperation(APPROVER, operation, MISTAKE),
      ]) {
        expect((await refused(act)).message).toContain('пока нельзя ни исправить, ни сторнировать')
      }
    }
  })
})

describe('the guards of the database', () => {
  const update = (id: number, set: ReturnType<typeof sql>) => async () =>
    fixtureWrite((tx) =>
      tx.execute(sql`update core.finance_intake_item set ${set} where id = ${id}`),
    )
  const denied = async (act: () => Promise<unknown>) => {
    const before = await facts()
    await expect(act()).rejects.toMatchObject({
      cause: expect.objectContaining({ message: expect.stringMatching(/immutable|never/) }),
    })
    expect(await facts()).toEqual(before)
  }
  const release = sql`status = 'refused', operation_id = null, closed_by_reversal = true, refusal_reason = 'x'`

  it('EARS-942/944: a posted item whose operation is reversed admits the two transitions and nothing else', async () => {
    const other = await spend(refs, '2026-03-11', 500n)
    const { item, operation } = await spend(refs, '2026-03-10', 1_000n)
    await denied(update(item, release))
    await reverseAsBefore736(operation)
    for (const set of [
      sql`note = 'x'`,
      sql`amount = 1`,
      sql`operation_id = ${other.operation}`,
      sql`${release}, note = 'x'`,
      sql`${release}, kind = 'income'`,
      sql`${release}, amount = 1`,
      sql`status = 'refused', operation_id = null, refusal_reason = 'x'`,
      sql`status = 'cancelled', operation_id = null`,
    ]) {
      await denied(update(item, set))
    }
    const [{ id: replacement }] = (
      await fixtureWrite((tx) =>
        tx.execute(sql`
          insert into core.finance_operation (occurred_on, source, reason, replaces, day_order_of)
          values ('2026-03-10', 'manual', 'x', ${operation}, ${operation}) returning id`),
      )
    ).rows as { id: number }[]
    for (const set of [
      sql`note = 'x'`,
      sql`source_ref = 'x'`,
      sql`kind = 'income'`,
      sql`created_by = ${refs.memberId}`,
      sql`member_id = ${refs.memberId}`,
      sql`personal_funds = true, already_paid = true, account_id = null, member_id = ${refs.memberId}`,
      sql`provenance = '{}'`,
      sql`entry_key = 'x'`,
    ]) {
      await denied(update(item, sql`operation_id = ${replacement}, ${set}`))
    }
    await update(item, sql`operation_id = ${replacement}, amount = 7, counterparty_id = null`)()
    expect(await getIntakeItem(ENTRY, item)).toMatchObject({ operationId: replacement, amount: 7n })
    await reverseAsBefore736(replacement)
    await update(item, release)()
    await denied(update(item, sql`note = 'x'`))
    await denied(update(item, sql`closed_by_reversal = false`))
    await denied(() =>
      fixtureWrite((tx) =>
        tx.execute(sql`update core.finance_intake_operation set counterparty_id = null`),
      ),
    )
    await denied(() =>
      fixtureWrite((tx) => tx.execute(sql`delete from core.finance_intake_operation`)),
    )
  })

  it('EARS-956: a posted request and a posted reimbursement refuse every update, their operation reversed or not', async () => {
    await fund(refs)
    const request = await paidRequest(
      refs,
      { amount: 1_000n },
      { occurredOn: '2026-03-10', accountId: refs.rub },
    )
    const debt = await reconstructedDebt(refs, '2026-03-10', 2_000n)
    const named = await reconstructedRepayment(refs, '2026-03-20', 2_000n, { settles: debt.item })
    await reconstructedDebt(refs, '2026-03-10', 3_000n)
    const unnamed = await reconstructedRepayment(refs, '2026-03-20', 3_000n)
    for (const { item, operation } of [request, named, unnamed]) {
      await denied(update(item, sql`note = 'x'`))
      await denied(update(item, release))
      await reverseAsBefore736(operation)
      await denied(update(item, release))
      await denied(update(item, sql`note = 'x'`))
    }
  })

  it('EARS-944: an item closed by a reversal keeps its receipt: it is neither deleted, detached nor renamed', async () => {
    const { item, operation } = await spend(refs, '2026-03-10', 1_000n)
    await cancel(operation)
    const [document] = await listFinanceDocuments(ENTRY, { intakeItemId: item })
    const link = { documentId: document.id, intakeItemId: item }
    await expect(deleteFinanceDocument(ENTRY, document.id, storage)).rejects.toThrow(FinanceRefusal)
    await expect(detachFinanceDocument(ENTRY, link)).rejects.toThrow(FinanceRefusal)
    await expect(setFinanceDocumentKind(ENTRY, document.id, 'act')).rejects.toThrow(FinanceRefusal)
    for (const statement of [
      sql`delete from core.finance_document_link where document_id = ${document.id}`,
      sql`update core.finance_document set kind = 'act' where id = ${document.id}`,
      sql`update core.finance_document set storage_state = 'pending_delete' where id = ${document.id}`,
    ]) {
      await expect(fixtureWrite((tx) => tx.execute(statement))).rejects.toMatchObject({
        cause: expect.objectContaining({ message: expect.stringContaining('retained') }),
      })
    }
    expect(await listFinanceDocuments(ENTRY, { intakeItemId: item })).toHaveLength(1)
  })

  it('EARS-944: a reconstructed item keeps its reference when it is closed', async () => {
    const debt = await reconstructedDebt(refs, '2026-03-10', 1_000n)
    await cancel(debt.operation)
    const { sourceRef } = (await getIntakeItem(ENTRY, debt.item))!
    await expect(
      createIntakeItem(ENTRY, {
        source: 'backfill',
        sourceRef,
        kind: 'income',
        occurredOn: '2026-03-10',
        amount: 1n,
        currency: 'RUB',
        accountId: refs.rub,
        projectId: refs.fund,
      }),
    ).rejects.toThrow(`#${debt.item}`)
  })
})

describe('an operation without an item', () => {
  it('EARS-941/944: it is cancelled like any other and cannot be corrected in place', async () => {
    const steps = [
      { fromCurrency: 'RUB', toCurrency: 'USD', fromAmount: 900n, toAmount: 10n, rate: '0.0111' },
    ]
    const { id } = await recordConversion(APPROVER, {
      occurredOn: '2026-03-10',
      sourceAccountId: refs.rub,
      targetAccountId: refs.usd,
      steps,
    })
    expect((await getOperationCard(APPROVER, id))!.acts).toMatchObject({
      correct: false,
      cancel: true,
    })
    expect((await refused(() => correct(id, { amount: 1n }))).message).toContain('введите заново')
    await cancel(id)
    expect(await balance(refs.rub)).toBe(0n)
  })
})

describe('two people at once', () => {
  it('EARS-942: of two corrections of one operation the second is refused', async () => {
    const { operation } = await spend(refs, '2026-03-10', 1_000n)
    const outcomes = await Promise.allSettled([
      correct(operation, { amount: 900n }),
      correct(operation, { amount: 800n }),
      cancel(operation),
    ])
    expect(outcomes.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    for (const outcome of outcomes) {
      if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(FinanceRefusal)
    }
  })

  it('EARS-948: a spend posted during a cancellation is either seen by its check or waits for it', async () => {
    await fund(refs)
    const bought = await exchange(refs, '2026-03-10', [900_000n, 'RUB'], 10_000n)
    const waiting = await createIntakeItem(ENTRY, {
      source: 'manual',
      kind: 'expense',
      occurredOn: '2026-03-12',
      accountId: refs.usd,
      amount: 1_000n,
      currency: 'USD',
      purposeId: refs.hosting,
      projectId: refs.school,
    })
    const [spent, cancelled] = await Promise.allSettled([
      posted(waiting.id),
      cancel(bought.operation),
    ])
    expect(spent.status).toBe('fulfilled')
    if (cancelled.status === 'rejected') {
      expect(cancelled.reason).toMatchObject({ breach: { line: 'cost' } })
    }
  })
})
