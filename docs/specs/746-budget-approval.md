---
status: In dev
issue: 746
updated: 2026-12-21
---

# Budget approval: drafting a budget and approving it by its holders — spec (issue #746)

- **Issues:** #746 (this spec and its Stage-A pick), built by #747 in
  eleven slices: #765 (tables, the function, the release switch), #766 and #767 (the
  draft), #768 and #769 (the vote), #770 (the repeat round), #771 (the settings), #772 (a
  change or a closing), #773 (comparing versions), #774 (the overall limit) and #775 (the
  release). Who votes comes from the participation roles of #748
  (`docs/specs/748-participation-roles.md`), which therefore blocks #747. All are under
  epic #115.
- **Owner's go: given, Anton, 2026-12-15**, in chat, on this spec and spec 748 together,
  with one added requirement, that the numbers are settings (EARS-1047, 1048). His words
  and what he was shown: «The go» below; recorded on #746.
- **Product source:** `docs/product/finance/746-product.md` US-1…US-16.
- **Amends:** spec 338 (EARS-338, 339, 351, 352), spec 584
  (EARS-703, 704, §H, §I), `338-product.md` US-21 and US-24, `340-product.md` US-29. Each
  carries a note pointing here that says from when the amended text applies.

## Why

The portal holds one budget figure that one person sets and changes alone. The
people whose money or share it is have no way to see a draft, agree to it or
object. This spec lets an author draw a budget up by article on the portal, and
lets its holders approve it, whole or article by article. It puts the overall limit of
BBM under the same vote.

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

