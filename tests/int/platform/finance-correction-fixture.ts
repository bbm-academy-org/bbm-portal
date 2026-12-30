import { randomUUID } from 'node:crypto'

import {
  accountBalances,
  correctOperation,
  createAccount,
  createIntakeItem,
  createProduct,
  createPurpose,
  currentMoneyOverview,
  enterOperation,
  getBudgetDashboard,
  getOperationsRegister,
  liabilityBalances,
  postIntakeItem,
  recordOperation,
  systemAccount,
  transitionIntakeItem,
  uploadFinanceDocument,
  type EnterOperationInput,
  type FinanceActor,
  type OperationChanges,
} from '@/lib/finance'
import type { FinanceDocumentStorage } from '@/lib/finance/documents/storage'
import { DEFAULT_REGISTER_ADDRESS, EMPTY_REGISTER_FILTERS } from '@/lib/finance/register/address'

import { ADMIN, APPROVER, ENTRY, MEMBER } from './finance-helpers'
import {
  receipt,
  resetRegisterLedger,
  seedRegisterRefs,
  storeRates,
} from './finance-register-fixture'

/**
 * Entry and correction through the module's own doors (spec 736 §B/§C, issue #389). All
 * sums are in minor units; every name and amount is invented.
 */

/** One person with both roles, as the owner is: files, approves and posts in one act. */
export const BOTH: FinanceActor = {
  email: APPROVER.email,
  roles: ['platform-user', 'finance-entry', 'finance-approve'],
}

const blobs = new Map<string, Buffer>()
export const storage: FinanceDocumentStorage = {
  driver: 'local',
  bucket: null,
  async put(key, body) {
    blobs.set(key, Buffer.from(body))
  },
  async get(key) {
    return blobs.get(key) as Buffer
  },
  async remove(key) {
    blobs.delete(key)
  },
}

/** A stored receipt that is not attached to anything yet. */
export async function storedReceipt(): Promise<number> {
  const bytes = Buffer.from(`%PDF-1.7 ${randomUUID()}`)
  const document = await uploadFinanceDocument(
    ENTRY,
    { filename: 'receipt.pdf', mime: 'application/pdf', bytes, kind: 'fiscal_receipt' },
    storage,
  )
  return document.id
}

export async function seedCorrectionRefs(budget?: Parameters<typeof seedRegisterRefs>[0]) {
  const base = await seedRegisterRefs(budget)
  const account = async (name: string, currency: string) =>
    (await createAccount(ADMIN, { name, kind: 'bank', currency })).id
  return {
    ...base,
    thb: await account('Батовый счёт', 'THB'),
    /** Its product may be named or not. */
    course: (
      await createPurpose(ADMIN, {
        name: 'Курс',
        categoryId: base.ads,
        productBinding: 'optional',
      })
    ).id,
    lesson: (await createProduct(ADMIN, { projectId: base.school, name: 'Урок 1' })).id,
    lesson2: (await createProduct(ADMIN, { projectId: base.school, name: 'Урок 2' })).id,
  }
}
export type CorrectionRefs = Awaited<ReturnType<typeof seedCorrectionRefs>>

export async function freshLedger(budget?: Parameters<typeof seedRegisterRefs>[0]) {
  await resetRegisterLedger()
  for (const day of ['2026-01-10', '2026-02-05', '2026-02-20', '2026-03-05', '2026-03-15']) {
    await storeRates(day)
  }
  for (const day of ['2026-04-01', '2026-05-20', '2026-06-01', '2026-06-10']) {
    await storeRates(day, { USD: '95', EUR: '110', THB: '2.6' })
  }
  return seedCorrectionRefs(budget)
}

export type Entered = { item: number; operation: number }

/** Enter and post one operation in one act. */
export async function enter(
  input: Omit<EnterOperationInput, 'entryKey' | 'documentIds'>,
): Promise<Entered> {
  const outcome = await enterOperation(BOTH, {
    ...input,
    entryKey: randomUUID(),
    documentIds: [await storedReceipt()],
    confirmSimilar: true,
  })
  if (outcome.status !== 'recorded' || outcome.item.operationId === null) {
    throw new Error(`not posted: ${JSON.stringify(outcome, (_, v) => String(v))}`)
  }
  return { item: outcome.item.id, operation: outcome.item.operationId }
}

/** What the one-time reconstruction did: a spend a member paid for, with no request behind it. */
export async function reconstructedDebt(
  refs: CorrectionRefs,
  occurredOn: string,
  amount: bigint,
  currency = 'RUB',
  patch: { purposeId?: number; projectId?: number } = {},
): Promise<Entered> {
  const item = await createIntakeItem(ENTRY, {
    source: 'backfill',
    sourceRef: `debt-${randomUUID()}`,
    kind: 'expense',
    occurredOn,
    amount,
    currency,
    purposeId: refs.hosting,
    projectId: refs.school,
    counterpartyId: refs.vendor,
    memberId: refs.memberId,
    alreadyPaid: true,
    personalFunds: true,
    ...patch,
  })
  return posted(item.id)
}

