// The audit-coverage allowlist — data, not a guard (spec
// `docs/specs/201-universal-edit-audit.md`, EARS-22, EARS-29, EARS-33).
//
// Coverage of the universal edit audit is defined BY CONSTRUCTION: every
// platform domain table in `core` carries the capture trigger, and a table that
// lands without one turns the checks red. A table leaves the audited set only
// through an explicit entry here carrying a WRITTEN rationale, reviewed in the
// diff that adds it — and the same for a column that records no value.
//
// This file is deliberately plain ESM with no imports, so BOTH readers can use
// the one source of truth instead of re-declaring it:
//
//  * `tests/int/platform/audit-coverage.int.spec.ts` — the truth-level check of
//    EARS-21, reading `pg_trigger` against the REALLY migrated database. It runs
//    in the BLOCK `platform-int` job, so the database-state half of coverage
//    blocks from day 0.
//  * `tools/lint/audit-coverage-lint.mjs` — the migration-chain guard of
//    EARS-19/EARS-20, WARN, delivered by issue #276. It reads this file rather
//    than keeping a second list that drifts.
//
// It carries no guard plumbing on purpose (it imports no `lib/guard.mjs`), so
// `guard-test-coverage` correctly does not treat it as a guard needing a spec.

/**
 * Tables of `core` that carry NO capture trigger, each with the reason.
 *
 * Both remaining entries are structural (EARS-15): the ledger would recurse into
 * itself, and drizzle's bookkeeping is not domain truth. NO product table is on
 * this list. The one that ever was — `hours_publication`, a STOP rather than an
 * exemption — left it with #275, the release EARS-33 names: its `messages`
 * column was dropped by #281 and `0006_hours_publication_audit_trigger.sql`
 * attached the trigger and deleted the entry in the same commit.
 *
 * @type {Record<string, string>}
 */
export const AUDIT_TABLE_ALLOWLIST = {
  audit_event: 'the ledger itself — a capture trigger here would recurse (EARS-15)',
  __drizzle_migrations: "drizzle's own migration bookkeeping, not domain truth (EARS-15)",
}

/**
 * Columns of an AUDITED table that record no value — `{"changed": true}` and
 * nothing else — each with the reason (EARS-16, EARS-29).
 *
 * Default-deny (EARS-27) is what makes an unnamed column SAFE; this list is what
 * makes it VISIBLE, so «no values are recorded at all because nobody updated the
 * trigger arguments» cannot pass for a working audit.
 *
 * Keyed `<table>.<column>`.
 *
 * @type {Record<string, string>}
 */
export const AUDIT_COLUMN_EXCLUSIONS = {
  'member_alias.value': 'ПДн — ст. 5 ч. 5 152-ФЗ',
  'member_alias.note': 'ПДн — ст. 5 ч. 5 152-ФЗ',
  'finance_participation.basis':
    'free text that may carry personal details — the journal says only that it changed (spec 748)',
  'finance_participation.cancel_reason':
    'free text that may carry personal details — the journal says only that it changed (spec 748)',
  'finance_budget.close_reason':
    'free text that may carry personal details — the journal says only that it changed (spec 746)',
  'finance_budget_proposal.reason':
    'free text that may carry personal details — the journal says only that it changed (spec 746)',
  'finance_budget_line.note':
    'free text that may carry personal details — the journal says only that it changed (spec 746)',
  'finance_budget_line.change_reason':
    'free text that may carry personal details — the journal says only that it changed (spec 746)',
  'finance_budget_vote.comment':
    'free text that may carry personal details — the journal says only that it changed (spec 746)',
  'finance_budget_reply.body':
    'free text that may carry personal details — the journal says only that it changed (spec 746)',
  // The two WRITE-side audit columns of `auditColumns()` (#516), excluded on
  // EVERY audited table through the `*.` form rather than 21 identical rows.
  // Both are row bookkeeping the capture function drops from the diff entirely
  // (EARS-2, extended from `updated_at` to `updated_by` by migration
  // `0016_audit_columns.sql`): naming either here would grant a value that can
  // never be written, and `updated_by` is the SAME actor the ledger row already
  // records in `audit_event.actor_email` — recording it twice would also make a
  // pure touch by a different person write a ledger row, which EARS-3 forbids.
  //
  // The two READ-side columns are deliberately NOT here: `created_at` and
  // `created_by` are immutable facts written once, and they are whitelisted BY
  // VALUE on every audited table — see `AUDIT_VALUE_WHITELIST` below.
  '*.updated_at': 'row bookkeeping — dropped from the diff entirely (EARS-2, #516)',
  '*.updated_by':
    "row bookkeeping — dropped from the diff entirely; the actor is already the ledger row's own `actor_email` (EARS-2, #516)",
}

