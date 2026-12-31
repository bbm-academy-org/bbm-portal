---
status: In dev
issue: 736
updated: 2026-12-31
---

# Finance workspace, wave 1: operations register, entry and correction, directories — spec (issue #736)

- **Issues:** #736 (this spec and its Stage-A pick), under #735 «finance
  workspace». Built by #737 (§A, the register), #389 (§B and §C, entry and
  correction of operations without a request), #738 (§D, directories except
  counterparties) and #384 (§D, the counterparty directory and the purpose
  proposals). Paying, reimbursing, correcting and cancelling what has a request
  is **not specified here**: #742 gets a spec of its own («Boundary» in
  «Requirements», «Removed ids»).
- **Owner's go: given, Anton, 2026-12-14**, in chat, on this spec and the layout
  of the directories together, with the answers to the two questions it carried
  («Decisions taken with the go»); recorded on #736. The eight-screen set and the
  wave order were approved earlier the same day (#735). All three layouts are
  picked («Design gate»).
- **Product source:** `docs/product/finance/340-product.md` US-1, US-12, US-27,
  US-37; `docs/product/finance/339-product.md` US-12, US-16, US-25, US-29,
  US-30; `docs/product/finance/338-product.md` US-28, US-29.
- **Amends, in force since 2026-12-14:** spec 338 (EARS-314, 315, 324, 325, 326,
  328, 330, 332, 340), spec 339 (EARS-504, 505, 510, 516, 524, 527, 532, 543),
  spec 584 (EARS-716, 718). Each of those clauses carries a note pointing here;
  where the two differ, this spec applies, and the code follows with the issue
  that builds it.

## Why

The finance section shows a budget and processes requests, but nobody can see
the list of operations those figures are made of, an operation that is not a
request payment cannot be entered at all, a wrong one cannot be corrected, and
the directories live apart in the admin cabinet. Wave 1 adds the three missing
screens. They share one idea of an operation, an article and an account, so
they get one spec.

## Prior decisions

- **ADR-002 §Decision** — modular monolith: the finance rules live in
  `src/lib/finance/` behind its public API, the screens are routes over it, and
  `pnpm boundaries` stays green.
- **ADR-003 §1, §3** — every screen here is under `portal.bbm.academy/p/*`;
  nothing is served on the CMS host.
- **ADR-004 §3, §6, A1, A2** — tables change only through the platform
  migration pipeline, belong to the finance module, and carry audit columns.
- **Spec 338 §A–§B** — operations and postings are immutable and the only
  correction is a reversal (EARS-313/314); a recorded rate or amount is never
  restated (EARS-319); accounts start at zero (EARS-317). Nothing here weakens
  these.
- **Spec 338 §D–§E, spec 584** — own every budget figure and its valuation. The
  register opens those figures and shows their rouble values; it values
  nothing by a rule of its own.
- **Spec 339 §B–§C, §H–§I, §K** — one intake spine, the status machine, the
  mark-paid and reimbursement acts, the contribution. Entry here is the
  `manual` source of that spine, not a second path.
- **Owner decisions on #115:** 32 (reading is open to every signed-in member),
  33 (two finance roles, no more), 34 (directories are edited by
  `platform-admin` or `finance-entry`), 18 (the recorded rate is the
  operation's own), 37 (marking a request paid needs no document).
- **Owner ruling, 2026-12-01** (recorded on #630, «Implementation scope») — a
  request keeps what was requested, the operation holds what was paid, and a
  difference between them is shown and closed explicitly, never by rewriting the
  request. No clause here changes a request. The two amounts side by side are
  #518/#519's, closing a difference #739's, and the correction of a request's
  payment #742's.

**An operation may exist without a request;** when there is a request, the
operation is linked to it. §B depends on it. This was stated to the owner with
the plan on 2026-12-14 and accepted with the go on this spec; it was not asked as
a question of its own. #630 touches the same ground.

**Platform-primitive cross-check.**

| Concern                                  | Covered by                                                                                  |
| ---------------------------------------- | ------------------------------------------------------------------------------------------- |
| who changed what and when                | the universal edit audit (spec 201, `core.audit_event`); no journal table is added          |
| who may read, enter, post, edit a record | the existing claims and the three finance gates in `src/lib/finance/core/actor.ts`; no role |
| documents                                | the finance document store of spec 339 §D                                                   |
| schema changes                           | the platform migration pipeline, additive only                                              |
| history of an operation                  | the ledger itself: the reversal pair plus the one new link of EARS-942                      |
| whether a correction breaks other facts  | the shipped budget replay and exchange-result arithmetic, run again (EARS-948)              |

**Donor & benchmark pass:** the layout donor is the operations screen of the
owner's own home-accounting application, named by him on 2026-12-11 (a live
application, read for behavior; no data or code is taken). From it: the article
tree beside the table, filters, page and open card in the address, a transfer
as one row, totals per currency, a converted column (its values here are the
budget's, EARS-912). Not inherited: its editing of a recorded operation in
place, which contradicts spec 338 EARS-313. Accounting practice agrees: a posted entry is corrected by a reversing entry and a new one, never by
overwriting. Merging directory records through an alias rather than rewriting
history is the same principle applied to a payee.

## Current behavior → replacement delta

| Today                                                                                                            | After wave 1                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| the overview shows the latest operations; `listRegister` takes a row limit and nothing else                      | `/p/finance/operations`: a list of every operation with filters, sorting, grouping, rouble values, pages and a side card                             |
| a dashboard line lists its operations in its own sheet (spec 584 EARS-718)                                       | the line opens the register on exactly those operations                                                                                              |
| the module records every kind of operation, but only a request payment and a reimbursement have a screen         | one entry form for the other five kinds; requests are paid and members reimbursed where they are today                                               |
| `reverseOperation` exists with no screen, asks for no reason, and leaves the request or entry behind it «posted» | «Исправить» and «Сторнировать» on the operation card, reason required, the source item kept true; not yet for a request's payment or a reimbursement |
| six reference tables under `/p/admin/finance/*`; counterparties have no screen                                   | one directories area inside the finance section, seven directories                                                                                   |
| articles are a flat list                                                                                         | groups and articles, two levels                                                                                                                      |

Three facts of the shipped code shape §C.

- A posted intake item is immutable by a database trigger (migration 0011), so
  a reversal cannot release or re-point the item behind it until that trigger
  is amended.
- A reversal of an operation with a conversion step is dated not at the
  original but at the latest event of the currency pair, and while any later
  operation of the pair is in force it is refused
  (`resolveRealizedFxReversalOccurredOn` in `src/lib/finance/fx-pool-locks.ts`).
  Both are stricter than the readings need: every reading finds a reversed pair
  by its link, never by its date (spec 338 EARS-325).
- The budget replay depends on the order of operations within a day, and no
  guard looks at it: a spend from a foreign account, or a member's
  foreign-currency debt, has no conversion step, so the pair guards never see
  it.

## Design gate (stage 1b)

**Register and entry form: picked by the owner, 2026-12-14**, recorded on #736
and vendored in `design-source/finance/operations/` (provenance and what is and
is not picked: its row in `design-source/README.md`). The pick: the article tree
on the left with sums, the table, the card in a column on the right, the rouble
column on, and the entry form in that same right column. On grouping the owner
said: «Группировки должны быть в любом случае и переключаться в реалтайме»
(translated: “Groupings must be there in any case and switch in real time”).
_Opening grouped by month is a reading of the screenshot he sent, not something
he said._

**Directories: picked by the owner, 2026-12-14**, with the go, as shown on the
canvas; recorded on #736 and vendored beside the others as
`fin-directories.dc.html`. The frame draws **one** directory, counterparties: the
search with «Действующие / Архив / Все», the table, and the record in a column on
the right, where renaming, merging and archiving happen. The other six —
accounts, articles, purposes, projects, products, currencies — follow it by
analogy, as the common shape of EARS-961. Not drawn, and composed by the
build inside that shape: the way from one directory to another, the two levels
of articles (EARS-965), the queue of proposed purposes (EARS-970), undoing a
merge (EARS-975) and the fields of the other six.

**Two things the picked directories frame draws are left out of wave 1, and that
was the agents' choice, not the owner's:**

- (a) former names, kept on every rename and found by the search;
- (b) likely duplicates suggested by the system.

His pick of the frame does not cover leaving them out. He was asked about both in
chat on 2026-12-14, and **his answer is pending**. The lead recommends adding (a)
and deferring (b). The answer is needed before #384 starts, not before this spec
lands; until then EARS-971 and 972 stand as written.

Where the mockup and this spec disagree on data or behavior, **the spec wins**:

| The mockup draws                                                              | This spec                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| rouble values at one fixed rate                                               | the budget dashboard's own values (EARS-912)                                                                                                                                                                 |
| no own-currency totals, no «—» with a reason                                  | both (EARS-907, 912, 920)                                                                                                                                                                                    |
| «Без статьи» holds income too                                                 | expenses only; income stands under «Доходы» in the panel as in the grouping (EARS-905, 916)                                                                                                                  |
| «Ждут документа»                                                              | «Ждут проведения» (EARS-925)                                                                                                                                                                                 |
| a reversal on the day it was made                                             | on the day of the operation it reverses (EARS-947)                                                                                                                                                           |
| «другая сумма», requested beside paid, and corrections on a request's payment | not in wave 1: #518/#519 and #742 (EARS-956)                                                                                                                                                                 |
| «Оплата заявки, позже» among the kinds of entry                               | not offered (EARS-959)                                                                                                                                                                                       |
| currency exchange inside «Перевод»                                            | a kind of its own (EARS-903, 921)                                                                                                                                                                            |
| a navigation without «Работа с исполнителями»; a dark screen                  | the navigation as shipped plus the new items; the portal's own theme rule, dark is no default here                                                                                                           |
| «Прежнее имя»: an old name kept on every rename, shown and searched by        | not stored: a rename replaces the name everywhere and the audit keeps the old one; the record names the records merged into it (EARS-971, 975). The agents' choice, the owner's answer is pending: (a) above |
| a merged duplicate «уйдёт в архив»                                            | it is not archived: it stands for the survivor, and the merge can be undone (EARS-972, 975)                                                                                                                  |
| «Похоже на одного контрагента»: a duplicate suggested by the system           | not in wave 1: the person picks the two records (EARS-972). The agents' choice, the owner's answer is pending: (b) above                                                                                     |
| «Участник портала» and the mark «участник»                                    | not with #384: built by #707 (EARS-974, 978)                                                                                                                                                                 |
| «Оплачено» in roubles at one fixed rate                                       | only operations in force, at the values of the register (EARS-907, 912, 920)                                                                                                                                 |
| no read-only view of a directory                                              | every member reads; only `platform-admin` and `finance-entry` see the acts (EARS-961)                                                                                                                        |

## Data model (lead-level engineering decisions)

Four additive migrations, one per building task. Only one migration may be in
flight in the repository at a time, so each task checks the open PRs first.

1. **Entry and correction of operations without a request (#389).**
   - `finance_intake_operation` — which operations an intake item has produced:
     item, operation (unique), and the counterparty **as it was when that
     operation was posted**. Backfilled from `finance_intake_item.operation_id`,
     a reversed one and every request included: the table says what the item
     produced, not what is in force. The counterparty is stored here because it lives on the item and
     not on a posting: without it, correcting a payee would silently change what
     the replaced operation says. Every reading of an **operation's** payee takes
     it from here, and its purpose from the operation itself, never from the
     item (`dashboard-loader.ts` reads the item first today).
   - `finance_operation.reason` (text, nullable), `finance_operation.replaces`
     (the operation this one corrects, unique, nullable) and
     `finance_operation.day_order_of` (nullable; the first operation of the
     chain of corrections, EARS-947).
   - `finance_intake_item.entry_key` (unique, nullable; EARS-927) and
     `closed_by_reversal` (boolean, default false; EARS-944). An item closed by a
     reversal is excluded from the source-reference uniqueness for `manual` only.
   - **The posted-item trigger** (`finance_intake_document_retained`, migration 0011) admits exactly two changes of a `posted` item and checks the whole
     transition, not only that a reversal exists. _Correction:_ the status stays
     `posted`, and the new operation is in force and `replaces` the old one,
     which is reversed; only the fields EARS-945 lets change on that item and
     the posting facts may differ. _Release:_ the old operation is reversed,
     `operation_id` becomes null and the status becomes `refused` with
     `closed_by_reversal`; only the decision, the reason and that mark may
     differ. Kind, source, source reference, provenance and submitter never
     change. **Both are admitted only for an item that is neither a request nor
     a reimbursement** (EARS-956); every other `posted` item stays immutable, as
     today.
   - **The document guards** follow «was ever posted» — a row in
     `finance_intake_operation` — instead of the status `posted`, so an item
     closed by a reversal keeps the receipts it had (spec 339 EARS-516). Both functions are
     amended from their latest text: `finance_document_link_retained` from
     migration **0019**, which lets a receipt follow the posting (EARS-545), and
     `finance_document_retained` from migration **0012**.
   - **Audit.** `finance_intake_operation` carries the audit columns and the
     capture trigger; every new column joins its table's trigger whitelist and
     `tools/lint/audit-coverage-allowlist.mjs`. The same holds for migrations 2
     and 3.
   - One ledger lock, shared by every posting and exclusive for a correction or
     a cancellation, so that the check of EARS-948 reads a ledger nobody is
     writing.
2. **Article tree (#738).** `finance_category.is_group` (default false) and
   `parent_id`, with a check that a group has no parent. A trigger on
   `finance_category` and one on `finance_purpose`, each locking the row it
   refers to, hold the rest of EARS-965: a parent is a group, a group in use
   cannot become an article, and a purpose names an article.
3. **Counterparties (#384).** `finance_counterparty.retired_at` and
   `merged_into_id`, with a check against pointing at itself. A merge and its
   undo lock both records in id order and read them again under the lock
   (EARS-972).
4. **Register indexes (#737)**, only those the query plan on a large synthetic
   ledger shows are needed. Measured on 18,023 operations: none is, so there is
   no such migration.

**What the deploy itself changes: no existing row's facts and no figure.**
Operations already recorded get no `reason`, `replaces` or `day_order_of`, so
they keep their order by number; reversals already made keep the dates they
have; recorded amounts and exchange results stay. The rule on reversal dates
(EARS-947) applies to reversals made after the deploy. A figure moves only when
someone acts: entering an operation adds it; correcting or cancelling one moves
its own month and, where later spending drew on the same money, what that
spending cost (EARS-947). Moving or renaming an article and merging payees
change the line an amount stands in, never a total (EARS-966, 973).

The account owner is not in this list: #519 brings the column. Neither are the
project tree and its codes (#705) or the counterparty's member link (#707).

## Requirements

Ids take the free block 901–999.

### A. The operations register (#737)

- **EARS-901.** The portal shall serve the operations register at
  `/p/finance/operations`, in the finance navigation as «Операции» after
  «Бюджет» and «Бюджеты» (spec 746), readable by every signed-in member with no finance role (spec 339 EARS-530), across the full
  width of the window.
- **EARS-902.** The register shall list **every** recorded operation, reversals
  and reversed operations included, one row per operation: date, kind, purpose
  with its article, counterparty, project (and product where there is one),
  account, amount, source, and the marks «сторно» / «сторнирована» / «без чека».
  A transfer, a conversion and a reimbursement are one row each, reading
  «откуда → куда». Each kind shall wear a mark of its own, a colour with an icon, the
  same in the row, in the open card and in the kind filter where it has room; the
  kind stays readable without the colour, as a word or as the mark's accessible name.
  No mark shall take the red of a reversed operation or the amber of one dated
  ahead. _(owner's remark, Anton, in chat, 2026-12-15, #737: «добавить цветовую
  индикацию типов операций, чтобы сразу можно было считать, где расход, где доход,
  где перевод и т. д.»; the colours and icons are the agent's choice)_
- **EARS-903.** The kind shall be read from the operation's postings and never
  stored, by the first rule that fits: a contribution credits the contributions
  account; a reimbursement debits the debt to a member; a **transfer** moves
  money between two company accounts of one currency; a **conversion** moves
  money between two company accounts of different currencies; an income credits
  income; everything else is an expense. A bill in one currency paid from one
  company account in another names one company account, so it is an expense. A
  reversal shows the kind of the operation it reverses.
- **EARS-904.** The amount shall be what left or reached the account, in that
  account's own currency, fee included; a transfer or a conversion shows both
  sides, and the sum once where both are the same in the same currency. _(lead
  clarification, 2026-12-15, #737)_ For a payment with a member's own funds it is what the member paid, in
  the currency of the debt. This currency is **the operation's currency** for
  the totals of EARS-907 and for the `currency` filter; a conversion matches
  either of its two. WHERE the document was in another
  currency or for another amount, the row shall show the document's amount
  beside it. WHERE a member paid with their own funds, the account cell shall
  say so and name the member rather than show an empty account.
- **EARS-905.** The register shall filter by period, kind, article or article
  group, project, counterparty, account, currency, source, and free text.
  Filters combine with «and». An operation's project is the one its expense, fee,
  income or contribution is recorded on, so that for one project the expenses equal
  the dashboard's line. The recorded exchange result gives an operation no project,
  though the ledger keeps it on the fund (spec 338 EARS-345): a foreign-currency
  payment of one project is not also the fund's, and an exchange, a transfer or a
  reimbursement without a fee has no project. The row, the filter, the text search
  and every sum read it the same way. A reversal answers the counterparty filter
  with the payee of the operation it reverses, so that the two rows of a pair are
  found together. _(lead clarification, 2026-12-15, #737: a reversal has no payee of
  its own)_ The article panel shall offer the groups with
  their articles and, after them, three lines for the operations that carry no
  article: **«Без статьи»** — expenses without one; **«Доходы»** — every income,
  until articles for income exist (EARS-926); **«Переводы и взносы»** —
  transfers, conversions, contributions and reimbursements. These are the same
  lines, with the same names and the same operations, as the groups of EARS-916. _(period, project, article,
  account, currency and source are US-1's; counterparty and text are
  agent-proposed)_
- **EARS-906.** The text filter shall search the operation number, purpose,
  article, project, product and counterparty, and the note only for a reader
  allowed to see it (EARS-911). It shall never reveal by a match a field the
  reader cannot open.
- **EARS-907.** The register shall show totals for the whole filtered set, not
  for the page, separately **per kind**: expenses, income and contributions.
  Each is shown **in roubles**, as the sum of the values of EARS-912, and,
  WHERE the set holds more than one currency or any but the rouble, also
  exactly in each currency of EARS-904. A bill of 10 dollars paid with 900
  roubles is an expense of 900 roubles. A fee on any kind shall count as an
  expense. Transfers, conversions and reimbursements shall add nothing but their
  fee, and the line shall say so. The exchange result of the set shall stand on
  its own, as «курсовой результат», when it is not zero **or not known**
  (EARS-920): for the same period and filters inside the budget's window,
  expenses plus it equal the dashboard's «Потрачено», and where either is
  withheld, so is «Потрачено». WHILE a project filter is set, «курсовой результат»
  is that of the operations listed, although the ledger keeps the result itself on
  the fund and not on their project (EARS-905); a filter by project therefore gives
  the sum of its rows, not a line of the dashboard. _(lead clarification, 2026-12-15,
  #737)_
  **Only operations in force and dated today or earlier (Moscow) shall count**.
  An operation dated ahead is listed with the mark «впереди» and enters no total
  per kind, in roubles or in its own currency, until its day, because the
  dashboard does not count it either (spec 584 EARS-715); WHERE the set holds
  such operations, the totals shall say how many are not counted yet. Likewise a reversed operation and its
  reversal are listed, marked, and enter no total, as on the dashboard (spec 338
  EARS-340). WHILE the reversal is dated ahead, the original is still in force and
  counts until that day. WHERE a reversal is dated before its original, it stands
  alone until the original's day. IF the original is an expense, an income, a
  contribution or an operation with a fee, THEN that reversal lowers the
  own-currency totals by it, and the rouble sums are withheld, because the dashboard
  withholds its own. The early reversal of a transfer or a reimbursement
  without a fee does neither, and an operation in which two currencies meet has no
  early reversal: the ledger refuses it (spec 338 EARS-314/328). Sums are made from exact values, never from rounded ones on screen.
  WHERE an account filter is set, the register shall also show money in, money
  out and the net movement of that account in its own currency; with no other
  filter set, the net movement equals the account's balance, which includes
  operations dated ahead, and so does this line. It leaves out a reversed operation
  and its reversal, as the totals above do: a reversal corrects the books and moves
  no money, so a filter that hides one of the pair shall not turn the other into a
  movement. A pair is out once both are dated today or earlier; WHILE either is
  dated ahead, both stay and cancel out in the net movement. _(lead clarification,
  2026-12-15, #737)_
- **EARS-908.** Filters, sorting, grouping, page, page size and the open card
  shall live in the address, so that a reload or a copied link gives the same view. The
  contract other screens link into is:

  | Parameter                                       | Value                                                                                                                                                                 |
  | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `from`, `to`                                    | inclusive dates, `YYYY-MM-DD`                                                                                                                                         |
  | `kind`                                          | `expense` `income` `transfer` `conversion` `contribution` `reimbursement`                                                                                             |
  | `article`                                       | an article or group id, or a line of EARS-905: `none` («Без статьи»), `income` («Доходы»), `internal` («Переводы и взносы»)                                           |
  | `project`, `product`, `counterparty`, `account` | the record's id; `none` for `project` and `counterparty`                                                                                                              |
  | `currency`, `source`                            | a currency code; a source of spec 338 EARS-316                                                                                                                        |
  | `q`                                             | text                                                                                                                                                                  |
  | `group`                                         | `none`, `month` or `article` (EARS-915); absent means `month`                                                                                                         |
  | `sort`, `page`, `size`                          | by date or by amount; default: date descending, then number descending; size 50, 100 or 200                                                                           |
  | `op`                                            | the operation whose card is open                                                                                                                                      |
  | `new`                                           | the kind whose entry form is open (EARS-932); never together with `op`                                                                                                |
  | `correct`                                       | the operation whose «Исправить» form is open (EARS-932); never together with `op` or `new`                                                                            |
  | `view`                                          | `waiting`: «Ждут проведения» in the place of the list (EARS-925), for the two finance roles; never together with `op`, `new` or `correct` _(agent, 2026-12-30, #389)_ |
  | `figure`, `cur`                                 | a figure of EARS-909; the currency the dashboard was showing it in                                                                                                    |

  Sorting by amount compares roubles: the amount itself, or the value of
  EARS-912; rows without one come last. Changing a filter or the grouping shall
  replace the address rather than add a step to the browser's history. IF a value names nothing that exists, THEN the register
  shall say which filter was not found and show no rows for it; it shall never
  drop the filter and show a wider list. A merged counterparty's id shall
  resolve to the surviving record (EARS-973). IF `correct` names an operation
  that the reader may not correct or that cannot be corrected (EARS-941, 956),
  THEN its card shall open instead of the form.

- **EARS-909.** WHEN a member opens a dashboard figure of this table, the
  register shall open in **figure mode**: the figure's own period, project,
  breakdown line and currency, and, in the place of the rouble column, one column
  with what each operation contributes to that figure, taken from the
  dashboard's own reading (spec 338 §D–§E).

  | Dashboard figure                                            | `figure`      | What a row shows                                                                                        |
  | ----------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------- |
  | «Потрачено»; a month's spend; the total of a breakdown      | `spent`       | the operation's expense value plus its exchange result                                                  |
  | a line of the breakdown by project, article or counterparty | `expenses`    | the operation's expense value that falls in that line                                                   |
  | the line «курсовой результат»                               | `fx-result`   | the operation's exchange result, a loss positive                                                        |
  | the provisional part of «Потрачено»                         | `provisional` | the part of the member's debt still owed, at that operation's value — not the operation's whole expense |
  | income, in total or of one month                            | `income`      | the operation's income                                                                                  |
  | contributed                                                 | `contributed` | the operation's contribution                                                                            |

  The column shall sum exactly to the figure clicked in every display currency,
  because each of these is itself a sum of operations converted one by one (spec
  584 EARS-722 item 1), provisional and withheld marks included (EARS-719/720).
  The dashboard's line «без категории» opens with `article=none`; in figure mode
  that is the dashboard's line as it stands, every fee without an article
  included (EARS-917).
  **No other figure is a link**: the limit, the remainder, «owed to members» and
  cash at cost are balances converted once at the latest rate, so rows at their
  own days' rates would not sum to them (EARS-722 item 2); «paid out» and net
  burn subtract one set from another; shares, averages, the runway and points of
  the cumulative chart are not sums of rows. A figure added to the dashboard
  later is not a link until it has a row here.

- **EARS-910.** WHILE in figure mode, the register shall name the figure it was
  opened from and shall say that fully reversed pairs and operations dated ahead
  are left out, because the dashboard leaves them out. WHEN a filter is changed by hand, the register
  shall leave figure mode, and the rouble column shall come back in the place of
  the figure's. Grouping and sorting shall not leave figure mode; there the
  groups' subtotals are of the figure and sum to it. The contract shall admit
  an operation contributing a part of its value (#708) and the classes
  «Команда», «Подрядчики» and «Выплата без получателя» (#707) without changing
  its existing parameters.
- **EARS-911.** The operation card shall show every fact of the operation: the
  fields of its row, the fee, the recorded rate of each conversion step, who
  posted it and when, the linked request where there is one, its documents, and
  its correction history in both directions (EARS-949). The note shall be shown to its author and the finance roles only, and the **content** of a document
  only to those spec 339 EARS-523 admits; everyone else sees that a document
  exists. A link to a request opens it on the requests page.
- **EARS-912.** Beside the amount in its own currency the register shall show
  **its value in roubles, the one the budget dashboard shows for that
  operation** in roubles, and no other. For a spend from a foreign-currency
  account that is what the money spent had cost BBM in roubles (spec 338
  EARS-340), not the day's rate; for a member's own payment not yet repaid it is
  the dashboard's provisional value at the Bank of Russia rate, marked
  «предварительно»; a value the dashboard itself takes at the Bank of Russia
  rate (spec 584 EARS-729, only while the budget is not in roubles) is marked
  «по курсу ЦБ». The cell shall be empty where the amount is already in roubles. The fee of a
  transfer, a conversion or a reimbursement shall show there as «комиссия».
  The same calculation shall also give a value to operations before the budget's
  start, and where there is no live budget, in roubles. **An operation dated
  ahead has no rouble value until its day** (Moscow): the dashboard gives it
  none, so the cell shows «—» with the reason «дата впереди» where its amount is
  outside roubles, and nothing dated ahead changes the value of another
  operation.
  No such value shall be stored.
  _(owner's pick, 2026-12-14: the rouble column is on; the rule for its values is
  the lead's)_
- **EARS-913.** Filtering, sorting, paging, grouping and the own-currency totals
  shall be computed by the database, and one page request shall fetch a number
  of rows bounded by the page size however large the ledger is. The rows shall
  not be built on the read path that replays the whole ledger (#420). The rouble
  values, their sums and the figures of figure mode shall come from **one** run
  of the dashboard's existing replay, as of today (Moscow), which may be reused while the ledger, the
  rates, the budget and the day have not changed, is never written to the database and is
  never served after one of them has. IF that run fails, THEN the rows, the
  filters and the own-currency totals shall still be shown, the rouble values
  shall be withheld with the reason, and sorting by amount shall be unavailable
  and say so. IF it fails for an address in figure mode, THEN the register shall say
  that the figure could not be opened and that the rows shown are those of the
  filters, not of the figure.
- **EARS-914.** The register shall have its own empty ledger, nothing-found,
  loading and error states; «nothing found» shall offer to clear the filters.

- **EARS-915.** The register shall carry a grouping control on the screen —
  **«нет», «по месяцам», «по статьям»** — for every reader and in every state of
  the list, figure mode included. Switching shall take effect at once, with no
  reload and no «apply», shall keep the filters, the sorting and the open card,
  and shall return to the first page. Without a choice in the address the register opens by month.
  _(the control: owner, 2026-12-14: «Группировки должны быть в любом случае и
  переключаться в реалтайме»; opening by month: read from his screenshot, not said)_
- **EARS-916.** Months shall follow the direction of the date sorting, newest
  first by default. Articles shall stand in the order of the tree, by article
  group (an article outside any group stands for itself), then the three
  lines of EARS-905: «Без статьи», «Доходы», «Переводы и взносы»; sorting works inside a group. Pages shall be cut by
  rows: a group that goes on over the page repeats its header with the same
  subtotal on the next one.
- **EARS-917.** Every group shall show the number of its operations and its
  subtotals over the **whole filtered set**, by the rules of EARS-907 and 920, so
  that the subtotals of all groups add up to the totals. The two rows of a reversed pair, and an operation
  dated ahead, are listed in their groups and are in no subtotal. Grouped by article, the header's expense is the value
  that falls on the article. The fee of an expense is posted to the article of its
  purpose, as the dashboard counts it, so it is part of that value; a fee **without
  an article** — of a transfer, a conversion or a reimbursement, or of an expense
  whose purpose has none — shall be named apart.
- **EARS-918.** The article tree shall show beside each article and group its
  rouble expense under all current filters **except the article itself**, so
  that choosing one does not blank the others. For the same period and project these
  equal the dashboard's lines by article. The tree shall
  show the fees without an article (EARS-917) as «Комиссии к операциям»; beside «Доходы» and «Переводы и взносы» it
  shall show no sum, and that line and the expenses of «Без
  статьи» together equal the dashboard's «без категории». The exchange result is
  not in the tree.
- **EARS-919.** On a wide window the register shall stand in three columns: the
  tree, the table, and a right column that holds the open card or the entry
  form, so that opening either never covers the table. On a narrow window the right column shall open over the
  table instead.
- **EARS-920.** IF an amount outside roubles has no rouble value — the dashboard
  does not know what the money cost, there is no Bank of Russia rate, the
  operation is dated ahead (EARS-912), or it is a transfer, an exchange or a
  reimbursement, which has no value of its own — THEN
  its cell shall show «—» with the reason. IF any part of a rouble sum (a total,
  a subtotal, a figure of the tree) is unknown, THEN **that sum** shall be
  withheld with the reason, never shown as a partial number (spec 584 EARS-720);
  the own-currency totals stay. **Each sum is judged alone** — expenses, income,
  contributions and «курсовой результат»: an unknown income or contribution shall
  not withhold the expenses, nor the reverse, and a transfer, an exchange or a
  reimbursement shall withhold no total per kind, except that an unknown fee of
  it withholds the expenses it is part of. IF the exchange result of any counted
  operation, **of whatever kind**, is unknown, THEN «курсовой результат» shall be
  withheld with the reason, and the totals per kind stay. With a budget in
  roubles that happens when money of unknown cost is sold for roubles, pays a
  rouble bill or repays a member, and when a repaid foreign-currency debt has no
  known value itself: no Bank of Russia rate for its day, or no such debt in the
  ledger before the repayment. A rouble debt repaid from a rouble account always
  has a known result, zero.
  Only a posting the dashboard's calculation does not know at all withholds every
  rouble sum, as it does there. A sum with a provisional part carries its mark.

### B. Operation entry (#389)

- **EARS-921.** The register shall offer «Новая операция» to a holder of
  `finance-entry`, with these kinds: expense, income, transfer, conversion and
  contribution. An expense names a company account (EARS-959). A session without
  that role shall not see it and shall be refused by the module however the
  address is reached (spec 339 EARS-501). A holder of `finance-approve` alone
  posts what waits (EARS-924, 925). _(lead, 2026-12-30, #389)_
- **EARS-922.** An operation entered here shall be an intake item with the
  source `manual` (spec 339 EARS-503) and may exist without a request
  _(assumption, see «Prior decisions»)_. The form shall ask only what the kind
  needs: transfer, conversion and contribution are booked on «Фонд BBM» and do
  not ask for a project; a conversion takes both amounts as they happened and
  one step; a contribution follows spec 339 §K. The fee of an income in the
  income's own currency shall be less than its amount, on entry and on
  correction _(lead, 2026-12-30, #389)_.
- **EARS-924.** Filing shall need `finance-entry` and posting
  `finance-approve`, as today. WHERE one person holds both, the form shall
  offer one act that files, approves and posts, with that person recorded as
  filer, decider and poster. This extends spec 339 EARS-510/524 from requests
  to `manual` items and weakens no other gate.
- **EARS-925.** IF a directly entered operation has no document ready, THEN the
  system shall keep it filed and unposted (spec 339 EARS-506; decision 37
  covers requests only). Filed, unposted operations shall be listed in the view
  «Ждут проведения» of the register page, for the two finance roles only, with
  what each is waiting for and with its documents, each named with its kind and
  opened by the access rule of the card (EARS-506 and 523 of spec 339: who
  confirms the item has seen what confirms it) _(lead, 2026-12-30, #389)_. They
  are not operations yet: they are in no total and no other reader's list. «No
  total» means the register's totals, spending and balances: an approved,
  unposted direct expense stays in «одобрено к оплате» (spec 584 EARS-733)
  _(lead, 2026-12-30, #389)_. No separate `/p/finance/intake` page is built.
- **EARS-926.** The income form shall ask for no article, and an income shall
  be listed under «Доходы», in the panel and in the grouping alike (EARS-905,
  916). _(owner, 2026-12-14: articles for income come with #340; the line it
  stands under is the lead's)_
- **EARS-927.** The form shall send a key generated when it is opened, unique in
  the ledger's intake. WHEN the same key arrives again — a double click, a
  retry after a lost answer — the system shall record nothing and answer with
  the item already created, its status by now, and whether what came differs from
  what it holds, by whoever's doing. WHERE it differs, the form shall say that a
  record exists and lead to it instead of sending again; WHERE it was refused or
  cancelled since, the form shall say so and may enter it anew under a new key
  _(lead, 2026-12-31, #389)_.
- **EARS-928.** WHEN the operation being entered has the same kind, account,
  currency and amount as a recorded or waiting one dated within three days of
  it, the form shall show that one and ask for a confirmation; it shall never
  refuse. Payments of requests count too: the likely mistake is entering by hand
  what a request already paid. _(agent-proposed)_
- **EARS-930.** IF a **new** foreign-currency operation is dated before an
  operation of the same currency pair that is in force, THEN the system shall
  refuse it with the readable message of spec 339 EARS-543, **until #666
  lands**. A fully reversed operation shall not count, neither by its own date
  nor by its reversal's. The form shall not suggest changing the date to get
  past it. A correction is not a new operation and follows EARS-948 instead.
- **EARS-931.** WHEN an operation is posted, the form shall close onto the
  register with the new operation's card open, or, after «Провести и ввести ещё»,
  onto an empty form (EARS-932). WHEN it is refused, the form
  shall keep everything entered and name the field at fault.

- **EARS-932.** «Новая операция» and «Исправить» shall open in the right column
  of the register, beside the list, and have an address of their own:
  `new` and `correct` of EARS-908. Closing «Исправить» without posting returns to
  the card of that operation. A form with something entered in it shall never be lost silently:
  closing it, opening a card or leaving the page shall ask first. «Провести и
  ввести ещё» shall post and open an empty form of the same kind. WHEN a
  counterparty is chosen, the form may fill empty fields from the last operation
  in force with it, passing over operations dated ahead, and shall say from
  which; it shall never change a field the person has filled. A typed or recorded
  sum is one value, the number with its currency, and shall never change its
  currency by itself, in any kind and any field; a person who chooses a currency
  in the sum's own list says what its number is in, and the number stays. WHEN an
  account or the kind asks for another currency, the form shall empty the field,
  name the old sum and ask for the new one — «Было 100 ₽, а счёт в €. Впишите
  сумму в €.» — and send nothing until then; a fee may be answered by removing it.
  WHEN the old currency is asked for again and nothing was typed meanwhile, the
  old sum shall return. The fee of an exchange keeps its currency while one of the
  two accounts has it _(lead, 2026-12-31, #389)_. _(the place: owner's pick,
  2026-12-14; the second button and the filling are drawn on the picked screen and
  are agent-proposed)_

### C. Correction (#389)

For operations without a request; the others wait behind the boundary below.

One algorithm serves every correction and every cancellation: **reverse, post
the replacement in the same place, then check that nothing else in the ledger
became untrue.** The clauses below state its parts.

- **EARS-941.** The card of an operation in force shall offer a
  `finance-approve` holder two acts: **«Исправить»** — the money moved, but
  something was recorded wrongly — and **«Сторнировать»** — it did not happen,
  or it was entered twice. Both shall require a reason. An operation that is a
  reversal or already has one shall offer neither. An operation without an intake
  item shall offer «Сторнировать» only: its payee has nowhere to be kept.
  _(lead, 2026-12-30, #389)_
- **EARS-942.** WHEN «Исправить» is confirmed, the system shall, in one
  transaction, reverse the operation exactly (spec 338 EARS-314), post a new one
  from the corrected values, and point the intake item behind it at the new
  one. The item shall stay posted throughout. IF any part fails, THEN nothing shall change.
- **EARS-944.** WHEN «Сторнировать» is confirmed on an operation, entered
  directly or reconstructed, the system shall close the item behind it with the
  reason. The item shall read «закрыта после сторно» and never as refused. A
  `manual` item shall free its source link for a new one, so a mistaken
  cancellation can be put right by entering the operation again with its real
  link; a `backfill` item keeps its reference, or a resumed reconstruction would
  post it twice. WHERE the operation of such an item was reversed before this
  wave, its card shall offer this closing and nothing else.
- **EARS-945.** «Исправить» shall let these change: the date; the document's
  amount and currency; the paid amount; the account, or both accounts of a
  transfer or conversion; the fee; the purpose, project and product; the
  counterparty; the contributor of a contribution. Where an operation has one
  amount, that amount is corrected, so 1,000.00 typed for 100.00 becomes 100.00.
  The submitter, the source
  link, the provenance, the kind, whether the company or a member paid, and
  which member did, shall be shown and not editable: a mistake there is put
  right by «Сторнировать» and a new entry, or a request where a member paid
  (EARS-959). Product rules apply to a new purpose (spec 338 EARS-320), and a
  value chosen anew shall not be archived.
- **EARS-946.** The replacement shall **copy whatever was not changed**. WHERE
  the date and the amounts and currencies of the exchange are unchanged — a
  correction of the purpose and with it the article, the project, the product,
  the counterparty, the account or the fee — its conversion steps and recorded
  exchange result shall be taken over as they are and nothing computed again.
  Otherwise the exchange result of the corrected operation shall be computed
  from the operations that stand before its place. What is copied is taken from
  the operation being corrected, not from the item behind it. An unchanged
  value archived since shall not block the correction. _(correcting an article, project or
  payee through this act: owner, 2026-12-14; settles #651)_
- **EARS-947.** **Dates and places.** A reversal shall carry the date of the
  operation it reverses, whatever its kind and however much later it is made.
  The replacement shall carry the corrected date and stand among the operations
  of that day **where the number of the first operation it descends from puts
  it**, not where its own new number would. Every calculation and guard that
  reads operations in order shall use this place: the budget replay, current
  money, the exchange result of the next conversion (`realizedFxResult` in
  `src/lib/finance/conversions.ts`), and the currency-pair guards in
  `src/lib/finance/fx-pool-locks.ts`.

  What this does to figures: the mistaken value leaves the month it was in, the
  right one enters the month of the corrected date, and **the month in which the
  correction is made does not move**. A past month can therefore change, on the
  register and on the dashboard alike (spec 584 EARS-714); nothing in wave 1
  closes a month. Every total counts the corrected operation once: balances,
  spent and its breakdowns, the remainder, income, contributed, owed and cash at
  cost. A corrected exchange amount or date may also change what later spending
  from the same holding cost in the budget; that is the corrected truth and is
  not refused.

- **EARS-948.** **The check.** Before either act is committed, the system shall
  compare the whole ledger, operations dated ahead included, before and after
  the change. IF any line below fails, THEN it shall refuse the act, change
  nothing, and name the first operation concerned and the way out. Only what the
  act itself would break counts: a fault that was in the ledger before it
  refuses nothing.

  | Must still hold                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Way out it names                                                                                                                                                                                                                                                                                                                             |
  | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Cost.** No budget value or figure that was known becomes unknown: a later spend does not lose the money it was paid from. «Cash at cost» alone may be withheld again, when the only cause is that the act returns to an account, leaves on it, or takes from under what it paid for (this last only where the act corrects or cancels that income or contribution itself), foreign money whose cost was never known (income or a contribution in a foreign currency): that is the state the ledger was in before the money was used. A shortage that a later operation covered in full, so that the account was empty again with nothing owed, belongs to the past: it refuses nothing and is not named _(lead, 2026-12-30, #389)_. | correct or cancel the later spend first, or enter the missing exchange; where the corrected operation itself would land before its funding on the new day, cancel it and enter it again                                                                                                                                                      |
  | **Debts.** For every reimbursement, posted or waiting, each of these that held before the act still holds after it, judged one by one. Where it names the debt: the debt is in force; it stands before the reimbursement; it has the same member; the same currency; the same amount. Where it names none, as reconstructed ones may: the member's debt in that currency is at no point below zero where it was not, nor further below where it was. A condition that already failed before the act refuses nothing, and the others still count. Nor does a debt become smaller than the reimbursements in force that name it, unless it already was, and then not smaller still _(lead, 2026-12-30, #389)_.                          | cancel the reimbursement first; not available until #742 (EARS-956). One that waits to be posted: refuse that item                                                                                                                                                                                                                           |
  | **Exchange results.** No later operation in force would get another exchange result than without the change, because recorded results are never rewritten (spec 338 EARS-319).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | cancel the operations the refusal lists, in its order, in which each cancelling passes; correct; enter them again. Among them are those of the pair with a later date, which would keep the others out (EARS-930). Where that takes a request's payment, the refusal names it instead _(lead, 2026-12-31, #389)_; not needed once #666 lands |
  | **Archived accounts.** No archived account's balance changes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | restore the account, correct, move the money off it, archive it again                                                                                                                                                                                                                                                                        |

  The third line replaces, for both acts, today's refusal whenever any later
  operation of the pair exists: roubles paid for foreign bills carry no exchange
  result, so such payments do not block each other.

- **EARS-949.** Every reversal and every replacement shall stay in the register
  and shall show, in both directions, what it reverses, replaces or is replaced
  by, with the reason, the author, and the time the correction was made, since
  its date says only which day it corrects. The replaced operation shall go on
  showing the facts it was posted with, its counterparty included. A correction
  therefore leaves three linked rows, two of them marked as not counted.
- **EARS-951.** The system shall refuse to reverse a reversal of an operation
  that came from an intake item, and no screen shall offer it; the way back is
  EARS-944's new entry. This narrows spec 338 EARS-315, which allowed it when no item stood behind an operation.
- **EARS-952.** A correction of where a cost is **attributed** — the split, the
  hours rule, the work period — is not this act: it stays spec 339 EARS-571 and
  touches no posting. «Исправить» shall offer no field for it.
- **EARS-953.** _(built by #708)_ WHERE an operation carries such an
  attribution, «Исправить» shall carry it over unchanged unless the booked
  project itself changes, and shall then ask for it again.

### Boundary: requests and reimbursements, until #742

Three clauses state what wave 1 does at the edge of #742. That task's own spec
replaces them.

- **EARS-956.** _(#389)_ The card of an operation that pays a request or
  reimburses a member shall offer neither «Исправить» nor «Сторнировать» and
  shall say why: «Оплату заявки и возврат сотруднику пока нельзя ни исправить,
  ни сторнировать: такого действия в портале нет» _(lead, 2026-12-31, #389: the
  words promise nothing that is not built)_. The module shall refuse both acts on it with that reason however it is
  reached. An operation pays a request when the item behind it has the source
  `request`; it reimburses a member by the rule of EARS-903, whether or not it
  names the debt. IF the check of EARS-948 names such an operation as the one to
  cancel first, THEN the refusal shall say that this way out is not available
  yet.
- **EARS-958.** _(#737)_ The register shall list the payment of a request and a
  reimbursement like any other operation, with the request linked from the card.
  WHERE such an operation is already reversed, the register shall list both rows,
  marked «сторнирована» and «сторно» and counted in no total, and offer no act.
  The card of a request's payment shall add «Оплата сторнирована. Что делать с
  заявкой, решается отдельно» and link to the request. Reading it changes nothing: the requests page goes on
  showing such a request as it does today, as paid, or as waiting for
  reimbursement where a member paid. Putting that right is #742's.
- **EARS-959.** _(#389)_ «Новая операция» shall offer neither the payment of a
  request nor a reimbursement. Both stay on the requests page and keep the rules
  and refusals of spec 339, the date guard as EARS-930 narrows it. An expense paid with a member's own funds shall be
  filed there as a request, and the form shall say so. The view of what BBM owes
  its members (spec 339 EARS-527) stays where it is built, the tab
  «Обязательства» of the requests page.

### D. Directories (#738, #384)

- **EARS-961.** The finance section shall serve its directories at
  `/p/finance/directories/<name>`: `accounts`, `articles`, `purposes`,
  `projects`, `products`, `counterparties`, `currencies` — one common shape with
  a list, a search, a side form and archived records on request. Every signed-in
  member may read them; only `platform-admin` or `finance-entry` may edit
  (decision 34), and a purpose's product rule stays `platform-admin` only (spec
  338 EARS-331). Every edit is audited (spec 201).
- **EARS-962.** The finance section shall leave the admin cabinet. WHEN an old
  `/p/admin/finance/…` address is opened, the system shall redirect to the same
  list, form or record in the new place (`categories` becomes `articles`). The
  API addresses shall not change.
- **EARS-963.** Records shall be archived rather than deleted. An archived
  record shall disappear from every form and stay readable on every past
  operation and in the filters. An archived record shall be restorable.
  _(restore is agent-proposed: today there is no way back)_
- **EARS-964.** IF a company account's balance is not zero, THEN the system
  shall refuse to archive it and shall name the balance. _(agent-proposed:
  today it is allowed, and the money stays in the totals under an archived
  name)_ Once archived, its balance stays zero: no new operation may name it, and
  a correction that would move money on or off it is refused until it is restored
  (EARS-948). An account archived before this wave with money on it stays as it
  is until it is restored.
- **EARS-965.** Articles shall form two levels: a group, and articles in a group
  or outside any. A purpose shall name an article and never a group, and no
  operation shall be posted to a group. Groups are created by hand; the existing
  articles start outside any group.
- **EARS-966.** WHEN an article is moved to another group or renamed, every
  reading shall show it in its new place and under its new name, past operations
  included, and no posting shall be rewritten. Pointing a **purpose** at another
  article shall affect future operations only (spec 338 EARS-332).
- **EARS-967.** IF a group still holds an unarchived article, THEN the system
  shall refuse to archive it. IF an article has operations or purposes, THEN the
  system shall refuse to turn it into a group.
- **EARS-968.** System accounts shall be listed and read-only (spec 338
  EARS-305). The fund project shall not be archivable (EARS-304).
- **EARS-969.** _(built by #519)_ The accounts directory shall show and edit the
  account's owner as #519 defines it.
- **EARS-977.** _(built by #705)_ The projects directory shall show and edit the
  project tree and its codes as #705 defines them. Whichever of #705 and #738
  lands second follows the addresses of EARS-961.
- **EARS-978.** _(built by #707)_ The counterparty directory shall show and edit
  the member link as #707 defines it.
- **EARS-970.** The purposes directory shall carry the queue of proposed
  purposes with «создать назначение» and «отклонить» (spec 339 EARS-526).
- **EARS-971.** The counterparty directory shall offer rename, archive, restore
  and **merge**. Inline creation from the forms stays. IF a typed name belongs
  to an archived or merged record, THEN the form shall say so and, for a merged
  one, offer the surviving record.
- **EARS-972.** WHEN a duplicate is merged into another counterparty, the system
  shall show how many operations and requests will read under the survivor, ask
  for a confirmation, and then record only that the duplicate now stands for the
  survivor. No operation, request or document shall be rewritten. Records
  merged earlier into the duplicate shall move to the survivor, so a merged
  record always points straight at one that is not merged itself. The survivor
  may be archived later, and the names merged into it then go on reading under
  it. IF the survivor is merged or archived at the moment of the merge, or is the
  duplicate, or the duplicate is already merged into another record, THEN the
  system shall refuse. Of two merges made at once, the second shall be judged by
  what the first one left, so no chain and no circle can form.
- **EARS-973.** Every list, filter, total and dashboard grouping shall read a
  merged counterparty as its survivor; the operation card shall also name the
  record the operation was posted with.
- **EARS-974.** _(built by #707)_ WHERE the member link exists (spec 339
  EARS-569), merging shall keep these true: a merged record never holds a link, and a member is
  linked to at most one counterparty. IF both records are linked to different
  members, THEN the merge shall be refused until one link is removed. WHERE only
  the duplicate is linked, the link shall move to the survivor, and the
  confirmation shall say that the survivor's past payouts will then read as
  «Команда». WHERE only the survivor is linked, the duplicate's payouts will
  read so, and the confirmation shall say that.
- **EARS-975.** A merge shall be undoable from the survivor's record: the
  duplicate stands on its own again and its operations read under it. Undoing
  shall not move back a member link, nor records that had been merged into the
  duplicate earlier, and the confirmation shall say so. _(agent-proposed)_
- **EARS-976.** Merging articles, projects, products or accounts shall not be
  offered.

### Required proof

These are conditions on the builds, not extra behavior; each is an integration
test against a real database.

- **For EARS-942…948, the general one.** For every kind of operation #389
  corrects and every field of EARS-945: after the act, every balance, the current-money total and
  every dashboard figure equal those of a ledger in which the corrected values
  had been entered in the first place. After a refusal nothing has changed.
- **For EARS-946/947.** Correcting only the article of a foreign-currency
  payment that has later payments of the same pair, one of them on the same day,
  leaves every recorded amount and exchange result identical and every total
  unchanged; only the two articles' lines differ, and the exchange result of the
  next conversion is what it would have been. _(Replayed on 2026-12-14 through
  the shipped `replayBudget` and `evaluateCurrentMoney` on synthetic facts: the
  totals hold when the replacement keeps its place. The database path is still
  to be proven by #389. If it cannot be made to hold, #389 stops and returns to
  the owner with his decision on fixing a wrong label through «Исправить»
  («Decisions taken with the go») reopened; it does not ship a version that
  recomputes.)_
- **For EARS-947.** Totals by month, on the register and on the dashboard, after
  correcting a March payment in June: March holds the corrected value once, June
  does not move. The same with a later operation of the pair dated ahead of
  today. With the shipped reversal date both cases fail.
- **For EARS-948.** Each line of the table: an act it refuses with nothing
  changed, and the nearest act it allows (scenarios 10…14). The check is whole:
  it reads the payments of requests and the reimbursements already in the
  ledger, though no act is offered on them. In a ledger that already holds a
  reimbursement without its debt, a negative debt and an unknown cost, an
  unrelated correction goes through.
- **For EARS-956.** Both acts are refused on a request's payment and on a
  reimbursement, by the module and by the trigger, and nothing changes.
- **For the amended triggers.** A posted item whose operation is reversed admits
  the two transitions and refuses any other update; the receipt of a closed one
  can be neither deleted nor detached; a posted request and a posted
  reimbursement refuse every update, as today.
- **For migration 1.** On a ledger with reversals, exchanges and repaid debts,
  every balance and every dashboard figure is the same before and after it.
- **For EARS-909.** For each `figure`, in the budget's currency and in another
  display currency, the rows sum to the figure, a partly repaid debt included.
- **For EARS-912 and 907.** For each expense, income and contribution, the rouble value equals
  the dashboard's for the same operation, a spend from a foreign account and a
  partly repaid debt included; for one period and project, expenses plus the
  exchange result equal «Потрачено». A member's dollar expense of 1 December
  repaid by an operation dated 20 December, read on 14 December, keeps its
  provisional value and mark on both screens; the repayment is listed and counted
  nowhere. A spend dated 20 December enters both screens on that day, not before.
- **For EARS-920.** With one income received in dollars, one contribution in
  dollars and one transfer between dollar accounts, and no spend from that money,
  the rouble total of income and that of contributions are withheld, that of
  expenses is shown, and every own-currency total is shown. A spend of unknown
  cost withholds the expenses alone. With 50 USD of income sold for 4,000 RUB and
  then an expense of 100 RUB, expenses show 100 RUB, «курсовой результат» is
  withheld naming USD, and the dashboard withholds «Потрачено». The same line is
  withheld when those dollars pay a rouble bill, when they repay a member's rouble
  debt, and when a dollar debt without a Bank of Russia rate is repaid; a rouble
  debt repaid in roubles withholds nothing.
- **For EARS-913.** On a ledger far larger than the acceptance seed, one page
  request fetches a bounded number of rows, in each grouping. After a posting, a
  correction, a new rate or midnight in Moscow no earlier rouble value is served.
- **For EARS-915…918.** In each grouping, over all pages, every row of the filtered set is
  listed and the subtotals add up to the totals; each line of the panel, taken as
  a filter, lists exactly the operations of the group of the same name; the tree equals the
  dashboard's lines by article, reversed pairs, fees and operations without an
  article included.
- **For EARS-973.** Dashboard totals before and after a merge are equal, and
  only the two payee lines become one. Two merges at once leave no chain and no
  circle.

## CRUD check (task-cycle stage 1a)

| Resource                                 | Create                                                        | Read                                     | Update                                                       | Delete                                                |
| ---------------------------------------- | ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| operation                                | by posting an item (§B), from the requests page, a correction | every member                             | never; «Исправить» reverses and posts anew (EARS-942)        | never; «Сторнировать» (EARS-944)                      |
| directly entered item, not posted        | `finance-entry` (EARS-921)                                    | the two finance roles (EARS-925)         | `finance-entry`, by the status machine of spec 339           | a draft only; later it is refused with a reason       |
| accounts, projects, products, currencies | `platform-admin` or `finance-entry`                           | every member                             | as spec 338 allows per field                                 | archive and restore (EARS-963/964)                    |
| articles and groups                      | same roles                                                    | every member                             | name, group, allocable flag                                  | archive and restore (EARS-967)                        |
| purposes, purpose proposals              | same roles; a proposal — any member from the request form     | every member; the queue — the same roles | name, article; product rule `platform-admin` only            | archive and restore; a proposal is dismissed and kept |
| counterparties                           | any member inline; the same roles in the directory            | every member                             | rename; merge and undo (EARS-972/975); member link with #707 | archive and restore                                   |

Deliberately unsupported: any act on a request's payment or a reimbursement
(EARS-956, until #742); editing a posted operation in place; reversing a
reversal from a screen (EARS-951); correcting an operation's kind or who paid
(cancel and enter again); entering a
conversion of several steps; repaying a member's debt as one sum across several
requests (#630); bulk edits and export; merging anything but counterparties.

## Acceptance scenarios

On the acceptance stand, with synthetic data. Names and amounts below are
invented.

1. **Find an operation.** Any member opens `/p/finance/operations`, picks the
   group «Сервисы» on the left, a month and the account «Расчётный счёт». The
   list and the totals narrow. He reloads, then opens the copied link in
   another window: the same view. A link with a non-existent account says the
   account was not found and lists nothing. _(EARS-901, 902, 905, 907, 908, 914,
   918, 919)_
2. **Transfer and conversion.** A transfer between two accounts is one row
   «откуда → куда» and does not change the expense total; its fee does. With the
   account filter and no period, the net movement equals the balance on the
   overview. _(EARS-902, 903, 904, 907)_
3. **From a figure to its facts.** On the budget page he clicks the line of one
   article. The register opens on exactly its operations with a column that sums
   to the figure clicked. He changes the period: the rouble column takes its
   place. The runway is not a link. _(EARS-909, 910, 912)_
4. **Who sees what.** A member without finance roles opens a card: he sees the
   facts and that a document exists, not its content nor the note; there is no
   «Новая операция», no «Исправить» and no «Ждут проведения». _(EARS-906, 911,
   921, 925)_
5. **Enter an expense.** A holder of both roles enters 100.00 USD for «Пример
   сервиса», attaches a receipt and posts in one act; its card opens. The same
   entry without a receipt waits in «Ждут проведения» and is in no total. Entering
   it again shows the similar operation and asks. A double click creates one.
   _(EARS-921, 922, 924, 925, 927, 928, 931)_
6. **Every other kind.** He enters an income, a transfer, a one-step conversion
   and a contribution. The form offers no payment of a request and says that an
   expense a member paid himself is filed as a request. The card of a request's
   payment offers no correction and says why. _(EARS-922, 926, 956, 959)_
7. **Wrong article.** He changes only the purpose on an old foreign-currency
   payment that has later ones. It succeeds; the two articles change, and the
   balances, the spent total and the exchange result do not. _(EARS-945, 946, 947)_
8. **Directories.** A `finance-entry` holder opens the directories, creates the
   group «Сервисы» and moves an article into it; the register's left panel
   follows, past operations included. He archives and restores a project. An
   account with money on it cannot be archived. The old
   `/p/admin/finance/categories` address lands on articles. A member without
   the role can read and cannot edit. _(EARS-961…968)_
9. **Merge duplicates.** He merges «Пример ООО» into «ООО Пример»: the filter,
   the dashboard and the list show one name, and an old card says which record
   it was posted with. He undoes it: two names again. _(EARS-971…973, 975)_
10. **A slip in the amount.** In June he corrects a direct expense of March:
    1,000.00 RUB should have been 100.00, and the day was another one in March.
    He gives a reason. The register shows three linked rows, all in March, of
    which only the right one is counted: March's spent falls by 900.00, the
    balance rises by 900.00, June does not move. He cancels a duplicate direct
    entry: it is closed with the reason. _(EARS-941, 942, 944, 945, 947, 949)_
11. **An exchange and a spend on one day.** On 10 March 100 USD are bought for
    9,000 RUB, then 50 USD are spent; the spend costs 4,500 RUB. The purchase was
    really 9,500 RUB: after the correction the spend costs 4,750 RUB and nothing
    becomes unknown. Correcting the purchase to 40 USD, or cancelling it, is
    refused, naming the spend; cancelling a duplicate of it goes through.
    _(EARS-947, 948 «Cost»)_
12. **A debt repaid before this wave.** A member's 100 RUB expense and its
    reimbursement were reconstructed, and the reimbursement names no debt.
    Cancelling the only expense it covered is refused; cancelling one of two goes
    through, and nothing is owed. Another reimbursement names its 100 RUB expense
    but is dated the day before it: cancelling that expense is refused too.
    _(EARS-948 «Debts»)_
13. **The date of a foreign payment.** The only bill of 10 USD paid with 900 RUB
    is moved from 12 March to 10 March. It also goes through when another such
    bill was paid on 5 June, and so does cancelling a duplicate of it. In the
    register it is an expense of 900 RUB, with 10 USD beside it. _(EARS-903, 904,
    907, 948)_
14. **What has to wait.** 100 USD were bought for 9,000 RUB and 50 USD of them
    later sold for 5,000 RUB, a recorded gain of 500 RUB. Correcting the purchase
    to 9,500 RUB is refused, naming the sale; correcting its account goes
    through. Moving an old payment off an archived account is refused until the
    account is restored. _(EARS-946, 948 «Exchange results», «Archived
    accounts»; 964)_
15. **A request's payment cancelled before this wave.** The register shows the
    payment and its reversal, both marked and in no total. The card says that the
    payment was reversed, links to the request and offers no act. _(EARS-958)_
16. **Grouping and roubles.** Any member opens the register: operations stand
    under their months with subtotals. He switches to «по статьям», then to «нет»:
    the list rearranges at once, filters and the open card stay, the total is
    the same each time. 100 USD were bought for 9,000 RUB; a 10 USD subscription
    paid from them shows 900 ₽ beside it and counts as 900 ₽ in the total, the
    subtotal and the tree, as on the dashboard. An income of 50 USD shows «—» with the reason: the
    rouble total of income is withheld and says why, its 50 USD stay shown, and
    the expense total does not change. Those dollars are then sold for roubles:
    «курсовой результат» is withheld with the reason, as «Потрачено» is on the
    dashboard, and the expense total still stands. The income is found under
    «Доходы», both in the panel and in the grouping. A spend dated next week is
    listed with «впереди» and is in no total.
    _(EARS-905, 907, 912, 915…918, 920)_
17. **Entering beside the list.** He opens «Новая операция»: the form stands on
    the right and the list stays readable. He types an amount and clicks a row:
    the form asks before it is dropped. «Провести и ввести ещё» posts and opens
    an empty form. _(EARS-919, 931, 932)_

Verified by tests rather than by the owner: the section «Required proof»,
EARS-913, 930, 951 and 952; with their own issues EARS-953 (#708), EARS-969
(#519), EARS-977 (#705), EARS-974 and EARS-978 (#707).

## Order of the builds

#703 (the finance shell) → #737 → #389, and #738 → #384. Neither #518 nor #519
holds any of them: an operation without a request has no requested amount to
differ from.

- **#742 is outside this order.** It pays, reimburses, corrects and cancels what
  has a request, needs #389's correction act and the money facts of #518/#519,
  and starts with its own spec, written together with items 1–4 of #518. The
  rules drafted here before, and the cases they failed on, are on #742.
- **#666 after.** Wave 1 works without it. The price is EARS-930 — a new
  foreign-currency payment dated before one already recorded in the same pair is
  refused — and the third line of EARS-948.

Restoring an archived account (EARS-963) is the way out of the fourth line of
EARS-948 and belongs to #738. If #389 lands first, it brings the restore of
accounts with it.

**What wave 1 does not correct in one step**, each refused with its way out: an
exchange amount whose later resale already has a recorded exchange result
(#666); the kind of an operation and who paid it. **With no way inside wave 1:**
anything about a request's payment or a reimbursement, and so the currency or
amount of a debt already reimbursed (EARS-956, until #742); giving an article to
a recorded income (#340).

## Removed ids

EARS-923, 929, 943, 950, 954, 955 and 957 were removed on 2026-12-14, before any
go: they described paying, reimbursing, correcting and cancelling what has a
request, and moved to #742, whose spec takes ids of its own. The ids are retired,
not reused.

## Out of scope

- Paying a request or reimbursing a member from the new form, an expense entered
  directly as paid by a member, the correction and cancellation of these, and what
  becomes of the request — #742, with its own spec.
- Requested versus paid, the account owner, agent payouts — #518, #519.
- The project tree, codes and node budgets — #705, #706; the cost split — #708;
  «Команда» / «Подрядчики» and the member link — #707.
- Posting an earlier foreign-currency operation into the past — #666.
- Repaying a debt outside a request — #630.
- Reports, including articles for income — #340.
- Reconciling requests with payments — #739; planned payments — #372; plan
  versus actual by article — #740; the overview's read path — #420.
- Export, bulk edits, bank statements.

## Decisions taken with the go

Anton, in chat, 2026-12-14, answering a numbered list of five, put to him
in English, with «Го и да на все вопросы»
(“Go, and yes to all the questions”). Three of the five concern this spec:

| Asked                                                           | Answer and what it settles                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Go on the spec and the layout of the directories?               | Yes. This text is the frozen scope; §D may be built to the picked frame, except that #384 waits for the answer on the two drawn features left out («Design gate»)                                                                                                            |
| A wrong article, project or payee is fixed through «Исправить»? | Yes. Each fix leaves **three linked rows** — the old one, its reversal, the right one — and the totals of any period count only the right one (EARS-945, 946, 949). This covers operations without a request; for a request's payment no fix exists until #742. Settles #651 |
| Articles for income later, with #340?                           | Yes (EARS-926). The consequence is below                                                                                                                                                                                                                                     |

The other two were about other issues (#743, #746).

Whether the register shows amounts converted into one currency was answered by the owner's layout pick earlier that day: the rouble
column is on (EARS-912).

**Income before #340 has no article.** It is counted in full in every total, is
listed under «Доходы», and stands in the first P&L as one unnamed line.
**Wave 1 offers no way to give it an article afterwards**: «Исправить» changes a
purpose, and the module refuses a purpose on income. #340 has to bring both the
articles and a way to assign them to income already recorded; until it does, the
line stays unnamed. No income is being entered today; if it is expected to start
before #340, this is raised with the owner again.

**Accepted with the go, not asked separately.** These points were proposed by the
agents. They are in force as part of the approved spec; the owner was not asked
about them one by one, so none is cited as a decision of his own:

- an operation may exist without a request («Prior decisions»);
- the **purposes** directory (EARS-961): the list of screens in #735 does not
  name it;
- **conversion** among the kinds of entry (EARS-921): the approved list in #735
  names expense, income, transfer, contribution and the payment of a request;
- **one person filing, approving and posting in one act** (EARS-924);
- a correction belongs to the day of the operation, not of the fix, so a past
  month can change (EARS-947). A corrected article moves the amount from one
  article to the other and the month's sum stays; a corrected amount changes it;
- the split of delivery: the approved list puts the payment of a request into
  wave 1's entry screen, and this spec leaves it on the requests page; its
  correction and cancellation wait for #742 and its own spec, after #518/#519
  (EARS-956, 958, 959);
- the register opens grouped by month (EARS-915);
- the rouble value of an operation is the budget dashboard's, not the day's rate
  (EARS-912), and an unknown one withholds the total of its own kind (EARS-920);
- the other agent-proposed items marked in EARS-905, 928, 932, 963, 964 and 975.

**Settled in review after the go, by the lead.** The owner was not asked about
these either:

- an operation dated ahead is listed, but counted in no total per kind until its
  day, as on the dashboard (EARS-907, 912), and is left out of figure mode (EARS-910);
- an operation whose reversal is dated ahead counts until that day, as on the
  dashboard (EARS-907);
- a reversal dated before its original stands alone until the original's day: where
  the original counts in a total, it lowers the own-currency totals and the rouble
  sums are withheld, as on the dashboard (EARS-907);
- the recorded exchange result gives an operation no project, as on the dashboard
  (EARS-905);
- an address in figure mode whose values could not be computed says that the figure
  could not be opened (EARS-913);
- an expense's fee stands under the article of its purpose, as posting records it
  and the dashboard counts it; only fees without an article stand under «Комиссии к
  операциям» (EARS-917, 918);
- income stands under «Доходы» and not under «Без статьи», everywhere (EARS-905,
  916, 926);
- an unknown exchange result is shown as withheld (EARS-907, 920);
- a transfer or an exchange whose two sides are the same sum in the same currency
  writes it once (EARS-904; 2026-12-15, #737);
- a reversal answers the counterparty filter with the payee of the operation it
  reverses (EARS-905; 2026-12-15, #737);
- under a project filter, «курсовой результат» is that of the operations listed, not
  a line of the dashboard (EARS-907; 2026-12-15, #737);
- an account's money in, money out and net movement leave out a reversed operation
  and its reversal once both are dated today or earlier, and keep what is dated ahead
  (EARS-907; 2026-12-15, #737).

**Left out by the agents, the owner's answer pending.** Two features drawn on the
directories frame he picked are not in wave 1: (a) former names kept and
searchable after a rename, (b) suggested duplicates. The go was not asked about
them, so it is not cited as covering them. He was asked in chat on 2026-12-14;
the lead recommends adding (a) and deferring (b). The answer is needed before
#384 starts («Design gate»).
