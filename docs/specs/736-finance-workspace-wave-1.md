---
status: Draft
issue: 736
updated: 2026-12-14
---

# Finance workspace, wave 1: operations register, entry and correction, directories — spec (issue #736)

- **Issues:** #736 (this spec and its Stage-A pick), under #735 «finance
  workspace». Built by #737 (§A, the register), #389 (§B and §C for operations
  without a request), #742 (§B and §C for requests and reimbursements), #738 (§D, directories except counterparties) and #384 (§D, the
  counterparty directory and the purpose proposals).
- **Owner approval so far:** the eight-screen set and the wave order, Anton,
  2026-12-14, recorded on #735/#736. That approves **what** is built, not this
  text: the go on this spec is **not given yet**, and four questions inside it
  are with the owner («Open questions»).
- **Product source:** `docs/product/finance/340-product.md` US-1, US-12, US-27,
  US-37; `docs/product/finance/339-product.md` US-12, US-16, US-25, US-29,
  US-30; `docs/product/finance/338-product.md` US-28, US-29.
- **Amends, once the go is given:** spec 338 (EARS-314, 315, 324, 325, 326,
  328, 330, 332, 340), spec 339 (EARS-504, 505, 510, 516, 524, 528, 532, 535,
  543), spec 584 (EARS-716, 718). Each of
  those clauses carries a note pointing here and stays in force as written
  until the go.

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
  register opens those figures; it computes none of its own.
- **Spec 339 §B–§C, §H–§I, §K** — one intake spine, the status machine, the
  mark-paid and reimbursement acts, the contribution. Entry here is the
  `manual` source of that spine, not a second path.
