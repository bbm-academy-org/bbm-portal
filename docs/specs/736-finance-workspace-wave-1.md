---
status: Draft
issue: 736
updated: 2026-12-14
---

# Finance workspace, wave 1: operations register, entry and correction, directories — spec (issue #736)

- **Issues:** #736 (this spec and its Stage-A pick), under #735 «finance
  workspace». Built by #737 (§A, the register), #389 (§B and §C, entry and
  correction), #738 (§D, directories except counterparties) and #384 (§D, the
  counterparty directory and the purpose proposals).
- **Owner approval so far:** the eight-screen set and the wave order, Anton,
  2026-12-14, recorded on #735/#736. That approves **what** is built, not this
  text: the go on this spec is **not given yet**, and four questions inside it
  are with the owner («Open questions»).
- **Product source:** `docs/product/finance/340-product.md` US-1, US-12, US-27,
  US-37; `docs/product/finance/339-product.md` US-12, US-16, US-25, US-29,
  US-30; `docs/product/finance/338-product.md` US-28, US-29.
- **Amends, once the go is given:** spec 338 (EARS-315, 324, 326, 330, 332),
  spec 339 (EARS-504, 505, 510, 524, 528, 532), spec 584 (EARS-718). Each of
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

Two facts of the shipped code shape §C. A posted intake item is immutable by a
database trigger (migration 0011), so reversing an operation cannot release or
re-point the item behind it until that trigger is amended. And a conversion
cannot be reversed while a later active operation of the same currency pair
exists, nor can an earlier one be posted after it
(`src/lib/finance/fx-pool-locks.ts`); #666 owns lifting that.

## Design gate (stage 1b)

**Open — no pick yet.** The layout of the three surfaces is prepared separately
under #736 on synthetic data, judged at the owner's 2560 px viewport, and
vendored into `design-source/finance/`. This spec fixes what each surface
shows, does and refuses; it deliberately fixes no layout beyond what the owner
asked for himself (the article tree on the left, filters, a table, a side card).
No markup starts before the pick is recorded on #736.

## Data model (lead-level engineering decisions)

Four additive migrations, one per building task. Only one migration may be in
flight in the repository at a time, so each task checks the open PRs first.

