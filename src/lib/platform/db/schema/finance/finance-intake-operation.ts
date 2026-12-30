/**
 * `core.finance_intake_operation` — which operations an intake item has produced
 * (spec 736, Data model, migration 1; issue #389).
 *
 * `finance_intake_item.operation_id` names the one operation the item stands for
 * now, or none once it was cancelled. A correction points the item at a new
 * operation, so the old one keeps its item only here. The row says what the item
 * produced, never what is in force.
 *
 * `counterparty_id` is the payee AS IT WAS when that operation was posted. The
 * payee lives on the item and not on a posting, so without this copy correcting it
 * would silently change what the replaced operation says. Every reading of an
 * operation's payee takes it from here.
 *
 * Written by a trigger on `finance_intake_item`, not by the module: every path that
 * posts an item is covered, the still running previous release included. A row is
 * never changed or deleted.
 */
import { index, integer, serial, uniqueIndex } from 'drizzle-orm/pg-core'

import { core } from '../core'
import { auditColumns } from '../audit-columns'
import { financeCounterparty } from './finance-counterparty'
import { financeIntakeItem } from './finance-intake-item'
import { financeOperation } from './finance-operation'

export const financeIntakeOperation = core.table(
  'finance_intake_operation',
  {
    id: serial('id').primaryKey(),
    intakeItemId: integer('intake_item_id')
      .notNull()
      .references(() => financeIntakeItem.id),
    operationId: integer('operation_id')
      .notNull()
      .references(() => financeOperation.id),
    counterpartyId: integer('counterparty_id').references(() => financeCounterparty.id),
    ...auditColumns(),
  },
  (table) => [
    uniqueIndex('finance_intake_operation_operation_unique').on(table.operationId),
    index('finance_intake_operation_item_idx').on(table.intakeItemId),
  ],
)

export type FinanceIntakeOperationRow = typeof financeIntakeOperation.$inferSelect
