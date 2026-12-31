import { randomUUID } from 'node:crypto'

import { sql } from 'drizzle-orm'

import {
  accountBalances,
  createAccount,
  createCategory,
  createCounterparty,
  createCurrency,
  createExpenseRequest,
  createIntakeItem,
  createProject,
  createPurpose,
  enterOperation,
  listExpenseRequests,
  listProjects,
  markExpenseRequestPaid,
  postIntakeItem,
  submitExpenseRequest,
  systemAccount,
  transitionIntakeItem,
  uploadFinanceDocument,
  type EnterOperationInput,
  type FinanceActor,
} from '@/lib/finance'
import { ensureMemberByEmail, findMemberByEmail } from '@/lib/member'
import { platformTransaction } from '@/lib/platform/db/transaction'

import { DEV_SEED_APPROVER_SLUG, DEV_SEED_MEMBERS } from '../../../tools/platform/dev-seed-plan'

/**
 * A corner of the ledger for one browser test of entry and correction (spec 736 §B/§C,
 * issue #389): a project, accounts and a CURRENCY of its own. The check of a correction
 * reads the whole pair of currencies, so a pair nobody else uses is what keeps the test
 * apart from the stand's data. All sums are in minor units, every name is invented.
 *
 * The ledger is immutable, so what a test records STAYS there. It is written only where
 * the database is one session's own: a branch database, or the stand of a cloud machine.
 * `finance-f1b.e2e.spec.ts` asserts every exchange of the seed, so on one database it runs
 * before these tests, as the alphabet has it, and not after them.
 */
const url = process.env.PLATFORM_DATABASE_URL
const database = url === undefined ? null : new URL(url)
const isOwn =
  database !== null &&
  (/^\/platform_\d+$/.test(database.pathname) || process.env.CLAUDE_CODE_REMOTE === 'true')
export const ledgerReady = Boolean(process.env.AUTH_SECRET) && isOwn
export const LEDGER_NEEDS =
  'needs AUTH_SECRET and a branch database platform_<N> (or a cloud machine): the test leaves operations behind'

const email = DEV_SEED_MEMBERS.find(({ slug }) => slug === DEV_SEED_APPROVER_SLUG)!.email
/** One person with both roles, as the owner is. */
export const BOTH: FinanceActor = {
  email,
  roles: ['platform-user', 'finance-entry', 'finance-approve'],
}
export const ENTRY: FinanceActor = { email, roles: ['platform-user', 'finance-entry'] }
export const APPROVER: FinanceActor = { email, roles: ['platform-user', 'finance-approve'] }
export const MEMBER: FinanceActor = {
  email: DEV_SEED_MEMBERS.find(({ slug }) => slug !== DEV_SEED_APPROVER_SLUG)!.email,
  roles: ['platform-user'],
}

const FIXTURE = { actorEmail: email, source: 'cli:e2e-fixture' } as const
export const PDF = Buffer.from('%PDF-1.7 synthetic')

