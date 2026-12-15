import { sql } from 'drizzle-orm'
import { vi } from 'vitest'

import {
  createAccount,
  createBudget,
  createCategory,
  createCurrency,
  createExpenseRequest,
  createIntakeItem,
  createProject,
  createPurpose,
  listExpenseRequests,
  markExpenseRequestPaid,
  markExpenseRequestReimbursed,
  postIntakeItem,
  recordOperation,
  reverseOperation,
  submitExpenseRequest,
  systemAccount,
  transitionIntakeItem,
  uploadFinanceDocument,
  type CreateIntakeItemInput,
  type FinanceActor,
} from '@/lib/finance'
import type { FinanceDocumentStorage } from '@/lib/finance/documents/storage'
import { syncCbrRates } from '@/lib/finance/fx/store'
import type { RegisterKind, RegisterSource } from '@/lib/finance/register/address'
import { getPlatformDb } from '@/lib/platform/db/client'

import {
  ADMIN,
  APPROVER,
  ENTRY,
  MEMBER,
  fixtureWrite,
  fundProjectId,
  seedCounterparty,
  seedMember,
  truncateFinanceTables,
} from './finance-helpers'
import { asMigrator, truncateAsFixture } from './privilege-helpers'

/**
 * A ledger for the operations register (spec 736 §A), filled through the
 * module's own doors. Each operation comes back with the facts a person would
 * state about it, so a test compares the register with them and not with a
 * second reading of the same postings.
 */
export const TODAY = '2026-12-14'
export const NEXT_WEEK = '2026-12-20'

/** Only `Date` is replaced: the database driver keeps its real timers. */
export function pinMoscowDay(day: string): void {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${day}T09:00:00Z`) })
}

const blobs = new Map<string, Buffer>()
const storage: FinanceDocumentStorage = {
  driver: 'local',
  bucket: null,
  async put(key, body) {
    blobs.set(key, Buffer.from(body))
  },
  async get(key) {
    const body = blobs.get(key)
    if (body === undefined) throw new Error(`Missing fixture object ${key}`)
    return Buffer.from(body)
  },
  async remove(key) {
    blobs.delete(key)
  },
}

export async function resetRegisterLedger(): Promise<void> {
  blobs.clear()
  await truncateFinanceTables()
  await truncateAsFixture('truncate table core.finance_fx_rate restart identity')
}

export async function storeRates(
  day: string,
  rates: Record<string, string> = { USD: '90', EUR: '100', THB: '2.5' },
): Promise<void> {
  await syncCbrRates({
    from: day,
    to: day,
    fetchDaily: async () => ({
      effectiveDate: day,
      rates: Object.entries(rates).map(([currency, valueRub]) => ({
        currency,
        nominal: 1,
        valueRub,
      })),
    }),
  })
}

export async function seedRegisterRefs(
  budget: { currency?: string; startsOn?: string } | null = {},
) {
  const entryId = await seedMember(ENTRY.email, 'Entry Clerk')
  await seedMember(APPROVER.email, 'Approver Person')
  const memberId = await seedMember(MEMBER.email, 'Plain Member')
  for (const [code, name] of [
    ['RUB', 'Рубль'],
    ['USD', 'Доллар'],
    ['THB', 'Бат'],
  ]) {
    await createCurrency(ADMIN, { code, name, precision: 2 })
  }
  const account = async (name: string, currency: string) =>
    (await createAccount(ADMIN, { name, kind: 'bank', currency })).id
  const purpose = async (name: string, categoryId: number | null) =>
    (await createPurpose(ADMIN, { name, categoryId, productBinding: 'forbidden' })).id
  // A purpose without an article can only be older than the first article (EARS-306).
  const misc = await purpose('Прочее', null)
  const services = (await createCategory(ADMIN, { name: 'Сервисы', allocable: false })).id
  const ads = (await createCategory(ADMIN, { name: 'Реклама', allocable: false })).id
  const refs = {
    memberId,
    rub: await account('Расчётный счёт', 'RUB'),
    reserve: await account('Резерв', 'RUB'),
    usd: await account('Долларовый счёт', 'USD'),
    usdReserve: await account('Долларовый резерв', 'USD'),
    services,
    ads,
    hosting: await purpose('Хостинг', services),
    banner: await purpose('Баннеры', ads),
    misc,
    school: (await createProject(ADMIN, { name: 'Школа' })).id,
    media: (await createProject(ADMIN, { name: 'Медиа' })).id,
    fund: await fundProjectId(),
    vendor: await seedCounterparty('Вендор', entryId),
    agency: await seedCounterparty('Агентство', entryId),
  }
  if (budget !== null) {
    await createBudget(APPROVER, {
      name: 'Бюджет фонда',
      limitAmount: 10_000_000n,
      currency: budget.currency ?? 'RUB',
      startsOn: budget.startsOn ?? '2026-02-01',
    })
  }
  return refs
}
export type RegisterRefs = Awaited<ReturnType<typeof seedRegisterRefs>>

/** File, approve and post one direct item — spec 339's own path for everything but a request. */
export async function direct(
  refs: RegisterRefs,
  input: Partial<CreateIntakeItemInput> & Pick<CreateIntakeItemInput, 'kind' | 'amount'>,
): Promise<number> {
  const item = await createIntakeItem(ENTRY, {
    source: 'manual',
    currency: 'RUB',
    projectId: refs.fund,
    occurredOn: '2026-02-10',
    accountId: refs.rub,
    ...input,
  } as Parameters<typeof createIntakeItem>[1])
  await transitionIntakeItem(ENTRY, item.id, 'submit')
  await transitionIntakeItem(APPROVER, item.id, 'approve')
  await receipt(item.id)
  return (await postIntakeItem(APPROVER, item.id)).operationId as number
}

export async function receipt(itemId: number): Promise<void> {
  await uploadFinanceDocument(
    ENTRY,
    {
      filename: `receipt-${itemId}.pdf`,
      mime: 'application/pdf',
      bytes: Buffer.from(`%PDF-1.7 receipt ${itemId}`),
      kind: 'fiscal_receipt',
      intakeItemIds: [itemId],
    },
    storage,
  )
}

export async function snapshotOf(id: number): Promise<string> {
  const row = (await listExpenseRequests(APPROVER)).find((candidate) => candidate.id === id)
  if (row?.snapshot == null) throw new Error(`request #${id} carries no snapshot`)
  return row.snapshot
}

