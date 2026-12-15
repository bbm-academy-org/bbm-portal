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
  project.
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
  (spec 748). «The author» in the clauses below means the author of the budget and,
  for a change proposal, the author of that proposal (EARS-1036).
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
- **Proposal** — what is put to the vote. An **initial** proposal sets the whole
  budget; a **change** proposal alters a budget in force.
- **Round** — one vote on one frozen **version** of a proposal, with a deadline. An
  initial proposal has a first round and at most one **repeat round**, both with the
  same voter list. A change proposal has one round.
- **Open proposal** — a proposal from the opening of its first round until it is
  **over**. A draft is not open. A proposal is over at the first of these:
  1. a round accepted everything it voted on;
  2. a change proposal or a repeat round has its result;
  3. its round is withdrawn (EARS-1021);
  4. the repeat round is given up (EARS-1030);
  5. the budget's last day has passed and no round is running.

  In an open initial proposal only the lines not yet accepted are open.

- **Item** — what is counted separately. In an initial proposal each line is an
  item. A change proposal is **one** item, however many lines it alters.
- **In force** — the last accepted amount of an article. A budget has **nothing in
  force** until its first line is accepted, and never again after that.
- **Last day** of a budget — the last day of its period or, if it was closed early by a
  vote, the day it closed (EARS-1040).

## Requirements

### A. The budget and its draft

- **EARS-1001.** The finance module shall keep a budget for one node and one period: a
  name, the node (a project, or the root for BBM as a whole), the first and last day,
  the currency and an author. Like every budget it creates no posting and moves no
  balance (spec 338 EARS-338).
- **EARS-1002.** The system shall refuse a budget whose period shares a day with
  another budget of this kind on the same node, naming that budget. A budget takes up
  the days from its first to its last day; a closed budget with nothing in force takes
  up none. WHILE one of its rounds is still running, the answering stage included, it is
  not closed and its days stay taken, also after its last day (EARS-1040). Days are
  Moscow calendar days.
- **EARS-1003.** The currency shall be that of the overall limit on the root, and the
  system shall refuse another one, or a budget WHILE the root has no unretired limit,
  as spec 338 EARS-351 does. WHILE a budget of this kind is neither closed nor
  deleted, retiring the root limit or changing its currency shall be refused, naming
  that budget. A cost expected in another currency is entered as its estimate in the
  budget's currency, with a note on the line.
- **EARS-1004.** The node, the period, the currency, the total and the lines shall be
  editable only WHILE the budget has nothing in force and no proposal is open. So after
  an initial proposal that is over with nothing accepted, or was withdrawn, the author
  may correct all of them and put forward a **new initial proposal**, with its own voter
  list and rounds; the earlier ones stay in the history as they were voted. It starts
  from the previous proposal's total and lines, each with the last amount it had there;
  money given up in a repeat round stays «Не распределено», and everything can be edited
  (`agent-proposed`). Once anything is in force, changes go only through a change
  proposal (EARS-1036), and a different period is a different budget (`agent-proposed`).
