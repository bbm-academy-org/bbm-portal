/**
 * What an operation was posted with, read back from its own postings — spec 736
 * EARS-945/946 (issue #389).
 *
 * A correction copies whatever was not changed from the OPERATION, never from the
 * intake item behind it, so this reads the ledger. It knows the shapes that
 * `../intake/posting.ts` writes and refuses any other rather than guess at it.
 */
import { sql } from 'drizzle-orm'

import type { FinanceIntakeKind } from '@/lib/platform/db/schema/finance/finance-intake-item'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { FinanceRefusal } from '../core/errors'
import type { OperationValues } from '../intake/entry-shape'

export type RecordedOperation = {
  values: OperationValues
  /** The article the expense was posted to, whatever its purpose names today. */
  categoryId: number | null
  /** The one exchange of the operation, if it has one. */
  exchange: { rate: string; result: bigint } | null
  accountIds: ReadonlySet<number>
}

type Leg = {
  accountId: number
  kind: string
  money: boolean
  amount: bigint
  currency: string
  projectId: number | null
  categoryId: number | null
  productId: number | null
  memberId: number | null
  onStep: boolean
}

export async function readRecordedOperation(
  tx: PlatformTx,
  operationId: number,
  kind: FinanceIntakeKind,
): Promise<RecordedOperation> {
  const heads = await tx.execute(sql`
    select o.occurred_on::text as occurred_on, o.purpose_id, io.counterparty_id, i.project_id
      from core.finance_operation o
      join core.finance_intake_operation io on io.operation_id = o.id
      join core.finance_intake_item i on i.id = io.intake_item_id
     where o.id = ${operationId}`)
  const postings = await tx.execute(sql`
    select p.account_id, a.kind, a.is_system, p.amount::text as amount, p.currency, p.project_id,
           p.category_id, p.product_id, p.member_id, p.conversion_step_id
      from core.finance_posting p join core.finance_account a on a.id = p.account_id
     where p.operation_id = ${operationId}
     order by p.id`)
  const steps = await tx.execute(sql`
    select from_currency, to_currency, rate from core.finance_conversion_step
     where operation_id = ${operationId} order by step_no`)

  const nullable = (value: unknown) => (value === null ? null : Number(value))
  const legs = (postings.rows as Record<string, unknown>[]).map((row): Leg => ({
    accountId: Number(row.account_id),
    kind: String(row.kind),
    money: row.is_system !== true,
    amount: BigInt(String(row.amount)),
    currency: String(row.currency),
    projectId: nullable(row.project_id),
    categoryId: nullable(row.category_id),
    productId: nullable(row.product_id),
    memberId: nullable(row.member_id),
    onStep: row.conversion_step_id !== null,
  }))
  const head = heads.rows[0] as Record<string, unknown>
  const unreadable = (): never => {
    throw new FinanceRefusal(
      `Операция #${operationId} записана не так, как её записала бы форма, поэтому поправить в ней ` +
        'отдельные поля нельзя. Сторнируйте её и введите заново.',
    )
  }
  const need = <T>(value: T | undefined): T => value ?? unreadable()
  if (steps.rows.length > 1) unreadable()

  const on = (accountKind: string) => legs.filter((leg) => leg.kind === accountKind)
  const money = legs.filter((leg) => leg.money)
  // The writer puts the bill first and the fee second.
  const spent = on('expense')
  const fee = kind === 'expense' ? spent[1] : spent[0]
  if (spent.length > (kind === 'expense' ? 2 : 1)) unreadable()

  let exchange: RecordedOperation['exchange'] = null
  let sides: { from: Leg; to: Leg } | null = null
  const step = steps.rows[0] as { from_currency: string; rate: string } | undefined
  if (step !== undefined) {
    const exchanged = on('conversion').filter((leg) => leg.onStep)
    if (exchanged.length !== 2) unreadable()
    const from = need(exchanged.find((leg) => leg.currency === step.from_currency))
    const to = need(exchanged.find((leg) => leg.currency !== step.from_currency))
    sides = { from, to }
    // A gain credits the result account.
    const result = -on('fx_result').reduce((sum, leg) => sum + leg.amount, 0n)
    exchange = { rate: step.rate, result }
  }

  const common = {
    occurredOn: String(head.occurred_on),
    counterAccountId: null,
    paidAmount: null,
    paidCurrency: null,
    feeAmount: fee?.amount ?? null,
    feeCurrency: fee?.currency ?? null,
    purposeId: nullable(head.purpose_id),
    productId: null,
    counterpartyId: nullable(head.counterparty_id),
    memberId: null,
  }
  /** A transfer names no project in the form; its fee may have been booked on one. */
  const bookedOn = fee?.projectId ?? nullable(head.project_id)
  const values = ((): OperationValues => {
    switch (kind) {
      case 'expense': {
        const bill = need(spent[0])
        return {
          ...common,
          accountId: money[0]?.accountId ?? null,
          amount: bill.amount,
          currency: bill.currency,
          ...(sides === null
            ? {}
            : { paidAmount: sides.from.amount, paidCurrency: sides.from.currency }),
          projectId: bill.projectId,
          productId: bill.productId,
          memberId: bill.memberId,
        }
      }
      case 'income': {
        const earned = need(on('income')[0])
        return {
          ...common,
          accountId: need(money[0]).accountId,
          amount: -earned.amount,
          currency: earned.currency,
          projectId: earned.projectId,
          memberId: earned.memberId,
        }
      }
      case 'contribution': {
        const given = need(on('equity')[0])
        return {
          ...common,
          accountId: need(money[0]).accountId,
          amount: -given.amount,
          currency: given.currency,
          projectId: given.projectId,
          memberId: given.memberId,
        }
      }
      case 'transfer': {
        const out = need(money.find((leg) => leg.amount < 0n))
        const into = need(money.find((leg) => leg.amount > 0n))
        return {
          ...common,
          accountId: out.accountId,
          counterAccountId: into.accountId,
          amount: into.amount,
          currency: into.currency,
          projectId: bookedOn,
        }
      }
      case 'conversion': {
        const { from, to } = sides ?? unreadable()
        return {
          ...common,
          accountId: need(money.find((leg) => leg.amount < 0n && !leg.onStep)).accountId,
          counterAccountId: need(money.find((leg) => leg.amount > 0n)).accountId,
          amount: from.amount,
          currency: from.currency,
          paidAmount: -to.amount,
          paidCurrency: to.currency,
          projectId: bookedOn,
        }
      }
    }
  })()
  return {
    values,
    categoryId: kind === 'expense' ? (spent[0]?.categoryId ?? null) : null,
    exchange,
    accountIds: new Set(legs.map((leg) => leg.accountId)),
  }
}
