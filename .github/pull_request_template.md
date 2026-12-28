<!-- task-cycle: .claude/skills/task-cycle/SKILL.md -->

## What

<!-- What changed, in product language where possible. -->

## Why

<!-- ONE linkage line, whichever is TRUE (a Ship PR without an issue deletes it):
       Closes #<issue>   — this PR finishes the issue
       Part of #<parent> — this PR is a SLICE; the parent stays open after the merge
     Never file a sub-issue just to have something to close.
     Rule: task-cycle stage 4 (.claude/skills/task-cycle/SKILL.md). -->

Closes #

## Product note (RU)

<!-- Две фразы продуктовым языком: что читатель теперь увидит. Для PR, который
     никто не видит (тулинг, доки, бэкенд без UI), допустимо `none`.
     Проверяется гардом product-note — docs/ci-guardrails.md §5. -->

none

## Task-cycle checklist

- [ ] The owner's "go" covers this scope (stage 2)
- [ ] Spec in `docs/specs/` (only if new module / user-facing behavior)
- [ ] TDD for platform-module code: tests cover the changed behaviour and are green (or no module code touched)
- [ ] Owner-visible change → acceptance planned/recorded where the tier puts it (stage 5: Ask live stand, Show PR screenshots) — or invisible, stage skipped
- [ ] Deviations from conventions: none / listed in the results comment

## Change tier

<!-- Replace the line below with exactly ONE line, at or above the minimum the
     changed files require (raise it freely, never lower it):
       Change-tier: Ship — <reason>   (prose / copy / a small presentational tweak, or test-only)
       Change-tier: Show — <reason>   (ordinary UI or logic, no Ask path)
       Change-tier: Ask               (auth, money, migrations, infra, .claude/, tools/, deps, API)
     Rule: .claude/rules/change-tiers.md · check: `pnpm lint:change-tier <PR>` -->

Change-tier: <Ship | Show | Ask> — <reason>

## Stage B

<!-- UI PR only (non-test *.tsx / *.css under src/); otherwise delete this
     section, "UX sanity" and "UX record". Replace the line below with ONE of:
       Stage-B: GO — <owner, date>                        (owner's «принято» on a live stand)
       Stage-B: GO (screenshots) — <owner, date>          (Show tier only: «принято» on the PR screenshots)
       Stage-B: batched at #<gate issue>                  (acceptance deferred to an agreed gate)
       Stage-B: N/A (no visual surface) — lead-certified  (no visual surface changed)
     Rule: .claude/rules/design-process.md · check: `pnpm lint:stage-b <PR>` -->

Stage-B: <GO — owner, date | GO (screenshots) — owner, date | batched at #N | N/A (no visual surface) — lead-certified>

## UX sanity

<!-- The LEAD's own pass over the CAPTURED SCREENSHOTS, run before the owner is
     invited to the stand (owner rule, Антон, 2026-08-31). Required whenever
     Stage B above is a GO; `batched at #N` and the lead self-certification do
     not need it. The facets are task-cycle stage 5 item 4
     (.claude/skills/task-cycle/SKILL.md) — answer each, do not restate it.
     Fill every angle-bracket below: a bare `UX-sanity: OK` is not a record.
     Rule: .claude/rules/design-process.md §2 · check: `pnpm lint:stage-b <PR>` -->

UX-sanity: <the verdict>

- Screenshots: <the paths or URLs judged>
- Dominance: <verdict for this facet>
- Tiers: <verdict for this facet>
- Equal boxes: <verdict for this facet>
- Legible states: <verdict for this facet>

## UX record

<!-- The agent's UX decisions on this diff. Required on a UI diff (non-test
     *.tsx / *.css under src/); the procedure that produces it is
     .claude/skills/build-ui-from-design-system/SKILL.md step 4 and the ownership
     split is .claude/rules/design-process.md §1.
     A view-layer diff that decides NO UX (a rename, a prop rewire) records the
     self-certification instead, on one line:
       UX-record: N/A (no UX decisions) — lead-certified
     Check: `pnpm lint:ux-record <PR>` -->

UX-record:

- Composition: <what dominates, what recedes>
- Controls: <which kit controls, and why not a hand-rolled one>
- Grouping: <how the fields and blocks are grouped>
- States: <empty / loading / error / permission-denied / long content>
- Feedback: <what the user sees after each action>
- Post-submit: <where the user lands, and what changed there>
