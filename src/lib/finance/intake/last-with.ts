/**
 * The last operation in force with a counterparty — spec 736 EARS-932 (issue #389): what
 * the entry form may fill its empty fields from. One dated ahead has not happened yet and is
 * passed over; a value archived since is left out, as a new operation could not take it.
 */
import { sql } from 'drizzle-orm'

import type { FinanceIntakeKind } from '@/lib/platform/db/schema/finance/finance-intake-item'
import { platformReadTransaction } from '@/lib/platform/db/transaction'

import { budgetReadingDay } from '../budget/reading'
import { assertFinanceIntakeAccess, type FinanceActor } from '../core/actor'
import type { OperationValues } from './entry-shape'

export type LastOperationWith = {
  operationId: number
  occurredOn: string
  values: Pick<OperationValues, 'accountId' | 'purposeId' | 'projectId' | 'productId'>
}

export async function lastOperationWith(
  actor: FinanceActor,
  { kind, counterpartyId }: { kind: FinanceIntakeKind; counterpartyId: number },
): Promise<LastOperationWith | null> {
  assertFinanceIntakeAccess(actor)
  const result = await platformReadTransaction((tx) =>
    tx.execute(sql`
      select i.operation_id, i.occurred_on::text as occurred_on, a.id as account_id,
             pu.id as purpose_id, pr.id as project_id, pd.id as product_id
        from core.finance_intake_item i
        left join core.finance_account a on a.id = i.account_id and a.retired_at is null
        left join core.finance_purpose pu on pu.id = i.purpose_id and pu.retired_at is null
        left join core.finance_project pr on pr.id = i.project_id and pr.retired_at is null
        left join core.finance_product pd on pd.id = i.product_id and pd.retired_at is null
       where i.kind = ${kind} and i.counterparty_id = ${counterpartyId}
         and i.occurred_on <= ${budgetReadingDay()}::date
         and i.status = 'posted' and core.finance_operation_in_force(i.operation_id)
       order by i.occurred_on desc, i.operation_id desc
       limit 1`),
  )
  const row = result.rows[0] as Record<string, unknown> | undefined
  if (row === undefined) return null
  const id = (value: unknown) => (value === null ? null : Number(value))
  return {
    operationId: Number(row.operation_id),
    occurredOn: String(row.occurred_on),
    values: {
      accountId: id(row.account_id),
      purposeId: id(row.purpose_id),
      projectId: id(row.project_id),
      productId: id(row.product_id),
    },
  }
}