**Votes, limits and BBM as a whole** (Anton, in chat, 2026-12-15; each question with its
answer is a comment on #746):

| Question                                                               | His words                                                                                                                                                                                                                       | Clauses                |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 3, do votes weigh the same                                             | «Голоса равные» ("Votes are equal")                                                                                                                                                                                             | 1025                   |
| 4, may one person change a limit                                       | «Один человек поменять может, но утвердить изменение должна команда. Без этого правка должна оставаться черновиком.» ("One person can make the change, but the team must approve it. Without that the edit must stay a draft.") | 1040, 1043, 1054, 1055 |
| 6, may a vote raise an approved budget's total                         | «Можно» ("Allowed"), to a raise as a separate line of the proposal with its size and reason                                                                                                                                     | 1036                   |
| 7, who votes for BBM as a whole                                        | «первый вариант» ("the first option"): everyone with a vote on at least one project                                                                                                                                             | 1041, 1054             |
| 8, does a contractor who is also an investor, author or co-author vote | «Голосует» ("Votes"), with one vote                                                                                                                                                                                             | spec 748, 1131         |

**That answer 4 covers the overall BBM limit is the lead's reading,** not his words. He
made no exception for it; the reading was told to him together with question 7, and he
answered who votes on that limit without correcting it. The rules text he was shown before
the go says so too.

**The rules in writing** (Anton, in chat, 2026-12-15): «Кстати, правила важно зафиксировать
письменно на дашборде тоже, чтобы они там чётко были прописаны.» ("By the way, it is
important to put the rules in writing on the dashboard too, so that they are clearly
spelled out there.") This is EARS-1046; its wording is `agent-proposed`.

**Layout picked** (Anton, in chat, 2026-12-15, translated closely; the original is
on #746): "The base is B, because it is clear at once that to give money to one
article you have to take it from another. But the clear picture from A should
simply stay below. I would also add a treemap, so that the distribution is easy to
see as well." Two things follow: the layout («Design gate»), and the rule his reason
states, that **the total is fixed and money only moves** (EARS-1007).

**Board accepted** (Anton, in chat, 2026-12-15: «Да, принято», "Yes, accepted", to the
question whether the combined board, the ribbon with the table below and the treemap,
is what he meant). This accepts its layout and look. It is not a go on this text.

**The go** (Anton, in chat, 2026-12-15; recorded on #746). He was shown the whole Russian
rules text (EARS-1046), seven points the agents had decided for him, and the question
whether he agrees with these rules and development starts. He answered:

> Согласен, но все числовые значения должны быть настраиваемыми. Напримео кол-во дней для
> голосования - просто давай сделаем соответствующую настройку.

("Agreed, but all the numeric values must be configurable. For example the number of days
for voting: let's just make a setting for it.")

The seven points he was shown and agreed to:

1. nobody changes a limit or an approved budget alone, not even in an emergency
   (EARS-1040, 1055);
2. a vote needs at least two voters (EARS-1043);
3. one person can stop a change to an approved budget (EARS-1025, 1036);
4. the projects together may exceed the overall limit, with a warning only (EARS-1012,
   1054);
5. a project has no limit until its budget is voted (EARS-1051);
6. the times: 7 days to vote, 3 to reply, 2 to react (EARS-1017, 1027, 1028);
7. votes are named and visible to every member (EARS-1020).

**What became a setting** is in EARS-1047. Which numbers these are, their ranges, who
changes them and that an open proposal keeps its own are the lead's reading and defaults,
not his words.

Everything else here is `agent-proposed`: the go covers the spec as a whole, but he was not
asked about each of these choices. The ones worth knowing are in «Agent decisions, not shown
to the owner one by one».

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
  Kept, with a period added and the setting of a limit moved to the vote.
- **Owner decision on #581, question 5** — the overall investment limit is set by
  `finance-approve` alone. Reopened by his answer to question 4 as the lead reads it;
  replaced by EARS-1054 and 1055 from the release of the vote.
- **Owner decisions on #115:** 32 (reading is open to every signed-in member),
  33 (two finance roles, no more). This spec adds no sign-in role.

**Platform-primitive cross-check.**

- Who changed what and when: the universal edit audit (spec 201,
  `core.audit_event`). Versions and votes are the subject matter here, not a
  second journal.
- The numbers of the vote: the portal has no store of settings to reuse. The OKR parameters
  page (spec 311 EARS-455) only shows deploy-time configuration. The pattern for a value
  people change is a record of the module that owns it, written through its API and audited,
  like the capitalisation policy (spec 338 EARS-363). EARS-1047 follows it.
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
frozen and changes through a new version; a base of all voters makes a quorum
unnecessary. Not taken: share-weighted votes, tolerance thresholds, silence as consent.

## Current behavior → replacement delta

| Today                                                               | After #747                                                                                                  |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| one limit figure with a start date and no end, on the fund only     | also a budget of one project, or of BBM as a whole, for a period, made of articles                          |
| `finance-approve` sets and changes it alone, at once                | one person prepares a change; it stays a draft until the vote accepts it, for every limit                   |
| no draft, no discussion, no versions; the edit audit is the history | drafts, rounds with named votes and objections, versions that can be compared                               |
| nothing shows what an increase is taken from                        | every amount comes from a named source: another article or «Не распределено»                                |
| nobody can see whether the people concerned agree                   | the state of every article, who voted how, what was objected and what was answered                          |
| nothing says who holds a budget                                     | the investors, authors and co-authors vote: of the project, or of any project for BBM as a whole (spec 748) |
| the rules of approval are written nowhere on the portal             | the budget dashboard shows them in plain Russian, and every budget page links to them                       |
| there is nothing to set                                             | an administrator sets the times of a vote and the smallest number of voters on the portal                   |

## Words used here

- **Budget** — one project node or BBM as a whole (the root node), one period,
  one currency, an author, and the amounts in force.
- **Overall limit** — the one limit of BBM as a whole: an amount and the first day from
  which spending counts against it. The first day is set with the first limit and does not
  change. It has no articles and no last day, and it is not a budget in the sense above.
- **Direct limit** — the overall limit as one person set it through the form of spec 584
  §H before the vote was released (EARS-1055). A project never has one.
- **Author of the budget** («автор бюджета») — whoever draws it up. Always named in
  full on screen, because «Автор» alone is a participation role on the project
  (spec 748). «The author» in the clauses below means the author of the budget and,
  for a change or limit proposal, the author of that proposal (EARS-1036, 1054).
- **Voter** — a member with a voting role on the project: «Инвестор», «Автор» or
  «Соавтор» (spec 748). «Исполнитель» is not one. For the overall limit and a budget of
  BBM as a whole: a member with such a role on at least one project.
- **Voter list** — the voters a proposal was opened with, copied on that day.
- **Article line** — a directory article and its amount in the budget. One line,
  «Резерв», has no directory article (EARS-1008).
- **Total** — the money a proposal distributes. It is the sum of the lines and
  «Не распределено».
- **«Не распределено»** — the part of the total that belongs to no article. It is a
  source and a destination like an article, but not a line: nobody votes on it.
- **Move** — an amount taken from one named source and given to one named
  destination. Each of them is an article line or «Не распределено».
- **Settings** — the five numbers of EARS-1047, which an administrator may change. A number
  of days or of voters given in a clause below is the default of its setting.
- **Proposal** — what is put to the vote. An **initial** proposal sets the whole
  budget; a **change** proposal alters a budget in force; a **limit** proposal sets the
  overall limit.
- **Round** — one vote on one frozen **version** of a proposal, with a deadline. An
  initial proposal has a first round and at most one **repeat round**, both with the
  same voter list. A change or limit proposal has one round.
- **Open proposal** — a proposal from the opening of its first round until it is
  **over**. A draft is not open. A proposal is over at the first of these:
  1. a round accepted everything it voted on;
  2. a change proposal, a limit proposal or a repeat round has its result;
  3. its round is withdrawn (EARS-1021);
  4. the repeat round is given up (EARS-1030);
  5. the budget's last day has passed and no round is running.

  In an open initial proposal only the lines not yet accepted are open.

- **Item** — what is counted separately. In an initial proposal each line is an
  item. A change proposal is **one** item, however many lines it alters, and so is a
  limit proposal.
- **In force** — the last accepted amount of an article. A budget has **nothing in
  force** until its first line is accepted, and never again after that.
- **Last day** of a budget — the last day of its period or, if it was closed early by a
  vote, the day it closed (EARS-1040).

## Requirements

### A. The budget and its draft

- **EARS-1001.** The finance module shall keep a budget for one node and one period: a
  name, the node (a project, or the root for BBM as a whole), the first and last day,
  the currency and an author. Like every budget it creates no posting and moves no
  balance (spec 338 EARS-338). Once #705 adds parts of a project to the tree, a part gets
  its budget in the same way, and the voters of its project vote on it. That budget is
  carved from the budget of its project WHERE there is one, and from the overall limit only
  where there is none (spec 338 EARS-351), so the same money never counts twice in the
  overall limit (`agent-proposed`). Which budget of the project that is when their periods
  differ is left open here and settled in #706, which builds the carving (EARS-1052).
- **EARS-1002.** The system shall refuse a budget whose period shares a day with
  another budget of this kind on the same node, naming that budget. A budget takes up
  the days from its first to its last day; a closed budget with nothing in force takes
  up none. WHILE one of its rounds is still running, the answering stage included, it is
  not closed and its days stay taken, also after its last day (EARS-1040). Days are
  Moscow calendar days.
- **EARS-1003.** The currency shall be that of the overall limit, which does not change
  once set (EARS-1054). The system shall refuse another one, and a budget WHILE no
  overall limit is in force. A cost expected in another currency is entered as its
  estimate in the budget's currency, with a note on the line.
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
  one hundredth of the total, and never less than one unit. WHILE a pointer drags a
  slider or an edge of the ribbon, the thumb or the edge shall stand exactly under it, and
  the amounts shown shall be whole steps of the pointer's own: the smallest of the same
  series that is at least one pixel wide, never coarser than the step above. The amount
  set is the one shown when the pointer is let go, and the whole drag is one move; a drag
  the system cancels changes nothing (owner, 2026-12-16). IF a typed amount needs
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
  in the period and what is already promised, and shall warn, without refusing, WHEN an
  amount is below their sum. **Promised** is every approved request that is not yet posted, as «одобрено к оплате» of the dashboard counts
  it (spec 584 EARS-733), so a request that is paid but not posted is not lost between the
  two (`agent-proposed`). It shall warn in the same way WHEN the total exceeds the uncarved
  rest of the overall limit or, for a part of a project, of the budget it is carved from
  (EARS-1001, spec 338 EARS-351). During a drag a warning that stands beside an article
  follows the amount; a new one comes when the pointer is let go, because its line would
  push the rows under the pointer (`agent-proposed`).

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
  3. the **treemap**, an extra view of where the money goes: areas are amounts. It is
     read and used to select an article, never to change an amount. It stands still
     during a drag and is redrawn when the drag ends. The directory's groups of
     articles, with the sum and share of each group, come with #738.

  In a draft every article has its own colour, the same in the three views, for the
  author and for a reader (owner, 2026-12-16). It hangs on the set of articles in the
  budget, so no amount and no reload changes it. An article has the colour of its
  directory id; where two want the same one, the lower id has it and the higher takes
  the next free. Up to 16 articles never share a colour. Past 16 a colour comes back, at
  least eight lines away in the order of the lines, so there a colour hangs on that order
  too, and in the treemap, which is ordered by amount, two areas of one colour can touch.
  «Резерв» has a quiet colour of its own, «Не распределено» is hatched and neutral.
  Colour is never the only sign: the number and the name stand with it, and where an area
  is too small for them its tooltip and accessible name give the name.

  The three views are the owner's pick; what each shows in detail is
  `agent-proposed`.

### B. Rounds and ballots

- **EARS-1015.** The author shall open the first round of a proposal. The system
  shall refuse it, saying why, IF an initial proposal has money left in
  «Не распределено» or no line with an amount above zero, a line names an article
  archived since, the moves of a change proposal ask for more than their source now
  holds (a raise of the total in the same proposal counts as already there), a cut of
  the total exceeds what «Не распределено» holds after the moves, a move touches an
  article of another open proposal, fewer people may vote that day
  than EARS-1043 asks for, or the deadline is outside EARS-1017. For undistributed money it shall
  offer the two ways out: move it into «Резерв», or lower the total to the sum of the
  lines. A line of zero is left out of an initial proposal and is not voted on.
- **EARS-1016.** WHEN a round opens, first or repeat, the system shall freeze what it
  votes on as the budget's next numbered version: the node, the period, the lines, and
  the article names as they read that day. A limit proposal has no lines and no period: its
  amount and reason are frozen as the next numbered version of the overall limit, with the
  currency and the first day WHERE it names them (EARS-1054). A frozen version is never
  edited; a repeat round votes on a version of its own. WHEN it is the proposal's first
  round, the system shall in the same act take the voter list (EARS-1041).
- **EARS-1017.** A round shall have a deadline, the end of a Moscow calendar day: the voting
  term ahead by default (seven days), at least the shortest term ahead (one full day) and
  not after the period's last day. Both terms are settings (EARS-1047). WHERE the voting
  term would end after the period's last day, that day is offered instead. The author may
  move the deadline later while it has not passed; the move is visible on the round. A deadline that has passed cannot be moved.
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
  answered is **silence**. Saving the same answer with the same text again records
  nothing, so a reply to an objection and its time to react stand. WHEN the text of a
  standing objection is changed, it needs a new reply, and the time to react starts again
  from that reply (`agent-proposed`).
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
  needed. One person has one vote, whatever the number of their roles (owner,
  2026-12-15).
- **EARS-1026.** An abstention and silence shall both stay in `N` and be neither a
  yes nor an objection: they make a majority harder to reach and never block by
  themselves. No separate quorum exists. Exactly half is not a majority, and
  nobody has a casting vote.
- **EARS-1027.** An objection shall be **answered** WHEN one of these holds:
  1. the objector changed the answer or withdrew the objection;
  2. the author replied in writing, and the objector did not say «Ответ не
     снимает возражение» within the time to react (a setting, EARS-1047: two days, that is
     48 hours) from the first reply, or before the deadline if that is later;
  3. the round is a repeat round, and the author replied in writing. «Ответ не снимает
     возражение» is not offered there, because all the voters decide.

  Once the objector has said «Ответ не снимает возражение» to any reply, a later reply
  followed by silence does not answer that objection: only the objector's own act under
  item 1 does (`agent-proposed`). A rejection belongs to one objection. Rewording a
  standing objection does not end it, so the rejection stays. WHEN the objector has lifted
  the objection or given another answer, and objects again within the voting term, that is
  a **new objection**: the author replies to it, and the time to react and the right to
  reject start afresh (`agent-proposed`). The author replies and the objector
  judges the reply; neither the author nor an administrator can mark an objection as
  answered. A reply is never edited; a further one may be added and does not restart the
  time to react.

- **EARS-1028.** The round shall first collect votes until the deadline. Then, for
  items that have their majority and an unanswered objection, an **answering
  stage** shall follow: the author has the time to reply (a setting, EARS-1047: three days)
  from the deadline for a first reply, and the objector the time to react of EARS-1027. An
  objection whose reply was rejected stays open until the time to reply is over, so that a further reply may still persuade
  the objector. Votes are closed in this stage; the only acts are a reply, «Снимаю
  возражение» and «Ответ не снимает возражение». A withdrawn objection at this stage
  counts as an abstention, not as a yes.

  While the round runs, the board shall say whose word each objection waits for, and until
  when: the author's until there is a reply, the objector's after one, and the author's again
  after a rejection. After a rejection and a further reply it waits for the objector, who can
  end the objection only by an act of EARS-1027 item 1: before the deadline another answer or
  «Снимаю возражение», in the answering stage only the latter. In the answering stage the
  board shall tell that objector that silence leaves the objection standing. In a repeat round
  a reply answers the objection at once (EARS-1027 item 3), so nothing waits for the objector
  there (`agent-proposed`).

- **EARS-1029.** The round shall have its result at the earliest of: every voter
  has answered every item and no objection is unanswered; the deadline has
  passed and no item needs the answering stage; the answering stage has ended for
  every item. The voter whose vote would end the round shall be told so before
  confirming, and so shall the objector whose «Снимаю возражение» or «Ответ не снимает
  возражение» would end it (`agent-proposed`). All items of a round get their result at the
  same moment.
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
  replies and times, the settings the proposal keeps (EARS-1048) and the Moscow clock: whoever opens the board after the deadline
  sees the result, with nobody having to close the round, and the same facts always give
  the same result. One read function shall compute it, and every reader of a limit, or
  of a voted budget's amounts or state, shall use that function: the board, the
  dashboard, the carving, the plan. For the overall limit it also takes the direct limit
  (EARS-1054). No stored result or limit exists for anything voted on.
  The board shall show for every item the yes votes, the number needed, the objections,
  the abstentions and the silent, and in words why it was or was not accepted.

  WHEN a result arrives by time, nobody performed it, so the edit audit has no entry for
  it and no person is named. The budget's history, which joins the audited acts and the
  computed results, shall show it as «Итог по сроку» with the round, its deadline and
  the end of its answering stage if it had one. A result that arrives with somebody's
  last vote, reply or withdrawal names that act (`agent-proposed`).

**Worked examples.** One item each, a line of an initial
proposal unless said otherwise. `N` is the round's list, `Y` yes votes, `O`
objections, `A` abstentions, `S` silent. The times are the defaults of EARS-1047. All
figures are invented.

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
| 13  | 2   | 1   | 0   | 0   | 1   | 2      | —                                                        | not accepted: of two voters both have to say yes                   |
| 14  | 7   | 5   | 1   | 0   | 1   | 4      | rejected, lifted, objected anew, reply met with silence  | accepted                                                           |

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
- **EARS-1036.** The author of the budget, or any member who may vote on that budget that
  day (EARS-1041), may put forward a change proposal on a budget with something in
  force: one or several moves, each with its source and its destination, a change of the
  total, or the closing of the budget (EARS-1040), always with a reason. A line is added
  by moving money to it and taken out by moving all of its money away. The proposal is
  one item (EARS-1025), so all its moves pass or fail together, in **one round with no
  repeat**: IF it is not accepted, THEN it is over, and its author may propose again
  (`agent-proposed`). A single article is re-agreed by one move between it and «Не
  распределено» or another article. Moves leave the total as it is; a move from or to
  «Не распределено» changes the limit (EARS-1035), which is the sum of the articles
  only. A change of the total itself shall be a separate, named part of the proposal: a
  raise adds money to «Не распределено» before the moves are applied, a cut takes it
  from there after them. That a vote may raise the total, as a separate part, is the
  owner's answer of 2026-12-15; the rest is `agent-proposed`. The board shall show every
  move, the amount of each line before, after and the difference, and the effect on the
  limit and on the total.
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
  reached** (owner, 2026-12-15: without the team's approval a change stays a draft). A
  budget closes in one of three ways:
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

- **EARS-1041.** Voters shall come from participation roles (owner, 2026-12-15), and so
  never from a list typed in for a budget (`agent-proposed`, inferred from it). WHEN the
  first round of a proposal opens, the system shall ask spec 748 (EARS-1130) who may
  vote on that Moscow day, on the budget's project or for BBM as a whole, and keep the
  answer as the proposal's voter list, with the roles each person held and where. Each
  person is on it once, however many roles they hold. The list is then fixed for every
  round of the proposal: no later change of a role, and no deactivation of a member,
  shall alter it, its `N` or a vote. Nobody shall add or remove a voter,
  `platform-admin` included. A list that no longer fits is replaced by withdrawing the
  proposal before its result (EARS-1021) and opening a new one. That the list is taken
  on this day and then fixed is `agent-proposed`.
- **EARS-1042.** Creating a budget (node, period, author) shall require
  `finance-approve` or `platform-admin`. The author may be any member, a contractor
  included, because a draft decides nothing; only the author edits the draft, opens and
  withdraws rounds and replies to objections. Drawing a budget up gives no vote by
  itself: an author of the budget votes only with a voting role on the project, and then
  like anyone else. A change proposal has its own author (EARS-1036). `platform-admin`
  may appoint another author of a budget, and of a change or limit proposal from among
  those who could put one forward. Together with giving up a repeat round (EARS-1030)
  and closing a budget with nothing in force (EARS-1040) that is all an administrator
  may do to a budget: none of it changes a vote or an amount in force
  (`agent-proposed`).
- **EARS-1043.** A vote shall be accepted only from a member on the proposal's voter
  list, for themselves; the server shall refuse everyone else with a readable message,
  `finance-approve` and `platform-admin` included. Before a round opens, the board shall
  show who would vote today, with their roles, how many yes votes that takes, and that
  the list is fixed on opening. IF fewer people may vote than the smallest number of voters
  (a setting, EARS-1047: two, and never below two), THEN the first round of a proposal shall
  not open, and the board shall say so and name who assigns roles. A repeat round keeps its
  list and is not checked again. WHILE a budget in force has fewer voters left than that, its
  amounts and limit stay as they are unless a proposal already open is accepted, and no new
  proposal can change it or close it early; the way out is an administrator recording voting
  roles for more people (spec 748) or, WHERE the setting is above two, lowering it. Neither
  takes a vote. The owner wants a change approved by the team, and a single voter would
  approve alone; the number two was shown to him before the go.
- **EARS-1044.** Every signed-in member may read every budget, draft, vote and
  objection (decision 32 on #115). A draft is labelled as such wherever it shows.
  A session without `platform-user` is refused as on every finance screen.
- **EARS-1045.** The finance section shall list the overall limit and the budgets, with
  their state and open proposals, and show a member first what waits for them: a round
  they have not voted in, an objection of theirs that got a reply, and for an author an
  objection without one or a first round after which the repeat round is neither opened
  nor given up. An administrator sees the last kind too.
- **EARS-1046.** The budget dashboard (`/p/finance/reports/budget`) shall carry the rules
  of approval as readable Russian text, open to every signed-in member (owner,
  2026-12-15).
  - **Place** (`agent-proposed`). One block, last on the dashboard, after the methodology
    block. It stands open on every visit and may be collapsed; a link «Правила согласования»
    in the page header scrolls to it and opens it if it was collapsed. The list of budgets
    and every page where a budget or the overall limit is drafted or voted on carry the same
    link in their header instead of a copy of the text. There it opens the rules in a new
    tab, so that nothing typed or chosen is lost. WHILE there is no limit and the dashboard
    says only «Бюджет не задан» (spec 584 EARS-704), the block and its link are there too.
  - **Text.** Exactly the text of «The rules on the page». The times and the
    smallest number of voters in it shall be the settings in force when the page is opened
    (EARS-1047), never a second copy, and the words around a number shall agree with it as
    «Numbers and their words» says. The two examples, with five and with six voters, are
    fixed; the votes they need come from the function the vote itself uses.
    They explain the arithmetic and stay as they are also WHERE the smallest number of
    voters is set above five or six and a vote of that size could not open
    (`agent-proposed`).
  - **When.** It is released together with the vote and not before, so that the page never
    states a rule that is not in force. A rule and its sentence change together. No screen
    edits the text; only its numbers follow the settings. It speaks of projects only; a
    sentence about parts of a project is added together with their budgets (EARS-1001).
- **EARS-1047.** The finance module shall keep the numbers of the vote as **settings** (owner,
  2026-12-15: the numeric values are configurable). Each is a whole number:

  | Setting, as the form names it           | Default | Allowed | Used in         |
  | --------------------------------------- | ------- | ------- | --------------- |
  | «Срок голосования по умолчанию, дней»   | 7       | 1 to 60 | EARS-1017       |
  | «Самый короткий срок голосования, дней» | 1       | 1 to 30 | EARS-1017       |
  | «Время автора на ответ, дней»           | 3       | 1 to 30 | EARS-1028       |
  | «Время возражавшего на реакцию, дней»   | 2       | 1 to 30 | EARS-1027, 1028 |
  | «Наименьшее число голосующих»           | 2       | 2 to 20 | EARS-1043       |

  The rest of this clause is `agent-proposed`:
  1. **Where and who.** One form, «Настройки согласования», in the finance section of the
     portal's administration (`/p/admin/finance/approval-settings`). Only a `platform-admin`
     sees, opens and saves it; the server shall refuse every other session, `finance-entry`
     and `finance-approve` included. Beside each field stand its default and its range, and
     under the form who changed the settings last and when. Every member reads the values in
     force in the rules text.
  2. **What is refused.** A value outside its range, a fraction, an empty field, and a voting
     term by default below the shortest one: the form names the field and nothing is saved.
     The smallest number of voters shall never be below two, however the address is reached,
     because a single voter would approve alone. IF somebody else saved the settings after
     the form was opened, THEN the save shall be refused as in EARS-1011.
  3. **What is warned about.** WHEN the new smallest number of voters is more than may vote
     today for BBM as a whole or for a project with a budget in force, the form shall name
     them before saving and say that no new vote can open there. It does not refuse.
  4. **History.** Every change is in the edit audit with who, when, the old value and the new
     one (spec 201). The settings are never deleted. A change needs no vote.

- **EARS-1048.** A change of the settings shall apply only to proposals whose first round
  opens after it. WHEN a first round opens, the system shall in the same act copy the five
  values in force onto the proposal, and every rule shall use that copy for this proposal,
  a repeat round and its deadline included. So no change of the settings ever moves a
  deadline, a result or an amount in force. The board of a draft shall show the values in
  force; that of an open or finished proposal shall show its own, marked as earlier ones
  WHERE they differ from today's (`agent-proposed`).

#### The rules on the page

The numbers are shown here with the default settings (EARS-1047). The owner was shown this
text before the go, without the last two sentences of «Сроки», which say who sets the
numbers: they follow from his requirement and their wording is `agent-proposed`.

> **Правила согласования бюджета и лимита**
>
> **Черновик.** Подготовить бюджет или изменение может один человек, но утверждает команда
> голосованием. До этого изменение остаётся черновиком, и действуют прежние суммы. Это
> касается и общего лимита BBM, и увеличения уже утверждённого бюджета. Утвердить бюджет или
> изменение в одиночку не может никто, в том числе администратор и тот, кто утверждает заявки
> на оплату.
>
> **Кто предлагает.** Новый бюджет выносит на голосование автор бюджета, изменение бюджета —
> автор бюджета или любой, кто за этот бюджет голосует, а изменение общего лимита — любой, кто
> голосует за BBM в целом, или тот, кто утверждает заявки на оплату. Пока итога нет, автор
> предложения может отозвать голосование: действующие суммы от этого не меняются. Если в
> бюджете уже есть принятые статьи, закрыть его до конца периода тоже можно только
> голосованием.
>
> **Кто голосует.** За бюджет проекта голосуют инвесторы, авторы и соавторы этого проекта.
> За общий лимит и бюджет BBM в целом голосуют все, кто инвестор, автор или соавтор хотя бы
> в одном проекте. Исполнитель голосует за бюджет проекта, только если в этом же проекте он
> ещё и инвестор, автор или соавтор. Список голосующих составляется в день начала голосования
> и потом не меняется. Если голосовать могут меньше 2 человек, голосование не начинается:
> сначала администратор должен назначить недостающие роли.
>
> **Голоса равны.** У каждого один голос, сколько бы ролей у него ни было.
>
> **Как голосуют.** Новый бюджет можно поддержать целиком или по статьям: итог у каждой
> статьи свой. Изменение утверждённого бюджета или общего лимита принимают или отклоняют
> целиком. Ответ можно поменять до конца срока или до итога, если он подведён раньше. Ответы
> с именами сразу видны всем участникам портала.
>
> **Что считается принятым.** Нужны два условия. Первое: «за» больше половины всех
> голосующих. Второе: не осталось действующих возражений. Возражение перестаёт действовать,
> если его снял тот, кто возражал, или если автор предложения ответил, а возражавший вовремя
> не отклонил ответ. Пока хотя бы одно возражение действует, предложение или статья не
> проходит, сколько бы ни было голосов «за». Для повторного голосования есть исключение, о нём
> ниже.
>
> Если голосующих 5, нужны 3 голоса «за», если 6 — нужны 4. «Согласен, есть пожелание» — это
> голос «за». Тот, кто воздержался или не ответил, тоже входит в число голосующих, поэтому
> большинство набрать труднее.
>
> **Возражения.** Возражая, нужно назвать причину. Отвечает автор предложения. Если ответ не
> убедил, нажмите «Ответ не снимает возражение»: на это есть 2 дня после первого ответа, а
> если срок голосования закончится позже — время до его конца. Не нажали — возражение больше
> не действует. Нажали — оно действует, пока вы сами его не снимете.
>
> **Сроки.** На голосование обычно даётся 7 дней. Автор предложения может назначить другой
> срок, но не меньше 1 полного дня и не позже конца периода бюджета. Пока срок не прошёл, его
> можно продлить. Если все проголосовали раньше и действующих возражений не осталось, итог
> подводится сразу. Если голосов «за» хватает, но возражение ещё действует, после срока у
> автора предложения есть ещё 3 дня на ответ, а у того, кто возражал, — 2 дня после первого
> ответа. Голоса в это время уже не меняются, но возражение можно снять. Срок голосования
> заканчивается в конце дня по московскому времени. 2 дня на отклонение ответа считаются с
> момента первого ответа: это ровно 48 часов. Сроки и наименьшее число голосующих может
> изменить администратор портала. Предложений, уже вынесенных на голосование, это не
> касается: для них, в том числе при повторном голосовании, действуют прежние значения.
>
> **Повторное голосование.** Статьи нового бюджета, которые не прошли, автор бюджета может
> вынести на голосование ещё раз, но только один: с новой суммой или с объяснением, почему она
> прежняя. Голосуют те же люди. В этот раз достаточно, чтобы автор бюджета ответил на
> возражение: отклонить ответ уже нельзя, решает большинство. Если статья не прошла и во
> второй раз, её можно предложить снова уже новым предложением. Если не прошло изменение
> утверждённого бюджета или общего лимита, повторного голосования нет, но можно вынести новое
> предложение.
>
> **Когда начинает действовать.** Сразу после итога. Принятые статьи не ждут повторного
> голосования по остальным. Бюджет, утверждённый заранее, действует с первого дня своего
> периода. Если предложение не принято, остаются прежние суммы.

#### Numbers and their words

`n` is the number shown. "Ends in 1" never includes 11, and "ends in 2 to 4" never includes
12 to 14: those belong to the last column.

| In the text                                           | `n` ends in 1                           | `n` ends in 2 to 4                     | any other `n`                           |
| ----------------------------------------------------- | --------------------------------------- | -------------------------------------- | --------------------------------------- |
| the smallest number of voters, after «меньше»         | not reached: at most 20                 | «меньше 2 человек»                     | «меньше 5 человек»                      |
| the voting term, the time to reply, the time to react | «1 день»                                | «2 дня»                                | «7 дней»                                |
| the shortest term, after «не меньше»                  | «1 полного дня»                         | «2 полных дней»                        | «5 полных дней»                         |
| the time to react, as the subject of its sentence     | «1 день на отклонение ответа считается» | «2 дня на отклонение ответа считаются» | «5 дней на отклонение ответа считаются» |
| the time to react in hours, 24 times its days         | not reached: always even                | «24 часа»                              | «48 часов»                              |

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
- **EARS-1051.** A project shall have a limit only from its voted budgets; none is set
  on it directly (EARS-1055). The dashboard limit (#706) of a project on a given day shall
  be the limit of the budget that holds that day, else of the latest one that has begun,
  else none. Only a budget with
  something in force counts here, and one closed before its first day never begins.
  «Spent» of a voted budget is counted from its first to its last day (`agent-proposed`).
- **EARS-1052.** The overall limit shall change only as EARS-1054 says. A period budget of
  BBM as a whole is a plan inside it and never replaces it. In the carving of spec 338
  EARS-351 a project budget shall count, against what it is carved from (EARS-1001), with its
  limit from the moment it has one until
  its last day and, after it, with what was spent from its first to its last day, so that
  unspent money returns to the overall limit. Several budgets of one project all count,
  because they cover different days (`agent-proposed`). For a part of a project whose
  budget has other days than the budget of the project, #706 settles which one it is carved
  from; in no case may its money drop out of the overall limit (`agent-proposed`).
- **EARS-1053.** Spending beyond an article or the budget shall be shown, never
  refused: no payment is blocked. An overspent article shall offer to start a
  change proposal.
- **EARS-1054.** The overall limit shall be set and changed only by an accepted **limit
  proposal**, voted on by everyone who may vote for BBM as a whole, with one vote each
  (EARS-1041). That it needs a vote is the lead's reading of the owner's answer; who
  votes is his answer. The rest of this clause is `agent-proposed`:
  1. **What it holds.** The new amount, above zero, and a reason; no articles, no moves, no
     days. The name, the currency and the first day from which spending counts stay as they
     are. Only WHERE no limit is in force does the proposal also name the currency and the
     first day, which is not later than the day its round opens; that limit is called «Общий
     лимит BBM».
  2. **Who drafts it.** Any member who may vote for BBM as a whole that day, or who holds
     `finance-approve`. The draft is shown as a draft and changes no figure anywhere.
  3. **The vote.** It is one item with one round and no repeat, under the rules of
     sections B, C and E. One limit proposal may be open at a time; opening a second shall
     be refused, naming the first.
  4. **Coming into force.** WHEN it is accepted, its amount applies from the moment of the
     result, and spending is still counted from the same first day. Until then, and if it
     fails or is withdrawn, the limit in force stays.
  5. **The budgets inside.** No budget changes with it. Before opening and during the vote
     the board shall show the limit in force, the proposed one and the difference, what is
     spent and promised (EARS-1012), and what the projects hold (EARS-1052). It shall
     warn, without refusing, WHEN the new amount is below any of these. Nor does an accepted project
     budget ever raise the overall limit: it may exceed the uncarved rest, and the excess
     is shown (EARS-1012).
  6. **No closing.** The overall limit is changed, never closed, so that every budget has
     one above it.
- **EARS-1055.** From the release of the vote no limit shall be set, changed or closed
  directly, on the root or on a project, **whatever the role of the session and however
  the address is reached**: the three addresses of spec 584 §H shall refuse and say that a
  limit changes by vote. The release shall change no figure: the overall limit in force
  that day stays, without a vote to confirm it, and its history calls it «Установлен до
  голосования». On the dashboard «Задать бюджет», «Изменить лимит» and «Закрыть бюджет»
  shall give way to one control, «Предложить изменение лимита», or «Предложить лимит»
  WHERE there is none, shown to those who may draft it and opening a draft filled with the
  limit in force. Until the release the form works on the overall limit as it does today.

  **The cold start.** The vote shall not be released until the recorded roles let at least
  two people vote for BBM as a whole. IF later fewer may vote than EARS-1043 asks for, THEN
  the limit in force stays unless a proposal already open is accepted, and no role may set
  another; an administrator records roles without any vote (spec 748), so a vote is always
  possible again (`agent-proposed`).

**What #747 cannot show alone.** Its slices (#765 to #775) build the function of EARS-1031
and the board. The rest of these clauses comes with other issues:

| Clause                                           | Built by | Waits for                                                                                  |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------ |
| 1001, the budget of a part of a project          | #706     | #766 and #705 (the parts); until then a budget is for a project or for BBM as a whole      |
| 1008, refusing a group of articles               | #738     | the groups of articles: until then the directory holds none, so there is nothing to refuse |
| 1014, groups and their sums                      | #738     | the groups of articles; until then colours by article and no group sums                    |
| 1050, the plan on the plan-against-actual screen | #740     | #768                                                                                       |
| 1051, the project's limit on the dashboard       | #706     | #772 (the voted budgets) and #705 (the tree its selector lists)                            |
| 1052, the carving                                | #706     | #772 and #705                                                                              |
| 1012, the warning about the uncarved rest        | #767     | nothing; until #706 the rest is the overall limit less the voted limits                    |

Today the code accepts a limit on BBM as a whole only. #705 and #706
build no direct limit on any other node, so none is ever there to replace, and #706 waits
for #772: before the first voted budget no project has a limit for its selector to show.
#740 neither enters nor edits article totals and keeps the spread by month. The bodies of
#705, #706 and #740 were brought in line on 2026-12-15.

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
  in the state the first round gave it. A change or limit proposal ends only as «Принято»,
  «Не принято» or «Отозвано», each of them final.
- **Overall limit:** no states of its own: the amount in force and, beside it,
  «Изменение на согласовании» while a limit proposal is open.
- **Article, while a round runs:** «Есть возражение» when an objection has no reply or
  its reply was rejected; else «Автор ответил» when a reply still waits for the objector;
  else «Нет большинства» or «Большинство есть». The count of votes stands beside it in
  every case.
- **Article, otherwise:** «Согласована», «Не согласована», «Изменение на согласовании»
  (the amount in force beside it), «Исключена».

## Edge cases

| Case                                                                              | What happens                                                                                                                                                                                                         | Clause           |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| the deadline passes without a majority                                            | not accepted; a line may go to the repeat round, a change is over; amounts in force stay                                                                                                                             | 1030, 1036       |
| every line fails and nothing is in force                                          | a new initial proposal from the previous lines, all editable, or closing without a vote                                                                                                                              | 1004, 1040       |
| a first round was opened with a wrong period                                      | withdrawn, corrected, put forward as a new initial proposal                                                                                                                                                          | 1004, 1021       |
| the author does not open the repeat round                                         | lines and money wait in plain view until the author or an administrator gives the round up                                                                                                                           | 1030, 1045       |
| a repeat round is withdrawn                                                       | its lines are finally not accepted; those accepted in the first round stay in force                                                                                                                                  | 1021             |
| a change proposal fails                                                           | over; its articles and held money are free; it may be proposed again                                                                                                                                                 | 1036, 1037       |
| the objector rejects a reply and ignores the next one                             | the objection stands; only the objector can lift it in this round                                                                                                                                                    | 1027             |
| a deadline passes and nobody opens the portal                                     | the amounts are in force for every reader; the history says «Итог по сроку»                                                                                                                                          | 1031             |
| a budget is approved before its period begins                                     | it becomes the project's limit on its first day; until then the limit of the budget before it, or none                                                                                                               | 1051             |
| a voted budget has closed and no other follows                                    | its limit stays on the dashboard until the next voted budget begins                                                                                                                                                  | 1051             |
| a budget in force is closed before its period begins                              | it never begins: it takes up no day and never becomes the project's limit                                                                                                                                            | 1040, 1051       |
| the objector rejects a reply, lifts the objection and later objects again         | a new objection: it needs a reply of its own, and the time to react and the right to reject start afresh                                                                                                             | 1027             |
| an objection arrives in the last minute                                           | the answering stage gives the author the time to reply, three days by default                                                                                                                                        | 1028             |
| the author never replies                                                          | not accepted, however many said yes                                                                                                                                                                                  | 1025             |
| the author replies on the last day                                                | the objector still has the whole time to react, two days by default                                                                                                                                                  | 1027             |
| the objector leaves the team                                                      | the reply answers the objection once the time to react has passed without a word                                                                                                                                     | 1027, 1041       |
| the author of a budget or of a change leaves the team                             | an administrator appoints another author                                                                                                                                                                             | 1042             |
| a voter leaves or loses the role during a round                                   | stays on the list and in `N`, and may still vote while able to sign in; the next proposal takes a new list                                                                                                           | 1041             |
| one of only two voters leaves the team before or during a repeat round            | votes start again there, so it may open but cannot pass; the way out is to give it up or, once it is open, to withdraw it                                                                                            | 1021, 1030, 1043 |
| one of only two voters leaves the team during a first round                       | the list stays at two, so an item passes only if that person had already said yes; a new proposal opens only once a second person has a voting role                                                                  | 1041, 1043       |
| a holder joins during a round                                                     | votes from the next proposal                                                                                                                                                                                         | 1041             |
| roles change between the first and the repeat round                               | the repeat round keeps the list of the first                                                                                                                                                                         | 1030, 1041       |
| a role turns out to be recorded wrongly                                           | corrected under spec 748; the author may withdraw and open a new proposal                                                                                                                                            | 1021, 1041       |
| the settings are changed while a proposal is open                                 | nothing changes for it, a repeat round included; the next proposal takes the new values                                                                                                                              | 1048             |
| the shortest term is set above the voting term by default                         | refused, naming the field                                                                                                                                                                                            | 1047             |
| the smallest number of voters is set to one, also by calling the address directly | refused                                                                                                                                                                                                              | 1047             |
| the smallest number of voters is set above the number who may vote                | a warning naming where; allowed; no new vote opens there until roles are recorded or the setting is lowered; amounts in force stay                                                                                   | 1043, 1047       |
| fewer days are left in the period than the shortest term                          | the round does not open; with nothing in force the period can be corrected, otherwise the amounts stay to the last day                                                                                               | 1004, 1015, 1017 |
| the voting term by default would end after the period                             | the period's last day is offered                                                                                                                                                                                     | 1017             |
| two administrators change the settings at once                                    | the second save is refused and keeps what was typed                                                                                                                                                                  | 1047             |
| fewer people may vote than the smallest number                                    | the round does not open; the board says where roles are assigned                                                                                                                                                     | 1015, 1043       |
| only two people may vote                                                          | both have to say yes                                                                                                                                                                                                 | 1025, 1043       |
| a project with a budget in force is left with one voter                           | the amounts and the limit stay unless a proposal already open is accepted; no new change and no early closing until an administrator gives one more person a voting role; the budget still closes after its last day | 1040, 1043       |
| a person is both a co-author and a contractor                                     | on the list once, one vote                                                                                                                                                                                           | 1041             |
| a budget of BBM as a whole                                                        | everyone with a voting role on at least one project votes                                                                                                                                                            | 1041             |
| a finance role wants to raise the overall limit at once                           | a draft, then a vote; the old limit applies until the result                                                                                                                                                         | 1054, 1055       |
| a limit proposal fails                                                            | the limit in force stays; a new one may be proposed                                                                                                                                                                  | 1054             |
| the overall limit is lowered below what is spent, promised or held by projects    | a warning with the excess; allowed                                                                                                                                                                                   | 1054             |
| the vote is released while a limit is in force                                    | it stays, with no vote to confirm it                                                                                                                                                                                 | 1055             |
| fewer voters than the smallest number are left for BBM as a whole                 | the overall limit stays unless a proposal already open is accepted, and no new vote on it opens until an administrator records roles                                                                                 | 1043, 1055       |
| a project has no voted budget that has begun                                      | it has no limit; its spending counts against the overall one                                                                                                                                                         | 1051             |
| the period began before the budget was approved                                   | allowed; spent money counts from the first day                                                                                                                                                                       | 1051             |
| a budget is created for a period that is already over                             | refused: it would be closed from the start (`agent-proposed`)                                                                                                                                                        | 1001, 1040       |
| the period ends during the answering stage                                        | the result still counts; until then the budget is not closed, and its days stay taken; no new round opens                                                                                                            | 1002, 1028, 1040 |
| an article is renamed or merged in the directory                                  | the version keeps the name it was voted under; the line follows the article                                                                                                                                          | 1016             |
| a move asks for more than its source holds                                        | refused, with what is missing and an offer to take what is there                                                                                                                                                     | 1007             |
| the total is lowered below what is distributed                                    | refused, saying how much to return to «Не распределено» first                                                                                                                                                        | 1005             |
| a change cuts the total by more than is undistributed                             | opening is refused, saying what is missing after the moves                                                                                                                                                           | 1015             |
| two open changes need the same undistributed money                                | the first holds it; the second sees only the rest                                                                                                                                                                    | 1037             |
| an article is archived between the draft and the round                            | opening is refused, naming it                                                                                                                                                                                        | 1015             |
| a draft is saved with an archived article, also when the draft already had it     | refused on every save, naming the article; the line is taken out or the article is brought back in the directory                                                                                                     | 1008             |
| spending lands on an article the budget does not have                             | shown against a plan of zero                                                                                                                                                                                         | 1050             |
| the new amount is below what is spent and promised                                | a warning with the excess; allowed                                                                                                                                                                                   | 1012             |
| a cost in another currency                                                        | an estimate in the budget's currency; the actual is valued by spec 338                                                                                                                                               | 1003             |
| the overall limit's currency must change                                          | not supported: the currency is fixed with the first limit                                                                                                                                                            | 1003, 1054       |

## CRUD check (task-cycle stage 1a)

| Object              | Create                                                                     | Update                                                                                             | Delete                                                                                                    |
| ------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| budget              | `finance-approve`, `platform-admin`                                        | its author, while nothing is in force and no proposal is open; who the author is: `platform-admin` | its author, a draft that never opened a round (`agent-proposed`); otherwise **no**, it closes (EARS-1040) |
| voter list          | the system, when a first round opens                                       | **no**, for any role                                                                               | no                                                                                                        |
| overall limit       | by an accepted limit proposal                                              | by an accepted limit proposal                                                                      | **no**, and it is not closed (EARS-1054)                                                                  |
| direct limit        | **no**, for any role, from the release of the vote; on a project never     | **no**; an accepted limit proposal replaces its amount                                             | no                                                                                                        |
| proposal            | the author; a change also any voter of that budget; a limit: see EARS-1054 | while a draft, by its author; who the author is: `platform-admin`                                  | while a draft; afterwards **no**, withdraw                                                                |
| round               | the proposal's author                                                      | the deadline, later only                                                                           | **no**: withdrawn; a repeat round not opened yet is given up, also by `platform-admin`                    |
| vote                | a voter, own only                                                          | until the deadline or an earlier result                                                            | no; «Воздерживаюсь» instead                                                                               |
| reply               | the proposal's author                                                      | no; add another                                                                                    | no                                                                                                        |
| reaction to a reply | the objector, own only                                                     | no; after a rejection the objection may still be withdrawn                                         | no                                                                                                        |
| settings            | no: the release brings the defaults                                        | `platform-admin`, within the ranges of EARS-1047                                                   | **no**                                                                                                    |
| result              | nobody: computed (EARS-1031)                                               | no                                                                                                 | no                                                                                                        |

Read: every member, for all of them (EARS-1044); the settings as the numbers of the rules
text, their form only for `platform-admin` (EARS-1047). The rules text has no editing screen
(EARS-1046).

## Data model (lead-level engineering decisions)

One additive migration, `0024_finance_budget_approval`, in #765. Only one migration may be
in flight in the repository, so #765 checks the open PRs first; a later slice that misses a
column adds its own additive migration under the same rule.

- `finance_budget` gains `mode` (`direct`, the default, or `voted`), `ends_on`,
  the author, and the day and reason of a closing without a vote. A closing by vote is
  read from its proposal. `limit_amount` is required and above zero for `direct`, as
  today, and always null for `voted`; one CHECK by mode replaces
  `finance_budget_limit_positive`. A voted limit may be zero.
- The partial unique index «one live per project» narrows to `direct`. `getLiveBudget`,
  from which the shipped readers take the overall limit, returns the amount in force by the
  function of EARS-1031: that of the last accepted limit proposal, else of the direct row.
  The name, currency and first day come from the direct row or, where there was none, from
  the first accepted proposal. `createBudget`, `updateBudget` and `retireBudget` refuse
  (EARS-1055).
- The direct row stays as it is when a limit proposal is accepted. **Every reader and act
  shall take the amount from the function,** never from the row's `limit_amount`.
- EARS-1002 is checked in code, in the writing transaction, under a lock on the node's
  project row, taken **before** the other budgets are read. Creating a voted budget and
  changing its node (both nodes, lower id first) or period take it. Every write to a limit
  proposal locks the root's project row in the same way. The order is always node, budget.
  A range constraint in the database cannot hold EARS-1002, because a closing by vote may
  arrive by the clock with no row written; so no `btree_gist` extension is needed.
- New tables: proposal, with its kind, author and total, on a budget or, for a limit
  proposal, on the root node with the amount and, for a first limit, the currency and first
  day, and with the five settings copied when its first round opens (EARS-1048); round, with
  its version number, deadline and, for a budget, its node and period,
  and the marks «withdrawn» and «given up»; line of a version (article or reserve, name
  as voted, amount, amount before); proposal move (source, destination, amount; in a
  change proposal); proposal voter (the member and the roles held on the day the list was
  taken); vote (item, answer, text); reply; reaction to a reply. All carry audit columns
  and the capture trigger.
- Votes, replies and reactions are only ever added: a changed answer is a new vote, the last
  one counts (EARS-1020), and the earlier ones stay readable (EARS-1039). An objection worded
  anew while it stands needs a reply of its own, and «Ответ не снимает возражение» said
  before stays in force; an objection raised after another answer or a withdrawal is a new
  one and starts without a rejection (EARS-1027). Acts of one moment count in this order:
  votes, replies, reactions, and within each as they were recorded (`agent-proposed`).
- `finance_approval_settings`: one row, held to one by a CHECK on its key, with
  `voting_days`, `min_voting_days`, `reply_days`, `reaction_days`, `min_voters`, audit
  columns and the capture trigger, which records all five by value. CHECKs hold the ranges of
  EARS-1047 and that the default term is not below the shortest. The migration writes the row
  with the defaults, so that the first change already shows an old value. There is no history
  table. Opening a first round reads the row under a shared lock in its own transaction, so a
  save at the same moment is wholly before it or wholly after.
- The function of EARS-1031 is pure: facts and a moment in; results, amounts in force,
  limit and states out. The facts include the direct limit and the settings copied onto each
  proposal; it never reads the settings row. It is tested on the
  worked examples. Nothing stores what it returns, and no scheduler is needed.
  Every period is half-open: at the moment it ends it is already over, so a vote at the
  deadline is too late and after exactly 48 hours the objection is answered. The answering
  stage of an item ends as soon as one of its objections can no longer be answered
  (`agent-proposed`). Until #772 the function refuses a budget with an accepted change
  rather than give amounts without it.
- Every write locks first, only then takes the moment, and asks the function before it
  writes, so a vote that comes after the result is refused. It **writes that moment
  itself** as the time of the vote, reply, reaction, round or withdrawal, and the function
  reads that time, never `created_at`: its default is the start of the transaction, which
  can be earlier than the lock.
- The defaults and ranges are named once in the finance module; the form, the server check
  and the tests import them, and a test compares them with the CHECKs. The votes needed are
  one function, used by the vote and by the examples of the rules text. A test renders the
  text with the defaults and compares it with this spec, and renders it with other values for
  every row of «Numbers and their words».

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
  opening, and does not show the case of fewer than two voters (EARS-1043);
- it has no link to the rules in the header (EARS-1046). Its own layout stays as accepted.

**Not drawn on it,** decided at build in the agent's zone and recorded in the PR:
loading, no access, a member who may only read, the form of the
author's reply, a change proposal, a limit proposal (a short form with the limit before
and after, without ribbon, table and treemap), the settings form (from the existing form
components of the administration section), giving up the repeat round, closing a
budget, a new initial proposal and the comparison of two versions.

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
invented members who have a voting role on the project, entered as spec 748 says. An
eighth has one only on another project.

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
   On a project where nobody or only one person has a voting role the round does not
   open and the board says why. With money in «Не распределено» it does not open either,
   and two ways out are offered. Move it into «Резерв» and open the round: the
   amounts can no longer be edited and the deadline is seven days ahead.
   The board shows the times this proposal keeps.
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
7. **A change** (EARS-1036, 1037, 1039, 1042). Propose two moves to «Эксперты» as one
   change: 40,000 from «Резерв» and 20,000 from «Продвижение». «Эксперты» gains 60,000;
   the limit and the total stay. Until it is accepted the old amounts are in force and a
   second change of «Эксперты» is refused. Then compare the two versions by article. Let
   a change that takes 30,000 from «Не распределено» fail: no repeat round is offered,
   the amounts stay, the 30,000 and the article are free, and the same change can be
   proposed again. While it is open, as `platform-admin` give it another author: that
   person can reply to objections.
8. **Nobody goes round the vote** (EARS-1040, 1055). As `finance-approve` and as
   `platform-admin`, try to change an amount, the period or the limit of that budget on
   its page and by calling the addresses directly. By their addresses also try to change
   and close the overall limit and to set one on a project: refused each time, with the
   reason, and no figure moves.
9. **Roles change during a vote** (EARS-1041). End one voter's role and give another
   member one while a round is open: the list, the count and the number needed stay.
   The next proposal is opened with the new people. As `platform-admin`, look for a
   way to change the list: there is none.
10. **One plan** (EARS-1050–1053). Spending beyond an article is shown on the board and
    the payment goes through; the overall limit does not change. With #706: a budget
    approved ahead becomes the project's limit on the dashboard on its first day and not
    before, and stays it after the budget has closed, until the next one begins. With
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
13. **A change of the total** (EARS-1036). With nothing undistributed, raise the total
    by 100,000 and move 100,000 to «Эксперты» in one proposal: it opens, and once
    accepted the total and the limit are 100,000 higher. A cut larger than «Не
    распределено» after the moves is refused on opening.
14. **Special cases** (EARS-1011, 1043). Two windows with one draft: the second save is
    refused and what was typed is kept. On a project with two voters one yes is not
    enough. On a budget of BBM as a whole all eight people are on the voter list, each
    once.
15. **The overall limit** (EARS-1052, 1054, 1055). The limit set before the vote shows as
    it did. As `finance-approve` press «Предложить изменение лимита», raise the amount and
    give a reason; no day or currency can be entered. The dashboard still shows the old
    limit, and the change reads as a draft. Open the vote: eight people are on the list,
    five yes votes are needed, and a second limit proposal is refused. After five yes
    votes and the deadline the dashboard shows the new limit with the same spent as
    before, and the history shows both limits and the votes. Propose an amount
    below what is spent: a warning, not a refusal. Let that one fail: the limit stays.
16. **The rules** (EARS-1046). As a member without a vote open the budget dashboard: the
    rules stand open at its end, and «Правила согласования» in the header leads to them. The
    text is the one in this spec. Follow the same link from a half-filled draft and from a
    half-given vote: the rules open in a new tab and nothing entered is lost. In a
    test with no limit set the rules are there too.
17. **The settings** (EARS-1046–1048). With one vote open, as `platform-admin` open
    «Настройки согласования»: 7, 1, 3, 2 and 2, each with its range. Set them to 5, 2, 4,
    1 and 3. The rules now read «даётся 5 дней», «не меньше 2 полных дней», «ещё 4 дня на
    ответ», «1 день на отклонение ответа считается», «ровно 24 часа» and «меньше 3
    человек». The open vote keeps its deadline and its times, also in its repeat round,
    and says that they are earlier ones. A new proposal gets a deadline five days ahead;
    on a project with two voters it does not open. One voter, 61 days, or a shortest term
    above the default one are refused, by the address too. Asking for more voters than a
    project with a budget in force has warns and names it. As `finance-approve` and as a
    member the form does not open and its address refuses. The audit shows who changed
    what, from which value to which.

## Out of scope

The role model and the assignments (#748) and the screen for them (#760); plan
against actual and the spread by month (#740); the project selector (#706); votes by
share, anonymous votes, delegation, silence as consent; automatic redistribution; several
drafts voted against each other; tolerance thresholds; blocking payments; messages
outside the portal; the legal force of an approval towards investors or under company
documents.

## Open questions

None. Questions 1 to 8 of #746 are answered («What the owner said»).

**Agent decisions, not shown to the owner one by one.** He gave the go on the spec as a
whole. The seven points he was shown are in «The go»; he was not asked about each of the
choices below. They are the agents', and he may change any of them. The most important come
first:

1. The overall BBM limit changes only by vote, like a project budget: the lead's reading
   of the answer to question 4. The rules text he was shown says it (EARS-1054).
2. The overall limit in force on the day of the release stays without a new vote
   (EARS-1055).
3. A change of a budget or of the overall limit has one round and no repeat (EARS-1036,
   1054). He was shown that one person can stop a change to an approved budget. The same
   holds for the overall limit and for an early closing, for as long as that person keeps
   rejecting the replies.
4. The price of two voters: a project with one holder cannot have a budget approved, and a
   budget already in force there can be neither changed nor closed early, until an
   administrator gives a second person a voting role (EARS-1043).
5. The vote is not released until the owner has given the list of who holds which role and
   it lets at least two people vote for BBM as a whole (EARS-1055, spec 748).
6. The finance role cannot set a project's limit directly, as #706 planned. The price: the
   project selector he asked for on 2026-12-08 has no project to show until a first budget
   is voted and has begun (EARS-1051, 1055). A part of a project gets its budget by the vote
   of the project's voters, carved from the project's budget (EARS-1001).
7. The settings: which numbers they are, their ranges, that only an administrator changes
   them, without a vote, and that a proposal keeps the values it was opened with
   (EARS-1047, 1048). «More than half» and the single repeat round are rules, not settings.
8. A new budget has at most one repeat round, and there the majority decides even over a
   standing objection once it has a reply (EARS-1027, 1030).
9. What «answered» means: the author replies, the objector judges the reply, and silence
   for the time to react lifts the objection; after a rejected reply only the objector can
   lift it (EARS-1027). With the default times a result may come up to five days after the
   deadline.
10. The place of the rules: open at the bottom of the budget dashboard, with a link in the
    header; the other budget pages only link to them (EARS-1046).
11. The voter list is taken when the vote opens and then fixed: a later change of roles
    does not alter it, and nobody, an administrator included, adds or removes a voter
    (EARS-1041).
12. An accepted article comes into force without waiting for the rest (EARS-1035).
13. Who prepares: a budget is created by the finance role or an administrator, and its
    author may be any member, a contractor included (EARS-1042); a change of a budget is
    proposed by its author or any of its voters (EARS-1036), and a change of the overall
    limit by any voter or the finance role (EARS-1054).
14. A change of the overall limit alters only its amount. Its name, its currency and the day
    spending is counted from are fixed, and it cannot be closed; the form allows all of this
    today. The price: a wrong first day or name cannot be corrected after the release, so
    both are checked before it (EARS-1054).
15. A budget of BBM as a whole for a period is a plan inside the overall limit, not a new
    limit (EARS-1052).
16. Closing a budget early takes a vote once something is in force. Before that its author
    may start over, and the author or an administrator may close it without a vote
    (EARS-1004, 1040).
17. Money of an article that was not accepted becomes «Не распределено» and waits for a
    change proposal. The repeat round has no time limit; the author or an administrator
    may give it up for good (EARS-1030, 1035).
18. On the board the table's source is «Не распределено» by default, and a move beyond its
    source or a total below the distributed sum is refused (EARS-1005, 1007, 1013).
19. A result that arrives by time names no person (EARS-1031).
20. «Promised» counts every approved request that is not yet posted, a paid one too
    (EARS-1012, 1054).
21. The two examples in the rules text stay whatever the smallest number of voters is
    (EARS-1046).

**Wording outside this repository.** The published financial model says rates and
disputes are decided by «владельцы бюджета» without defining them. With question 2
answered, these are the investors, authors and co-authors of the project, or of any
project for BBM as a whole. That text
has to say so too; the change belongs to the knowledge base (`bbm-kb`).
