# Platform database — `platform` / schema `core`

How to work the platform's persistence layer (#125). **This file is the operating
manual, not the decision record.** Every decision below — the separate `platform`
database and its second connection string, the exact drizzle pins and the re-pin
rule on a Payload upgrade, the pipeline's separation table, the idempotent
`CREATE SCHEMA`, the ensure step, the table-ownership boundaries and the
snapshot-before-migrate arrangement — is recorded once, with its alternatives and
its consequences, in
[**ADR-004**](../../../../docs/adr/004-platform-persistence-foundation.md). Read
that for _why_; read this for _what to run_.

Also binding: [ADR-002](../../../../docs/adr/002-repository-and-module-strategy.md)
(module boundaries), and the consolidation spec
`docs/superpowers/specs/2026-08-04-platform-consolidation-design.md` §4 «Ядро core».

## Commands

```bash
pnpm platform:migrate:generate   # diff the schema files → a new SQL migration
pnpm platform:migrate:status     # what would `platform:migrate` do next
pnpm platform:migrate            # ensure the database exists, then apply
pnpm platform:db:ensure          # the ensure step alone (idempotent)
pnpm platform:roles:ensure       # split the cluster into two roles — see below
```

**A worktree stand comes up populated, and nothing has to remember to seed it**
(#436, owner ruling 2026-09-02). `pnpm dev:db:branch` inside
`.claude/worktrees/<N>` creates `platform_<N>`, writes the worktree `.env`, then
runs `platform:migrate` and `dev:seed` — so the documented bring-up path
(`pnpm task:worktree N` → `pnpm dev:db:branch` → `PORT=<n> pnpm dev`) yields a
stand with dozens of rows and every lifecycle status by construction. An
already-branched database is refreshed by the seed alone:

```bash
pnpm dev:seed                    # 64 members, hours periods + assessments,
                                 # finance references, ledger postings,
                                 # 32 expense requests across all six spec-339
                                 # statuses, non-request intake lines, documents
pnpm dev:db:branch --no-seed     # decline a step deliberately (also --no-migrate)
```

The integration tier truncates the branch database it runs against, and vitest
gives no cross-file ordering guarantee — so although `dev-seed.int.spec.ts`
re-seeds in its own teardown, a later suite can still leave the stand empty.
**`pnpm dev:seed` is therefore a step of every `pnpm test:int` run, not a
memory:** run it after the tier finishes and before the stand is shown to
anyone. An acceptance protocol that ends with `pnpm test:int` and no re-seed
describes a stand it will not get.

It is **idempotent** — every row carries a stable identity (a member's email, a
period id, a `[seed:<slug>]` marker in an intake note, a `source_ref`), so a
rerun changes nothing; `tests/int/platform/dev-seed.int.spec.ts` asserts that as
a content digest over every seeded table. It **refuses anything it cannot
classify as a dev database** before the first statement: the predicate is
`tools/platform/dev-database-guard.mjs`, which accepts only `platform` /
`platform_<N>` on loopback, a private address literal, or a reserved
never-routable name suffix — production reaches Postgres by the compose service
name `postgres`, so a bare hostname is refused by design, and so is any
environment marked `production`.

**The predicate's boundary, stated plainly:** the host test asks «can this
NOT be production», not «is this a known dev machine». An allowlist of dev
hosts would have refused this very box, whose stand answers on
`192.168.1.115:5444`, so the accepted class is loopback, a private address
literal, and the reserved never-routable name suffixes — everything else,
including every name the guard merely fails to understand, is a refusal. That
direction has one consequence worth naming: a private literal or a `.local`
name on some OTHER estate would pass the host test too, and what stops the seed
there is the second lock (the database must be `platform` / `platform_<N>`) plus
the environment marker. `.internal` was removed from the accepted suffixes for
exactly that reason — it is reserved nowhere and is how several hosting stacks
spell private production DNS, which is the one name class where «not routable
from outside» and «not production» come apart. `.local` stays: it is mDNS,
link-local by definition, and it is how the reference dev-stand recipe spells
this estate's Postgres host (`infra/dev-stand/compose.core.yml`). The fixtures themselves are pure data in
`tools/platform/dev-seed-plan.ts`; the applier writes them through the module
APIs, so a `posted` request really walked the spec-339 status machine.

**Two roles, two connection strings** since #278 (spec 201 EARS-30, ADR-004 A1).
`PLATFORM_DATABASE_URL` is the APPLICATION's least-privilege role, which can only
`SELECT` the audit ledger `core.audit_event`; `PLATFORM_MIGRATE_DATABASE_URL` is
the role that OWNS `core` and is what every command above except
`platform:roles:ensure` connects as. An environment with no
`PLATFORM_MIGRATE_DATABASE_URL` has not been split: the tools fall back to the
application string and print the missing variable's name each time
(`resolvePlatformMigrateDatabaseUrl()` in `./config.ts` carries the full
semantics). Splitting is provisioning, not migration — a non-superuser can
neither `CREATE ROLE` nor take ownership — so `pnpm platform:roles:ensure` runs
once per environment as the container superuser named by
`PLATFORM_SUPERUSER_DATABASE_URL`, and creates exactly the two roles the two
strings name. Production's supervised version of that step:
[`deploy/README.md`](../../../../deploy/README.md) → _Splitting the platform
roles_.

Data commands left over from the `/p/hours` cutover (spec 124 EARS-14/26/27) — the
operating rules, the dataset shape and the never-commit rule live in
[`docs/runbooks/hours-core-cutover.md`](../../../../docs/runbooks/hours-core-cutover.md),
not here:

```bash
pnpm platform:member:seed  <dataset.json> [--dry-run]   # the manual member seed
pnpm platform:hours:verify <archive.json>               # the export-diff verdict
```

`pnpm platform:hours:import` was the third and is **gone**: it ran once, in the
2026-08-18 window, and #256 deleted it with the JSON store after the owner accepted
the stand. `core` is the master now, so a one-command overwrite of live rows has no
use left. The verdict command survives because the question «does `core` still hold
the document that was imported?» outlives the import — it reads the archived
`hours.json.<date>` through the frozen parser in `tools/platform/hours-json.ts`,
never writing to either side (EARS-16).

The representative dataset a finance stand is accepted on (spec 338) is seeded by
its own command — currencies, money accounts, the reference rows they need, and
five ledger operations carrying their recorded rates. It is idempotent (stable
names make a rerun a no-op), it **refuses production** (any of `NODE_ENV`,
`VERCEL_ENV`, `APP_ENV`, `DEPLOY_ENV` reading `production`), and it is opt-in —
without `FINANCE_ACCEPTANCE_SEED=1` it refuses to touch the database at all:

```bash
FINANCE_ACCEPTANCE_SEED=1 FINANCE_ACCEPTANCE_ACTOR_EMAIL=<owner@example.com> \
  pnpm platform:finance:acceptance-seed            # the finance acceptance seed
```

The game world's acceptance stand (spec 633 slice 7, #644) has its own seed of the
same shape: the work statuses that make scenarios 1, 4 and 6 reproducible. Besides
the production refusal and the `WORLD_ACCEPTANCE_SEED=1` opt-in it refuses every
world but the stand's: `WORLD_FILE=worlds/stand.yaml` of the maps repo, or, on a
stand without a token, the committed copy behind `WORLD_SOURCE=stand-fixture`
(`pnpm dev:cloud start` sets it and runs the seed itself, #812). A
rerun writes nothing that already matches and restores the acceptance start state
(scenario 4 mutates it), so run it right before an acceptance session:

```bash
WORLD_ACCEPTANCE_SEED=1 WORLD_ACCEPTANCE_ACTOR_EMAIL=<member@example.com> \
  pnpm platform:world:acceptance-seed              # the world acceptance seed
```

The team world's initial statuses are seeded ONCE on prod (#732, applied in #734, spec 633 «The
initial statuses of the team world») from a committed plan of statuses, evidence
dates, reasons and sources. Unlike the stand seed it is meant for production: it
is a dry run unless `--apply`, refuses ids that are not works of the loaded file,
writes as the inactive service member «BBMka (по встречам)» and never overwrites a
status somebody else set; a rerun writes nothing. On the prod box it runs in the
`migrate` tooling container (`deploy/README.md` conventions):

```bash
pnpm platform:world:status-seed docs/world-seeds/2026-12-11-bbm.json          # dry run
pnpm platform:world:status-seed docs/world-seeds/2026-12-11-bbm.json --apply  # writes
```

Participation roles — who is an investor, author, co-author or contractor on a
project, and so who may vote on its budget (spec
[`748`](../../../../docs/specs/748-participation-roles.md)) — are assigned by a
command until the screen of #760 exists:

```bash
pnpm platform:finance:participation <name>.participation.jsonl          # dry run
pnpm platform:finance:participation <name>.participation.jsonl --apply  # writes
pnpm platform:finance:participation --list                              # roles, and who may vote today
```

The file holds one JSON object per line. The first line names the active member on
whose word the changes are made and holds nothing else, every other line is one change
(invented people):

```json
{"decidedBy": "anna@example.test"}
{"act": "add", "member": "boris@example.test", "project": "Проект X", "role": "investor", "from": "2027-01-01", "basis": "решение владельца, 2026-12-15"}
{"act": "add", "member": "vera@example.test", "project": "Проект X", "role": "author", "from": "2027-01-01", "to": "2027-02-28", "basis": "решение владельца, 2026-12-15"}
{"act": "end", "number": 12, "lastDay": "2027-04-30"}
{"act": "cancel", "number": 13, "reason": "не тот проект"}
```

- `role` is `investor`, `author`, `co_author` or `contractor`. `to` is the last day,
  which still belongs to the period; leave it out for «until further notice».
- `project` is the exact name in the directory, `number` is the one `--list` shows.
- All changes are made or none: a refusal names its line. A dry run is the same
  transaction rolled back, so it refuses what the real run would.
- **Running a file again adds its roles again.** The second copy gives no second vote,
  but ending only one copy leaves the vote in place. If you are not sure that an
  `--apply` went through, look at `--list` before you run the file again; an extra copy
  is cancelled. The command points out a role that is already recorded with the same
  days («такая же роль уже записана: №…») and does not refuse it. It says nothing about
  a role that has been ended or cancelled since: the file would give that role again.
- **A real file is never committed**: it holds addresses and the repository is public.
  The command reads only `*.participation.jsonl`, the name `.gitignore` covers. Its
  output holds names and addresses too, so it does not go into an issue or a PR.
- The command cannot check that the member of `decidedBy` is a `platform-admin`:
  that role lives in the identity provider, and whoever runs the command answers for it.

On the prod box it runs in the `migrate` tooling container, with the file mounted
read-only from outside the checkout (`-v <file>:/tmp/<name>.participation.jsonl:ro`).

All six carry the repo's `pre*` Node-22 guard (`node scripts/require-node.mjs`),
like the Payload `migrate*` scripts next to them in `package.json`, and run through
`tsx` rather than as plain `.mjs`, because they go through the module APIs
(`@/lib/member`, `@/lib/hours`, `@/lib/finance`, `@/lib/world`) instead of SQL of their own — see
«Boundaries» below.

### The integration tier runs in CI

`tests/int/platform` executes against a real Postgres in the `platform-int` job of
`.github/workflows/ci.yml`, which is in the `ci` meta-job's needs-list, i.e. it
BLOCKS (docs/ci-guardrails.md §2.1). The job needs no `.env`: it passes the three
connection strings as environment variables, runs `pnpm platform:roles:ensure`
(which splits the service container into an application role and a migrating role,
#278) and then `pnpm platform:migrate`, against a `postgres:17-alpine` service —
the version prod runs. The tier itself then connects as the APPLICATION role, so
the privilege refusals of EARS-30 are asserted on every PR. Locally the same
tier runs against this worktree's branch DB:
`pnpm exec vitest run tests/int/platform` (see
[`.claude/rules/parallel-sessions.md`](../../../../.claude/rules/parallel-sessions.md),
«Platform database»).

`platform:migrate:status` exits **non-zero** on an UNREACHABLE or ORPHAN
migration (see below) and 0 on a merely pending one — pending is a normal state,
the other two are the tree and the database disagreeing about history.

### Where `PLATFORM_DATABASE_URL` (and `PLATFORM_MIGRATE_DATABASE_URL`) is read from

`.env` in the repo root, and the process environment — in that order of loading,
with the **environment winning**:

- `tools/platform/*.mjs` (`db:ensure`, `migrate:status`) load `.env` through
  `tools/platform/load-env.mjs`, which wraps Node 22's `process.loadEnvFile()`.
  It does not overwrite an already-set variable, so
  `PLATFORM_DATABASE_URL=… pnpm platform:migrate` still points one command at
  another stand.
- `drizzle-kit` bundles `dotenv/config` and reads the same `.env` by itself.

A missing `.env` is normal (prod and CI have none) and is not an error; a missing
**value** is, and every command fails closed naming the variable.

### After a rebase that reorders migrations: regenerate, don't re-merge

drizzle applies a migration only when its timestamp is **strictly newer** than
the newest one already in the ledger. So a migration generated in one worktree
before — but merged after — one generated in another is **never applied**, and
`drizzle-kit migrate` exits 0 the whole time. In a repo where parallel worktrees
are the norm ([`.claude/rules/parallel-sessions.md`](../../../../.claude/rules/parallel-sessions.md)),
that is a live hazard, not a curiosity.

`pnpm platform:migrate:status` names this state **UNREACHABLE** and exits
non-zero rather than showing an eternally-pending row. The fix is always the
same: delete the stranded migration and re-run `platform:migrate:generate` on top
of current `main`.

`platform:migrate` runs the ensure step (`tools/platform/ensure-database.mjs`)
first, so a database that does not exist yet is not an error you have to handle
by hand — on a fresh `pgdata` volume, in dev or in prod alike. It is idempotent
and prints which of the two things it did. Why it exists rather than a line in a
compose file: ADR-004 §5.

### After `platform:migrate:generate`: patch a generated `CREATE SCHEMA`

drizzle-kit emits a bare `CREATE SCHEMA "core";`. **Applying that here is a
guaranteed 42P06 `duplicate_schema`** — ADR-004 §4 has the mechanism and the live
run that found it. Patch every such statement to `CREATE SCHEMA IF NOT EXISTS
"core";` before committing the migration.

`tests/unit/platform-db-config.spec.ts` asserts that no migration in this
directory carries a non-idempotent `CREATE SCHEMA`, so a forgotten patch goes red
in CI rather than on a fresh database.

## Files

```
config.ts            the contract as pure values (schema, dirs, the URL rule)
drizzle.config.ts    binds it to process.env — the file `--config` names
client.ts            the drizzle handle; one pool per process
schema/core.ts       pgSchema('core') — the shared handle
schema/<module>/     per-module table files (see schema/README.md)
migrations/          generated SQL + drizzle's journal — COMMITTED
```

**The pool's `max` is explicit in `client.ts` (10, pg's own default)** — it is the
ceiling on CONCURRENT TRANSACTIONS, so code that opens a transaction per row or
asks the pool for a second client from inside a transaction deadlocks rather
than slows down once it is reached (#470).

`drizzle.config.ts` deliberately does not sit at the repo root: a root-level
`drizzle.config.ts` reads as "the project's drizzle config", and this project
contains a second, unrelated drizzle inside `@payloadcms/db-postgres` that it
must never be mistaken for.

**The first product tables are `member/`** (migration `0001_member`): the shared
people registry `core.member` + `core.member_alias`, owned by `src/lib/member`
(spec [`docs/specs/124-hours-on-core.md`](../../../../docs/specs/124-hours-on-core.md),
issue #255). The `hours` tables and the rest of epic #111 follow; migration
`0000` still creates the `core` schema and nothing else.

## Every write is attributed — `platformTransaction()`

Since spec [`201`](../../../../docs/specs/201-universal-edit-audit.md) (#273) the
`core` tables carry a generic capture trigger writing into the append-only ledger
`core.audit_event`, and the pool marks every socket it opens as the
application's. Two consequences you meet the first time you write code here:

- **`getPlatformDb()` no longer hands out `.transaction(…)`.** The exported type
  omits it. The one way to open a write transaction is
  `platformTransaction(ctx, fn, options?)` in [`transaction.ts`](./transaction.ts),
  whose FIRST argument is the audit context (`actorEmail`, `source`). A read-only
  transaction is `platformReadTransaction(fn)` — no context, because
  `access mode read only` makes an audited write impossible inside it.
- **A statement with no context is REFUSED, not degraded.** On the app's marked
  connection the trigger raises; on an unmarked one (`psql`, the drizzle-kit
  migration runner, a restore) it degrades to `source = 'db-direct'` with a NULL
  actor. So a fixture, a `cli:*` script or a seed that writes raw SQL names its
  own source — `tests/int/platform/hours-core-helpers.ts` (`fixtureWrite`) and
  `tools/platform/member-seed.ts` (`cli:member-seed`) are the two examples in the
  tree.

The ledger has **no drizzle table file** on purpose (spec 201, §«No drizzle table
file for the ledger»): drizzle-kit diffs the TS schema against its own snapshot,
and a `pgTable('audit_event')` stub would make it believe it owns a table whose
two append-only triggers it cannot describe. Read it with the `sql` template.

Coverage — which table carries the trigger, which column records a value, and the
rationale for every absence — is one file,
[`tools/lint/audit-coverage-allowlist.mjs`](../../../../tools/lint/audit-coverage-allowlist.mjs),
read by `tests/int/platform/audit-coverage.int.spec.ts` today and by the
`audit-coverage` guard (#276) when it lands.

## Every row carries audit columns — `auditColumns()`

Since #516 (owner rule, Антон, 2026-09-22; ADR-004 amendment **A2**) every table
in `core` carries four columns, and the rule is **by default, not by request**:

| column       | type                                 | written by                              |
| ------------ | ------------------------------------ | --------------------------------------- |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | the trigger, on INSERT — then immutable |
| `created_by` | `integer` → `core.member(id)`        | the trigger, on INSERT — then immutable |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | the trigger, on every INSERT and UPDATE |
| `updated_by` | `integer` → `core.member(id)`        | the trigger, on every INSERT and UPDATE |

They do **not** replace the journal above. `core.audit_event` is the diff
HISTORY — what changed, from what, to what; these four are the row's own current
facts, which every screen and every query needs without joining the journal.

**What you write when you add a table.** One line:

```ts
export const widget = core.table('widget', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  ...auditColumns(), // src/lib/platform/db/schema/audit-columns.ts
})
```

and, in the migration, the FK to `core.member(id)` for both actor columns plus
the `BEFORE INSERT OR UPDATE` stamping trigger —
`0016_audit_columns.sql` is the worked example for all 21 existing tables. The FK
is hand-written for the reason ADR-004 §6 states: a drizzle `.references()` here
would import `schema/member/` into another module's schema directory.

**A table needing `created_by NOT NULL`** re-declares that ONE key after the
spread (`finance_counterparty`, `finance_intake_item` — the submitter is a
required fact of those rows). A later key wins in an object literal, so the
helper keeps one return type instead of a conditional one.

**Nothing maintains these columns in application code, and that is the point.**
`core.audit_columns_stamp()` does it, in the database:

- the ACTOR is resolved from the SAME session variable the journal reads —
  `app.actor_email`, set by `platformTransaction()` — through
  `core.member.email`. The row and the ledger therefore cannot disagree about
  who wrote it.
- an **unmarked connection** (`psql`, the drizzle-kit migration runner, a
  restore) or an email no member carries stamps a **NULL actor** and lets the
  write through. Refusing a context-less write is already
  `core.audit_row_change()`'s job (EARS-26) and a second refusal for one cause
  would only make the message worse.
- `created_at` / `created_by` are **immutable**: the trigger restores them from
  OLD on every UPDATE, so `set created_by = …` silently changes nothing rather
  than rewriting provenance.
- on INSERT both are `coalesce(<what the statement wrote>, <the actor>)`, so a
  producer that legitimately knows the author — a backfill filing a request on
  someone's behalf — keeps it.
- `updated_by` on INSERT is the SESSION ACTOR, not a copy of `created_by`. The
  two answer different questions — «who is this row for» and «who last wrote
  it» — and where a producer supplied `created_by` they are different people.
- **The write layer never sets any of the four.** The trigger overrides what a
  statement says about them, so an `updatedAt: new Date()` in a repository is a
  dead value that reads as though application code owned the column. It does
  not. (`src/lib/member/repository.ts` carried exactly that until #516 removed
  it.)

**`updated_at` is a ROW STAMP, not a ledger entry — and the difference is
visible.** A statement that changes only bookkeeping — `set status = status`, or
a write that the journal's EARS-3 rule correctly records as nothing at all —
still moves `updated_at`, because the BEFORE trigger fires on the UPDATE while
the AFTER trigger writes no row for an empty diff. That divergence is
DELIBERATE and was weighed in review 1 of PR #523:

- the column answers «when was this row last written», which is what a screen
  showing «обновлено N минут назад» and what an incremental export both need.
  A stamp that skips a no-op write makes «unchanged since» mean «unchanged in
  the columns we happened to consider interesting», which is a far subtler lie
  than a touch that advanced the clock;
- making the trigger skip the bump would require it to decide which columns are
  «real», i.e. to carry a second, per-table policy beside the journal's value
  whitelist — a policy in two places, which is the drift this file's other
  sections exist to prevent;
- «what actually changed, and by whom» already has an exact answer, and it is
  the journal. `core.audit_event` is the record that refuses to grow on a touch;
  these four columns are the row's cheap current stamp. Reading `updated_at` as
  a change log is reading the wrong record.

**Two checks, at two levels.** `pnpm lint:audit-columns`
(`tools/lint/audit-columns-lint.mjs`, **BLOCK** — `docs/ci-guardrails.md` §5)
reads the DECLARATION and fails a `core.table(…)` short of any of the four;
`tests/int/platform/audit-columns.int.spec.ts` reads `information_schema`,
`pg_trigger` and the stamped rows against the really-migrated database. The
exempt set is two structural tables with their written rationale, in the same
file the journal's allowlist lives in
([`tools/lint/audit-coverage-allowlist.mjs`](../../../../tools/lint/audit-coverage-allowlist.mjs),
`AUDIT_COLUMNS_EXEMPT_TABLES`).

## Boundaries

`pnpm boundaries` enforces the table-ownership rules of
[`.dependency-cruiser.cjs`](../../../../.dependency-cruiser.cjs) —
`cms-must-not-import-platform-db`, `module-must-not-import-foreign-tables` and
`route-layer-must-not-import-tables` (ADR-004 §6 states them and why they are
shaped that way). A module that also needs a NEIGHBOUR's API adds its own pair
next to them: `member` did, for `src/lib/member` (spec 124 EARS-8).

What that means when writing code here: put a module's tables in
`schema/<module>/`, import tables only from the directory bearing your own
module's name, and use the flat `schema/core.ts` handle for the schema itself.
[`schema/README.md`](./schema/README.md) has the layout;
`tests/unit/platform-boundaries.spec.ts` has the fixtures that prove
`pnpm boundaries` really goes red.

## Production

`pnpm deploy:prod` applies **both** pipelines, in its `deployStack` stage — which
runs after the fail-closed `checkpoint`, so neither schema can advance without a
fresh dump behind it (ADR-004 §7). Backups, retention and the cross-repo
dependency: [`deploy/README.md`](../../../../deploy/README.md) → _Platform
database_.