/**
 * The rationale excusing `<table>.<column>` from the value whitelist, or
 * `undefined`.
 *
 * ONE lookup for both readers, because the `*.<column>` form above is data the
 * guard and the integration tier must read the same way — a wildcard understood
 * by one and not the other is exactly the drift this file exists to prevent.
 *
 * @param {Record<string, string>} exclusions
 * @param {string} table
 * @param {string} column
 * @returns {string | undefined}
 */
export function columnExclusionRationale(exclusions, table, column) {
  return exclusions[`${table}.${column}`] ?? exclusions[`*.${column}`]
}

/**
 * The four columns `auditColumns()` puts on every `core` table (#516, owner
 * rule, Антон, 2026-09-22) — the SQL names, in declaration order.
 *
 * Data rather than a constant inside a guard, because three readers need the
 * same list: `tools/lint/audit-columns-lint.mjs` (the BLOCK guard),
 * `tools/lint/audit-coverage-lint.mjs` (whose static parser expands the
 * `...auditColumns()` spread into these names, otherwise every table would look
 * like it had lost four columns) and
 * `tests/int/platform/audit-columns.int.spec.ts`.
 *
 * @type {string[]}
 */
export const AUDIT_COLUMNS = ['created_at', 'created_by', 'updated_at', 'updated_by']

/**
 * The two columns of `AUDIT_COLUMNS` that are IMMUTABLE once written, and are
 * therefore recorded BY VALUE in the journal on every audited table.
 *
 * @type {string[]}
 */
export const AUDIT_COLUMNS_BY_VALUE = ['created_at', 'created_by']

/**
 * `core` tables that carry NO audit columns, each with the reason.
 *
 * Structural only, and the same two absences the trigger allowlist above names:
 * the ledger's rows are events rather than entities (an `audit_event` row has
 * exactly one moment and one actor, which ARE its columns), and drizzle's
 * migration bookkeeping is not domain truth. Neither has a drizzle table file,
 * so the static guard never sees them at all — this list is what the
 * database-level check reads.
 *
 * @type {Record<string, string>}
 */
export const AUDIT_COLUMNS_EXEMPT_TABLES = {
  audit_event: 'the journal itself — its rows ARE the moment and the actor (#516)',
  __drizzle_migrations: "drizzle's own migration bookkeeping, not domain truth (#516)",
}

/**
 * The DOMAIN half of the value whitelist, table → columns, so a reader can
 * compare intent against `pg_trigger.tgargs` without parsing SQL. The MIGRATION
 * is the source of record; the exported mirror below is asserted equal to it by
 * the integration check, which is what keeps the mirror from becoming a lie.
 *
 * The two immutable audit columns are NOT repeated here — they are appended to
 * every table by `AUDIT_VALUE_WHITELIST` below, exactly as the migration
 * appends them to every attach line.
 *
 * @type {Record<string, string[]>}
 */
