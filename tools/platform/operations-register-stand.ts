/**
 * Synthetic operations for the acceptance stand of the operations register (spec 736
 * §A, issue #737): every kind, a second and a third currency, reversals, an exchange, an
 * income whose rouble value is unknown, a spend dated ahead, enough rows for two pages.
 * Run after `pnpm dev:seed` on a branch database:
 *
 *   pnpm exec tsx tools/platform/operations-register-stand.ts
 *
 * Every name and amount is invented (EARS-338). It writes only through `@/lib/finance`
 * and refuses to run twice: over a finished run, and over one that stopped half-way.
 */
import {
  createAccount,
  createCategory,
  createCounterparty,
  createCurrency,
  createExpenseRequest,
  createIntakeItem,
  createProject,
  createPurpose,
  FINANCE_APPROVE_ROLE,
  FINANCE_ENTRY_ROLE,
  getOperationsRegister,
  listAccounts,
  listCategories,
  listCurrencies,
  listExpenseRequests,
  listProjects,
  markExpenseRequestPaid,
  postIntakeItem,
  reverseOperation,
  submitExpenseRequest,
  syncCbrRates,
  transitionIntakeItem,
  uploadFinanceDocument,
  type CreateIntakeItemInput,
  type FinanceActor,
} from '@/lib/finance'
import { parseRegisterAddress } from '@/lib/finance/register/address'
import { findMemberByEmail } from '@/lib/member'
import { PLATFORM_ADMIN_ROLE, PLATFORM_USER_ROLE } from '@/lib/platform/authGate'
import { closePlatformDb } from '@/lib/platform/db/client'

import { DEV_SEED_APPROVER_SLUG, DEV_SEED_MEMBERS } from './dev-seed-plan'
import { loadPlatformToolEnv } from './load-env.mjs'

/** The first thing a run writes that a second one would double. */
const FIRST_PROJECT = 'Портал'
/** The day of the last operation, a reversal; no other reversal is dated so. */
const LAST_DAY = '2026-12-02'

