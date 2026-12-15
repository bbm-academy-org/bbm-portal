---
status: Draft
issue: 746
updated: 2026-12-15
---

# Budget approval: drafting a budget and approving it by its holders — spec (issue #746)

- **Issues:** #746 (this spec and its Stage-A pick), built by #747. Who votes comes
  from the participation roles of #748 (`docs/specs/748-participation-roles.md`), which
  therefore blocks #747. All are under epic #115.
- **Owner approval so far:** the owner's statements, the answers to questions 1, 2
  and 5, the layout pick and the acceptance of the combined board (next section). The
  go on this text is **not given** and five questions are open («Open questions»).
  Nothing is built from a `Draft`.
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

**Who votes, and when the roles are built** (Anton, in chat, 2026-12-15; the whole
statement with its translation is in spec 748). Two sentences of it bind this spec:

- «исполнитель в каждом проекте, он не имеет права голоса. Все остальные инвесторы,
  авторы и соавторы, они имеют право голоса» ("a contractor on each project has no
  right to vote. All the others, investors, authors and co-authors, have the right to
  vote"). It answers **question 2**: voters come from the roles people hold on the
  project, not from a list typed in for each budget.
- «может быть, просто сейчас такую вот присвоение роли насчет модели данных добавить
  […] а потом сделаем уже экран» ("perhaps just add the role assignment to the data
  model now […] and then make the screen"). It answers **question 5**: the role data
  and the assignments are built now, before the vote; the screen for assigning comes
  later.

**Layout picked** (Anton, in chat, 2026-12-15, translated closely; the original is
on #746): "The base is B, because it is clear at once that to give money to one
article you have to take it from another. But the clear picture from A should
simply stay below. I would also add a treemap, so that the distribution is easy to
see as well." Two things follow: the layout («Design gate»), and the rule his reason
states, that **the total is fixed and money only moves** (EARS-1007).

**Board accepted** (Anton, in chat, 2026-12-15: «Да, принято», "Yes, accepted", to the
question whether the combined board, the ribbon with the table below and the treemap,
is what he meant). This accepts its layout and look. It is not a go on this text.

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
- Who may vote: **portal data, not a claim**: the participation roles of spec 748.
  They differ per project and period, and a change of sign-in role does not reach open
  sessions at once (#333). This spec keeps no register of holders, only
  the list each proposal was opened with.
- The ballot vocabulary: the consent answers of `/p/vote` (#575). Its poll record
  is not reused: it has no voter list, deadline, pass rule or link to a subject,
  and adding them would make it a general voting engine.
- Articles: the finance directory (`finance_category`). Limits, spent and
  carving: spec 338 §D–§E; no figure is redefined here.

**Donor & benchmark pass:** done, sources on #746 (first comment) and, for the
slider, in «The slider». Taken: a slider never stands alone; no article changes
silently, so every move names its source and its destination; an approved budget is
frozen and changes through a new version; a base of all voters makes a quorum unnecessary. Not taken:
share-weighted votes, tolerance thresholds, silence as consent.

## Current behavior → replacement delta

| Today                                                               | After #747                                                                                |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| one limit figure with a start date and no end, on the fund only     | also a budget of one project, or of BBM as a whole, for a period, made of articles        |
| `finance-approve` sets and changes it alone, at once                | unchanged for the overall limit; a voted budget changes only through an accepted proposal |
| no draft, no discussion, no versions; the edit audit is the history | drafts, rounds with named votes and objections, versions that can be compared             |
| nothing shows what an increase is taken from                        | every amount comes from a named source: another article or «Не распределено»              |
| nobody can see whether the people concerned agree                   | the state of every article, who voted how, what was objected and what was answered        |
| nothing says who holds a budget                                     | the investors, authors and co-authors of the project vote (spec 748)                      |

## Words used here

- **Budget** — one project node or BBM as a whole (the root node), one period,
  one currency, an author, and the amounts in force.
- **Author of the budget** («автор бюджета») — whoever draws it up. Always named in
  full on screen, because «Автор» alone is a participation role on the project
  (spec 748). «The author» in the clauses below means the author of the budget.
- **Voter** — a member with a voting role on the project: «Инвестор», «Автор» or
  «Соавтор» (spec 748). «Исполнитель» is not one.
- **Voter list** — the voters a proposal was opened with, copied on that day.
- **Article line** — a directory article and its amount in the budget. One line,
  «Резерв», has no directory article (EARS-1008).
- **Total** — the money a proposal distributes. It is the sum of the lines and
  «Не распределено».
- **«Не распределено»** — the part of the total that belongs to no article. It is a
  source and a destination like an article, but not a line: nobody votes on it.
- **Move** — an amount taken from one named source and given to one named
  destination. Each of them is an article line or «Не распределено».
- **Proposal** — a numbered, frozen set of lines put to the vote. The **initial**
  proposal sets the whole budget; a **change** proposal alters a budget in force.
- **Round** — one vote on a proposal, with a deadline. A proposal has a first round
  and at most one **repeat round**, both with the same voter list.
- **Item** — what is counted separately. In an initial proposal each line is an
  item. A change proposal is **one** item, however many lines it alters.
- **In force** — the last accepted amount of an article.

## Requirements

### A. The budget and its draft

- **EARS-1001.** The finance module shall keep a budget for one node and one
  period: a name, the node (a project, or the root for BBM as a whole), the first
  and last day, the currency and an author. Like every budget it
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
  derived. In a new draft the whole total is «Не распределено». The total shall
  change only by the author's own act on the total, never as a result of a move.
  WHEN the author raises it, the added money shall go to «Не распределено»; WHEN the
  author lowers it, the difference shall come out of «Не распределено». Every amount
  stays as it is and only the percentages change. IF the new total is below the sum
  of the lines, THEN the system shall refuse it and say how much has to be returned
  to «Не распределено» first (`agent-proposed`).
- **EARS-1006.** Each line shall offer three equal ways to set its amount: a
  slider, an exact amount field and a percentage field. Each of them makes a move
  (EARS-1007) between the line and the source chosen for the table (EARS-1013).
  WHEN any of them changes, the other two shall follow at once. A percentage typed
  in becomes `total × percentage ÷ 100`, rounded half up to a minor unit; a
  percentage shown is rounded to one decimal and is display only, so shown
  percentages may not add up to 100.
- **EARS-1007.** While a budget is being distributed its total shall be fixed, and
  an amount shall change only by a move: what the destination gains, the source
  loses, and no other line changes. The board shall name both sides and show their
  amounts before and after. «Не распределено» shall always be visible with its
  amount, as a source and as a destination. No source may go below zero: IF a move
  asks for more than the source holds, THEN the system shall refuse it, say what is
  missing and offer to take what is there. Nothing is taken or distributed
  automatically, and the last move can be undone. The fixed total and the named
  source follow the owner's pick; the refusal and the undo are `agent-proposed`.
- **EARS-1008.** A line shall name an article of the finance directory, not a
  group of articles (spec 736, PR #741) and not an archived one, and each article
  at most once. One line may be «Резерв», which names no article: it is voted like any
  other, but no expense is ever counted against it, so using it takes a change
  proposal that moves money out of it.
- **EARS-1009.** All sliders of a budget shall run on one scale from zero to the
  total, so that lengths compare across lines. A slider shall stop at the line's
  amount plus what the chosen source holds, and that reach shall be visible on the
  track. The step shall be the largest of
  1, 2 or 5 times a power of ten, in whole currency units, that does not exceed
  one hundredth of the total, and never less than one unit. IF a typed amount needs
  more than the source holds, THEN the field shall keep what was typed, the stored
  amounts shall not change and the line shall answer as EARS-1007 says.
- **EARS-1010.** Every control of the board shall work from the keyboard and
  without dragging: on a slider the arrow keys move one step, Page Up / Page Down
  ten steps, Home / End to the ends, and a click on the track sets the value. The
  slider shall announce the article, the amount and the percentage. An edge of the
  ribbon shall move by one step with the arrow keys and announce both neighbours
  with their amounts. The form «Переместить / Откуда / Куда» shall make any move,
  between neighbours or not, without dragging.
- **EARS-1011.** IF a draft was saved by someone else after it was opened, THEN
  the system shall refuse the second save, keep what was typed and offer to
  reload. Drafts are never merged.
- **EARS-1012.** The board shall show beside each article what is already spent
  in the period and what is already promised (approved, unpaid requests), and
  shall warn, without refusing, WHEN an amount is below their sum or the total
  exceeds the uncarved rest of the overall limit (spec 338 EARS-351).

- **EARS-1013.** Above the table the author shall choose one source, named there:
  «Разницу в строке брать из и возвращать в», «Не распределено» by default. A row's
  increase shall come from it and a row's decrease shall return to it. WHILE the
  chosen source is the row being changed, «Не распределено» shall stand in for it.
  The whole rule is `agent-proposed`: the owner asked for the table, not for this.
- **EARS-1014.** The board shall show one set of amounts in three views, with the
  same article numbers in each, and an article selected in one shall be selected in
  all:
  1. the **ribbon**, the main view: the total as one bar whose widths are amounts,
     with «Не распределено» as its last, hatched segment. In a draft, dragging an
     edge moves money between the two neighbours. In a vote and in its result the
     edges are fixed and the colour shows the state of each article, with the sum of
     money in each state beside it;
  2. the **table** of all articles below it: the row controls in a draft, the named
     answers, the count and the state in a vote, the result and its reason
     afterwards;
  3. the **treemap**, an extra view of where the money goes: areas are amounts,
     colours are the directory's groups of articles, with the sum and share of each
     group. It is read and used to select an article, never to change an amount. It
     stands still during a drag and is redrawn when the drag ends.

  The three views are the owner's pick; what each shows in detail is
  `agent-proposed`.

### B. Rounds and ballots

- **EARS-1015.** The author shall open the first round of a proposal. The system
  shall refuse it, saying why, IF an initial proposal has money left in
  «Не распределено» or no line with an amount above zero, a line names an article
  archived since, nobody has a voting role on the project that day (EARS-1043), or the
  deadline is outside EARS-1017. For undistributed money it shall offer the two ways
  out: move it into «Резерв», or lower the total to the sum of the lines.
- **EARS-1016.** WHEN a round opens, the system shall freeze the proposal under
  the budget's next version number, with the article names as they read that day.
  WHEN it is the proposal's first round, the system shall in the same act take the
  voter list (EARS-1041). A frozen proposal is never edited.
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
  together, with the voter list of the first round. For each
  the author either sets a new amount (zero takes the article out) or keeps it and
  says why. A new amount is a move here too: what is given up goes to
  «Не распределено», and an increase may take only from there, never from an accepted
  article (`agent-proposed`); the earlier objections and replies stay in view and votes start
  again. An objection in the repeat round needs the author's reply like any other,
  but cannot lead to a third round. IF an item is not accepted there, THEN the
  proposal is over for it, and the same article can be raised only by a new
  proposal.
- **EARS-1031.** The result shall depend only on the voter list, the recorded votes,
  replies and times, and on the Moscow clock: whoever opens the board after the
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
1,120,000, and the 80,000 the author gave up is in «Не распределено», so the total
stays 1,200,000. The slider step of this budget is 10,000: one hundredth of the total
is 12,000.

### D. Coming into force, changes and versions

- **EARS-1035.** WHEN a round gives its result, every accepted line of an initial
  proposal shall come into force at once, without waiting for the others. The
  budget's **limit** shall be the sum of the amounts in force. The money of a line
  that was not accepted shall be shown as «Не согласовано», outside the limit, and
  never spread over other lines; once the proposal is over for that line, it becomes
  «Не распределено» (`agent-proposed`). The budget reads «Утверждён» when every line was
  accepted, «Утверждён частично» when some were, «Не утверждён» when none was.
- **EARS-1036.** The author, or any member with a voting role on the project that day,
  may put forward a change proposal on a budget with an amount in force: one or several
  moves, each with its source and its destination, and a reason. A line is added by moving money to it and taken out by
  moving all of its money away. The proposal is one item (EARS-1025), so all its
  moves pass or fail together. A single article is re-agreed by one move between it
  and «Не распределено» or another article. Moves leave the total as it is; a move
  from or to «Не распределено» changes the limit (EARS-1035), which is the sum of
  the articles only. A change of the total itself shall be a separate, named part of
  the proposal: a raise adds money to «Не распределено», a cut takes it from there
  (`agent-proposed`). Whether a vote may raise the total at all is open
  (question 6). The board shall show every move, the amount of each line before,
  after and the difference, and the effect on the limit and on the total.
- **EARS-1037.** WHILE a change proposal is not accepted, the last accepted
  amounts shall stay in force, and so they shall when it fails or is withdrawn.
  One article may be in at most one open proposal; a second shall be refused,
  naming the first. Money that an open proposal takes from «Не распределено» shall
  be held for it and not be offered to another (`agent-proposed`). A line still
  contested in the initial proposal is open in
  this sense.
- **EARS-1038.** An article set to zero by an accepted proposal shall stay in the
  history as «Исключена» and leave the limit. An article archived in the directory
  stays in every budget that has it and may be changed there, but shall not be
  added to a budget.
- **EARS-1039.** Every proposal, round, vote, objection, reply and result shall be
  kept, and any two versions of a budget shall be comparable by article: before,
  after, difference, the moves between them, who voted how and what was objected and
  answered. Nothing is overwritten when a newer version comes into force.
- **EARS-1040.** The system shall refuse every direct change of a voted budget's
  amounts, limit, node, period or currency after its first round opens, **whatever
  the role of the session and however the address is reached** (question 4). Closing
  such a budget before its last day is a change proposal like any other. After its
  last day the budget is «Закрыт»: it is read, not changed, and no new round opens.

### E. Who may do what

- **EARS-1041.** Voters shall come from participation roles, never from a list typed in
  for a budget (owner, 2026-12-15). WHEN the first round of a proposal opens, the
  system shall ask spec 748 (EARS-1130) who may vote on the budget's project on that
  Moscow day and keep the answer as the proposal's voter list, with the roles each
  person held. Each person is on it once, however many roles they hold. The list is
  then fixed for both rounds of the proposal: no later change of a role, and no
  deactivation of a member, shall alter it, its `N` or a vote. Nobody shall add or
  remove a voter, `platform-admin` included. A list that no longer fits is replaced by
  withdrawing the proposal before its result (EARS-1021) and opening a new one. That
  the list is taken on this day and then fixed is `agent-proposed`.
- **EARS-1042.** Creating a budget (node, period, author) shall require
  `finance-approve` or `platform-admin`. The author may be any member, a
  contractor included, because a draft decides nothing; only the author edits the
  draft, opens and withdraws rounds and replies to objections. Drawing a budget up
  gives no vote by itself: an author of the budget votes only with a voting role on
  the project, and then like anyone else. `platform-admin` may appoint
  another author. A change proposal has its own author (EARS-1036).
- **EARS-1043.** A vote shall be accepted only from a member on the proposal's voter
  list, for themselves; the server shall refuse everyone else with a readable message,
  `finance-approve` and `platform-admin` included. Before a round opens, the board shall
  show who would vote today, with their roles, how many yes votes that takes, and that
  the list is fixed on opening. IF nobody has a voting role on the project, THEN the
  round shall not open and the board shall say so and name who assigns roles. IF only
  one person has, THEN the author shall be told before opening that this one person
  decides, and the result is shown as «решение одного человека» (`agent-proposed`). IF
  the budget is of BBM as a whole, THEN the round shall not open until question 7 is
  answered, and the board shall say why.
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

| Case                                                   | What happens                                                                | Clause     |
| ------------------------------------------------------ | --------------------------------------------------------------------------- | ---------- |
| the deadline passes without a majority                 | not accepted; the author may open the repeat round; amounts in force stay   | 1030, 1037 |
| an objection arrives in the last minute                | the answering stage gives the author three days                             | 1028       |
| the author never replies                               | not accepted, however many said yes                                         | 1025       |
| the author replies on the last day                     | the objector still has two days                                             | 1027       |
| the objector leaves the team                           | the reply answers the objection after two days without a word               | 1027, 1041 |
| the author leaves the team                             | an administrator appoints another author                                    | 1042       |
| a voter leaves or loses the role during a round        | stays on the list and in `N`; the next proposal takes a new list            | 1041       |
| a holder joins during a round                          | votes from the next proposal                                                | 1041       |
| roles change between the first and the repeat round    | the repeat round keeps the list of the first                                | 1030, 1041 |
| a role turns out to be recorded wrongly                | corrected under spec 748; the author may withdraw and open a new proposal   | 1021, 1041 |
| nobody has a voting role on the project                | the round does not open; the board says where roles are assigned            | 1015, 1043 |
| one person has a voting role                           | the round opens after a warning; their yes is enough                        | 1043       |
| a person is both a co-author and a contractor          | on the list once, one vote (question 8)                                     | 1041       |
| a budget of BBM as a whole                             | it can be drafted; its round does not open until question 7 is answered     | 1043       |
| the period began before the budget was approved        | allowed; spent money counts from the first day                              | 1051       |
| the period ends during the answering stage             | the result still counts; no new round opens                                 | 1028, 1040 |
| an article is renamed or merged in the directory       | the version keeps the name it was voted under; the line follows the article | 1016       |
| a move asks for more than its source holds             | refused, with what is missing and an offer to take what is there            | 1007       |
| the total is lowered below what is distributed         | refused, saying how much to return to «Не распределено» first               | 1005       |
| two open changes need the same undistributed money     | the first holds it; the second sees only the rest                           | 1037       |
| an article is archived between the draft and the round | opening is refused, naming it                                               | 1015       |
| spending lands on an article the budget does not have  | shown against a plan of zero                                                | 1050       |
| the new amount is below what is spent and promised     | a warning with the excess; allowed                                          | 1012       |
| a cost in another currency                             | an estimate in the budget's currency; the actual is valued by spec 338      | 1003       |
| the overall limit's currency must change               | refused while a budget of this kind is open                                 | 1003       |

## CRUD check (task-cycle stage 1a)

| Object     | Create                                                  | Update                                                        | Delete                                                         |
| ---------- | ------------------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------- |
| budget     | `finance-approve`, `platform-admin`                     | its author; node, period, currency only until the first round | a draft that never opened a round; otherwise **no**, it closes |
| voter list | the system, when a first round opens                    | **no**, for any role                                          | no                                                             |
| proposal   | the author; a change also any member with a voting role | while a draft, by its author                                  | while a draft; afterwards **no**, withdraw                     |
| round      | the proposal's author                                   | the deadline, later only                                      | no                                                             |
| vote       | a voter, own only                                       | until the deadline                                            | no; «Воздерживаюсь» instead                                    |
| reply      | the proposal's author                                   | no; add another                                               | no                                                             |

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
- New tables: proposal, with its total; proposal line (article or
  reserve, name as voted, amount, amount before); proposal move (source,
  destination, amount; in a change proposal); proposal voter (the member and the
  roles held on the day the list was taken); round; vote (item, answer, text); reply.
  All carry audit columns and the capture trigger.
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
- **Linked amounts.** A product with chained sliders
  [stopped taking the excess silently](https://blog.iseesystems.com/stella-ithink/a-better-chained-slider/)
  from the other lines. Here the link is kept and made visible: the source is named
  before the change, and only that source pays (EARS-1007, 1013).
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

**Picked: B as the base, with A's table below it and a treemap as an extra view**
(Anton, in chat, 2026-12-15). **The combined board drawn from the pick is accepted**
(Anton, in chat, 2026-12-15: «Да, принято»). Both are recorded on #746. The board is
vendored in `design-source/finance/budget-approval/`, fidelity `canvas`; the three
original options stay on the canvas as an archive.

**Where the board and this spec disagree, the spec wins:**

- it labels one voter «автор курса»; the role is «Автор» (spec 748);
- its own-answer buttons are three; «Согласен, есть пожелание» is the fourth
  (EARS-1018);
- its «Кто голосует» panel does not say that the list is as of today and is fixed on
  opening, and does not show the cases of no voter and one voter (EARS-1043).

**Not drawn on it,** decided at build in the agent's zone and recorded in the PR:
loading, no access, a member who may only read, the form of the
author's reply, a change proposal and the comparison of two versions.

Top to bottom, the same order on the draft, the vote and the result:

1. **The ribbon panel**, the dominant one: the key figures, then the ribbon. In a
   draft the form «Переместить / Откуда / Куда» follows, with both amounts before
   and after and the undo of the last move; in a vote, «Согласен со всем бюджетом»
   and the objection to the whole.
2. **The table of all articles**, with the source selector above it in a draft.
3. **The treemap**, beside the table where the width allows and below it on narrower
   screens, with the group sums under it.

After them come what is left to do before the vote and who votes (draft), the
objections and replies (vote), or the repeat round (result). The ribbon answers
"what does this take from", the table "what exactly does each article have", the
treemap "what is most of the money for". On a phone the ribbon offers only the edges
of the selected article, and the table becomes a list.

## Acceptance scenarios

On the acceptance stand, at `/p/finance/budgets`, with invented data and seven
invented members who have a voting role on the project, entered as spec 748 says.

1. **Draft** (EARS-1001, 1005–1010, 1012–1014). Create a budget for a project and a
   period with a total of 1,200,000: all of it is «Не распределено». Set «Контент»
   to 420,000 with the slider, «Эксперты» to 300,000 by amount and «Продвижение» to
   10 %: it becomes 120,000 and 360,000 is left. Drag the edge between «Контент» and
   «Эксперты» by 50,000: they become 470,000 and 250,000, and nothing else moves.
   Undo it, and make the same move with the form and the keyboard alone. Choose
   «Контент» as the table's source and raise «Продвижение» by 20,000: «Контент» falls
   by 20,000. Ask for more than the source holds: refused, with what is missing.
   The total has been 1,200,000 throughout. Lower it to 1,000,000: the amounts stay
   and 160,000 is left. Lower it to 800,000: refused, 40,000 has to be returned
   first. An article selected in the treemap is selected in the ribbon and the table.
2. **Opening** (EARS-1015–1017, 1041, 1043). The draft names the seven people who
   would vote today, with their roles; a contractor of the project is not among them.
   On a project where nobody has a voting role the round does not open and the board
   says why. With money in «Не распределено» it does not open either, and two ways out
   are offered. Move it into «Резерв» and open the round: the
   amounts can no longer be edited and the deadline is seven days ahead.
3. **Voting** (EARS-1018–1020, 1041, 1043). One voter agrees with everything in one
   act. Another agrees except for «Платформа»; without a reason the objection is
   refused. A member who is not on the list sees everything and has no vote, also
   when the address is called directly.
4. **Result** (EARS-1025–1031, 1035). Play the whole-budget example: after the
   first round 1,000,000 is in force and 200,000 is «Не согласовано»; each article
   says in words why.
5. **Objection and repeat round** (EARS-1027, 1028, 1030). The author replies, the
   objector answers «Ответ не снимает возражение», the author lowers the article to
   120,000, only that article is voted again, the limit becomes 1,120,000 and 80,000
   is «Не распределено».
6. **No majority, a tie, no reply** (EARS-1025, 1026). Rows 2, 3 and 4 of the
   worked examples, each with its reason in words.
7. **A change** (EARS-1036, 1037, 1039). Propose two moves to «Эксперты» as
   one change: 40,000 from «Резерв» and 20,000 from «Продвижение». «Эксперты» gains
   60,000; the limit and the total stay. Until it is accepted
   the old amounts are in force and a second change of «Эксперты» is refused. Then
   compare the two versions by article.
8. **Nobody goes round the vote** (EARS-1040, 1051). As `finance-approve` and as
   `platform-admin`, try to change the limit of that project on the budget page and
   by calling the address directly: refused, with the reason.
9. **Roles change during a vote** (EARS-1041). End one voter's role and give another
   member one while a round is open: the list, the count and the number needed stay.
   The next proposal is opened with the new people. As `platform-admin`, look for a
   way to change the list: there is none.
10. **One plan** (EARS-1050–1053). The project's limit on the dashboard equals the
    sum in force; the overall limit does not change; spending beyond an article is
    shown and the payment goes through.

## Out of scope

The role model and the assignments (#748) and the screen for them (#760); plan
against actual and the spread by month (#740); the project selector (#706); votes by share, anonymous votes, delegation, silence as
consent; automatic redistribution; several drafts voted against each other;
tolerance thresholds; blocking payments; messages outside the portal; the legal
force of an approval towards investors or under company documents.

## Open questions

Questions 1, 2 and 5 of #746 are answered («What the owner said»). These five are
**not answered yet**. One option of 3, 4, 6 and 8 is written into the clauses so that
the spec reads whole; question 7 is written in as a refusal. The numbers are those used
on #746.

**Question 3. Do votes weigh the same?** Written in as: one person, one vote.
_`proposed - owner decision pending`._ By size of share: EARS-1025 counts shares
instead of people, every worked example changes and a register of shares is
needed. With the published profit proportions as weights the investors' block
alone always has a majority.

**Question 4. What happens to one person editing a limit?** Written in as: the vote governs
project and period budgets, the overall limit stays with `finance-approve`.
_`proposed - owner decision pending`._ The overall limit voted too: EARS-1052,
spec 338 EARS-339 and the whole of spec 584 §H change, and the decision on #581
is reopened. The finance role may override: EARS-1040 and scenario 8 go, and one
edit can cancel a vote.

**Question 6. May a vote raise a budget's total, or only move money inside it?** The owner's
pick fixes the total while money is distributed and does not say what a later vote
may do. Written in as: a raise is allowed as a separate, named part of a change
(EARS-1036). _`proposed - owner decision pending`._ Only moves inside it: that
part of EARS-1036 goes, and more money for a project means a new budget for
another period or a higher total before the first round.

**Question 7. Who votes on a budget of BBM as a whole, where no single project applies?** The
owner gave roles on projects only. Not decided here: such a budget can be drafted,
but its round does not open (EARS-1043). _`proposed - owner decision pending`._
Recommended: everyone with a voting role on at least one project on the day the
round opens. The other options and the price of this one: spec 748, question 1.

**Question 8. Does a person who is a contractor and an investor on the same project vote?**
Written in as: yes, through the investor role, with one vote (spec 748, EARS-1131).
_`proposed - owner decision pending`._ If no: spec 748 changes one sentence and
nothing changes here.

**To confirm at the go, not recorded as the owner's decisions:**

- the voter list is taken on the day the first round of a proposal opens and then
  fixed: a later change of roles does not alter an open round, and nobody, an
  administrator included, adds or removes a voter (EARS-1041);
- where only one person has a voting role, that person alone can approve a budget, also
  one they drew up themselves (EARS-1043);
- the table's source, «Не распределено» by default (EARS-1013);
- a move beyond its source and a total below the distributed sum are refused, not
  shown as a negative remainder (EARS-1005, 1007);
- money given up in a repeat round, or left by an article that was not accepted,
  becomes «Не распределено» and waits for a change proposal (EARS-1030, 1035);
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
disputes are decided by «владельцы бюджета» without defining them. With question 2
answered, these are the investors, authors and co-authors of the project. That text
has to say so too; the change belongs to the knowledge base (`bbm-kb`).
