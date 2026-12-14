---
paths:
  - 'src/**/*.tsx'
  - 'src/**/*.css'
  - 'design-source/**'
  - 'docs/design/**'
  - '.github/pull_request_template.md'
---

<!-- READ-ON-DEMAND (`paths:` frontmatter, so not always-on). The frontmatter must stay the first bytes of the file. Indexed in AGENTS.md §0: read it before any UI work and before opening any PR (§2, the `Stage-B:` line). -->

# Design process — build from `design-source/`, record Stage-B

Canon: task-cycle stages 1b (Stage A) and 5 (Stage B). §3 owns the `/p` design system.

## 1. The design of a surface is a file in `design-source/` — or a standard system named there

- **Build to the file, not to issue-body prose.** The owner-approved mockup /
  canvas / layout is vendored **verbatim** into [`design-source/`](../../design-source/README.md)
  BEFORE the build starts. Issue text is a lossy transcription of it; where the
  two disagree, the file wins — **but only at `visual`/`canvas` fidelity**, see
  the fidelity clause below.
- **A standard design system + version is a legitimate visual source.** A
  provenance row may name one at `fidelity: visual` — the `system:` form, e.g.
  the shadcn/ui default theme via ui.refine.dev — instead of pointing at a
  vendored file; the system's published theme is then the source, and nothing is
  vendored. Owner decision, Антон, 2026-08-26 (#359/#360): an internal tool on a
  stock theme does not get mockup ceremony.
- **Vendor EVERY source the surface renders**, not only the headline one — a
  screen that renders a card whose design lives in its own canvas needs THAT
  canvas vendored too.
- **A build or an export is not the original.** Every vendored file carries its
  provenance row (path + who produced it + original / export / build) — the
  artifact passport of task-cycle stage 1, now a committed artifact. (2026-07-27:
  a build and an export were each taken for the original mockup; three owner
  escalations.)
- **On first touch, not retroactively.** Surfaces shipped before #138 are
  back-filled only when a task next touches them.
- **A surface with no row in `design-source/` is not ready to build — as a
  LOOK.** That is a stop-state question to the owner, not a licence to build the
  look from prose.
- **Fidelity is its own axis, and it is the one that licenses a build.** Every
  provenance row carries `fidelity: wireframe | visual | canvas` next to the
  original/export/build lineage. A `wireframe` records a LAYOUT decision and no
  visual language: byte-fidelity to it is **not** the mandate, and the verdict —
  the reviewer's and the gate's — is **STOP on the visual language** (ask the
  owner for it), never `REQUEST_CHANGES` toward the wireframe. 2026-08-26: the
  `/p` launcher wireframe was built, pinned by a spec and defended in review as
  if it were the design; the owner rejected the stand.
- **That STOP covers the look and NOTHING else.** Composition, control choice,
  grouping, states, feedback and post-submit behaviour are the **AGENT's**
  decision — taken by the agent and RECORDED in the PR, escalated only when the
  choice is really a product fork; the visual language and the product forks are
  the **OWNER's** (ruling, Антон, 2026-09-02). A missing or `wireframe`-only
  source never licensed shipping eleven ungrouped fields while waiting for a
  mockup, and is no answer to «how is this screen composed». The record is the
  `UX-record:` block of
  [`build-ui-from-design-system`](../skills/build-ui-from-design-system/SKILL.md)
  step 4.

**The check:** `pnpm lint:design-fidelity <PR>`
(`tools/lint/design-fidelity-lint.mjs`) — a UI diff whose covering row is
`fidelity: wireframe` needs an explicit owner record in the PR body or a
linked-issue comment, in one of two shapes:

| Value                                                       | Means                                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `Design-fidelity: GO — <owner, date> — <what was approved>` | the owner settled the visual language (a mockup, or adopting a standard system) |
| `Design-fidelity: batched at #<gate> covers <glob>`         | deferred to a named gate issue that must name the surfaces it covers            |

A NEW route under `src/app` with no row at all fails outright, and a row whose
`fidelity` is missing or unknown fails too. **Severity: BLOCK** (register:
[`docs/ci-guardrails.md`](../../docs/ci-guardrails.md) §5). The fidelity values
themselves are defined where they live:
[`design-source/README.md`](../../design-source/README.md) → «The fidelity axis».

The reuse ladder for any UI work — `design-source/` → the whitelist registry
([`docs/design/ui-whitelist.md`](../../docs/design/ui-whitelist.md)) → bespoke with a
written justification → Stage A/B — is run by
[`build-ui-from-design-system`](../skills/build-ui-from-design-system/SKILL.md); composing a
whole screen by [`author-design-mockup`](../skills/author-design-mockup/SKILL.md); researching
an uncovered element class by [`research-ui-element`](../skills/research-ui-element/SKILL.md).

**The registry's rung has its own check, and its own owner record.**
`pnpm lint:whitelist-blocks <PR>` (`tools/lint/whitelist-blocks-lint.mjs`) fails
a UI diff that builds an element class the registry has SETTLED out of `src/ui`
primitives instead of importing that row's implementation. The only escape is an
owner record in the PR body or a linked-issue comment —
`Bespoke-UI: GO — <owner, date> — <what was approved>` — the same marker
discipline as the two tables on this page, tail and all. Severity: **BLOCK**
from day one (register: [`docs/ci-guardrails.md`](../../docs/ci-guardrails.md)
§5, row `whitelist-blocks`). Why it exists rather than the agent's own written
justification: #481/#482, the owner's rejection of PR #470's stand on
2026-09-15.

## 2. Every PR carries a `Stage-B:` line

The PR body (or a comment on the linked issue) records the Stage-B outcome
explicitly, in exactly one of these shapes. Which GO counts depends on the PR's
effective change tier ([`change-tiers.md`](./change-tiers.md); where each tier's
acceptance is given: [`task-cycle`](../skills/task-cycle/SKILL.md) stage 5):

| Value                                               | Means                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Stage-B: GO — <owner, date>`                       | the owner said «принято» on a LIVE stand — evidence on every tier, the only GO an Ask PR takes |
| `Stage-B: GO (screenshots) — <owner, date>`         | the owner said «принято» on the agent-captured PR screenshots — evidence on Show only          |
| `Stage-B: batched at #<gate>`                       | acceptance is deferred to a named batched gate issue the owner agreed to                       |
| `Stage-B: N/A (no visual surface) — lead-certified` | the diff changes no visual surface; the **lead** puts its name on that claim                   |

**The tail is part of the record.** A bare `GO`, a bare `N/A`, a `TBD`, or the
unfilled template placeholder is **not** a record: the GO stands in for a
«принято» said by a named person on a named day, and the self-certification is
the lead putting its own name on the absence of an owner verdict. Text that only
_talks about_ the marker — the template's `<!-- … -->` instructions, a quoted
example in a fenced code block — is never evidence; the check strips it.

The lead self-certification is not an owner verdict and is never used to skip a
pending design question — it exists so a behavioural or backend-shaped PR that
happens to touch a `.tsx` file does not fake an acceptance it never needed.

**The check:** `pnpm lint:stage-b <PR>` (`tools/lint/stage-b-lint.mjs`) classifies
the PR by touched path — a non-test `*.tsx` / `*.css` under `src/` is a UI diff,
the same definition task-cycle stage 3 uses — and reports whether a valid marker
exists in the PR body or in a linked-issue comment. It routes by the effective
tier, re-proven from the changed-file set by the shared classifier
(`tools/lint/lib/change-tier.mjs`) rather than read off the `Change-tier:` line;
an undeclared PR routes as Ask, so a screenshot GO there is not evidence.

**Severity: BLOCK** ([`docs/ci-guardrails.md`](../../docs/ci-guardrails.md) §5). A missing
marker turns `pnpm pr:land` red; the fix is a `Stage-B:` line in the PR body, and the
workflow's `edited` trigger re-runs the check without a rebuild. Run LOCALLY the script exits
0 on a violation unless given `--severity block`, the flag the CI job passes. A guard
**error** (the PR cannot be read at all) always exits non-zero.

**A `GO` also carries the lead's own pass — `UX-sanity:`** — either GO, so the pass
stays mandatory on Show and Ask; a verified Ship owes none, its GO being the
owner's chat decision ([`change-tiers.md`](./change-tiers.md)). Before the owner is invited to a stand or to the PR
screenshots, the lead runs the elementary UX-sanity pass over the CAPTURED
SCREENSHOTS (owner rule, Антон, 2026-08-31: green acceptance scenarios are not
readiness to show). Since #485 that pass is an ARTIFACT: a `UX-sanity:` block —
in the PR body, in one of the PR's own comments, or in a linked-issue comment —
naming the verdict, the screenshots it judged, and a verdict per facet. The
facets are not restated here; they live in
[`task-cycle`](../skills/task-cycle/SKILL.md) stage 5 item 4.

| Value                                    | Means                                                                |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `UX-sanity: <verdict>` + the facet lines | the lead looked at the frames and says what it found, facet by facet |

**The tail is part of the record here too.** A bare `UX-sanity: OK`, a `TBD`, an
unanswered facet or the template's own `<!-- … -->` instruction is not a record;
the check strips the same non-evidence text §2's marker does. Only a `GO` needs
it: `batched at #<gate>` defers the acceptance and `N/A … lead-certified` says
there is no surface, so neither stands in front of an invitation to a stand.
Why it exists rather than the prose rule alone: 2026-09-15, the owner's rejection
of PR #470's live stand — the owner was the first reader of the screen, and
nothing distinguished a lead that had run the pass from one that had not. The check
is the same `pnpm lint:stage-b <PR>`, same BLOCK severity, same register row.

**The sibling check — the agent's half of the same diff.** `pnpm lint:ux-record <PR>`
(`tools/lint/ux-record-lint.mjs`) reads the same UI diff for the `UX-record:` block
required by §1's ownership split; its six facets and the procedure that produces them
live in [`build-ui-from-design-system`](../skills/build-ui-from-design-system/SKILL.md)
step 4 and are not restated here. Severity: WARN, same register row family
([`docs/ci-guardrails.md`](../../docs/ci-guardrails.md) §5).

## 3. The `/p` design system — the code, mirrored by one approved artifact

It covers every `/p` surface except `/p/world`, which follows its own ruling in
[`design-source/world/README.md`](../../design-source/world/README.md).

- **The code is the source of truth.** Tokens: the `[data-bbm-language]` blocks of
  [`theme.css`](../../src/ui/theme.css), light and dark; its `:root` / `.dark` blocks are the
  stock theme, the look of sections not yet moved (#725) and never a source for a new `/p` design.
  Units: [`src/ui/`](../../src/ui/README.md) and the whitelist registry. One money format:
  [`amount.tsx`](../../src/ui/amount.tsx), fed by the surface's formatter (finance:
  `formatMoney` in `budget-view.ts`, `formatDisplayMoney` in `request-queue-model.ts`). KPI row and tiers: `kpi-tile.tsx`, `panel.tsx` and
  [spec 584](../../docs/specs/584-budget-dashboard.md) (the tier table, EARS-733).
- **The artifact** [«Портал BBM — дизайн-система»](https://claude.ai/artifact/SJW5jjkSjzZj47ERuE7988)
  mirrors it (approved by the owner as a first iteration 2026-12-14, #745; private to the owner's
  account). Where they differ, the code wins and the artifact is re-synced. A harness that
  cannot open it works from the code above.
- **Re-sync trigger:** a merged PR that changes what the artifact shows — a token value or font;
  a kit unit's look or states, or a unit added or removed; a shared finance chart or shell part
  that has a card; the layout rules below. Only the affected entries and the recorded commit are
  updated, never a full rebuild, and before the PR's issue is closed: that PR links
  `Part of #N`, and the issue is closed by hand after the re-sync. A harness that cannot
  re-sync leaves the issue open with a comment naming the affected entries.
- **The «BBM Academy Design System» artifact is the public website's**, never a source for `/p`.
- **Page layout** (owner, 2026-12-11 and 2026-12-14): full-width and fluid, no centred column;
  2560 px is the primary viewport to compose for and to check; no mostly empty cards; no text
  under 11 px. A shipped page is brought to this when a task next reshapes it.