export async function freshCorner() {
  const run = randomUUID().slice(0, 5)
  const code = `X${run.slice(0, 4).toUpperCase()}`
  await createCurrency(ENTRY, { code, name: `Валюта ${run}`, precision: 2 })
  const account = async (name: string, currency: string) => ({
    id: (await createAccount(ENTRY, { name: `${name} ${run}`, kind: 'bank', currency })).id,
    name: `${name} ${run}`,
  })
  const purpose = async (name: string) => {
    const article = `Статья ${name} ${run}`
    const categoryId = (await createCategory(ENTRY, { name: article, allocable: false })).id
    const row = await createPurpose(ENTRY, {
      name: `${name} ${run}`,
      categoryId,
      productBinding: 'forbidden',
    })
    return { id: row.id, name: row.name, article }
  }
  const project = await createProject(ENTRY, { name: `Проект ${run}` })
  const vendor = await createCounterparty(ENTRY, { name: `Пример сервиса ${run}` })
  const debtor = await platformTransaction(FIXTURE, (tx) =>
    ensureMemberByEmail(
      { email: `e2e-${run}@dev.bbm.invalid`, name: `Участник ${run}` },
      { db: tx },
    ),
  )
  const corner = {
    run,
    code,
    rub: await account('Расчётный', 'RUB'),
    rub2: await account('Запасной', 'RUB'),
    foreign: await account('Валютный', code),
    hosting: await purpose('Хостинг'),
    banner: await purpose('Реклама'),
    project: { id: project.id, name: project.name },
    vendor: { id: vendor.id, name: vendor.name },
    debtor: { id: debtor.id, name: debtor.name },
    fund: (await listProjects()).find(({ isFund }) => isFund)!.id,
    member: (await findMemberByEmail(email))!,
  }

  const store = async (intakeItemIds: number[] = []) =>
    (
      await uploadFinanceDocument(ENTRY, {
        filename: 'чек.pdf',
        mime: 'application/pdf',
        bytes: PDF,
        kind: 'fiscal_receipt',
        intakeItemIds,
      })
    ).id
  const enter = async (input: Omit<EnterOperationInput, 'entryKey'>): Promise<number> => {
    const outcome = await enterOperation(BOTH, {
      ...input,
      entryKey: randomUUID(),
      documentIds: [await store()],
      confirmSimilar: true,
    })
    if (outcome.status !== 'recorded' || outcome.item.operationId === null) {
      throw new Error('the operation of the fixture was not posted')
    }
    return outcome.item.operationId
  }
  const spend = (occurredOn: string, amount: bigint, patch: Partial<EnterOperationInput> = {}) =>
    enter({
      kind: 'expense',
      occurredOn,
      accountId: corner.rub.id,
      amount,
      currency: 'RUB',
      purposeId: corner.hosting.id,
      projectId: corner.project.id,
      counterpartyId: corner.vendor.id,
      ...patch,
    })
  /** What the reconstruction of the past filed and posted. */
  const reconstruct = async (
    input: Omit<Parameters<typeof createIntakeItem>[1], 'source' | 'sourceRef' | 'currency'>,
  ) => {
    const item = await createIntakeItem(ENTRY, {
      source: 'backfill',
      sourceRef: `e2e-${randomUUID()}`,
      currency: 'RUB',
      ...input,
    } as Parameters<typeof createIntakeItem>[1])
    await transitionIntakeItem(ENTRY, item.id, 'submit')
    await transitionIntakeItem(APPROVER, item.id, 'approve')
    await store([item.id])
    const posted = await postIntakeItem(APPROVER, item.id)
    return { item: item.id, operation: posted.operationId as number }
  }

  return {
    ...corner,
    enter,
    spend,
    /** An expense filed without a document: it waits. */
    wait: async (occurredOn: string, amount: bigint) => {
      await enterOperation(ENTRY, {
        kind: 'expense',
        entryKey: randomUUID(),
        occurredOn,
        accountId: corner.rub.id,
        amount,
        currency: 'RUB',
        purposeId: corner.hosting.id,
        projectId: corner.project.id,
        counterpartyId: corner.vendor.id,
        confirmSimilar: true,
      })
    },
    /** Roubles on the account, contributed before anything else. */
    fill: (amount = 10_000_000n) =>
      enter({
        kind: 'contribution',
        occurredOn: '2026-01-10',
        accountId: corner.rub.id,
        amount,
        currency: 'RUB',
        memberId: corner.member.id,
      }),
    /** The corner's own money bought for roubles, or sold for them. */
    buy: (occurredOn: string, roubles: bigint, bought: bigint) =>
      enter({
        kind: 'conversion',
        occurredOn,
        accountId: corner.rub.id,
        counterAccountId: corner.foreign.id,
        amount: roubles,
        currency: 'RUB',
        paidAmount: bought,
        paidCurrency: code,
      }),
    sell: (occurredOn: string, sold: bigint, roubles: bigint) =>
      enter({
        kind: 'conversion',
        occurredOn,
        accountId: corner.foreign.id,
        counterAccountId: corner.rub.id,
        amount: sold,
        currency: code,
        paidAmount: roubles,
        paidCurrency: 'RUB',
      }),
    spendForeign: (occurredOn: string, amount: bigint, patch: Partial<EnterOperationInput> = {}) =>
      spend(occurredOn, amount, { accountId: corner.foreign.id, currency: code, ...patch }),
    /** A spend the member paid for, with no request behind it. */
    debt: (occurredOn: string, amount: bigint) =>
      reconstruct({
        kind: 'expense',
        occurredOn,
        amount,
        purposeId: corner.hosting.id,
        projectId: corner.project.id,
        counterpartyId: corner.vendor.id,
        memberId: corner.debtor.id,
        alreadyPaid: true,
        personalFunds: true,
      }),
    repay: async (occurredOn: string, amount: bigint, settlesItemId: number | null = null) =>
      reconstruct({
        kind: 'transfer',
        occurredOn,
        amount,
        accountId: corner.rub.id,
        counterAccountId: (await systemAccount(ENTRY, 'liability', 'RUB')).id,
        memberId: corner.debtor.id,
        projectId: corner.fund,
        settlesItemId,
      }),
    paidRequest: async (occurredOn: string, amount: bigint) => {
      const draft = await createExpenseRequest(BOTH, {
        occurredOn: null,
        accountId: null,
        currency: 'RUB',
        amount,
        purposeId: corner.hosting.id,
        projectId: corner.project.id,
        counterpartyId: corner.vendor.id,
      })
      await submitExpenseRequest(BOTH, draft.id)
      const { snapshot } = (await listExpenseRequests(BOTH)).find(({ id }) => id === draft.id)!
      const paid = await markExpenseRequestPaid(BOTH, draft.id, {
        snapshot: snapshot!,
        occurredOn,
        accountId: corner.rub.id,
      })
      return paid.operationId as number
    },
    /**
     * A reversal as the ledger may hold it from before spec 736: the item behind the
     * operation still says «posted». The module no longer makes one.
     */
    reverseAsBefore736: (operationId: number) =>
      platformTransaction(FIXTURE, async (tx) => {
        const made = await tx.execute(sql`
          insert into core.finance_operation (occurred_on, purpose_id, source, backdated, reverses)
          select occurred_on, purpose_id, 'reversal', backdated, id
            from core.finance_operation where id = ${operationId} returning id`)
        const { id } = made.rows[0] as { id: number }
        await tx.execute(sql`
          insert into core.finance_posting
                 (operation_id, account_id, amount, currency, project_id, category_id, product_id,
                  member_id, conversion_step_id)
          select ${id}, account_id, -amount, currency, project_id, category_id, product_id,
                 member_id, conversion_step_id
            from core.finance_posting where operation_id = ${operationId} order by id`)
      }),
    balance: async (accountId: number) =>
      (await accountBalances()).find((one) => one.accountId === accountId)?.balance ?? 0n,
  }
}
export type Corner = Awaited<ReturnType<typeof freshCorner>>
