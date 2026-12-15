---
name: task-cycle
description: Mandatory lifecycle for every tracked task in this repo — issue → proportional plan → design gate (UI) → owner "go" → implementation (TDD) → review → acceptance routed by change tier → merge → close. Use when picking up, planning, implementing, reviewing, or closing any task. Project-local; this repo only.
---

# task-cycle — the task lifecycle regulation

Agreed by the owner in issue #65 (v3, 2026-07-24), extended in #92 (v4,
2026-07-30). Written against real retro symptoms: a session running to merge
without a "go", a screenshot offered as acceptance, a domain "decided" by
extrapolating a Caddyfile. Every tracked piece of work passes these stages, in
order.

## Stage 0 — file it

Work exists as a task BEFORE the first edited file: code/dev → GitHub issue;
org/strategy → Plane `BBMP-*` (`--workspace bbm`). On the issue: type label,
epic link / blocked-by, honest origin (owner request vs agent initiative —
mark which). Classify against the spec gate: a new platform module or new
user-facing behavior → the task needs a spec (stage 1a); CMS-contract upkeep
and chore/fix work → no spec.

**Scope gate — what is not a tracked task.** An answer, an analysis, a review
of something that exists, an export or a report changes no repository file and
runs directly: no issue, no worktree, no `pnpm install`, no repo checks. The
cycle starts at the first repository change; a request whose deliverable lives
entirely in issues or the board follows `task-canon` §4 (claim without a
worktree).

## Stage 1 — orient & plan (no implementation)

The session's first reply is a "Session plan": task type; 1–3 deliverables;
why; scope — what is IN and what is explicitly OUT. Everything inherited from
a handoff, task text, or config is a HYPOTHESIS: a mismatch with the tracker,
or an unproven "already agreed" claim, goes to the owner as a question — it is
not executed. (Memory: `orient-before-acting`.)

**Proportionality check — mandatory before the plan is offered.** Ask four
questions: is the need one-time or recurring; what is the smallest disposable
action that achieves the real outcome; which permanent code, interface or
process would the proposal add; and which of those permanent artifacts is
required by recurring use or by a durable security/data invariant. A one-time
data repair or backfill defaults to a private temporary script or direct
operator action using existing public module boundaries — not a reusable
runtime, CLI, API or UI. The plan carries this exact owner-visible line:

`Соразмерность: <one-time|recurring> → <smallest sufficient path>; permanent artifacts: <none|justified list>`

