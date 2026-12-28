/**
 * `core.finance_approval_settings` — the numbers of the vote (spec 746
 * EARS-1047), ONE row, held to one by the CHECK on its key.
 *
 * The migration writes the row with the defaults, so the first change already
 * shows an old value; `core.audit_event` is the history and no other is kept. A
 * vote never reads this row: opening it copies the five values onto the proposal
 * (EARS-1048).
 *
 * The defaults and ranges are named in `src/lib/finance/approval/settings.ts`;
 * `tests/int/platform/finance-approval-schema.int.spec.ts` compares them with
 * the CHECKs below.
 */
import { sql } from 'drizzle-orm'
import { check, integer } from 'drizzle-orm/pg-core'

import { core } from '../core'
import { auditColumns } from '../audit-columns'

export const financeApprovalSettings = core.table(
  'finance_approval_settings',
  {
    id: integer('id').primaryKey().default(1),
    votingDays: integer('voting_days').notNull(),
    minVotingDays: integer('min_voting_days').notNull(),
    maxVotingDays: integer('max_voting_days').notNull(),
    /** Of the earlier rules: neither read nor written (#791). */
    replyDays: integer('reply_days'),
    reactionDays: integer('reaction_days').notNull(),
    minVoters: integer('min_voters').notNull(),
    ...auditColumns(),
  },
  (table) => [
    check('finance_approval_settings_single_row', sql`${table.id} = 1`),
    check('finance_approval_settings_voting_days', sql`${table.votingDays} between 2 and 180`),
    check(
      'finance_approval_settings_min_voting_days',
      sql`${table.minVotingDays} between 2 and 30`,
    ),
    check(
      'finance_approval_settings_max_voting_days',
      sql`${table.maxVotingDays} between 2 and 180`,
    ),
    check('finance_approval_settings_reply_days', sql`${table.replyDays} between 1 and 30`),
    check('finance_approval_settings_reaction_days', sql`${table.reactionDays} between 1 and 30`),
    check('finance_approval_settings_min_voters', sql`${table.minVoters} between 2 and 20`),
    check(
      'finance_approval_settings_terms_ordered',
      sql`${table.votingDays} >= ${table.minVotingDays}`,
    ),
    check(
      'finance_approval_settings_longest_term_ordered',
      sql`${table.maxVotingDays} >= ${table.votingDays}`,
    ),
  ],
)

export type FinanceApprovalSettingsRow = typeof financeApprovalSettings.$inferSelect
