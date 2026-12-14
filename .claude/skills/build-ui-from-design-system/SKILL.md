---
name: build-ui-from-design-system
description: The gate every UI diff in this repo passes before markup — vendor the design into design-source/, then climb the reuse ladder (design-source → whitelist registry → bespoke with a justification), then Stage A/B per task-cycle. Use before writing or reshaping any *.tsx view layer or *.css. Project-local; this repo only.
---

# build-ui-from-design-system — the UI gate

**Kind:** procedural · **Mode:** inline (the lead, or the implementer it
dispatches, runs this itself).

This is the **thin gate** in front of every UI diff. It does not restate the
standards; it points at where they live and enforces the order of operations:

- [`design-source/`](../../../design-source/README.md) — the design of each
  surface, vendored as a file. **The fidelity source of truth.**
- [`docs/design/ui-whitelist.md`](../../../docs/design/ui-whitelist.md) — the
  registry of settled, reusable element classes, plus the state of the kit —
  `src/ui` exists since #312; whether the registry has rows yet is that file's
  to say.
- [`.claude/rules/design-process.md`](../../rules/design-process.md) — the repo
  rules this skill enforces; its §3 owns the `/p` design system: source of truth,
  the artifact that mirrors it, page layout.
- [`task-cycle`](../task-cycle/SKILL.md) stages **1b** (Stage A) and **5**
  (Stage B) — the owner's two check-ins. This skill never replaces them.

## When this applies

Any task that creates or reshapes an interface: a page, form, control, layout,
overlay, or an empty / error / loading state. Mechanically: any non-test `*.tsx`
or `*.css` under `src/` (the same definition `pnpm lint:stage-b` uses).

**Classify by the touched surface, not by the issue's label.** A task filed as
`chore`, "tooling" or "a small fix" that changes what the owner can see is a UI
task and runs this gate. The Payload admin surface counts.

## The ladder (the whole procedure, in order)

**0. Is the design in the repo, and is it a VISUAL one?** Two questions, both
asked before any markup — presence, then fidelity.

**0a. Presence.** `ls design-source/` and read its index (`Covers` names the
`src/` paths each row owns). If the surface's design source is **not** there,
stop and vendor it first (rule 1 of `design-process.md`) — a link, a screenshot
pasted in the issue, or an owner's prose description does **not** substitute. If
no design exists at all, this is a Stage-A task: go to
[`author-design-mockup`](../author-design-mockup/SKILL.md) for a whole surface,
or to step 2 below for a single element class.

**0b. Fidelity.** Read the row's `fidelity` cell. `visual` / `canvas` — build to
it. **`wireframe` — STOP: the surface has a layout and no visual language, and
building the look from one is the 2026-08-26 incident (#312/#314 — owner rejected
the stand).** That is a stop-state question to the owner, not a licence to
reproduce the grey boxes faithfully. The build resumes only once the owner's
decision is recorded — a visual source vendored, a standard design system + version
named in the row (`system: … @ default theme`, `fidelity: visual`), or a
`Design-fidelity: GO — <owner, date>` line in the PR / linked issue. Check with
`pnpm lint:design-fidelity <PR>` (BLOCK, `.claude/rules/design-process.md` §1).

**Never build from a build.** If the only artifact you were handed is our own
rendered page or an export of it, say so and ask for the original — that
substitution cost three owner escalations on 2026-07-27.

**1. Reuse from `design-source/`.** The unit you need may already be designed —
for this surface or another one. Grep the folder before claiming anything is
new. Build the unit from the vendored file's actual values, not from a
re-narration of them; if you hand the work to a subagent, hand it the **file
path** plus "the source overrides any prose in this brief".

**2. Adopt from the kit and the whitelist registry.** `src/ui` exists since #312
— read [`src/ui/README.md`](../../../src/ui/README.md) for what it covers and
import from `@/ui` rather than rebuilding it (EARS-430: hand-rolled styles are a
review stop-factor). Then check
[`docs/design/ui-whitelist.md`](../../../docs/design/ui-whitelist.md) for the
element class; that file states whether the registry has rows yet. If the class
is missing and the look is genuinely open,
dispatch [`research-ui-element`](../research-ui-element/SKILL.md) rather than
inventing a look at the keyboard.

