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
- **Amends, once approved:** spec 736 EARS-905, 908, 909, 916, 918, 922, 925, 926,
  932, 945 and 965.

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
income on top, expenses under it, the result last; months as columns; one project
as a filter. Not taken: gross profit, EBITDA, operating profit, depreciation, taxes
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
| the dashboard shows months of the total, or articles of one period  | one table: articles down, months across                                           |
| income is a figure on the dashboard, no result by month and project | income by article, and the result under every month                               |
| an income has no article and stands under «Доходы»                  | an income names an article of income                                              |
| articles are for expenses only                                      | an article is for expenses or for income, and is offered only where its kind fits |

## Requirements

Ids take the free block 1001–1049.

### A. The report

- **EARS-1001.** The portal shall serve the report at `/p/finance/reports/pnl`, in
  the finance navigation as «Прибыль и убытки» after «Операции», readable by every
  signed-in member with no finance role, across the full width of the window.
- **EARS-1002.** The report shall be one table with a column for every calendar
  month of the period, oldest first, and a last column «Итого». A month is the month
  of the operation's day of money, as of today in Moscow.
- **EARS-1003.** The rows shall be, in this order:
  1. **«Доходы»** and under it each article of income;
  2. **«Расходы»** and under it each article of expense, by group and in the order
     of the article tree WHERE groups exist (spec 736 EARS-965, #738), then «Без
     статьи», which holds the fees without an article too;
  3. **«Курсовой результат»**, a gain positive and a loss negative;
  4. **«Результат»**.
- **EARS-1004.** In every column «Результат» shall be «Доходы» minus «Расходы» plus
  «Курсовой результат»; «Доходы» and «Расходы» shall be the sums of their rows, and
  «Итого» the sum of the months. These hold exactly in the smallest unit of the
  currency shown, in every currency, because every figure is a sum of operations
  converted one by one.
- **EARS-1005.** An expense, an income and an exchange result shall be worth in the
  report what they are worth on the dashboard (spec 338 EARS-340…343) and stand in
  the month of their own operation. Both rows of a fully reversed pair and every
  operation dated ahead are left out, as there.
- **EARS-1006.** For a whole month inside the window of the live budget, all projects,
  the report's «Расходы» minus its «Курсовой результат» shall equal the dashboard's
  spend of that month, its «Доходы» the dashboard's income of that month, and each row
  of expense the dashboard's line by article for the same days. _(The dashboard counts
  an exchange loss into the spend, so a gain here is the same number with the other
  sign. In the month the budget starts the dashboard begins on its day and the report
  on the first.)_
- **EARS-1007.** The report shall cover the whole ledger, also the days before the
  budget began.
- **EARS-1008.** Contributions, transfers, exchanges, reimbursements of members,
  loans and returns of them shall add nothing but their fee and exchange result, and
  the page shall say which of them it leaves out.
- **EARS-1009.** The report shall offer one choice of project: «Весь BBM», which is
  the default, or any one project, the fund's own among them, by the rule of spec 736
  EARS-905. WHILE a project is chosen, the row «Курсовой результат» shall not be
  shown, «Результат» shall be without it, and the page shall say that the exchange
  result belongs to no project.
- **EARS-1010.** The report shall offer the periods «Последние 12 месяцев», which is
  the default, «Этот год», «Прошлый год» and «С начала учёта». No period shall have a
  column for a month after the current one or before the first operation of the ledger.
  The current month shall be marked as not finished. _(The default is the lead's: «Этот
  год» shows one column in January.)_
- **EARS-1011.** The report shall offer the currency switch of spec 584 EARS-721 with
  its conversion and its marks, roubles by default.
- **EARS-1012.** Period, project and currency shall live in the address as `period`,
  `project` and `currency`, so that a reload or a copied link gives the same table.
  An unknown period or currency shall fall back to its default; an unknown project
  shall be named as not found, and no wider table shown in its place.
