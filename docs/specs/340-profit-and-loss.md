---
status: Draft
issue: 340
updated: 2027-01-01
---

# Profit and loss, and articles of income — spec (issue #340)

- **Issue:** #340, screen 7 of the finance workspace (#735). This spec covers its
  first slice: the profit-and-loss report and the articles of income it needs.
  Cash flow, unit cost, break-even and capitalization stay in #340 and get specs
  of their own («Out of scope»).
- **Owner's go: not given yet.** What the owner has said: the order, entry of
  operations, then P&L, then BBMka, then reconciliation (chat, 2026-12-30,
  recorded on #389); «Го» to starting this task (chat, 2026-12-31); articles of
  income come with it (2026-12-14, spec 736 EARS-926).
- **Product source:** `docs/product/finance/340-product.md` US-2, US-3, US-10,
  US-12, US-14…US-18.
- **Amends, once approved:** clauses of specs 338, 339, 736 and 746, listed with what
  changes in each in «What changes in approved specs».

## Why

The budget dashboard answers «how much is spent and where it went» for one period
at a time. Nobody can see the months side by side by article, and nobody can see a
result: what came in, what went out, what is left of it. The report is one table
that says both, for the whole of BBM or for one project. Income has no articles
today, so in a report it would be one unnamed line.

## Prior decisions

- **ADR-002 §Decision** — the calculation lives in `src/lib/finance/` behind its
  public API, the page is a route over it.
- **ADR-003 §1** — the page is under `portal.bbm.academy/p/*`.
- **ADR-004 §3, §6** — the one change of a table goes through the platform
  migration pipeline and keeps its audit columns.
- **Spec 338 §D** owns what an operation is worth: the cost-basis replay
  (EARS-340), what counts as an expense (EARS-341), income (EARS-343), the project
  of an expense and the exchange result that belongs to none (EARS-345). The report
  values nothing by a rule of its own.
- **Spec 584** owns the currency switch (EARS-721), its conversion (EARS-722, 728,
  729), and the marks «предварительно» and «—» (EARS-719, 720).
- **Spec 736 §A** owns the register every figure opens (EARS-909, 910).
- **Owner decisions on #115:** 13 (roubles by default, another currency by choice),
  14 (obligations are shown, plan is never mixed with fact, accrual against cash is
  decided later from practice), 18 (each operation at its own recorded rate), 32
  (reading is open to every signed-in member), 34 (who edits directories).

**Primitives reused, none added:**

| Concern                                      | What covers it                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------ |
| who changed an article                       | the audit journal and audit columns (spec 201)                                             |
| who may read, who may edit an article        | the workspace gate; `platform-admin` or `finance-entry` (decision 34)                      |
| the value of each operation in each currency | the run kept for the register (`src/lib/finance/register/valuation.ts`, spec 736 EARS-913) |
| what is behind a figure                      | the register's figure mode (spec 736 EARS-909)                                             |

**Donor & benchmark pass:** Xero's profit and loss and the management P&L as Russian
banks and services describe it (Sber, T-Bank, Bitrix24; read 2027-01-01). Taken:
income and expenses by article with one result; months as columns; one project as a
filter. The result stands first and not last, because the page answers «which months
were a gain» before «why». Not taken: gross profit, EBITDA, operating profit, depreciation, taxes
and interest as steps of their own. They need a split of costs into direct and
overhead, fixed assets and a tax ledger, and BBM keeps none of them; empty steps
would say something untrue. Most sources build the report on accrual; this one is on
the day of the money, because decision 14 leaves accrual for later, and the page
says so.

**Articles of income: where they come from.** Searched in the knowledge base, the
meetings, the repositories and the team chat, 2027-01-01, recorded with sources on
#340. Production holds no income yet, so nothing has to be given an article
afterwards.

## Current behavior → replacement delta

| Today                                                               | After this slice                                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| the dashboard shows months of the total, or articles of one period  | one table: articles down, months across, the result of every month on top         |
| income is a figure on the dashboard, no result by month and project | income by article, and the result of every month                                  |
| an income has no article and stands under «Доходы»                  | an income names an article of income                                              |
| articles are for expenses only                                      | an article is for expenses or for income, and is offered only where its kind fits |

## Requirements

Ids take the free block 1301–1349.

### A. The report

- **EARS-1301.** The portal shall serve the report at `/p/finance/reports/pnl`, in
  the finance navigation as «Прибыль и убытки» after «Операции», readable by every
  signed-in member with no finance role, across the full width of the window.
- **EARS-1302.** The report shall be one table with a column for every calendar
  month of the period, oldest first, and a last column «Итого». A month is the month
  of the operation's day of money, as of today in Moscow.
- **EARS-1303.** The rows shall be, in this order:
  1. **«Результат»**, directly under the bars of EARS-1328;
  2. **«Доходы»** and under it each article of income, then «Без статьи» WHERE an
     income has none (EARS-1326);
  3. **«Расходы»** and under it each article of expense, then «Без статьи», which holds
     the fees without an article too;
  4. **«Курсовой результат»**, a gain positive and a loss negative.

  Articles stand as the dashboard orders the lines of its breakdown, the largest
  «Итого» first and then by name; WHERE groups exist, by group in the order of the
  article tree (spec 736 EARS-965, #738).

- **EARS-1304.** In every column «Результат» shall be «Доходы» minus «Расходы» plus
  «Курсовой результат», the last one only for the whole of BBM (EARS-1309); «Доходы» and
  «Расходы» shall be the sums of their rows, and «Итого» the sum of the months. These
  hold exactly in the smallest unit of the currency shown, in every currency, because
  every figure is a sum of values converted one by one: each expense posting, the fee
  apart, each income and each exchange result (spec 584 EARS-722 item 1, 728, 729).
- **EARS-1305.** An expense, an income and an exchange result shall be worth in the
  report what they are worth on the dashboard (spec 338 EARS-340…343) and stand in
  the month of their own operation. Both rows of a fully reversed pair and every
  operation dated ahead are left out, as there.
- **EARS-1306.** For a whole month inside the window of the live budget, all projects,
  the report's «Расходы» minus its «Курсовой результат» shall equal the dashboard's
  spend of that month, its «Доходы» the dashboard's income of that month, its
  «Результат» the dashboard's net burn of that month with the other sign, and each row
  of expense the dashboard's line by article for the same days. _(The dashboard counts
  an exchange loss into the spend, so a gain here is the same number with the other
  sign. In the month the budget starts the dashboard begins on its day and the report
  on the first.)_
- **EARS-1307.** The report shall cover the whole ledger, also the days before the
  budget began.
- **EARS-1308.** Contributions, transfers, exchanges and reimbursements of members
  shall add nothing but their fee and exchange result, and the page shall say which of
  them it leaves out.
- **EARS-1309.** The report shall offer one choice of project: «Весь BBM», which is
  the default, or any one project, the fund's own among them, by the rule of spec 736
  EARS-905. WHILE a project is chosen, the row «Курсовой результат» shall not be
  shown, «Результат» shall be without it, and the page shall say that the exchange
  result belongs to no project. A project's «Расходы» shall equal the dashboard's line
  by project for the same days (spec 338 EARS-345); for every row of income and expense
  the projects together shall equal «Весь BBM»; and the projects' results together with
  «Курсовой результат» shall equal the result of «Весь BBM».
- **EARS-1310.** The report shall offer the periods «Последние 12 месяцев», the current
  month and the eleven before it, which is the default; «Этот год»; «Прошлый год»; and
  «С начала учёта». No period shall have a column for a month after the current one or
  before the first operation of the ledger, and «Прошлый год» shall not be offered WHILE
  the ledger has no operation in it or before it. The current month shall be marked as not
  finished. _(The default is the lead's: «Этот год» shows one column in January.)_
- **EARS-1311.** The report shall offer the currency switch of spec 584 EARS-721 with
  its conversion and its marks, roubles by default.
- **EARS-1312.** Period, project and currency shall live in the address as `period`,
  `project` and `currency`, so that a reload or a copied link gives the same table.
  An unknown period or currency shall fall back to its default; an unknown project
  shall be named as not found, and no wider table shown in its place.
- **EARS-1313.** WHEN a member opens a figure made of at least one operation, «—» and a
  sum of zero included, the register shall open on exactly the operations the figure is
  made of, with what each adds to it, in the same currency, and the column shall sum to
  the figure, its sign included. Spec 736 EARS-909 gets four figures for it:

  | Figure of the report                | `figure`          | What a row shows                                                                                              |
  | ----------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------- |
  | an article, or the sum, of expenses | `report-expenses` | the operation's expense value that falls in that row                                                          |
  | an article, or the sum, of income   | `report-income`   | the operation's income                                                                                        |
  | «Курсовой результат»                | `report-fx`       | the operation's exchange result, a gain positive                                                              |
  | «Результат»                         | `report-result`   | income minus expense plus exchange result; WHILE a project is chosen, without the exchange result (EARS-1309) |

  They differ from the dashboard's figures in three ways: they are not clipped to the
  budget's start and need no live budget (EARS-1307), a gain is positive, and the
  filters by article and by project hold for income as they do for expenses. «Без
  статьи» opens with `article=none` for expenses and with `article=income-none` for
  income (EARS-1326).

- **EARS-1314.** IF a figure sums a value the dashboard does not know (spec 584
  EARS-720), THEN the cell shall show «—» with the reason, and so shall every figure
  made of it; a partial sum shall never be shown. WHILE the ledger holds a posting the
  calculation does not model, every cell of the table shall be «—», zeros included, in
  every currency, as the dashboard and the register withhold every sum then (EARS-720,
  spec 736 EARS-920). A figure with a provisional value in it shall carry
  «предварительно» (EARS-719). _(Income received in a foreign currency has no known
  rouble value. In roubles its month is «—», and so is every later expense paid from that
  currency and the result of selling it, until BBM holds none of it (spec 338 EARS-340
  item 7): ten dollars of income can hide the results of several months. A contribution
  in a foreign currency does the same to what is paid from it later. This is the rule of
  the dashboard, and the report only makes it visible: «Out of scope».)_
- **EARS-1315.** An article without a single counted operation in the period, for the
  chosen project, shall have no row. A month without operations shall keep its column and
  show zeros. Income shall be shown at zero too, with the words that no income is recorded
  in the period.
- **EARS-1316.** Under the table the report shall name what is approved and not yet an
  expense in it: the sum and the number of the expenses approved and not posted, as of
  now. For the whole of BBM they are the items of «одобрено к оплате» of spec 584
  EARS-733 item 4: requests, one that somebody has paid and nobody has posted included,
  and direct expenses that wait for a document (spec 736 EARS-925); for a project, the
  same by the reading of spec 746 EARS-1012. The line shall lead to the requests page;
  WHERE direct expenses are among them, it shall say how many, and lead a holder of a
  finance role to «Ждут проведения». In another currency the sum is converted at the
  latest rate, as there. The line shall stand apart from the table and be in none of its
  figures.
- **EARS-1317.** The page shall say what it covers and how it counts: the period, the
  project, and the moment it is computed for; that it counts on the day of the money;
  that a reversal, a vendor's refund included, takes the operation out of its own month
  and is not shown in the month the money came back, so a past month can change (spec 338
  EARS-341, spec 584 EARS-714); and, in roubles, that foreign money is worth what it cost
  BBM, and a member's payment not yet repaid its Bank of Russia rate; in another
  currency, the rates by which the dashboard converts.
- **EARS-1318.** The report shall have its own states: loading, an empty ledger, a
  period without operations, and a calculation that failed. In the last one it shall
  show the reason and no figures.
- **EARS-1319.** The figures of the table shall come from the run the register keeps
  (spec 736 EARS-913); the page shall not replay the ledger by itself and shall store
  nothing. The line of EARS-1316 shall be read from the requests each time the page is
  opened and never kept with the run, which does not notice a request that is not posted.
- **EARS-1328.** The report shall show its figures by size as well as in digits:
  1. over every month two bars on one scale, its «Доходы» and its «Расходы»;
  2. in the row of an article, a soft fill **inside the cell**, behind the amount and from
     its left edge, as data bars of a spreadsheet do. Its length is the share of the amount
     in the largest month of any article of the same kind, income or expense; in «Итого»,
     in the largest «Итого» of that kind.

  The fill shall change neither the height of a row nor the place of a number, and the
  amount shall stay readable on it in both themes. Income and expense keep the colours of
  the bars over the months and are named by words, not by colour alone. A figure that is
  zero or «—» has no bar and no fill. _(The fill: owner, 2027-01-01, who turned down bars
  that stood over the amounts and made the rows taller. One scale for all articles of a
  kind is the lead's: on a scale of its own 490 ₽ would fill a cell as 620 000 ₽ does.)_

- **EARS-1329.** Amounts shall be written with kopecks (cents) when there are any, as in
  an opened line of the dashboard's breakdown, so that the rows add up on the screen as they do in the
  calculation.

### B. Articles of income

- **EARS-1320.** An article shall be **for expenses** or **for income**, chosen when
  it is created and never changed. Every article that exists today is for expenses. A
  group of articles (spec 736 EARS-965, #738) shall hold articles of one kind.
- **EARS-1321.** The first articles of income shall be «Рекламное взаимодействие»,
  «Вебинары и мероприятия» and «Прочие доходы». They are ordinary rows of the
  directory, created in it on the day of the release: no migration, and nothing that runs
  on production by itself, inserts an article (spec 338 EARS-307 stands). A holder of the right to edit
  directories may rename them, add to them and archive them. WHILE no article of income
  exists, the form of an income shall say so and lead to the directory.
- **EARS-1322.** An income shall be offered articles of income only; a purpose and a
  budget, and through them an expense and a request, articles for expenses only. The
  register and the report show both, each under its own line. The module
  shall refuse the wrong kind at every place that takes an article, however it is
  reached: a purpose on creation and on change, a line of a budget or of its draft, an
  intake item of an income, and the writer of postings, whoever calls it. An operation
  that records an income shall be refused with a purpose.
- **EARS-1323.** The form of an income shall ask for the article in a field of its
  own, «Статья», and not through a purpose; an income entered by hand shall be refused
  without one when it is filed. From any other source an income may be filed without an
  article, as an expense may be filed without a purpose, and shall not be posted until
  it has one. WHEN the payer is chosen, the article of the last income from the same
  payer may be filled in by the rule of spec 736 EARS-932. _(This replaces EARS-926 of
  spec 736.)_
- **EARS-1324.** «Исправить» shall let the article of an income be changed, and give
  one to an income that has none. Totals, the month, the account and the exchange
  result of the operation shall stay as they were. The reason is required, as for
  every correction.
- **EARS-1325.** An income that waits without an article, or with one archived since,
  shall not be posted, and the list «Ждут проведения» shall name the article as what it
  waits for. An income entered in the form is refused and entered again; the form takes
  no source link, so nothing stops that. _(Production has none waiting, 2027-01-01, and no source
  but the form files incomes there. The first source that does brings a way to give a
  waiting income its article: «Out of scope».)_
- **EARS-1326.** In the article panel of the register the articles of income shall
  stand under «Доходы», followed by «Доходы без статьи» WHERE there are such incomes.
  Each is a filter: an article by its id, `income-none` for an income without one, and
  `income`, as today, for every income; `none` keeps meaning expenses only. No sum
  stands beside any of them, as none stands beside «Доходы» today. Grouped by article,
  these lines are the groups and stand in the place of «Доходы»; there is no group for
  all incomes, so that no income is counted twice and the subtotals still add up to the
  totals (spec 736 EARS-917).
- **EARS-1327.** The fee of an income shall stay an expense without an article, as
  today; it shall never reduce the income.

## What changes in approved specs

Each clause is amended in its own spec by the build that carries the change out.

| Clause                                                                      | What changes                                                                                                                                                                                           | Build |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----- |
| 338 EARS-306                                                                | the list that makes an article mandatory for a purpose is the list of articles **for expenses**, and only such an article is linked to one                                                             | 1     |
| 338 EARS-308                                                                | an article named by a waiting income counts as used                                                                                                                                                    | 1     |
| 338, data model and CRUD row of `finance_category`                          | the kind of an article                                                                                                                                                                                 | 1     |
| 339 EARS-524, data model of the item                                        | the article of an income is one of the fields whose edit returns an `approved` item to `submitted`                                                                                                     | 1     |
| 736 EARS-905, 916, 917                                                      | the articles of income and «Доходы без статьи» under «Доходы»; as groups they stand in its place (EARS-1326)                                                                                           | 1     |
| 736 EARS-908                                                                | `article` takes `income-none` (build 1); `figure` takes the figures of the report (build 2)                                                                                                            | 1, 2  |
| 736 EARS-902, 911                                                           | the row and the card of an income show its article, which it has without a purpose                                                                                                                     | 1     |
| 736 EARS-909                                                                | the figures of the report (EARS-1313). «No other figure is a link» stays true of the dashboard: its net burn is no link, while the report's «Результат» is, because each operation has one value in it | 2     |
| 736 EARS-918                                                                | no sum beside an article of income                                                                                                                                                                     | 1     |
| 736 EARS-922, 926, 932                                                      | the form of an income asks for the article and may fill it from the last income of the payer; 926 is replaced by EARS-1323 and 1326                                                                    | 1     |
| 736 EARS-925                                                                | a missing article is one of the things an operation waits for                                                                                                                                          | 1     |
| 736 EARS-945, 946                                                           | the article of an income may be changed, and is copied from the posting when it is not                                                                                                                 | 1     |
| 736 EARS-965                                                                | a group holds articles of one kind (EARS-1320)                                                                                                                                                         | #738  |
| 736, CRUD row «articles and groups» and «Income before #340 has no article» | the kind of an article; the second no longer describes the module                                                                                                                                      | 1     |
| 736, acceptance scenarios 6 and 16                                          | an income stands under its article, and the form asks for one                                                                                                                                          | 1     |
| 746 EARS-1008                                                               | a line of a budget names an article for expenses                                                                                                                                                       | 1     |

## Data model (lead-level engineering decisions)

One expand-only migration, without a row of data:

- `finance_category.kind`, `expense` or `income`, default `expense`, guarded against a
  change, with a unique constraint on (`id`, `kind`);
- `finance_intake_item.category_id`, empty for every kind but `income` by a check. That
  the article is for income is held by a composite foreign key from (`category_id`,
  `kind`) of the item to (`id`, `kind`) of the article, because a check cannot read
  another table;
- the guard of posted items, `finance_intake_document_retained()` of migration 0027, is
  replaced: it names the fields a correction may change, so a new column is closed until
  it is added. `category_id` is added for a correction of an income and for nothing else;
- the audit triggers of both tables list their columns by name and are created again with
  the new ones.

The posting of an income takes the article into `finance_posting.category_id`, which
exists and has been empty for every income in production; the correction reads it from
the posting and carries it over like the article of an expense. The ledger has no
constraint on the kind, so the writer of postings refuses it (EARS-1322). The value of an
income in the kept run names only its operation today; build 2 makes it name its posting
as well, as the value of an expense does, or the register cannot filter income by article
and project (EARS-1313).

`allocable` has no meaning for an article of income: it is stored as false and not
shown. #738 changes the same table (groups and parents); the two migrations go one
after the other.

**Release and rollback.** The previous release runs on the new schema. It does not know
the kind: it would offer an article of income for a purpose or a budget, and its
«Исправить» would drop the article of an income. So the three articles are created after
the release is accepted, and after a rollback they are archived until it is repeated.

## CRUD check (task-cycle stage 1a)

|        | Article of income                                                 | The article of a recorded income | The report        |
| ------ | ----------------------------------------------------------------- | -------------------------------- | ----------------- |
| Create | in the directory of articles                                      | on entry, required               | nothing to create |
| Read   | directory, register, report                                       | card and register                | every member      |
| Update | rename; the kind never changes                                    | «Исправить» with a reason        | nothing to change |
| Delete | while nothing uses it; otherwise archive, past operations keep it | «Сторнировать» the operation     | —                 |

## Acceptance scenarios

On the live stand, with the data of `operations-register-stand.ts`. Added to it: incomes
of two articles in roubles, and, in a month after the income in euros it already holds, an
expense paid from those euros.

1. **The table.** Open «Прибыль и убытки». Every month since the first operation
   has its column, twelve at most, two bars over each, the result under them, then income
   and expenses by article with a fill behind every amount; the last month is marked as not finished. _(EARS-1301…1303, 1310, 1317, 1328)_
2. **It adds up.** Choose a project without income in euros. In any month income minus
   expenses is the result, and the months add up to «Итого». Switch to dollars: it still
   holds, to the cent. For «Весь BBM», in a month without «—», the exchange result is
   added. _(EARS-1304, 1309, 1311, 1329)_
3. **It agrees with the dashboard.** Compare a past month with the chart of the budget
   page: the same spend and the same income. Compare the articles of the current month
   with the breakdown for «Этот месяц»: the same lines, which the dashboard rounds to whole
   units until a line is opened. _(EARS-1305, 1306; the dashboard
   shows no articles of a past month)_
4. **From a figure to operations.** Press a figure of one article in one month. The
   register opens on those operations, and their column sums to the figure. Press
   «Результат». The same. _(EARS-1313)_
5. **One project.** Choose a project: only its operations are in the table, and the
   page says why the exchange result is not. Copy the address into another window:
   the same table. _(EARS-1309, 1312)_
6. **An income with an article.** Enter an income: the form asks for the article and
   does not let it go without one. It appears in its row and month. Change the article
   with «Исправить»: it moves to the other row, and no total changes.
   _(EARS-1321…1324, 1326)_
7. **Kinds do not mix.** In the directory, the form of a purpose offers no article of
   income; neither does a draft of a budget. The form of an income offers no article for
   expenses. _(EARS-1322)_
8. **What is not known.** A month with an income whose rouble value is unknown shows
   «—» and says why, and so does a later month with an expense paid from that money; so do
   their results and «Итого». _(EARS-1314)_
9. **What is owed.** The line under the table names the expenses approved and not posted,
   the same sum as «одобрено к оплате» on the budget page, and leads to them; a direct
   expense that waits for a document is counted apart. The table does not change when a
   request is approved, and the line does. _(EARS-1316, 1319)_
10. **Nothing there.** A project without operations says so and shows no empty table.
    _(EARS-1315, 1318)_

## Required proof

- Integration tier, on random ledgers with every kind of operation, several
  currencies, several projects, reversals, members' debts and days before the budget:
  EARS-1304, 1306, 1309 and 1313 hold exactly in every display currency, against the
  dashboard and the register themselves and not against a second copy of the formula.
- On a ledger with a posting the calculation does not model, no cell shows a number, a
  zero included (EARS-1314).
- On a real database, for the articles of income: «Исправить» changes the article of a
  posted income through the guard of posted items, with every total equal before and
  after (EARS-1324); and the wrong kind is refused at each place EARS-1322 names.
- The review of this spec is independent and comes before the owner's go, because the
  report is a calculation of money (task-cycle stage 1a).

## Order of the builds

1. Articles of income: the migration, the directory, entry, correction, the register
   (EARS-1320…1327). In the same build the seeds of the dev and acceptance stands create an
   article of income through the module, and the incomes they record name it in the place
   of a purpose and a product: an income with a purpose is refused from then on, and
   `pnpm dev:seed` runs for every new worktree. What EARS-1326 and scenario 6 say of the
   report is proved in build 2.
2. The report (EARS-1301…1319, 1328, 1329), after the owner's go on its screen and its
   vendoring.

## Design gate (stage 1b)

The screen is new. The owner picked option B on 2027-01-01, the months first, with bars and
the result over the articles, and asked for the size of the amounts to be seen in the rows
of the articles, as data bars of a spreadsheet show it. The screen as drawn now:
https://claude.ai/artifact/LzjrYCxoUPPzSUdkszbZm4 (private to the owner, invented data).
After the go it is vendored in `design-source/finance/` with the states it does not show
yet: an empty period, a failed calculation, a value that is not known, «предварительно»,
and amounts with kopecks, for which the columns of a narrow window have to be wider.

## Out of scope

- Cash flow, unit cost, break-even price, capitalization: later slices of #340.
- Accrual: income earned and not paid, an advance spread over months. Decision 14
  leaves it for later; an advance counts on the day it came (EARS-1317 says so).
- Plan beside fact, the split of costs into direct and overhead, margins in percent,
  export to a file.
- What approved clauses will change in every reading, this one included, when they are
  built: a project with its descendants (spec 338 EARS-348, #705), «Команда» and
  «Подрядчики» in the place of articles (EARS-355, #707), shares of one expense in
  several projects (#708). The report follows the dashboard.
- A rouble value for income and contributions received in a foreign currency
  (EARS-1314): a change of spec 338 EARS-340 for the dashboard, the register and the
  report together, #825. It is due before BBM first receives such money.
- A way to give an article to a waiting income that a source other than the form has
  filed (EARS-1325): it comes with the first such source, probably BBMka (#815).
- Income by client as an article: the payer is a filter of the register.
