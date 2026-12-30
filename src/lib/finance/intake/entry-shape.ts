/**
 * The operation entered by hand as such: its fields, which kind asks for which, and what
 * is wrong with it before any directory is asked — spec 736 EARS-921, 922, 945 (issue
 * #389). PURE: the form imports it to name every empty field at once, in the words the
 * module refuses with (`./entry-rules.ts`), so the two cannot differ.
 */
import type { FinanceIntakeKind } from '@/lib/platform/db/schema/finance/finance-intake-item'

import { FinanceRefusal } from '../core/errors'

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

export const FIELD_LABELS: Record<OperationField, string> = {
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

/** A field this kind does not have is refused, not dropped: the caller believes it took effect. */
export function assertFieldOfKind(kind: FinanceIntakeKind, field: OperationField): void {
  if (FIELDS_OF_KIND[kind].includes(field)) return
  throw new FinanceRefusal(
    kind === 'income' && field === 'purposeId'
      ? 'У дохода нет статьи и назначения: статьи доходов появятся вместе с отчётом о прибылях и ' +
          'убытках (EARS-926).'
      : `Поле «${FIELD_LABELS[field]}» у ${KIND_LABELS[kind]} не заполняется (EARS-922).`,
    { field },
  )
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** One amount stays one amount: a second one that repeats the first is dropped. */
export function normalizeValues<T extends GivenValues>(values: T): T {
  const { paidAmount, paidCurrency, amount, currency } = values
  if (paidCurrency !== currency || paidAmount !== amount) return values
  return { ...values, paidAmount: null, paidCurrency: null }
}

/** An operation as it is being filled in: what every kind needs may still be missing. */
export type GivenValues = Omit<OperationValues, 'occurredOn' | 'amount' | 'currency'> & {
  occurredOn: string | null
  amount: bigint | null
  currency: string | null
}

export type ShapeFault = { field: OperationField; message: string }

export type ShapeRules = {
  /** Values the operation already had (EARS-946). */
  kept?: ReadonlySet<OperationField>
  /** A member paid with their own funds, as a corrected operation may say (EARS-945). */
  personalFunds?: boolean
}

/**
 * What is missing or impossible in the operation itself, before any directory is asked:
 * at most one fault a field, in the order the module refuses by. A form shows them all at
 * once; the module refuses by the first.
 */
export function shapeFaults(
  kind: FinanceIntakeKind,
  values: GivenValues,
  { kept = new Set(), personalFunds = false }: ShapeRules = {},
): ShapeFault[] {
  const faults: ShapeFault[] = []
  const fault = (field: OperationField, message: string) => {
    if (!faults.some((one) => one.field === field)) faults.push({ field, message })
  }
  if (values.amount === null) fault('amount', 'Укажите сумму.')
  if (values.currency === null || values.currency.trim() === '') {
    fault('currency', 'Укажите валюту.')
  }
  if (values.occurredOn === null) fault('occurredOn', 'Укажите дату, когда прошли деньги.')
  else if (!isCalendarDate(values.occurredOn)) {
    fault('occurredOn', `Дата «${String(values.occurredOn)}» — не день календаря (ГГГГ-ММ-ДД).`)
  }
  for (const field of ['amount', 'paidAmount', 'feeAmount'] as const) {
    const value = values[field]
    if (value !== null && (typeof value !== 'bigint' || value <= 0n)) {
      fault(field, `${FIELD_LABELS[field]} должна быть больше нуля.`)
    }
  }
  for (const [amount, currency] of [
    ['paidAmount', 'paidCurrency'],
    ['feeAmount', 'feeCurrency'],
  ] as const) {
    if ((values[amount] === null) === (values[currency] === null)) continue
    const missing = values[amount] === null ? amount : currency
    fault(
      missing,
      `Сумма и её валюта называются вместе: не хватает поля «${FIELD_LABELS[missing]}».`,
    )
  }
  // An income recorded through the older path may hold a fee this rule refuses: it is
  // judged where the fee or the sum is entered, not when something else is corrected.
  const sumsKept = (['amount', 'currency', 'feeAmount', 'feeCurrency'] as const).every((field) =>
    kept.has(field),
  )
  if (
    kind === 'income' &&
    !sumsKept &&
    values.amount !== null &&
    values.feeAmount !== null &&
    values.feeCurrency === values.currency &&
    values.feeAmount >= values.amount
  ) {
    fault('feeAmount', 'Комиссия дохода должна быть меньше его суммы.')
  }
  if (values.accountId === null && !personalFunds) {
    fault(
      'accountId',
      kind === 'income' || kind === 'contribution'
        ? 'Укажите счёт, на который пришли деньги.'
        : 'Укажите счёт компании, с которого ушли деньги. Расход, который сотрудник оплатил сам, ' +
            'подаётся заявкой на странице заявок (EARS-959).',
    )
  }
  if (kind === 'transfer' || kind === 'conversion') {
    if (values.counterAccountId === null) {
      fault('counterAccountId', 'Укажите счёт, на который пришли деньги.')
    } else if (values.counterAccountId === values.accountId) {
      fault('counterAccountId', 'Деньги переводятся на другой счёт, а назван тот же самый.')
    }
  }
  if (kind === 'expense' && values.purposeId === null) {
    fault('purposeId', 'Укажите назначение расхода.')
  }
  if ((kind === 'expense' || kind === 'income') && values.projectId === null) {
    fault('projectId', 'Укажите проект.')
  }
  if (kind === 'contribution' && values.memberId === null && values.counterpartyId === null) {
    fault('memberId', 'Назовите, кто внёс деньги: участника или контрагента (EARS-567).')
  }
  if (kind === 'conversion' && values.paidAmount === null) {
    fault('paidAmount', 'Укажите, сколько пришло на счёт зачисления: обмен записывают обе суммы.')
  }
  if (values.paidCurrency !== null && values.paidCurrency === values.currency) {
    fault(
      kind === 'conversion' ? 'paidCurrency' : 'paidAmount',
      kind === 'conversion'
        ? 'У обмена две разные валюты; движение в одной валюте — перевод.'
        : 'Документ и списание в одной валюте: сумма одна, комиссия указывается отдельно.',
    )
  }
  return faults
}
