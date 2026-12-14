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
the «Заявки» and «Курс против рынка» frames predate their composition in the language (current ones: rounds 8 and 9 below).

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

## Width sweep (fix round 7)

`sweep-{overview,budget}-{390,768,1024,1280,1440,1920,2560}-light.png` and `sweep-{overview,budget}-{1440,2560}-dark.png` —
same stand, seed and member, full page, 900 px tall viewport at each width (2560 px = the owner's 1920 px screen at 75 %
zoom); 0 px horizontal overflow at every width. The page is full width and fluid beside the sidebar at every width — no
content max-width (owner decision 2026-12-11, after round 6's centred 1536 px column left empty bands at 2560); the
glass and «Куда ушли деньги» keep their capped 26rem track, and a monthly bar grows with its band up to 48 px so eight
months across a 2560 px chart stay a readable pair, not slivers far apart (1920, 2560); the two charts are drawn at their card's own size, so every chart label is 11 px
at every width and each chart fills its card's height beside the glass and «Куда ушли деньги» (1280–2560); the month axis
thins its labels where a month's band is narrower than a label (390). On the overview, «Платежи впереди» takes the height
of «Деньги сейчас» and shows only whole payments (1280–2560), and both tables keep one column edge for every row.

## Overlays, market-rate and loading (fix round 8)

Same stand, seed and member. Every frame of the width sweep above was re-shot on this round's head: `cn` used to drop a
type-scale size that stood beside an ink colour, so some texts of the earlier frames were drawn at a stock size.

- `sweep-market-rate-{390,1280,1440,1920,2560}-light.png`, `sweep-market-rate-{1440,2560}-dark.png` — «Курс против рынка»,
  period «Всё время», full page; 0 px horizontal overflow at every width.
- `overlay-<name>-{390,1440,2560}-light.png`, `overlay-<name>-1440-dark.png` — the viewport with the overlay open:
  `operations-sheet` (a «Куда ушли деньги» row), `limit-sheet`, `limit-select` (its currency list), `limit-error` (both
  required fields empty), `close-budget`, `currency-select` (the overview), `market-period-select`, `market-sheet` (a month).
- `state-loading-{390,1440,2560}-light.png`, `state-loading-1440-dark.png` — the section's loading state on the budget
  route, held by loading the page with scripts off.

## Requests (fix round 9)

Same stand, seed and member, plus one member record for the test account (the bulk plan needs a recorder). The `[seed:…]`
prefixes are the acceptance seed's own titles. 0 px horizontal overflow and no text under 11 px in any frame.

- `sweep-requests-{queue,board}-{390,1280,1440,1920,2560}-light.png`, `sweep-requests-{queue,board}-{1440,2560}-dark.png`,
  `sweep-requests-liabilities-{1440,1920,2560}-light.png` — the three views of «Заявки», full page.
- `overlay-request-<name>-{390,1440,2560}-light.png`, `overlay-request-<name>-1440-dark.png` — the viewport with a sheet
  open: `details` (a request awaiting a decision), `form` («Новая заявка», empty), `form-errors` (a refused submit: a sum
  with three decimals, an account in another currency without its sum; nothing was filed), `bulk` (the plan of «Отметить
  все … как оплаченные» with the rows left out; a preview, nothing was posted).

## Review fixes (fix round 10)

Same stand and seed, plus two test requests «Приёмка 730 …» (one paid, 1 234,50 ₽; one refused). Re-shot where the fix
shows: `sweep-overview-{390,1280,1440,1920,2560}-light.png`, `sweep-overview-{1440,2560}-dark.png`, every
`sweep-requests-queue-*`, both `sweep-requests-liabilities-*`, and the `details`, `form` and `form-errors` sheets. The
other frames predate the two requests, so their totals differ by that sum.

- `overlay-operations-mixed-390-light.png` — a «Куда ушли деньги» row in `$`: on a phone each operation's own amount is
  the second line under its value.
- `sweep-requests-liabilities-{1440,1920,2560}-light.png` — re-shot after the merge: the debts card is as narrow as its
  two columns, beside the total.

After the merge of `main`, which brought the contractor process map (#545) into the finance shell:

- `contractor-process-{390,1440,2560}-light.png`, `contractor-process-1440-dark.png` — «Работа с исполнителями» opened
  from the sidebar, which now lists five sections. Frames of the other pages predate the merge and list four. The map
  keeps its own palette and follows the system theme, not the portal's `.dark` class; the dark frame sets both.

## Gate fixes (fix round 11)

Same stand and seed. Re-shot or added where the fix shows; the same views at the other widths look as before.

- `sweep-budget-{390,768,1280}-light.png` — «Деньги на счетах» with kopecks (`2 996 515,50 ₽`) now steps down from 26 px
  to 20.7, 19.8 and 19.5 px to fit its tile; the seven-digit sums step to 25 px at 768 and 1280. The sums include the test payment of round 10.
- `sweep-requests-liabilities-{768,1024}-light.png` — new: from 768 px the debts card stands beside the total and is as
  narrow as its two columns; it used to fill the whole row up to 1279 px.
