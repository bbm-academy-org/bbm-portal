# `core` schema — one directory per module

Layout (#125). The shape is not cosmetic: it is what makes "a module does not
touch another module's tables" a **path rule** in
[`.dependency-cruiser.cjs`](../../../../../.dependency-cruiser.cjs) rather than a
convention nobody can check. The decision, and why the rule is a group match
rather than one pair per module, is
[ADR-004 §6](../../../../../docs/adr/004-platform-persistence-foundation.md).

```
schema/
  core.ts              the pgSchema('core') handle — shared, importable by all
  <module>/tables.ts   the tables OWNED by src/lib/<module> (and src/modules/<module>)
```

**`audit-columns.ts` is the second flat file**, and it is flat for the same
reason `core.ts` is: every module spreads it. `...auditColumns()` puts the four
mandatory audit columns on a table — `created_at`, `created_by`, `updated_at`,
`updated_by` — and a table without them fails `pnpm lint:audit-columns` (BLOCK).
The rule, the stamping trigger and the actor resolution are one section of
[`../README.md`](../README.md) → «Every row carries audit columns»; the decision
is [ADR-004 A2](../../../../../docs/adr/004-platform-persistence-foundation.md).
Like the hours and finance foreign keys below, the FK from each actor column to
`core.member(id)` is written BY HAND in the migration, for the ADR-004 §6 reason
those two already state.

- **The directory name IS the module name.** `schema/hours/` belongs to
  `src/lib/hours` / `src/modules/hours`; the rule
  `module-must-not-import-foreign-tables` allows a module to import
  `schema/<its own name>/…` and nothing else under `schema/*/`.
- **`core.ts` stays flat**, outside any module directory, so every module may
  import it — that is exactly what the rule's `^…/schema/[^/]+/` shape permits.
- **No barrel.** There is deliberately no `schema/index.ts` re-exporting every
  module's tables: a barrel is a legal one-hop path from any module to any
  table, so it would defeat the rule while leaving it green.

**The first product tables live in `member/`** — `core.member` and
`core.member_alias`, the shared people registry (spec
[`docs/specs/124-hours-on-core.md`](../../../../../docs/specs/124-hours-on-core.md),
EARS-1/2/17, issue #255). Their module is `src/lib/member`, whose
`index.ts` is the ONLY door other modules use: on top of
`module-must-not-import-foreign-tables` (which guards these table files), the
member module carries its own rule pair —
`hours-must-import-member-only-via-api` and `cms-and-okr-must-not-import-member`
— because a table rule alone does not stop a module from importing another
module's internals (EARS-8).

**`hours/`** holds the four tables of the hours module (`src/lib/hours` /
`src/modules/hours`, same spec, EARS-1/3/4/5/6): `hours_period`,
`hours_participant`, `hours_assessment`, `hours_publication`. They reference
`core.member`, and those two foreign keys are written **by hand in the
migration** (`migrations/0002_hours.sql`) rather than declared in drizzle: a
`references(() => member.id)` needs the member table OBJECT, i.e. an import of
`schema/member/` from inside `schema/hours/` — the very thing ADR-004 §6 keeps
out of a module. `tests/int/platform/hours-core.int.spec.ts` reads both
constraints back out of `information_schema` (EARS-1), so the arrangement is
asserted rather than trusted. Note the consequence for future work: a
hand-written constraint is invisible to `platform:migrate:generate` (it diffs the
schema files against `meta/*_snapshot.json`, never the live database), so it is
neither dropped nor re-proposed — and it must be repeated by hand if the table is
ever recreated.

**`finance/`** holds the eleven tables of the finance module (`src/lib/finance`,
specs [`docs/specs/338-ledger-core.md`](../../../../../docs/specs/338-ledger-core.md)
and [`docs/specs/339-ledger-intake.md`](../../../../../docs/specs/339-ledger-intake.md),
issues #356 and #381): the six reference tables (`finance_currency`,
`finance_account`, `finance_project`, `finance_product`, `finance_purpose`,
`finance_category`), the three of the fact core (`finance_operation`,
`finance_posting`, `finance_conversion_step`), and the two of the intake spine
(`finance_intake_item`, `finance_counterparty` —
`migrations/0009_finance_intake_spine.sql`). Three things about them are decided in
`migrations/0008_finance_ledger_core.sql` rather than in these files, each for a
reason the file itself states: `finance_posting.member_id` → `core.member(id)` is
a hand-written FK for the same ADR-004 §6 reason the hours ones are (EARS-322);
the single fund project row is seeded there (EARS-304); and
`finance_operation` / `finance_posting` carry BEFORE UPDATE/DELETE/TRUNCATE
triggers refusing every mutation, because the fact core is append-only and its
only correction is a reversal (EARS-313). No table here stores a balance or a
capitalization — both are sums over postings, always (EARS-317).
`finance_fx_rate` (`migrations/0018_finance_fx_rate.sql`, #548) sits beside
them but outside the ledger: the Bank of Russia daily rates the requests queue
displays amounts with (spec 339 §I, EARS-552), written only by
`pnpm platform:finance:fx:sync` and read by nothing that posts, converts or
reports (EARS-553).
`finance_participation` (`migrations/0023_finance_participation.sql`, #748) is
outside the ledger too: who is an investor, author, co-author or contractor on a
project, and in which period (spec
[`748`](../../../../../docs/specs/748-participation-roles.md)). It says who may vote
and carries no money. Its `member_id` is a hand-written FK with RESTRICT; overlapping
rows are allowed on purpose, and a row is ended once or cancelled, never deleted.
The vote on a budget (`migrations/0024_finance_budget_approval.sql`, #765, spec
[`746`](../../../../../docs/specs/746-budget-approval.md)) is plan, so it posts nothing
either. `finance_budget` holds two kinds of row: a `direct` one is the overall limit, a
`voted` one is a budget approved by vote and carries NO amount. The proposals, rounds,
lines, moves, voters, votes, replies and reactions (`finance_budget_*`) are the facts;
the result, the amounts in force and the limit are computed from them by
`src/lib/finance/approval` and stored nowhere, so read them there and not from a row.
`finance_approval_settings` is one row with the numbers of the vote.

Pipeline: [`../README.md`](../README.md).
