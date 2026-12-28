/**
 * What is put to the vote and how people answered — spec 746 «Data model»
 * (issue #765).
 *
 * `finance_budget_proposal` is a proposal: an `initial` one sets a whole voted
 * budget, a `change` alters one in force, a `limit` sets the overall limit and so
 * sits on the root project instead of a budget. It has one vote
 * (`finance_budget_round`), open until everything in it is decided or it is
 * cancelled. An amount changed inside the vote is a new row of
 * `finance_budget_line` with its own version, moment and term (EARS-1022); an
 * answer points to the row it was given to, so it never counts for a later amount.
 *
 * `reply_days`, `round_number`, `given_up_at` and the reaction `reply_rejected`
 * belong to the earlier rules: neither read nor written, dropped by #791.
 *
 * NO RESULT IS STORED in any of these tables: it is computed from them by
 * `src/lib/finance/approval` (EARS-1031). For the same reason every moment the
 * rules read (`opened_at`, `put_at`, `voted_at`, `replied_at`, `reacted_at`,
 * `withdrawn_at`) has a column of its own without a default: the writer takes it
 * after its lock. `created_at` is the start of the transaction,
 * which can be earlier.
 *
 * Votes, replies and reactions are only ever added. The last vote counts
 * (EARS-1020) and the earlier ones stay readable (EARS-1039).
 *
 * The links to `core.member(id)` are written by hand in the migration
 * (ADR-004 §6).
 */
import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  integer,
  jsonb,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

import { core } from '../core'
import { auditColumns } from '../audit-columns'
import { financeBudget } from './finance-budget'
import { financeCategory } from './finance-category'
import { financeCurrency } from './finance-currency'
import type { FinanceParticipationKind } from './finance-participation'
import { financeProject } from './finance-project'

export const FINANCE_PROPOSAL_KINDS = ['initial', 'change', 'limit'] as const
export type FinanceProposalKind = (typeof FINANCE_PROPOSAL_KINDS)[number]

/** «Согласен», «Согласен, есть пожелание», «Возражаю», «Воздерживаюсь» (EARS-1018). */
export const FINANCE_VOTE_ANSWERS = ['yes', 'yes_with_wish', 'objection', 'abstention'] as const
export type FinanceVoteAnswer = (typeof FINANCE_VOTE_ANSWERS)[number]

/** «Снимаю возражение» (EARS-1027); `reply_rejected` is of the earlier rules (#791). */
export const FINANCE_REACTION_KINDS = ['reply_rejected', 'objection_withdrawn'] as const
export type FinanceReactionKind = (typeof FINANCE_REACTION_KINDS)[number]

export const FINANCE_MOVE_SIDES = ['article', 'reserve', 'undistributed'] as const
export type FinanceMoveSide = (typeof FINANCE_MOVE_SIDES)[number]

/** A voting role as it was held on the day the list was taken (EARS-1041). */
export type FinanceVoterRole = {
  kind: FinanceParticipationKind
  projectId: number
  projectName: string
}