If the disposable and reusable approaches both remain plausible, or the
reusable approach materially expands the requested surface, ask the owner
before the go. A review finding that keeps expanding a one-time mechanism is a
signal to return to this check, not an instruction to harden the mechanism
indefinitely. (Owner correction 2026-09-01 after PR #426.)

**The plan carries a mandatory `Диспатч:` line** — the split between what a
subagent gets and what the lead keeps. Its exact template, the thresholds
behind it and the «≤1 file, one attempt» exemption are owned by
[`.claude/rules/lead-delegation.md`](../../rules/lead-delegation.md) §3 and are
not restated here. What stage 1 requires is that the line is in the plan and
**owner-visible BEFORE the «го»**, not decided while working: a plan whose lead
column contains implementation, drafting or bulk recon is **wrong at approval
time** — it is corrected before the go, not after. (2026-08-25: the owner had
to say «оркеструй» five times in one week.)

Any external reference the plan leans on (mockup, prototype, config) is named
with an **artifact passport: path + owner + type — original / export / build**;
if the original was not opened, the plan says «оригинал не проверен» outright.
(2026-07-27: the build `deploy/index.html` and an export were taken for the
mockup — three owner escalations to reach the Claude.Design original.)

## Stage 1a — spec (new module / user-facing behavior only)

A light spec in `docs/specs/` (template: `docs/specs/README.md`): requirements
as **EARS clauses** with stable `EARS-N` ids + acceptance scenarios ("how the
owner verifies it works") naming the clauses they exercise. The spec is the
subject of the stage-2 "go": the owner approves IT, not an abstract plan. EARS
was adopted by the owner 2026-08-05 (#135) for every new spec; an existing prose
spec is upgraded on touch, never by a mass rewrite (see `docs/specs/README.md`
§ EARS). Chore/fix/CMS-contract tasks skip this stage —
except the two rules below, which have no exemption by task type.

**CRUD-чек — mandatory for any form**, whatever the task is labelled: a task of
ANY type that adds or changes a form runs it. Spell out Create/Read/Update/
Delete and write down which scenario is NOT supported and why. (2026-07-30:
/p/hours shipped an upsert with no pre-fill — «как редактировать участников?»
four minutes after the final report.) **A change to any computed/money formula
ALWAYS needs a spec + an independent review of that spec**, even when the task
arrived as a layout fix; an owner's answer inside AskUserQuestion is not a
spec. (2026-07-30: the auto-rate «середина трети» was settled by one
AskUserQuestion.)

## Stage 1b — design gate (Stage A)

A new or reshaped UI surface gets **2–3 design options** to the owner BEFORE any
code; the owner's pick is recorded in the issue. No pick — no markup. An option
is a sketch or mockup of ANY fidelity that is enough to choose a direction — a
described layout, a wireframe, a rendered page; the lead (or the implementer it
dispatches) prepares them, the owner picks. (Owner decision 2026-07-30; the
price of not having this gate was the rework cycles #76 and #84.)

The pick is then **vendored as a file in `design-source/`** and the build goes
against that file, never against issue prose
([`.claude/rules/design-process.md`](../../rules/design-process.md)). Procedure:
the skills [`author-design-mockup`](../author-design-mockup/SKILL.md) (whole
surface) and
[`build-ui-from-design-system`](../build-ui-from-design-system/SKILL.md)
(element class, incl. the reuse ladder).

## Stage 2 — the "go" gate (key)

Implementation starts only after the owner's EXPLICIT confirmation IN THIS
SESSION on the presented scope (for spec tasks — on the spec). Handoff ≠ go;
task text ≠ go; a config/Caddyfile ≠ an owner decision. The "go" freezes the
scope: inside it the agent is autonomous through merge; stepping outside it
(new files/domains/repos/deploys beyond what was stated) = a new checkpoint
with the owner. An owner reply that is itself a clarifying question is NOT an
answer: proceeding on a default is allowed only for reversible actions, and any
such default MUST land in the final report's «Отклонения от конвенций» line as
"applied without owner confirmation: \<what\>" — never only in a flags list.

## Stage 3 — implementation

Branch `<type>/<N>-<slug>` off fresh `main`; Conventional Commits. Root cause,
not workarounds — if a workaround is unavoidable, stop and file a separate
blocked-by task (memory: `fix-root-cause-not-workarounds`). **TDD — hard rule
for platform-module code:** no production module code without a failing test
first; derive tests from the spec's acceptance scenarios where a spec exists.
That is a working practice, not a history to prove: the evidence is tests that
cover the change, green, and confirmed by the stage-4 review. A separate RED
commit is welcome, never required.
(The CMS mirror is covered by the site's contract test — unchanged.) Before
pushing, run `pnpm ci:verify-base` (exit 0 green / 1 red / 2 pending): an
inherited red on `main` must not be mistaken for your own, and on exit 1 the
command prints the disclaimer to paste into the PR body.

**UI diff** (`*.css`, view-layer `*.tsx`): load the `frontend-design` skill
BEFORE writing markup, and list explicitly the states the prototype does not
show — hover, focus, empty, loading, error. **Dispatch:** implementing a module
goes to a subagent; the lead writes only edits of ≤1 file itself. Every `Agent`
call names an explicit `model`.

## Stage 4 — review (mandatory)

PR with a linkage line + the PR template (`.github/pull_request_template.md`).
**Two linkages, and the rule is which one is TRUE:** `Closes #N` when this PR
finishes the issue, `Part of #N` when it is a SLICE and the parent stays open
after the merge — `pnpm pr:land` accepts both, and a `Part of` parent must still
be OPEN. Never file a sub-issue just to have something to close: #261 / #270 /
#279 are three issues that existed only to satisfy `Closes #N` (#299). An
independent review subagent (fresh context, read-only) posts a PR comment
containing a `VERDICT: APPROVE | REQUEST_CHANGES` line. **The review is
dispatched by the orchestrating lead, never by the implementer:** a review the
implementer commissioned for its own PR does not satisfy this gate and is
re-run by the lead. (2026-07-24: PR #72's implementer self-commissioned its
«independent» review; the lead's re-review was still required.) On
REQUEST_CHANGES: address every point — fix it, or reject it with reasoning in
the thread — then re-review, looping until APPROVE. **A re-review is delta-only by
default** — the lead re-dispatches `bbm-reviewer` on the same PR; scope and
full-review fallbacks are owned by `.claude/agents/bbm-reviewer.md` («Re-review:
delta mode»); add «full review» to the brief to force one. **TDD extends to review
fixes: every blocker gets a RED test before its fix**, asserting the behaviour
the reviewer said is missing or wrong and green once the fix lands — test and
fix may share a commit.
A blocker rejected with reasoning needs no test; a blocker that is genuinely
untestable says so in the thread, in that blocker's own reply. **Tests are read
against the SPEC's acceptance scenarios, never against the implementation:** a
test that encodes what the code happens to do, where the spec says something
else, is a BLOCKER — it converts the defect into a passing suite and every later
session inherits it as settled truth. This is stage 3's
rule applied where the defect rate is highest — a fix written straight into the
code has no failing artifact to prove it addressed the finding, and round 2 then
spends itself on a defect round 1's fix introduced (PR #282 took three rounds
exactly that way, PR #294 two; every extra round lengthens the session and breeds
incidental findings). The fix-agent's brief carries this line. **The review-free class is
the Ship change tier** (`.claude/rules/change-tiers.md` owns the tiers and the
classifier that floors them): a verified Ship PR — plain prose, a capped copy or
presentational tweak, or test-only — merges on green CI without the review subagent and without the
iteration-end gate. **Show and Ask run both** — any code, tooling or migration
change, and ANY edit to a canon file (`.claude/**`, root `CLAUDE.md` /
`AGENTS.md`), prose or not, since those paths floor at Ask: the independent
review above, plus the iteration-end gate before the review is requested
(dispatched, never self-checked; what its verdict permits — including its one
BLOCKED-but-proceed escape — is owned by
`.claude/skills/run-iteration-end-checklist/SKILL.md`). A canon edit changes how
every future session behaves; that is exactly why it does not count as docs.
`pnpm pr:land` re-proves the tier from the changed-file set and refuses a
declaration below the minimum, so the class cannot be claimed by the body line
alone. This boundary is defined here and nowhere else — other files point at it.
Decision context goes onto the PR as comments, proactively (memory:
`always-document-on-prs`).

## Stage 5 — acceptance of visible changes (blocks merge)

An owner-visible change does NOT merge without the owner's "принято". **Where it
is given follows the PR's effective change tier** (`.claude/rules/change-tiers.md`):

- **Ask** — on a LIVE stand. The showing is a real URL the owner opens
  themselves: normally the preview stand; until it exists — the dev stand or a
  tunnel. A screenshot or a localhost render is the agent's working evidence,
  never the showing. Recorded as `Stage-B: GO — <owner, date>`.
- **Show** — on the agent-captured Playwright screenshots posted in the PR, with
  no stand visit. Items 2–5 below still run in full — the journey, the eyes-on
  matrix, the UX-sanity pass and its `UX-record` / `UX-sanity:` records are
  mandatory on Show — and item 6's invitation is the PR comment carrying the
  frames instead of a URL. Recorded as `Stage-B: GO (screenshots) — <owner, date>`.
- **Ship** — no stand and no screenshot ceremony: Stage-B is the owner's decision
  in chat, recorded as today.

`pnpm lint:stage-b <PR>` routes the record by the same effective tier: a
screenshot GO on an Ask PR is not evidence. **This section is the single home of
the acceptance protocol** — the UI skill
(`.claude/skills/build-ui-from-design-system/SKILL.md` step 6) points here and
does not restate it.

**1. The stand — seeded, and booted by the LEAD's own session** whenever the owner
opens it (Ask). Never by a subagent: a subagent's listeners are reaped when it
returns, and the owner then opens a dead URL. On Show the stand only feeds the
capture, so the capturing agent may boot its own. Take the port with `pnpm dev:ports`, start it as
`PORT=<n> pnpm dev` (range 3000–3009; never kill a listener you did not start —
`.claude/rules/parallel-sessions.md`). The data comes from the worktree's own
branch DB: `pnpm dev:db:branch` migrates AND seeds it, `pnpm dev:seed` refreshes
it. That **the stand carries representative scenario data** which makes the
accepted behavior meaningful is a precondition, not a nicety — the owner must not
spend an acceptance slot on «x»-rows; an empty state is sufficient only when
that empty state is what is being accepted. The stand stays UP until the verdict.

**2. The journey — driven through Playwright by the agent, every state.** Not
the happy path only: list, filtered, empty result, record, form error, mutation
failure — whatever states the surface actually has. Driven while logged in as
the seeded test user (`.claude/rules/dev-env.md` names where the `bbm-test` /
`bbm-member` password lives; read it into env, never into a tool call — two
rotations, #296 and #313, were paid for typing it into one). Green `curl` plus
unit tests do not satisfy this: 2026-07-24 the P2b invite nearly went out on
curl evidence and the Playwright pre-pass caught a login-blocking IdP defect
(«Ты проверял через Playwright CLI?»).

**3. The eyes-on matrix.** Every driven state is captured as a FULL-PAGE
screenshot at 3 breakpoints (primary 2560×1440, desktop 1440×900, mobile 390×844;
`/p/world` at the size its `design-source/world/README.md` rules) × 2 themes
(light, and dark through the theme's own `.dark` class — the workspace ships no
user-facing switch), plus the surface's primary control in `:hover`,
`:focus-visible` and `:active` FORCED through CDP (`CSS.forcePseudoState` on one
session per state), never hoped for from a pointer that may or may not have
landed. Capture lands in `.playwright-mcp/` — the target the
screenshot-path-guard steers capture to (`docs/ci-guardrails.md` §6, BLOCK) — and the
frames worth keeping are promoted into `docs/evidence/<issue>/` with a README
naming what each step shows. Retention: one folder per issue, a re-taken frame
REPLACES its predecessor rather than adding a `-v2`, and the folder is dropped
when its epic closes.

**4. The UX sanity pass, before the invitation goes out (#423).** The lead
dispatches a SHORT, fresh-context agent over those SCREENSHOTS (not over the
diff), which returns one verdict — «clear», or the specific defect to fix before
the owner sees it:

- (a) the screen has a **dominant element** matching its purpose;
- (b) **primary / secondary / archived tiers are visually distinct**;
- (c) blocks are **not uniform equal-weight boxes**;
- (d) **states (empty / degraded) stay legible**.

Green scenarios are not readiness to show. 2026-08-31, #357 / PR #422: a stand
with 8/8 green Playwright acceptance scenarios was rejected on sight — the
`/p/finance` overview's total card was indistinguishable from an account tile,
«всё стерильно-одинаковое». A Playwright run has no opinion about where the eye
lands first. The four checks are about hierarchy and legibility, not taste,
which is what makes them cheap enough to be mandatory. The verdict goes in the
task's report.

The verdict is also an ARTIFACT: a `UX-sanity:` record on the PR, without which a
UI diff cannot reach `Stage-B: GO` — marker and check in
`.claude/rules/design-process.md` §2 (`pnpm lint:stage-b <PR>`, BLOCK).

**5. DoD — a red, error-stuck or skeleton-stuck screen is not handed to the
owner; that is a stop state, not an acceptance.** The agent LOOKED at the frames
it captured. Anything odd in them is re-observed live before the invitation — an
inference («скорее всего, момент загрузки») is not an observation.

**6. The invitation.** On Ask its FIRST line is the live URL (memory
`proverit-glazami-is-live-ui-only`); login and where to get the password follow
on the next line; the screenshots are attached as eyes-on evidence and never
lead or substitute. On Show its first line is the PR comment that carries the
frames, and those frames ARE the showing. The owner is never handed a test script («scenario 1: add a
member…»): the invitation carries the agent's own per-scenario evidence
(scenario → driven → result → capture) and asks only «принято?». An unanswered
design/visual question = merge stays blocked.

Invisible changes (internals, refactoring, docs, backend without UI) skip this
stage — no screenshot ceremony on backend work — but the PR still records
**which** case it is: every PR carries a `Stage-B:` line (`GO` / `GO (screenshots)`
on Show / `batched at #N` / `N/A — lead-certified`), checked by
`pnpm lint:stage-b <PR>`, and a UI diff
also carries the agent's `UX-record:` block, checked by
`pnpm lint:ux-record <PR>` (both: `.claude/rules/design-process.md`).

## Stage 6 — merge (autonomous)

APPROVE + green CI (check the actual check-run statuses — not "probably
passed") + for visible changes the recorded stage-5 "принято" → the agent
merges itself with `pnpm pr:land <PR>`, never a raw `gh pr merge` — the gate,
its exit codes and the base-freshness check are
[`merge-when-green`](../merge-when-green/SKILL.md) (memory:
`agent-merges-prs-after-review`). After the deploy
— **postcheck: the commit deployed on prod == `origin/main` HEAD** (recipe in
`deploy/README.md`); on a mismatch, finish shipping it, don't just report it.

**Documentation DoD (#135):** a feature is done when it has **code + tests +
spec + a user-facing instruction in the KB** (`bbm-kb`) — "how a person uses
this", in the owner's language, not a changelog. Missing instruction = the
feature is not done: file it as a blocked-by issue against `bbm-kb` before the
final report and name it there. Invisible work (internals, refactors, tooling)
carries no KB instruction; the spec and tests still apply. A spec that changed
behavior gets its `status:` moved in the same PR (`docs/specs/README.md`).

Then the final task report to the owner, in the fixed four-part shape owned by
`.claude/skills/report-task-outcome/SKILL.md` — read it at report time.

## Stage 7 — close

Issue closed (verify `Closes #N` actually fired — a `Part of #N` PR closes
nothing by design, so its parent is closed by hand when the last slice lands)
with a results comment in the
fixed shape (`.claude/skills/write-iteration-summary/SKILL.md`): artifacts
(spec + KB instruction named by link — the stage-6 documentation DoD is
verified here, not assumed), what was done, what got unblocked + the mandatory
line
**«Отклонения от конвенций: нет / \<список\>»** (significant deviation → its
own issue; minor → a line in `DEBT.md`). **The same line is repeated in the
session's final report** — the report contract of
`.claude/skills/report-task-outcome/SKILL.md`. Plane task (if any) → Done + a results comment. Branch deleted. The next step is NAMED as a recommendation
but not started without a "go" — stage 2 of a new cycle.

## Enforcement hooks — no longer deferred

The 2026-07-24 deferral is lifted (owner, 2026-07-30): the "first recurrence"
trigger fired five times over. The hook stack is issue **#91** — what each hook
blocks vs. warns, its carve-outs, and the `BBM_HOOKS_DISABLE=1` kill switch are
documented in [`tools/hooks/README.md`](../../../tools/hooks/README.md).
Standing rule: **a recurrence of a theme this prose already covers escalates to
a hook/lint — not to more prose.**