/** A member's request, paid: the item and the operation that paid it. */
export async function paidRequest(
  refs: RegisterRefs,
  input: Partial<Parameters<typeof createExpenseRequest>[1]> & { amount: bigint },
  paid: { occurredOn: string; accountId?: number; paidAmount?: bigint; paidCurrency?: string },
  actor: FinanceActor = MEMBER,
): Promise<{ item: number; operation: number }> {
  const draft = await createExpenseRequest(actor, {
    occurredOn: null,
    accountId: null,
    currency: 'RUB',
    purposeId: refs.hosting,
    projectId: refs.school,
    counterpartyId: refs.vendor,
    ...input,
  })
  await submitExpenseRequest(actor, draft.id)
  const done = await markExpenseRequestPaid(APPROVER, draft.id, {
    snapshot: await snapshotOf(draft.id),
    ...paid,
  })
  return { item: draft.id, operation: done.operationId as number }
}

export async function reimburse(
  request: number,
  paid: { occurredOn: string; accountId: number; amount: bigint; agentFeeAmount?: bigint },
): Promise<void> {
  await markExpenseRequestReimbursed(APPROVER, request, {
    snapshot: await snapshotOf(request),
    ...paid,
  })
}

/** A repayment that names no debt: how part of one is repaid. */
export async function repayPart(
  refs: RegisterRefs,
  occurredOn: string,
  accountId: number,
  currency: string,
  amount: bigint,
): Promise<number> {
  const debt = await systemAccount(ADMIN, 'liability', currency)
  const recorded = await recordOperation(APPROVER, {
    occurredOn,
    source: 'manual',
    postings: [
      { accountId: debt.id, amount, currency, memberId: refs.memberId },
      { accountId, amount: -amount, currency },
    ],
  })
  return recorded.id
}