export const financeBudgetProposal = core.table(
  'finance_budget_proposal',
  {
    id: serial('id').primaryKey(),
    kind: text('kind').$type<FinanceProposalKind>().notNull(),
    /** The voted budget; null for a limit proposal. */
    budgetId: integer('budget_id').references(() => financeBudget.id, { onDelete: 'restrict' }),
    /** The root project, for a limit proposal only. */
    projectId: integer('project_id').references(() => financeProject.id, { onDelete: 'restrict' }),
    /** FK → `core.member(id)` ON DELETE RESTRICT, added as SQL in the migration. */
    authorMemberId: integer('author_member_id').notNull(),
    reason: text('reason'),
    /** Initial: the money the proposal distributes, minimal units. */
    totalAmount: bigint('total_amount', { mode: 'bigint' }),
    /** Change: a raise (above zero) or a cut (below zero) of the total (EARS-1036). */
    totalChange: bigint('total_change', { mode: 'bigint' }),
    /** Change: the proposal closes the budget and has no moves (EARS-1040). */
    closesBudget: boolean('closes_budget').notNull().default(false),
    /** Limit: the new amount of the overall limit. */
    limitAmount: bigint('limit_amount', { mode: 'bigint' }),
    /** Limit, only where none is in force: the currency and the first day (EARS-1054). */
    currency: text('currency').references(() => financeCurrency.code),
    startsOn: date('starts_on', { mode: 'string' }),
    /** The five settings, copied when the vote opens (EARS-1048). */
    votingDays: integer('voting_days'),
    minVotingDays: integer('min_voting_days'),
    maxVotingDays: integer('max_voting_days'),
    /** Of the earlier rules: neither read nor written (#791). */
    replyDays: integer('reply_days'),
    reactionDays: integer('reaction_days'),
    minVoters: integer('min_voters'),
    ...auditColumns(),
  },
  (table) => [
    check(
      'finance_budget_proposal_kind_allowed',
      sql`${table.kind} in ('initial', 'change', 'limit')`,
    ),
    check(
      'finance_budget_proposal_target',
      sql`(${table.kind} = 'limit' and ${table.budgetId} is null and ${table.projectId} is not null) or (${table.kind} <> 'limit' and ${table.budgetId} is not null and ${table.projectId} is null)`,
    ),
    check(
      'finance_budget_proposal_total_amount',
      sql`(${table.kind} = 'initial' and ${table.totalAmount} is not null and ${table.totalAmount} >= 0) or (${table.kind} <> 'initial' and ${table.totalAmount} is null)`,
    ),
    check(
      'finance_budget_proposal_change_facts',
      sql`(${table.totalChange} is null or (${table.kind} = 'change' and ${table.totalChange} <> 0)) and (not ${table.closesBudget} or (${table.kind} = 'change' and ${table.totalChange} is null))`,
    ),
    check(
      'finance_budget_proposal_limit_amount',
      sql`(${table.kind} = 'limit' and ${table.limitAmount} is not null and ${table.limitAmount} > 0) or (${table.kind} <> 'limit' and ${table.limitAmount} is null)`,
    ),
    check(
      'finance_budget_proposal_first_limit',
      sql`num_nonnulls(${table.currency}, ${table.startsOn}) = 0 or (${table.kind} = 'limit' and num_nonnulls(${table.currency}, ${table.startsOn}) = 2)`,
    ),
    check(
      'finance_budget_proposal_settings_whole',
      sql`num_nonnulls(${table.votingDays}, ${table.minVotingDays}, ${table.maxVotingDays}, ${table.reactionDays}, ${table.minVoters}) in (0, 5)`,
    ),
  ],
)

/** The vote of a proposal, one for each, opened on a frozen version (EARS-1016). */
export const financeBudgetRound = core.table(
  'finance_budget_round',
  {
    id: serial('id').primaryKey(),
    proposalId: integer('proposal_id')
      .notNull()
      .references(() => financeBudgetProposal.id, { onDelete: 'restrict' }),
    /** Of the earlier rules: neither read nor written (#791). */
    roundNumber: integer('round_number'),
    /** The version it opened with: the budget's, or the overall limit's, next one. */
    versionNumber: integer('version_number').notNull(),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull(),
    /** The term chosen on opening runs to the END of this Moscow calendar day (EARS-1017). */
    deadlineOn: date('deadline_on', { mode: 'string' }).notNull(),
    /** The node and the period as voted; null for a limit proposal. */
    projectId: integer('project_id').references(() => financeProject.id, { onDelete: 'restrict' }),
    startsOn: date('starts_on', { mode: 'string' }),
    endsOn: date('ends_on', { mode: 'string' }),
    /** The moment the vote was cancelled (EARS-1021). */
    withdrawnAt: timestamp('withdrawn_at', { withTimezone: true }),
    /** Of the earlier rules: neither read nor written (#791). */
    givenUpAt: timestamp('given_up_at', { withTimezone: true }),
    ...auditColumns(),
  },
  (table) => [
    unique('finance_budget_round_one_per_number').on(table.proposalId, table.roundNumber),
    // Without a number the key above holds nothing, and a proposal has one vote.
    uniqueIndex('finance_budget_round_one_per_proposal')
      .on(table.proposalId)
      .where(sql`${table.roundNumber} is null`),
    unique('finance_budget_round_id_proposal').on(table.id, table.proposalId),
    check('finance_budget_round_number_allowed', sql`${table.roundNumber} in (1, 2)`),
    check('finance_budget_round_version_positive', sql`${table.versionNumber} > 0`),
    check(
      'finance_budget_round_subject_whole',
      sql`num_nonnulls(${table.projectId}, ${table.startsOn}, ${table.endsOn}) in (0, 3)`,
    ),
    check('finance_budget_round_period_ordered', sql`${table.endsOn} >= ${table.startsOn}`),
    check(
      'finance_budget_round_given_up_first_only',
      sql`${table.givenUpAt} is null or (${table.roundNumber} = 1 and ${table.withdrawnAt} is null)`,
    ),
  ],
)

/**
 * An article, or «Резерв», and its amount: in a draft, or frozen in a version. The latest
 * version of an article is the one voted on (EARS-1022).
 */
