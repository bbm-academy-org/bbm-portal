---
name: run-iteration-end-checklist
description: The lead's inline self-check of what CI cannot see on a Show or Ask PR — scope and spec, migrations, docs, decision debt, rendered frames, the tests CI does not run. Use after the implementation is done and before dispatching the review. Project-local; this repo only.
---

# run-iteration-end-checklist — what CI cannot see

**Mode:** inline, by the lead, on every Show and Ask PR before the stage-4
review is dispatched (`.claude/skills/task-cycle/SKILL.md`). It has no report
and no PR comment of its own: fix what fails, then dispatch the review. Unit
and platform-integration tests, types, lint and module boundaries belong to CI;
the merits of the change belong to the independent reviewer, whom this check
never replaces.

1. **Scope proportionality / spec / ADR gate** — task-cycle stages 1, 1a and 2.
   Compare the plan's `Соразмерность:` line with the actual diff: a one-time
   operation has not grown a permanent CLI/API/UI/runtime unless recurring use or
   a durable security/data invariant requires it. If review fixes expanded the
   mechanism, revisit the proportionality decision instead of hardening it. A new
   platform module, new user-facing behaviour, an added or changed form, a
   changed computed/money formula and an architectural decision each owe what
   stage 1a names; the form and the formula have no exemption by task type.
2. **Migrations committed** — a collection/global change carries its
   `pnpm migrate:create <name>` output under `src/migrations/` in the same PR
   (`push: false`, so a missing migration is a broken deploy).
3. **Docs that describe the changed surface** — `README.md`, `deploy/README.md`,
   `tools/hooks/README.md` or the owning skill is updated when commands, hooks,
   ops steps or conventions changed. Prose about something that no longer exists
   is a failure.
4. **Decision-debt pass run** — `.claude/skills/surface-decision-debt/SKILL.md`
   was executed and every item is routed: an issue, a `DEBT.md` line with a
   return condition, or an explicit write-off.
5. **Rendered frame per changed route** — on a UI diff
   (`.claude/rules/design-process.md` §2), at least one screenshot of EVERY
   changed route/surface, taken at this head on a running stand that meets the
   representative-data precondition of `.claude/skills/task-cycle/SKILL.md`
   stage 5, is linked. Green tests and green guards are not a frame. When none
   exists, the issue's stop-state comment says `SURFACE NEVER RENDERED`.
6. **Tests CI does not run** — no workflow runs the specs directly in
   `tests/int/` or anything in `tests/e2e/`. A change to Payload, a UI route,
   sign-in, leads or the site dispatch runs the specs that cover it locally, green
   at this head (`.claude/rules/parallel-sessions.md` for how).
