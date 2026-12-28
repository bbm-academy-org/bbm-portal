---
status: Draft
epic: finance (#115) — see ./brief.md
surface: mixed # F1a ledger backend + F1b /p/finance current-money card and /p/admin references
updated: 2026-12-15
---

# F1 — Ledger core: accounts, project dimension, postings, currencies, reversal (#338)

## Feature summary

The definition of "a fact of money" for BBM: what is recorded, in what unit,
against what, and how a mistake is undone. Everything else in the epic reads
from here or writes into here.

F1 is delivered in two cuts. F1a is the ledger backend. F1b (#357) is the
accepted `design-source/finance/Overview.dc.html` **current-money card** plus the
finance references in `/p/admin`: every non-system money account stays visible
in its own currency, and the card carries a reproducible current-holdings total
in RUB by default, switchable to another currency. That total is a read-model
replay of immutable facts and the actual rates frozen on their operations, not a
stored balance, a new valuation table or a market quote (decisions 13, 18; spec
338 EARS-325).

The owner chose **full accounting with the ledger as the source of truth** over a
manual-aggregates calculator (decision 1). That choice is what this feature
carries: an amount is not a cell someone typed into a report — it is a posting,
in a currency, on a date, on an account, tagged with a project, traceable to the
source that produced it.

**The engineering frame is already fixed and is not re-decided here** —
consolidation spec §8: double-entry; postings immutable, with reversal
(«сторно») instead of edits; amounts in the currency's minimal units as bigint
with currency-dependent precision (RUB kopecks, BTC satoshi); a conversion is a
**linked group** of postings carrying each step's fee explicitly and the rate
frozen at the moment of the operation; the ledger links to `member` and to the
`/p/hours` data (contextual rates, #103). Storage follows ADR-004: the
`platform` database, tables owned by the finance module alone
(`schema/finance/`), with `core` deliberately not predetermining the finance
schema. The module is a route + isolated library per ADR-002 §3.

**Perimeter:** all of BBM, with a per-project analytical dimension — the fund
plus each project — so P&L and cost are computable per project, matching the
finmodel's "pool = project" frame (decision 2). **Projects are one flat level —
owner ruling, decision 16 (owner 2026-08-25, wireframe review):** there are no
sub-projects in v1; the sellable product sits directly under the project, and the
project → product pair is the whole hierarchy the ledger carries.
_(Superseded 2026-12-08 by the owner, #701, owner go 2026-12-10 on the
amended spec: projects form a tree — project → subproject → lesson — with a
code on every node, budgets at any level and spend rolling up; spec 338 §E,
US-23…US-27 below.)_

**The books start at the first operation ever — owner ruling, decision 17 (owner
2026-08-25).** The owner locates BBM's first operation and that date is the start
of the books. Everything since is on record («всё зафиксировано»), so **every
account opens at zero** and its balance is built by the backfilled operations
themselves. There is no synthetic opening-balance operation in this model, and no
"as of" cutover state to reconcile against. _(The backfill mechanism itself is
F2's; F1 only fixes that nothing but real operations creates a balance.)_

**Product is mandatory on product-attributable expenses — owner ruling, decision
22 (owner 2026-08-25).** Every expense attributable to a product ties to one,
because the module must be able to compute the **capitalization of each product**
— its accumulated invested cost. Per-product capitalization is therefore a
deliverable of the module, not an optional report. For overhead that has no
product by nature (bank fees, the fund's domain, legal), the owner ruled: follow
**proper-accounting best practices** — and made the research a duty of the F1
feature spec, which proposes the standard treatment (direct cost → cost object;
overhead → period cost or an allocation base; capitalization = direct +
attributable overhead) for the owner's sign-off at the spec go. This PRD fixes
the requirement, not the accounting rule.

**Currencies from day one:** RUB, crypto, and other fiat — THB is live spend
today (decision 4). Multi-currency is a product property, not only a schema
property: it first reaches F1b's current-money card, then the intake UI in F2
and the broader reports in F3.

**Reference data is editable, not hard-coded** (decisions 10, 11, 21): accounts,
expense categories, **request purposes**, projects, products, currencies and
rates are reference tables an owner maintains. Their administration surface is
the `/p/admin` shell of epic #112 — this feature contributes the resources, not a
second cabinet. _(`agent-proposed — UNCONFIRMED` that all seven live in
`/p/admin` rather than in `/p/finance`; decisions 10–11 and 21 fix only that
these are editable tables.)_

**The purpose reference — owner ruling, decision 21 (owner 2026-08-25):** the
"what for" of an expense is picked from a **separate purpose reference**
(«справочник назначений»), finer-grained than the category list, with **each
purpose linked to its expense category** — «максимально упрощаем и
систематизируем всё». The purpose is **a reference pick, not free text**. F1 owns
the reference table and the link from purpose to category; the request form that
picks from it is F2 (#339).

**BBM's budget and its funding — owner decisions, 2026-11-24 (#581).** BBM is
the umbrella: the fund row «Фонд BBM», with Doctor School a project done inside
it — its first pilot; BBM's own infrastructure is the fund's spend, kept apart
from the Doctor School project. A **fixed initial budget** is allocated to BBM
for its launch and the Doctor School pilot — in the owner's words, the budget
allocated to BBM goes to Doctor School too. The budget is a **limit**, and the
money is brought onto the company account **as needed** — so the ledger keeps
two separate facts: the limit, which is plan and moves no balance, and each
**contribution**, a dated inflow onto a company account recorded like any
other operation. An expense paid from a member's own card is reimbursed to that
member, counts against the budget on the day it was paid, and the
reimbursement settles a debt rather than counting a second time
_(owner-confirmed in session, 2026-11-24)_. Every project under the fund draws
on the same budget; a member's card debt stays owed until it is reimbursed; the
investor's money is funding, not a loan; and the approve role records the limit
_(owner, 2026-11-24, #581)_. The budget amount itself is recorded by the owner
as data, never written into this repository.

**How the money actually moves** _(owner, 2026-11-24, #581)_. BBM has one money
account of its own: the rouble bank account of the company's Russian legal
entity. The investor funds BBM by transfers onto it — those are the
contributions — and rouble invoices issued to the legal entity are paid from it.
What the legal entity cannot pay — a foreign service that takes only a foreign
card, a small subscription — a member pays from a personal card, a foreign one
included, and that is a debt to the member. The legal entity pays it back in
roubles through a payment agent, to the member's card or to the member's
sole-proprietor account under a services contract. What the member does with
the money afterwards — moving it abroad, exchanging it, buying crypto — is
personal and outside BBM's books: BBM holds no foreign or crypto account. A debt
in a foreign currency has no rouble cost yet, so until it is paid back it counts
at the Bank of Russia rate of the day it was spent; once paid back, it costs the
roubles that actually left the account, the agent's fee and any withheld tax
included, and the difference shows as an exchange and fee result. Whether a
payment agent holds a prepaid BBM balance is still an open data question
(#583); if it does, that balance is a money account like any other.

_Lead readings, pending the owner's go:_ a contribution is neither income nor
an opening balance — the books still start at zero (decision 17), and money arrives in
them only as dated movements; spending counts on the date the money moved
(cash basis — decision 14 keeps accrual deferred). The exact rules are spec 338
§D (`docs/specs/338-ledger-core.md`).

## Expense taxonomy — derived from the fact, not invented upfront

**Owner ruling, decision 11 (owner 2026-08-25):** the categories are **not**
invented upfront — «не будем выдумывать того, чего нет». Before the one-time
history reconstruction is posted, its private source table is used to prepare a
category list from real expenses and bring it to the owner for approval. This
supersedes the "agents propose a starter
taxonomy" half of decision 10; the other half stands — categories live as an
**editable reference table** in the system, never hard-coded, and the owner adds,
renames and retires them without a release.

What F1 therefore delivers is the **slot, not the list**: a posting carries a
category, and the category reference table ships empty. The initial values are
approved from the real historical source table before reconstruction is posted;
no seeded taxonomy is part of this feature.

### Requirements on whatever taxonomy emerges — `agent-proposed — UNCONFIRMED`

These are **lead-proposed constraints on the derived list, not a list**, and none
of them is owner-confirmed. They come from the only real cost model in the estate
— the DS lesson-cost calculator, which models per-role payroll with
employment-mode tax loading (штат ≈ ×2, ИП/УСН +8%, самозанятый/НПД +6%),
external vendors and a contingency buffer (prior art §4).

- **Allocatable-or-period is a flag on the category, and it is data** — some
  categories flow into a sellable unit's cost, others are period costs. Whichever
  categories the owner approves from the real history, the split must be settable per category
  without a release, not compiled into code.
- **Tax loading is visible as its own line, not a multiplier hidden in a rate** —
  the DS model's lesson is that the employment mode changes the true cost of a
  person by up to 2×, and the owner must be able to see that part separately.
- **A contingency buffer is a scenario input, never a posting** — the DS model
  applies +15% payroll / +25% external as a planning cushion. A ledger records
  what happened; the cushion belongs in F5.

## User stories

- **US-1** — As the owner, every amount I look at is a posting in a ledger with
  a date, a currency, an account and a project, not a number someone typed into a
  report. _(decision 1)_
- **US-2** — As the owner, I see the fund and each project separately, and the
  whole of BBM as their sum, from the same records. _(decision 2)_
- **US-3** — As the owner, I record spend in RUB, in THB and in crypto, and each
  amount keeps its own currency rather than being pre-converted into roubles at
  entry. _(decision 4)_
- **US-4** — As the owner, when money moves between currencies I see what left,
  what arrived, what the conversion cost in fees, and at what rate — as one
  linked operation rather than two unrelated entries; the rate recorded is the
  **actual rate the conversion happened at**, frozen at its date, not a market
  quote fetched afterwards. _(consolidation spec §8; decision 18, owner
  2026-08-25 — the same actual-rate rule governs how F3 (#340) converts across
  currencies in reports)_
- **US-5** — As the owner, a wrong entry is corrected by a reversal that leaves
  the original visible, so the history of the books never silently changes.
  _(consolidation spec §8)_
- **US-6** — As the owner, every posting tells me where it came from — a bank
  import, an approved expense request, an hours accrual, or a person's manual
  entry. _(decision 3)_
- **US-7** — As the owner, I edit the list of expense categories myself when the
  spend shape changes, without waiting for a release — and the list I start from
  is the one derived from what we actually spent, not one invented for me.
  _(decisions 10, 11)_
- **US-8** — As the owner, I define the sellable products of a project (a
  Doctor.School lesson, a course) so that cost and break-even have a unit to
  attach to. _(decision 9)_
- **US-9** — As the owner, an amount attributable to a person is linked to that
  member, so "what did we pay X" is a query and not an archaeology exercise.
  _(consolidation spec §8: link to `member`)_
- **US-10** — As the owner, an accrual raised by `/p/hours` is the same kind of
  fact as anything else in the ledger, so hours money and bank money add up in
  one P&L. _(decision 3)_
- **US-11** — As the owner, my accounts (bank, card, crypto wallet, cash) are a
  list I maintain, and each posting names the account it moved on.
  _(`agent-proposed — UNCONFIRMED`: decisions 3–5 imply accounts exist; the owner
  never enumerated them)_
- **US-12** — As the owner, income is recorded with the same machinery as
  expense, so P&L and cash flow have both sides.
  _(`agent-proposed — UNCONFIRMED`: decision 5 requires P&L and cash flow, which
  require revenue; the owner never named income recording as its own
  requirement)_
- **US-13** — As the owner, my projects are one flat list with their sellable
  products directly beneath them, so there is one place a cost can be attributed
  to and no nesting to reason about. _(decision 16)_ _(Superseded 2026-12-08
  by US-23, owner, #701.)_
- **US-14** — As the owner, the books begin at BBM's first real operation and
  every account opens at zero, so a balance is always the sum of operations I can
  open — never an opening figure someone asserted. _(decision 17)_
- **US-15** — As the owner, an expense that belongs to a product carries that
  product, so I can read the accumulated invested cost — the capitalization — of
  each product from the ledger rather than reconstructing it. _(decision 22)_
- **US-16** — As the owner, an expense that genuinely belongs to no product
  (bank fees, the fund's domain, legal) is still recorded correctly, under the
  treatment proper accounting prescribes, and I approve that treatment once at
  the F1 spec go rather than deciding it per operation. _(decision 22)_
- **US-17** — _Not a story of this feature._ The filer-facing act of picking a
  purpose belongs to F2 — see **#339, US-20**. F1 owns only the purpose reference
  table and the purpose → category link (US-7 covers reference-table
  editability); the F1a/F1b feature carries no filer story. The id is kept so the
  other US ids stay stable. _(decision 21)_
- **US-18** — As the owner, I see every current money-account balance in its
  own currency and a RUB-default total only when every nonzero foreign holding
  has reproducible recorded cost in that view; if it does not, I see which
  currencies are unvalued rather than a plausible but partial number.
  _(decisions 4, 13, 18; F1b #357)_
- **US-21** — As the owner, I record BBM's budget once as a limit with its
  currency and start date, and it stays plan: it moves no account and is
  never mistaken for money we have. _(owner, 2026-11-24, #581)_
  _(Amended by the owner's go on #746, 2026-12-15: one person prepares a change of
  this limit, and the vote puts it into force; its currency and start date stay
  (`746-product.md` US-14). Until the full release of the vote (#775) this story stands as
  written.)_
- **US-22** — As the owner, each time money is brought onto the company
  account to fund spending, it is recorded on its own date as a contribution
  — not as income and not as an opening balance — so I can see how much has
  been put in and when. _(owner, 2026-11-24, #581; decision 17)_
- **US-23** — As the owner, my projects form a tree — project, subproject,
  lesson, each lesson under a subproject such as a course — and every node
  carries a code that the portal and the 1C export share, so a cost is read
  at any level and spend rolls up to BBM as a whole. Today's second-level
  products are streams of work and become subprojects, not lessons.
  _(owner, 2026-12-08, reconfirmed 2026-12-10, #701; the code format comes
  from the finance lead)_
- **US-24** — As the owner, I set a budget on any node of the tree, carved
  from the overall investment limit, and I see where the project budgets
  together exceed it rather than being stopped. _(owner, 2026-12-08, #701:
  budgets at any level; carving from the overall limit and showing an excess
  rather than refusing it are the lead's agent-zone reading, spec 338 §E
  choice 2)_
  _(Amended by the owner's go on #746, 2026-12-15: such a budget is approved by the
  project's holders, not set by one person (`746-product.md` US-11, US-13). It applies from
  the opening of the section (#801); budgets on parts of a project, the carving and the
  project selector come with #706.)_
- **US-25** — As the owner, a payee linked to a portal member is the team:
  every payout to them — past ones included — reads as «Команда», every
  other payout as «Подрядчики», whatever their payment form, with no flag to
  keep in sync. _(owner, 2026-12-10, #701 — membership via the payee's
  member link, Q3 in spec 338 §E)_
- **US-26** — As the owner, a cost shared between projects is attributed
  across them — by the request's own percentages where it has them,
  otherwise by the hours the payee or the request's author logged per
  project — and what nothing places stays visibly unallocated rather than
  guessed. _(owner, 2026-12-08, #701)_
- **US-27** — As the owner, I see the shared platform as its own node with
  its own budget. One investment fund builds both BBM's platform and Doctor
  School's, so of the shared infrastructure and development spend a share I
  set (now 3 %) counts as the investment in BBM's platform and the rest
  (97 %) as the investment in Doctor School's platform; none of it is
  charged into Doctor School's cost, and changing the share recomputes the
  past. _(owner, 2026-12-10, #701,
  correcting the 2026-12-08 record)_
- **US-28** — As the owner or the person who enters operations, I keep the
  accounts, articles, purposes, projects, products, payees and currencies in
  one place inside the finance section, group the articles, and archive what is
  no longer used without losing it from past operations. _(owner, 2026-12-14,
  #736 — the directories; the purposes directory, groups and restoring an
  archived record are `agent-proposed`)_
- **US-29** — As the owner, I merge two records of the same payee into one and
  read all their operations under one name, with no operation changed.
  _(owner, 2026-12-14, #736)_

## Flows

**Recording one operation.**
A source produces an operation (F2) → it becomes a balanced set of postings on
accounts, dated, in one currency, tagged with fund-or-project and — whenever the
expense is attributable to a product at all — with that product, which is
mandatory there rather than optional _(decision 22)_ → it is visible in the
register (F3) from that moment.

**Opening the books.**
The owner names BBM's first operation; that date starts the books. Every account
is created at zero and reaches its real balance only through backfilled
operations (F2). No opening-balance entry is ever posted. _(decision 17)_

**Funding the books.**
The owner records BBM's budget as a limit on the fund → spending starts and
is paid from the company account → when money is needed, it is brought onto
that account, and the inflow is recorded as a contribution on the day it
landed, with its bank document → the account balance grows by exactly that
sum; nothing appears as income, and the budget limit does not change.
_(owner, 2026-11-24, #581; spec 338 §D)_

**Filing what an expense is for.**
The purpose is picked from the purpose reference; its expense category comes with
it through the purpose → category link, so a purpose and its category can never
disagree. The purpose is a pick; free text is not a way to state it.
_(decision 21)_

**A conversion (RUB → USDT → THB).**
One operation, a linked group of postings: the amount leaving, the amount
arriving, the fee of each step as its own posting, and the rate as recorded at
the moment of the operation. The group is read and displayed as one thing, never
as loose entries. _(consolidation spec §8)_

**Correcting a mistake.**
The original posting is never edited. A reversal is issued, referencing it; both
remain visible; the reversed pair nets to zero in every report. If the fact was
also wrong (not just mis-entered), a new correct operation is recorded after the
reversal. _(consolidation spec §8)_

**Changing the taxonomy.**
The owner adds or renames a category in the reference table. Existing postings
keep pointing at the category they carry; a category in use cannot simply
disappear — it is retired rather than deleted. _(`agent-proposed — UNCONFIRMED`:
decisions 10–11 fix editability and where the initial list comes from, not the
retirement rule)_

**Adding a currency.**
The owner adds a currency with its minimal unit and precision; amounts in it are
recordable immediately, and every report gains it. No release is needed.
_(`agent-proposed — UNCONFIRMED` as a product rule; §8 fixes only the storage
form)_

**Reading current money.**
`/p/finance` shows every non-system money account separately in its native
currency. For «Итого», F1b aggregates account balances by currency and replays
immutable conversion operations chronologically into one remaining-holding pool
per currency pair. Each native-currency aggregate follows the shortest recorded
pair path to the selected reporting currency, so each offered currency produces
a numeric total while every native row remains unchanged. F3 does not own this
one card; it owns register, period cash flow/P&L and their wider
per-operation report-rate semantics. _(decisions 13, 18; spec 338 EARS-325)_

## Product acceptance criteria

- The owner can see every recorded operation of BBM in one place, with its date,
  amount, currency, account and project.
- Any amount in the ledger can be traced to the project it belongs to, or is
  explicitly the fund's.
- An amount recorded in THB is displayed in THB, and an amount in crypto in that
  crypto, without silent conversion at entry.
- A conversion between two currencies is shown as one operation with its fees and
  its rate, not as separate unexplained entries.
- The rate used for a conversion still shows the rate of the day of the
  operation, even when read a year later.
- No recorded amount can be altered after the fact; a correction always appears
  as an additional visible entry.
- A reversed operation leaves the reports as if it had not happened, while both
  entries remain visible in the register.
- The owner can tell, for any posting, which source produced it.
- The owner can add, rename and retire an expense category without a developer.
- No expense category is shipped pre-invented: the category table starts empty
  and its first content is the list derived from real recorded spend in F2 and
  approved by the owner.
- A category in use by existing postings cannot be removed in a way that leaves
  those postings uncategorised.
- The owner can define the sellable products of a project and attach costs to
  them, with projects one flat level deep and products directly beneath them.
- No account carries a balance that is not the sum of recorded operations: there
  is no opening-balance entry anywhere in the books.
- An expense attributable to a product cannot be recorded without naming that
  product.
- The accumulated invested cost (capitalization) of any product can be read off
  the ledger.
- An expense that belongs to no product is recorded under the treatment the F1
  spec proposes and the owner signs off, not left uncategorised.
- The "what for" of an expense is a pick from the purpose reference, its category
  follows from the purpose, and no free-text purpose is accepted anywhere.
- Money attributable to a member can be listed per member.
- An hours accrual and a bank payment appear in the same P&L without a manual
  merge step.
- Every current non-system money account is visible in its own currency on
  `/p/finance`.
- The current-money total defaults to RUB, can be reevaluated in another
  offered reporting currency, and every offered currency produces a numeric
  result derived only from actual rates recorded on operations. Native balances
  do not change when the reporting currency changes.
- BBM's budget is recorded once as a limit on the fund and moves no account
  balance; its amount lives in the data, not in the repository.
- Every inflow that funds BBM is a dated contribution onto a company account:
  it raises that account's balance, never appears as income, and is never an
  opening balance.
- An archived record is offered in no form and is still named on every past
  operation.
- Merging two payees changes no total; only their two lines become one.

## Out of scope

- The schema, table names and migration order — the feature spec's job
  (ADR-004 §6 fixes only where the tables live and who may import them).
- Who is allowed to post — the roles are F2's subject (decision 8).
- **Preparing the actual list of expense categories** — F2 does this once from
  the private historical source table and ends with the owner's approval
  (decision 11). F1 owns only the reference table it lands in.
- Reports beyond F1b's current-money balances card and conservative
  current-holdings total — operations register, period cash flow and P&L,
  project/category/product cuts, drill-down, unit cost, break-even and
  capitalization display — F3.
  _(2026-12-14, #736: the register comes earlier, as screen 1 of the finance
  workspace — spec 736.)_
- Payout, token and waterfall mechanics: the profit-share proportions, the
  royalty cascade and the OPEX-tier fork are holding-level questions with open
  owner forks (prior art §2, §3). The ledger records what happened; it does not
  decide who gets it.
- Tax filing and any statutory reporting form.

## Open questions

1. ~~**Does a project's P&L need sub-projects** (a project → a course → a
   lesson), or is one flat project level with a product beneath it enough?~~
   **Closed by decision 16** (owner 2026-08-25, wireframe review): one flat
   project level, no sub-projects in v1, the sellable product directly beneath
   the project. _(Reopened and answered the other way by the owner on
   2026-12-08, #701: project → subproject → lesson with codes — US-23.)_
2. ~~**How far back does the history backfill go**, and does the opening state of
   each account get an explicit opening-balance operation?~~ **Closed by decision
   17** (owner 2026-08-25): back to BBM's very first operation, which the owner
   locates; accounts open at zero and no synthetic opening-balance operation
   exists. The transfer is a one-time private operation, not a reusable bulk-entry
   mechanism.
3. ~~**Are crypto holdings revalued** when the rate moves, or held at the
   recorded rate until they move again?~~ **Closed by spec 338, Accounting
   policy ruling 3:** no revaluation posting; F1b's current-money total carries
   recorded remaining-holding rates per currency pair and converts only through
   those operation facts, while F3 may later show a separately labelled
   unrealised market equivalent.
4. **What is the standard treatment of product-less overhead?** Decision 22 fixes
   that proper-accounting best practice governs and that the **F1 feature spec**
   researches and proposes it (direct → cost object; overhead → period cost or an
   allocation base; capitalization = direct + attributable overhead) for the
   owner's sign-off at the spec go. Open as a research duty, not as a product
   fork.
5. **What makes an expense "attributable" to a product?** The acceptance
   criterion "an expense attributable to a product cannot be recorded without
   naming that product" decides whether a form blocks a submit, and **no owner
   decision defines the test** — decision 22 fixes that product-attributable
   expenses carry a product and hands the overhead treatment to the F1 spec
   (question 4), but never says which expenses are attributable. Nothing is
   invented here: the definition is a deliverable of the F1 spec, answered
   together with question 4 and signed off at the spec go. F2 (#339) depends on
   the same answer for its request form.
