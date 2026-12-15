---
status: Draft
epic: finance (#115) — see ./brief.md
surface: user-facing
updated: 2026-12-15
---

# Budget approval: drafting a budget and approving it by its holders (#746)

## Feature summary

A budget for a project or a period is drawn up on the portal, article by article,
and comes into force only when the people who hold it have agreed. The overall limit of
BBM changes in the same way. The rules, the
numbers and the states are in `docs/specs/746-budget-approval.md`; this page says
what each person gets.

**Provenance.** _(owner)_ marks what Anton said in chat on 2026-12-14 and, about
the layout and about who votes, on 2026-12-15, recorded on #746 and #748. On 2026-12-15 he gave the go on both specs, with one added requirement: the numbers are
settings (US-16). Everything not marked _(owner)_ is **`agent-proposed`**: covered by that go
as a whole, not confirmed item by item.

**Holder** here means an investor, author or co-author of the project, and for BBM as a
whole of at least one project (`docs/specs/748-participation-roles.md`). The author **of a budget** is whoever draws
it up, and votes only if they are also a holder.

## User stories

- **US-1** — As the author of a budget, I distribute a fixed total: to give money to
  an article I take it from another one or from what is not distributed yet, and I
  always see both sides. I do it by dragging an edge of the ribbon, or with a slider,
  an exact amount or a percentage in the table below. A treemap beside them shows what
  most of the money is for. _(owner: simple controls on the board, percentages or
  amounts; the ribbon as the base because giving to one article takes from another,
  the table below, the treemap as an extra view. What the table takes the difference
  from is `agent-proposed`)_
- **US-2** — As the author, I put the draft to the vote with a deadline, and from
  then on its amounts cannot change under the voters. _(`agent-proposed`)_
- **US-3** — As a holder, I agree with the whole budget in one act, or with all of
  it except the articles I name. _(owner: whole or by article)_
- **US-4** — As a holder, I object to an article with a reason, and it does not
  come into force until the objection is answered. _(owner: a majority, and every
  objection answered)_
- **US-5** — As a holder who was not convinced by the answer, I can say so, and all
  holders then vote on that article once more. _(`agent-proposed`)_
- **US-6** — As any member, I see for every article who agreed, who objected, who
  has not voted, how many votes are needed and why it passed or did not.
  _(`agent-proposed`)_
- **US-7** — As the author or a holder, I ask to change one article later, and the
  last agreed amount stays in force until the change is agreed. _(owner: an article
  can be re-agreed; the amount staying in force is `agent-proposed`)_
- **US-8** — As the author or a holder, I propose to move money from a named article,
  or from what is not distributed, to another one; everything in one proposal passes
  or fails together. I can also propose to raise the budget's total, as a separate line
  with its size and reason. _(owner: a vote may raise the total; the rest is
  `agent-proposed`)_
- **US-9** — As any member, I compare two versions of a budget by article, with the
  votes and objections behind each. _(`agent-proposed`)_
- **US-10** — As a holder, I get my vote from my role on the project: investors, authors
  and co-authors vote, a contractor does not, and nobody types in or edits a list of
  voters. _(owner: who votes and that it follows from roles per project and period;
  that no list is kept by hand is inferred from it, and that the list is taken when the vote opens and then stays
  fixed is `agent-proposed`)_
- **US-11** — As a holder, I can rely on it that nobody changes an agreed amount
  alone, whatever their role: one person prepares a change, and it stays a draft until the
  team approves it. _(owner; that a vote needs at least two voters was proposed by the agents and shown to him
  before the go)_
- **US-12** — As a member who is not a holder, I read the budget and the discussion
  but have no vote. _(owner: contractors do not vote; open reading is decision 32
  on #115)_
- **US-13** — As a member, I see the agreed amounts as the plan and the limit on
  the other finance screens, because they are entered only once.
  _(`agent-proposed`)_
- **US-14** — As a holder on any project, I vote on the overall limit of BBM with one
  vote; as a holder or as the finance role, I prepare a change of it, and the old limit
  applies until the vote accepts the new one. _(owner: who votes, and a change is a draft
  until the team approves it; that this covers the overall limit is the lead's reading;
  who prepares is `agent-proposed`)_
- **US-15** — As any member, I read the rules of approval in plain Russian on the budget
  dashboard, and reach them by a link wherever a budget is drafted or voted
  on. _(owner: the rules are written out on the dashboard; the place is `agent-proposed`)_
- **US-16** — As a portal administrator, I set how long a vote lasts, how long an author has
  to reply and an objector to react, the shortest vote and the smallest number of voters,
  never below two. A vote that is already open keeps the numbers it started with, and the
  rules on the dashboard show the new ones. _(owner: the numeric values are configurable;
  which ones, their ranges, who sets them and the open vote keeping its own are
  `agent-proposed`)_

## Flows

**From a draft to a budget.** The author sets the total, and all of it is not
distributed yet. The author moves it to articles, takes from one to give to another,
puts what is left into the reserve, sees who will vote and opens a vote, for seven days unless the setting or the author says otherwise.
Most
holders agree with everything. One objects to an article; the author answers; the
holder accepts the answer or asks for another vote on that article. The articles
that passed are in force as soon as the round has its result.

**A change in the middle of the period.** Experts need more. A holder proposes to
take it from the reserve, with a reason. Until it is agreed, both old amounts stand.

**A higher overall limit.** The finance role prepares the new amount with a reason. It is a
draft, and the old limit applies. Everyone with a voting role on any project votes, and
once the change is accepted the dashboard shows the new limit.

**Too few answers.** The deadline passes and too few voted yes. The board says how
many votes were missing. The author may ask once more, or says that there will be no repeat;
nothing has come into force by silence. If no article was agreed, the author corrects the
draft and starts over, or closes the budget without a vote.

**A change that is not agreed.** It ends there: the old amounts stay, the money it asked
for is free again, and it may be proposed anew.

## Product acceptance criteria

- The author can set an article by slider, by amount and by percentage.
- Distributing never changes the total: what one article gains, a named article or the
  undistributed money loses.
- The author sees before a move what it takes from and what both sides become.
- The author sees the undistributed amount at all times, and it is never below zero.
- The ribbon, the table and the treemap show the same amounts, and an article selected
  in one is selected in all.
- A holder can agree with the whole budget in one act.
- A holder can object to one article and agree with the rest.
- An objection without a reason is not accepted.
- An article with an unanswered objection does not come into force.
- Once a holder has said that a reply does not settle the objection, only that holder can
  lift it in that vote.
- A budget with no agreed article can be corrected and put to the vote anew, or closed
  without a vote.
- An article without more than half of all voters in favour does not come into force.
- An agreed article stays in force while a change to it is being voted on.
- The voters of a budget are the investors, authors and co-authors of its project on the
  day the vote opens, and for BBM as a whole those of any project; a person with several
  roles, a contractor's included, has one vote.
- A vote does not open with fewer voters than the setting asks for, which is never below two.
- A role that changes during a vote does not change that vote.
- A member who is not a voter cannot vote.
- Nobody can change an agreed amount, or set or change any limit, outside a vote.
- A change of the overall limit alters its amount only.
- The day the vote is released the limit in force stays the same.
- The rules of approval stand open on the dashboard, and their numbers are the settings in
  force.
- An administrator changes the times and the smallest number of voters on the portal; nobody
  else can, and every change is in the audit.
- A change of the settings does not touch a vote already open.
- Any member can compare two versions of a budget.
- The agreed total of a project is the limit its dashboard shows.

## Out of scope

Keeping the participation roles (#748) and the screen for them (#760), plan against actual by month (#740), votes by size of
share, anonymous votes, blocking payments, messages outside the portal.

## Design pick (Stage A)

**Picked** (Anton, 2026-12-15): option B, the ribbon with draggable edges, as the
base; option A's table of all articles below it; a treemap of the distribution as an
extra view. **The combined board is accepted** (Anton, 2026-12-15: «Да, принято», "Yes,
accepted"): its layout and look, not the text of the spec. It is vendored in
`design-source/finance/budget-approval/`; its composition is in the spec, «Design gate».

## Open questions

None. Anton answered question 1, a majority and every objection answered (2026-12-14), and
questions 2 to 8 on 2026-12-15: voters come from roles on the project; votes are equal; one
person's change is a draft until the team approves it; the role data now and their screen
later; a vote may raise a budget's total; everyone with a vote on any project votes for BBM
as a whole; a contractor who also holds a voting role votes. The go on the specs is of the same day. What he was not asked one by one is in the spec,
«Agent decisions, not shown to the owner one by one».