- **EARS-1013.** WHEN a member opens a figure that is not zero, the register shall
  open on exactly the operations the figure is made of, with what each adds to it, in
  the same currency, and the column shall sum to the figure, its sign included. Spec 736
  EARS-909 gets four figures for it:

  | Figure of the report                | `figure`          | What a row shows                                                                                              |
  | ----------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------- |
  | an article, or the sum, of expenses | `report-expenses` | the operation's expense value that falls in that row                                                          |
  | an article, or the sum, of income   | `report-income`   | the operation's income                                                                                        |
  | «Курсовой результат»                | `report-fx`       | the operation's exchange result, a gain positive                                                              |
  | «Результат»                         | `report-result`   | income minus expense plus exchange result; WHILE a project is chosen, without the exchange result (EARS-1009) |

  They differ from the dashboard's figures in three ways: they are not clipped to the
  budget's start and need no live budget (EARS-1007), a gain is positive, and the
  filters by article and by project hold for income as they do for expenses. «Без
  статьи» of expenses and of income both open with `article=none`, and the figure tells
  them apart.

- **EARS-1014.** IF a figure sums a value the dashboard does not know (spec 584
  EARS-720), THEN the cell shall show «—» with the reason, and so shall every figure
  made of it; a partial sum shall never be shown. A figure with a provisional value
  in it shall carry «предварительно» (EARS-719). _(Income received in a foreign currency
  has no known rouble value, spec 338 EARS-340 item 3: in roubles its month, that row's
  total and the result are «—»; in its own currency it is shown. Whether such income
  takes the Bank of Russia rate of its day is a change of the dashboard's rule and not of
  this report: «Out of scope».)_
- **EARS-1015.** An article without a single operation in the period shall have no
  row. A month without operations shall keep its column and show zeros. Income shall
  be shown at zero too, with the words that no income is recorded in the period.
- **EARS-1016.** Under the table the report shall name what is owed and not yet an
  expense in it: the requests approved and not paid, as of today, by the calculation
  of spec 584 EARS-733, for the chosen project, leading to the requests. It shall
  stand apart from the table and be in none of its figures.
- **EARS-1017.** The page shall say what it covers: the period, the project, the day
  it is computed for, that it counts on the day of the money, and that the value of
  foreign money is what it cost BBM.
- **EARS-1018.** The report shall have its own states: loading, an empty ledger, a
  period without operations, and a calculation that failed. In the last one it shall
  show the reason and no figures.
- **EARS-1019.** The figures shall come from the run the register keeps (spec 736
  EARS-913); the page shall not replay the ledger by itself and shall store nothing.

### B. Articles of income

- **EARS-1020.** An article shall be **for expenses** or **for income**, chosen when
  it is created and never changed. Every article that exists today is for expenses.
- **EARS-1021.** The first articles of income shall be «Рекламное взаимодействие»,
  «Вебинары и мероприятия» and «Прочие доходы». They are ordinary rows of the
  directory: a holder of the right to edit directories may rename them, add to them
  and archive them.
- **EARS-1022.** An article of income shall be offered only where an income is
  recorded, filtered or reported. It shall never be offered for a purpose, in a
  request, or as a line of a budget, and the module shall refuse it there however it
  is reached; an article for expenses on an income likewise.
- **EARS-1023.** The form of an income shall ask for the article in a field of its
  own, «Статья», and not through a purpose. The field is required, and the module
  shall refuse a new income without an article whatever its source is. WHEN the payer is
  chosen, the article of the last income from the same payer may be filled in by the
  rule of spec 736 EARS-932. _(This replaces EARS-926 of spec 736.)_
- **EARS-1024.** «Исправить» shall let the article of an income be changed, and give
  one to an income that has none. Totals, the month, the account and the exchange
  result of the operation shall stay as they were. The reason is required, as for
  every correction.
- **EARS-1025.** An income that waits to be posted without an article shall not be
  posted until it is refused and entered again with one; the list «Ждут проведения»
  shall say so. _(Production has none today, 2027-01-01.)_
- **EARS-1026.** In the register the articles of income shall stand under «Доходы» in
  the tree and in the grouping, each of them a filter of its own; «Доходы» itself
  keeps meaning every income. An income without an article shall stand under «Доходы»
  as «Без статьи», in the register and in the report alike.
- **EARS-1027.** The fee of an income shall stay an expense without an article, as
  today; it shall never reduce the income.

## Data model (lead-level engineering decisions)

One expand-only migration:

- `finance_category.kind`, `expense` or `income`, default `expense`, guarded against a
  change;