**A gap claim needs TWO source lines.** «The kit has no X», «neither shadcn nor
Refine gives an X» is a claim about the SOURCE, and it is admissible only with
both of these, quoted where the claim is made:

1. the output line(s) of **`pnpm ui:inventory`** (`tools/ui/inventory.mjs` —
   every export of `src/ui/**` as one table, no args, no network) showing that
   the export is absent;
2. the **URL of the component page** that was checked on `ui.shadcn.com` or
   `ui.refine.dev`.

Without both, the claim is **not verified**: it does not enter a plan, a brief,
or a rung-3 bespoke justification, and it unlocks nothing. Checking a derived
artifact — one vendored BLOCK — and concluding something about the design system
is the 2026-07-27 error in a new costume, and it is what this rule exists to stop
(#494).

Three guards read this rung on a PR's diff. Two read the platform app's
markup and are WARN — `pnpm lint:primitives-first <PR>` (a raw control the kit
already owns, and `useState` field state where the `form` block applies) and
`pnpm lint:interaction-states <PR>` (a clickable with no hover / focus-visible /
disabled treatment); both take rung 3's justification INLINE at the call site,
as a `primitives-first-ok: <reason>` / `interaction-states-ok: <reason>`
comment. The third is **`pnpm lint:whitelist-blocks <PR>`
(`tools/lint/whitelist-blocks-lint.mjs`), and it is BLOCK**: it reads THIS
registry's settled rows and fails a diff that builds one of those element
classes out of primitives instead of importing the row's implementation. Its
only escape is step 3's owner record. Severities of record:
[`docs/ci-guardrails.md`](../../../docs/ci-guardrails.md) §5.

**3. Bespoke — allowed, never silent, and WHOSE call depends on the registry.**
Two different situations wear the same word, and #482 separates them:

- **The registry has NO row for the class.** Bespoke is the correct outcome and
  the justification is YOURS. Its one-line shape is owned by
  [`docs/design/ui-whitelist.md`](../../../docs/design/ui-whitelist.md) →
  «Bespoke — the last resort, and what "justification" means»; copy the template
  from there into the PR body rather than from here, because a second copy of it
  is the one that goes stale (#486).
- **The registry HAS a settled row and you are departing from it.** That is not
  yours to certify. The record is the OWNER's, in the PR body or a comment on
  the linked issue, tail included:

  ```
  Bespoke-UI: GO — <owner, date> — <what was approved>
  ```

  A justification written into the component's own doc-comment is exactly what
  this replaces: PR #470's `RequestsTable.tsx` did that and the owner rejected
  the stand on 2026-09-15 (#481). `pnpm lint:whitelist-blocks <PR>` is the
  check, it is BLOCK, and nothing else clears it.

If the same class goes bespoke on a second surface, that is decision-debt: file
it (`surface-decision-debt`), it is the signal the class belongs in the registry
or in #112.

**4. Decide the UX, and sign the decision in the PR — the `UX-record:` block.**
Composition, control choice, grouping, states, feedback and post-submit
behaviour are YOURS to decide (owner ruling, Антон, 2026-09-02 —
[`.claude/rules/design-process.md`](../../rules/design-process.md) §1); the
visual language and product forks are the owner's. Decide them before writing
markup and record them in the PR body, all six facets, one line each:

```
UX-record:

- Composition: what dominates the screen, what recedes, and why that matches its purpose
- Controls: which `@/ui` controls carry each input, and why not a hand-rolled one
- Grouping: how the fields and blocks are grouped (a flat list of N inputs is a decision too)
- States: default / hover / focus-visible / active / disabled / loading / empty / error /
  permission-denied / long content — and which of them the design source does NOT show
- Feedback: what the user sees after each action, and where it appears
- Post-submit: where the user lands, and what changed there
```

The fence above marks this as an EXAMPLE: paste the real block into the PR body
**unfenced**, because the guard strips fenced text and HTML comments
(`tools/lint/lib/guard.mjs`) — a fenced copy records nothing.

A view-layer diff that decides no UX at all (a rename, a prop rewire) records
the self-certification instead, on one line:
`UX-record: N/A (no UX decisions) — lead-certified`.

This replaces an unsigned checklist: until #433 the state list here was a
reminder nobody had to sign and nothing read, and the price is in that issue —
eleven ungrouped fields on the finance request form because no one was licensed
to group them, and a hand-rolled select beside `src/ui/select.tsx`. Check it with
`pnpm lint:ux-record <PR>` (WARN — [`docs/ci-guardrails.md`](../../../docs/ci-guardrails.md) §5).
The `frontend-design` skill is still loaded before markup, per task-cycle stage 3.

**5. Keep app glue out of the presentation.** Data fetching, auth gating, error
copy and routing live in the route/module; the component is the presentation
scaffold. Module boundaries are machine-checked (`pnpm boundaries`, ADR-002).

**6. Verify it yourself, then show it the way the change tier says.** The
acceptance protocol — every state driven through Playwright, the full-page
2 breakpoints × 2 themes × forced `:hover` / `:focus-visible` / `:active`
matrix, the UX sanity pass, the artifacts under `docs/evidence/<issue>/`, and
the showing the PR's change tier puts in front of the owner (`Change-tier:`,
[`.claude/rules/change-tiers.md`](../../rules/change-tiers.md)) — lives in ONE
place and is not restated here: [`task-cycle`](../task-cycle/SKILL.md) stage 5.
Run it as written; a red, error-stuck or skeleton-stuck screen is a stop state,
not something to hand over.

**7. Record Stage-B in the PR.** The PR body's `Stage-B:` line gets the real
value for its tier, in one of the shapes the table in
[`design-process.md`](../../rules/design-process.md) §2 owns. Check it with
`pnpm lint:stage-b <PR>` before merging. A diff that changes a token value or a
kit unit's look or states also owes the artifact re-sync of §3 there, which
decides the PR's linkage line.

## Output

- A UI diff whose every value traces to a file in `design-source/`.
- An explicit reuse decision in the PR body: reused / adopted / **bespoke +
  justification**.
- A filled `UX-record:` block (step 4) — or the one-line lead self-certification.
- A filled `Stage-B:` line, and — when the class became reusable — a new row in
  `docs/design/ui-whitelist.md`.

## Failure modes

- **Building from issue prose while the canvas sits unvendored** — the founding
  error this whole convention exists to stop.
- **Taking a build or an export for the original** (2026-07-27).
- **Skipping Stage A** — markup before the owner picked a direction; the price
  was the #76 and #84 rework cycles.
- **On an Ask PR, a screenshot instead of a live URL** at Stage B, or tearing
  the stand down before the verdict.
- **"Nothing above bespoke covers this, so the procedure does not apply."** The
  ladder is designed to run even when no rung above bespoke answers; skipping it
  is how bespoke becomes invisible.
- **Silent bespoke** — no justification line, so nobody can see the debt
  accumulating.
- **An unverified gap claim** — «the kit has no X» from a grep of one block.
  2026-09-15: the lead grepped only the Refine `data-table` block, declared «no
  totals row», and `TableFooter` was already vendored in `src/ui/table.tsx`; the
  owner refuted it with the ui.shadcn.com Table page. The block itself really did
  not render footers (no TanStack `getFooterGroups()` wiring) — the FALSE
  conclusion was about the SYSTEM, not about the block. Two source lines (rung 2
  above) or the claim is not verified (#494).
- **Waiting for the owner to compose the screen** — what a missing or
  `wireframe`-only source does and does not stop is
  [`design-process.md`](../../rules/design-process.md) §1; step 4 above is where
  your composition is recorded.
