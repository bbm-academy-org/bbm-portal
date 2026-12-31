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
import {
  normalizeValues,
  shapeFaults,
  type OperationField,
  type OperationValues,
  type ShapeRules,
} from './entry-shape'

const refuse = (field: OperationField, message: string): never => {
  throw new FinanceRefusal(message, { field })
}

/** Every rule of EARS-922/945 that needs the directories; the values come out normalized. */
export async function checkOperationValues(
  tx: PlatformTx,
  kind: FinanceIntakeKind,
  given: OperationValues,
  { kept = new Set(), personalFunds = false }: ShapeRules = {},
): Promise<OperationValues & { projectId: number }> {
  const values = normalizeValues(given)
  const [fault] = shapeFaults(kind, values, { kept, personalFunds })
  if (fault !== undefined) refuse(fault.field, fault.message)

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