- `finance_intake_item.category_id` for an income. That no other kind carries one is a
  check; that the article is for income is held by a composite foreign key on the
  article and its kind, because a check cannot read another table. The guard that keeps
  a posted item immutable compares the whole row (migration 0027), so it covers the
  column as it stands;
- the three rows of EARS-1021, added only where no article of income exists.

The posting of an income takes the article into `finance_posting.category_id`, which
exists and is empty for income today; the correction carries it over like the article of
an expense. The value of an income in the kept run names only its operation today; it
has to name its posting as well, as the value of an expense does, or the register cannot
filter income by article and project (EARS-1013).

`allocable` has no meaning for an article of income: it is stored as false and not
shown. #738 changes the same table (groups and parents); the two migrations go one
after the other, and a group holds articles of one kind.

## CRUD check (task-cycle stage 1a)

|        | Article of income                             | The article of a recorded income | The report        |
| ------ | --------------------------------------------- | -------------------------------- | ----------------- |
| Create | in the directory of articles                  | on entry, required               | nothing to create |
| Read   | directory, register, report                   | card and register                | every member      |
| Update | rename                                        | «Исправить» with a reason        | nothing to change |
| Delete | archive; no deletion, past operations keep it | «Сторнировать» the operation     | —                 |

## Acceptance scenarios

On the live stand, with the data of `operations-register-stand.ts` and incomes of two
articles added to it.

1. **The table.** Open «Прибыль и убытки». Twelve months stand side by side, income
   on top, expenses by article, the result at the bottom; the last month is marked as
   not finished. _(EARS-1001…1003, 1010, 1017)_
2. **It adds up.** In any month income minus expenses plus the exchange result is the
   result; the months add up to «Итого». Switch to dollars: it still holds.
   _(EARS-1004, 1011)_
3. **It agrees with the dashboard.** Compare one month with the budget page: the same
   spend, the same income, the same articles. _(EARS-1005, 1006)_
4. **From a figure to operations.** Press a figure of one article in one month. The
   register opens on those operations, and their column sums to the figure. Press
   «Результат». The same. _(EARS-1013)_
5. **One project.** Choose a project: only its operations are in the table, and the
   page says why the exchange result is not. Copy the address into another window:
   the same table. _(EARS-1009, 1012)_
6. **An income with an article.** Enter an income: the form asks for the article and
   does not let it go without one. It appears in its row and month. Change the article
   with «Исправить»: it moves to the other row, and no total changes.
   _(EARS-1021…1024, 1026)_
7. **Kinds do not mix.** In an expense, in a request and in a draft of a budget no
   article of income is offered. _(EARS-1022)_
8. **What is not known.** A month with an income whose rouble value is unknown shows
   «—» and says why; so do its result and «Итого». _(EARS-1014)_
9. **What is owed.** The line under the table names the approved and unpaid requests
   and leads to them; the table does not change when one is approved. _(EARS-1016)_
10. **Nothing there.** A project without operations says so and shows no empty table.
    _(EARS-1015, 1018)_

## Required proof

- Integration tier, on random ledgers with every kind of operation, several
  currencies, reversals, members' debts and days before the budget: EARS-1004, 1006
  and 1013 hold exactly in every display currency, against the dashboard and the
  register themselves and not against a second copy of the formula.
- The review of this spec is independent and comes before the owner's go, because the
  report is a calculation of money (task-cycle stage 1a).

## Order of the builds

1. Articles of income: the migration, the directory, entry, correction, the register
   (EARS-1020…1027).
2. The report (EARS-1001…1019). It can be started only after the owner's pick of its
   screen.

## Design gate (stage 1b)

The screen is new and gets options before code. The pick is vendored in
`design-source/finance/` and named here.

## Out of scope

- Cash flow, unit cost, break-even price, capitalization: later slices of #340.
- Accrual: income earned and not paid, an advance spread over months. Decision 14
  leaves it for later; an advance counts on the day it came (EARS-1017 says so).
- Plan beside fact, the split of costs into direct and overhead, margins in percent,
  export to a file.
- Shares of one expense in several projects (#708): the report follows the dashboard
  when it lands.
- A rouble value for income received in a foreign currency (EARS-1014): a question to
  spec 338 EARS-340, raised when such income is expected.
- Income by client as an article: the payer is a filter of the register.