- **Owner decisions on #115:** 32 (reading is open to every signed-in member),
  33 (two finance roles, no more), 34 (directories are edited by
  `platform-admin` or `finance-entry`), 18 (the recorded rate is the
  operation's own), 37 (marking a request paid needs no document).
- **Owner ruling, 2026-12-01** — a request keeps what was requested, the
  operation holds what was paid, and a difference between them is shown and
  closed explicitly, never by rewriting the request. Every clause of §B and §C
  obeys it; keeping the two amounts apart is #519's, closing a difference #739's.

**Assumption, not a ruling.** An operation may exist without a request; when
there is a request, the operation is linked to it. This was stated to the owner
with the plan on 2026-12-14 and he did not object. It has not been asked as a
question of its own, #630 touches the same ground, and the go on this spec is
where it is confirmed. §B depends on it.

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
as one row, totals per currency. Not inherited: its converted column on every
row (EARS-912 says why) and its editing of a recorded operation in place, which
contradicts spec 338 EARS-313. Accounting practice agrees with the second
point: a posted entry is corrected by a reversing entry and a new one, never by
overwriting. Merging directory records through an alias rather than rewriting
history is the same principle applied to a payee.

## Current behavior → replacement delta

| Today                                                                                                            | After wave 1                                                                                     |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| the overview shows the latest operations; `listRegister` takes a row limit and nothing else                      | `/p/finance/operations`: a filterable, sortable, paged list of every operation with a side card  |
| a dashboard line lists its operations in its own sheet (spec 584 EARS-718)                                       | the line opens the register on exactly those operations                                          |
| the module records every kind of operation, but only a request payment and a reimbursement have a screen         | one entry form for every kind                                                                    |
| `reverseOperation` exists with no screen, asks for no reason, and leaves the request or entry behind it «posted» | «Исправить» and «Сторнировать» on the operation card, reason required, the source item kept true |
| six reference tables under `/p/admin/finance/*`; counterparties have no screen                                   | one directories area inside the finance section, seven directories                               |
| articles are a flat list                                                                                         | groups and articles, two levels                                                                  |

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

**Open — no pick yet.** The layout of the three surfaces is prepared separately
under #736 on synthetic data, judged at the owner's 2560 px viewport, and
vendored into `design-source/finance/`. This spec fixes what each surface
shows, does and refuses; it deliberately fixes no layout beyond what the owner
asked for himself (the article tree on the left, filters, a table, a side card).
No markup starts before the pick is recorded on #736.

## Data model (lead-level engineering decisions)

Five additive migrations, one per building task. Only one migration may be in
flight in the repository at a time, so each task checks the open PRs first.

1. **Entry and correction of operations without a request (#389).**
   - `finance_intake_operation` — which operations an intake item has produced:
     item, operation (unique), and the counterparty **as it was when that
     operation was posted**. Backfilled from `finance_intake_item.operation_id`,
     a reversed one included: the table says what the item produced, not what is
     in force. The counterparty is stored here because it lives on the item and
     not on a posting: without it, correcting a payee would silently change what
     the replaced operation says. Every reading of an **operation's** payee takes
     it from here; the item's own payee is what was filed.
   - `finance_operation.reason` (text, nullable), `finance_operation.replaces`
     (the operation this one corrects, unique, nullable) and
     `finance_operation.day_order_of` (nullable; the first operation of the
     chain of corrections, EARS-947).
   - `finance_intake_item.entry_key` (unique, nullable; EARS-927) and
     `closed_by_reversal` (boolean, default false; EARS-944). An item closed by a
     reversal is excluded from the source-reference uniqueness for `manual` and
     `request` only.
   - **The posted-item trigger** (`finance_intake_document_retained`, migration 0011) admits exactly two changes of a `posted` item and checks the whole
     transition, not only that a reversal exists. _Correction:_ the status stays
     `posted`, and the new operation is in force and `replaces` the old one,
     which is reversed; only the fields EARS-945 lets change on that item and
     the posting facts may differ. _Release:_ the old operation is reversed,
     `operation_id` becomes null and the status becomes `refused` with
     `closed_by_reversal`; only the decision, the reason and that mark may
     differ. Kind, source, source reference, provenance and submitter never
     change. **In this migration both are admitted only for an item that is
     neither a request nor a reimbursement**; every other `posted` item stays
     immutable, as today.
   - **The document guards** follow «was ever posted» — a row in
     `finance_intake_operation` — instead of the status `posted`, so a released
     request keeps the receipts it had (spec 339 EARS-516). Both functions are
     amended from their latest text: `finance_document_link_retained` from
     migration **0019**, which lets a receipt follow the posting (EARS-545), and
     `finance_document_retained` from migration **0012**.
   - **Audit.** `finance_intake_operation` carries the audit columns and the
     capture trigger; every new column joins its table's trigger whitelist and
     `tools/lint/audit-coverage-allowlist.mjs`. The same holds for migrations 2,
     3 and 4.
   - One ledger lock, shared by every posting and exclusive for a correction or
     a cancellation, so that the check of EARS-948 reads a ledger nobody is
     writing.
2. **Requests and reimbursements (#742).**
   - `finance_intake_item.paid_by_item_id` (nullable, unique; EARS-943).
   - The posted-item trigger admits the two changes for requests and
     reimbursements as well. On a request a _correction_ may change the payment
     facts alone, never what was requested. A _release_ gives the status of
     EARS-943, and the payment facts and `paid_by_item_id` may differ too. A
     request answered «Оплачена другой операцией» is stored as `refused` with
     `paid_by_item_id` set and reads as paid, because the database allows the
     status `posted` only to an item with an operation of its own. A `posted`
     request whose operation was reversed earlier is therefore open to the
     release of EARS-954 and to nothing else.
   - A released request accepts new documents again.
3. **Article tree (#738).** `finance_category.is_group` (default false) and
   `parent_id`, with a check that a group has no parent. A trigger on
   `finance_category` and one on `finance_purpose`, each locking the row it
   refers to, hold the rest of EARS-965: a parent is a group, a group in use
   cannot become an article, and a purpose names an article.
4. **Counterparties (#384).** `finance_counterparty.retired_at` and
   `merged_into_id`, with a check against pointing at itself. A merge and its
   undo lock both records in id order and read them again under the lock
   (EARS-972).
5. **Register indexes (#737)**, only those the query plan on a large synthetic
   ledger shows are needed.

The account owner is not in this list: #519 brings the column. Neither are the
project tree and its codes (#705) or the counterparty's member link (#707).

## Requirements

Ids take the free block 901–999.

### A. The operations register (#737)

- **EARS-901.** The portal shall serve the operations register at
  `/p/finance/operations`, in the finance navigation, readable by every
  signed-in member with no finance role (spec 339 EARS-530), across the full
  width of the window.
- **EARS-902.** The register shall list **every** recorded operation, reversals
  and reversed operations included, one row per operation: date, kind, purpose
  with its article, counterparty, project (and product where there is one),
  account, amount, source, and the marks «сторно» / «сторнирована» / «без чека».
  A transfer, a conversion and a reimbursement are one row each, reading
  «откуда → куда».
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
  sides. For a payment with a member's own funds it is what the member paid, in
  the currency of the debt. This currency is **the operation's currency** for
  the totals of EARS-907 and for the `currency` filter; a conversion matches
  either of its two. WHERE the document was in another
  currency or for another amount, the row shall show the document's amount
  beside it. WHERE a member paid with their own funds, the account cell shall
  say so and name the member rather than show an empty account.
- **EARS-905.** The register shall filter by period, kind, article or article
  group, project, counterparty, account, currency, source, and free text.
  Filters combine with «and». The article panel shall offer the groups with
  their articles and «Без статьи», which holds every operation no posting of
  which carries an article — transfers, conversions, contributions and, until
  articles for income exist (EARS-926), income. _(period, project, article,
  account, currency and source are US-1's; counterparty and text are
  agent-proposed)_
- **EARS-906.** The text filter shall search the operation number, purpose,
  article, project, product and counterparty, and the note only for a reader
  allowed to see it (EARS-911). It shall never reveal by a match a field the
  reader cannot open.
- **EARS-907.** The register shall show totals for the whole filtered set, not
  for the page: expenses, income and contributions, separately per currency, by
  the currency of EARS-904. A bill of 10 dollars paid with 900 roubles is an
  expense of 900 roubles. A fee on any kind shall count as an expense. Transfers,
  conversions and reimbursements shall add nothing but their fee. **Only
  operations in force shall count**: a reversed operation and its reversal are
  listed, marked, and enter no total, as on the dashboard (spec 338 EARS-340).
  WHERE an account filter is set, the register shall also show money in, money
  out and the net movement of that account; with no other filter set, the net
  movement equals the account's balance.
- **EARS-908.** Filters, sorting, page, page size and the open card shall live
  in the address, so that a reload or a copied link gives the same view. The
  contract other screens link into is:

  | Parameter                                       | Value                                                                     |
  | ----------------------------------------------- | ------------------------------------------------------------------------- |
  | `from`, `to`                                    | inclusive dates, `YYYY-MM-DD`                                             |
  | `kind`                                          | `expense` `income` `transfer` `conversion` `contribution` `reimbursement` |
  | `article`                                       | an article or group id, or `none`                                         |
  | `project`, `product`, `counterparty`, `account` | the record's id; `none` for `project` and `counterparty`                  |
  | `currency`, `source`                            | a currency code; a source of spec 338 EARS-316                            |
  | `q`                                             | text                                                                      |
  | `sort`, `page`, `size`                          | default: date descending, then number descending; size 50, 100 or 200     |
  | `op`                                            | the operation whose card is open                                          |
  | `figure`, `cur`                                 | a figure of EARS-909; the currency the dashboard was showing it in        |

  Changing a filter shall replace the address rather than add a step to the
  browser's history. IF a value names nothing that exists, THEN the register
  shall say which filter was not found and show no rows for it; it shall never
  drop the filter and show a wider list. A merged counterparty's id shall
  resolve to the surviving record (EARS-973).

- **EARS-909.** WHEN a member opens a dashboard figure of this table, the
  register shall open in **figure mode**: the figure's own period, project,
  grouping and currency, and one extra column with what each operation
  contributes to that figure, taken from the dashboard's own reading (spec 338
  §D–§E).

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
  **No other figure is a link**: the limit, the remainder, «owed to members» and
  cash at cost are balances converted once at the latest rate, so rows at their
  own days' rates would not sum to them (EARS-722 item 2); «paid out» and net
  burn subtract one set from another; shares, averages, the runway and points of
  the cumulative chart are not sums of rows. A figure added to the dashboard
  later is not a link until it has a row here.

- **EARS-910.** WHILE in figure mode, the register shall name the figure it was
  opened from and shall say that fully reversed pairs are left out, because the
  dashboard leaves them out. WHEN a filter is changed by hand, the register
  shall leave figure mode and drop the extra column. The contract shall admit
  an operation contributing a part of its value (#708) and the classes
  «Команда», «Подрядчики» and «Выплата без получателя» (#707) without changing
  its existing parameters.
- **EARS-911.** The operation card shall show every fact of the operation: the
  fields of its row, the fee, the recorded rate of each conversion step, who
  posted it and when, the linked request where there is one, its documents, and
  its correction history in both directions (EARS-949). The note shall be shown to its author and the finance roles only, and the **content** of a document
  only to those spec 339 EARS-523 admits; everyone else sees that a document
  exists. A link to a request opens it on the requests page.
- **EARS-912.** Outside figure mode the register shall show every amount in its
  own currency only, with no converted column and no total across currencies.
  _(**proposed - owner decision pending**, question 4)_
- **EARS-913.** Filtering, sorting, paging and the totals of EARS-907 shall be
  computed by the database, and one page request shall fetch a number of rows
  bounded by the page size however large the ledger is. The register shall not
  be built on the read path that replays the whole ledger (#420). Figure mode
  is the one exception: it runs the dashboard's existing replay once, as the
  dashboard itself does for the same figure.
- **EARS-914.** The register shall have its own empty ledger, nothing-found,
  loading and error states; «nothing found» shall offer to clear the filters.

### B. Operation entry (#389, #742)

A clause with no mark is built by #389; _(built by #742)_ marks those that need a
request or a reimbursement. Until #742 lands, requests are paid and members
reimbursed from the requests page, as today.

- **EARS-921.** The register shall offer «Новая операция» to a holder of
  `finance-entry` or `finance-approve`, with these kinds: expense, income,
  transfer, conversion and contribution. Payment of a request and reimbursement
  to a member join them with EARS-923. A session without either role shall not see it and shall be
  refused by the module however the address is reached (spec 339 EARS-501).
- **EARS-922.** An operation entered here shall be an intake item with the
  source `manual` (spec 339 EARS-503) and may exist without a request
  _(assumption, see «Prior decisions»)_. The form shall ask only what the kind
  needs: transfer, conversion and contribution are booked on «Фонд BBM» and do
  not ask for a project; a conversion takes both amounts as they happened and
  one step; a contribution follows spec 339 §K.
- **EARS-923.** _(built by #742)_ WHEN the kind «payment of a request» is chosen, the form shall
  offer the requests waiting for payment and open the existing «Отметить
  оплату» act on the chosen one (spec 339 EARS-533/543): actual amount, date,
  account, fee and an optional document. The actual amount is recorded beside
  the requested one and never in its place (EARS-929). WHEN «reimbursement to a member» is
  chosen, it shall offer the open debts and open «Отметить возврат» (spec 339
  EARS-544/568). Neither shall create a second intake item for the same
  payment.
- **EARS-924.** Filing shall need `finance-entry` and posting
  `finance-approve`, as today. WHERE one person holds both, the form shall
  offer one act that files, approves and posts, with that person recorded as
  filer, decider and poster. This extends spec 339 EARS-510/524 from requests
  to `manual` items and weakens no other gate.
- **EARS-925.** IF a directly entered operation has no document ready, THEN the
  system shall keep it filed and unposted (spec 339 EARS-506; decision 37
  covers requests only). Filed, unposted operations shall be listed in the view
  «Ждут проведения» of the register page, for the two finance roles only, with
  what each is waiting for. They are not operations yet: they are in no total
  and no other reader's list. No separate `/p/finance/intake` page is built.
- **EARS-926.** The income form shall ask for no article, and an income shall
  be listed under «Без статьи». _(**proposed - owner decision pending**,
  question 3)_
- **EARS-927.** The form shall send a key generated when it is opened, unique in
  the ledger's intake. WHEN the same key arrives again — a double click, a
  retry after a lost answer — the system shall record nothing and answer with
  the item already created.
- **EARS-928.** WHEN the operation being entered has the same kind, account,
  currency and amount as a recorded or waiting one dated within three days of
  it, the form shall show that one and ask for a confirmation; it shall never
  refuse. Payments of requests count too: the likely mistake is entering by hand
  what a request already paid. _(agent-proposed)_
- **EARS-929.** _(built by #742)_ WHERE the amount paid on a request differs from the amount
  requested, in the same currency or not, the system shall post what was paid,
  leave the request's amount as it was filed, and show the difference on the
  request and on the operation's card. Neither amount shall be changed to fit
  the other. The shape of the two amounts is #519's and is not defined here a
  second time; #519 lands before #742 («Order of the builds»), and until then the
  requests page refuses such a payment, as today. Closing a difference
  is #739's.
- **EARS-930.** IF a **new** foreign-currency operation is dated before an
  operation of the same currency pair that is in force, THEN the system shall
  refuse it with the readable message of spec 339 EARS-543, **until #666
  lands**. A fully reversed operation shall not count, neither by its own date
  nor by its reversal's. The form shall not suggest changing the date to get
  past it. A correction is not a new operation and follows EARS-948 instead.
- **EARS-931.** WHEN an operation is posted, the form shall close onto the
  register with the new operation's card open. WHEN it is refused, the form
  shall keep everything entered and name the field at fault.

### C. Correction (#389, #742)

Marked as in §B.

One algorithm serves every correction and every cancellation: **reverse, post
the replacement in the same place, then check that nothing else in the ledger
became untrue.** The clauses below state its parts.

- **EARS-941.** The card of an operation in force shall offer a
  `finance-approve` holder two acts: **«Исправить»** — the money moved, but
  something was recorded wrongly — and **«Сторнировать»** — it did not happen,
  or it was entered twice. Both shall require a reason. An operation that is a
  reversal or already has one shall offer neither.
- **EARS-942.** WHEN «Исправить» is confirmed, the system shall, in one
  transaction, reverse the operation exactly (spec 338 EARS-314), post a new one
  from the corrected values, and point the intake item behind it at the new
  one. The item shall stay posted throughout. IF any part fails, THEN nothing shall change.
- **EARS-943.** _(built by #742)_ WHEN «Сторнировать» is confirmed on the payment of a request,
  whether the request was filed before the payment or as already paid, the
  system shall ask what is true of the request now, shall preselect nothing, and
  shall do one of three things in the same transaction. _(**proposed - owner
  decision pending**, question 1)_
  - **«Ещё не оплачена»** — the request goes back to where it stood before the
    payment: approved, or submitted when the payment itself was the approval or
    the request was filed as already paid. Payment facts entered by the payment
    are cleared; those the submitter filed stay, to be edited as usual.
  - **«Оплачена другой операцией»** — the approver picks the expense that really
    paid it: an operation in force, entered directly or reconstructed, that no
    other request rests on. The request reads as paid by that operation and
    stays so through its later corrections, and that operation's card names the
    request. Nothing the request asked for is changed to match that operation; a
    difference is shown (EARS-929).
  - **«Не нужна»** — the request is closed with the reason given.
- **EARS-944.** WHEN «Сторнировать» is confirmed on an operation that is not the
  payment of a request — entered directly or reconstructed — the system shall
  close the item behind it with the reason. Any item closed
  with no payment behind it, a request included, shall read «закрыта после
  сторно» and never as a refused request. It shall free its source link for a
  new `manual` or `request` item, so a mistaken cancellation can be put right by
  entering the payment again with its real link; a `backfill` item keeps its
  reference, or a resumed reconstruction would post it twice. WHERE the operation
  of such an item was reversed before this wave, its card shall offer this closing
  and nothing else.
- **EARS-945.** «Исправить» shall let these change: the date; the document's
  amount and currency; the paid amount; the account, or both accounts of a
  transfer or conversion; the fee; the purpose, project and product; the
  counterparty; the contributor of a contribution. Where an operation has one
  amount, that amount is corrected, so 1,000.00 typed for 100.00 becomes 100.00.
  The submitter, the source
  link, the provenance, the kind, and whether the company or a member paid shall
  be shown and not editable: a mistake there is put right by «Сторнировать» and
  a new entry. Product rules apply to a new purpose (spec 338 EARS-320), and a
  value chosen anew shall not be archived.
- **EARS-946.** The replacement shall **copy whatever was not changed**. WHERE
  the date and the amounts and currencies of the exchange are unchanged — a
  correction of the purpose and with it the article, the project, the product,
  the counterparty, the account or the fee — its conversion steps and recorded
  exchange result shall be taken over as they are and nothing computed again.
  Otherwise the exchange result of the corrected operation shall be computed
  from the operations that stand before its place. What is copied is taken from
  the operation being corrected, not from the item behind it. An unchanged
  value archived since shall not block the correction. _(correcting a label through this act:
  **proposed - owner decision pending**, question 2; settles #651 if accepted)_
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
  nothing, and name the first operation concerned and the way out:

  | Must still hold                                                                                                                                                                                                                                                                                                               | Way out it names                                                                                             |
  | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
  | **Cost.** No budget value or figure that was known becomes unknown: a later spend does not lose the money it was paid from.                                                                                                                                                                                                   | correct or cancel the later spend first, or enter the missing exchange                                       |
  | **Debts.** Every reimbursement, posted or waiting, still finds its debt. One that names the debt: the debt is in force, stands before it, and has the same member, currency and amount. One that names none, as reconstructed ones may: the member's debt in that currency is at no point below zero where it was not before. | cancel the reimbursement, correct, mark the reimbursement again                                              |
  | **Exchange results.** No later operation in force would get another exchange result than without the change, because recorded results are never rewritten (spec 338 EARS-319).                                                                                                                                                | cancel the later operations of the pair, latest first, correct, enter them again; not needed once #666 lands |
  | **Archived accounts.** No archived account's balance changes.                                                                                                                                                                                                                                                                 | restore the account, correct, move the money off it, archive it again                                        |

  The third line replaces, for both acts, today's refusal whenever any later
  operation of the pair exists: roubles paid for foreign bills carry no exchange
  result, so such payments do not block each other.

- **EARS-949.** Every reversal and every replacement shall stay in the register
  and shall show, in both directions, what it reverses, replaces or is replaced
  by, with the reason, the author, and the time the correction was made, since
  its date says only which day it corrects. The replaced operation shall go on
  showing the facts it was posted with, its counterparty included. A correction
  therefore leaves three linked rows, two of them marked as not counted.
- **EARS-950.** _(built by #742)_ Cancelling a reimbursement shall close it and reopen the debt. A
  reimbursement has no «Исправить»: it is cancelled and marked again. A debt
  that has been reimbursed may still have its label, its counterparty, or its
  date up to the reimbursement corrected; its member, currency and amount wait
  for the reimbursement to be cancelled (EARS-948).
- **EARS-951.** The system shall refuse to reverse a reversal of an operation
  that came from an intake item, and no screen shall offer it; the way back is
  EARS-944's new entry, or paying the returned request again. This narrows spec
  338 EARS-315, which allowed it when no item stood behind an operation.
- **EARS-952.** A correction of where a cost is **attributed** — the split, the
  hours rule, the work period — is not this act: it stays spec 339 EARS-571 and
  touches no posting. «Исправить» shall offer no field for it.
- **EARS-953.** _(built by #708)_ WHERE an operation carries such an
  attribution, «Исправить» shall carry it over unchanged unless the booked
  project itself changes, and shall then ask for it again.
- **EARS-954.** _(built by #742)_ **A request whose payment is already reversed.** The system
  shall read «in force» from the ledger and never from the item's status. WHILE
  the operation a request points at is reversed, or the operation it is paid by
  (EARS-943) is cancelled, the request shall read **«Оплата сторнирована»**:
  listed with the requests that need a decision, neither as paid nor as a debt
  to a member, and refused by «Отметить оплату» and «Отметить возврат». It shall
  offer a `finance-approve` holder the question of EARS-943 with its three
  answers and a reason. This covers requests whose payment was reversed before this spec and
  entered again as a separate operation: the approver picks that operation under
  «Оплачена другой операцией». No migration answers for him.
- **EARS-955.** _(built by #742)_ WHEN «Исправить» is confirmed on the payment of
  a request, the act shall correct **the operation and never the request**: the
  amount and currency requested, the purpose, project, product and payee stay as
  they were filed, the corrected values stand on the new operation, and the
  request shows the difference where there is one. Only the payment facts the
  item carries — the date, the account, the amount paid and the fee — follow the
  correction. The request stays paid throughout and never shows as payable.
- **EARS-956.** WHILE #742 is not built, the card of an operation that pays a
  request or reimburses a member shall show no act and say why: «Исправление
  оплаты заявки и возврата сотруднику появится позже». The module shall refuse
  both acts on it with that reason however it is reached. IF the check of
  EARS-948 names such an operation as the one to cancel first, THEN the refusal
  shall say that this way out is not available yet. #742 removes this clause
  together with its test.
- **EARS-957.** _(built by #742)_ An expense entered directly may be paid with a
  member's own funds, and «Отметить возврат» shall accept the debt it leaves as
  it accepts a request's. Until then the form shall name a company account only,
  and an own-funds expense is filed as a request, where it can be reimbursed
  today.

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
  (EARS-948).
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
  duplicate, THEN the system shall refuse. Of two merges made at once, the
  second shall be judged by what the first one left, so no chain and no circle
  can form.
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

- **For EARS-942…948, the general one.** In #389 for operations without a request,
  in #742 for the rest. For every kind of operation and every field of EARS-945: after the act, every balance, the current-money total and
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
  the owner with question 2 reopened; it does not ship a version that
  recomputes.)_
- **For EARS-947.** Totals by month, on the register and on the dashboard, after
  correcting a March payment in June: March holds the corrected value once, June
  does not move. The same with a later operation of the pair dated ahead of
  today. With the shipped reversal date both cases fail.
- **For EARS-948.** Each line of the table: an act it refuses with nothing
  changed, and the nearest act it allows (scenarios 13…17 in #389, 10 and 19 in
  #742). The check itself is whole in #389: it reads requests and reimbursements
  already in the ledger, though it cannot yet act on them.
- **For EARS-956 (#389).** Both acts are refused on a request's payment and on a
  reimbursement, by the module and by the trigger, and nothing changes.
- **For EARS-943/955 (#742).** After a failure at every intermediate point, the request
  is either as before or in its new state, and a corrected one is never listed
  as payable.
- **For EARS-929/943/955 (#742).** After a payment of another amount, after every
  correction of a request's payment and after each answer of EARS-943, the
  amount, currency, purpose, project, product and payee of the request equal
  those filed.
- **For the amended triggers.** A posted item whose operation is reversed admits
  the two transitions and refuses any other update: in #389 for an item without a
  request, whose receipt can be neither deleted nor detached after it is closed;
  in #742 for a request and a reimbursement, where a returned request also takes
  a new receipt.
- **For EARS-909.** For each `figure`, in the budget's currency and in another
  display currency, the rows sum to the figure, a partly repaid debt included.
- **For EARS-913.** On a ledger far larger than the acceptance seed, one page
  request fetches a bounded number of rows.
- **For EARS-973.** Dashboard totals before and after a merge are equal, and
  only the two payee lines become one. Two merges at once leave no chain and no
  circle.

## CRUD check (task-cycle stage 1a)

| Resource                                 | Create                                                    | Read                                     | Update                                                       | Delete                                                |
| ---------------------------------------- | --------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------- |
| operation                                | by posting an item (§B), a request payment, a correction  | every member                             | never; «Исправить» reverses and posts anew (EARS-942)        | never; «Сторнировать» (EARS-943/944)                  |
| directly entered item, not posted        | `finance-entry` (EARS-921)                                | the two finance roles (EARS-925)         | `finance-entry`, by the status machine of spec 339           | a draft only; later it is refused with a reason       |
| accounts, projects, products, currencies | `platform-admin` or `finance-entry`                       | every member                             | as spec 338 allows per field                                 | archive and restore (EARS-963/964)                    |
| articles and groups                      | same roles                                                | every member                             | name, group, allocable flag                                  | archive and restore (EARS-967)                        |
| purposes, purpose proposals              | same roles; a proposal — any member from the request form | every member; the queue — the same roles | name, article; product rule `platform-admin` only            | archive and restore; a proposal is dismissed and kept |
| counterparties                           | any member inline; the same roles in the directory        | every member                             | rename; merge and undo (EARS-972/975); member link with #707 | archive and restore                                   |

Deliberately unsupported: editing a posted operation in place; reversing a
reversal from a screen (EARS-951); correcting an operation's kind or who paid,
the company or a member (cancel and enter again); entering a
conversion of several steps; repaying a member's debt as one sum across several
requests (#630); bulk edits and export; merging anything but counterparties.

## Acceptance scenarios

On the acceptance stand, with synthetic data. Names and amounts below are
invented. Scenarios 7, 9, 10, 18, 19 and 20 are #742's; the other scenarios of
§B and §C are #389's.

1. **Find an operation.** Any member opens `/p/finance/operations`, picks the
   group «Сервисы» on the left, a month and the account «Расчётный счёт». The
   list and the totals narrow. He reloads, then opens the copied link in
   another window: the same view. A link with a non-existent account says the
   account was not found and lists nothing. _(EARS-901, 902, 905, 907, 908, 914)_
2. **Transfer and conversion.** A transfer between two accounts is one row
   «откуда → куда» and does not change the expense total; its fee does. With the
   account filter and no period, the net movement equals the balance on the
   overview. _(EARS-902, 903, 904, 907)_
3. **From a figure to its facts.** On the budget page he clicks the line of one
   article. The register opens on exactly its operations with a column that sums
   to the figure clicked. He changes the period: the column disappears. The
   runway is not a link. _(EARS-909, 910, 912)_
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
   and a contribution. The card of a request's payment offers no correction and
   says why. _(EARS-922, 926, 956)_
7. **Correct a payment.** In June he corrects the account of a request paid in
   March and moves its date to another day of March, with a reason. The request stays paid with the new facts; the
   register shows three linked rows, all in March, of which only the right one
   is counted; June's totals do not move. _(EARS-941, 942, 947, 949, 955)_
8. **Wrong article.** He changes only the purpose on an old foreign-currency
   payment that has later ones. It succeeds; the two articles change, and the
   balances, the spent total and the exchange result do not. _(EARS-945, 946, 947)_
9. **The payment did not happen.** He marks the wrong request paid straight from
   «Ждёт решения», cancels it, answers «Ещё не оплачена», and it waits for a
   decision again. An approved one returns to «К оплате», and he pays it again.
   A request filed as already paid is asked about too. _(EARS-943, 951)_
10. **Reimbursed debt.** A member's payment recorded as 100.00 RUB was really
    120.00, and it is reimbursed. Correcting the amount is refused; he cancels
    the reimbursement, the debt is open again, corrects it to 120.00 and marks
    the reimbursement of 120.00. Spent is 120.00 and nothing is owed; the request
    reads as filed for 100.00 and paid 120.00. _(EARS-948, 950, 955)_
11. **Directories.** A `finance-entry` holder opens the directories, creates the
    group «Сервисы» and moves an article into it; the register's left panel
    follows, past operations included. He archives and restores a project. An
    account with money on it cannot be archived. The old
    `/p/admin/finance/categories` address lands on articles. A member without
    the role can read and cannot edit. _(EARS-961…968)_
12. **Merge duplicates.** He merges «Пример ООО» into «ООО Пример»: the filter,
    the dashboard and the list show one name, and an old card says which record
    it was posted with. He undoes it: two names again. _(EARS-971…973, 975)_
13. **A slip in the amount.** A direct expense of 1,000.00 RUB should have been
    100.00. He corrects the amount: spent falls by 900.00, the balance rises by
    900.00, the month is the same.
    He cancels a duplicate direct entry: it is closed with the reason.
    _(EARS-944, 945, 947)_
14. **An exchange and a spend on one day.** On 10 March 100 USD are bought for
    9,000 RUB, then 50 USD are spent; the spend costs 4,500 RUB. The purchase was
    really 9,500 RUB: after the correction the spend costs 4,750 RUB and nothing
    becomes unknown. Correcting the purchase to 40 USD, or cancelling it, is
    refused, naming the spend; cancelling a duplicate of it goes through.
    _(EARS-947, 948 «Cost»)_
15. **A debt repaid before this wave.** A member's 100 RUB expense and its
    reimbursement were reconstructed, and the reimbursement names no debt.
    Cancelling the only expense it covered is refused; cancelling one of two goes
    through, and nothing is owed. _(EARS-948 «Debts»)_
16. **The date of a foreign payment.** The only bill of 10 USD paid with 900 RUB
    is moved from 12 March to 10 March. It also goes through when another such
    bill was paid on 5 June, and so does cancelling a duplicate of it. In the
    register it is an expense of 900 RUB, with 10 USD beside it. _(EARS-903, 904,
    907, 948)_
17. **What has to wait.** 100 USD were bought for 9,000 RUB and 50 USD of them
    later sold for 5,000 RUB, a recorded gain of 500 RUB. Correcting the purchase
    to 9,500 RUB is refused, naming the sale; correcting its account goes
    through. Moving an old payment off an archived account is refused until the
    account is restored. _(EARS-946, 948 «Exchange results», «Archived
    accounts»; 964)_
18. **A payment reversed long ago.** A request whose payment was reversed before
    this wave, with the right payment standing as a separate operation, reads
    «Оплата сторнирована». He picks that operation; the request reads paid by
    it, and the operation's card names the request. _(EARS-943, 954)_
19. **The date of a debt.** A request a member paid with 100 USD on 1 April was
    reimbursed on 5 April. The date of the payment can be corrected to 30 March or
    to 5 April; 7 April is refused, naming the reimbursement. The same in roubles.
    _(EARS-948 «Debts», 950, 955)_
20. **Pay and reimburse from the form.** He pays a request and reimburses a member
    from «Новая операция»; the request moves to «Оплачено» and no second entry
    appears. A request for 120.00 RUB paid with 110.00 RUB shows both amounts. A
    request for 1,000.00 RUB paid with 100.00 and marked paid with 1,000.00 is
    corrected: the operation says 100.00, the request still says 1,000.00
    requested, and the difference is shown. An expense entered directly as paid
    with a member's own funds can be reimbursed. He corrects the purpose of a
    request's payment: the request still shows the one it was filed with.
    _(EARS-923, 929, 955, 957)_

Verified by tests rather than by the owner: the section «Required proof»,
EARS-913, EARS-930; with their own issues EARS-953 (#708), EARS-969
(#519), EARS-977 (#705), EARS-974 and EARS-978 (#707).

## Order of the builds

#703 (the finance shell) → #737 → #389 → #742, #519 → #742, and #738 → #384. Two
outside edges:

- **#519 before #742, a hard order; #389 does not wait for it.** An operation
  without a request has nothing to differ from, so recording current payments
  needs neither #519 nor #518. For a request, until the requested amount is
  stored apart from the paid one, a payment of another amount, or a correction of
  one, can only be refused or written over the request, and the second is ruled
  out by the owner. #519 in turn waits for the shapes #518 decides. #742 needs
  four things from it:
  - the requested amount and currency left alone by a payment, and the actual amount
    beside them, writable by the payment and by a correction;
  - for a bill in another currency than the account's, the bill's actual amount
    as well as what left the account: three amounts, not two;
  - «Отметить оплату» and «Отметить возврат» (spec 339 EARS-533/543/544)
    accepting a same-currency amount that differs from the requested one;
  - a member's debt, and so its reimbursement, equal to the amount paid and not
    to the amount requested (spec 339 EARS-513/528).
- **#666 after.** Wave 1 works without it. The price is EARS-930 — a new
  foreign-currency payment dated before one already recorded in the same pair is
  refused — and the third line of EARS-948.

Restoring an archived account (EARS-963) is the way out of the fourth line of
EARS-948 and belongs to #738. If #389 lands first, it brings the restore of
accounts with it.

**What wave 1 does not correct in one step**, each refused with its way out: an
exchange amount whose later resale already has a recorded exchange result
(#666); the member, currency or amount of a debt already reimbursed; the kind of
an operation and who paid it. Until #742, also anything about a request's payment
or a reimbursement (EARS-956). **With no way inside wave 1:** giving an article to
a recorded income (question 3).

## Out of scope

- The layout of the three surfaces — the Stage-A pick on #736.
- Requested versus paid, the account owner, agent payouts — #518, #519.
- The project tree, codes and node budgets — #705, #706; the cost split — #708;
  «Команда» / «Подрядчики» and the member link — #707.
- Posting an earlier foreign-currency operation into the past — #666.
- Repaying a debt outside a request — #630.
- Reports, including articles for income — #340 (question 3).
- Reconciling requests with payments — #739; planned payments — #372; plan
  versus actual by article — #740; the overview's read path — #420.
- Export, bulk edits, bank statements.

## Open questions

Four questions are with the owner. The recommended option is written into the
clauses named below so that the spec reads whole, but **none of them is
decided**. Each row says what a different answer would change.

| #   | Question                                                                                                          | Written in as                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                            | Another answer changes                                                                                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A payment is cancelled because it did not happen. What becomes of its request, also of one filed as already paid? | the system asks each time: not paid yet, paid by another operation, or not needed. Alternatives: always back to the queue, which shows a duplicate or an already paid request as payable; always closed, which loses a vendor still to be paid                                                                                                                                                                                            | proposed - owner decision pending | EARS-943 and EARS-954 (the question and its answers), the closing sentence of EARS-944, EARS-951 (the way back), `paid_by_item_id` and the release transition in migration 2, the proof for EARS-943, product US-30; scenarios 9 and 18; all of it #742's, so #389 does not wait for this answer. Not EARS-955: a corrected payment keeps its request paid under every answer |
| 2   | How is a wrong article, project or payee on a recorded operation fixed?                                           | by the same «Исправить». Each fix leaves **three linked rows** — the old one, its reversal, the right one — on the day of the operation, not of the fix; the totals of any period count only the right one, so in a past month the amount moves from one article to the other and the sum stays. A request behind the operation keeps what it was filed with. Alternatives: a label laid over the old entry, one row; not possible at all | proposed - owner decision pending | a label: EARS-945, 946, 949 and 953, the proof for EARS-946, scenario 8, and spec 338 EARS-313 and 332. Not possible: purpose, project, product and counterparty leave EARS-945, and EARS-946, 950, 953 and scenario 8 change with them. EARS-947/948 stay either way, because money corrections need them. Decides #651                                                      |
| 3   | Does income get articles now?                                                                                     | no, they come with the reports (#340). Alternative: now                                                                                                                                                                                                                                                                                                                                                                                   | proposed - owner decision pending | EARS-926, «Без статьи» in EARS-905, EARS-945 for an income, EARS-965, the CRUD table; and not the form alone: articles and purposes must tell income from expense, the module must accept a purpose on income, which it refuses today, and spec 338 EARS-327 and migration 3 change with it                                                                                   |
| 4   | Does the register show amounts converted into one currency?                                                       | only when opened from a dashboard figure. Alternative: always, at the Bank of Russia rate, which shows a second number for a spend the dashboard already values differently                                                                                                                                                                                                                                                               | proposed - owner decision pending | EARS-907 (a total across currencies), EARS-910 (what leaving figure mode drops), EARS-912, scenario 3, and the read path of EARS-913, which would need a rate source that brings no replay back                                                                                                                                                                               |

**Consequence of question 3 as proposed.** Income recorded before #340 has no
article. It is counted in full in every total, is listed under «Без статьи», and
stands in the first P&L as one unnamed line. **Wave 1 offers no way to give it
an article afterwards**: «Исправить» changes a purpose, and the module refuses a
purpose on income. #340 would have to bring both the articles and a way to
assign them to income already recorded; until it does, the line stays unnamed.
Waiting is recommended because no income is being entered today. If income is
expected to start before #340, the answer should be «now».

To be confirmed at the go, not asked as questions and **not recorded as the
owner's decisions**:

- an operation may exist without a request («Prior decisions»);
- the **purposes** directory (EARS-961): the approved list in #738 does not name
  it;
- **conversion** and **repaying a member** among the kinds of entry (EARS-921):
  the approved list in #735 names expense, income, transfer, contribution and
  the payment of a request;
- **one person filing, approving and posting in one act** (EARS-924);
- a corrected payment keeps its request paid (EARS-955), also when the corrected
  amount differs from the requested one: the difference is shown, and closing it
  is #739's;
- a correction belongs to the day it corrects, so a past month can change
  (EARS-947);
- the split of delivery: entry and correction without a request first (#389),
  requests and reimbursements after #519 (#742), and what is not possible in
  between (EARS-956, 957);
- the other agent-proposed items marked in EARS-905, 928, 963, 964 and 975.