/** What a person would say about an operation. Sums are in minor units. */
export type Told = {
  id: number
  on: string
  kind: RegisterKind
  source: RegisterSource
  article: number | 'none' | 'income' | 'internal'
  project: number[]
  counterparty: number | null
  accounts: number[]
  currencies: string[]
  words: string
  /** Counted in the totals on `TODAY`. */
  counts: boolean
}

/**
 * One operation of every kind, with fees, a partly repaid foreign debt, a repaid
 * rouble debt, dollars paying rouble bills and debts, reversals (one of them dated ahead, one itself reversed), an
 * operation before the budget's start and two dated ahead.
 */
export async function seedRichLedger() {
  const refs = await seedRegisterRefs()
  const told: Told[] = []
  const tell = (id: number, facts: Partial<Told> & Pick<Told, 'on' | 'kind'>) => {
    told.push({
      id,
      source: 'manual',
      article: facts.kind === 'income' ? 'income' : facts.kind === 'expense' ? 'none' : 'internal',
      project: [],
      counterparty: null,
      accounts: [refs.rub],
      currencies: ['RUB'],
      words: '',
      counts: true,
      ...facts,
    })
    return id
  }
  for (const day of [
    '2026-01-10',
    '2026-02-05',
    '2026-02-10',
    '2026-03-01',
    '2026-03-05',
    '2026-03-20',
  ]) {
    await storeRates(day)
  }
  for (const day of ['2026-04-03', '2026-05-02', '2026-06-01', '2026-12-10']) {
    await storeRates(day, { USD: '95', EUR: '110', THB: '2.6' })
  }

  const contribute = async (on: string, amount: bigint) =>
    tell(
      await direct(refs, { kind: 'contribution', amount, occurredOn: on, memberId: refs.memberId }),
      { on, kind: 'contribution', project: [refs.fund], words: 'Фонд BBM' },
    )
  const early = await contribute('2026-01-10', 1_000_000n)
  const earlySpend = tell(
    await direct(refs, {
      kind: 'expense',
      amount: 7_000n,
      occurredOn: '2026-01-10',
      purposeId: refs.hosting,
      projectId: refs.school,
      counterpartyId: refs.vendor,
    }),
    {
      on: '2026-01-10',
      kind: 'expense',
      article: refs.services,
      project: [refs.school],
      counterparty: refs.vendor,
      words: 'Хостинг Сервисы Школа Вендор',
    },
  )
  await contribute('2026-02-05', 5_000_000n)

  // 100 USD for 9 000 RUB, with a 50 RUB fee.
  const bought = tell(
    await direct(refs, {
      kind: 'conversion',
      amount: 900_000n,
      paidAmount: 10_000n,
      paidCurrency: 'USD',
      counterAccountId: refs.usd,
      occurredOn: '2026-02-05',
      feeAmount: 5_000n,
      feeCurrency: 'RUB',
    }),
    {
      on: '2026-02-05',
      kind: 'conversion',
      project: [refs.fund],
      accounts: [refs.rub, refs.usd],
      currencies: ['RUB', 'USD'],
      words: 'Фонд BBM',
    },
  )
  const subscription = await paidRequest(
    refs,
    { amount: 1_000n, currency: 'USD', note: 'Секретная заметка' },
    { occurredOn: '2026-02-10', accountId: refs.usd },
  )
  tell(subscription.operation, {
    on: '2026-02-10',
    kind: 'expense',
    source: 'request',
    article: refs.services,
    project: [refs.school],
    counterparty: refs.vendor,
    accounts: [refs.usd],
    currencies: ['USD'],
    words: 'Хостинг Сервисы Школа Вендор Секретная заметка',
  })
  const banner = tell(
    await direct(refs, {
      kind: 'expense',
      amount: 30_000n,
      occurredOn: '2026-02-10',
      purposeId: refs.banner,
      projectId: refs.media,
      counterpartyId: refs.agency,
      feeAmount: 1_000n,
      feeCurrency: 'RUB',
    }),
    {
      on: '2026-02-10',
      kind: 'expense',
      article: refs.ads,
      project: [refs.media],
      counterparty: refs.agency,
      words: 'Баннеры Реклама Медиа Агентство',
    },
  )
  const misc = tell(
    await direct(refs, {
      kind: 'expense',
      amount: 20_000n,
      occurredOn: '2026-02-10',
      purposeId: refs.misc,
      projectId: refs.media,
      feeAmount: 500n,
      feeCurrency: 'RUB',
    }),
    {
      on: '2026-02-10',
      kind: 'expense',
      project: [refs.media],
      words: 'Прочее Медиа',
    },
  )
  const transfer = tell(
    await direct(refs, {
      kind: 'transfer',
      amount: 100_000n,
      counterAccountId: refs.reserve,
      occurredOn: '2026-03-01',
      feeAmount: 1_500n,
      feeCurrency: 'RUB',
    }),
    {
      on: '2026-03-01',
      kind: 'transfer',
      project: [refs.fund],
      accounts: [refs.rub, refs.reserve],
      words: 'Фонд BBM',
    },
  )
  // A member pays 30 USD himself; 20 of them are repaid from the dollar account.
  const ownUsd = await paidRequest(
    refs,
    {
      amount: 3_000n,
      currency: 'USD',
      occurredOn: '2026-03-05',
      alreadyPaid: true,
      personalFunds: true,
      counterpartyId: refs.agency,
    },
    { occurredOn: '2026-03-05' },
  )
  tell(ownUsd.operation, {
    on: '2026-03-05',
    kind: 'expense',
    source: 'request',
    article: refs.services,
    project: [refs.school],
    counterparty: refs.agency,
    accounts: [],
    currencies: ['USD'],
    words: 'Хостинг Сервисы Школа Агентство',
  })
  const partRepaid = tell(await repayPart(refs, '2026-03-20', refs.usd, 'USD', 2_000n), {
    on: '2026-03-20',
    kind: 'reimbursement',
    accounts: [refs.usd],
    currencies: ['USD'],
  })
  const ownRub = await paidRequest(
    refs,
    {
      amount: 5_000n,
      occurredOn: '2026-03-05',
      alreadyPaid: true,
      personalFunds: true,
      projectId: refs.fund,
    },
    { occurredOn: '2026-03-05' },
  )
  tell(ownRub.operation, {
    on: '2026-03-05',
    kind: 'expense',
    source: 'request',
    article: refs.services,
    project: [refs.fund],
    counterparty: refs.vendor,
    accounts: [],
    words: 'Хостинг Сервисы Фонд BBM Вендор',
  })
  await reimburse(ownRub.item, {
    occurredOn: '2026-03-20',
    accountId: refs.rub,
    amount: 5_000n,
  })
  const lastId = async () => Math.max(...(await ledgerIds()))
  const repaidWhole = tell(await lastId(), {
    on: '2026-03-20',
    kind: 'reimbursement',
    // A reimbursement settles a request, and is filed under its source.
    source: 'manual',
    words: '',
  })

  const spend = async (on: string, amount: bigint, counts = true, reversed?: string) => {
    const facts = {
      kind: 'expense' as const,
      article: refs.ads,
      project: [refs.media],
      words: 'Баннеры Реклама Медиа',
      counts,
    }
    const id = tell(
      await direct(refs, {
        kind: 'expense',
        amount,
        occurredOn: on,
        purposeId: refs.banner,
        projectId: refs.media,
      }),
      { on, ...facts },
    )
    if (reversed === undefined) return { id, reversal: 0 }
    const back = await reverseOperation(APPROVER, id, { occurredOn: reversed })
    tell(back.id, { on: reversed, ...facts, source: 'reversal', counts: false })
    return { id, reversal: back.id }
  }
  const cancelled = await spend('2026-04-02', 11_100n, false, '2026-04-02')
  // Reversed by mistake, and the reversal reversed: the spend stands.
  const restored = await spend('2026-04-02', 22_200n, true, '2026-04-02')
  const again = await reverseOperation(APPROVER, restored.reversal)
  tell(again.id, {
    on: '2026-04-02',
    kind: 'expense',
    source: 'reversal',
    article: refs.ads,
    project: [refs.media],
    words: 'Баннеры Реклама Медиа',
    counts: false,
  })
  const cancelledAhead = await spend('2026-05-02', 4_000n, true, NEXT_WEEK)
  const ahead = await spend(NEXT_WEEK, 7_700n, false)

  const billed = await paidRequest(
    refs,
    { amount: 1_000n, currency: 'USD' },
    { occurredOn: '2026-04-03', accountId: refs.rub, paidAmount: 95_000n, paidCurrency: 'RUB' },
  )
  tell(billed.operation, {
    on: '2026-04-03',
    kind: 'expense',
    source: 'request',
    article: refs.services,
    project: [refs.school],
    counterparty: refs.vendor,
    words: 'Хостинг Сервисы Школа Вендор',
  })
  const income = tell(
    await direct(refs, {
      kind: 'income',
      amount: 123_400n,
      occurredOn: '2026-05-02',
      projectId: refs.school,
    }),
    { on: '2026-05-02', kind: 'income', project: [refs.school], words: 'Школа' },
  )
  // 20 USD that cost 1 800 RUB are sold for 1 500: a loss of 300 RUB.
  const sold = tell(
    await direct(refs, {
      kind: 'conversion',
      amount: 2_000n,
      currency: 'USD',
      paidAmount: 150_000n,
      paidCurrency: 'RUB',
      accountId: refs.usd,
      counterAccountId: refs.rub,
      occurredOn: '2026-06-01',
    }),
    {
      on: '2026-06-01',
      kind: 'conversion',
      // An exchange without a fee spends on no project; its result is nobody's (EARS-345).
      project: [],
      accounts: [refs.usd, refs.rub],
      currencies: ['RUB', 'USD'],
    },
  )
  // Rouble bills of 1 000 paid with 10 USD that cost 900: the expense is the bill's
  // project's, the gain of 100 no project's.
  const fxSpend = async (on: string, projectId: number, project: string, counts: boolean) => {
    const { operation } = await paidRequest(
      refs,
      { amount: 100_000n, projectId },
      { occurredOn: on, accountId: refs.usd, paidAmount: 1_000n, paidCurrency: 'USD' },
    )
    const facts = {
      on,
      kind: 'expense' as const,
      article: refs.services,
      project: [projectId],
      counterparty: refs.vendor,
      accounts: [refs.usd],
      currencies: ['USD'],
      words: `Хостинг Сервисы ${project} Вендор`,
      counts,
    }
    tell(operation, { ...facts, source: 'request' })
    return { operation, facts }
  }
  const fxPaid = (await fxSpend('2026-06-02', refs.school, 'Школа', true)).operation
  const fxCancelled = await fxSpend('2026-06-03', refs.media, 'Медиа', false)
  tell((await reverseOperation(APPROVER, fxCancelled.operation)).id, {
    ...fxCancelled.facts,
    source: 'reversal',
  })
  // Rouble debts of 500 repaid in dollars: 6 USD that cost 540, and 1 USD of fee on top once.
  const fxRepaid = async (projectId: number, project: string, amount: bigint, fee?: bigint) => {
    const own = await paidRequest(
      refs,
      {
        amount: 50_000n,
        occurredOn: '2026-06-04',
        alreadyPaid: true,
        personalFunds: true,
        projectId,
        counterpartyId: refs.agency,
      },
      { occurredOn: '2026-06-04' },
    )
    tell(own.operation, {
      on: '2026-06-04',
      kind: 'expense',
      source: 'request',
      article: refs.services,
      project: [projectId],
      counterparty: refs.agency,
      accounts: [],
      words: `Хостинг Сервисы ${project} Агентство`,
    })
    await reimburse(own.item, {
      occurredOn: '2026-06-05',
      accountId: refs.usd,
      amount,
      ...(fee === undefined ? {} : { agentFeeAmount: fee }),
    })
    return tell(await lastId(), {
      on: '2026-06-05',
      kind: 'reimbursement',
      project: fee === undefined ? [] : [refs.fund],
      accounts: [refs.usd],
      currencies: ['USD'],
      words: fee === undefined ? '' : 'Фонд BBM',
    })
  }
  const fxRepaidBare = await fxRepaid(refs.media, 'Медиа', 600n)
  const fxRepaidWithFee = await fxRepaid(refs.school, 'Школа', 700n, 100n)
  return {
    refs,
    told,
    ops: {
      early,
      earlySpend,
      bought,
      subscription,
      banner,
      misc,
      transfer,
      ownUsd,
      partRepaid,
      ownRub,
      repaidWhole,
      cancelled,
      restored,
      again: again.id,
      cancelledAhead,
      ahead: ahead.id,
      billed,
      income,
      sold,
      fxPaid,
      fxRepaidBare,
      fxRepaidWithFee,
    },
  }
}

