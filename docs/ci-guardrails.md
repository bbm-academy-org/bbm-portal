# CI guardrails — severity canon and guard inventory

**This is the single authoritative document for guards in this repo.** It carries the
severity canon (what BLOCK and WARN mean, how a guard is promoted or demoted), the guard
inventory (every guard, its severity, its promotion date or condition), and the guard
contract (what a new guard must look like to be wired). There is no second guards README:
a guard's source header points here, and this file points back at the source.

It is deliberately **not** an ADR. An ADR records a frozen decision; this table changes
every time a guard lands or is promoted. The decision that guards exist at all and are
modelled on ds-platform is epic #117 / spec
`docs/superpowers/specs/2026-08-04-platform-consolidation-design.md` §11; this file is the
living register that decision produced (task 7.5, issue #136).

## 1. What a guard is

A guard is a small deterministic script that reads the repo tree or the PR's own metadata
and exits non-zero when it finds the thing it was written to catch. Guards are inputs to
**human** review — they nudge a reviewer to look at something, they do not review. A guard
never rewrites code, never posts to the tracker, and never depends on a model.

Three planes carry guards in this repo, and the canon covers all three:

| Plane           | Where it runs                               | Artifacts                            | Severity is recorded in                                      |
| --------------- | ------------------------------------------- | ------------------------------------ | ------------------------------------------------------------ |
| **CI guards**   | GitHub Actions, on `pull_request` / `push`  | `tools/lint/*-lint.mjs`              | the workflow file (§2.1)                                     |
| **Hook guards** | the agent's own session (Claude Code hooks) | `tools/hooks/*.mjs`                  | the hook's exit code + `.claude/settings.json` wiring (§2.2) |
| **CLI guards**  | on demand, by a human or an agent           | `tools/gh/*.mjs` behind a pnpm alias | the script's documented exit-code contract (§2.3)            |

The three planes share the canon (posture, promotion, demotion) and differ only in the
mechanics of "BLOCK" — §2.1, §2.2, §2.3.

## 2. Severity — exactly two levels

**BLOCK** — the finding stops the work (a merge, a tool call, a caller's next step).
**WARN** — the finding is printed and the work continues. Severity is never inferred from
the guard's prose: it is read off the mechanism.

**One severity per finding class, not per file.** A CI job and a session hook each produce
exactly ONE conclusion, so each carries exactly one severity — it cannot be both. A CLI
guard can report several classes of finding in one run and discriminate them through its
exit code (§2.3); such a guard records a severity **per class** in §6, and every class is
named. What is forbidden is an unrecorded mix: a guard whose prose says WARN while some
code path exits non-zero. That is the failure this rule exists to catch.

### 2.1 CI guards

- **BLOCK** = the job carries **no** `continue-on-error` **and** is listed in the `ci`
  meta-job's `needs` array in `.github/workflows/ci.yml`.
- **WARN** = the job carries `continue-on-error: true` and is **absent** from that
  `needs` array.

The `ci` meta-job is the single aggregate status check. It runs `if: always()` and treats
`failure`, `skipped` **and** `cancelled` in `needs.*.result` as red — a job that never ran
proves nothing, so a red upstream job must not vacuously green the aggregate.

**Cross-workflow guards — decided 2026-09-02 (#438), no longer open.** `needs` cannot span
workflows, so a BLOCK guard living in `.github/workflows/pr-body-guards.yml` cannot be in
the `ci` needs-list. Five of that workflow's guards were promoted on 2026-09-02
(`epic-autoclose`, `assignee-milestone`, `spec-link`, `stage-b`, `spec-deletion`); the rest
stay WARN, and §5 below is the per-guard record of which is which — deliberately not
recounted here, because a guard added to that workflow later would stale the count. The
mechanism this paragraph used to defer is now on record:

- **Moving them into `ci.yml` was rejected**, for the reason `pr-body-guards.yml`'s own
  header gives: they must re-run on the `edited` activity type, and the `ci` aggregate
  treats a skipped need as red, so a body-only edit would poison it. That decision stands.
- **`pnpm pr:land` did not need teaching for the FAILURE direction.** `classifyChecks`
  (`tools/gh/pr-land.mjs`) demotes a FAILURE check-run to a printed warning **only** for
  names it resolved into the WARN plane from the base ref's workflow files (#397). A job
  that carries no `continue-on-error` is not in that plane, so its FAILURE lands in
  `failed` and the gate's verdict is `red`. Dropping the flag IS the promotion.
- **The `if:` fence had to go with it.** `classifyChecks` passes a `SKIPPED` conclusion, and
  each of those jobs skipped on a title-only edit — so a title edit after a red run would
  have replaced the FAILURE check-run with a SKIPPED one and greened the gate. A guard that
  can be skipped on demand is not a BLOCK. The promoted jobs now run on every activity type
  the workflow listens to; the jobs still on the WARN plane keep their fences because they
  are WARN — §5 below says which those are.

**Therefore, on this plane BLOCK means:** no `continue-on-error`, no `if:` fence, and the
finding turns `pnpm pr:land` red. It does **not** mean branch protection: the required
context list is `["ci"]` and adding a cross-workflow job to it would wedge merges the day
that job legitimately skips. A merge performed by hand in the GitHub UI bypasses these
five, exactly as it bypasses every other non-`ci` mechanism here. Stated so nobody has to
discover it.

**The merge gate knows the WARN plane — but only for `FAILURE`.** `pnpm pr:land` resolves
which jobs carry `continue-on-error: true` from the workflow files on the PR's **base**
ref (a PR cannot demote a guard by editing its own branch) and demotes a `FAILURE`
check-run of a plane member to a printed warning; a BLOCK-plane failure stays red (#397).
Everything unresolvable resolves towards red — a renamed or templated job name, an
unreadable workflow listing, a conclusion other than `FAILURE`: an empty plane reproduces
the strict pre-#397 gate. The `if:` no-op fence in `pr-body-guards.yml` is safe
(`SKIPPED` passes), but a **cancelled** run is not: only `FAILURE` is demoted, so
`cancel-in-progress` on the WARN workflow would leave `CANCELLED` check-runs that block a
merge the canon says WARN never blocks. That is why `pr-body-guards.yml` sets
`cancel-in-progress: false` — the WARN workflow is cheap, and a superseded run finishing
is preferable to a cancelled one being read as a verdict. Do not re-enable it without
changing the gate first.

**A job that is neither is a bug, and is checked.** A `ci.yml` job with no
`continue-on-error` that is also absent from the needs-list would look blocking on the PR
(a red X) while gating nothing. That third state is not merely discouraged here: the
`workflow-auth` guard fails on it (`undeclared-severity`), so the invariant is mechanical
rather than reviewed. The `ci` aggregate itself is the one exemption — it cannot be in its
own needs-list.

**And a job that is BOTH is the same bug from the other side (#207).** A needs-listed job
carrying `continue-on-error: true` is a **vacuous BLOCK**: it sits in the list that §2.1
declares to BE the BLOCK set, while its failure can no longer redden the aggregate.
`workflow-auth` fails on it too (`vacuous-block`), so the needs-list and the flags cannot
disagree silently. The rule is written per job and therefore covers a batch job as well,
where one such flag would mask every guard step inside it at once. **An expression** —
`continue-on-error: ${{ … }}` — is the third way to say nothing: the value is decided at
runtime, so the file declares neither severity, and the guard reports it as
`undeclared-severity`.

**Inside a batch job the pair above is read off the STEP, not the job**, and the
step-level obligations that go with it (an `id:`, and another step of the job reading
`steps.<id>.outcome`) live in §8, «Wiring convention for a batch job» — with
`workflow-auth`'s `unaggregated-warn-step` enforcing them.

**Branch protection — live since 2026-08-14 (#216).** `.github/branch-protection.json` is the
committed payload; the settings that matter are below. Editing the file does not touch `main`,
and editing the protection in the GitHub UI does not touch the file: after changing either,
apply the payload and read the protection back. A `PUT` that exits 0 is not evidence.

| Setting                                 | Payload  | What it does                                                                           |
| --------------------------------------- | -------- | -------------------------------------------------------------------------------------- |
| `required_status_checks.contexts`       | `["ci"]` | the `ci` meta-job is the single required check, so that job's name may never change    |
| `required_status_checks.strict`         | `false`  | a branch that is only behind `main` merges (#798); one that conflicts is still refused |
| `enforce_admins`                        | `true`   | the rules bind the admin account too, which opens every PR                             |
| `required_linear_history`               | `true`   | squash-merge only, which is what `pnpm pr:land` performs                               |
| `allow_force_pushes`, `allow_deletions` | `false`  | `main` cannot be rewritten or deleted                                                  |
| `required_conversation_resolution`      | `false`  | open review threads do not hold a merge (#798): the review verdict is a PR comment     |
| `required_pull_request_reviews`         | `null`   | the PR author is the only human here and cannot approve his own PR (task-canon §7)     |

**BLOCK now has two enforcers, and they are not the same plane.** The server refuses a
merge whose `ci` check is not green. `pnpm pr:land` refuses for that reason **and** for a
missing `VERDICT: APPROVE` comment newer than the code it approves (task-canon §7) — a rule the
server knows nothing about. WARN guards stay invisible to the server either way, because
the required context is `ci` and they are absent from its needs-list. What promotion costs
now depends on which workflow the guard lives in:

| Guard's home                                          | Promoting it to BLOCK                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`                                              | the three-edit change described above; the required context stays `ci`, so the protection is untouched                                                                                                                                                                                   |
| `pr-body-guards.yml` (for the jobs still WARN per §5) | drop the job's `continue-on-error` **and** its `if:` fence, so it leaves `classifyChecks`'s WARN plane and its failure turns `pnpm pr:land` red — the route the five guards promoted on 2026-09-02 took (§2.1); the required context stays `ci`, so the protection is untouched here too |

Both rows leave branch protection alone by design. Adding a cross-workflow job's own
context to the payload — possible only since #216, and the only route that would make the
server itself the enforcer — was considered and NOT taken in #438: a job that legitimately
skips would then wedge every merge. Moving the job into `ci.yml` was rejected there as
well, because these guards must re-run on the `edited` activity type. Both rejections, with
their reasoning, are the "Cross-workflow guards" paragraph in §2.1.

**Break-glass.** `enforce_admins: true` plus a required `ci` context means that when
GitHub Actions itself is degraded, nothing merges — no account can override it, which is
the point and also the risk. The escape is to remove the protection, merge, and re-apply
the payload: `gh api --method DELETE …/branches/main/protection`, then the same path with
`--method PUT --input .github/branch-protection.json`.
Both halves are one command; the failure mode to avoid is doing the first and forgetting
the second, which is exactly the drift recorded in `DEBT.md`.

### 2.1.1 Secret-bearing workflows and PR events

This repo has exactly one long-lived secret, `MATTERMOST_RELEASE_WEBHOOK_URL`, used by
`product-note-mattermost.yml` and `release-digest.yml`. **The rule: a job that can read
it is never reachable from a pull-request event.** Neither of those two files owns this
rule — it binds both — so it lives here and they point at it.

The mechanism matters, because the intuitive version of it is false and was written into
this repo's comments until #214 corrected it:

| Trigger                                            | Secrets available?        | Verdict                                                                                      |
| -------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------- |
| `pull_request` from a **fork**                     | **no** — GitHub withholds | not the hazard people assume; a forker cannot read the webhook even if a PR event were added |
| `pull_request` from a **branch in this repo**      | **yes**                   | real residual: any collaborator's branch would receive it                                    |
| `pull_request_target` + checkout of the PR head    | **yes**, in base context  | the genuine hazard — base-repo permissions running fork-controlled code                      |
| `push` / `deployment_status` / `workflow_dispatch` | yes                       | fine: none of them is attacker-triggerable here                                              |

Note the third row's precision: `pull_request_target` alone is not a leak. It becomes one
when combined with checking out the pull request's head. This repo uses that trigger
nowhere, which is the invariant worth preserving.

Until #214 this rule had two enforcers — the self-hosted pool's manager policy (#202) plus
each workflow's trigger list. The pool is gone; the trigger lists are the only enforcement
left, which is why widening one is a security change and not a convenience edit.

### 2.2 Hook guards

A Claude Code hook has no `needs` list; its severity is its own exit code and the hook
event it is wired to:

- **BLOCK** = the hook exits non-zero on a finding (`PreToolUse` exit 2 denies the call;
  a `Stop`/`SubagentStop` gate exit 2 refuses the stop). The agent cannot proceed.
- **WARN** = the hook exits 0 and emits `systemMessage` / stderr text. The agent sees the
  nudge and decides.

A `PreToolUse` hook has a second way to reach BLOCK: exit 0 while emitting
`hookSpecificOutput.permissionDecision: "deny"`. The call is refused and the reason is shown
to the agent, so this **is** the BLOCK severity in the session plane and is registered as
BLOCK in §6 — the exit code is simply not where that verdict lives (`lead-context-budget` is
the guard that uses it).

Every hook guard is **fail-open on malformed input** regardless of severity: a broken
stdin payload, a missing file, or an unexpected shape exits 0. A guard that cannot read
its input has found nothing, and a tool stack that dies because a guard tripped over its
own plumbing is worse than the finding it was looking for.

### 2.3 CLI guards

A CLI guard (`pnpm ci:verify-base`) is wired to no event: a human or
an agent runs it and reads its exit code. §2.2's anchor — "exit code plus the hook event" —
is undefined here, so the plane has its own contract:

- **exit 0** = clean, or WARN-class findings only (printed, work continues).
- **exit 1** = a BLOCK-class finding. The caller does not proceed on it.
- **exit 2** = the guard could not read its input (usage error, unreadable file). **Not a
  verdict** — neither clean nor a finding. A caller that treats 2 as "clean" has skipped
  the check; a caller that treats it as "blocked" is blocked by its own plumbing.

Because a CLI guard is invoked deliberately rather than fired by an event, it may report
several finding classes in one run and separate them by exit code — which is exactly what
§2's per-class rule allows. Each class is listed in §6 with its own severity; a class that
is not listed does not exist.

Note the deliberate asymmetry with hooks: a hook fails **open** (it sits inside the agent's
control flow and must never wedge it), a CI guard and a CLI guard fail **closed** (they
cleared nothing, so they must not report clean).

## 3. New-guard posture

**A new guard lands as WARN.** No exceptions by preference, one exception by mandate:

**Day-0 BLOCK mandate.** A guard may land BLOCK only if this document records the mandate
in §5 with a reason, and the guard is in one of these classes:

1. **Deterministic tree check** — the guard's only input is the checked-out repo tree; no
   network, no PR metadata, no heuristics, no regex over prose. The false-positive class
   is empty by construction, so the WARN soak would only prove what is already provable by
   reading the guard. (`guard-test-coverage` is such a guard.)
2. **Documented security mandate** — a written decision that the failure being caught is a
   security/data-protection incident, in which case a soak period is itself the risk.
3. **Owner-mandated process guard whose WARN form has already been demonstrated to fail** —
   added 2026-08-25. The bar is deliberately narrow and every clause is
   load-bearing: (a) the mandate is the **owner's**, recorded with a name, a date and the
   approved wording, and linked from the guard's §6 entry; (b) the rule being mechanised
   already exists as prose **and** has a dated recurrence on record — a rule that has never
   failed does not qualify; (c) a WARN guard over the same behaviour was **live** during
   that recurrence and changed nothing, so the soak this canon would prescribe is the
   experiment that already ran; and (d) the guard ships with an escape hatch that a
   **blocked session can reach from inside itself**, demands a reason, is consumed once,
   and writes that reason into the session log. Clause (d) is not decoration: without it
   the guard is a dead end rather than a gate. The class-3 guards and their mandates are
   listed in §6.
   **Clause (d) reads per plane.** On a session hook the hatch is consumed once and lands in
   the session log — with one registered reading: a guard that fences a monotone quantity
   rather than a rate (`lead-context-budget`) keeps a persistent, reasoned, loud marker
   instead, because a one-shot hatch there would be re-armed before every call for the rest
   of the session; on the CI plane the equivalent is a
   marker the blocked PR itself carries — reachable without leaving the PR, spent on that one
   PR, naming the person and the day, and recorded where reviewers actually read it. What (d)
   forbids is the same on both planes: a gate with no way out except abandoning the work.

Anything with a heuristic, a regex over human text, or an external API call soaks as WARN —
unless it lands under class 3, whose whole point is that the heuristic's blast radius is
bounded by an in-session escape rather than by a soak.

**Class 3 is a day-0 posture, not an exemption from §4.** A class-3 guard is demoted to
WARN on its first confirmed false block that the escape hatch did not adequately answer —
the ordinary §4 demotion clause, with no special standing. Its §6 entry names that condition
explicitly.

## 4. Promotion, demotion, cadence

**WARN → BLOCK** requires all four:

1. **Real signal.** The guard exits non-zero on a finding. A guard that prints and always
   exits 0 is a stub — make it fail first, then start the clock.
2. **Age.** ≥ 4 consecutive weeks since the guard landed, or since the last substantive
   change to its rule (a wording change to a message is not substantive; a change to what
   it matches is).
3. **Clean window.** In that window: zero confirmed false positives, and zero live
   findings on `main` — including findings a WARN guard prints while exiting 0. A PR that
   went red and was fixed by fixing the PR is a **true** positive: it counts **for**
   promotion.
4. **Blast radius named.** Whoever promotes states what will be blocked and who unblocks
   it — for a PR-metadata guard, the one-line fix command; for a tree guard, the file to
   edit.

For a PR-event-gated guard the window is counted over PR runs only. Greenness on `push`
runs is vacuous — the guard skips on a non-PR event by design.

**Promotion mechanics (CI guard):** delete the `continue-on-error` line, add the job to
the `ci` needs-list, update the job's header comment, and update this file's §5 row (new
severity + the promotion date). Three edits, one PR, no other changes.

**Promotion mechanics (hook guard):** flip the guard's finding branch from exit 0 to a
non-zero exit, update its header comment, update its unit test (the test asserts the exit
code — that is the severity-of-record for a hook), and update §6 here.

**Demotion.** One confirmed false positive on a BLOCK guard demotes it back to WARN **in
the same session that confirmed it**, plus an issue to fix the guard. A BLOCK guard that
people route around is worse than a WARN guard they read: a false positive spends the
team's trust in every guard, not just this one.

**Cadence.** The whole WARN set is re-evaluated at each epic close and at each DEBT.md
sweep (skill `do-decision-debt-followup`). Each sweep records a dated per-guard verdict —
promoted, or left WARN with the reason — in this file's §5/§6 tables.

## 5. CI guard inventory

One row per guard. The severity of record is the workflow file; this table must match it. The
exact rule, its carve-outs and its known limits live in the guard's own source header
(`tools/lint/<name>-lint.mjs`), not here.

| Guard                   | Workflow             | What it catches                                                                             | Severity  | Since      | Promotion                                                 | Escape                                                 |
| ----------------------- | -------------------- | ------------------------------------------------------------------------------------------- | --------- | ---------- | --------------------------------------------------------- | ------------------------------------------------------ |
| **guard-test-coverage** | `ci.yml`             | a guard with no spec, an orphaned spec, a guard outside the flat layout of §8               | **BLOCK** | 2026-08-05 | day 0, §3 class 1                                         | none                                                   |
| **test-presence**       | `ci.yml`             | production source changed with no test in the diff and none in the tree                     | WARN      | 2026-08-05 | demoted 2026-12-28 by owner decision (#798); none planned | none needed                                            |
| **endpoint-authz**      | `ci.yml`             | a `/api/p/**` handler with no member/admin gate; a misplaced `admin` segment                | **BLOCK** | 2026-08-27 | day 0, §3 classes 1 and 2                                 | `// endpoint-authz-ok: <reason>`                       |
| **no-stub**             | `ci.yml`             | a dev placeholder shown to users; a `TODO`/`FIXME`/`STUB` without `#NNN`                    | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | `no-stub-ok: <reason>`                                 |
| **workflow-auth**       | `ci.yml`             | a `gh` job without permissions or token; a job whose severity breaks §2.1 or §8             | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | none                                                   |
| **epic-autoclose**      | `pr-body-guards.yml` | `Closes #<epic>` while the epic has open sub-issues                                         | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | none: edit the body                                    |
| **assignee-milestone**  | `pr-body-guards.yml` | an open PR with no assignee or no milestone                                                 | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | none: set the fields                                   |
| **product-note**        | `pr-body-guards.yml` | a user-facing render change with no `## Product note (RU)`                                  | WARN      | 2026-08-05 | tied to release-note delivery (#137)                      | none needed                                            |
| **change-tier**         | `pr-body-guards.yml` | a missing or malformed `Change-tier:` line, or a tier below what the files require          | WARN      | 2026-11-25 | held (#606): `pnpm pr:land` refuses it at the merge       | none needed                                            |
| **spec-link**           | `pr-body-guards.yml` | a feature PR that resolves to no spec, or to a missing, statusless or `Draft` one           | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | `spec-exempt: <reason>`                                |
| **instruction-budget**  | `ci.yml`             | an agent instruction file, or the always-on corpus, over its size budget (§6.1)             | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | none                                                   |
| **stage-b**             | `pr-body-guards.yml` | a UI diff with no `Stage-B:` verdict, or a `GO` with no `UX-sanity:` record                 | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | `Stage-B: N/A (no visual surface) — lead-certified`    |
| **ux-record**           | `pr-body-guards.yml` | a UI diff whose `UX-record:` block is absent or leaves a facet unrecorded                   | WARN      | 2026-09-02 | earliest 2026-09-30                                       | `UX-record: N/A (no UX decisions) — lead-certified`    |
| **primitives-first**    | `pr-body-guards.yml` | a raw control added where the kit owns one; form state built without the kit `Form`         | WARN      | 2026-09-03 | earliest 2026-10-01                                       | `primitives-first-ok: <reason>`                        |
| **interaction-states**  | `pr-body-guards.yml` | an added clickable with no hover, focus or disabled treatment                               | WARN      | 2026-09-03 | earliest 2026-10-13 (rule widened by #483)                | `interaction-states-ok: <reason>`                      |
| **whitelist-blocks**    | `pr-body-guards.yml` | a hand-built element class that `docs/design/ui-whitelist.md` has settled                   | **BLOCK** | 2026-09-15 | day 0, §3 class 3                                         | `Bespoke-UI: GO — <owner, date> — <what>`              |
| **ears-naming**         | `ci.yml`             | a test title that misspells the `EARS-N:` prefix, so the traceability grep misses it        | WARN      | 2026-08-05 | earliest 2026-10-01 (rule narrowed by #447)               | `ears-naming-ok: <reason>`                             |
| **ears-test**           | `ci.yml`             | an `EARS-N` clause no test cites, a test citing an undeclared clause, a stale deferral      | WARN      | 2026-08-05 | earliest 2026-09-30, after #288 lands                     | the deferral allowlist                                 |
| **audit-context**       | `ci.yml`             | a transaction or audit actor set outside `src/lib/platform/db/` (ESLint rule and a type)    | **BLOCK** | 2026-08-19 | day 0: part of `lint-and-typecheck`                       | none                                                   |
| **spec-deletion**       | `pr-body-guards.yml` | a deleted spec or ADR; a spec with no status, an unknown one, or no live successor          | **BLOCK** | 2026-08-05 | promoted 2026-09-02 (#438)                                | `spec-deletion: <reason>`                              |
| **audit-coverage**      | `ci.yml`             | a `core` table with no audit trigger, or an audited table with an unlisted column           | WARN      | 2026-08-19 | earliest 2026-09-16 (spec 201 EARS-20)                    | `audit-coverage-allowlist.mjs`, with a rationale       |
| **audit-columns**       | `ci.yml`             | a `core` table without the four `created_*` / `updated_*` columns                           | **BLOCK** | 2026-09-22 | day 0, §3 class 1                                         | `AUDIT_COLUMNS_EXEMPT_TABLES`, with a rationale        |
| **ui-tokens**           | `ci.yml`             | a colour literal in `src/ui/**` outside `theme.css`; an undeclared kit variable             | WARN      | 2026-08-26 | earliest 2026-09-23                                       | none                                                   |
| **design-fidelity**     | `ci.yml`             | a UI diff built from a wireframe, or a surface no `design-source/` row covers               | **BLOCK** | 2026-08-26 | day 0, §3 class 3                                         | `Design-fidelity: GO — <owner, date>`, or a gate batch |
| **ssot-freshness**      | `ci.yml`             | a committed `bbm-kb` snapshot that differs from its master (`tools/ssot/pull-finmodel.mjs`) | **BLOCK** | 2026-08-24 | day 0, anti-staleness criterion of #192                   | none: run the pull                                     |

"Earliest" is the first day the §4 clauses can be met, not a scheduled promotion.

**Reading the table.**

- `test-presence` says a test exists. It never says TDD was done, and no guard judges commit
  order: the evidence is tests that cover the change, green, and confirmed by the review.
- `audit-coverage` reads the migration text and may be wrong, so it warns. The `platform-int`
  assertions read `pg_trigger` in a migrated database, so they block. Both import one
  allowlist: an exemption cannot be granted to one and hidden from the other.
- A guard that scans zero files was pointed at the wrong tree. A CI guard then exits 1, a CLI
  guard exits 2 (§2.3).
- Both workflows declare a top-level `permissions: contents: read` (#220). A job-level block
  replaces it, so such a job lists every scope it needs.

## 6. Hook and CLI guard inventory

One row per hook. The event it fires on, what it leaves alone and the kill switch are in
[`tools/hooks/README.md`](../tools/hooks/README.md); exact predicates and tier numbers live in
the hook file. Every BLOCK here is demoted per §4 on its first confirmed false block.

| Hook                        | File in `tools/hooks/`              | What it catches                                                                            | Severity                                         | Since                                  | Escape                                          |
| --------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------ | -------------------------------------- | ----------------------------------------------- |
| **worktree-path**           | `worktree-path-guard.mjs`           | a write from a worktree into the shared checkout or into another session's worktree        | **BLOCK**                                        | 2026-07-30, widened by #475 and #594   | none                                            |
| **agent-model**             | `agent-model-guard.mjs`             | a subagent dispatched without an explicit model, or on Fable                               | **BLOCK**                                        | 2026-07-30                             | none: name the model                            |
| **secret-echo**             | `secret-echo-guard.mjs`             | a command that prints a secret or a resolved environment into the session                  | **BLOCK**                                        | 2026-07-30, widened by #262            | none; §3 class 2                                |
| **askuserquestion-context** | `askuserquestion-context-guard.mjs` | a question the owner cannot answer from its own text                                       | **BLOCK**                                        | 2026-08-05                             | none: expand the question                       |
| **screenshot-path**         | `screenshot-path-guard.mjs`         | a browser screenshot saved into a repo tree                                                | **BLOCK**                                        | 2026-08-05, promoted 2026-09-02 (#438) | none: use an artifact folder                    |
| **lead-context-budget**     | `lead-context-budget.mjs`           | a new dispatch when the lead's context is above the hard tier                              | WARN at the soft tier, **BLOCK** at the hard one | 2026-09-03                             | `.claude/lead-budget-override`                  |
| **subagent-context-budget** | `subagent-context-budget.mjs`       | a subagent working on above the hard tier instead of handing back                          | WARN at the soft tier, **BLOCK** at the hard one | 2026-11-24                             | the hand-back commands stay allowed             |
| **dispatch-guard**          | `dispatch-guard.mjs`                | three edits in a row in the shared tree; a brief that stages output instead of applying it | WARN, once per session for the edits             | 2026-07-30                             | `STAGED: <why>`; `BBM_DISPATCH_GUARD_DISABLE=1` |
| **context-budget**          | `context-budget.mjs`                | a long session; the note goes to the operator, not to the model                            | WARN                                             | 2026-08-05                             | none needed                                     |

**Class-3 mandates (§3), on record.** Each one names the owner's decision, the recurrence that
a live warning did not stop, and the escape.

- **design-fidelity**: Anton, 2026-08-26, #359. Recurrence: the `/p` launcher wireframe was
  built as the design and rejected on the stand (#312, #314) while `stage-b` was live. Escape:
  the `Design-fidelity:` marker in the PR.
- **whitelist-blocks**: Anton, 2026-09-15, #481 and #482 («Severity BLOCK from day one»).
  Recurrence: the hand-built table of PR #470, with `primitives-first` and
  `interaction-states` green. Escape: the `Bespoke-UI:` marker in the PR.
- **lead-context-budget**: Anton, 2026-09-03, #457 («at 150–160K the lead stops dispatching
  agents, brings the task to a logical point and ends the session»); tiers raised and the
  closeout dispatch exempted on 2026-11-24, #588. Recurrence: waves opened at 208K and
  300–316K while `context-budget` was live. Escape: the marker file in the main checkout. Its
  first line must be a reason, it stays in force until removed, and only the owner creates or
  removes it.
- **subagent-context-budget**: Anton, 2026-11-24, #588, the same budget on the subagent side.
  It needs no marker: commit, push and the checkpoint file stay allowed, so nothing is stranded.

Retired by owner decision, with the code in git history: the gates on the final report and the
low-yield advisories (#589); the block on a lead that edits without dispatching and the merge
reminder (#798).

### 6.1 CLI guards (§2.3) — severity per finding class

| CLI guard                | File                                     | Finding class                                                                    | Severity                                                   |
| ------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **instruction-budget**   | `tools/lint/instruction-budget-lint.mjs` | one instruction file over 200 lines or 25 KB                                     | **BLOCK** (exit 1)                                         |
| **instruction-budget**   | same                                     | the always-on corpus over 400 lines or 32 KB (owner go, Anton, 2026-11-24, #596) | **BLOCK** (exit 1)                                         |
| **instruction-budget**   | same                                     | an unreadable target or an empty corpus                                          | exit 2, not a verdict                                      |
| **verify-base-ci-green** | `tools/gh/verify-base-ci-green.mjs`      | the last completed run on the base branch is red                                 | **BLOCK** (exit 1) for the caller's push, not a merge gate |
| **verify-base-ci-green** | same                                     | no completed run yet                                                             | exit 2, not a verdict                                      |

The corpus is what a session loads at start: `CLAUDE.md`, the `AGENTS.md` it imports and the
`.claude/rules/*.md` without `paths:`. For a CLI guard the exit code is the severity, so its
unit test asserts it.

## 7. Deliberate deviations from ds-platform

The guard family is ported from `ds-platform` (inventory #127). Three places where this
repo does **not** follow the source:

1. **`assignee-milestone` is wired here.** In ds-platform the script and its test exist
   with no workflow job and no package script — an orphan that documents itself as a hard
   gate and never runs. Ported **with** wiring, and it LANDED as WARN: this repo's canon
   (§3) has no day-0 exception for "the fields are easy to set". It soaked that posture and
   was promoted to BLOCK on 2026-09-02 (#438) — §5's row is the severity of record.
2. **"A guard without a test does not merge" is mechanical here.** In ds-platform it is a
   convention held up by review and a hand-maintained coverage list. Here it is the
   `guard-test-coverage` guard, and it is BLOCK from day 0 (§3 class 1).
3. **The canon covers hook guards too** (§2.2, §6). ds-platform's canon is written for CI
   jobs only; this repo's guard mass currently sits in session hooks, so a canon that
   ignored them would leave the larger half ungoverned.
4. **`spec-deletion` and `spec-status` are ONE guard here** (#157). ds ships them as two
   scripts. Both mechanise one section of one document — `docs/specs/README.md` "Status
   model" — at the same severity, so splitting them would buy two register rows, two CI
   jobs and two promotion clocks for one rule. The two finding classes are named in the
   §5 row, which is what §2's per-class rule actually asks for.
5. **`ears-test` reads the `## Requirements` section, not the whole spec** (#157). ds's
   specs are single-purpose `NNN-requirements.md` files, so a whole-doc scan is safe
   there. Ours are multi-section, and the `## Acceptance scenarios` section NAMES the
   clauses it exercises — a whole-doc scan would read those pointers as declarations.
   ds's spec-scoped deferral machinery is dropped for the same kind of reason: it keys on
   a `NNN EARS-…` test-title prefix this repo has no convention for, so every code path
   would degenerate to "compatible". Porting it would have been dead code, not fidelity.

## 8. The guard contract — what a new guard must satisfy

Everything here is checked by `guard-test-coverage` and `workflow-auth`, so a guard that
follows it wires in with no rework, and one that does not goes red before review.

**File layout**

- Guard: `tools/lint/<name>-lint.mjs`. Plain ESM Node 22 (`.mjs`) — the repo's tooling
  language; ESLint lints `tools/**/*.mjs` under `no-undef`. **The flat layout is
  enforced, not requested:** `guard-test-coverage` treats any file under `tools/lint/**`
  that imports `lib/guard.mjs` as a guard and BLOCKS it if it sits in a subdirectory or
  lacks the `-lint` suffix. Both meta-guards derive their file sets from this shape, so a
  misplaced guard would otherwise be invisible to both at once.
- Test: `tools/lint/guard-tests/<name>-lint.spec.ts` — the name mirrors the guard file
  exactly. This pairing is what `guard-test-coverage` asserts.
- Fixtures: `tools/lint/guard-tests/fixtures/<name>/<case>/…` — a fixture case is a small
  fake repo tree; canned `gh` JSON goes in that case's `gh/` sub-dir.
- Shared helpers: `tools/lint/lib/guard.mjs` (reporter, repo root, tree walk, PR-event
  gating) and `tools/lint/lib/gh.mjs` (the `gh` seam). Do not re-implement either.

**CLI shape**

- Invoked as `node tools/lint/<name>-lint.mjs`, aliased as `pnpm lint:<name>` in
  `package.json`. No arguments in CI; flags are optional and must have a default.
- **Exit 0** = clean, or "nothing to check" (not a PR event, no PR number, the rule does
  not apply). Say so on stdout — a silent exit 0 is indistinguishable from a stub.
- **Exit 1** = findings, one line per finding on **stderr**, prefixed `[<name>]`, ending
  with a summary line that names the fix.
- Any other exit code is a bug in the guard.
- An unexpected exception exits 1 with the stack on stderr. Fail-closed: a guard that
  crashed did not clear anything. (Hook guards are the opposite — §2.2 — because they sit
  in the agent's own control flow.)

**Environment / seams** (all inert in production — unset means real behaviour)

| Variable                  | Meaning                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------- |
| `LINT_FIXTURE_ROOT`       | scan this tree instead of the repo root                                                     |
| `LINT_GH_FIXTURE_DIR`     | serve `gh <kind> view <n>` from `<dir>/<kind>-view-<n>.json` instead of spawning `gh`       |
| `LINT_PR_FILES_PAGE_SIZE` | shrink the paged file list's page so a spec can cross a page boundary with two entries      |
| `GITHUB_EVENT_NAME`       | a PR-gated guard runs only when this is `pull_request`                                      |
| `PR_NUMBER`               | the PR under test; a PR-gated guard exits 0 (skip) when it cannot resolve one               |
| `PR_BODY`                 | the event payload's body, authoritative over `gh pr view`'s `body` for that same PR         |
| `GH_TOKEN`                | required on any step that reaches GitHub — `workflow-auth` fails the build if it is missing |

`PR_BODY` exists because a `gh pr view` REST read immediately after PR creation has
returned a stale or absent body. The event payload is always current for the event that
triggered the run, so it wins.

**The changed-file list is PAGED — never read `--json files` for a verdict.**
`gh pr view <N> --json files` is page-limited (100 files) and says nothing when it
truncates, so a guard deriving its verdict from that array under-reads a large PR and goes
green on a violation it cannot see. **The rule: a guard whose verdict depends on the
changed set calls `ghPrFiles(<n>, cwd)` from `lib/gh.mjs`**, which pages
`repos/{owner}/{repo}/pulls/<n>/files` and returns the same
`{ path, additions, deletions, status }` entry shape. All five consumers were converted in
#449 — `test-presence`, `spec-link`, `stage-b`, `ux-record` and `product-note`. A guard owning its own `gh` runner pages through the shared
`pagePrFiles` loop with its own argv (`ghFilesArgs` in `stage-b` / `ux-record`) rather than
re-implementing the walk. Exhausting the page bound is an ERROR, not a truncated success:
each consumer fails closed, because a guard that read part of the diff has not cleared the
diff. `design-fidelity` was already on the paged endpoint before #449 — it needs each
file's `status` — through its own `gh api … --paginate --slurp` call; it is the precedent,
not an exception.

**Wiring convention for `pr-body-guards.yml`.** A job on the WARN plane there carries the
no-op fence `if: github.event.action != 'edited' || github.event.changes.body != null` — a
title-only edit changes no guard input, and a skipped check-run passes the merge gate. A job
on the BLOCK plane carries **no** fence, for the reason §2.1 gives: `classifyChecks` passes a
SKIPPED conclusion, so a fence a BLOCK guard could be skipped through is a hole in the gate.
Which jobs are on which plane is §5's business, not this paragraph's. The workflow also does
not cancel in-progress runs (§2.1).

**Wiring convention for a batch job.** A job may run several guards as STEPS instead of
one guard per job (the shape #205/PR #206 attempted). Severity then moves from the job to
the step, and the §2.1 pair is read off the step: a BLOCK guard step is a plain step (its
failure fails the job, and the job is in the `ci` needs-list), a WARN guard step carries
`continue-on-error: true`. That flag is also what makes the WARN step's finding
**invisible** — the step goes green and the collapsed log is the only trace — so a WARN
guard step must additionally satisfy both of these:

- it carries an **`id:`**, and
- **some other step of the same job reads `steps.<id>.outcome`** — the aggregation step
  that emits `::warning::` per failed guard, or a per-guard annotate step gated by
  `if: steps.<id>.outcome == 'failure'`. The reference counts wherever GitHub evaluates
  it: a `run:` body, an `if:` gate, or a `uses:` step's `with:` inputs (an
  `actions/github-script` aggregator has no `run:`); either syntax, `steps.<id>.outcome`
  or `steps['<id>'].outcome`.

Read `.outcome`, never `.conclusion`: `continue-on-error` rewrites the conclusion to
`success`, so a table built on it reports nothing, always. A WARN step with no reader is
the defect this rule exists for — the finding is swallowed AND §4's clean promotion window
is counted off a table the guard is missing from, which is a vacuous green rather than a
missing annotation. **`workflow-auth` enforces this** (`unaggregated-warn-step`, §5). Its
known limit is worth knowing before you wire one: a guard invoked through `uses:` (a
composite action) is not recognised as a guard step at all.

Promoting a batch-job step to BLOCK is therefore three edits, not two: drop its
`continue-on-error`, **remove its row from the aggregation step** (that table is the WARN
set), and update its §5 row.

**Testability**

The guard's decision logic is exported as a pure function and unit-tested directly; the
CLI wrapper (`main()`) is thin and runs only when the file is the process entry point.
The spec additionally spawns the real guard at least once against a fixture tree and
asserts the exit code — the exit code **is** the severity, so it is tested, not assumed.

**Wiring**

- WARN: a job in `ci.yml` (tree guards) or `pr-body-guards.yml` (PR-metadata guards) with
  `continue-on-error: true`, **not** in the `ci` needs-list.
- A job reaching GitHub carries `permissions: { contents: read, pull-requests: read }`
  (plus `issues: read` if it reads issues) and passes `GH_TOKEN` + `PR_NUMBER` on the
  invoking step. `workflow-auth` enforces this.
- A new row in §5 with severity, date, and promotion condition. The row is part of the
  guard, not documentation of it.
