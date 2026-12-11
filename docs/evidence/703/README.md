# Evidence — #703, Stage A options for the `/p` visual language

Three HTML mockups of `/p/finance/reports/budget` («Бюджет») and `/p/finance` («Обзор») in the direction of the owner's
budgeting app, light and dark, on **synthetic data** («пример, данные условные»). They are Stage A options for the owner's
pick, not the vendored design: after the pick, the chosen option moves to `design-source/finance/` with its provenance row.

Passport: agent-built mockups (original, this issue), `mockups/option-{a,b,c}.html` + the shared `mockups/ds.css` (tokens and
components) and `mockups/mock.js` (synthetic figures and plain-SVG charts). Dark tokens are the owner's app's token values
verbatim (the token file of the owner's private budgeting app); light tokens are derived by the same roles. IBM Plex Sans is bundled
under `mockups/fonts/` (OFL-1.1, `OFL-LICENSE.txt`). No screen of the private app is included.

Open a mockup locally: `mockups/option-a.html?page=budget&theme=dark` (`page=budget|overview`, `theme=light|dark`).
Frames: Playwright headless Chromium on the static files, 1440 px wide, full page, 2026-12-09; 0 px horizontal overflow.

| Frame                                         | Option                                                                                                   |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `option-a-{budget,overview}-{light,dark}.png` | A — left sidebar shell (Finance sections + platform), six equal KPI tiles, 8 + 4 panel pairs             |
| `option-b-{budget,overview}-{light,dark}.png` | B — top platform bar + section tabs, project chips, runway as a large panel with a month strip, 6 + 6    |
| `option-c-{budget,overview}-{light,dark}.png` | C — top platform bar + section tabs, six KPI tiles, the limit as a full-width band split by project, 4×3 |

States not shown by any option: empty budget, loading, error, permission-denied, a currency other than ₽, mobile width.

## Build frames (Stage B)

`build-{overview,budget,requests,market-rate}-{light,dark}.png` — the built pages on the implementer's own dev stand (branch
platform DB, the finance acceptance seed), Playwright headless Chromium, 1440 px wide, full page, signed in as the dev-stand
test member; dark = the `dark` class on `<html>` (the theme toggle is #378). Overview and budget are option A's two pages;
«Заявки» and «Курс против рынка» carry the same tokens and shell but no option-A composition of their own.

## Narrow and state frames (fix round 3)

Same stand, seed and member as the build frames; the Next dev indicator is hidden in the frames (it shows on the live dev
stand only).

- `narrow-{overview,budget}-{light,dark}.png` — 390 × 844, full page. Below 768 px the sidebar gives way to a bar with a
  menu button and the current section (spec 311 EARS-428 as amended by #703); on the overview the share and project
  columns step aside below `sm`.
- `narrow-menu-light.png` — the menu button pressed on the budget page: the same sidebar as a sheet, the current section
  marked, external tools ↗, the member and «Выйти» at the bottom.
- `state-{kpi-tile,ranked-bar,currency-segment}-{hover,focus-visible,active}.png` — light theme, 1440 px, the pseudo-class
  forced through the Chrome DevTools protocol (`CSS.forcePseudoState`): an overview KPI tile link («На счетах сейчас»), a
  ranked-bar row of «Куда ушли деньги» on the budget page, and the non-current «$ USD» segment of «Валюта итога».

## Width sweep (fix round 4)

`sweep-{overview,budget}-{390,768,1024,1180,1280,1366,1440,1920}-light.png` and `sweep-{overview,budget}-{1024,1440}-dark.png` —
same stand, seed and member, full page, 900 px tall viewport at each width; 0 px horizontal overflow at every width. They
show the budget page's «Динамика» grid per tier: below `lg` every panel is a full row and the glass card, once its body is
28rem wide, sets the headline left of the vessel (768); at `lg` the two charts take full rows and the glass pairs with «Куда
ушли деньги» (1024, 1180); from `xl` option A's 8 + 4 pairs, the vessel stretched to the row's height and the legend at its
plan / fact / remaining levels (1280–1920). The charts switch geometry per tier, so their labels stay legible at 768 and
their height stays near their row partner's at 1920.