/** Its repayment; `settles` is left out where the reconstruction could not name the debt. */
export async function reconstructedRepayment(
  refs: CorrectionRefs,
  occurredOn: string,
  amount: bigint,
  { settles = null, currency = 'RUB' }: { settles?: number | null; currency?: string } = {},
): Promise<Entered> {
  const debts = await systemAccount(ADMIN, 'liability', currency)
  const item = await createIntakeItem(ENTRY, {
    source: 'backfill',
    sourceRef: `repayment-${randomUUID()}`,
    kind: 'transfer',
    occurredOn,
    amount,
    currency,
    accountId: currency === 'RUB' ? refs.rub : refs.usd,
    counterAccountId: debts.id,
    memberId: refs.memberId,
    projectId: refs.fund,
    settlesItemId: settles,
  })
  return posted(item.id)
}

export async function approved(id: number): Promise<number> {
  await transitionIntakeItem(ENTRY, id, 'submit')
  await transitionIntakeItem(APPROVER, id, 'approve')
  await receipt(id)
  return id
}

export async function posted(id: number): Promise<Entered> {
  const item = await postIntakeItem(APPROVER, await approved(id))
  return { item: item.id, operation: item.operationId as number }
}

/** Money of the ledger that no act of these tests touches, so a balance may go below zero. */
export async function fund(refs: CorrectionRefs, on = '2026-01-10', amount = 5_000_000n) {
  return enter({
    kind: 'contribution',
    occurredOn: on,
    accountId: refs.rub,
    amount,
    currency: 'RUB',
    memberId: refs.memberId,
  })
}

/** Dollars bought for roubles, or sold for them. */
export const exchange = (
  refs: CorrectionRefs,
  occurredOn: string,
  [amount, currency]: [bigint, 'RUB' | 'USD'],
  paidAmount: bigint,
) =>
  enter({
    kind: 'conversion',
    occurredOn,
    accountId: currency === 'RUB' ? refs.rub : refs.usd,
    counterAccountId: currency === 'RUB' ? refs.usd : refs.rub,
    amount,
    currency,
    paidAmount,
    paidCurrency: currency === 'RUB' ? 'USD' : 'RUB',
  })

export const spend = (
  refs: CorrectionRefs,
  occurredOn: string,
  amount: bigint,
  patch: Partial<EnterOperationInput> = {},
) =>
  enter({
    kind: 'expense',
    occurredOn,
    accountId: refs.rub,
    amount,
    currency: 'RUB',
    purposeId: refs.hosting,
    projectId: refs.school,
    counterpartyId: refs.vendor,
    ...patch,
  })

/** A dollar bill paid in roubles. */
export const bill = (refs: CorrectionRefs, occurredOn: string, usd: bigint, rub: bigint) =>
  spend(refs, occurredOn, usd, { currency: 'USD', paidAmount: rub, paidCurrency: 'RUB' })

export const correct = (operation: number, changes: OperationChanges, reason = 'ошибка ввода') =>
  correctOperation(APPROVER, operation, { reason, changes })

/** A posting straight into the ledger, for what only an old operation can be. */
export const recordRaw = recordOperation

// ── every figure there is ────────────────────────────────────────────────────

/** Keys that say WHICH row a figure stands on or how many rows are listed, not how much. */
const IDENTITY = new Set([
  'operationId',
  'requestItemId',
  'operations',
  'before',
  'candidates',
  'slot',
])

function plain(value: unknown): unknown {
  if (typeof value === 'bigint') return `${value}n`
  if (value instanceof Map) return [...value].map(plain)
  if (Array.isArray(value)) return value.map(plain)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, one]) => !IDENTITY.has(key) && typeof one !== 'function')
      .map(([key, one]) => [key, plain(one)]),
  )
}

/**
 * Every balance, current money, what is owed, and every figure of the dashboard and of
 * the register's totals, in the budget's currency and in another one.
 */
export async function everyFigure() {
  const register = async (group: 'month' | 'article') => {
    const { totals, groups, panel } = await getOperationsRegister(MEMBER, {
      ...DEFAULT_REGISTER_ADDRESS,
      group,
      size: 200,
      filters: EMPTY_REGISTER_FILTERS,
    })
    return { totals, groups, panel }
  }
  return plain({
    // A system account is made on first need, so an empty one says nothing.
    balances: (await accountBalances())
      .filter(({ balance }) => balance !== 0n)
      .map(({ name, balance }) => [name, balance])
      .sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
    money: await currentMoneyOverview(),
    moneyInDollars: await currentMoneyOverview('USD'),
    debts: (await liabilityBalances()).map(({ memberId, currency, balance }) => [
      memberId,
      currency,
      balance,
    ]),
    dashboard: await getBudgetDashboard(MEMBER, { period: 'all', currency: 'RUB' }),
    dashboardInDollars: await getBudgetDashboard(MEMBER, { period: 'all', currency: 'USD' }),
    byMonth: await register('month'),
    byArticle: await register('article'),
  })
}
