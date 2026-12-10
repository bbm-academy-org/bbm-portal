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
