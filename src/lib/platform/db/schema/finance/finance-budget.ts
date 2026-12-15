/**
 * `core.finance_budget` — a spending LIMIT, never postings (spec 338 §D
 * EARS-338).
 *
 * A budget is plan, and plan stays plan until the fact happens: this row creates
 * no posting, moves no balance and sits on no account. Every figure read against
 * it (EARS-340…345) is a read model over postings, stored nowhere.
 *
 * No history table exists: each change of the limit runs through
 * `platformTransaction` with the signed-in actor, so `core.audit_event` (spec
 * 201) already records it (EARS-339). A budget is retired, never deleted.
 *
 * In v1 only the fund project carries a budget and only one unretired budget per
 * project exists (EARS-338). The fund rule is a module refusal (it needs the
 * project row); the one-unretired rule is ALSO a partial unique index, so two
 * concurrent creates cannot both land. The amount is data entered through the
 * module's handlers and appears in no migration, seed or fixture.
 *
 * Since #765 a row says its `mode` (spec 746). A `direct` row is the limit
 * described above and is all that `getLiveBudget` and its writers see. A `voted`
 * row is a budget drawn up and approved by vote: it has a last day and an author,
 * and NO amount, because what is in force is computed from its votes
 * (`src/lib/finance/approval`, EARS-1031) and stored nowhere.
 */
import { sql } from 'drizzle-orm'
import {
  bigint,
  check,
  date,
  integer,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

import { core } from '../core'
import { auditColumns } from '../audit-columns'
import { financeCurrency } from './finance-currency'
import { financeProject } from './finance-project'

export const FINANCE_BUDGET_MODES = ['direct', 'voted'] as const
export type FinanceBudgetMode = (typeof FINANCE_BUDGET_MODES)[number]

export const financeBudget = core.table(
  'finance_budget',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => financeProject.id),
    name: text('name').notNull(),
    mode: text('mode').$type<FinanceBudgetMode>().notNull().default('direct'),
    /** The limit, minimal units of `currency`; null for a `voted` row. */
    limitAmount: bigint('limit_amount', { mode: 'bigint' }),
    currency: text('currency')
      .notNull()
      .references(() => financeCurrency.code),
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    /** `direct` rows only: a voted budget closes, it is not retired (EARS-1040). */
    retiredAt: timestamp('retired_at', { withTimezone: true }),
    /** The last day of a voted budget's period, a Moscow calendar day. */
    endsOn: date('ends_on', { mode: 'string' }),
    /** FK → `core.member(id)` ON DELETE RESTRICT, added as SQL in the migration. */
    authorMemberId: integer('author_member_id'),
    /** A closing WITHOUT a vote; one by vote is read from its proposal (EARS-1040). */
    closedOn: date('closed_on', { mode: 'string' }),
    closeReason: text('close_reason'),
    ...auditColumns(),
  },
  (table) => [
    check('finance_budget_mode_allowed', sql`${table.mode} in ('direct', 'voted')`),
    check(
      'finance_budget_limit_by_mode',
      sql`(${table.mode} = 'direct' and ${table.limitAmount} is not null and ${table.limitAmount} > 0) or (${table.mode} = 'voted' and ${table.limitAmount} is null)`,
    ),
    check(
      'finance_budget_facts_by_mode',
      sql`(${table.mode} = 'direct' and num_nonnulls(${table.endsOn}, ${table.authorMemberId}, ${table.closedOn}, ${table.closeReason}) = 0) or (${table.mode} = 'voted' and ${table.endsOn} is not null and ${table.authorMemberId} is not null and ${table.retiredAt} is null)`,
    ),
    check('finance_budget_period_ordered', sql`${table.endsOn} >= ${table.startsOn}`),
    check(
      'finance_budget_close_agreement',
      sql`(${table.closedOn} is null and ${table.closeReason} is null) or (${table.closedOn} is not null and ${table.closeReason} is not null and length(btrim(${table.closeReason})) > 0)`,
    ),
    check('finance_budget_name_present', sql`length(btrim(${table.name})) > 0`),
    uniqueIndex('finance_budget_one_live_per_project')
      .on(table.projectId)
      .where(sql`${table.retiredAt} is null and ${table.mode} = 'direct'`),
  ],
)

export type FinanceBudgetRow = typeof financeBudget.$inferSelect
export type FinanceBudgetInsert = typeof financeBudget.$inferInsert
