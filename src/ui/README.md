# `src/ui` — the BBM workspace UI kit

One kit for `/p/*` and the cabinet: **any module may import it, it imports no
module.** That is spec 311 EARS-458 / consolidation
[`§10`](../../docs/superpowers/specs/2026-08-04-platform-consolidation-design.md),
enforced by the dependency-cruiser rule `ui-kit-must-not-import-src`
(`pnpm boundaries`) — the to-set is ALL of `src/` with `src/ui/` excepted, so the
kit has no caller it is allowed to know about.

## What the kit is

**The components of shadcn/ui, as published through Refine's official
integration.** Their stock neutral theme is the look of the `/p` sections not yet moved
(#725); the `/p` design system is `.claude/rules/design-process.md` §3. Owner Stage-A decision, Антон, 2026-08-26, on #360; consolidation
spec §3 decision 9 / §6 / §10, revision `2026-08-26-g`; the provenance row is the
`system:` line in [`design-source/README.md`](../../design-source/README.md) at
`fidelity: visual`.

The delivery model is **copy-paste, and that is the reason it was chosen**: the
components are added to this repo's own source (`npx shadcn add …`), so there is
no UI component library in `package.json` to pin us to someone's release train,
and §10 stays intact because the copied files live inside the kit like any other
kit file. What IS in `package.json` is the small runtime the copied source
imports — `radix-ui`, `lucide-react`, `class-variance-authority`, `clsx`,
`tailwind-merge`, `tw-animate-css` — plus Tailwind and the `shadcn` CLI as dev
dependencies. Those are pinned exactly.

| File                                                                                                                                                                                                                                                                          | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme.css`                                                                                                                                                                                                                                                                   | the theme entry — the ONE place a colour value is written. Imported by `src/app/(platform)/p/(workspace)/layout.tsx`                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `utils.ts`                                                                                                                                                                                                                                                                    | `cn()` — the `clsx` + `tailwind-merge` helper every copied component imports                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `button.tsx` `card.tsx` `badge.tsx` `avatar.tsx` `separator.tsx` `dropdown-menu.tsx`                                                                                                                                                                                          | the launcher and shell primitives                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `input.tsx` `label.tsx` `textarea.tsx` `select.tsx` `table.tsx` `alert.tsx` `skeleton.tsx`                                                                                                                                                                                    | the member cabinet CRUD and explicit loading/error/form states (#316)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `form.tsx` `dialog.tsx` `alert-dialog.tsx` `sheet.tsx` `sonner.tsx` `tabs.tsx` `tooltip.tsx` `checkbox.tsx` `switch.tsx` `breadcrumb.tsx` `pagination.tsx` `sidebar.tsx` `popover.tsx` `command.tsx` `calendar.tsx` `collapsible.tsx` `input-group.tsx` `hooks/use-mobile.ts` | the block set (#434) — the form, overlay and feedback primitives, plus the dependencies the CLI pulls with them                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `refine-ui/**`                                                                                                                                                                                                                                                                | the Refine blocks (#434) — `views`, `data-table`, `notification`, `buttons`, `layout/breadcrumb`, `layout/loading-overlay`                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `amount.tsx` `panel.tsx` `sparkline.tsx` `kpi-tile.tsx` `ranked-bars.tsx` `fonts/plex.ts` (+ the IBM Plex Sans `woff2` files and `OFL-LICENSE.txt`)                                                                                                                           | the `/p` visual language (#703, source `design-source/finance/visual-language/`): one money figure, the panel with its head row, the sparkline, the KPI tile and the ranked bar list (both settled rows of `docs/design/ui-whitelist.md`), and the self-hosted Plex through `next/font/local` (the build stays offline). They read only the language tokens `theme.css` declares under `[data-bbm-language]`, so a surface opts in by setting that attribute next to `data-bbm-ui` and adding `PLEX_FONT_VARS` — today the finance section's layout |
| `slider.tsx`                                                                                                                                                                                                                                                                  | the budget board (#767, spec 746 «The slider»): `Slider` for one exact amount in minor units (bigint) with the reach of its source on the track, `SliderInput`, the typed field on `InputGroup`, and `SliderReadout`, the read-only track; shadcn `radix-nova`, changed as its doc-comment says                                                                                                                                                                                                                                                     |

**Why this set.** The first six are the set the frozen `/p` launcher (PR #354)
actually renders: a tile per app (card), the external marker (badge), the admin
flag (badge), the top bar's avatar and its rule (avatar, separator), and the app
switcher's trigger and menu (button, dropdown-menu). The second row arrived with
the first editable cabinet tenant (#316): its searchable table, profile and alias
forms, plus explicit loading, validation and read/save failure states. The third
and fourth arrived with #434, and for a different reason than the first two: not
one surface's need, but the fact that the reuse ladder's second rung
([`docs/design/ui-whitelist.md`](../../docs/design/ui-whitelist.md)) had nothing
on it, so «reuse before bespoke» was unenforceable and every screen hand-rolled
its own form. Otherwise the kit still grows by the same rule — a component is
copied in when a surface needs it, not in anticipation.

**What the kit actually exports, today:** `pnpm ui:inventory`
(`tools/ui/inventory.mjs`) prints every export of `src/ui/**` as one table — run
it before claiming the kit lacks something, because such a claim is admissible
only with that output plus the checked registry page URL (#494; the rule is the
ladder's rung 2 in
[`build-ui-from-design-system`](../../.claude/skills/build-ui-from-design-system/SKILL.md)).

## The Refine subtree — `refine-ui/**`

Refine's registry items carry a hardcoded `target` (`src/components/refine-ui/…`)
that overrides `components.json`'s aliases — the caveat this file has recorded
since #360. #434 is when it bit. The items are therefore fetched from
`https://ui.refine.dev/r/<item>.json` and written under `src/ui/refine-ui/**`
with their imports rewritten (`@/registry/new-york/ui/*` → `@/ui/*`,
`@/registry/new-york/refine-ui/*` → `@/ui/refine-ui/*`, `@/lib/utils` →
`@/ui/utils`). The subtree mirrors upstream's own folder shape so the next
refresh is a re-fetch and not a re-invention.

**Nine deliberate divergences from upstream, all of them named:**

| Divergence                                                                                                                                 | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notification/toaster.tsx` is not vendored                                                                                                 | it exists only to read a theme from Refine's next-themes `theme-provider`, which this repo does not run. The shadcn `sonner.tsx` is the same Toaster with the kit's icons                                                                                                                                                                                                                                                                                                                                                                            |
| `sonner.tsx` reads the `.dark` class instead of `next-themes`                                                                              | upstream's `useTheme()` needs a `ThemeProvider` this repo does not run: unprovided it answers `system`, so the toast asked the OS and rendered light on a dark screen (#434 review). The workspace's dark theme IS the `.dark` class of `theme.css`, and `next-themes` is dropped from the dependencies                                                                                                                                                                                                                                              |
| `data-table/data-table-filter.tsx` is not vendored                                                                                         | it does not typecheck against `@refinedev/core` 5.x — its operator map is missing `eqs`/`nes`. Re-vendor it when upstream catches up and a screen needs column filters                                                                                                                                                                                                                                                                                                                                                                               |
| the `data-table` pager's English chrome is translated, and its empty state became props                                                    | one locale, ru-RU, hardcoded everywhere; there is no i18n layer for the block's `useTranslate` to reach. Kept as its own commit so the delta from upstream stays readable                                                                                                                                                                                                                                                                                                                                                                            |
| the `data-table` block renders a TOTALS ROW                                                                                                | a register that adds its rows up had to hand-build a `<TableFooter>` beside the block — the whitelist violation `lint:whitelist-blocks` catches. TanStack already models it, so the block renders `getFooterGroups()` through the kit's `TableFooter` when any column declares a `footer`, and the screen declares its total as one more `ColumnDef` field (#388, owner go 2026-09-15)                                                                                                                                                               |
| the `data-table` block's EMPTY STATE is pinned to the container, wraps, and is shorter                                                     | upstream shrinks the message to `width: fit-content` and shifts it by `translateX(-50%)` once the table overflows, and the kit's `whitespace-nowrap` `TableCell` stops it wrapping: at 390 px the description ran off BOTH edges of a 341-px container («ы подадите, появится здесь — включая черновики и от»). It is now `sticky; left: 0` at the measured CONTAINER width with both lines `whitespace-normal`, and the cell's hard-coded `height: 490px` — half a phone screen of void — became a class (#388 defect D, eyes-on matrix 2026-09-16) |
| the `data-table` block takes `paginated={false}`                                                                                           | a register that is never paged — a payment-queue group is the whole set of requests at one stage (#550) — got a pager whose «Строк на странице» and «Страница 1 из 1» control nothing. The block draws no pager when the screen says so; the default stays paged, so no existing register changes                                                                                                                                                                                                                                                    |
| the `data-table` block reads a structural `DataTableSource`, and takes `rowProps`, a column's `meta.className` and the pager's `pageSizes` | the operations register (#737) keeps its page, sorting and filters in the address and the SERVER answers them, so it hands the block a plain TanStack table instead of Refine's `useTable`. Its rows open a card, its columns give way to each other by the width of the table's own column, and its page sizes are its spec's contract. Every addition is optional: no other register changes                                                                                                                                                       |
| `layout-01` is not vendored at all                                                                                                         | it is the cabinet SHELL, and `CabinetShell` already implements the owner-accepted #315 layout over `useMenu()`. Swapping it changes every admin screen's chrome — its own task, not #434's                                                                                                                                                                                                                                                                                                                                                           |

**And one repo-level concession:** `eslint.config.mjs` switches
`react-hooks/set-state-in-effect` (tripped by `hooks/use-mobile.ts`) and
`react-hooks/static-components` (tripped by `refine-ui/layout/breadcrumb.tsx`)
off for `src/ui/**` alone. Fixing them here would be a silent fork that the next
`shadcn add` reverts. The app's own components keep both rules. A third,
`react-hooks/immutability`, was switched off with them and is back ON: its only
tripping file was `data-table-filter.tsx`, which is not vendored.

## Adding to the kit

```bash
npx shadcn@latest add <component>                          # a base shadcn primitive
npx shadcn@latest add https://ui.refine.dev/r/<item>.json  # a Refine-specific wrapper or block
```

`components.json` is configured so **everything** the CLI generates lands here —
`components`, `ui`, `lib` and `hooks` all alias into `@/ui`, and `utils` into
`@/ui/utils`. Do not accept a generated file under `src/lib` or `src/components`:
that is the §10 boundary leaking, and `pnpm boundaries` will say so on the next
import.

**One caveat for the Refine registry specifically.** Refine's own items
(`views`, `layout-01`, `data-table`, `theme-provider`, …) carry a hardcoded
`target` in their registry JSON, e.g. `src/components/refine-ui/views/…`, and a
`target` overrides the aliases. Adding one therefore needs a follow-up move into
`src/ui` plus an import rewrite. Refine republishes no base primitives — those
come from the plain shadcn registry, which honours the aliases — so this only
bites when the admin shell (#315) starts pulling the CRUD wrappers.

Copied files are Prettier-formatted on the way in (`pnpm format:check` is a gate
and the vendored style differs). That is a formatting pass and nothing else: no
component's markup or variants are edited on arrival.

## The base layer is armed, and it is scoped

Read [`theme.css`](./theme.css)'s header before touching it. A stock shadcn setup
installs Tailwind's **preflight** reset and an `@layer base` block painting
`html` / `body` / `*` in the theme. Neither may land here in that form: this file
is imported by `src/app/(platform)/p/(workspace)/layout.tsx`, so it is loaded on `/p/okr` and
`/p/hours` too, and spec 311 EARS-429 keeps those two page bodies unreskinned
until each surface's own first substantive touch.

So the re-skin slice of #360 armed the base layer **scoped to a `[data-bbm-ui]`
subtree**. A surface opts in by putting the attribute on its root — the shared
top bar and the launcher's `<main>` do today — and a page body that does not is
untouched by every rule in the file. `tests/unit/ui-kit.spec.ts` asserts that
property directly: every selector in the `@layer base` block must begin with
`[data-bbm-ui]`, and no document-level selector may appear anywhere in the file.

Two consequences worth knowing before adding a component:

- **Anything Radix portals to `document.body` needs its own `data-bbm-ui`** —
  the portal lands outside the opted-in subtree, where no rule in `theme.css`
  reaches it and `<body>`'s own font (the UA serif, since nothing sets one) wins.
  **Since #487 the kit declares it, not the call site.** `DialogContent`,
  `AlertDialogContent`, `SheetContent`, `PopoverContent`, `TooltipContent`,
  `DropdownMenuContent` and `SelectContent` — and the three overlays — carry the
  attribute on the element they render INSIDE the portal, so `<SelectContent>`
  written bare is scoped. This replaced a per-call-site obligation that held for
  ~12 sites and then did not: one bare `<SelectContent>` in the requests sheet
  put a Times New Roman dropdown on the owner's 2026-09-15 stand of PR #470.
  Call sites that still pass `data-bbm-ui` are inert duplicates, not a contract.
  `tests/unit/ui-kit.spec.ts` renders every portaled surface open and asserts it
  lands inside a `[data-bbm-ui]` subtree; a NEW portaled component is covered
  only once it is added to that list.
- **An overlay opens in the theme of the subtree that opened it (#728).** A
  surface with its own scoped theme (`data-bbm-language`) is an `OverlayRoot`
  (`overlay-root.tsx`); every portalled kit component passes
  `useOverlayContainer()` as its portal's `container`, so its content mounts inside
  that root and inherits font, tokens and dark values. With no root above it the
  container is `undefined` and Radix portals to `document.body` as upstream does.
  A NEW portalled component wires the same hook and joins
  `tests/unit/ui-overlay-root.spec.ts`; a call site never names the theme.
- **When `/p/okr` and `/p/hours` are re-skinned**, the honest move is to drop the
  prefix and go back to stock preflight rather than to keep growing the subset.

## The guard

`pnpm lint:ui-tokens` (`tools/lint/ui-tokens-lint.mjs`, WARN — register:
[`docs/ci-guardrails.md`](../../docs/ci-guardrails.md) §5) holds the one rule
that makes a theme a theme: **a colour literal appears nowhere under `src/ui/**`
except `theme.css`** — in `.tsx` as much as in `.css`, because under Tailwind a
value escapes through `className="bg-[#fafafa]"`, not through a stylesheet. It
also flags a `var(--…)` in a kit stylesheet that `theme.css` does not declare.
While there is no `theme.css` it reports «the UI kit is not present, nothing to
check» rather than PASS: a guard that lost its subject must not look clean.

## What was here before, and why it is gone

The first contents of this directory (#312) were **derived from
`design-source/p-launcher.html` and `design-source/p-admin-shell.html`, which are
`fidelity: wireframe` sources** — they fix layout, not a visual language
(`design-source/README.md` → «The fidelity axis»; the gate is
`pnpm lint:design-fidelity`, #359). Building a token palette and eight components
out of wireframe greys produced a stand the owner rejected on 2026-08-26. The
remedy chosen was not a repaint but a professionally built foundation, so
`tokens.css` / `tokens.ts`, the eight components, the `classNames` helper, the
barrel and the `/p/ui-kit` showcase were deleted (PR-1a of #360) rather than
patched.
