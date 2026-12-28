---
status: Draft
epic: finance (#115) — see ./brief.md
surface: user-facing
updated: 2026-12-28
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
settings (US-16). On 2026-12-21 he replaced the repeat round by one open vote and said that the
majority decides when an objector stays against (recorded on #770); this page is rewritten for
that, and he gave the go on the rewritten rules on 2026-12-22 (PR #787). On
2026-12-28 he gave the go on opening the section before all of it is built (recorded on #775) and made
the longest term a setting (recorded on #771). Everything not marked _(owner)_ is
**`agent-proposed`**: not confirmed with him item by item.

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
- **US-2** — As the author, I put the draft to the vote with a term in which everybody
  can answer. The vote stays open after it until every article is approved or I cancel.
  _(owner: open until approval or cancellation; the rest is `agent-proposed`)_
- **US-3** — As a holder, I agree with the whole budget in one act, or with all of
  it except the articles I name. _(owner: whole or by article)_
- **US-4** — As a holder, I object to an article with a reason, and it does not
  come into force until the author has answered and I have had time to think the answer
  over. _(owner: a majority, and every objection answered; the time to think is
  `agent-proposed`)_
- **US-5** — As a holder who was not convinced by the answer, I leave my objection
  standing, everybody sees it, and the majority decides. _(owner)_
- **US-6** — As any member, I see for every article who agreed, who objected, who
  has not voted, how many votes are needed, and why it passed or whose word it waits for.
  _(`agent-proposed`)_
- **US-7** — As the author or a holder, I ask to change one article later, and the
  last agreed amount stays in force until the change is agreed. _(owner: an article
  can be re-agreed; the amount staying in force is `agent-proposed`)_ The majority decides
  here too, and one holder who stays against does not stop the change. _(the lead's reading
  of the owner's words of 2026-12-21; it reverses what he agreed to on 2026-12-15)_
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
- **US-16** — As a portal administrator, I set the usual, the shortest and the longest term of a vote, the
  time an objector has to think the reply over, and the smallest number of voters,
  never below two. A vote that is already open keeps the numbers it started with, and the
  rules on the dashboard show the new ones. _(owner: the numeric values are configurable,
  the longest term among them; which others, their ranges, who sets them and the open vote keeping its own are
  `agent-proposed`)_
- **US-17** — As the author of a budget, I change the amount of an article that is not approved
  yet inside the same vote, with a reason. Only that article is voted on anew, with a new term;
  what is approved stays. _(shown to the owner on 2026-12-21; the details are
  `agent-proposed`)_

## Flows

**From a draft to a budget.** The author sets the total, and all of it is not
distributed yet. The author moves it to articles, takes from one to give to another,
puts what is left into the reserve, sees who will vote and opens a vote, for seven days unless the setting or the author says otherwise.
Most
holders agree with everything. One objects to an article; the author answers; the
holder has two days to lift the objection or leave it, and then the majority decides. Each
article comes into force as soon as it has passed, without waiting for the others.

**A change in the middle of the period.** Experts need more. A holder proposes to
take it from the reserve, with a reason. Until it is agreed, both old amounts stand.

**A higher overall limit.** The finance role prepares the new amount with a reason. It is a
draft, and the old limit applies. Everyone with a voting role on any project votes, and
once the change is accepted the dashboard shows the new limit.

**Too few answers.** The term passes and too few voted yes. The vote stays open, and nothing
comes into force by silence. The board says how many votes are missing and who has not
answered. The author waits, changes the amount of the article, or cancels the vote. If no
article was approved by then, the author corrects the draft and starts over, or closes the
budget without a vote.

**A change that finds no majority.** It stays open until it does, or until its author cancels it;
an administrator may cancel it once the usual term has run. The old amounts stay, the money it
asked for is free again, and it may be proposed anew.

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
- Only the holder who objected can lift the objection. If it stays after the reply and the time
  to think it over, the majority decides.
- An objection worded anew gives no second time to think for the same amount.
- The end of the term closes nothing: an article that has not passed stays open until it passes,
  the vote is cancelled or the budget's period ends.
- A changed amount is voted on from the beginning; the other articles keep their votes.
- After a cancelled vote the approved articles stay in force, the others are not accepted.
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
- Nobody can change an agreed amount outside a vote, or, from the full release (#775), set or
  change any limit. Until then the finance role changes the overall limit as before.
- A change of the overall limit alters its amount only.
- The day of the full release the limit in force stays the same.
- The rules of approval stand open on the dashboard from the opening of the section (#801), say
  only what works by then, and their numbers are the settings in force.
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
as a whole; a contractor who also holds a voting role votes. The go on the specs is of the same day. On
2026-12-21 he decided on one open vote and that the majority decides over a standing objection; on
2026-12-22 he gave the go on the rewritten rules. What he was not asked one by one is in the spec,
«Agent decisions, not shown to the owner one by one».