export const financeBudgetLine = core.table(
  'finance_budget_line',
  {
    id: serial('id').primaryKey(),
    proposalId: integer('proposal_id')
      .notNull()
      .references(() => financeBudgetProposal.id, { onDelete: 'restrict' }),
    /** Null: the line is still a draft. */
    roundId: integer('round_id'),
    /** Null: «Резерв», which names no article (EARS-1008). */
    categoryId: integer('category_id').references(() => financeCategory.id, {
      onDelete: 'restrict',
    }),
    /** The budget's version that put this amount to the vote; null in a draft. */
    versionNumber: integer('version_number'),
    /** The moment this amount was put to the vote; null in a draft. */
    putAt: timestamp('put_at', { withTimezone: true }),
    /** Its own term, to the END of this Moscow day; null in a draft and for zero (EARS-1022). */
    termEndsOn: date('term_ends_on', { mode: 'string' }),
    /** Why the author changed the amount inside the vote. */
    changeReason: text('change_reason'),
    /** The name as it read when the vote opened (EARS-1016). */
    articleName: text('article_name'),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    /** What it was before this version, where there was something. */
    amountBefore: bigint('amount_before', { mode: 'bigint' }),
    /** The author's note: an estimate in another currency, or why the amount is kept. */
    note: text('note'),
    ...auditColumns(),
  },
  (table) => [
    foreignKey({
      name: 'finance_budget_line_round_fk',
      columns: [table.roundId, table.proposalId],
      foreignColumns: [financeBudgetRound.id, financeBudgetRound.proposalId],
    }).onDelete('restrict'),
    unique('finance_budget_line_one_per_article')
      .on(table.proposalId, table.roundId, table.categoryId, table.versionNumber)
      .nullsNotDistinct(),
    unique('finance_budget_line_id_round').on(table.id, table.roundId),
    check('finance_budget_line_amount_not_negative', sql`${table.amount} >= 0`),
    check('finance_budget_line_before_not_negative', sql`${table.amountBefore} >= 0`),
    check('finance_budget_line_version_positive', sql`${table.versionNumber} > 0`),
    // A frozen line without a version is allowed for one release only: the code before
    // migration 0025 writes such lines, and a rollback may bring it back (#791).
    check(
      'finance_budget_line_version_whole',
      sql`num_nonnulls(${table.versionNumber}, ${table.putAt}) in (0, 2) and (${table.versionNumber} is null or ${table.roundId} is not null) and (${table.termEndsOn} is not null) = (${table.versionNumber} is not null and ${table.amount} > 0)`,
    ),
    check(
      'finance_budget_line_change_reason_present',
      sql`${table.changeReason} is null or (${table.versionNumber} is not null and length(btrim(${table.changeReason})) > 0)`,
    ),
    check(
      'finance_budget_line_frozen_name',
      sql`${table.roundId} is null or (${table.articleName} is not null and length(btrim(${table.articleName})) > 0)`,
    ),
  ],
)

/** An amount from one named source to one named destination, in a change proposal (EARS-1036). */
export const financeBudgetMove = core.table(
  'finance_budget_move',
  {
    id: serial('id').primaryKey(),
    proposalId: integer('proposal_id')
      .notNull()
      .references(() => financeBudgetProposal.id, { onDelete: 'restrict' }),
    sourceSide: text('source_side').$type<FinanceMoveSide>().notNull(),
    sourceCategoryId: integer('source_category_id').references(() => financeCategory.id, {
      onDelete: 'restrict',
    }),
    targetSide: text('target_side').$type<FinanceMoveSide>().notNull(),
    targetCategoryId: integer('target_category_id').references(() => financeCategory.id, {
      onDelete: 'restrict',
    }),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    ...auditColumns(),
  },
  (table) => [
    check('finance_budget_move_amount_positive', sql`${table.amount} > 0`),
    check(
      'finance_budget_move_sides_allowed',
      sql`${table.sourceSide} in ('article', 'reserve', 'undistributed') and ${table.targetSide} in ('article', 'reserve', 'undistributed')`,
    ),
    check(
      'finance_budget_move_article_named',
      sql`(${table.sourceSide} = 'article') = (${table.sourceCategoryId} is not null) and (${table.targetSide} = 'article') = (${table.targetCategoryId} is not null)`,
    ),
    check(
      'finance_budget_move_sides_differ',
      sql`${table.sourceSide} <> ${table.targetSide} or ${table.sourceCategoryId} is distinct from ${table.targetCategoryId}`,
    ),
  ],
)

