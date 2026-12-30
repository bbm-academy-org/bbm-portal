/**
 * What an operation entered by hand has to say, kind by kind — spec 736 EARS-921,
 * 922, 926, 945, 959 (issue #389).
 *
 * One set of rules for entry and for correction, so a form, a route and later an agent
 * are refused the same things in the same words. Every refusal names the field.
 */
import { getMemberById } from '@/lib/member'
import { financeCounterparty } from '@/lib/platform/db/schema/finance/finance-counterparty'
import type { FinanceIntakeKind } from '@/lib/platform/db/schema/finance/finance-intake-item'
import type { PlatformTx } from '@/lib/platform/db/transaction'
import { eq } from 'drizzle-orm'

import { FinanceRefusal } from '../core/errors'
import { assertProductBinding } from '../core/invariants'
import {
  requireAccount,
  requireCurrency,
  requireFundProject,
  requireProduct,
  requireProject,
  requirePurpose,
  type FinanceAccountView,
} from '../references'

/** The facts of an operation, all sums in minor units. */
export type OperationValues = {
  occurredOn: string
  /** The company account the money left, or reached for an income and a contribution. */
  accountId: number | null
  /** Where a transfer or a conversion arrived. */
  counterAccountId: number | null
  /** What the document says; for a transfer and a conversion, what left the account. */
  amount: bigint
  currency: string
  /** What left the account where that is another currency; what a conversion brought. */
  paidAmount: bigint | null
  paidCurrency: string | null
  feeAmount: bigint | null
  feeCurrency: string | null
  purposeId: number | null
  projectId: number | null
  productId: number | null
  counterpartyId: number | null
  /** The member who contributed. */
  memberId: number | null
}
export type OperationField = keyof OperationValues

export const OPERATION_FIELDS = [
  'occurredOn',
  'accountId',
  'counterAccountId',
  'amount',
  'currency',
  'paidAmount',
  'paidCurrency',
  'feeAmount',
  'feeCurrency',
  'purposeId',
  'projectId',
  'productId',
  'counterpartyId',
  'memberId',
] as const satisfies readonly OperationField[]

const FIELD_LABELS: Record<OperationField, string> = {
  occurredOn: 'Дата',
  accountId: 'Счёт',
  counterAccountId: 'Счёт зачисления',
  amount: 'Сумма',
  currency: 'Валюта',
  paidAmount: 'Вторая сумма',
  paidCurrency: 'Валюта второй суммы',
  feeAmount: 'Комиссия',
  feeCurrency: 'Валюта комиссии',
  purposeId: 'Назначение',
  projectId: 'Проект',
  productId: 'Продукт',
  counterpartyId: 'Контрагент',
  memberId: 'Вкладчик',
}

const KIND_LABELS: Record<FinanceIntakeKind, string> = {
  expense: 'расхода',
  income: 'дохода',
  transfer: 'перевода',
  conversion: 'обмена валюты',
  contribution: 'взноса',
}

const COMMON = ['occurredOn', 'accountId', 'amount', 'currency'] as const
const FEE = ['feeAmount', 'feeCurrency'] as const
const PAID = ['paidAmount', 'paidCurrency'] as const

/** EARS-922: what each kind asks for. The rest are booked on «Фонд BBM» and name no project. */
export const FIELDS_OF_KIND: Record<FinanceIntakeKind, readonly OperationField[]> = {
  expense: [...COMMON, ...PAID, ...FEE, 'purposeId', 'projectId', 'productId', 'counterpartyId'],
  income: [...COMMON, ...FEE, 'projectId', 'counterpartyId'],
  transfer: [...COMMON, 'counterAccountId', ...FEE],
  conversion: [...COMMON, 'counterAccountId', ...PAID, ...FEE],
  contribution: [...COMMON, 'counterpartyId', 'memberId'],
}

const refuse = (field: OperationField, message: string): never => {
  throw new FinanceRefusal(message, { field })
}