- **EARS-1005.** A draft shall consist of a total to distribute and lines with
  exact amounts in minor units. The amount is what is stored; the percentage is
  derived. In a budget's first draft the whole total is «Не распределено». The total
  shall change only by the author's own act on the total, never as a result of a move.
  WHEN the author raises it, the added money shall go to «Не распределено»; WHEN the
  author lowers it, the difference shall come out of «Не распределено». Every amount
  stays as it is and only the percentages change. IF the new total is below the sum of
  the lines, THEN the system shall refuse it and say how much has to be returned to «Не
  распределено» first (`agent-proposed`).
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
     group; until the directory has groups (#738) all areas have one colour and there
     are no group sums. It is read and used to select an article, never to change an amount. It
     stands still during a drag and is redrawn when the drag ends.

  The three views are the owner's pick; what each shows in detail is
  `agent-proposed`.

### B. Rounds and ballots

- **EARS-1015.** The author shall open the first round of a proposal. The system
  shall refuse it, saying why, IF an initial proposal has money left in
  «Не распределено» or no line with an amount above zero, a line names an article
  archived since, the moves of a change proposal ask for more than their source now
  holds (a raise of the total in the same proposal counts as already there), a cut of
  the total exceeds what «Не распределено» holds after the moves, a move touches an
  article of another open proposal, nobody has a voting role on the project that day
  (EARS-1043), or the deadline is outside EARS-1017. For undistributed money it shall
  offer the two ways out: move it into «Резерв», or lower the total to the sum of the
  lines. A line of zero is left out of an initial proposal and is not voted on.
- **EARS-1016.** WHEN a round opens, first or repeat, the system shall freeze what it
  votes on as the budget's next numbered version: the node, the period, the lines, and
  the article names as they read that day. A frozen version is never edited; a repeat
  round votes on a version of its own. WHEN it is the proposal's first round, the system
  shall in the same act take the voter list (EARS-1041).
- **EARS-1017.** A round shall have a deadline, the end of a Moscow calendar day:
  seven days ahead by default, at least one full day ahead and not after the
  period's last day. The author may move it later while it has not passed; the
  move is visible on the round. A deadline that has passed cannot be moved.
- **EARS-1018.** A voter shall answer each item with one of «Согласен», «Согласен,
  есть пожелание», «Возражаю» or «Воздерживаюсь». A wish needs a comment and counts as
  a yes. An objection needs a reason and shall be refused without one; the system does
  not judge the reason. In a change proposal the reason says which article it is
  about, if it is about one.
- **EARS-1019.** The board shall offer «Согласен со всем бюджетом» as one act,
  and the same with exceptions: an answer to named articles and a yes to all the
  rest. «Возражаю против бюджета целиком» shall record the same objection against
  every item.
- **EARS-1020.** A voter may change any answer until the round's deadline, or until
  its result if that comes earlier (EARS-1029); the last one counts. Votes are named
  and visible to every member as soon as they are given. An item a voter has not
  answered is **silence**.
- **EARS-1021.** The author may withdraw a round until it has a result. Withdrawing a
  first round ends the proposal as «Отозвано»: its votes are kept, nothing of it comes
  into force, and the same or corrected lines may be put forward as a new proposal
  (EARS-1004, 1036), where votes start again. Withdrawing a repeat round affects only
  the lines that round votes on: they are finally not accepted, and the lines accepted
  in the first round stay in force (`agent-proposed`).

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
     снимает возражение» within two days (48 hours) of the first reply, or before the
     deadline if that is later;
  3. the round is a repeat round, and the author replied in writing.

  Once the objector has said «Ответ не снимает возражение» to any reply, a later reply
  followed by silence does not answer the objection in that round: only the objector's
  own act under item 1 does (`agent-proposed`). Item 3 is the exception, because there
  all the voters decide. The author replies and the objector judges the reply; neither
  the author nor an administrator can mark an objection as answered. A reply is never
  edited; a further one may be added and does not restart the two days.

- **EARS-1028.** The round shall first collect votes until the deadline. Then, for
  items that have their majority and an unanswered objection, an **answering
  stage** shall follow: the author has three days from the deadline for a first reply,
  and the objector the two days of EARS-1027. An objection whose reply was rejected
  stays open until those three days are over, so that a further reply may still persuade
  the objector. Votes are closed in this stage; the only acts are a reply, «Снимаю
  возражение» and «Ответ не снимает возражение». A withdrawn objection at this stage
  counts as an abstention, not as a yes.
- **EARS-1029.** The round shall have its result at the earliest of: every voter
  has answered every item and no objection is unanswered; the deadline has
  passed and no item needs the answering stage; the answering stage has ended for
  every item. The voter whose vote would end the round shall be told so before
  confirming. All items of a round get their result at the same moment.
- **EARS-1030.** A line of an initial proposal that is not accepted in the first round,
  whether for want of a majority, for an unanswered objection or for a reply the
  objector did not take, may go to **one repeat round** of the same proposal. All such
  lines go together, with the voter list of the first round. For each the author either
  sets a new amount or keeps it and says why. A line set to zero leaves the proposal
  without a vote; at least one has to stay above zero. A new amount is a move here too:
  what is given up goes to «Не распределено», and an increase may take only from there,
  never from an accepted article (`agent-proposed`); the earlier objections and replies
  stay in view and votes start again. An objection in the repeat round needs the
  author's reply like any other, but cannot lead to a third round.

  Instead of opening a repeat round the author, or a `platform-admin`, may record
  «Повторного раунда не будет». This cannot be undone and makes the first result final.
  No time limit does it for them: until then the board shows whose decision the money
  waits for (EARS-1045). WHEN the proposal is over, a line that was not accepted is
  released: its article may be raised by another proposal and its money becomes
  «Не распределено» (EARS-1035) (`agent-proposed`).

- **EARS-1031.** The result shall depend only on the voter list, the recorded votes,
  replies and times, and on the Moscow clock: whoever opens the board after the
  deadline sees the result, with nobody having to close the round, and the same
  facts always give the same result. One read function shall compute it, and every
  reader of a voted budget's amounts, limit or state shall use that function: the board,
  the dashboard, the carving, the plan. For the limit of a node it also takes the limits
  set directly there and the moment each was set (EARS-1051). No stored result or limit
  exists for a voted budget. The board shall show for every item the yes votes, the
  number needed, the objections, the abstentions and the silent, and in words why it was
  or was not accepted.

  WHEN a result arrives by time, nobody performed it, so the edit audit has no entry for
  it and no person is named. The budget's history, which joins the audited acts and the
  computed results, shall show it as «Итог по сроку» with the round, its deadline and
  the end of its answering stage if it had one. A result that arrives with somebody's
  last vote, reply or withdrawal names that act (`agent-proposed`).

**Worked examples.** One item each, a line of an initial
proposal unless said otherwise. `N` is the round's list, `Y` yes votes, `O`
objections, `A` abstentions, `S` silent. All figures are invented.

| #   | N   | Y   | O   | A   | S   | Needed | The objections                                           | Result                                                             |
| --- | --- | --- | --- | --- | --- | ------ | -------------------------------------------------------- | ------------------------------------------------------------------ |
| 1   | 7   | 5   | 0   | 1   | 1   | 4      | —                                                        | accepted                                                           |
| 2   | 7   | 3   | 0   | 4   | 0   | 4      | —                                                        | not accepted: nobody is against, but 3 is not more than half of 7  |
| 3   | 6   | 3   | 3   | 0   | 0   | 4      | all answered                                             | not accepted: a tie                                                |
| 4   | 7   | 5   | 1   | 0   | 1   | 4      | no reply in three days                                   | not accepted: an unanswered objection                              |
| 5   | 7   | 5   | 1   | 0   | 1   | 4      | author replied, objector silent for two days             | accepted                                                           |
| 6   | 7   | 5   | 1   | 0   | 1   | 4      | author replied, «Ответ не снимает возражение»            | not accepted yet: may go to the repeat round                       |
| 7   | 7   | 4   | 2   | 1   | 0   | 4      | repeat round of 6, both objections have a reply          | accepted                                                           |
| 8   | 7   | 4   | 2   | 1   | 0   | 4      | repeat round of 6, one objection has no reply            | not accepted, final for this proposal                              |
| 9   | 7   | 3   | 1   | 2   | 1   | 4      | author replied before the deadline, objection stands     | not accepted: 3 yes votes, whatever becomes of the objection       |
| 10  | 7   | 5   | 1   | 0   | 1   | 4      | reply 1 rejected, reply 2 met with silence               | not accepted yet: the objection stands; may go to the repeat round |
| 11  | 7   | 5   | 1   | 0   | 1   | 4      | reply 1 rejected, then «Снимаю возражение» after reply 2 | accepted                                                           |
| 12  | 7   | 5   | 1   | 0   | 1   | 4      | a change proposal, the reply rejected                    | not accepted, final: the change may be proposed again              |
| 13  | 1   | 1   | 0   | 0   | 0   | 1      | —                                                        | accepted, shown as «решение одного человека»                       |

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
  proposal shall be in force from that moment, without waiting for the others. The
  budget's **limit** shall be the sum of the amounts in force. The money of a line
  that was not accepted shall be shown as «Не согласовано», outside the limit, and
  never spread over other lines; once the proposal is over, it becomes
  «Не распределено», or the starting amount of its line if nothing is in force and a new
  initial proposal is begun (EARS-1004) (`agent-proposed`). The budget reads «Утверждён»
  when every line still in the proposal was accepted in one of its rounds, «Утверждён
  частично» when some were, «Не утверждён» when none was.
- **EARS-1036.** The author of the budget, or any member with a voting role on the
  project that day, may put forward a change proposal on a budget with something in
  force: one or several moves, each with its source and its destination, a change of
  the total, or the closing of the budget (EARS-1040), always with a reason. A line is
  added by moving money to it and taken out by moving all of its money away. The
  proposal is one item (EARS-1025), so all its moves pass or fail together, in **one
  round with no repeat**: IF it is not accepted, THEN it is over, and its author may
  propose again (`agent-proposed`). A single article is re-agreed by one move between
  it and «Не распределено» or another article. Moves leave the total as it is; a move
  from or to «Не распределено» changes the limit (EARS-1035), which is the sum of the
  articles only. A change of the total itself shall be a separate, named part of the
  proposal: a raise adds money to «Не распределено» before the moves are applied, a
  cut takes it from there after them (`agent-proposed`). Whether a vote may raise the
  total at all is open (question 6). The board shall show every move, the amount of
  each line before, after and the difference, and the effect on the limit and on the
  total.
- **EARS-1037.** Until a change proposal is accepted, the last accepted amounts shall
  stay in force, and so they shall when it fails or is withdrawn. An article may be in
  at most one open proposal, the open lines of the initial one included; a second shall
  be refused, naming the first. Money that an open proposal takes from «Не распределено»
  shall be held for it and not be offered to another. WHEN the proposal is over, its
  articles and whatever it held shall be free at the same moment (`agent-proposed`).
- **EARS-1038.** An article set to zero by an accepted proposal shall stay in the
  history as «Исключена» and leave the limit. An article archived in the directory
  stays in every budget that has it and may be changed there, but shall not be
  added to a budget.
- **EARS-1039.** Every proposal, round, vote, objection, reply and result shall be
  kept, and any two versions of a budget shall be comparable by article: before,
  after, difference, the moves between them, who voted how and what was objected and
  answered. Nothing is overwritten when a newer version comes into force.
- **EARS-1040.** WHILE a proposal is open and once anything is in force, the system
  shall refuse every direct change of a voted budget's amounts, total, limit, node,
  period or currency, **whatever the role of the session and however the address is
  reached** (question 4). A budget closes in one of three ways:
  1. after the last day of its period, by itself, once none of its rounds is running,
     the answering stage included;
  2. earlier, WHILE it has nothing in force and no proposal is open: by its author or a
     `platform-admin`, without a vote, with a reason. Its days are free at once
     (EARS-1002);
  3. earlier, once something is in force: by a change proposal that has no moves, only
     the closing and its reason. It concerns every article, so it and any other proposal
     cannot be open together. The Moscow day of its result, if still inside the period,
     becomes the budget's last day; a result that arrives at a deadline belongs to the
     day that ends there.

  A closed budget is «Закрыт»: it is read, not changed, and no new round opens
  (`agent-proposed`).

### E. Who may do what

- **EARS-1041.** Voters shall come from participation roles (owner, 2026-12-15), and
  so never from a list typed in for a budget (`agent-proposed`, inferred from it).
  WHEN the first round of a proposal opens, the system shall ask spec 748 (EARS-1130)
  who may vote on the budget's project on that Moscow day and keep the answer as the
  proposal's voter list, with the roles each person held. Each person is on it once,
  however many roles they hold. The list is then fixed for every round of the
  proposal: no later change of a role, and no deactivation of a member, shall alter
  it, its `N` or a vote. Nobody shall add or remove a voter, `platform-admin`
  included. A list that no longer fits is replaced by withdrawing the proposal before
  its result (EARS-1021) and opening a new one. That the list is taken on this day and
  then fixed is `agent-proposed`.
- **EARS-1042.** Creating a budget (node, period, author) shall require
  `finance-approve` or `platform-admin`. The author may be any member, a contractor
  included, because a draft decides nothing; only the author edits the draft, opens
  and withdraws rounds and replies to objections. Drawing a budget up gives no vote by
  itself: an author of the budget votes only with a voting role on the project, and
  then like anyone else. A change proposal has its own author (EARS-1036).
  `platform-admin` may appoint another author of a budget, and of a change proposal
  from among those who could put one forward. Together with giving up a repeat round
  (EARS-1030) and closing a budget with nothing in force (EARS-1040) that is all an
  administrator may do to a budget: none of it changes a vote or an amount in force
  (`agent-proposed`).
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
  of theirs that got a reply, and for an author an objection without one or a first
  round after which the repeat round is neither opened nor given up. An administrator
  sees the last kind too.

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
- **EARS-1051.** For a project node the dashboard limit (#706) on a given day shall be
  the limit of the voted budget that holds that day, else a direct limit set after the
  latest one closed, else the limit of the latest one that has begun. «Spent» of a voted
  budget is counted from its first to its last day, and only a budget with something in
  force counts here. It replaces only a direct limit set before it: that
  limit applies until the first such budget has begun and has something in force,
  whichever comes later, and from that day on it is retired. A direct limit set after
  the voted budget has closed does apply: from its own first day, but not before the day
  it is set, until the next voted budget replaces it in the same way. Its first day
  shall be later than the closed budget's last day, so that no spending counts in both.
  This is derived by the function of EARS-1031, with no act and no person: the history
  of the direct limit names the budget that replaced it and the day. The voted limit
  then applies whole, even if only some articles are in force; before the first round
  opens the board shall name the direct limit that will be replaced. WHILE a budget of
  this kind on the node is neither closed nor deleted, the direct form shall be refused
  there (`agent-proposed`).
- **EARS-1052.** The overall limit on the root stays a record of its own, set by
  `finance-approve` (question 4). A period budget of BBM as a whole is a plan
  inside it and never replaces it. In the carving of spec 338 EARS-351 a project
  budget shall count with its limit from the moment it has one until its last day and,
  after it, with what was spent from its first to its last day, so that unspent money
  returns to the overall limit. A direct limit counts from the moment it is set until
  EARS-1051 retires it. Before the first day of a voted budget both count, and so do a
  closed budget's spending and a direct limit set after it, because they cover different
  days.
- **EARS-1053.** Spending beyond an article or the budget shall be shown, never
  refused: no payment is blocked. An overspent article shall offer to start a
  change proposal.

**What #747 cannot show alone.** It builds the function of EARS-1031 and the board. The
rest of these clauses comes with other issues:

| Clause                                                          | Built by                             | Waits for                                                               |
| --------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| 1014, colours and sums by group                                 | #738                                 | the groups of articles; until then one colour                           |
| 1050, the plan on the plan-against-actual screen                | #740                                 | #747                                                                    |
| 1051, the project's limit on the dashboard and the direct limit | #706 or #747, whichever lands second | #705 (limits on project nodes; today only the fund has one)             |
| 1052, the carving                                               | #706 or #747, whichever lands second | #705                                                                    |
| 1012, the warning about the uncarved rest                       | #747                                 | nothing; until #705 the rest is the overall limit less the voted limits |

#706 does not wait for #747: its selector, rolled-up spend and direct limits need only
#705. The refusal of the direct form (EARS-1051) also comes with the second of the two.
Once the go is given, #740 loses «entered and edited in the section» for article totals
and keeps the spread by month, and #706 keeps the direct form only for nodes without a
voted budget that is neither closed nor deleted. The scope of neither issue has been
edited.

## States

- **Budget:** «Черновик» → «На согласовании» → «Утверждён» / «Утверждён частично»
  / «Не утверждён» → «Закрыт». With nothing in force it is «На согласовании» while a
  round runs, and «Черновик» again after a withdrawn first round or when a new initial
  proposal is begun; from «Черновик» or «Не утверждён» it may be closed without a vote
  (EARS-1040). Once something is in force only an accepted repeat round can still change
  «Утверждён частично», to «Утверждён»; a change proposal never moves the state, except
  by closing.
- **Proposal:** «Черновик» → «Идёт голосование» → («Ждёт ответа на возражения») →
  «Принято» / «Принято частично» / «Не принято» / «Отозвано». An initial proposal in
  «Принято частично» or «Не принято» also reads «Ждёт решения о повторном раунде» until
  the repeat round is opened or given up. A withdrawn repeat round leaves the proposal
  in the state the first round gave it. A change proposal ends only as «Принято»,
  «Не принято» or «Отозвано», each of them final.
- **Article, while a round runs:** «Есть возражение» when an objection has no reply or
  its reply was rejected; else «Автор ответил» when a reply still waits for the objector;
  else «Нет большинства» or «Большинство есть». The count of votes stands beside it in
  every case.
- **Article, otherwise:** «Согласована», «Не согласована», «Изменение на согласовании»
  (the amount in force beside it), «Исключена».

## Edge cases

| Case                                                   | What happens                                                                                                                      | Clause           |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| the deadline passes without a majority                 | not accepted; a line may go to the repeat round, a change is over; amounts in force stay                                          | 1030, 1036       |
| every line fails and nothing is in force               | a new initial proposal from the previous lines, all editable, or closing without a vote                                           | 1004, 1040       |
| a first round was opened with a wrong period           | withdrawn, corrected, put forward as a new initial proposal                                                                       | 1004, 1021       |
| the author does not open the repeat round              | lines and money wait in plain view until the author or an administrator gives the round up                                        | 1030, 1045       |
| a repeat round is withdrawn                            | its lines are finally not accepted; those accepted in the first round stay in force                                               | 1021             |
| a change proposal fails                                | over; its articles and held money are free; it may be proposed again                                                              | 1036, 1037       |
| the objector rejects a reply and ignores the next one  | the objection stands; only the objector can lift it in this round                                                                 | 1027             |
| a deadline passes and nobody opens the portal          | the amounts are in force for every reader; the history says «Итог по сроку»                                                       | 1031             |
| a budget is approved before its period begins          | a direct limit applies until the first day of the period                                                                          | 1051             |
| a direct limit is set after a voted budget has closed  | a budget ends on 31 March, a limit is set on 5 April: that limit applies from 5 April, until the next voted budget replaces it    | 1051, 1052       |
| a budget in force is closed before its period begins   | it never begins: it takes up no day and the direct limit stays                                                                    | 1040, 1051       |
| an objection arrives in the last minute                | the answering stage gives the author three days                                                                                   | 1028             |
| the author never replies                               | not accepted, however many said yes                                                                                               | 1025             |
| the author replies on the last day                     | the objector still has two days                                                                                                   | 1027             |
| the objector leaves the team                           | the reply answers the objection after two days without a word                                                                     | 1027, 1041       |
| the author of a budget or of a change leaves the team  | an administrator appoints another author                                                                                          | 1042             |
| a voter leaves or loses the role during a round        | stays on the list and in `N`; the next proposal takes a new list                                                                  | 1041             |
| a holder joins during a round                          | votes from the next proposal                                                                                                      | 1041             |
| roles change between the first and the repeat round    | the repeat round keeps the list of the first                                                                                      | 1030, 1041       |
| a role turns out to be recorded wrongly                | corrected under spec 748; the author may withdraw and open a new proposal                                                         | 1021, 1041       |
| nobody has a voting role on the project                | the round does not open; the board says where roles are assigned                                                                  | 1015, 1043       |
| one person has a voting role                           | the round opens after a warning; their yes is enough                                                                              | 1043             |
| a person is both a co-author and a contractor          | on the list once, one vote (question 8)                                                                                           | 1041             |
| a budget of BBM as a whole                             | it can be drafted; its round does not open until question 7 is answered                                                           | 1043             |
| the period began before the budget was approved        | allowed; spent money counts from the first day                                                                                    | 1051             |
| the period ends during the answering stage             | the result still counts; until then the budget is not closed, its days stay taken and the root currency stays; no new round opens | 1002, 1028, 1040 |
| an article is renamed or merged in the directory       | the version keeps the name it was voted under; the line follows the article                                                       | 1016             |
| a move asks for more than its source holds             | refused, with what is missing and an offer to take what is there                                                                  | 1007             |
| the total is lowered below what is distributed         | refused, saying how much to return to «Не распределено» first                                                                     | 1005             |
| a change cuts the total by more than is undistributed  | opening is refused, saying what is missing after the moves                                                                        | 1015             |
| two open changes need the same undistributed money     | the first holds it; the second sees only the rest                                                                                 | 1037             |
| an article is archived between the draft and the round | opening is refused, naming it                                                                                                     | 1015             |
| spending lands on an article the budget does not have  | shown against a plan of zero                                                                                                      | 1050             |
| the new amount is below what is spent and promised     | a warning with the excess; allowed                                                                                                | 1012             |
| a cost in another currency                             | an estimate in the budget's currency; the actual is valued by spec 338                                                            | 1003             |
| the overall limit's currency must change               | refused until every budget of this kind is closed or deleted                                                                      | 1003             |

## CRUD check (task-cycle stage 1a)

| Object              | Create                                                  | Update                                                                                             | Delete                                                                                 |
| ------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| budget              | `finance-approve`, `platform-admin`                     | its author, while nothing is in force and no proposal is open; who the author is: `platform-admin` | a draft that never opened a round; otherwise **no**, it closes (EARS-1040)             |
| voter list          | the system, when a first round opens                    | **no**, for any role                                                                               | no                                                                                     |
| proposal            | the author; a change also any member with a voting role | while a draft, by its author; who the author is: `platform-admin`                                  | while a draft; afterwards **no**, withdraw                                             |
| round               | the proposal's author                                   | the deadline, later only                                                                           | **no**: withdrawn; a repeat round not opened yet is given up, also by `platform-admin` |
| vote                | a voter, own only                                       | until the deadline or an earlier result                                                            | no; «Воздерживаюсь» instead                                                            |
| reply               | the proposal's author                                   | no; add another                                                                                    | no                                                                                     |
| reaction to a reply | the objector, own only                                  | no; after a rejection the objection may still be withdrawn                                         | no                                                                                     |
| result              | nobody: computed (EARS-1031)                            | no                                                                                                 | no                                                                                     |

Read: every member, for all of them (EARS-1044).

## Data model (lead-level engineering decisions)

One additive migration, in #747. Only one migration may be in flight in the
repository, so #747 checks the open PRs first.

- `finance_budget` gains `mode` (`direct`, the default, or `voted`), `ends_on`,
  the author, and the day and reason of a closing without a vote. A closing by vote is
  read from its proposal. `limit_amount` is required and above zero for `direct`, as
  today, and always null for `voted`; one CHECK by mode replaces
  `finance_budget_limit_positive`. A voted limit may be zero.
- The partial unique index «one live per project» narrows to `direct`. The current
  readers and handlers (`getLiveBudget`, `liveBudgetOf`, `updateBudget`,
  `retireBudget`) filter on `direct`, so a voted row is never taken for the overall
  limit nor edited through them. A direct limit that EARS-1051 retires gets no
  `retired_at` at that moment; the act that sets a new one on the node fills it first.
- EARS-1002 is checked in code, in the writing transaction, under a lock on the node's
  project row, taken **before** the other budgets are read. Creating a voted budget and
  changing its node (both nodes, lower id first) or period take it, and so does every
  act of the direct-limit form on that node, which checks EARS-1051 under it. Creating a
  voted budget, retiring the root limit and changing its currency also lock the root's
  project row before they read (EARS-1003). The order is always root, node, budget. A
  range constraint in the database cannot hold it, because a closing by vote may arrive
  by the clock with no row written; so no `btree_gist` extension is needed.
- New tables: proposal, with its kind, author and total; round, with its version number,
  deadline, node and period, and the marks «withdrawn» and «given up»; line of a version
  (article or reserve, name as voted, amount, amount before); proposal move (source,
  destination, amount; in a change proposal); proposal voter (the member and the
  roles held on the day the list was taken); vote (item, answer, text); reply; reaction
  to a reply. All carry audit columns and the capture trigger.
- The function of EARS-1031 is pure: facts and a moment in; results, amounts in force,
  limit and states out. The facts include the node's direct limits with `created_at` and
  `starts_on`: one created after a voted budget closed is not retired by that budget. It
  is tested on the worked examples. Nothing stores what it returns, and no scheduler is
  needed. Every write locks the budget row, only then takes the moment, and asks the
  function first, so a vote that comes after the result is refused.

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
author's reply, a change proposal, giving up the repeat round, closing a budget, a new
initial proposal and the comparison of two versions.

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
4. **Result** (EARS-1025–1031, 1035). Play the whole-budget example and let the time
   run out with nobody acting: the next person to open the board sees 1,000,000 in force
   and 200,000 «Не согласовано», with the reason for each article in words. The history
   says «Итог по сроку» with the round and its deadline, and names no person.
5. **Objection and repeat round** (EARS-1027, 1028, 1030). The author replies, the
   objector answers «Ответ не снимает возражение», the author replies again and the
   objector says nothing more: the article is still not accepted. The author lowers it to
   120,000, only that article is voted again, the limit becomes 1,120,000 and 80,000
   is «Не распределено».
6. **No majority, a tie, no reply** (EARS-1025, 1026). Rows 2, 3 and 4 of the
   worked examples, each with its reason in words.
7. **A change** (EARS-1036, 1037, 1039, 1042). Propose two moves to «Эксперты» as
   one change: 40,000 from «Резерв» and 20,000 from «Продвижение». «Эксперты» gains
   60,000; the limit and the total stay. Until it is accepted
   the old amounts are in force and a second change of «Эксперты» is refused. Then
   compare the two versions by article. Let a change that takes 30,000 from
   «Не распределено» fail: no repeat round is offered, the amounts stay, the 30,000 and
   the article are free, and the same change can be proposed again. While it is open, as
   `platform-admin` give it another author: that person can reply to objections.
8. **Nobody goes round the vote** (EARS-1040, 1051). As `finance-approve` and as
   `platform-admin`, try to change an amount, the period or the limit of that budget on
   its page and by calling the addresses directly, the one for direct limits included:
   refused, with the reason.
9. **Roles change during a vote** (EARS-1041). End one voter's role and give another
   member one while a round is open: the list, the count and the number needed stay.
   The next proposal is opened with the new people. As `platform-admin`, look for a
   way to change the list: there is none.
10. **One plan** (EARS-1050–1053). Spending beyond an article is shown on the board and
    the payment goes through; the overall limit does not change. With #706: a budget
    approved ahead leaves the project's direct limit on the dashboard until its first
    day, and from that day the dashboard shows the sum in force. After that budget has
    closed, set a direct limit: one that starts on or before the closed budget's last
    day is refused, a later one shows on the dashboard and counts in the carving. With
    #740: the plan equals the amounts in force.
11. **Nothing approved** (EARS-1002, 1004, 1040). Let every article fail and give up the
    repeat round. The new draft holds the previous lines and amounts. Change the period
    and two articles and open a new vote: all answers start again, and the first vote is
    still in the history. Let it fail too, give up the repeat round and close the budget
    without a vote: another budget for the same days can be created. On a budget with
    one article in force neither way is offered. There closing is put to the vote; the
    day it is accepted is the budget's last.
12. **Giving up or withdrawing** (EARS-1021, 1030, 1035, 1037). After the first round of
    scenario 4 a change of «Платформа» is refused, because its line is still open. As
    `platform-admin`, give up the repeat round: 200,000 becomes «Не распределено», the
    limit stays 1,000,000 and «Платформа» can be proposed again. On a second budget open
    the repeat round and withdraw it: the same, and the articles accepted in the first
    round stay in force. On a third withdraw the first round: nothing is in force.
13. **A change of the total** (EARS-1036, as question 6 is written in). With nothing
    undistributed, raise the total by 100,000 and move 100,000 to «Эксперты» in one
    proposal: it opens, and once accepted the total and the limit are 100,000 higher. A
    cut larger than «Не распределено» after the moves is refused on opening.
14. **Special cases** (EARS-1011, 1043). Two windows with one draft: the second save is
    refused and what was typed is kept. On a project with one voter the board warns
    before opening and shows «решение одного человека» after. A budget of BBM as a whole
    can be drafted, and opening its round is refused with the reason.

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
part of EARS-1036 and scenario 13 go, and more money for a project means a new budget for
another period, or a higher total while nothing is in force.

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
- while nothing is in force, the author may start over with a new initial proposal,
  which starts from the previous lines, and the author or an administrator may close the
  budget without a vote (EARS-1004, 1040);
- the repeat round has no time limit, and the author or an administrator may give it up
  for good (EARS-1030);
- a change proposal has one round and no repeat (EARS-1036). The price: no second vote
  can overrule an objection there, so one person who keeps rejecting the replies can stop
  a change for as long as they object. The same person can stop an early closing of the
  budget, because that is a change proposal too (EARS-1040);
- after an objector has rejected a reply, silence no longer lifts the objection
  (EARS-1027);
- a result that arrives by time names no person (EARS-1031), and a voted budget replaces
  a direct limit only from its first day, while one set after it has closed applies
  (EARS-1051);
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
- closing a budget early takes a vote once something is in force (EARS-1040).

**Wording outside this repository.** The published financial model says rates and
disputes are decided by «владельцы бюджета» without defining them. With question 2
answered, these are the investors, authors and co-authors of the project. That text
has to say so too; the change belongs to the knowledge base (`bbm-kb`).
