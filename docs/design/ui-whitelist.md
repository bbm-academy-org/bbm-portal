# UI whitelist registry — what may be reused instead of built

This is the second rung of the reuse ladder that every UI task in this repo
climbs (`.claude/rules/design-process.md`):

> **reuse from `design-source/` → adopt from this whitelist → bespoke, with a
> written justification → Stage A/B per task-cycle.**

A whitelist **entry** answers one question: _for this element class, is there
something already settled that a new surface must reuse instead of inventing?_

**The kit is populated and the registry has its first three rows since #434, two more — the KPI tile and the ranked bar list of the `/p` visual language — since #703, and the slider since #767.** `src/ui` landed with #312 (tokens derived from the `design-source/`
wireframes, eight base components, a lint `pnpm lint:ui-tokens`, and a
`/p/ui-kit` showcase), and those contents were **deleted again on #360**
(PR #373): they were derived from `fidelity: wireframe` sources, which fix
layout and no visual language, and the owner rejected the stand. The Stage-A
decision (Антон, 2026-08-26) took the components of Refine's official shadcn/ui
integration; their stock theme remains only on the `/p` sections not yet moved (#725), and
the `/p` design system is `.claude/rules/design-process.md` §3. The replacement components
were copied into `src/ui` on the same issue (PR #376) — its README says what
the kit holds. The directory and its boundary rule never moved.

So the ladder today resolves `design-source/` → **`src/ui` (rung 2 by import,
populated with the copied shadcn/ui components since #360, and with the form,
list and feedback BLOCKS since #434)** → bespoke with a justification. In
practice that means: a UI task **imports from `@/ui` and does not invent** —
that obligation comes from EARS-430 and consolidation §10, not from this file.

Keeping the table honest in the meantime is the point. A row here asserts that a
look was accepted by the owner on a real screen; a row added on the strength of
the code existing would make this registry a list of what was written rather
than of what was agreed.

## Entries

| Element class                                       | Settled implementation                                                                                                                                                                                                                                                                                                                                                                                                                                        | Approved at (issue/PR)                                                                                                                                                                                                             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Form** — any screen that collects or edits fields | shadcn **`form`** block — `@/ui/form` (`Form`, `FormField`, `FormItem`, `FormLabel`, `FormControl`, `FormDescription`, `FormMessage`) over `react-hook-form` `7.87.0` + `zod` `4.4.3` through `@hookform/resolvers` `5.9.1`. Registry `ui.shadcn.com`, style `new-york-v4` (the `radix-nova` style ships an empty `form.json` — it supersedes `form` with `field` — and `new-york-v4` is the variant importing the unified `radix-ui` package this repo pins) | #434 — first shipped on the member profile and alias forms                                                                                                                                                                         | Field state is the form's, never `useState` per input. Validation lives in ONE zod schema per form and each message renders in that field's `FormMessage`, not in a summary Alert. A `Select` is wrapped by `FormControl` so the label points at the trigger; anything Radix portals is scoped by the kit component itself (#487), so a call site declares no `data-bbm-ui` of its own — the ~12 that still pass it are inert duplicates, not a contract (`src/ui/README.md`). States: default / hover / focus-visible (ring) / disabled (`pending`) / read-only (`readOnly` mode) / per-field error / submit-failure Alert                                                                                                                                                                                                                                                                                                                                                                                                    |
| **List** — any register of records with paging      | Refine **`data-table`** block — `@/ui/refine-ui/data-table/data-table` + `data-table-pagination`, driven by `useTable` from `@refinedev/react-table` `6.0.1` over `@tanstack/react-table` `8.21.3`. Registry `ui.refine.dev` (item `data-table`)                                                                                                                                                                                                              | #434 — first shipped on the members register                                                                                                                                                                                       | The block owns head, rows, loading skeleton, empty state and pager; the screen owns only its `ColumnDef[]`. Empty copy is per-resource through `emptyTitle` / `emptyDescription`. The upstream pager's English chrome is localised in the kit — see `src/ui/README.md`. `data-table-filter.tsx` of the same registry item is NOT vendored: it does not typecheck against `@refinedev/core` 5.x                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Feedback** — the outcome of any act               | **Toasts through Refine's notification provider** — `useNotificationProvider` (`@/ui/refine-ui/notification/use-notification-provider`, registry `ui.refine.dev`) wired into `<Refine>` in `CabinetShell`, rendering into the shadcn **`sonner`** `Toaster` (`@/ui/sonner`, `sonner` `2.0.8`)                                                                                                                                                                 | #434 — first shipped across the whole `/p/admin` cabinet                                                                                                                                                                           | ONE channel: every mutation reports success and failure in the same place, in the same shape. A screen names its own Russian `successNotification` / `errorNotification` (Refine's defaults are English). A component that does not go through Refine raises `toast.*` from `sonner` directly. An inline Alert is still correct for a state the reader must KEEP looking at — a record that would not load, a save that failed while the form is still on screen — and never as a duplicate of a transient one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **KPI tile** — one headline figure of a dashboard   | `@/ui/kpi-tile` — `KpiTile` (label → value through `@/ui/amount` → one-fact note lines → optional `@/ui/sparkline` pinned to the bottom) and `KpiChip` (a short status word in the label row); styled only by the `/p` visual-language tokens of `src/ui/theme.css` (`[data-bbm-language]`), source `design-source/finance/visual-language/` (`.stat` + `mock.js` `tile`)                                                                                     | #703 — Stage A option A, owner GO 2026-12-09; first shipped on `/p/finance` and `/p/finance/reports/budget`; Stage B is this PR's live stand                                                                                       | Tiles of one row line up because the sparkline sits at the bottom of every tile. With `href` the WHOLE tile is one link (hover lifts it one surface step, an arrow says it goes somewhere); without it the tile is a plain panel and claims no affordance. `alarm` draws the tile's border in the negative colour, never as the only signal — a note says why in words. `tone` (`brand` / `pos` / `neg` / `warn` / `cash` / `empty`) with a decorative `icon` tints the tile by the KIND of money it shows and never follows the figure; `warn` keeps its figure in normal ink, `empty` is a dashed outline for a figure with nothing in it yet (#704, spec 584 EARS-747). The chip `notice` is the amber tint under normal ink, for a row of toned tiles; a chip drops under its label where the tile is too narrow for both. Figures are tabular and use the one money format. States: default / hover + focus-visible (link tile) / alarm / no value («—» with a note) / provisional (a note line) / toned / empty (dashed) |
| **Ranked bar list** — shares of a whole, ranked     | `@/ui/ranked-bars` — `RankedBars` (`RankedBar` rows: name · amount · share on one line, a thin track under it scaled to the LARGEST line in the line's identity colour, `minor` lines in the quiet ink); source `design-source/finance/visual-language/` (`.bars` / `.bar` + `mock.js` `rankedRows`)                                                                                                                                                          | #703 — Stage A option A with the owner's amendment (GO 2026-12-09: «the category treemap is replaced by the ranked-bar list»); first shipped in «Куда ушли деньги» on `/p/finance/reports/budget`; Stage B is this PR's live stand | Replaces the treemap of `finance/BudgetDashboard.html` (#585/#629): every line is read as text first, so no label ever has to fit inside its tile. With `onSelect` every line is a button that opens that line (the budget page opens its drill-down `Sheet`); without it the list is read-only. States: default / hover + focus-visible (selectable) / minor line / withheld line (`withheld`: a sentence saying why there is no amount; it wraps and has no share) / empty (the caller says so in words — the list renders nothing). A share is of the caller's `total`, which may exceed the listed lines                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **Slider** — one exact amount set by dragging       | `@/ui/slider` — `Slider` (an exact amount in minor units as bigint: the scale runs to `max`, the thumb stops at `reach`), `SliderInput` (the exact field beside it, on `InputGroup`) and `SliderReadout` (the read-only track). Registry `ui.shadcn.com`, item `slider`, style `radix-nova`, MIT, © 2023 shadcn, over `radix-ui`; what was changed is in the file's doc-comment                                                                               | #767 — board accepted by the owner 2026-12-15 (#746); Stage B on the live stand: GO, Антон, 2026-12-17; first shipped in PR #778 on the draft board of `/p/finance/budgets`                                                        | A slider never stands without its exact field, and `SliderReadout` never without the amount as text beside it: it is hidden from assistive technology (spec 746 «The slider», EARS-1009, EARS-1010). `label` names what is set, `valueText` says the value in words. The fill is `--slider-fill`, else the first series colour; an optional `mark` shows one value on the track. A whole drag is one change, handed over when the pointer is let go. States: default / hover / focus-visible / active (ring) / disabled (also when the scale is zero) / zero / reach shown on the track / size `lg` / read-only (`SliderReadout`) / refused text (`SliderInput` keeps what was typed as an error). It has no loading or empty state of its own                                                                                                                                                                                                                                                                                 |

## Cross-row rules

A rule here binds a whole screen rather than one element class, so it has no
single "settled implementation" to put in the table above. It is written as a
rule, not as a row, precisely because «Adding a row» is not satisfied: there is
no one implementation to import and no owner Stage-A/Stage-B approval for the
class.

**One overlay shape per screen — `Sheet` xor `Dialog` for a screen's acts.**
Pick one overlay shape per screen and run every act of that screen through it: a
details panel in a `Sheet` whose refusal and posting flows open `Dialog`s mixes
two shapes in one place. The consequence is visible, not theoretical —
`SheetFooter` and `DialogFooter` are not visually identical in the stock shadcn
kit (their action rows stack and align differently), so the screen shows its
reader two different footers for the same kind of act. That is what the owner saw
as inconsistent footers when he rejected the live stand of PR #470
(`RequestDetailsSheet.tsx`, 2026-09-15). Applying this rule to the requests
screen is that screen's own rebuild (#388), not this page's.

## Adding a row

A row is added when an element class becomes genuinely reusable — i.e. all three:

1. it has **one implementation** other surfaces can import (a `src/ui` export, or
   a vendored `design-source/` unit built once and referenced);
2. the owner has **approved its look** at Stage A, and the surface that shipped
   it passed **Stage B** on a live stand (task-cycle stages 1b/5);
3. its states are known and written down — default / hover / focus-visible /
   active / disabled / loading / empty / error.

The row is added in the PR that satisfies (1)–(3), not in a follow-up.

## Where an adoption may come from

When a class is uncovered and the surface needs one, the candidate sources, in
order:

1. **`design-source/`** — the owner already designed this unit for another
   surface; reuse the vendored source (this is rung 1, not an adoption).
2. **`src/ui`** — present since #312, repopulated on #360 with the copied
   shadcn/ui components. Import it before looking further; its README says what
   the kit currently holds and what it deliberately does not cover yet.
3. **Upstream component registries**, MIT/permissive only, adopted **as owned
   code** (copied in, re-skinned to our own styles — never a runtime UI-kit
   dependency): shadcn/ui (Radix) · Origin UI · Intent UI / JollyUI (React-Aria)
   · Kibo UI. This repo is `UNLICENSED` (proprietary) — paid/proprietary
   registries are **pattern-only**, their code is never committed here.

An adoption is a **decision**, so it lands in a PR that names what was searched,
what was found, and the license — and adds a row above once the class is settled.

## Bespoke — the last resort, and what "justification" means

Bespoke is legitimate for an element class the **Entries** table above has not
settled — and never silent: read that table and the kit first. A class that DOES
have a row is not a bespoke candidate at all, it is an import; rebuilding it out
of `src/ui` primitives is what `pnpm lint:whitelist-blocks` fails
(`.claude/rules/design-process.md` §1). The PR
body of a bespoke UI diff states, in one line:

> `bespoke — no whitelist row for <element class>; searched <sources>; not
adopted because <reason>` (e.g. "no registry row and no kit equivalent; a Radix
> dependency is not justified for one non-interactive table").

A repeated bespoke build of the same element class across ≥2 surfaces is
decision-debt: file it (`surface-decision-debt` skill) — that is the signal the
class is ready to become a row here, or to be pulled forward into #112.