/** A field this kind does not have is refused, not dropped: the caller believes it took effect. */
export function assertFieldOfKind(kind: FinanceIntakeKind, field: OperationField): void {
  if (FIELDS_OF_KIND[kind].includes(field)) return
  refuse(
    field,
    kind === 'income' && field === 'purposeId'
      ? 'У дохода нет статьи и назначения: статьи доходов появятся вместе с отчётом о прибылях и ' +
          'убытках (EARS-926).'
      : `Поле «${FIELD_LABELS[field]}» у ${KIND_LABELS[kind]} не заполняется (EARS-922).`,
  )
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** One amount stays one amount: a second one that repeats the first is dropped. */
export function normalizeValues(values: OperationValues): OperationValues {
  const { paidAmount, paidCurrency, amount, currency } = values
  if (paidCurrency !== currency || paidAmount !== amount) return values
  return { ...values, paidAmount: null, paidCurrency: null }
}

function assertShape(kind: FinanceIntakeKind, values: OperationValues, own: boolean): void {
  if (!isCalendarDate(values.occurredOn)) {
    refuse('occurredOn', `Дата «${String(values.occurredOn)}» — не день календаря (ГГГГ-ММ-ДД).`)
  }
  for (const field of ['amount', 'paidAmount', 'feeAmount'] as const) {
    const value = values[field]
    if (value === null && field !== 'amount') continue
    if (typeof value !== 'bigint' || value <= 0n) {
      refuse(field, `${FIELD_LABELS[field]} должна быть больше нуля.`)
    }
  }
  for (const [amount, currency] of [
    ['paidAmount', 'paidCurrency'],
    ['feeAmount', 'feeCurrency'],
  ] as const) {
    if ((values[amount] === null) === (values[currency] === null)) continue
    const missing = values[amount] === null ? amount : currency
    refuse(
      missing,
      `Сумма и её валюта называются вместе: не хватает поля «${FIELD_LABELS[missing]}».`,
    )
  }
  if (
    kind === 'income' &&
    values.feeAmount !== null &&
    values.feeCurrency === values.currency &&
    values.feeAmount >= values.amount
  ) {
    refuse('feeAmount', 'Комиссия дохода должна быть меньше его суммы.')
  }
  if (values.currency.trim() === '') refuse('currency', 'Укажите валюту.')
  if (values.accountId === null && !own) {
    refuse(
      'accountId',
      kind === 'income' || kind === 'contribution'
        ? 'Укажите счёт, на который пришли деньги.'
        : 'Укажите счёт компании, с которого ушли деньги. Расход, который сотрудник оплатил сам, ' +
            'подаётся заявкой на странице заявок (EARS-959).',
    )
  }
  if (kind === 'transfer' || kind === 'conversion') {
    if (values.counterAccountId === null) {
      refuse('counterAccountId', 'Укажите счёт, на который пришли деньги.')
    }
    if (values.counterAccountId === values.accountId) {
      refuse('counterAccountId', 'Деньги переводятся на другой счёт, а назван тот же самый.')
    }
  }
  if (kind === 'expense' && values.purposeId === null) {
    refuse('purposeId', 'Укажите назначение расхода.')
  }
  if ((kind === 'expense' || kind === 'income') && values.projectId === null) {
    refuse('projectId', 'Укажите проект.')
  }
  if (kind === 'contribution' && values.memberId === null && values.counterpartyId === null) {
    refuse('memberId', 'Назовите, кто внёс деньги: участника или контрагента (EARS-567).')
  }
  if (kind === 'conversion' && values.paidAmount === null) {
    refuse('paidAmount', 'Укажите, сколько пришло на счёт зачисления: обмен записывают обе суммы.')
  }
  if (values.paidCurrency !== null && values.paidCurrency === values.currency) {
    refuse(
      kind === 'conversion' ? 'paidCurrency' : 'paidAmount',
      kind === 'conversion'
        ? 'У обмена две разные валюты; движение в одной валюте — перевод.'
        : 'Документ и списание в одной валюте: сумма одна, комиссия указывается отдельно.',
    )
  }
}

export type EntryRules = {
  /** Values the operation already had: one archived since is let through (EARS-946). */
  kept?: ReadonlySet<OperationField>
  /** A member paid with their own funds, as a corrected operation may say (EARS-945). */
  personalFunds?: boolean
}

/** Every rule of EARS-922/945 that needs the directories; the values come out normalized. */
export async function checkOperationValues(
  tx: PlatformTx,
  kind: FinanceIntakeKind,
  given: OperationValues,
  { kept = new Set(), personalFunds = false }: EntryRules = {},
): Promise<OperationValues & { projectId: number }> {
  const values = normalizeValues(given)
  assertShape(kind, values, personalFunds)

  /** The row a field names. A name that is not in the directory is that field's fault. */
  const row = async <T extends { retiredAt: Date | null }>(
    field: OperationField,
    read: Promise<T>,
    name: (found: T) => string,
  ): Promise<T> => {
    let found: T
    try {
      found = await read
    } catch (error) {
      if (error instanceof FinanceRefusal) refuse(field, error.message)
      throw error
    }
    if (found.retiredAt !== null && !kept.has(field)) {
      refuse(field, `${name(found)} в архиве и для новых операций не предлагается (EARS-308).`)
    }
    return found
  }
  const share = { forShare: true }
  for (const field of ['currency', 'paidCurrency', 'feeCurrency'] as const) {
    const code = values[field]
    if (code !== null) {
      await row(field, requireCurrency(tx, code, share), (found) => `Валюта ${found.code}`)
    }
  }

  const account = async (field: 'accountId' | 'counterAccountId') => {
    const id = values[field]
    if (id === null) return null
    const found = await row(field, requireAccount(tx, id, share), (one) => `Счёт «${one.name}»`)
    if (found.isSystem) {
      refuse(
        field,
        found.kind === 'liability'
          ? 'Возврат сотруднику отмечается на странице заявок, а не вводится здесь (EARS-959).'
          : `«${found.name}» — служебный счёт: выберите счёт компании.`,
      )
    }
    return found
  }
  const from = await account('accountId')
  const to = await account('counterAccountId')
  assertAccountCurrencies(kind, values, from, to)

  if (values.purposeId !== null) {
    const purpose = await row(
      'purposeId',
      requirePurpose(tx, values.purposeId, share),
      (found) => `Назначение «${found.name}»`,
    )
    if (!kept.has('purposeId') || !kept.has('productId')) {
      try {
        assertProductBinding(purpose.productBinding, values.productId, purpose.name)
      } catch (error) {
        if (error instanceof FinanceRefusal) refuse('productId', error.message)
        throw error
      }
    }
  }
  let projectId: number
  if (values.projectId === null) projectId = (await requireFundProject(tx)).id
  else {
    projectId = values.projectId
    await row('projectId', requireProject(tx, projectId, share), (one) => `Проект «${one.name}»`)
  }
  if (values.productId !== null) {
    const product = await row(
      'productId',
      requireProduct(tx, values.productId, share),
      (found) => `Продукт «${found.name}»`,
    )
    if (product.projectId !== projectId && !(kept.has('productId') && kept.has('projectId'))) {
      refuse('productId', `Продукт «${product.name}» относится к другому проекту.`)
    }
  }
  if (values.counterpartyId !== null) {
    const [found] = await tx
      .select({ id: financeCounterparty.id })
      .from(financeCounterparty)
      .where(eq(financeCounterparty.id, values.counterpartyId))
      .for('share')
    if (found === undefined) {
      refuse('counterpartyId', `Контрагента #${values.counterpartyId} нет в справочнике.`)
    }
  }
  if (values.memberId !== null && !kept.has('memberId')) {
    if ((await getMemberById(values.memberId, { db: tx })) === null) {
      refuse('memberId', `Участника #${values.memberId} нет в реестре.`)
    }
  }
  return { ...values, projectId }
}

function assertAccountCurrencies(
  kind: FinanceIntakeKind,
  values: OperationValues,
  from: FinanceAccountView | null,
  to: FinanceAccountView | null,
): void {
  const { currency, paidCurrency, feeCurrency } = values
  if (from !== null) {
    if (kind === 'expense' && paidCurrency === null && from.currency !== currency) {
      refuse(
        'paidAmount',
        `Документ в ${currency}, а счёт «${from.name}» ведётся в ${from.currency}: укажите, ` +
          `сколько ${from.currency} списано. По курсу сумма не вычисляется.`,
      )
    }
    const charged = kind === 'expense' ? (paidCurrency ?? currency) : currency
    if (from.currency !== charged) {
      refuse(
        kind === 'expense' && paidCurrency !== null ? 'paidCurrency' : 'currency',
        `Счёт «${from.name}» ведётся в ${from.currency}, а сумма названа в ${charged}.`,
      )
    }
  }
  if (to !== null) {
    const arrived = kind === 'conversion' ? paidCurrency : currency
    if (to.currency !== arrived) {
      refuse(
        kind === 'conversion' ? 'paidCurrency' : 'counterAccountId',
        kind === 'conversion'
          ? `Счёт «${to.name}» ведётся в ${to.currency}, а пришедшая сумма названа в ${arrived}.`
          : `Счёт «${to.name}» ведётся в ${to.currency}, а перевод — в ${arrived}: перевод между ` +
              'валютами вводится как обмен.',
      )
    }
  }
  if (feeCurrency === null) return
  const feeFrom =
    kind === 'conversion' ? [currency, paidCurrency] : [from?.currency ?? paidCurrency ?? currency]
  if (!feeFrom.includes(feeCurrency)) {
    refuse(
      'feeCurrency',
      `Комиссия списывается со счёта операции, а он не ведётся в ${feeCurrency}.`,
    )
  }
}
