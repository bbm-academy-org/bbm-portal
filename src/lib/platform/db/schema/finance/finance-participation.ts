/**
 * `core.finance_participation` — who takes part in which project, as what and in
 * which period (spec 748, issue #748).
 *
 * The row says `kind`, never «role»: a role is a sign-in permission and a job
 * title here already, and a participation is neither. It carries no share, no
 * amount and no weight of a vote (EARS-1106).
 *
 * Overlapping rows are allowed on purpose: an overlap cannot give a second vote
 * (EARS-1104/1130), so there is no exclusion constraint to look for. A row is
 * ended once or cancelled, never deleted (EARS-1110/1112).
 *
 * `member_id` has no drizzle reference: its FK to `core.member(id)` is written by
 * hand in the migration (ADR-004 §6).
 */
import { sql } from 'drizzle-orm'
import { check, date, integer, serial, text, timestamp } from 'drizzle-orm/pg-core'

import { core } from '../core'
import { auditColumns } from '../audit-columns'
import { financeProject } from './finance-project'

/** The four roles, in the owner's order (EARS-1101). */
export const FINANCE_PARTICIPATION_KINDS = [
  'investor',
  'author',
  'co_author',
  'contractor',
] as const
export type FinanceParticipationKind = (typeof FINANCE_PARTICIPATION_KINDS)[number]

export const financeParticipation = core.table(
  'finance_participation',
  {
    id: serial('id').primaryKey(),
    /** FK → `core.member(id)` ON DELETE RESTRICT, added as SQL in the migration. */
    memberId: integer('member_id').notNull(),
    projectId: integer('project_id')
      .notNull()
      .references(() => financeProject.id, { onDelete: 'restrict' }),
    kind: text('kind').$type<FinanceParticipationKind>().notNull(),
    /** Moscow calendar days; both belong to the period (EARS-1103). */
    startsOn: date('starts_on', { mode: 'string' }).notNull(),
    /** Null — until further notice (EARS-1101). */
    endsOn: date('ends_on', { mode: 'string' }),
    /** In words: who decided it and when (EARS-1101). */
    basis: text('basis').notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    ...auditColumns(),
  },
  (table) => [
    check(
      'finance_participation_kind_allowed',
      sql`${table.kind} in ('investor', 'author', 'co_author', 'contractor')`,
    ),
    check('finance_participation_period_ordered', sql`${table.endsOn} >= ${table.startsOn}`),
    check('finance_participation_basis_present', sql`length(btrim(${table.basis})) > 0`),
    check(
      'finance_participation_cancel_agreement',
      sql`(${table.cancelledAt} is null and ${table.cancelReason} is null) or (${table.cancelledAt} is not null and ${table.cancelReason} is not null and length(btrim(${table.cancelReason})) > 0)`,
    ),
  ],
)

export type FinanceParticipationRow = typeof financeParticipation.$inferSelect