const DOMAIN_VALUE_WHITELIST = {
  member: ['id', 'slug', 'email', 'name', 'role', 'status', 'timezone', 'created_at'],
  member_alias: ['id', 'member_id', 'kind'],
  hours_period: ['id', 'label', 'date_from', 'date_to', 'status', 'sort_key'],
  hours_participant: ['member_id', 'fork_min', 'fork_max', 'grade', 'sort_key'],
  hours_assessment: [
    'id',
    'period_id',
    'member_id',
    'hours',
    'method',
    'weekend_hours',
    'split_percent',
    'monthly_rate',
    'hourly_rate',
    'accrual',
    'cash_amount',
    'invest_amount',
    'weekday_count',
    'saved_at',
  ],
  hours_publication: ['period_id', 'status', 'started_at', 'published_at', 'preview_fingerprint'],
  hours_publication_message: ['period_id', 'position', 'email', 'text', 'delivery', 'sent_at'],
  // The finance ledger (spec `docs/specs/338-ledger-core.md`, migration `0008`).
  // Nothing here is a person's contact data — the class EARS-17 keeps out — and
  // the amounts are exactly what an audit of a ledger is for. On the two
  // IMMUTABLE tables (`finance_operation`, `finance_posting`, EARS-313) an
  // UPDATE or a DELETE can no longer succeed at all, so what the trigger records
  // in practice is the INSERT: who recorded which fact, and when.
  finance_currency: ['code', 'name', 'precision', 'retired_at'],
  finance_account: ['id', 'name', 'kind', 'currency', 'is_system', 'retired_at'],
  finance_project: ['id', 'name', 'is_fund', 'retired_at'],
  finance_product: ['id', 'project_id', 'name', 'sale_price', 'sale_price_currency', 'retired_at'],
  // `product_binding` is whitelisted ON PURPOSE: «кто и когда сменил привязку»
  // is answered by the old/new pair, which is why spec 338 ruling 2 adds no
  // binding-change journal of its own (EARS-331/332).
  finance_purpose: ['id', 'name', 'category_id', 'product_binding', 'retired_at'],
  finance_category: ['id', 'name', 'allocable', 'retired_at'],
  finance_operation: [
    'id',
    'occurred_on',
    'purpose_id',
    'source',
    'source_ref',
    'backdated',
    'reverses',
    // The links of a correction and its reason (spec 736, #389).
    'reason',
    'replaces',
    'day_order_of',
  ],
  finance_posting: [
    'id',
    'operation_id',
    'account_id',
    'amount',
    'currency',
    'project_id',
    'category_id',
    'product_id',
    'member_id',
    'conversion_step_id',
  ],
  finance_conversion_step: [
    'id',
    'operation_id',
    'step_no',
    'from_currency',
    'to_currency',
    'rate',
  ],
  // The F2 intake spine (spec 339, #381). `finance_intake_item` is the one table
  // here that is EDITABLE by design, so its old/new pairs are the record of the
  // status machine in motion — the approval, the bounce, the refusal reason.
  // The Bank of Russia display rates (spec 339 §I, #548): public reference
  // data written only by the sync job — every column by value.
  finance_fx_rate: ['id', 'source', 'currency', 'rate_date', 'nominal', 'value_rub'],
  // The BBM budget limit (spec 338 §D EARS-338/339, #593, migration
  // `0021_finance_budget_funding`): the journal IS the limit's history, so every
  // column of a direct limit is recorded by value.
  finance_budget: [
    'id',
    'project_id',
    'name',
    'limit_amount',
    'currency',
    'starts_on',
    'retired_at',
    // A voted budget (spec 746, #765); `close_reason` is excluded above.
    'mode',
    'ends_on',
    'author_member_id',
    'closed_on',
  ],
  // Budget approval (spec 746, #765, migration `0024_finance_budget_approval`).
  // Votes are named and visible to every member (EARS-1020), so who answered what
  // is recorded by value; the free texts are excluded above.
  finance_approval_settings: [
    'id',
    'voting_days',
    'min_voting_days',
    'max_voting_days',
    'reply_days',
    'reaction_days',
    'min_voters',
  ],
  finance_budget_proposal: [
    'id',
    'kind',
    'budget_id',
    'project_id',
    'author_member_id',
    'total_amount',
    'total_change',
    'closes_budget',
    'limit_amount',
    'currency',
    'starts_on',
    'voting_days',
    'min_voting_days',
    'max_voting_days',
    'reply_days',
    'reaction_days',
    'min_voters',
  ],
  finance_budget_round: [
    'id',
    'proposal_id',
    'round_number',
    'version_number',
    'opened_at',
    'deadline_on',
    'project_id',
    'starts_on',
    'ends_on',
    'withdrawn_at',
    'given_up_at',
  ],
  finance_budget_line: [
    'id',
    'proposal_id',
    'round_id',
    'category_id',
    'article_name',
    'amount',
    'amount_before',
    // An amount changed inside the vote is a new row (migration `0025`).
    'version_number',
    'put_at',
    'term_ends_on',
  ],
  finance_budget_move: [
    'id',
    'proposal_id',
    'source_side',
    'source_category_id',
    'target_side',
    'target_category_id',
    'amount',
  ],
  finance_budget_voter: ['id', 'proposal_id', 'member_id', 'roles'],
  finance_budget_vote: ['id', 'round_id', 'line_id', 'voter_id', 'answer', 'voted_at'],
  finance_budget_reply: ['id', 'vote_id', 'author_member_id', 'replied_at'],
  finance_budget_reaction: ['id', 'vote_id', 'reply_id', 'kind', 'reacted_at'],
  // Participation roles (spec 748, #748): who holds which role, when, and the
  // moment of a cancellation. The two free-text columns are excluded above.
  finance_participation: [
    'id',
    'member_id',
    'project_id',
    'kind',
    'starts_on',
    'ends_on',
    'cancelled_at',
  ],
  // The vote module (#575, migration `0020_vote`). Non-anonymous by design — the
  // facilitator shows who voted for what — so the voter and the answer are
  // recorded by value, which is what makes a re-vote visible in the journal.
  vote_poll: ['id', 'title', 'kind', 'options', 'status', 'source_poll_id'],
  vote_ballot: ['id', 'poll_id', 'voter_email', 'choices', 'consent_answer', 'comment'],
  // The game world's work statuses (spec 633 slice 3, #639, migration
  // `0022_world_work_status`). The journal IS the status history (EARS-864), so
  // every column is recorded by value — the old and new status above all.
  world_work_status: ['id', 'world_key', 'work_id', 'status', 'status_changed_at', 'version'],
  finance_counterparty: ['id', 'name', 'created_by', 'created_at'],
  finance_purpose_proposal: [
    'id',
    'intake_item_id',
    'text',
    'proposed_by',
    'created_at',
    'resolved_purpose_id',
    'resolved_at',
  ],
  finance_intake_item: [
    'id',
    'source',
    'source_ref',
    'kind',
    'status',
    'occurred_on',
    'account_id',
    'counter_account_id',
    'amount',
    'currency',
    'paid_amount',
    'paid_currency',
    'fee_amount',
    'fee_currency',
    'purpose_id',
    'project_id',
    'product_id',
    'counterparty_id',
    'member_id',
    'note',
    'already_paid',
    'personal_funds',
    // WHAT THE SOURCE SAID (#517). In the journal's whitelist because it is the
    // row's origin and the one thing spec 339 declares immutable after submit
    // (EARS-555): a silent rewrite of it is exactly the class of change the
    // journal exists to make visible. Nothing in it is a person's contact data
    // — the class EARS-17 keeps out — it is what a Mattermost post said about
    // an expense.
    'provenance',
    'created_by',
    'decided_by',
    'decided_at',
    'refusal_reason',
    'posted_by',
    'posted_at',
    'operation_id',
    // #549: the reimbursement → settled-item link (EARS-528/544).
    'settles_item_id',
    // #389 (spec 736): the entry form's key, and the mark of an item closed by a reversal.
    'entry_key',
    'closed_by_reversal',
  ],
  // What an intake item produced, with the payee each operation was posted with
  // (spec 736, #389, migration `0027_finance_operation_correction`).
  finance_intake_operation: ['id', 'intake_item_id', 'operation_id', 'counterparty_id'],
  // Finance documents (spec 339 §D, #382). EARS-516 asks for this twice over:
  // «every document write is audited» is its own half-sentence, on top of the
  // coverage-by-construction rule. `filename` is a name a person gave a FILE,
  // not their contact data (the class EARS-17 keeps out), and `storage_key` is
  // an opaque key inside a private location — never a URL and never a
  // credential (EARS-514) — so recording it is what makes an attempt to
  // re-point a document at different bytes visible as an old/new pair. The
  // server-computed digest is the byte identity used by upload recovery, so it
  // is equally part of that provenance.
  finance_document: [
    'id',
    'storage_key',
    'content_digest',
    'filename',
    'mime',
    'size',
    'kind',
    'storage_state',
    'uploaded_by',
    'uploaded_at',
  ],
  finance_document_link: ['id', 'document_id', 'intake_item_id', 'linked_by', 'linked_at'],
}

/**
 * The value whitelist as the migration really attaches it: the per-table domain
 * columns above PLUS the two immutable audit columns, which migration
 * `0016_audit_columns.sql` appends to every attach line.
 *
 * DERIVED rather than written out 21 times — the alternative was the same two
 * strings copied into every row, where a table added later silently gets them
 * wrong. The integration tier compares this mirror to `pg_trigger.tgargs`
 * exactly, so a migration that forgot the pair on one table is still caught.
 *
 * @type {Record<string, string[]>}
 */
export const AUDIT_VALUE_WHITELIST = Object.fromEntries(
  Object.entries(DOMAIN_VALUE_WHITELIST).map(([table, columns]) => [
    table,
    [...new Set([...columns, ...AUDIT_COLUMNS_BY_VALUE])],
  ]),
)

/** A rationale that is present but says nothing is itself a finding (EARS-19). */
export function rationaleIsBlank(rationale) {
  return typeof rationale !== 'string' || rationale.trim() === ''
}
