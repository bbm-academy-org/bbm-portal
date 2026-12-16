---
status: In dev
issue: 584
updated: 2026-12-15
---

# Finance — BBM budget dashboard: burn, runway, waterline — spec (issue #584)

- **Issues:** #584 (this spec) under #587 «project budget burn dashboard», a
  sub-issue of epic #115. #584 blocks #585 (the chart and KPI-tile element
  class for the whitelist — the visual language) and #586 (the build). #586 is
  also blocked by #583 (real posted data) and depends on #593, which builds the
  spec 338 §D read model this screen renders.
- **Issues (§I, project selector, header and attribution, 2026-12-09):**
  #701 (the methodology amendment that adds §I here and §E to spec 338)
  under #700 «finance dashboard v2», a sub-issue of epic #115. The header row
  and the revised runway are #704; the project selector and per-node
  readings #706; the «Команда» / «Подрядчики» grouping #707; the platform
  investment figures and the capitalisation policy form #709. The figures they
  read are spec 338 §E (EARS-346…368).
- **Go:** Anton, in chat on 2026-11-26, chose «Да, параллельно» — build #586
  on synthetic data before #583 lands; the spec itself was settled in PR #600.
- **Product source:** `docs/product/finance/340-product.md` → «BBM's budget» and
  «Budget dashboard (#584)» (US-21…US-30). The owner's requirements of
  2026-11-24 (session, relayed on #584/#587) are the input; #581's comments
  carry the budget decisions §D encodes.
- **Why a new spec file and not an amendment of 340:** F3 (#340) has no spec in
  `docs/specs/` yet — only its product draft — and this is a narrowed slice of
  it that ships on its own. `docs/specs/README.md` names a spec after its issue,
  #586's `## Spec reference` declares «the dashboard spec from #584», and the
  figures it reads are owned by spec 338 §D, which is not re-opened here except
  for the amendment notes named in §E and §G. The product text, by contrast, is an
  amendment of `340-product.md`, so the F3 user stories keep one home.

## Why

The owner asked for classic management reporting on BBM's budget: how much has
been spent, where the money went, and what the spending dynamic is — the budget
glass, contributed versus spent, monthly burn, a trailing average, the runway in
months against the remaining limit, the cumulative net result («waterline»)
with the contributions overlaid, and spend by project, category and
counterparty down to the operations. Every number already has a definition in
spec 338 §D; this spec fixes the screen that shows them, how each widget maps
onto a §D figure, the period and currency controls, the states, and the limit
form EARS-339 placed on this surface.

## Prior decisions

- **Spec 338 §D, EARS-335…345** (`docs/specs/338-ledger-core.md`) — the only
  source of every figure here: the budget cost-basis replay (EARS-340), spent
  (EARS-341), remaining (EARS-342), contributed / income / owed to members /
  cash at cost (EARS-343), the reconciliation (EARS-344), the per-project lines
  (EARS-345); the limit record and its `finance-approve` gate (EARS-338/339).
  This spec groups and buckets §D's per-item values; it defines no new cost,
  rate or valuation.
- **Spec 338 EARS-325** — the recorded pair-rate graph behind the `/p/finance`
  «Итого»; a current-holdings read model, distinct from period reports
  (`340-product.md`). The currency switch does not use it: the switch reads
  each operation's own recorded amounts (EARS-728), not the current state of
  BBM's holdings.
- **Spec 339 §A, EARS-530 / decision 32** — every finance reading is open to
  every signed-in member; **EARS-532** — the counterparty reference (stored on
  the intake item, see EARS-716); **EARS-549/550/552/553** — the ₽ / $ / € display
  currency (decision 39), whose order for a posted request — the ledger's own
  recorded amount, else the recorded conversion-step rate, else the Bank of
  Russia rate of the operation's date (EARS-550) — is the order EARS-728 and
  EARS-729 follow; the rate store and its isolation, narrowed by §D for the
  provisional value alone.
- **Spec 339 §J, EARS-557/558/561 / decision 41** — a payment's «Факт» is
  what the account actually lost, fees included, and a chain's Факт is what
  left its source account; the Bank of Russia rate of a date is found by
  EARS-558's rate rule. EARS-728 converts by the actual figures, and EARS-729
  uses EARS-558's rule for the fallback alone.
- **Cross-currency payments** (spec 339 «Data model») — both recorded
  amounts of a cross-currency payment are facts and authoritative, joined by
  one `finance_conversion_step` row (spec 338 EARS-318); the rate is derived
  from the pair and never used to compute an amount.
- **ADR-002 §3** — finance is a module with one public API
  (`src/lib/finance/index.ts`); the read model that buckets and groups lives in
  the module, the route only renders it. **ADR-004 §6** — no route imports a
  table file. **ADR-005 §2** — a page that computes over live data is a portal
  module.
- **Spec 311 EARS-416/418** — the `platform-user` workspace gate and the bare
  403 for a session without it; **spec 201** — every limit change is an audited
  `platformTransaction` write, so no budget history table exists.
- **Owner decisions 13, 14, 18, 39, 41** (`docs/product/finance/brief.md`,
  `340-product.md`, spec 339 «Prior decisions», epic #115) — reporting
  currency switchable, RUB by default; cash basis stays the reading (accrual
  deferred); a cross-currency figure uses each operation's own actual rate,
  frozen at its date, never a read-time market rate; the queue's display
  currency is the Bank of Russia rate, display only; Факт is what the
  account actually lost. **Owner, 2026-11-25 (on PR #600):** the dashboard's
  ₽/$/€ switch converts at the actual rate — what was really paid — and the
  Bank of Russia rate serves only where no actual figure exists, labelled
  (EARS-728, EARS-729); and the switch converts every figure on the page,
  the budget block included, the charts changing only their units (EARS-722).
- **Decision 18, narrowed for display only (lead's reading of the owner's
  answer of 2026-11-25, «the switch recalculates all current figures»,
  recorded on #584, comment 7151477118).** Decision 18 governs totals of
  operations, and EARS-728 applies it to every flow figure, «paid out»
  included. A current balance — remaining, owed to members, cash at cost —
  and the limit are not sums of dated operations; in a display currency other than `B` they
  are converted at the latest Bank of Russia rate and labelled (EARS-722
  item 2). Ledger amounts and every `B` figure are untouched. The lot-wise
  alternative — converting each balance by the operations that built it —
  is the owed-lot and balancing-cash rule that review findings B4 and B5 on
  PR #600 removed, because it let a converted glass contradict its own share
  and left a repaid rouble debt non-zero in $.
- **`.claude/rules/design-process.md` §1** — composition, grouping, states and
  feedback are the agent's and are recorded below; the visual language of the
  charts is the owner's and arrives through #585.

**Platform-primitive cross-check:** limit history → `core.audit_event` (spec
201), no new table; who may set the limit → the `finance-approve` flow role
(spec 339 §A, EARS-339), no new role; who may read → the `platform-user` gate
(spec 311 EARS-416); currency display → each operation's own recorded amounts
and conversion steps (spec 338 EARS-318), with the existing Bank of Russia
rate store (spec 339 EARS-552) as the labelled fallback (EARS-729) and for the stock figures (EARS-722); drill-down
links → the request source link the queue already renders (spec 339
EARS-542); success feedback → the whitelist's Feedback row (toasts through
Refine's notification provider, `docs/design/ui-whitelist.md`). No table, role,
rate source or audit trail is added.

**Donor & benchmark pass:** gross burn (total spend per month), net burn (spend
less operating income, financing excluded) and runway (a reserve divided by a
burn rate, usually over a trailing three-month average to smooth lumpy months)
are the standard start-up reporting definitions. Two choices adapt them here.
The runway's reserve is the **remaining limit**, not the cash balance — money is
contributed as needed (#581), so cash is not what runs out (owner). And the
runway divides by **gross** burn, not net burn: income never refills the limit
(EARS-342), so remaining falls by gross spend whatever income does, and a net
divisor would overstate the runway as soon as income exists. _(Lead decision,
2026-11-24, recorded on #584: #584's scope line «runway = budget remaining
divided by average net burn» is read as the owner's intent «how long the limit
lasts», which only gross burn measures; net burn stays on screen as the cash
view.)_ A contribution is financing and enters neither burn, as it never enters
income (§D, IFRS Conceptual Framework reasoning cited there). No owner question
below asks what this answers.

## Current behavior → replacement delta

Today `/p/finance` renders the cash card (EARS-325) and two header links,
«Курс против рынка» (`/p/finance/reports/market-rate`, spec 339 EARS-564) and
«Заявки». No budget exists anywhere: §D is specified and merged but not built
(#593). This spec adds one route, `/p/finance/reports/budget`, its write
handlers under `/p/finance/api/budget`, and one header link beside «Курс против
рынка»; no existing surface changes.

## Composition (agent's decision, recorded)

The screen first says in words whether BBM loses or earns and what has to
change (the verdict band, §J), then answers three questions in this order, and
the order is the hierarchy: **what was put in and what is left of it** (the first row), **how deep
the loss is and when the limit ends** (the dominant pair), **how fast it goes and
where it went**.

| Tier              | Block                                                                                                                                                                                                                                                                        | Chart form (input to #585)                                                                                                                                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Header            | Title «Бюджет BBM», the budget's name, currency and start date, the moment computed; one-click segmented reporting-currency switch, governing every tier (EARS-721), a pointer to methodology (EARS-722 item 5); the limit action for `finance-approve` (by vote — spec 746) | —                                                                                                                                                                                                                                                                              |
| 0 — verdict       | **The verdict band** (EARS-742…746): state, headline, the end of the limit, what would fix it; follows the switch, not the period selector                                                                                                                                   | Text with an icon, no chart                                                                                                                                                                                                                                                    |
| 1 — first row     | Five figures in the order of EARS-733: investment with contributed beside it, income (even at zero), spent with the share used and «paid out», debts with «одобрено к оплате» beside them, account balances at cost; follows the switch (EARS-722)                           | **F2** KPI tiles in one row                                                                                                                                                                                                                                                    |
| 2 — dominant pair | **Net result** since the budget started, shown as a loss, over **the waterline** (cumulative net result, cumulative contributions, the −limit reference level); beside it **the runway** in months with **the glass** and the figures the number is computed from (EARS-734) | **F4** cumulative line with a zero baseline, a negative region, a second step series and a reference level; **F1** fill gauge with an overflow state (spent past the limit)                                                                                                    |
| 3 — dynamics      | **Monthly burn** (gross and net per month, net in the loss colour with the word «убыток», the trailing averages); the period selector sits on this tier and governs tiers 3 and 4                                                                                            | **F3** monthly columns, two series, negative values allowed, with a line overlay                                                                                                                                                                                               |
| 4 — where it went | **Breakdown** with three tabs — project · category · counterparty — each with the exchange-result line; a line opens its operations                                                                                                                                          | **F5** treemap (part-to-whole) in the categorical `--chart-*` colours, with the ranked horizontal bar rows (label, value, share) beneath it as its accessible companion — owner pick 2026-11-25 on #585; the drill-down is the whitelist's settled data-table block in a sheet |

Grouping rationale: tiers 0–2 are cumulative since the budget started and do
not move with the period selector — the waterline among them, because it is the
picture of the net result it sits under; tiers 3–4 are period readings, so the
selector is placed on tier 3, not in the header, where it would read as
governing the glass. The reconciliation line of EARS-709 is methodology and
stands at the top of the «Как посчитано» block (EARS-722 item 5). The currency switch sits in the header because it
converts every figure on the page (EARS-722). The limit form opens in a sheet from the header, beside the
figure it governs (EARS-339), and is the kit's settled Form block; its outcome
is the kit's Feedback row. Each of F1–F5 also needs its withheld and
provisional rendering (EARS-719/720); how any of it looks is #585's whitelist
row and the owner's Stage-A pick — this spec fixes forms and data, and of the
look only what each colour means (EARS-747); it names no font or library.

_(Amended 2026-12-14 (#704): tiers 1–2 are the owner's pick of variant «Б» of
the header draft, recorded on #704. The first row and the dominant pair replace
the former glass tier and money tier, and the waterline leaves the period
selector. The project selector (EARS-730) is #706's; until it lands the header
reads the root. Amended 2026-12-15 (#704): the verdict band stands above them,
the owner's pick of «Вывод словами»; the rest of variant «Б» stays.)_

**Design-source:** the covering provenance rows for this route,
`src/app/(platform)/p/(workspace)/finance/reports/budget/**`, are
`finance/budget-header.dc.html` — the composition of the whole page in its
three verdict states, at `fidelity: visual`, approved by the owner on
2026-12-15 (#704) — and
`finance/visual-language/option-a.html`, the visual language it is drawn in
(#703). `finance/BudgetDashboard.html` is the superseded #585 pick. They are more specific than the
`finance/Overview.dc.html` wireframe row for `src/app/(platform)/p/(workspace)/finance/**`, so
#586 owes no separate design-fidelity record.

## Widget → figure map

Every value below is produced by the finance module's budget read model (#593
plus the grouping of EARS-702) and only rendered by the route. «Window» is
`[starts_on, today]` for tiers 0–2, the waterline included, and the selected
period clipped to it for tiers 3–4 (EARS-715).

| Widget                         | Figure                                                                                                      | Source             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------ |
| Limit                          | the unretired budget's amount in `B`                                                                        | EARS-338           |
| Spent                          | Σ expense values + exchange results, window since `starts_on`                                               | EARS-341           |
| Remaining                      | limit − spent, negative allowed                                                                             | EARS-342           |
| Share used                     | spent ÷ limit, as a percentage                                                                              | EARS-706           |
| Committed «одобрено к оплате»  | Σ approved and not yet posted `expense` items, converted to `B` as the payment queue does                   | EARS-733 item 4    |
| Net result                     | income − spent                                                                                              | EARS-733           |
| Runway                         | (remaining − committed) ÷ the higher of the last complete month's gross burn and the exact trailing average | EARS-734, EARS-712 |
| Net burn (cash view)           | trailing average net burn, shown beside the runway, not divided into it                                     | EARS-712           |
| Verdict: pace, change, state   | average income − monthly spend; the last full month's result less the previous one's                        | EARS-742, EARS-744 |
| Verdict: end of the limit      | today + the exact runway                                                                                    | EARS-743           |
| Verdict: what would fix it     | monthly spend as the income target; (remaining − committed) ÷ 6 as the spend target; the pace as the margin | EARS-743           |
| Projection                     | net result + average income × t − remaining × (t ÷ runway), t ≤ 3 months                                    | EARS-745           |
| Contributed / income           | windowed `equity` / `income` credits at cost                                                                | EARS-343           |
| Owed to members / cash at cost | all-time balances at cost                                                                                   | EARS-343           |
| Reconciliation                 | contributed + income = spent + cash at cost − owed                                                          | EARS-344, EARS-709 |
| Monthly gross / net burn       | EARS-341 items and income bucketed by `occurred_on` month                                                   | EARS-710           |
| Trailing averages              | mean gross and mean net burn of the last ≤ 3 complete months                                                | EARS-712           |
| Waterline                      | running Σ (income − gross) per month end; running Σ contributed                                             | EARS-713           |
| Breakdown lines                | EARS-341 part (a) values grouped by project / category / counterparty, + one exchange-result line           | EARS-345, EARS-716 |
| Drill-down rows                | the operations behind one line, each with its value                                                         | EARS-718           |

## Requirements

Ids continue the flat corpus keyspace: this spec takes the next free
hundred-block, **EARS-701…** (spec 553 holds 601–615). `B` is the budget's
currency (spec 338 EARS-340); «today» is the Moscow calendar date, as in spec
339 EARS-550. Unless a clause says otherwise, a percentage is shown with one
decimal, rounded half away from zero.

### A. Surface and access

- **EARS-701.** WHEN any signed-in platform member opens
  `/p/finance/reports/budget` «Бюджет BBM», the page shall render the budget
  dashboard; the `/p/finance` header shall link to it beside «Курс против
  рынка». No finance role shall be needed to read it (decision 32, spec 339
  EARS-530, spec 338 EARS-339), and a request without `platform-user` shall be
  refused by the module's own handlers exactly as EARS-325 prescribes for
  `/p/finance`.
- **EARS-702.** Every number on the page shall be a spec 338 §D figure
  (EARS-340…345) or a sum, bucket or ratio of §D's per-item values as this
  spec defines it, computed by the finance module's public API (ADR-002 §3) in
  one replay per page read and stored nowhere. The route shall compute no
  figure, read no posting and import no table file (ADR-004 §6), and no
  bucket or group shall re-value an item: a value enters a month, a line or a
  drill-down row exactly as the replay produced it.
  _(Amended 2026-12-09 by §I (#701): a value may now
  enter a reading as several **parts** — its spec 338 EARS-356 attribution —
  each part entering exactly one line, month or row; the parts sum exactly
  to the value in every display currency (spec 338 EARS-361), so no group
  re-values an item.)_
- **EARS-703.** The header shall show the budget's name, its currency `B`, its
  `starts_on`, and the moment the reading was computed (US-14). WHILE any
  shown figure includes a provisional value (EARS-719), or a Bank of Russia
  rate converts what is shown (EARS-722 item 2, EARS-729), and EARS-552's staleness condition
  holds, the header shall also say the Bank of Russia rates are stale and from
  which date.
  _(Amended by spec 746, the owner's go given 2026-12-15 on #746: a limit proposal
  alters neither the name nor `starts_on`, so both stay those of the limit it changes; a
  first limit set by vote is named «Общий лимит BBM» (EARS-1054). Until the release of
  the vote (#747) this clause stands as written.)_
- **EARS-704.** IF no unretired budget exists, THEN the page shall show no
  figure, chart or breakdown — every §D figure is defined against a budget —
  and shall say «Бюджет не задан»; a `finance-approve` session shall get the
  create action of EARS-724 there, and any other session the sentence that the
  limit is set by the `finance-approve` role.
  _(Amended by spec 746, the owner's go given 2026-12-15 on #746: from the release of
  the vote «Предложить лимит» takes the place of the create action, for everyone who may
  draft a limit, and the sentence says that the limit is set by a vote (EARS-1054,
  EARS-1055). The rules of approval are shown there too (EARS-1046). Until that release
  this clause stands as written.)_
- **EARS-705.** IF a budget exists and no operation counts in the window, THEN
  every figure shall show zero and the page shall say «С \<starts_on\> операций
  нет» rather than leave a blank that could mean «not loaded» (340-product,
  «An empty period»).

### B. The glass and the runway

- **EARS-706.** The glass shall show the limit (EARS-338), spent (EARS-341),
  remaining (EARS-342) and the share used, spent ÷ limit as a percentage. WHEN
  spent exceeds the limit, remaining shall be shown negative and the glass
  shall show the overflow past the limit — never clipped at full. The limit and
  the fact shall be labelled as plan and fact and never summed into one figure
  (decision 14, US-17). The glass's state — the share filled, the overflow,
  «лимит исчерпан» — and the share used are decided in `B` in every display
  currency, so the glass keeps its shape when the switch moves (EARS-722
  item 3).
- **EARS-707.** Runway shall be remaining (EARS-342) divided by the trailing
  average **gross** burn (EARS-712), in months, computed exactly as
  `remaining × N ÷ Σ gross burn of those N months` and shown with one decimal,
  rounded toward zero, beside the average gross burn it divides by and «за N
  мес.». Beside it the trailing average **net** burn shall be shown as the cash
  view, labelled as burn after income and as not entering the runway — income
  never raises the limit (EARS-342). The cases shall be decided in this order,
  the first that holds giving the answer:
  1. remaining is withheld (EARS-720) → runway withheld;
  2. remaining is zero or negative → «лимит исчерпан»;
  3. any averaged month is withheld → runway withheld;
  4. no complete month exists yet → «нужен хотя бы один полный месяц», no number;
  5. the average gross burn is zero or negative → «за последние N мес. расходов
     по бюджету не было», no number;
  6. otherwise the number.

  Runway shall not depend on the period selector, and shall carry the
  provisional mark under EARS-719. It is computed in `B` and is the same
  number in every display currency; in another currency the averages beside
  it are the converted ones (EARS-722 items 3 and 4).

  _(Amended 2026-12-09 by §I (#701): the runway's
  numerator, divisor and case list are EARS-734's — remaining less the
  approved commitments, divided by the higher of the last complete month and
  the exact trailing average, with a case for a limit promised but not yet
  spent. The rounding, the provisional mark and the net-burn cash view
  stay.)_

### C. Contributed vs spent (cash)

- **EARS-708.** The first row (EARS-733) shall show contributed, income (even while
  zero), owed to members and cash at cost exactly as EARS-343 defines them,
  beside spent; cash at cost shall carry the label «по себестоимости» and owed
  to members its provisional mark per EARS-343. WHERE a line needs «paid out»,
  it shall be spent − owed to members (EARS-344) in `B`, and in another
  display currency the flow sum of EARS-722 item 1. «Paid out» and its
  EARS-722 item 4 line shall be shown only WHERE the budget's `starts_on` is
  on or before BBM's first operation (the EARS-709 condition): owed to
  members is an all-time balance while spent is windowed, so with a later
  `starts_on` the two would not reconcile.
- **EARS-709.** WHERE the budget's `starts_on` is on or before BBM's first
  operation, the page shall show the EARS-344 relation as an equation with both
  sides' values, equal, at the top of the «Как посчитано» block. WHERE
  `starts_on` is later, the page shall show the
  same figures with the sentence that operations before `starts_on` are outside
  the glass and the figures therefore do not add up — and shall show no
  equation.

### D. Dynamics

- **EARS-710.** For each calendar month `m` from the month of `starts_on`
  through today's month, **gross burn** shall be the sum of the EARS-341 part
  (a) values of expense debits and the part (b) exchange results whose
  operation's `occurred_on` falls in `m` and on or after `starts_on`; **income**
  shall be the EARS-343 income credits in `m`; **net burn** shall be gross burn
  − income, and may be negative. The months' gross burn shall sum exactly to
  spent in every display currency: each item enters exactly one month at the
  value the replay gave it, and in another currency spent is the same sum of
  converted items (EARS-722 item 1, EARS-728). Contributions shall enter
  neither series.
- **EARS-711.** Today's month shall be shown as incomplete — «неполный месяц,
  по \<today\>» — and so shall the month of `starts_on` when `starts_on` is not
  its first day — «неполный месяц, с \<starts_on\>»; neither enters the trailing
  averages.
- **EARS-712.** A month is **complete** when it ended before today's month and
  `starts_on` is on or before its first day. The **trailing average gross
  burn** and the **trailing average net burn** shall be the mean gross and the
  mean net burn of the same last `N` complete months, `N = min(3, complete
months available)`, months with no spend counted as zero, each rounded once
  half away from zero to minor units of the shown currency. They are shown
  beside the runway and on the chart as levels over the `N` months they
  average, and follow the switch as the months do (EARS-722 item 1); the
  runway itself divides by the `B` burn of EARS-734.
- **EARS-713.** The waterline shall stand under the net result (EARS-733) as its
  picture and shall show, at the end of each month of
  EARS-710 and at today, the **cumulative net result** — Σ (income − gross
  burn) from `starts_on` through that point, which lies below zero while income
  is zero — and, on the same axis, **cumulative contributed** — the EARS-343
  contributed items bucketed by `occurred_on`, summed through that point. The
  zero line and the level −limit shall be marked; −limit is a **reference
  level only**. The glass is empty when cumulative gross burn reaches the
  limit; at that moment the waterline stands at −limit + cumulative income, so
  the waterline crossing −limit coincides with the glass running empty only
  while cumulative income is zero, and the chart shall say so in those words
  whenever cumulative income is not zero (the **income note**). In every display currency the final
  points shall equal the net result and contributed of the header, all being
  sums of the same converted items (EARS-722 item 1). WHILE the display
  currency is not `B`, the level −limit is the converted limit, a stock
  figure (EARS-722 item 2), while the waterline is a flow at the operations'
  own rates; the crossing therefore need not coincide with «лимит исчерпан»,
  which is decided in `B` (EARS-722 item 3), and the methodology block (EARS-722 item 5) shall say so in
  those words whatever cumulative income is (the **rate note**). The chart
  shows at most one of the two notes: WHILE `D` is not `B` the rate note
  replaces the income note, being the more specific one — it holds only in
  that view, and its claim (the crossing need not coincide) already covers
  the income cause.
- **EARS-714.** The methodology block (EARS-722 item 5) shall say that a reversal removes the
  original operation from its own month (spec 338 EARS-341): a vendor's refund
  lowers the month the expense was in, not the month of the refund, so a past
  month can change.
- **EARS-715.** The period selector shall offer the periods of «Курс против
  рынка» (spec 339 EARS-564, `src/lib/finance/fx/market-report.ts`): «Этот
  месяц», «Этот квартал», «Этот год», «Последние 12 месяцев» — the current
  month and the eleven before it, whole — and «С начала бюджета» in place of
  «Всё время», which is the default. The choice shall travel in the page URL as
  `period`, an unknown value falling back to the default, and the selected
  period shall be clipped to `[starts_on, today]`. It shall govern the monthly
  burn chart and the breakdown; it shall not change the verdict band, the
  projection, the first row, the net
  result, the waterline — which always runs from the month of `starts_on`
  through today — the glass, the trailing averages or the runway. The header
  shall say «с \<starts_on\>» for all of them, and the net result's panel shall
  be titled «Результат с начала бюджета». An operation dated
  after today is planned, not spent: every figure of the dashboard — spent,
  remaining, the first row, the months, the averages, the runway, the
  waterline and the breakdown — shall be read as of today and leave it out.

### E. Where the money went

- **EARS-716.** The breakdown shall offer three groupings of the period's
  EARS-341 part (a) values: **by project** — the EARS-345 lines, the fund
  row's line reading as BBM's own spend; **by category** — by the expense
  posting's category, with «без категории» for a posting that has none; **by
  counterparty** — by the counterparty of the intake item that posted the
  operation, with «без контрагента» for an operation with no item or an item
  with none. The counterparty is read from `finance_intake_item.counterparty_id`
  (an operation has at most one item, `operation_id` being unique): spec 339 EARS-532
  (wording revised 2026-11-24) stores it there, and no posting column shall
  be added for this grouping. Each grouping shall carry one separate «курсовой
  результат» line for the period's part (b) exchange results, which belong to
  no project, category or counterparty, and each grouping's lines shall sum
  exactly to the period's spent. A retired category, project or counterparty
  keeps its line under its current name.
  _(Amended 2026-12-09 by §I (#701): the project
  grouping reads the attributed parts of the selected node's subtree, one
  line per child plus «— общее» (EARS-735), and the category grouping shows
  payouts under «Команда» / «Подрядчики» (EARS-736); a part is grouped by
  the node it is attributed to, not the node it was booked on.)_
  _(Amended 2026-12-14 by spec 736
  (`docs/specs/736-finance-workspace-wave-1.md`, owner's go the same day, #736): the counterparty grouping reads
  a merged counterparty as the record it was merged into, one line for both
  (EARS-973).)_
- **EARS-717.** Lines shall be ordered by value, largest first, with the
  exchange-result line last; each shall show its value in the reporting
  currency and its share of the grouping's shown total as a percentage
  (EARS-722).
- **EARS-718.** WHEN a member opens a breakdown line, the page shall list the
  operations behind it in the period, newest first: date, purpose, project,
  counterparty, its value in the reporting currency, its provisional mark
  (EARS-719), and a link to the request it came from where it came from one
  (spec 339 EARS-542). IF any listed operation is in a currency other than the
  reporting one, THEN the list shall also show the expense amount in its own
  currency, filled on every row — as a second amount column, on a phone as a
  second line under the value; WHILE every listed
  operation is in the reporting currency, the two amounts are equal and the
  list shall carry the one column. An operation with several expense postings
  in one line is one row carrying their sum. The rows shall sum exactly to the
  line. For the exchange-result line the rows
  shall be the operations carrying a result — a reimbursement links to the
  request it settles (spec 339 EARS-528) — with the result signed: a loss
  positive, a gain negative (spec 338 EARS-340 item 5).
  _(Amended 2026-12-14 by spec 736
  (`docs/specs/736-finance-workspace-wave-1.md`, owner's go the same day, #736): the line opens the operations
  register in figure mode instead of a list on this page — the same operations,
  in the same order, with the same value column summing exactly to the line
  (EARS-909/910).)_

### F. Provisional and withheld

- **EARS-719.** WHILE an expense value is the provisional value of a
  foreign-currency member debt not yet reimbursed (spec 338 EARS-340 item 3),
  every figure that sums it or is derived from one that does shall carry the
  mark «предварительно»: spent, remaining, share used, runway (whenever
  remaining or an averaged month is provisional), the trailing averages that
  average its month, its month in the burn chart, every waterline point from
  that month on, its breakdown line and its drill-down row. The glass shall name
  the provisional part: the number of open debts and the part of their values
  still owed — a debt partly repaid (a pair-level backfill reimbursement, spec
  338 EARS-340 item 2) counts its outstanding share only, the repaid share
  being settled (lead decision, 2026-11-26). WHEN such a debt is reimbursed, its value and its exchange result are what
  the replay then produces, and the mark shall disappear from every figure no
  other open debt keeps provisional.
- **EARS-720.** IF a figure sums an unknown cost (spec 338 EARS-340 item 7),
  THEN its widget shall show no number, name the causing currencies in
  ascending code order, and never show a partial sum; every figure derived from
  it shall be withheld the same way — remaining, share used and runway from a
  withheld spent (EARS-734's order); a withheld month, and the cumulative net
  result from that month on; the trailing averages and runway when any
  averaged month is withheld; a breakdown line and the grouping's total; and,
  WHILE contributed is withheld, the cumulative-contributed series from the
  month of the contribution that caused it on. Figures that sum no unknown
  cost stay shown. WHILE the replay meets a posting it does not model (spec
  338 EARS-340 item 3), which withholds every `B` figure, every sum shown in
  a display currency other than `B` is withheld the same way; only a
  drill-down row whose item converts along its own chain (EARS-728) keeps its
  number (lead decision, 2026-11-26). WHILE any line is withheld, the grouping shall not claim
  that its lines add up; WHILE contributed is withheld, the reconciliation of
  EARS-709 shall not be shown.

### G. Reporting currency

The switch converts **every amount on the page** into the display currency
`D`, the budget block included; the charts keep their shape and change only
their units (owner, 2026-11-25). Each amount takes the rate that fits what it
is. A **flow figure** is a sum of operations, and each operation is converted
at the **actual rate**, which is what its own operation really recorded
(EARS-728 — decision 18's «each operation's own actual rate» and decision
41's «Факт»). The Bank of Russia rate of the operation's date enters only
where that operation recorded nothing in `D` (EARS-729). A **stock
figure** is a balance as of today, not a sum of dated operations, so it is
converted at the latest Bank of Russia rate (EARS-722 item 2). How each figure was converted is said once, in the page's methodology block at the bottom (EARS-722 item 5), never beside each figure (owner, 2026-11-26, live-stand acceptance). With `B` selected every figure is
exact and nothing is converted. In another currency the charts match the `B`
view in shape up to the differences between the operations' own rates.

- **EARS-721.** The header shall offer a one-click segmented
  reporting-currency switch — the same control as the period selector of
  EARS-715, not a dropdown (owner, 2026-11-26, live-stand acceptance) — over ₽,
  $ and € (and `B` where it is none of them), beside the budget's currency, RUB
  by default (decision 13); it governs every tier, and the choice shall
  travel in the page URL as `currency`. An unknown or unavailable value shall
  fall back to RUB, or to `B` WHERE RUB is unavailable. A candidate other
  than `B` that EARS-722, EARS-728 and EARS-729 together cannot convert to
  shall be shown disabled with the reason of EARS-729 item 4.
- **EARS-722.** The computation stays in `B`, and the switch converts what is
  shown, at read time; no converted value shall be stored. WHILE `D` is `B`,
  nothing is converted.
  1. **Flow figures** — spent, contributed, income and the net result (tiers 1–2), the
     verdict's spend, income, pace and change (EARS-742), the monthly
     gross and net burn and the trailing averages wherever they are shown
     (EARS-707, EARS-710, EARS-712), the waterline's two series (EARS-713), the
     breakdown lines (EARS-716, EARS-717), the drill-down rows (EARS-718) and
     the amount of the glass's provisional part (EARS-719) and «paid out»
     (EARS-708) — shall each be the integer sum of their items converted by
     EARS-728, or by EARS-729 where an item's own chain misses `D`. «Paid
     out» is a cumulative outflow, not a balance: in `B` it is spent − owed
     to members (EARS-344), and its items are spent's items less the part
     still owed to members, each converted at its expense operation's rate
     (EARS-728). So
     in every display
     currency spent equals the months' gross burn and every grouping's total,
     and the waterline's final points equal income − spent and contributed.
     A breakdown line's share is its shown value divided by the grouping's
     shown total. An expense's own-currency amount in a drill-down row is
     shown as recorded.
  2. **Stock figures** — the limit, remaining, owed to members and cash at
     cost, and with them committed and what is left after it (remaining −
     committed, computed in `B` first; EARS-733, EARS-734), from which the
     verdict's spend target and shortfall are taken (EARS-743, EARS-746) — shall each be taken in `B` and converted once from `B` to `D` at
     the **latest Bank of Russia rate**. That rate is found by spec 339
     EARS-558's rule applied to today: the stored rate of today or the
     nearest previous one at most 14 days older, through RUB, with USDT and
     USDC as USD. The conversion is an exact rational rounded half away from
     zero once to `D`'s minor units, and each such figure carries «по курсу ЦБ
     на \<date\>». Remaining shall be computed in `B` first (EARS-342) and then
     converted, never as converted limit − converted spent, so it is always
     the money actually left. The −limit level of the waterline is the
     converted limit. IF no rate qualifies, THEN every stock figure in `D`
     shall be withheld with «нет курса ЦБ на \<today\>», and the flow figures
     are unaffected.
  3. **Ratios and states** — the share used, the runway with its EARS-734
     case, the verdict's state, words and dates (EARS-742…744), the glass's state (EARS-706), the number of open debts in the
     glass's provisional part and which figures carry «предварительно»
     (EARS-719), and the moment the glass runs empty (EARS-713) — shall be computed in `B` and be the same in every display
     currency, so the glass and the runway keep their shape when the switch
     moves.
  4. **Relations across the two kinds.** WHILE `D` is not `B`, a relation
     that joins flow figures to stock figures holds only up to the difference
     between the operations' rates and the latest rate. The relations, and
     what each shows:
     - limit = spent + remaining: the methodology block (item 5) shall carry «в \<D\> лимит ≠
       потрачено + остаток на \<difference\>: лимит и остаток — по курсу ЦБ на
       \<date\>, расходы — по курсу операций; точно — в \<B\>», where
       `<difference>` = limit − (spent + remaining), all three as shown in
       `D`, with its sign;
     - the EARS-344 equation (EARS-709): the block «Как посчитано» shall show both
       sides' values with «≠» in place of «=», and the methodology block (item 5) the same kind of line, where
       `<difference>` = (contributed + income) − (spent + cash at cost − owed
       to members), as shown in `D`, with its sign;
     - spent = «paid out» + owed to members (EARS-344, EARS-708): wherever
       «paid out» is shown, the methodology block (item 5) shall carry «в \<D\> потрачено ≠ выплачено + долги
       участникам на \<difference\>: долги участникам — по курсу ЦБ на \<date\>,
       расходы и выплаты — по курсу операций; точно — в \<B\>», where
       `<difference>` = spent − («paid out» + owed to members), all three as
       shown in `D`, with its sign;
     - the provisional part vs owed to members (EARS-719, EARS-343): in `B`
       the provisional part equals the part of owed to members held by the
       open debts it counts (an open foreign debt carries the same
       provisional value in both, EARS-344); in `D` the first is a flow at
       the operations' rates and the second a stock at the latest rate, so
       they can differ either way. The methodology block (item 5) shall
       carry «в \<D\> предварительная часть ≠ её доле в долгах
       участникам на \<difference\>: долги участникам — по курсу ЦБ на \<date\>,
       предварительная часть — по курсу операций; точно — в \<B\>», where
       `<difference>` = the provisional part as shown − (that part of owed
       to members, converted as item 2 converts owed to members), with its
       sign;
     - the waterline crossing −limit (EARS-713): the chart's rate note of
       EARS-713 applies;
     - remaining ÷ the shown average beside the runway: no line is shown —
       the runway is the `B` one (item 3), and EARS-707's own words say so.

     Where a difference rounds to zero, its line is not shown. WHILE a figure
     a relation needs is withheld (EARS-720, EARS-729 item 3, or item 2's
     missing rate), neither the relation nor its line shall be shown, as
     EARS-720 withholds the reconciliation.

  5. **The methodology block.** How the figures were computed shall be said
     ONCE, in one block «Как посчитано» at the very bottom of the page, and no
     figure, tile, breakdown line or drill-down row shall carry a rate caption
     of its own (owner, 2026-11-26, live-stand acceptance: the repeated
     captions crowded every figure). WHILE `D` is `B` the block shall say
     «все суммы в \<B\>, точно, без пересчёта». Otherwise it shall say
     «операции, выплаты и предварительная часть — по фактическому курсу
     каждой операции; лимит, остаток, долги участникам, одобрено к оплате и деньги на счетах —
     по курсу ЦБ на \<date\>; графики совпадают по форме с видом в \<B\>
     с точностью до разницы курсов операций», followed by EARS-729's count
     and its marked months, the relation lines of item 4, EARS-713's rate
     note and the link to «Курс против рынка»; beside the switch only one
     line «Суммы пересчитаны в \<D\> · как пересчитано» links to the block.
     In every currency the block also holds that cash is at cost, EARS-714's
     reversal note and EARS-713's income note. A withheld figure still
     renders as unknown in place (EARS-720) — that is data, not methodology.

  _(Owner, 2026-11-25: every figure follows the switch, the budget block
  included, as in the owner's own budgeting app. The lead's decisions are
  the split into flow and stock figures, the latest Bank of Russia rate for
  stock figures, remaining computed in `B` first, and ratios and states
  decided in `B`. The last keeps review findings B4 and B5 on PR #600
  closed. A repaid rouble member debt is zero in `B`, so it is zero in every
  currency. And no converted glass can contradict its own share or runway.
  This narrows the last sentence of spec 338 EARS-344, «none follows the
  reporting-currency switch of decision 13», to the computation; the
  amendment note sits on EARS-344.)_

- **EARS-728.** WHILE the reporting currency `D` is not `B`, every item behind
  a flow figure — an EARS-341 part (a) expense value, a part (b) exchange
  result, an EARS-343 income posting and an EARS-343 contribution posting
  (equity credits and debits alike), which is the whole list — shall be
  converted once into `D` at the **actual rate of its own operation**: the
  amounts that operation recorded, which are what the account actually lost,
  fees included (decision 41's Факт, spec 339 EARS-557, and for a chain
  EARS-561), never a rate fetched at read time (decision 18).
  1. **The item's own chain** is the item's own currency and amount — the
     posting's currency and amount for an expense, income or contribution
     item; `B` and the result itself for a part (b) exchange result — plus
     the `finance_conversion_step` rows of the item's own operation (spec 338
     EARS-318), each joining its two currencies by its two recorded amounts.
     The legs of a cross-currency payment (spec 339 «Cross-currency
     payments») and the step of a reimbursement (spec 339 EARS-568) are such
     rows. A holding the operation drew on, bought by an earlier conversion,
     is not on the chain: the replay already carries what it cost into the
     item's `B` value (spec 338 EARS-340 items 2 and 4), and the intermediate
     currencies of that earlier conversion are not traced.
  2. **The actual amount in `D`.** WHERE `D` is the item's own currency, the
     converted amount shall be the item's own amount. Otherwise, WHERE a path
     of the item's own steps links its own currency to `D` — a step may be
     walked in either direction; the path with the fewest steps wins, and
     among equally short paths the one whose sequence of `step_no` values,
     in path order, is lexicographically lowest — the amount shall be the own
     amount multiplied, for each step on the path, by the step's recorded
     amount on the side toward `D` divided by its recorded amount on the
     other side, as an exact rational rounded half away from zero once to
     `D`'s minor units. WHERE `D` is USD, a USDT or USDC currency on the
     chain counts as reaching `D`, its amount read as the same number of
     dollars, one to one — the peg of decision 41, extended to USDC on #559,
     that EARS-558 applies (lead's decision) — so a chain RUB → USDT → THB
     shows in $ the USDT it actually cost. Otherwise EARS-729 applies.
     _Example, `B` = RUB: a
     USD invoice paid from the baht account posts a USD expense and one
     THB → USD step. In $ its row shows the invoice's dollars; in ฿, the
     baht the step disposed; the fee, posted in baht, shows in $ at that
     step's own baht-to-dollar ratio; in ₽ both show the roubles the replay
     drew. A reimbursement's exchange result, in `B`, shows in $ at the
     reimbursement step's own rouble-to-dollar ratio._
  3. Every flow amount — spent, contributed, income, a month's gross burn,
     income and net burn, a waterline point, a breakdown line, a drill-down
     row — shall be the
     integer sum of its converted items, so the sums of EARS-710, EARS-716
     and EARS-718 hold exactly in `D`; the chart's trailing averages are the
     means of the converted months, rounded as EARS-712 rounds.
  4. The methodology block (EARS-722 item 5) names this rule as «по фактическому
     курсу каждой операции».
  5. Past figures shall not move with the market: an actual amount is a
     recorded fact and changes only when the ledger changes (a reversal,
     EARS-714).

- **EARS-729.** IF an item's own chain does not reach `D` (EARS-728 item 2),
  THEN — and only then — its amount in `D` shall be its `B` value converted
  from `B` to `D` at the Bank of Russia rate of its operation's `occurred_on`,
  under spec 339 EARS-558's rate rule (the stored rate on that date or the
  nearest previous one at most 14 days older, never a later one; cross pairs
  through RUB; USDT and USDC as USD), as an exact rational rounded half away
  from zero once to `D`'s minor units, and frozen with that date. This is the
  rate §J uses for «Рынок» on that date; the dashboard shows no Рынок or
  Переплата figure of its own, and the methodology block shall link to «Курс против
  рынка» (spec 339 EARS-564) for that comparison. _Example, `B` = RUB: in €,
  a payment from roubles into baht has no euro on its chain, so its roubles
  are converted at the Bank of Russia euro rate of its date._
  1. **No per-item mark.** A converted item carries no caption of its own
     (EARS-722 item 5).
  2. **Count and months.** The methodology block shall say «по курсу ЦБ: N
     из M операций периода», or that none was, and name the month columns
     that sum at least one such item.
  3. **No rate.** IF no rate qualifies under EARS-558's rule, THEN the item
     has no amount in `D`, and every flow figure in `D` that sums it shall be
     withheld with «нет курса ЦБ на \<date\>» — never converted 1:1, never a
     silent zero (as in spec 339 EARS-560) — «paid out», the glass's
     provisional part and the waterline from that month on included; the stock figures, ratios and states of EARS-722 items 2–3
     are unaffected. A fallback amount changes
     only when the ledger changes or when a rate is newly stored inside its
     date's window.
  4. **Disabled candidate.** A candidate `D` shall be shown disabled with
     «нет курса ЦБ для \<D\>» only WHERE no operation's own chain reaches `D`
     and the rate store holds no rate for the `B` → `D` conversion.
  5. The Bank of Russia rates read here are display only: this fallback
     requires the pending note on spec 339 EARS-553, written out there, and
     EARS-703's stale-rate notice applies WHILE a fallback amount or a stock
     figure in `D` is shown.

### H. The budget limit form (spec 338 EARS-339)

The writes go through `POST /p/finance/api/budget` (create),
`PATCH /p/finance/api/budget/<id>` (edit) and
`POST /p/finance/api/budget/<id>/retire` (retire), route handlers over the
module's EARS-339 functions (#593), so `endpoint-authz` coverage has paths to
check.

- **EARS-723.** WHERE the session holds `finance-approve`, the header shall
  offer «Задать бюджет» when no unretired budget exists, and «Изменить лимит»
  and «Закрыть бюджет» when one does; any other session shall see none of these
  controls. The module's handlers refuse every such write without
  `finance-approve` however it is reached (EARS-339), and the page shall show
  that refusal as the module's readable message.
- **EARS-724.** The create form shall ask for the name, the limit amount (a
  positive decimal no finer than the chosen currency's precision, stored as
  minor units), the currency (a pick from the currency reference, RUB first)
  and `starts_on` (a date, prefilled with the date of BBM's first operation —
  or with today when the ledger has none — and explaining that a later date
  leaves earlier spend outside the glass, EARS-709). Submitting shall create
  the budget through EARS-339's handler.
- **EARS-725.** The edit form shall open prefilled with the current name,
  amount, currency and `starts_on`, and saving shall write one audited change
  (spec 201). A change of currency shall convert nothing: the amount is the one
  entered, in the new currency, and every figure is then computed in the new
  `B`.
- **EARS-726.** «Закрыть бюджет» shall ask for confirmation, saying that the
  figures disappear until a budget is set again and that the change stays in
  the audit trail; it shall retire the budget (EARS-338/339) and the page shall
  then show EARS-704's state. No delete shall be offered.
- **EARS-727.** WHEN a limit write succeeds, the form shall close, a success
  toast shall appear through the whitelist's Feedback row (Refine's
  notification provider) and the page shall re-read every figure. IF it is
  refused — a validation failure, a second unretired budget (EARS-338), a
  missing role — THEN the form shall stay open with the input kept and the
  module's readable message (spec 338 EARS-326 shape) beside the field it
  concerns, or above the form when it concerns none. The submit control shall
  be disabled while a write is pending.

_(Amended by spec 746, the owner's go given 2026-12-15 on #746
(`docs/specs/746-budget-approval.md`): from the release of the vote this form no longer
writes. Its three addresses refuse every session, and its controls give way to
«Предложить изменение лимита», which opens a draft for the vote (EARS-1054, EARS-1055).
The limit in force that day stays. The page also carries the rules of approval as a
block after the methodology block, open by default, with a link in the header
(EARS-1046). Until that release §H stands as written.)_

### I. Project selector, header and attribution (2026-12-09, #701)

_New 2026-12-09 (#701, umbrella #700). The figures are spec 338 §E
(EARS-346…368) and §D; this section fixes how the dashboard reads them per
node and what its header shows. The header's direction is the owner's own
at the 2026-12-03 meeting — make it alarming: spend with no income against
the investment, debts and balances, the net result in red, a runway less
optimistic. The owner's answers of 2026-12-09/10 on the PR are folded in,
and the owner gave the go on the amended text on 2026-12-10. The header's
composition is the owner's pick of variant «Б» of the #704 draft (2026-12-14);
Q7 and Q8 are built as that draft shows them: lead reading of the owner's
pick of variant «Б»; the owner confirms or changes it at the live-stand
acceptance (spec 338 → «Open questions — §E»)._

- **EARS-730.** The header shall offer a **project selector** listing the
  root «Фонд BBM» and every node that carries an unretired budget (spec 338
  EARS-351), as a tree indented by level with each node's code beside its
  name. The choice shall travel in the page URL as `node`, an unknown,
  retired or unbudgeted node falling back to the root, which is the
  default. It shall govern every tier; the currency switch and the period
  selector keep their own scope (EARS-715, EARS-722).
  _(Amended by spec 746, the owner's go given 2026-12-15 on #746: beside the root, the
  nodes listed are those whose voted budget has begun and has something in force, also
  after that budget has closed (EARS-1051). #706 builds the clause as amended.)_
- **EARS-731.** WHEN a node other than the root is selected, the glass, the
  runway, the monthly burn, the waterline and the breakdown shall read that
  node's budget and the spec 338 EARS-352 figures of its subtree — spent
  being the part (a) values attributed into it, windowed by that budget's
  own `starts_on`; contributed, «paid out» and the reconciliation (EARS-708/709) exist only at the root.
  The header row's debts and account balances (EARS-733) stay figures of
  BBM as a whole and shall be labelled «по всему BBM» on a non-root node.
  _(Amended by spec 746, the owner's go given 2026-12-15 on #746: the spent of a voted
  budget is windowed by its first **and** last day, not by `starts_on` alone
  (EARS-1051). #706 builds the clause as amended.)_
- **EARS-732.** The glass of a node whose limit is carved into budgets
  below it shall show, beside its own figures, the part of its limit carved
  out and the part not carved — the latter shown negative WHEN the
  descendants' limits exceed the node's (spec 338 EARS-351); nothing is
  refused for it.
- **EARS-733.** Below the verdict band (EARS-742) the header shall show one
  **first row** of figures, in this order:
  1. **Investment** — the selected node's limit; at the root, the overall
     investment limit;
  2. **Income** — the node's income in the budget's window, shown even at
     zero;
  3. **Spent** — the node's spent (EARS-731);
  4. **Debts** — owed to members (spec 338 EARS-343), and beside it,
     labelled «одобрено к оплате», the sum of approved and not yet posted
     `expense` items — a reimbursement transfer awaiting posting is not
     counted, its debt being already in «owed to members» — each converted
     to `B` exactly as the payment queue converts it (spec 339 EARS-550);
     IF any such item has no Bank of Russia rate there, THEN the sum is
     withheld, naming the currency (EARS-720). An approved item someone has
     already paid and nobody has posted counts too: it is approved and not yet
     in spent. In another display currency the sum is a stock figure (EARS-722
     item 2), converted at the latest rate as the limit and the debts are;
  5. **Account balances** — cash at cost labelled «по себестоимости»,
     opening to the per-account rows of the `/p/finance` balances card.

  Below it the **net result** — income − spent — shall be shown with its sign,
  in the colour and with the word of the verdict's state, with the
  waterline (EARS-713) beneath it. The state judges the pace and not this
  figure, so WHERE the two disagree (EARS-747) — a losing or short state over a
  result at or above zero, or a calm one over a result below it — the figure
  stands in normal ink and without the word. A loss is never told by colour
  alone, the minus sign standing in every state. The limit, remaining, «одобрено
  к оплате», what is left after it, the debts, «paid out» and the account
  balances are written with kopecks (cents) when there are any; every other
  figure of the header is rounded to whole units. In the monthly chart net burn shall be drawn in the loss
  colour and named «убыток» in words, never by colour alone; a month whose
  income covers its spend is not a loss and shall not be drawn as one. In the
  currency switch the net result is a flow figure (EARS-722 item 1). Every figure follows
  the currency switch (EARS-722) and carries the provisional
  and withheld marks of §F. _(owner, meeting 2026-12-03: the five figures
  and the net result as a loss in red. Lead reading of the owner's pick
  of variant «Б»; the owner confirms or changes it at the live-stand
  acceptance — Q8 in spec 338 §E: what «debts» is, and «одобрено к оплате»
  beside it)_

- **EARS-734.** Runway shall be (remaining − **committed**) ÷ **burn**, in
  months, one decimal, rounded toward zero, labelled «≈ N мес. при текущем
  темпе» only where there is a number — every other case shows its own words
  alone — where **committed** is the approved and not yet posted `expense`
  items (EARS-733 item 4) attributed into the selected node's subtree — by
  their own split, a «по часам» item counting on its booked node (spec 339
  EARS-570) — converted as in EARS-733 item 4, and **burn** is the higher of
  the last complete month's gross burn `L` and the EARS-712 trailing average
  gross burn taken exactly as `Σ ÷ N`, never its rounded display. The
  runway is computed exactly — `(remaining − committed) ÷ L` or
  `(remaining − committed) × N ÷ Σ`, whichever divisor is higher — and
  rounded once. Committed, what is left after it and the burn the number was
  divided by — `L` or the average, named as which — are shown as rows under
  it, and the other burn is named in the sentence below; each is rounded for
  display, so a reader's check from the shown values agrees to
  the shown decimal or differs only by that rounding. The cases shall be
  decided in this order, the first that holds giving the answer:
  1. remaining is withheld, or committed is withheld (EARS-733 item 4) →
     runway withheld;
  2. remaining is zero or negative → «лимит исчерпан»;
  3. remaining − committed is zero or negative → «лимит занят одобренными
     заявками», no number — the limit is promised, not yet spent;
  4. any averaged month, or the last complete month, is withheld → runway
     withheld;
  5. no complete month exists yet → «нужен хотя бы один полный месяц», no
     number;
  6. burn is zero or negative → «за последние N мес. расходов по бюджету не
     было», no number;
  7. otherwise the number.

  This supersedes EARS-707's numerator, divisor and case list; EARS-707's
  rounding, provisional mark, independence from the period selector and
  net-burn cash view stand. _(owner: a less optimistic runway. Lead reading of
  the owner's pick of variant «Б»; the owner confirms or changes it at the
  live-stand acceptance — Q7 in spec 338 §E: this rule)_

- **EARS-735.** The breakdown's project grouping shall show one line per
  child of the selected node with its subtree's attributed parts, plus one
  line «\<node\> — общее» for the parts on the node itself (spec 338
  EARS-348), and, under any line that holds them, a sub-line «не
  распределено» with its sum (spec 338 EARS-360). The platform node's line
  shall show, beside its value, the two investments it splits into (spec
  338 EARS-366), and the partner project's line the investment in its
  platform beside its value, never inside it. At the
  root the lines and the exchange-result line shall sum exactly to the
  period's spent (EARS-716); on any other node there is no exchange-result
  line — the part (b) results belong to no node and count only at the root
  (spec 338 EARS-352) — and the lines alone sum exactly to the node's spent.
- **EARS-736.** The category grouping shall show a payout under «Команда»
  or «Подрядчики» by its payee counterparty's member link at read time
  (spec 338 EARS-354/355), and «Выплата без
  получателя» where the payout names no counterparty (spec 338 EARS-355);
  every other expense keeps its posted category.
- **EARS-737.** A drill-down row (EARS-718) that shows a part rather than a
  whole value shall show the part, the whole value small beside it, and the
  part's source — own split, the payee's or the author's hours with the
  member and the period, or not allocated (spec 338 EARS-362) — and, for a
  team payout whose payee logged no hours in its period, the mark «нет
  часов за период» (spec 338 EARS-358).
- **EARS-738.** The methodology block (EARS-722 item 5) shall name the
  attribution rules in plain words: a request's own split first, then the
  hours of the payee or the author for the period, else «не распределено»
  on the booked node; the payee's member link deciding «Команда» /
  «Подрядчики» at read time; the platform split — of the shared platform
  spend, BBM's share counted as the investment in BBM's platform and the
  rest as the investment in the partner's, none of it charged into any
  project's cost; and that changing
  any of them re-derives past months.
- **EARS-739.** The monthly burn of a selected node (EARS-710) shall be its
  subtree's attributed parts bucketed by their operation's `occurred_on`
  month; the platform split moves no value between nodes (spec 338
  EARS-364), so it changes no node's burn.
- **EARS-740.** At the root the header shall show the **platform
  investment** — the platform node's attributed parts whose operation date
  is on or after the root budget's `starts_on` — split into «вложение в
  платформу BBM» and «вложение в платформу \<партнёр\>» (spec 338
  EARS-364/366), as figures of their own beside spent, labelled with BBM's
  share in force; they are part of spent, never added to it. WHILE no
  capitalisation policy is recorded they are not shown.
- **EARS-741.** WHERE the session holds `finance-approve`, the header shall
  offer «Доли платформы», opening a form in a sheet with the platform node
  and the partner project (two different picks among the root's children,
  with codes) and BBM's share (a percentage with two decimals, 0–100),
  prefilled when a policy exists;
  saving writes the spec 338 EARS-363 policy through
  `PUT /p/finance/api/capitalisation-policy`, and its success and refusals
  behave exactly as the limit form's (EARS-723, EARS-727). The form shall
  say that a change re-derives every past month. Any other session sees the
  policy in the methodology block only.

The budget limit form (§H) shall work on the selected node: «Задать
бюджет» on a node without one, «Изменить лимит» / «Закрыть бюджет» on its
own budget, the currency fixed to the root budget's on a non-root node
(spec 338 EARS-351). Its refusals there follow EARS-351 and show as the
form's readable messages (EARS-727): a budget on a node while the root has
none, and closing the root's budget or changing its currency while a node
budget is in force, naming those nodes.
_(Amended by spec 746, the owner's go given 2026-12-15 on #746: this form is not offered
on a node other than the root, whose limit comes only from its voted budgets
(EARS-1051), and from the release of the vote it is refused on the root too
(EARS-1055).)_

**Coexistence with #630.** WHEN #630 changes what «owed to members» is
(party balances, an advance as its own line), EARS-733 item 4 shall read
that figure; this section fixes the place in the header, not the debt
model.

### J. The verdict, its states and colour (#704)

_New 2026-12-15 (#704). On the live stand the owner asked the page to say at a
glance whether BBM moves in a positive or a negative direction and whether
something has to change, and picked «Вывод словами» — a verdict band above the
first row — over a coloured main panel and month scales. **Agent-proposed and
not confirmed by the owner in words, like Q7 and Q8 (spec 338 → «Open
questions — §E»); confirmed or changed at the live-stand acceptance:** Q11 —
the thresholds and state names of EARS-744; Q12 — that income stops the loss
but does not move the end of the limit (EARS-743)._

- **EARS-742.** Above the first row the page shall show one **verdict band**:
  the state's icon, word and colour together, one headline, one sentence, how
  the pace is counted, and what would fix it. Its figures, over the `N`
  averaged months of EARS-712:
  - **monthly spend** — the burn of EARS-734: the higher of the last full
    month's gross burn and the exact average `Σ ÷ N`;
  - **average income** — the mean income of the same `N` months;
  - **pace** — average income − monthly spend. Below zero the budget
    **loses**, at exactly zero it is **even**, above zero it **earns**;
    decided on the exact fraction, never on the rounded amount;
  - **month on month** — the last full month's (income − gross burn) less the
    previous full month's: better, worse or the same;
  - **covered since** — the month since which the cumulative net result
    (EARS-713) has stayed at or above zero; said only while the budget earns.

  Amounts are rounded once, half away from zero, to minor units, and the band
  writes every amount in whole units of the display currency. The pace uses
  the higher spend while the monthly chart's net average uses the mean spend,
  so the two may differ; the band says how its pace is counted. The band shall
  not depend on the period selector (EARS-715).

- **EARS-743.** The **end of the limit** shall be today plus the exact EARS-734
  runway — never its one-decimal display: the whole calendar months first (the
  same day, clipped to a shorter month's last day), then the remaining fraction
  of the next calendar month's days, rounded down. It is written as a part of
  a month: days 1–10 «в начале», 11–20 «в середине», 21 to the last «в конце».
  A runway of ten years or more names no date. **What would fix it:**
  - WHILE the budget loses — the **income that stops the loss**, which is the
    monthly spend, rounded up to a whole unit, beside the present average
    income;
  - WHILE the runway is under six months and something is free — the **spend
    that lasts half a year**, (limit − spent − committed) ÷ 6, rounded down
    to a whole unit, beside the present monthly spend. At six months or more the target would
    not be below the present spend, so it is not shown;
  - WHILE the budget earns and the state is calm — that nothing has to change,
    and the **margin**, equal to the pace: how far income may fall with no loss.

  A target is compared with the present figure in the unit the band writes:
  WHERE the present figure, so rounded, is not on the losing side of the target
  — below the income target, above the spend target — it is left out and the
  target stands alone, so the band never says «до X, сейчас X».

  Income never refills the limit (EARS-342, EARS-707): it stops the loss and
  does **not** move the end of the limit; only less spend or a higher limit
  does. _(Q12: the owner has not confirmed this consequence in words.)_

- **EARS-744.** The **state** shall be exactly one of three, decided in `B`:

  | State | Holds when                                                                                                | Word                                                 |
  | ----- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
  | Red   | pace < 0 **and** (runway < 3 months **or** the loss is not shrinking)                                     | «убыток»                                             |
  | Amber | pace < 0, the loss shrank two months running and runway ≥ 3 months; **or** pace ≥ 0 and runway < 6 months | «выравниваемся» while losing, else «лимит на исходе» |
  | Calm  | pace ≥ 0 and runway ≥ 6 months                                                                            | «плюс», or «без убытка» at a pace of exactly zero    |

  The runway is compared exactly, so exactly 3 months is not under three and
  exactly 6 is calm. «The loss shrank two months running» means that three full
  months exist and the month's result (income − gross burn) rose strictly from
  the first to the second and again to the third. With fewer than three full
  months that is not shown, so a losing budget is red, and the sentence says
  the trend is not visible yet. The three rows are total and exclusive: every
  pace is below zero or not, and each half is split by one condition and its
  negation. _(Q11: agent-proposed.)_

- **EARS-745.** The result chart shall continue the cumulative net result as
  one dashed straight line from today to the end of the limit, at most three
  months ahead, named «если темп не изменится». At `t` months from today its
  value is

  > net result + average income × `t` − remaining × (`t` ÷ runway)

  so at the end of the limit spent has grown by exactly the remaining limit,
  approved requests included, and the line stands at −limit + the cumulative
  income by then — the waterline's own equation (EARS-713) — and on −limit only
  while there is no income at all. Net result + pace × `t` is **not** this
  line: it leaves the approved requests out and stops short of −limit by
  them. WHERE approved requests are large the line can therefore fall while
  the pace is positive. At a runway of three months or less the line ends at
  the end of the limit and marks it; otherwise it ends three months from today.
  No line is drawn WHILE there is no verdict, the limit is exhausted or taken
  by approved requests, or there is no spend to divide by. In another display
  currency the net result and the average income are flows and remaining is a
  stock (EARS-722), so EARS-722 item 4's first difference separates the line's
  end from the −limit level.

- **EARS-746.** The edges, the first that holds giving the answer:
  1. no operation counts in the window (EARS-705) → no verdict, saying so;
  2. remaining, committed, or the spend or income of an averaged month is
     withheld → no verdict, naming which of them is missing and its currency;
  3. no full month exists → no verdict, «нужен хотя бы один полный месяц»;
  4. otherwise the verdict stands.

  Without a verdict the band is neutral, and a limit known to be exhausted or
  taken by approved requests is still said in it. With one:
  - a provisional value in any figure behind it (EARS-719) marks the band
    «предварительно» and does not remove the verdict;
  - remaining ≤ 0 («лимит исчерпан») or remaining − committed ≤ 0 («лимит
    занят одобренными заявками») counts as a runway of zero. No date and no
    spend target are shown; the fix names how much the limit is short,
    rounded up to a whole unit;
  - monthly spend ≤ 0 counts as a runway without end: no date, no spend target;
  - a single full month has nothing to be compared with, and the band says so.

  In another display currency the state, the words and the dates are those of
  `B`. Spend, income, pace and the change are flows (EARS-722 item 1); the
  spend target and the limit's shortfall are stocks (item 2). An amount that
  after conversion or rounding would contradict its words — a zero or opposite
  sign, or a target on the wrong side of the present figure — is left out and
  the words stand alone.

- **EARS-747.** Colour shall carry one meaning each, always with an icon or a
  word:
  - the first-row tiles carry a muted semantic colour and an icon:
    investment blue, income green, spent red, debts amber, account balances
    teal. Zero income is **not** green: its tile is neutral and says «дохода
    нет»;
  - the net result's line, area, projection and badge, and the glass, follow
    the verdict's state; the glass is blue WHILE the state is calm. Without a
    verdict they are neutral. A result that disagrees with the state takes
    neither its badge nor its colour, in both directions: WHILE the state is
    red or amber and the net result is zero or above — losses now, after one
    large income earlier — and WHILE the state is calm and the net result is
    still negative. Its figure, in the headline and on the chart, is then in
    normal ink, the projected figure judged by its own sign; the line, area
    and projection keep the state's colour, since the pace is what loses or
    earns money, and the band keeps its state;
  - gross spend in the monthly chart is neutral, so that in the charts red
    and green mean only the result: a losing month red, a month with no loss
    green.

## CRUD check (task-cycle stage 1a) — the budget limit

| Op     | Supported | How                                                                                                  |
| ------ | --------- | ---------------------------------------------------------------------------------------------------- |
| Create | yes       | `finance-approve`, EARS-724; refused while an unretired budget exists (EARS-338)                     |
| Read   | yes       | every member, EARS-701; the limit is shown in the glass                                              |
| Update | yes       | `finance-approve`, EARS-725 — name, amount, currency, `starts_on`; each change audited               |
| Delete | **no**    | retire instead (EARS-726): a limit that governed real spending is a decision record, kept in history |

Not supported in v1: a screen listing the limit's change history — the history
is in `core.audit_event` (spec 201) and readable there; a budget on a project
other than the fund (EARS-338 v1). _(Amended 2026-12-09 by §I (#701): a
budget may now be set on any node of the tree, with the same four
operations on the selected node — spec 338 EARS-351.)_
_(Amended by spec 746, the owner's go given 2026-12-15 on #746: create and update go
through an accepted proposal, and the overall limit is no longer retired (EARS-1054,
EARS-1055). Until the release of the vote (#747) this table stands as written.)_

**§I — the capitalisation policy (spec 338 EARS-363):**

| Op     | Supported | How                                                                                                                   |
| ------ | --------- | --------------------------------------------------------------------------------------------------------------------- |
| Create | yes       | `finance-approve`, EARS-741; at most one policy                                                                       |
| Read   | yes       | every member — the methodology block (EARS-738) and the platform investment figure (EARS-740)                         |
| Update | yes       | `finance-approve`, EARS-741 — platform node, partner project, BBM's share; each change audited and re-derives history |
| Delete | **no**    | the policy is changed, never removed; its past values stay in the audit trail (spec 338 EARS-365)                     |

## Acceptance scenarios

Live stand with real data (#586, stage 5): a worktree stand whose branch
platform DB carries BBM's real posted ledger (#583) with §D built (#593); the
test users of `infra/dev-stand/idp/bootstrap.md` §5a — one holding
`finance-approve`, one member with no finance role. Run by the agent through
Playwright; screenshots and the URL go to the owner. No amount from the real
ledger is written into the repo or the PR.

1. **Open book.** As the member with no finance role, open `/p/finance`, follow
   «Бюджет BBM»: the page opens with no limit controls (EARS-701, EARS-723).
   Without a budget it says «Бюджет не задан» and who sets it (EARS-704).
2. **Set the limit.** As the `finance-approve` user: «Задать бюджет» →
   `starts_on` is prefilled with the first operation's date → enter a name and
   a limit → save: the sheet closes, a toast shows, the glass appears; the
   audit trail holds the write (EARS-723, EARS-724, EARS-727, EARS-703).
3. **The glass and the money.** Spent, remaining and share used are shown;
   contributed, income (zero), owed to members and cash at cost «по
   себестоимости» are shown, and the equation's two sides are equal
   (EARS-706, EARS-708, EARS-709).
4. **Overrun.** Edit the limit below spent: remaining goes negative, the glass
   shows the overflow, runway reads «лимит исчерпан»; restore the limit
   (EARS-725, EARS-706, EARS-734).
5. **Burn and runway.** The monthly columns show gross and net per month, the
   current month marked incomplete; the trailing averages name their N months;
   net burn is drawn in the loss colour and named «убыток»; the runway is
   checked as scenario 14 says; the net burn is shown beside it as the cash view
   (EARS-710, EARS-711, EARS-712, EARS-733, EARS-734).
6. **Waterline.** Under the net result the cumulative net result runs below zero, the contributions
   line sits on the same axis, the −limit reference level is marked, and the
   last points match the net result and contributed (EARS-713).
7. **Period.** Switch to «Последние 12 месяцев» and to «Этот месяц»: the URL
   carries the period, the burn and breakdown narrow; the first row, the net
   result with its waterline, the verdict band, the glass and the runway do not move (EARS-715, EARS-714's note
   visible).
8. **Where it went.** By project, by category, by counterparty: each grouping's
   lines plus «курсовой результат» add up to the period's spent; open the
   largest line — its rows sum to it, and a row opens its request
   (EARS-716, EARS-717, EARS-718).
9. **Provisional.** With at least one unreimbursed USD member debt in the real
   data, spent, remaining, runway and the debt's line carry «предварительно»
   and the glass names the provisional part; owed to members is marked too
   (EARS-719, EARS-708).
10. **Currency.** With `B` selected the methodology block at the bottom says
    every figure is exact. Click $ in the header switch: every amount on every
    tier changes into dollars in place, the page staying where it was
    scrolled, while the share used, the runway, the glass's fill and the
    charts' shape do not; no figure carries a rate caption. Remaining equals
    the `B` remaining converted at the latest rate. The waterline's −limit
    level is the converted limit. One line under the header links to the
    methodology block, which names both rules and their date, how many of the
    period's operations fell back to the Bank of Russia rate and in which
    months, and the relation lines; € is offered or shown inert with its
    reason (EARS-713, EARS-721, EARS-722, EARS-728, EARS-729).
11. **Later start.** Edit `starts_on` to a date after the first operation: the
    equation disappears and the sentence about earlier operations shows;
    restore it (EARS-709, EARS-725).
12. **Refusals.** As the member without the role, `POST /p/finance/api/budget`
    is refused; as the approver, a second create is refused with the readable
    message and the form keeps its input (EARS-723, EARS-727).
13. **Close.** «Закрыть бюджет» → confirm: the page returns to «Бюджет не
    задан»; set the budget again to leave the stand as found (EARS-726,
    EARS-704).
14. **The header row (§I).** At the root the first row reads investment,
    income (zero), spent, debts with «одобрено к оплате» beside them, and
    account balances «по себестоимости»; the net result carries the word of the
    verdict's state;
    runway says «≈ N мес. при текущем темпе» and, checked by hand from the
    shown values — (remaining − committed) ÷ the higher of last month and
    the trailing average — agrees to the shown decimal or differs only by
    the display rounding EARS-734 names (EARS-733, EARS-734).
15. **Per project.** Set a budget on a project as the approver, pick it in
    the selector: the URL carries `node`, the glass and the burn show only
    that subtree, the root's glass shows the carved part; debts and balances
    say «по всему BBM» (EARS-730…732).
16. **Where it went, per node.** The project grouping lists the node's
    children and «— общее», with «не распределено» sub-lines where present;
    the category grouping shows «Команда» and «Подрядчики»; a drill-down row
    of a split request shows its part, the whole and the source (EARS-735…737).
17. **Platform split.** As the approver set «Доли платформы» to the
    platform project, the partner project and BBM's share 3 %: the root
    shows «вложение в платформу BBM» (3 % of the platform's spend) and
    «вложение в платформу \<партнёр\>» (97 %), the platform's line keeps its full spend
    with both beside it, the partner's spend and budget do not move, and
    the root's spent does not move; change it to 5 % and the past months
    re-derive; as a member without the role the control is absent
    (EARS-735, EARS-740, EARS-741, EARS-738).

18. **The verdict (§J).** The band above the first row says whether the budget
    loses or earns and how much a month, when the limit ends and what would
    fix it. Checked by hand from the shown values: the pace is the average
    income less the higher of last month and the average spend; the date is
    today plus the runway; the two targets are the monthly spend and a sixth
    of what is free. The dashed line on the result chart ends on that date
    (EARS-742…745, EARS-747). Switch the period: nothing in the band moves.
    Switch to $: the words, the state and the date stay (EARS-746).

### Verified by CI, not by the owner

On synthetic ledgers built from spec 338's §D fixtures (no real amounts):

- §I: every reading of every node sums exactly across its children, «—
  общее» and «не распределено», in `B` and in each display currency; the
  root's spent equal with and without the overlay, the policy and the
  member links (spec 338 EARS-368); the runway's committed and burn terms, the exact
  `Σ ÷ N` against a rounded one, a withheld committed sum, «лимит занят
  одобренными заявками» and the rest of EARS-734's cases; a non-root node's
  breakdown with no exchange-result line (EARS-735); the platform split
  summing exactly to the platform's spend in every display currency, dated
  by its operation, and leaving every node's spent and burn unchanged
  (EARS-739/740);
  the `node` URL fallback (EARS-730);

- §J: each state with both sides of every threshold — pace at zero, runway at
  three and at six months, the loss shrinking once, twice and with fewer than
  three months; the date's parts of a month and its clipping; the projection
  ending on −limit + cumulative income with approved requests; every case of
  EARS-746, a converted amount that contradicts its words included
  (EARS-742…746);

- months and lines summing exactly to spent in `B` (EARS-702, EARS-710,
  EARS-716, EARS-718); a refund's reversal moving its month (EARS-714);
- **a ledger with income > 0**: runway divides by gross burn and is
  unchanged by income, net burn is lower than gross, the waterline's final
  point is income − spent, and the −limit note of EARS-713 appears
  (EARS-707, EARS-710, EARS-712, EARS-713);
- the complete-month rule at a mid-month `starts_on` (its first month marked
  incomplete), N = 0…3, and every case of EARS-734 in its stated order,
  including overlapping ones (EARS-707, EARS-711, EARS-712);
- the empty window and the empty-ledger prefill (EARS-705, EARS-724);
- withholding propagation from a foreign-currency contribution — the
  cumulative-contributed series included — and from a currency with no Bank of
  Russia rate (EARS-720; real data may hold neither);
- provisional marks appearing on every derived figure and clearing across a
  reimbursement (EARS-719);
- **every figure follows the switch** (EARS-713, EARS-722): with `currency`
  set to $ and to €, spent, contributed and income are sums of converted
  items. They equal the months' sum and every grouping's total, and the
  waterline's final points equal them. The limit, remaining, owed to members
  and cash at cost are their `B` figures converted once at the latest Bank of
  Russia rate under EARS-558's rule, each labelled. Remaining is
  convert(remaining in `B`), never converted limit − converted spent, and a
  repaid rouble member debt is zero in every currency. The share used,
  runway, EARS-734's case and the glass's state equal their `B` readings
  byte for byte. The limit ≠ spent + remaining line and the equation's
  difference line carry the signed differences of EARS-722 item 4, appear
  only when the difference does not round to zero, and disappear when a
  figure they need is withheld. «Paid out» is a sum of converted items (its
  `B` value spent − owed to members), and beside it the spent ≠ «paid out» +
  owed to members line carries the signed difference of EARS-722 item 4 under
  the same show/hide rules; with a `starts_on` later than BBM's first
  operation and an open member debt from before it, neither «paid out» nor
  that line is shown (EARS-708). The provisional part's amount is the sum of
  the open debts' outstanding shares, each converted at its own operation, and its count is the `B` one; on a ledger whose open
  foreign debt is converted at a rate that differs from the latest one, the
  provisional-part-vs-owed line carries the signed difference of item 4,
  either sign included, under the same show/hide rules. With zero income in
  `D`, the waterline's rate note that the −limit crossing need not coincide
  with «лимит исчерпан» is shown, and with income > 0 in `D` it is the only
  note shown (EARS-713).
  The stock figures are withheld when no rate qualifies, and −limit is the
  converted limit. With `B` selected nothing is converted and the «точно»
  rate line shows;
- the actual-rate conversion of the flow figures (EARS-728): an item in `D`
  shows its own amount; a cross-currency payment shows its other recorded
  amount through its own step; a fee in the paid currency and a
  reimbursement's exchange result convert at their own operation's step
  ratio; a multi-step chain (RUB → USDT → THB) resolves along the
  fewest-step path, equal-length paths by their `step_no` sequences, and
  shows in $ through its USDT leg one to one; a holding bought by an earlier conversion is not traced
  and falls back; every expense value, exchange result, income posting and
  contribution posting (equity debits included) is converted once, and
  months, waterline points, lines and drill-down rows sum exactly in `D`, a
  line's share taken of the shown total;
- the fallback (EARS-729): only an item whose own chain misses `D` is
  converted from `B` at the Bank of Russia rate of its date under EARS-558's
  rule (14-day window, never a later rate, USDT/USDC as USD); the item mark,
  «частично по курсу ЦБ» with its sum and «по курсу ЦБ» on the aggregates,
  their propagation into averages and waterline points, the rate line's
  count, the per-date withholding with no 1:1 substitute, past figures
  unmoved by a newer rate; plus the URL fallbacks for `currency` and
  `period` and the disabled reason (EARS-715, EARS-721, EARS-722); the
  stale-rate notice (EARS-703);
- the route importing no table and computing no figure (EARS-702,
  `pnpm boundaries`).

## Out of scope

- The chart and KPI element class and the screen's visual language — #585.
- The build and the live-stand acceptance — #586; the §D read model — #593.
- A project filter over the whole screen (the per-project numbers are the
  project grouping and its drill-down); per-project budgets (EARS-338 v1).
  _(Amended 2026-12-09 by §I (#701): both are now in scope — the project
  selector (EARS-730) and budgets on any node (spec 338 EARS-351).)_
- Scenarios and what-if planning — F5 (#342). The end of the limit, the two
  targets and the three-month line of §J only extend the present pace.
  _(Amended 2026-12-15 (#704): the forecast end date was out of scope before.)_
- The register, P&L, cash-flow, unit-cost and break-even reports — F3 (#340).
- A limit-history screen; export (340-product open question 4); accrual
  recognition (decision 14).

## Open questions

1. **Which rate converts the ₽/$/€ switch — answered (owner, 2026-11-25).**
   The actual rate: what was really paid, what the account actually lost —
   the «Факт» of decision 41 (spec 339 §J). Each flow item is converted by
   its own operation's recorded amounts (EARS-728); the Bank of Russia rate
   serves only where an item's own operation recorded nothing in the chosen
   currency, and every figure it enters is labelled (EARS-729).
2. **Does the budget block follow the switch — answered (owner,
   2026-11-25).** Yes: the switch converts every figure on the dashboard,
   the limit, spent, remaining, contributed and cash included, as in the
   owner's own budgeting app; the charts keep their shape and change only
   their units (EARS-722).
