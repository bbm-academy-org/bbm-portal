---
status: Draft
issue: 746
updated: 2026-12-14
---

# Budget approval: drafting a budget and approving it by its holders — spec (issue #746)

- **Issues:** #746 (this spec and its Stage-A pick), built by #747. The roles
  that will later fill a budget's voter list are #748. All are under epic #115.
- **Owner approval so far:** the owner's statements and one answer (next
  section). The go on this text is **not given**, and four questions are with
  him («Open questions»). Nothing is built from a `Draft`.
- **Product source:** `docs/product/finance/746-product.md` US-1…US-13.
- **Amends, once the go is given:** spec 338 (EARS-338, 339, 351, 352), spec 584
  §H and `340-product.md` US-29. Each carries a note pointing here and stays in
  force as written until then.

## Why

The portal holds one budget figure that one person sets and changes alone. The
people whose money or share it is have no way to see a draft, agree to it or
object. This spec lets an author draw a budget up by article on the portal, and
lets its holders approve it, whole or article by article.

## What the owner said, and what he did not

**Requirements** (owner, in chat, 2026-12-14, translated closely; recorded on
#746):

1. A budget is drawn up and approved on the portal, for a project or a period.
2. Its holders approve it by a majority of votes, and "there must be a
   consensus".
3. Holders are investors, authors and co-authors. Contractors do not vote.
4. It is approved whole or by article, and an article can be re-agreed.
5. Editing happens right on the board with simple controls such as sliders,
   percentages or amounts.
6. It is a first priority.

**Answered** (Anton, in chat, 2026-12-14: «Го и да на все вопросы», to a list
whose item 5 was «Budget passes by majority, every objection answered?»): a
budget passes when **more than half say yes and every reasoned objection has
been answered**. This is option (b) of question 1 on #746.

Everything else here is `agent-proposed`. In particular, **«at most one repeat
round» was not in the question he was asked**, nor was the meaning of
«answered». Both are in «To confirm at the go».

## Prior decisions

- **ADR-002 §Decision** — the rules live in `src/lib/finance/` behind its public
  API; the board is a route over it. The finance module does not import the vote
  module (`/p/vote`), and nothing imports its internals.
- **ADR-003 §1, §3** — the board is under `portal.bbm.academy/p/finance/*`.
- **ADR-004 §3, §6, A1, A2** — tables change only through the platform migration
  pipeline and carry audit columns.
- **Spec 338 EARS-338** — a budget is a record, never postings: a plan stays a
  plan until money moves. Kept.
- **Spec 338 §E, EARS-351/352** — budgets on any node, in the root budget's
  currency, carved from the overall limit; exceeding is shown, never refused.
  Kept, with a period added.
- **Owner decision on #581, question 5** — the overall investment limit is set by
  `finance-approve`. Untouched as proposed here (question 4).
- **Owner decisions on #115:** 32 (reading is open to every signed-in member),
  33 (two finance roles, no more). This spec adds no sign-in role.

**Platform-primitive cross-check.**

- Who changed what and when: the universal edit audit (spec 201,
  `core.audit_event`). Versions and votes are the subject matter here, not a
  second journal.
- Who may read, create, administer: the existing claims `platform-user`,
  `finance-approve`, `platform-admin`.
- Who may vote: **portal data, not a claim**. It differs per budget, and a change
  of sign-in role does not reach open sessions at once (#333). People come from
  `core.member`.
- The ballot vocabulary: the consent answers of `/p/vote` (#575). Its poll record
  is not reused: it has no voter list, deadline, pass rule or link to a subject,
  and adding them would make it a general voting engine.
- Articles: the finance directory (`finance_category`). Limits, spent and
  carving: spec 338 §D–§E; no figure is redefined here.

**Donor & benchmark pass:** done, sources on #746 (first comment) and, for the
slider, in «The slider». Taken: a slider never stands alone; moving one article
never moves another; an approved budget is frozen and changes through a new
version; a base of all voters makes a quorum unnecessary. Not taken:
share-weighted votes, tolerance thresholds, silence as consent.

## Current behavior → replacement delta

| Today                                                               | After #747                                                                                |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| one limit figure with a start date and no end, on the fund only     | also a budget of one project, or of BBM as a whole, for a period, made of articles        |
| `finance-approve` sets and changes it alone, at once                | unchanged for the overall limit; a voted budget changes only through an accepted proposal |
| no draft, no discussion, no versions; the edit audit is the history | drafts, rounds with named votes and objections, versions that can be compared             |
| nobody can see whether the people concerned agree                   | the state of every article, who voted how, what was objected and what was answered        |

## Words used here

- **Budget** — one project node or BBM as a whole (the root node), one period,
  one currency, an author, a voter list, and the amounts in force.
- **Article line** — a directory article and its amount in the budget. One line,
  «Резерв», has no directory article (EARS-1008).
- **Proposal** — a numbered, frozen set of lines put to the vote. The **initial**
  proposal sets the whole budget; a **change** proposal alters a budget in force.
- **Round** — one vote on a proposal, with a deadline and a fixed voter list. A
  proposal has a first round and at most one **repeat round**.
- **Item** — what is counted separately. In an initial proposal each line is an
  item. A change proposal is **one** item, however many lines it alters.
- **In force** — the last accepted amount of an article.

## Requirements

### A. The budget and its draft

- **EARS-1001.** The finance module shall keep a budget for one node and one
  period: a name, the node (a project, or the root for BBM as a whole), the first
  and last day, the currency, an author and a voter list. Like every budget it
  creates no posting and moves no balance (spec 338 EARS-338).
- **EARS-1002.** The system shall refuse a budget whose period overlaps another
  budget of this kind on the same node, naming that budget. Days are Moscow
  calendar days.
- **EARS-1003.** The currency shall be that of the overall limit on the root, and
  the system shall refuse another one, or a budget WHILE the root has no
  unretired limit, as spec 338 EARS-351 does. While a budget of this kind is open
  (not closed and not deleted), retiring the root limit or changing its currency
  shall be refused, naming that budget. A cost expected in another currency is
  entered as its estimate in the budget's currency, with a note on the line.
- **EARS-1004.** The node, the period and the currency shall be editable only
  until the first round opens. A different period is a different budget.
- **EARS-1005.** A draft shall consist of a total to distribute and lines with
  exact amounts in minor units. The amount is what is stored; the percentage is
  derived. WHEN the total changes, every amount shall stay as it is and only the
  percentages shall change.
- **EARS-1006.** Each line shall offer three equal ways to set its amount: a
  slider, an exact amount field and a percentage field. WHEN any of them changes,
  the other two shall follow at once. A percentage typed in becomes
  `total × percentage ÷ 100`, rounded half up to a minor unit; a percentage shown
  is rounded to one decimal and is display only, so shown percentages may not add
  up to 100.
- **EARS-1007.** Changing one line shall never change another. The board shall
  always show «Не распределено» = total − sum of lines, negative when the lines
  exceed the total, and a negative value shall not stop the editing or saving of a
  draft. A line shall offer «Добавить остаток сюда»; nothing is distributed
  automatically.
- **EARS-1008.** A line shall name an article of the finance directory, not a
  group of articles (spec 736, PR #741) and not an archived one, and each article
  at most once. One line may be «Резерв», which names no article: it is voted like any
  other, but no expense is ever counted against it, so using it takes a change
  proposal that moves money out of it.
- **EARS-1009.** All sliders of a budget shall run on one scale from zero to the
  total, so that lengths compare across lines. The step shall be the largest of
  1, 2 or 5 times a power of ten, in whole currency units, that does not exceed
  one hundredth of the total, and never less than one unit. IF a typed amount
  exceeds the total, THEN the field shall keep it, the slider shall stand at its
  end and the line shall say so.
- **EARS-1010.** Every control of the board shall work from the keyboard and
  without dragging: on a slider the arrow keys move one step, Page Up / Page Down
  ten steps, Home / End to the ends, and a click on the track sets the value. The
  slider shall announce the article, the amount and the percentage.
- **EARS-1011.** IF a draft was saved by someone else after it was opened, THEN
  the system shall refuse the second save, keep what was typed and offer to
  reload. Drafts are never merged.
- **EARS-1012.** The board shall show beside each article what is already spent
  in the period and what is already promised (approved, unpaid requests), and
  shall warn, without refusing, WHEN an amount is below their sum or the total
  exceeds the uncarved rest of the overall limit (spec 338 EARS-351).

### B. Rounds and ballots

- **EARS-1015.** The author shall open the first round of a proposal. The system
  shall refuse it, saying why, IF an initial proposal has an undistributed
  remainder other than zero, has no line with an amount above zero, names an
  article archived since, the voter list is empty, or the deadline is outside
  EARS-1017. For the remainder it shall offer the two ways out: put it into
  «Резерв», or set the total to the sum of the lines.
- **EARS-1016.** WHEN a round opens, the system shall freeze the proposal under
  the budget's next version number, with the article names as they read that day,
  and shall fix the round's voter list as a copy of the budget's. A frozen
  proposal is never edited.
- **EARS-1017.** A round shall have a deadline, the end of a Moscow calendar day:
  seven days ahead by default, at least one full day ahead and not after the
  period's last day. The author may move it later while it has not passed; the
  move is visible on the round. A deadline that has passed cannot be moved.
- **EARS-1018.** A voter shall answer each item with one of «Согласен»,
  «Согласен, есть пожелание», «Возражаю» or «Воздерживаюсь». A wish needs a
  comment and counts as a yes. An objection needs a reason and shall be refused
  without one; the system does not judge the reason. In a change proposal the
  reason says which article it is about.
- **EARS-1019.** The board shall offer «Согласен со всем бюджетом» as one act,
  and the same with exceptions: an answer to named articles and a yes to all the
  rest. «Возражаю против бюджета целиком» shall record the same objection against
  every item.
- **EARS-1020.** A voter may change any answer until the round's deadline; the
  last one counts. Votes are named and visible to every member as soon as they
  are given. An item a voter has not answered is **silence**.
- **EARS-1021.** The author may withdraw a round until it has a result. The
  proposal then ends as «Отозвано» with its votes kept, nothing comes into force,
  and the same lines may be put forward as a new proposal, where votes start
  again.

### C. The pass rule

- **EARS-1025.** An item shall be **accepted** WHEN both hold at the round's
  result: (1) the number of voters who said yes is **more than half of all voters
  on the round's list**; (2) **no objection to the item is unanswered**.
  Otherwise it is not accepted. With `N` voters, `⌊N ÷ 2⌋ + 1` yes votes are
  needed. One person has one vote (question 3).
- **EARS-1026.** An abstention and silence shall both stay in `N` and be neither a
  yes nor an objection: they make a majority harder to reach and never block by
  themselves. No separate quorum exists. Exactly half is not a majority, and
  nobody has a casting vote.
- **EARS-1027.** An objection shall be **answered** WHEN one of these holds:
  1. the objector changed the answer or withdrew the objection;
  2. the author replied in writing, and the objector did not say «Ответ не
     снимает возражение» within two days of the reply, or before the deadline if
     that is later;
  3. the round is a repeat round, and the author replied in writing.

  The author replies; the objector judges the reply; if they disagree, all the
  voters decide in the repeat round. Neither the author nor an administrator can
  mark an objection as answered. A reply is never edited; a further one may be
  added.

- **EARS-1028.** The round shall first collect votes until the deadline. Then, for
  items that have their majority and an objection still open, an **answering
  stage** shall follow: the author has three days from the deadline to reply, and
  the objector the two days of EARS-1027. Votes are closed in this stage; the only
  acts are a reply, «Снимаю возражение» and «Ответ не снимает возражение». A
  withdrawn objection at this stage counts as an abstention, not as a yes.
- **EARS-1029.** The round shall have its result at the earliest of: every voter
  has answered every item and no objection is open or disputed; the deadline has
  passed and no item needs the answering stage; the answering stage has ended for
  every item. The voter whose vote would end the round shall be told so before
  confirming. All items of a round get their result at the same moment.
- **EARS-1030.** An item that is not accepted in the first round, whether for want
  of a majority, for an unanswered objection or for a reply the objector did not
  take, may go to **one repeat round** of the same proposal. All such items go
  together, with the voter list of the first round less anyone removed. For each
  the author either sets a new amount (zero takes the article out) or keeps it and
  says why; the earlier objections and replies stay in view and votes start
  again. An objection in the repeat round needs the author's reply like any other,
  but cannot lead to a third round. IF an item is not accepted there, THEN the
  proposal is over for it, and the same article can be raised only by a new
  proposal.
- **EARS-1031.** The result shall depend only on the recorded votes, replies,
  removals and times, and on the Moscow clock: whoever opens the board after the
  deadline sees the result, with nobody having to close the round, and the same
  facts always give the same result. The board shall show for every item the yes
  votes, the number needed, the objections, the abstentions and the silent, and
  in words why it was or was not accepted.

**Worked examples.** One item each. `N` is the round's list, `Y` yes votes, `O`
objections, `A` abstentions, `S` silent. All figures are invented.

| #   | N   | Y   | O   | A   | S   | Needed | The objections                                       | Result                                                            |
| --- | --- | --- | --- | --- | --- | ------ | ---------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | 7   | 5   | 0   | 1   | 1   | 4      | —                                                    | accepted                                                          |
| 2   | 7   | 3   | 0   | 4   | 0   | 4      | —                                                    | not accepted: nobody is against, but 3 is not more than half of 7 |
| 3   | 6   | 3   | 3   | 0   | 0   | 4      | all answered                                         | not accepted: a tie                                               |
| 4   | 7   | 5   | 1   | 0   | 1   | 4      | no reply in three days                               | not accepted: an unanswered objection                             |
| 5   | 7   | 5   | 1   | 0   | 1   | 4      | author replied, objector silent for two days         | accepted                                                          |
| 6   | 7   | 5   | 1   | 0   | 1   | 4      | author replied, «Ответ не снимает возражение»        | not accepted yet: may go to the repeat round                      |
| 7   | 7   | 4   | 2   | 1   | 0   | 4      | repeat round of 6, both objections have a reply      | accepted                                                          |
| 8   | 7   | 4   | 2   | 1   | 0   | 4      | repeat round of 6, one objection has no reply        | not accepted, final for this proposal                             |
| 9   | 7   | 3   | 1   | 2   | 1   | 4      | author replied before the deadline, objection stands | not accepted: 3 yes votes, whatever becomes of the objection      |
| 10  | 1   | 1   | 0   | 0   | 0   | 1      | —                                                    | accepted, shown as «решение одного человека»                      |

A voter leaves during the round (EARS-1041), starting from `N = 7`, `Y = 4`,
needed 4:

| Who is removed           | N after | Y after | Needed | Result                                                    |
| ------------------------ | ------- | ------- | ------ | --------------------------------------------------------- |
| someone who said nothing | 6       | 4       | 4      | accepted                                                  |
| someone who said yes     | 6       | 3       | 4      | not accepted: 3 of 6 is a tie                             |
| the only objector        | 6       | 4       | 4      | accepted; the objection stays readable and blocks nothing |

A whole budget: total 1,200,000, seven voters, four yes votes needed.

| Line            | Amount    | Share  | Y   | O   | First round                                | Repeat round             | In force  |
| --------------- | --------- | ------ | --- | --- | ------------------------------------------ | ------------------------ | --------- |
| Content         | 420,000   | 35.0 % | 6   | 0   | accepted                                   | —                        | 420,000   |
| Experts         | 300,000   | 25.0 % | 6   | 0   | accepted                                   | —                        | 300,000   |
| Platform        | 200,000   | 16.7 % | 4   | 1   | majority, but the reply was not taken      | 120,000, 5 yes: accepted | 120,000   |
| Promotion       | 120,000   | 10.0 % | 5   | 1   | accepted: replied, two days without a word | —                        | 120,000   |
| Editing         | 60,000    | 5.0 %  | 6   | 0   | accepted                                   | —                        | 60,000    |
| Student support | 36,000    | 3.0 %  | 6   | 0   | accepted                                   | —                        | 36,000    |
| Services        | 24,000    | 2.0 %  | 6   | 0   | accepted                                   | —                        | 24,000    |
| Reserve         | 40,000    | 3.3 %  | 6   | 0   | accepted                                   | —                        | 40,000    |
| **Total**       | 1,200,000 | 100 %  |     |     | 1,000,000 in force, 200,000 not agreed     |                          | 1,120,000 |

After the first round the limit is 1,000,000. After the repeat round it is
1,120,000, and the 80,000 the author gave up belongs to no article. The slider
step of this budget is 10,000: one hundredth of the total is 12,000.

### D. Coming into force, changes and versions

- **EARS-1035.** WHEN a round gives its result, every accepted line of an initial
  proposal shall come into force at once, without waiting for the others. The
  budget's **limit** shall be the sum of the amounts in force. The money of a line
  that was not accepted shall be shown as «Не согласовано», outside the limit, and
  never spread over other lines. The budget reads «Утверждён» when every line was
  accepted, «Утверждён частично» when some were, «Не утверждён» when none was.
- **EARS-1036.** The author or any voter may put forward a change proposal on a
  budget with an amount in force: new amounts for one or several lines, a line
  added or a line set to zero, with a reason. It is one item (EARS-1025), so money
  moved between two articles passes or fails together. The board shall show for
  each line the amount before, after and the difference, and the effect on the
  limit. A single article is re-agreed by a change proposal with one line.
- **EARS-1037.** WHILE a change proposal is not accepted, the last accepted
  amounts shall stay in force, and so they shall when it fails or is withdrawn.
  One article may be in at most one open proposal; a second shall be refused,
  naming the first. A line still contested in the initial proposal is open in
  this sense.
- **EARS-1038.** An article set to zero by an accepted proposal shall stay in the
  history as «Исключена» and leave the limit. An article archived in the directory
  stays in every budget that has it and may be changed there, but shall not be
  added to a budget.
- **EARS-1039.** Every proposal, round, vote, objection, reply and result shall be
  kept, and any two versions of a budget shall be comparable by article: before,
  after, difference, who voted how and what was objected and answered. Nothing is
  overwritten when a newer version comes into force.
- **EARS-1040.** The system shall refuse every direct change of a voted budget's
  amounts, limit, node, period or currency after its first round opens, **whatever
  the role of the session and however the address is reached** (question 4). Closing
  such a budget before its last day is a change proposal like any other. After its
  last day the budget is «Закрыт»: it is read, not changed, and no new round opens.

### E. Who may do what

- **EARS-1041.** The voter list shall be an explicit list of platform members kept
  on the budget, with who set it visible to everyone (question 2). Only
  `platform-admin` may change it. A person added votes from the next proposal. A
  voter who leaves the team during a round may be removed from that round by
  `platform-admin` with a reason; the vote leaves the count, `N` falls, any
  objection of theirs no longer blocks, and the board shows the removal, the reason
  and the recalculated count. Rounds that already have a result never change. IF
  the last voter is removed, THEN the round ends with nothing accepted.
- **EARS-1042.** Creating a budget (node, period, author) shall require
  `finance-approve` or `platform-admin`. The author may be any member, a
  contractor included, because a draft decides nothing; only the author edits the
  draft, opens and withdraws rounds and replies to objections. An author who is
  also on the voter list votes like anyone else. `platform-admin` may appoint
  another author. A change proposal has its own author (EARS-1036).
- **EARS-1043.** A vote shall be accepted only from a member on the round's list,
  for themselves; the server shall refuse everyone else with a readable message,
  `finance-approve` and `platform-admin` included. A person with several roles in
  the project is on the list once and has one vote.
- **EARS-1044.** Every signed-in member may read every budget, draft, vote and
  objection (decision 32 on #115). A draft is labelled as such wherever it shows.
  A session without `platform-user` is refused as on every finance screen.
- **EARS-1045.** The finance section shall list budgets with their state, and show
  a member first what waits for them: a round they have not voted in, an objection
  of theirs that got a reply, and for an author an objection without one.

### F. One plan, one limit

**Decision.** The approved budget **is** the plan #740 reads and **is** the limit
#706 shows for a project. There is no second place to enter either.

- **EARS-1050.** For a node and a day inside a budget's period, the plan of an
  article shall be its amount in force, and zero for an article the budget does
  not have. The plan-against-actual screen (#740) shall not offer to enter or edit
  an article's total. It may spread that total over the months of the period,
  without a vote, because the total does not change; what is not spread yet, or is
  spread beyond a total lowered since, is shown as a difference. A period budget of
  BBM as a whole and the budgets of projects are two readings and are never added.
- **EARS-1051.** For a project node with a voted budget, the dashboard limit
  (#706) shall be that budget's limit (EARS-1035), «spent» being counted from its
  first to its last day. The budget shown is the one whose period holds today, else
  the latest one that has begun. WHEN the first line of a voted budget comes into
  force, a limit set directly on that node shall be retired in the same act, and
  while a voted budget is open there the direct form shall be refused on that node.
- **EARS-1052.** The overall limit on the root stays a record of its own, set by
  `finance-approve` (question 4). A period budget of BBM as a whole is a plan
  inside it and never replaces it. In the carving of spec 338 EARS-351 a project
  budget shall count with its limit until its last day and, after it, with what was
  spent in its period, so that unspent money returns to the overall limit.
- **EARS-1053.** Spending beyond an article or the budget shall be shown, never
  refused: no payment is blocked. An overspent article shall offer to start a
  change proposal.

**What follows for the two issues** once the go is given: #740 loses «entered and
edited in the section» for article totals, keeps the spread by month, and is
blocked by #747. #706 keeps the direct form only for nodes without a voted budget,
and needs the period of EARS-1051; whether it waits for #747 is settled then.
Neither issue has been edited.

## States

- **Budget:** «Черновик» → «На согласовании» → «Утверждён» / «Утверждён частично»
  / «Не утверждён» → «Закрыт». A change proposal does not move a budget out of
  «Утверждён».
- **Proposal:** «Черновик» → «Идёт голосование» → («Ждёт ответа на возражения») →
  «Принято» / «Принято частично» / «Не принято» / «Отозвано». From «Принято
  частично» and «Не принято» it may go back to a vote once, for the repeat round.
- **Article:** «Согласована», «Есть возражение», «Нет большинства», «Не
  согласована», «Изменение на согласовании» (the amount in force beside it),
  «Исключена».

## Edge cases

| Case                                                    | What happens                                                                | Clause     |
| ------------------------------------------------------- | --------------------------------------------------------------------------- | ---------- |
| the deadline passes without a majority                  | not accepted; the author may open the repeat round; amounts in force stay   | 1030, 1037 |
| an objection arrives in the last minute                 | the answering stage gives the author three days                             | 1028       |
| the author never replies                                | not accepted, however many said yes                                         | 1025       |
| the author replies on the last day                      | the objector still has two days                                             | 1027       |
| the objector leaves the team                            | the removal unblocks the item; the objection stays readable                 | 1041       |
| the author leaves the team                              | an administrator appoints another author                                    | 1042       |
| a holder joins during a round                           | votes from the next proposal                                                | 1041       |
| the list changes between the first and the repeat round | the repeat round keeps the first round's list, less anyone removed          | 1030       |
| a person is both a co-author and a contractor           | on the list once, one vote                                                  | 1043       |
| the period began before the budget was approved         | allowed; spent money counts from the first day                              | 1051       |
| the period ends during the answering stage              | the result still counts; no new round opens                                 | 1028, 1040 |
| an article is renamed or merged in the directory        | the version keeps the name it was voted under; the line follows the article | 1016       |
| an article is archived between the draft and the round  | opening is refused, naming it                                               | 1015       |
| spending lands on an article the budget does not have   | shown against a plan of zero                                                | 1050       |
| the new amount is below what is spent and promised      | a warning with the excess; allowed                                          | 1012       |
| a cost in another currency                              | an estimate in the budget's currency; the actual is valued by spec 338      | 1003       |
| the overall limit's currency must change                | refused while a budget of this kind is open                                 | 1003       |

## CRUD check (task-cycle stage 1a)

| Object     | Create                              | Update                                                          | Delete                                                         |
| ---------- | ----------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------- |
| budget     | `finance-approve`, `platform-admin` | its author; node, period, currency only until the first round   | a draft that never opened a round; otherwise **no**, it closes |
| voter list | `platform-admin`                    | `platform-admin`; in an open round only a removal with a reason | no; an empty list only stops a round from opening              |
| proposal   | the author; a change also any voter | while a draft, by its author                                    | while a draft; afterwards **no**, withdraw                     |
| round      | the proposal's author               | the deadline, later only                                        | no                                                             |
| vote       | a voter, own only                   | until the deadline                                              | no; «Воздерживаюсь» instead                                    |
| reply      | the proposal's author               | no; add another                                                 | no                                                             |

Read: every member, for all of them (EARS-1044).

## Data model (lead-level engineering decisions)

One additive migration, in #747. Only one migration may be in flight in the
repository, so #747 checks the open PRs first.

- `finance_budget` gains `mode` (`direct`, the default, or `voted`), `ends_on`,
  the author and a closing date. The partial unique index «one live per project»
  narrows to `direct`; a date-range exclusion constraint holds EARS-1002 for
  `voted`. `limit_amount` becomes nullable for `voted` only and is written by the
  act that records a result, never by the direct handlers, so the readings of spec
  338 §D–§E keep one record to read.
- New tables: voter list; proposal; proposal line (article or reserve, name as
  voted, amount, amount before); round; round voter (removal and its reason); vote
  (item, answer, text); reply. All carry audit columns and the capture trigger.
- The pass rule is one pure function of facts and time, tested on the worked
  examples. A read after the deadline computes the result without writing; the
  next write records it. Both give the same answer (EARS-1031), so no scheduler is
  needed.

## The slider

Researched for this spec; the rest of the research is on #746.

- **Rule.** A slider always has a number field beside it:
  [Carbon](https://carbondesignsystem.com/components/slider/usage/) pairs them by
  default and warns against very large ranges, which a budget is. A track click and
  a text field both satisfy
  [WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements).
  Keys follow the
  [WAI-ARIA slider pattern](https://www.w3.org/WAI/ARIA/apg/patterns/slider/), which
  also warns that some touch screen readers handle sliders badly: the amount and
  percentage fields are the way round it.
- **Registry search.** [shadcn/ui](https://ui.shadcn.com/docs/components/slider) has
  a slider, with no field beside it, also in a
  [Radix](https://www.radix-ui.com/primitives/docs/components/slider) version, and
  `radix-ui` is already a dependency here.
  [Origin UI](https://coss.com/origin/slider) has «slider with input» on Base UI.
  [Intent UI](https://intentui.com/docs/components/controls/slider) pairs one with a
  number field on React Aria. Kibo UI lists none.
- **Proposal.** Copy the shadcn slider (Radix version) into `src/ui` in #747 and
  compose it with the existing `InputGroup`. No new dependency. The row in
  `docs/design/ui-whitelist.md` is added when the built control is accepted.
- **Not verified:** the licence of the copied file (read it when copying), and the
  control with a screen reader on a touch device.

## Design gate (stage 1b)

Three layouts go to the owner for a pick; the link is on #746. No markup starts
before the pick is recorded there and vendored into `design-source/`.

- **A. Table** (recommended) — a row per article with a slider on one scale; while
  voting, the same row shows each person's answer.
- **B. Ribbon and one article** — the budget as one divided bar; the chosen
  article opens below it with its control, its votes and its discussion.
- **C. Columns by agreement** — a card per article that moves between columns.

They differ in layout only: every clause above holds in each.

## Acceptance scenarios

On the acceptance stand, at `/p/finance/budgets`, with invented data and seven
test voters.

1. **Draft** (EARS-1001, 1005–1010, 1012). Create a budget for a project and a
   period with a total of 1,200,000. Set an article with the slider, another by
   amount, a third by 10 %: it becomes 120,000 and the other two do not move.
   Lower the total to 1,000,000: amounts stay, percentages change, «Не
   распределено» falls by 200,000 and may be negative. Repeat one change with the
   keyboard alone.
2. **Opening** (EARS-1015–1017). With a remainder the round does not open and two
   ways out are offered. Put it into «Резерв» and open the round: the amounts can
   no longer be edited and the deadline is seven days ahead.
3. **Voting** (EARS-1018–1020, 1043). One voter agrees with everything in one
   act. Another agrees except for «Платформа»; without a reason the objection is
   refused. A member who is not on the list sees everything and has no vote, also
   when the address is called directly.
4. **Result** (EARS-1025–1031, 1035). Play the whole-budget example: after the
   first round 1,000,000 is in force and 200,000 is «Не согласовано»; each article
   says in words why.
5. **Objection and repeat round** (EARS-1027, 1028, 1030). The author replies, the
   objector answers «Ответ не снимает возражение», the author lowers the article to
   120,000, only that article is voted again, and the limit becomes 1,120,000.
6. **No majority, a tie, no reply** (EARS-1025, 1026). Rows 2, 3 and 4 of the
   worked examples, each with its reason in words.
7. **A change** (EARS-1036, 1037, 1039). Propose +60,000 to «Эксперты», −40,000
   from «Резерв» and −20,000 from «Продвижение» as one change. Until it is accepted
   the old amounts are in force and a second change of «Эксперты» is refused. Then
   compare the two versions by article.
8. **Nobody goes round the vote** (EARS-1040, 1051). As `finance-approve` and as
   `platform-admin`, try to change the limit of that project on the budget page and
   by calling the address directly: refused, with the reason.
9. **A voter leaves** (EARS-1041). Remove a voter during a round with a reason: the
   count changes in view of everyone and the reason is shown.
10. **One plan** (EARS-1050–1053). The project's limit on the dashboard equals the
    sum in force; the overall limit does not change; spending beyond an article is
    shown and the payment goes through.

## Out of scope

The role model (#748); plan against actual and the spread by month (#740); the
project selector (#706); votes by share, anonymous votes, delegation, silence as
consent; automatic redistribution; several drafts voted against each other;
tolerance thresholds; blocking payments; messages outside the portal; the legal
force of an approval towards investors or under company documents.

## Open questions

Question 1 of #746 is answered (above). These four were **not asked yet**. The
recommended option is written into the clauses so that the spec reads whole.

2. **Who votes on the first budget?** Written in as: a list kept per budget,
   starting with the people the owner names.
   _`proposed - owner decision pending`._ «Everyone with a share»: the portal has
   no register of shares, so EARS-1041 waits for #748. «Only the budget owners of
   the financial model»: the clauses stay and the list is short, but that is
   narrower than requirement 3.
3. **Do votes weigh the same?** Written in as: one person, one vote.
   _`proposed - owner decision pending`._ By size of share: EARS-1025 counts shares
   instead of people, every worked example changes and a register of shares is
   needed. With the published profit proportions as weights the investors' block
   alone always has a majority.
4. **What happens to one person editing a limit?** Written in as: the vote governs
   project and period budgets, the overall limit stays with `finance-approve`.
   _`proposed - owner decision pending`._ The overall limit voted too: EARS-1052,
   spec 338 EARS-339 and the whole of spec 584 §H change, and the decision on #581
   is reopened. The finance role may override: EARS-1040 and scenario 8 go, and one
   edit can cancel a vote.
5. **Are the roles built now as well?** Written in as: the budget first, with the
   list kept by hand; roles next (#748).
   _`proposed - owner decision pending`._ Together: #747 is blocked by #748, and
   EARS-1041 fills the list from roles from the start.

**To confirm at the go, not recorded as the owner's decisions:**

- at most one repeat round, which decides even over a standing objection once it
  has a reply (EARS-1027, 1030); without this limit one person could keep an
  article open for ever;
- what «answered» means, and that the objector judges the reply first (EARS-1027);
- the times: seven days to vote, three to reply, two to react (EARS-1017, 1027,
  1028);
- votes visible as soon as they are given (EARS-1020);
- who may create and draft a budget, a contractor included (EARS-1042);
- a budget of BBM as a whole for a period is a plan inside the overall limit, not a
  new limit (EARS-1052);
- an accepted article comes into force without waiting for the rest (EARS-1035);
- closing a budget early takes a vote (EARS-1040).

**Wording outside this repository.** The published financial model says rates and
disputes are decided by «владельцы бюджета» without defining them. Once question 2
is answered, that text has to agree with it; the change belongs to the knowledge
base (`bbm-kb`).