export async function ledgerIds(): Promise<number[]> {
  const result = await getPlatformDb().execute(
    sql`select id from core.finance_operation order by id`,
  )
  return (result.rows as { id: number }[]).map((row) => Number(row.id))
}

/**
 * Copies of recorded operations, each copy `daysApart` days earlier than the one
 * before: the size a ledger reaches in years, which the module's doors would take
 * hours to write. The copies keep postings, steps and the intake item.
 */
export async function cloneOperations(
  sources: readonly number[],
  copies: number,
  daysApart: number,
): Promise<void> {
  const among = sql.join(
    sources.map((id) => sql`${id}`),
    sql`, `,
  )
  await fixtureWrite(async (tx) => {
    await tx.execute(sql`
      create temporary table copied on commit drop as
        select o.id as old, g.k, (select max(id) from core.finance_operation)
                 + row_number() over (order by g.k, o.id) as id
          from core.finance_operation o cross join generate_series(1, ${copies}::int) g(k)
         where o.id in (${among})`)
    await tx.execute(sql`
      insert into core.finance_operation (id, occurred_on, purpose_id, source, backdated)
      select c.id, o.occurred_on - c.k * ${daysApart}::int, o.purpose_id, o.source, o.backdated
        from copied c join core.finance_operation o on o.id = c.old order by c.id`)
    await tx.execute(sql`
      insert into core.finance_conversion_step (operation_id, step_no, from_currency, to_currency, rate)
      select c.id, s.step_no, s.from_currency, s.to_currency, s.rate
        from copied c join core.finance_conversion_step s on s.operation_id = c.old
       order by c.id, s.step_no`)
    await tx.execute(sql`
      insert into core.finance_posting (operation_id, account_id, amount, currency, project_id,
                                        category_id, product_id, member_id, conversion_step_id)
      select c.id, p.account_id, p.amount, p.currency, p.project_id, p.category_id, p.product_id,
             p.member_id, t.id
        from copied c
        join core.finance_posting p on p.operation_id = c.old
        left join core.finance_conversion_step f on f.id = p.conversion_step_id
        left join core.finance_conversion_step t on t.operation_id = c.id and t.step_no = f.step_no
       order by c.id, p.id`)
    await tx.execute(sql`
      insert into core.finance_intake_item (source, kind, status, occurred_on, account_id,
             counter_account_id, amount, currency, paid_amount, paid_currency, fee_amount, fee_currency,
             purpose_id, project_id, counterparty_id, member_id, decided_by, decided_at,
             posted_by, posted_at, operation_id, created_by)
      select i.source, i.kind, i.status, i.occurred_on - c.k * ${daysApart}::int, i.account_id,
             i.counter_account_id, i.amount, i.currency, i.paid_amount, i.paid_currency, i.fee_amount,
             i.fee_currency, i.purpose_id, i.project_id, i.counterparty_id, i.member_id, i.decided_by,
             i.decided_at, i.posted_by, i.posted_at, c.id, i.created_by
        from copied c join core.finance_intake_item i on i.operation_id = c.old
       where i.source = 'manual' and i.settles_item_id is null`)
  })
  await asMigrator(async (client) => {
    await client.query(
      `select setval('core.finance_operation_id_seq', (select max(id) from core.finance_operation))`,
    )
    // What autovacuum does to a table that grew; right after a bulk load it has not yet.
    for (const table of ['operation', 'posting', 'conversion_step', 'intake_item']) {
      await client.query(`analyze core.finance_${table}`)
    }
  })
}