1. **Entry and correction (#389).**
   - `finance_intake_operation` — which operations an intake item has produced:
     item, operation (unique), and the counterparty **as it was when that
     operation was posted**. Backfilled from `finance_intake_item.operation_id`,
     which keeps pointing at the operation currently in force. The counterparty
     is stored here because it lives on the item and not on a posting: without
     it, correcting a payee would silently change what the replaced operation
     says.
   - `finance_operation.reason` (text, nullable), `finance_operation.replaces`
     (the operation this one corrects, unique, nullable) and
     `finance_operation.day_order_of` (nullable; EARS-947).
   - `finance_intake_item.entry_key` (unique, nullable; EARS-927) and
     `finance_intake_item.closed_by_reversal` (boolean, default false;
     EARS-944), the latter excluded from the source-reference uniqueness for
     `manual` and `request` only.
   - The migration-0011 trigger amended: a posted item may change only in the
     transaction shape of EARS-942 and EARS-943, that is, when the operation it
     points at has a reversal. The migration-0014 document guard amended so
     that an item that was ever posted keeps its documents whatever its status
     becomes (spec 339 EARS-516).
2. **Article tree (#738).** `finance_category.is_group` (default false) and
   `parent_id`, with a check that a group has no parent.
3. **Counterparties (#384).** `finance_counterparty.retired_at` and
   `merged_into_id`, with checks against pointing at itself.
4. **Register indexes (#737)**, only those the query plan on a large synthetic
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
  stored, by the first rule that fits: a contribution credits the contributions account; a reimbursement
  debits the debt to a member; a transfer moves one currency between two
  company accounts; a conversion moves between currencies; an income credits
  income; everything else is an expense. A reversal shows the kind of the
  operation it reverses.
- **EARS-904.** The amount shall be what left or reached the account, in that
  account's own currency, fee included; a transfer or a conversion shows both
  sides. WHERE the document was in another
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
  for the page: expenses, income and contributions, separately per currency,
  with a reversal subtracting what it reverses. Transfers, conversions and
  reimbursements shall add only their fee. WHERE an account filter is set, the
  register shall also show money in, money out and the net movement of that
  account; with no other filter set, the net movement equals the account's
  balance.
- **EARS-908.** Filters, sorting, page, page size and the open card shall live
  in the address, so that a reload or a copied link gives the same view. The
  contract other screens link into is:

  | Parameter                                       | Value                                                                     |
  | ----------------------------------------------- | ------------------------------------------------------------------------- |
  | `from`, `to`                                    | inclusive dates, `YYYY-MM-DD`                                             |
  | `kind`                                          | `expense` `income` `transfer` `conversion` `contribution` `reimbursement` |
  | `article`                                       | an article or group id, or `none`                                         |
  | `project`, `product`, `counterparty`, `account` | the record's id                                                           |
  | `currency`, `source`                            | a currency code; a source of spec 338 EARS-316                            |
  | `q`                                             | text                                                                      |
  | `sort`, `page`, `size`                          | default: date descending, then number descending; size 50, 100 or 200     |
  | `op`                                            | the operation whose card is open                                          |
  | `figure`, `cur`                                 | figure mode, EARS-909                                                     |

  Changing a filter shall replace the address rather than add a step to the
  browser's history. IF a value names nothing that exists, THEN the register
  shall say which filter was not found and show no rows for it; it shall never
  drop the filter and show a wider list. A merged counterparty's id shall
  resolve to the surviving record (EARS-973).

- **EARS-909.** WHEN a member opens a dashboard figure that stands for a set of
  operations, the register shall open in **figure mode**: the figure's own
  period, project, grouping and currency, and one extra column with what each
  operation contributes to that figure, taken from the dashboard's own reading
  (spec 338 §D–§E). The column shall sum exactly to the figure clicked,
  provisional and withheld marks included (spec 584 EARS-719). Figures that are
  not a set of operations — the limit, the remainder, the runway, shares and
  averages — shall not be links.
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
  its correction history in both directions (EARS-949). The note shall be shown
  to its author and the finance roles only, and the **content** of a document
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

### B. Operation entry (#389)

- **EARS-921.** The register shall offer «Новая операция» to a holder of
  `finance-entry` or `finance-approve`, with these kinds: expense, income,
  transfer, conversion, contribution, payment of a request, and reimbursement
  to a member. A session without either role shall not see it and shall be
  refused by the module however the address is reached (spec 339 EARS-501).
- **EARS-922.** An operation entered here shall be an intake item with the
  source `manual` (spec 339 EARS-503) and may exist without a request
  _(assumption, see «Prior decisions»)_. The form shall ask only what the kind
  needs: transfer, conversion and contribution are booked on «Фонд BBM» and do
  not ask for a project; a conversion takes both amounts as they happened and
  one step; a contribution follows spec 339 §K.
- **EARS-923.** WHEN the kind «payment of a request» is chosen, the form shall
  offer the requests waiting for payment and open the existing «Отметить
  оплату» act on the chosen one (spec 339 EARS-533/543): actual amount, date,
  account, fee and an optional document. WHEN «reimbursement to a member» is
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
- **EARS-929.** IF the paying account's currency equals the document's currency
  and the amount paid differs from the amount requested, THEN the system shall
  refuse the posting, as it does today, **until #519 lands**; from then on the
  two amounts are recorded as #519 defines. This spec does not define the
  requested-versus-paid shape a second time.
- **EARS-930.** IF a foreign-currency operation is dated before an already
  posted operation of the same currency pair, THEN the system shall refuse it
  with the readable message of spec 339 EARS-543, **until #666 lands**. The form
  shall not suggest changing the date to get past it.
- **EARS-931.** WHEN an operation is posted, the form shall close onto the
  register with the new operation's card open. WHEN it is refused, the form
  shall keep everything entered and name the field at fault.

### C. Correction (#389)

- **EARS-941.** The card of an operation in force shall offer a
  `finance-approve` holder two acts: **«Исправить»** — the money moved, but
  something was recorded wrongly — and **«Сторнировать»** — it did not happen,
  or it was entered twice. Both shall require a reason. An operation that is a
  reversal or already has one shall offer neither.
- **EARS-942.** WHEN «Исправить» is confirmed, the system shall, in one
  transaction, reverse the operation exactly (spec 338 EARS-314), post a new one
  from the corrected values, and point the intake item behind it at the new
  one. The item shall stay posted throughout, so a request that was paid never
  shows as payable. IF any part fails, THEN nothing shall change. _(the
  consequence for a request: **proposed - owner decision pending**, question 1)_
- **EARS-943.** WHEN «Сторнировать» is confirmed on the payment of a request
  that was approved before it was paid, the system shall ask what becomes of the
  request and do one of two things in the same transaction: return it to «К
  оплате» with its payment facts cleared, or close it with the reason given. It
  shall preselect neither. _(**proposed - owner decision pending**, question 1)_
- **EARS-944.** WHEN «Сторнировать» is confirmed on any other item — a request
  filed as already paid, a directly entered operation, a reconstructed one —
  the system shall close that item with the reason, shown as «закрыта после
  сторно» and never as a refused request. An item closed so shall free its
  source link for a new `manual` or `request` item, so a mistaken reversal can
  be put right by entering the payment again with its real link; a `backfill`
  item keeps its reference, or a resumed reconstruction would post it twice.
- **EARS-945.** The correction form shall allow the date, the paid amount, the
  account, the fee, the purpose, the project and product, and the counterparty to
  change. The requested amount and currency, the submitter, the
  source link and the provenance shall be shown and not editable. The kind
  shall not be editable: a wrong kind is a reversal and a new entry. A new
  purpose's product rule applies (spec 338 EARS-320).
- **EARS-946.** WHEN only the purpose — and with it the article — the project,
  the product or the counterparty changes, the system shall perform
  the same act with the money copied: every account, amount, currency,
  conversion step and recorded exchange result of the replaced operation shall
  be taken over unchanged, and only the grouping the corrected values imply
  shall differ. No exchange result shall be computed again; therefore later
  operations of the same currency pair, and an account archived since, shall
  not block it. _(**proposed - owner decision pending**, question 2; settles
  #651 if accepted)_
- **EARS-947.** An operation posted by EARS-946 shall keep the date of the one
  it replaces **and its place among that day's operations**, in every reading
  and every order guard that depends on the order of operations: the budget
  replay, current money, and the currency-pair guards. Without this, a
  corrected label could change what a later payment of the same day cost, or
  block the reversal of one.
- **EARS-948.** IF a correction changes money — the date, an amount, the
  account or the fee — on a foreign-currency operation that a later operation of
  the same currency pair follows, THEN the system shall refuse it, naming that
  later operation, **until #666 lands**.
- **EARS-949.** Every reversal and every replacement shall stay in the register
  and shall show, in both directions, what it reverses, replaces or is replaced
  by, with the reason, the author and the time. The replaced operation shall go
  on showing the facts it was posted with, its counterparty included.
- **EARS-950.** IF the payment being corrected or reversed was made with a
  member's own funds and the debt has already been reimbursed, THEN the system
  shall refuse until the reimbursement is reversed — except for a correction
  that leaves the member, the currency and the amount of the debt as they were.
  Reversing a reimbursement shall close it and reopen the debt. A reimbursement
  has no «Исправить»: it is reversed and marked again.
- **EARS-951.** The system shall refuse to reverse a reversal of an operation
  that came from an intake item, and no screen shall offer it; the way back is
  EARS-944's new entry, or paying the returned request again. This narrows spec
  338 EARS-315, which allowed it when no item stood behind an operation.
- **EARS-952.** A correction of where a cost is **attributed** — the split, the
  hours rule, the work period — is not this act: it stays spec 339 EARS-571 and
  touches no posting. WHERE that attribution exists (#708), «Исправить» shall
  carry it over unchanged unless the booked project itself changes, and shall
  then ask for it again.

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
  name)_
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
- **EARS-969.** The account's owner, the project tree with its codes, and the
  counterparty's member link shall appear in these directories as #519, #705
  and #707 define them; until each lands, its directory is shown without it.
  Whichever of #705 and #738 lands second follows the addresses of EARS-961.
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
  record always points straight at a live one. IF the survivor is itself merged
  or archived, or is the duplicate, THEN the system shall refuse.
- **EARS-973.** Every list, filter, total and dashboard grouping shall read a
  merged counterparty as its survivor; the operation card shall also name the
  record the operation was posted with.
- **EARS-974.** WHERE the member link exists (#707, spec 339 EARS-569), merging
  shall keep these true: a merged record never holds a link, and a member is
  linked to at most one counterparty. IF both records are linked to different
  members, THEN the merge shall be refused until one link is removed. WHERE only
  the duplicate is linked, the link shall move to the survivor, and the
  confirmation shall say that the survivor's past payouts will then read as
  «Команда». WHERE only the survivor is linked, the duplicate's payouts will
  read so, and the confirmation shall say that. Until the link exists there is
  nothing to check, and the rule needs no change when it arrives.
- **EARS-975.** A merge shall be undoable from the survivor's record: the
  duplicate stands on its own again and its operations read under it. Undoing
  shall not move back a member link, nor records that had been merged into the
  duplicate earlier, and the confirmation shall say so. _(agent-proposed)_
- **EARS-976.** Merging articles, projects, products or accounts shall not be
  offered.

### Required proof

These are conditions on the builds, not extra behavior; each is an integration
test against a real database.

- **For EARS-946/947 — not yet verified that the ledger allows it.** Correcting
  only the article of a foreign-currency payment that has later payments of the
  same pair, one of them on the same day, leaves the conversion steps and every
  account, amount, currency and recorded exchange result identical, and leaves
  every balance, the current-money total, the budget's spent, remaining and
  exchange result unchanged; only the two articles' lines differ. A later
  same-day payment can still be reversed. If this cannot be made to hold, #389
  stops and returns to the owner with question 2 reopened; it does not ship a
  version that recomputes.
- **For EARS-942.** After a correction at every intermediate failure point, the
  request is either as before or paid with the new facts, and is never listed
  as payable.
- **For EARS-909.** For each kind of dashboard line, the figure-mode rows sum to
  the figure.
- **For EARS-913.** On a ledger far larger than the acceptance seed, one page
  request fetches a bounded number of rows.
- **For EARS-973.** Dashboard totals before and after a merge are equal, and
  only the two payee lines become one.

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
reversal from a screen (EARS-951); changing an operation's kind; entering a
conversion of several steps; repaying a member's debt as one sum across several
requests (#630); bulk edits and export; merging anything but counterparties.

## Acceptance scenarios

On the acceptance stand, with synthetic data. Names and amounts below are
invented.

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
   and a contribution, then pays a request and reimburses a member from the same
   button; the request moves to «Оплачено» and no second entry appears.
   _(EARS-922, 923, 926)_
7. **Correct a payment.** He corrects the date and account of a paid request
   with a reason. The request stays paid with the new facts; the register shows
   three linked rows. _(EARS-941, 942, 945, 949)_
8. **Wrong article.** He changes only the purpose on an old foreign-currency
   payment that has later ones. It succeeds; the two articles change, and the
   balances, the spent total and the exchange result do not. Changing its amount
   is refused with the later payment named. _(EARS-946, 947, 948)_
9. **The payment did not happen.** He reverses the payment of an approved
   request, is asked what becomes of it, returns it to «К оплате» and pays it
   again. He reverses a duplicate direct entry: it is closed with the reason.
   _(EARS-943, 944, 951)_
10. **Reimbursed debt.** Correcting the amount of a reimbursed own-funds payment
    is refused; he reverses the reimbursement, the debt is open again, and the
    correction goes through. _(EARS-950)_
11. **Directories.** A `finance-entry` holder opens the directories, creates the
    group «Сервисы» and moves an article into it; the register's left panel
    follows, past operations included. He archives and restores a project. An
    account with money on it cannot be archived. The old
    `/p/admin/finance/categories` address lands on articles. A member without
    the role can read and cannot edit. _(EARS-961…968)_
12. **Merge duplicates.** He merges «Пример ООО» into «ООО Пример»: the filter,
    the dashboard and the list show one name, and an old card says which record
    it was posted with. He undoes it: two names again. _(EARS-971…975)_

Verified by tests rather than by the owner: the section «Required proof»,
EARS-913, EARS-929, EARS-930, EARS-974 (once #707 lands).

## Order of the builds

#703 (the finance shell) → #737 → #389, and #738 → #384. Two outside edges:

- **#519 before or together with #389.** Until it lands, a request whose real
  payment in the same currency differs from the requested sum cannot be posted
  at all (EARS-929), and the owner approved entering «the actual amount».
  Building #389 first is possible but ships the act with that hole in it.
- **#666 after.** Wave 1 works without it; the price is EARS-930 and EARS-948: a
  late or wrong-money foreign-currency payment followed by others of the same
  pair is refused with an explanation.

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

| #   | Question                                                       | Written in as                                                                                                                                                               | Status                            | Another answer changes                                                                                                                             |
| --- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | What happens to a request when its payment is corrected?       | «Исправить» keeps it paid; «Сторнировать» asks whether to return it to «К оплате» or close it. Alternative: always back to the queue, which shows paid money as payable     | proposed - owner decision pending | EARS-942 (its second sentence) and EARS-943; scenarios 7 and 9                                                                                     |
| 2   | How is a wrong article or project on a posted operation fixed? | one click that reverses and enters again with the money copied. Alternatives: a label laid over the old entry; not possible at all                                          | proposed - owner decision pending | EARS-946 and 947, their proof, `day_order_of`; scenario 8; a label would also need spec 338 EARS-313/332 amended. Decides #651                     |
| 3   | Does income get articles now?                                  | no, they come with the reports (#340)                                                                                                                                       | proposed - owner decision pending | EARS-926, the «Без статьи» sentence of EARS-905; a «yes» adds an income side to the article directory (EARS-965) and an article to the income form |
| 4   | Does the register show amounts converted into one currency?    | only when opened from a dashboard figure. Alternative: always, at the Bank of Russia rate, which shows a second number for a spend the dashboard already values differently | proposed - owner decision pending | EARS-912, and the read path of EARS-913, which would need a rate source that brings no replay back                                                 |

**Consequence of question 3 as proposed.** Income entered before #340 has no
article. It is counted in full in every total and listed under «Без статьи»,
but the first P&L can show it only as one unnamed line until each such income
is given an article. That is done by the correction of EARS-946, one operation
at a time and leaving three rows each, so the longer income is entered before
#340, the more of this there is. Waiting is recommended because
no income is being entered today. If income is expected
to start before #340, the answer should be «now».

To be confirmed at the go, not asked as questions: an operation may exist
without a request («Prior decisions»), and the agent-proposed items marked in
EARS-905, 928, 963, 964 and 975.