/** The voter list, taken when the vote opens and never changed (EARS-1041). */
export const financeBudgetVoter = core.table(
  'finance_budget_voter',
  {
    id: serial('id').primaryKey(),
    proposalId: integer('proposal_id')
      .notNull()
      .references(() => financeBudgetProposal.id, { onDelete: 'restrict' }),
    /** FK → `core.member(id)` ON DELETE RESTRICT, added as SQL in the migration. */
    memberId: integer('member_id').notNull(),
    roles: jsonb('roles').$type<FinanceVoterRole[]>().notNull(),
    ...auditColumns(),
  },
  (table) => [
    unique('finance_budget_voter_once').on(table.proposalId, table.memberId),
    check('finance_budget_voter_roles_listed', sql`jsonb_typeof(${table.roles}) = 'array'`),
  ],
)

export const financeBudgetVote = core.table(
  'finance_budget_vote',
  {
    id: serial('id').primaryKey(),
    roundId: integer('round_id')
      .notNull()
      .references(() => financeBudgetRound.id, { onDelete: 'restrict' }),
    /** Null: the one item of a change or limit proposal (EARS-1025). */
    lineId: integer('line_id'),
    voterId: integer('voter_id')
      .notNull()
      .references(() => financeBudgetVoter.id, { onDelete: 'restrict' }),
    answer: text('answer').$type<FinanceVoteAnswer>().notNull(),
    /** The wish or the reason of the objection. */
    comment: text('comment'),
    votedAt: timestamp('voted_at', { withTimezone: true }).notNull(),
    ...auditColumns(),
  },
  (table) => [
    foreignKey({
      name: 'finance_budget_vote_line_fk',
      columns: [table.lineId, table.roundId],
      foreignColumns: [financeBudgetLine.id, financeBudgetLine.roundId],
    }).onDelete('restrict'),
    check(
      'finance_budget_vote_answer_allowed',
      sql`${table.answer} in ('yes', 'yes_with_wish', 'objection', 'abstention')`,
    ),
    check(
      'finance_budget_vote_comment_present',
      sql`${table.answer} not in ('yes_with_wish', 'objection') or (${table.comment} is not null and length(btrim(${table.comment})) > 0)`,
    ),
  ],
)

/** The author's written reply to an objection; never edited, another may follow (EARS-1027). */
export const financeBudgetReply = core.table(
  'finance_budget_reply',
  {
    id: serial('id').primaryKey(),
    /** The objection: a vote whose answer is `objection`. */
    voteId: integer('vote_id')
      .notNull()
      .references(() => financeBudgetVote.id, { onDelete: 'restrict' }),
    /** FK → `core.member(id)` ON DELETE RESTRICT, added as SQL in the migration. */
    authorMemberId: integer('author_member_id').notNull(),
    body: text('body').notNull(),
    repliedAt: timestamp('replied_at', { withTimezone: true }).notNull(),
    ...auditColumns(),
  },
  (table) => [
    unique('finance_budget_reply_id_vote').on(table.id, table.voteId),
    check('finance_budget_reply_body_present', sql`length(btrim(${table.body})) > 0`),
  ],
)

/** The objector's own act on their objection (EARS-1027). */
export const financeBudgetReaction = core.table(
  'finance_budget_reaction',
  {
    id: serial('id').primaryKey(),
    voteId: integer('vote_id')
      .notNull()
      .references(() => financeBudgetVote.id, { onDelete: 'restrict' }),
    /** The reply it answers; a withdrawal may come without one. */
    replyId: integer('reply_id'),
    kind: text('kind').$type<FinanceReactionKind>().notNull(),
    reactedAt: timestamp('reacted_at', { withTimezone: true }).notNull(),
    ...auditColumns(),
  },
  (table) => [
    foreignKey({
      name: 'finance_budget_reaction_reply_fk',
      columns: [table.replyId, table.voteId],
      foreignColumns: [financeBudgetReply.id, financeBudgetReply.voteId],
    }).onDelete('restrict'),
    check(
      'finance_budget_reaction_kind_allowed',
      sql`${table.kind} in ('reply_rejected', 'objection_withdrawn')`,
    ),
    check(
      'finance_budget_reaction_rejects_a_reply',
      sql`${table.kind} <> 'reply_rejected' or ${table.replyId} is not null`,
    ),
  ],
)

export type FinanceBudgetProposalRow = typeof financeBudgetProposal.$inferSelect
export type FinanceBudgetRoundRow = typeof financeBudgetRound.$inferSelect
export type FinanceBudgetLineRow = typeof financeBudgetLine.$inferSelect