async function main(): Promise<void> {
  loadPlatformToolEnv()
  const database = new URL(process.env.PLATFORM_DATABASE_URL ?? '').pathname.slice(1)
  if (!/^platform_\d+$/.test(database)) throw new Error(`not a branch database: ${database}`)
  const actor: FinanceActor = {
    email: DEV_SEED_MEMBERS.find(({ slug }) => slug === DEV_SEED_APPROVER_SLUG)!.email,
    roles: [PLATFORM_ADMIN_ROLE, PLATFORM_USER_ROLE, FINANCE_APPROVE_ROLE, FINANCE_ENTRY_ROLE],
  }
  const all = { includeRetired: true }
  const projects = await listProjects(all)
  if (projects.some(({ name }) => name === FIRST_PROJECT)) {
    const last = `source=reversal&from=${LAST_DAY}&to=${LAST_DAY}`
    const { totals } = await getOperationsRegister(
      actor,
      parseRegisterAddress(new URLSearchParams(last)),
    )
    if (totals.operations === 0) {
      throw new Error(
        `an earlier run stopped half-way in ${database}: recreate this branch database and its seed, then run again`,
      )
    }
    console.log('the stand already has these operations')
    return
  }
  const member = (await findMemberByEmail(actor.email))!.id
  const currencies = new Set((await listCurrencies(all)).map(({ code }) => code))
  for (const [code, name] of [
    ['USD', 'Доллар США'],
    ['EUR', 'Евро'],
  ] as const) {
    if (!currencies.has(code)) await createCurrency(actor, { code, name, precision: 2 })
  }
  const fund = projects.find(({ isFund }) => isFund)!.id
  const project = async (name: string) => (await createProject(actor, { name })).id
  const portal = await project(FIRST_PROJECT)
  const course = await project('Курс «Старт»')
  const bank = (await listAccounts()).find(({ name }) => name === 'Основной банк')!.id
  const account = async (name: string, currency: string) =>
    (await createAccount(actor, { name, kind: 'bank', currency })).id
  const promo = await account('Карта для рекламы', 'RUB')
  const usd = await account('Карта в долларах', 'USD')
  const eur = await account('Счёт в евро', 'EUR')
  const categories = new Map((await listCategories(all)).map(({ id, name }) => [name, id]))
  const purpose = async (name: string, article: string) => {
    const categoryId =
      categories.get(article) ??
      (await createCategory(actor, { name: article, allocable: false })).id
    categories.set(article, categoryId)
    return (await createPurpose(actor, { name, categoryId, productBinding: 'forbidden' })).id
  }
  const hosting = await purpose('Аренда серверов', 'Хостинг и домены')
  const montage = await purpose('Монтаж уроков', 'Монтаж и съёмка')
  const placing = await purpose('Размещение объявлений', 'Размещение рекламы')
  const mailing = await purpose('Рассылки', 'Связь и рассылки')
  const company = async (name: string) => (await createCounterparty(actor, { name })).id
  const studio = await company('Студия «Ракурс»')
  const cloud = await company('Облако Север')
  const media = await company('Медиабаза')
  const post = await company('Почта Ласточка')
  const sales = await company('Продажи через сайт')

  for (const [day, dollar, euro] of [
    ['2026-09-30', '80.10', '91.20'],
    ['2026-10-05', '80.90', '92.00'],
    ['2026-11-03', '81.40', '95.60'],
    ['2026-12-01', '81.90', '95.10'],
  ] as const) {
    await syncCbrRates({
      from: day,
      to: day,
      fetchDaily: async () => ({
        effectiveDate: day,
        rates: [
          { currency: 'USD', nominal: 1, valueRub: dollar },
          { currency: 'EUR', nominal: 1, valueRub: euro },
        ],
      }),
    })
  }

  const file = (id: number, name: string) =>
    uploadFinanceDocument(actor, {
      filename: name,
      mime: 'application/pdf',
      bytes: Buffer.from('%PDF-1.7 synthetic'),
      kind: 'fiscal_receipt',
      intakeItemIds: [id],
    })
  const direct = async (
    input: Partial<CreateIntakeItemInput> & Pick<CreateIntakeItemInput, 'kind' | 'occurredOn'>,
    amount: number,
  ): Promise<number> => {
    const item = await createIntakeItem(actor, {
      source: 'manual',
      currency: 'RUB',
      projectId: fund,
      accountId: bank,
      amount: BigInt(Math.round(amount * 100)),
      ...input,
    } as CreateIntakeItemInput)
    await transitionIntakeItem(actor, item.id, 'submit')
    await transitionIntakeItem(actor, item.id, 'approve')
    await file(item.id, `Чек ${item.id}.pdf`)
    return (await postIntakeItem(actor, item.id)).operationId as number
  }

  await direct({ kind: 'contribution', occurredOn: '2026-10-01', memberId: member }, 900_000)
  await direct({ kind: 'transfer', occurredOn: '2026-10-02', counterAccountId: promo }, 300_000)
  await direct(
    {
      kind: 'conversion',
      occurredOn: '2026-10-05',
      counterAccountId: usd,
      paidAmount: 150_000n,
      paidCurrency: 'USD',
      feeAmount: 49_000n,
      feeCurrency: 'RUB',
    },
    122_850,
  )
  for (const month of ['2026-10', '2026-11', '2026-12']) {
    for (const [index, day] of ['03', '06', '09', '12'].entries()) {
      const on = `${month}-${day}`
      await direct(
        {
          kind: 'expense',
          occurredOn: on,
          purposeId: hosting,
          projectId: portal,
          counterpartyId: cloud,
        },
        18_640 + index * 310,
      )
      await direct(
        {
          kind: 'expense',
          occurredOn: on,
          purposeId: placing,
          projectId: course,
          counterpartyId: media,
          accountId: promo,
          ...(index === 1 ? { feeAmount: 12_000n, feeCurrency: 'RUB' } : {}),
        },
        12_800 + index * 1_700,
      )
    }
    await direct(
      {
        kind: 'expense',
        occurredOn: `${month}-08`,
        purposeId: mailing,
        projectId: portal,
        counterpartyId: post,
        accountId: usd,
        currency: 'USD',
      },
      86.5,
    )
    await direct(
      {
        kind: 'income',
        occurredOn: `${month}-10`,
        projectId: course,
        counterpartyId: sales,
      },
      148_500,
    )
  }
  // Euros that arrived as income have no known rouble cost: the income and what is
  // later bought with them are withheld, each with its reason.
  await direct(
    {
      kind: 'income',
      occurredOn: '2026-11-11',
      projectId: course,
      accountId: eur,
      currency: 'EUR',
    },
    500,
  )
  await direct(
    {
      kind: 'conversion',
      occurredOn: '2026-11-13',
      accountId: eur,
      currency: 'EUR',
      counterAccountId: bank,
      paidAmount: 940_000n,
      paidCurrency: 'RUB',
    },
    100,
  )
  const wrong = await direct(
    {
      kind: 'expense',
      occurredOn: '2026-12-04',
      purposeId: hosting,
      projectId: portal,
      counterpartyId: cloud,
    },
    186_400,
  )
  await reverseOperation(actor, wrong, { reason: 'Счёт занесён дважды' })
  await direct(
    {
      kind: 'expense',
      occurredOn: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      purposeId: hosting,
      projectId: portal,
      counterpartyId: cloud,
      accountId: usd,
      currency: 'USD',
    },
    48,
  )

  // Requests: paid from an account, paid from the member's own money, and a dollar bill
  // paid in roubles. A payment cannot be reversed until #742 (spec 736 EARS-956).
  const request = async (
    amount: bigint,
    currency: string,
    paid: { occurredOn: string; accountId?: number; paidAmount?: bigint; paidCurrency?: string },
    own = false,
  ): Promise<number> => {
    const draft = await createExpenseRequest(actor, {
      occurredOn: own ? paid.occurredOn : null,
      accountId: null,
      currency,
      amount,
      purposeId: montage,
      projectId: course,
      counterpartyId: studio,
      note: 'Монтаж уроков 7–10, один короткий урок перенесён',
      ...(own ? { alreadyPaid: true, personalFunds: true } : {}),
    })
    await submitExpenseRequest(actor, draft.id)
    await file(draft.id, 'Акт и чек, монтаж.pdf')
    const snapshot = (await listExpenseRequests(actor)).find(({ id }) => id === draft.id)!.snapshot!
    return (await markExpenseRequestPaid(actor, draft.id, { snapshot, ...paid }))
      .operationId as number
  }
  await request(9_120_000n, 'RUB', { occurredOn: '2026-12-12', accountId: bank })
  await request(4_000n, 'USD', { occurredOn: '2026-12-07' }, true)
  await request(10_000n, 'USD', {
    occurredOn: '2026-12-11',
    accountId: bank,
    paidAmount: 845_000n,
    paidCurrency: 'RUB',
  })
  const undone = await direct(
    {
      kind: 'expense',
      occurredOn: LAST_DAY,
      purposeId: hosting,
      projectId: portal,
      counterpartyId: cloud,
    },
    33_000,
  )
  await reverseOperation(actor, undone, { reason: 'Оплата не состоялась' })
  console.log('the operations are there')
}

main()
  .then(() => closePlatformDb())
  .catch(async (error: unknown) => {
    console.error(error)
    await closePlatformDb().catch(() => undefined)
    process.exit(1)
  })
