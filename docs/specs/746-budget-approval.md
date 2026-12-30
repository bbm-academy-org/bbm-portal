---
status: In dev
issue: 746
updated: 2026-12-28
---

# Budget approval: drafting a budget and approving it by its holders — spec (issue #746)

- **Issues:** #746 (this spec and its Stage-A pick), built by #747 in
  slices. Merged: #765 (tables, the function, the release switch), #766 and #767 (the
  draft), #768 and #769 (the vote by the earlier rules). The one open vote is built by:
  - #788: the rules on the server and the expanding migration (EARS-1015 to 1021, 1025 to
    1029, 1031, 1035, 1048). Tests named after these ids that check the earlier rules are
    rewritten there;
  - #789: its board;
  - #770, the repeat round until 2026-12-21: a new amount inside the vote and starting over
    (EARS-1004, 1022);
  - #790: what waits for whom, the list, voters and authors who left (EARS-1023, 1045);
  - #791: the contracting migration, on the owner's own go.

  It reaches the team in two releases. **The opening** is #801: drafting and voting on budgets,
  with the rules of what works by then (EARS-1046). It waits for #771 (the settings, EARS-1047, with
  the migration for the longest term) and #785 (the draft table at a tablet width). After it come
  #772 (a change or a closing), #773 (comparing versions), #774 (the overall limit) and
  **the full release**, #775, which ends direct limits (EARS-1055). Who votes comes from the participation roles of #748
  (`docs/specs/748-participation-roles.md`). All are under
  epic #115.

- **Owner's go: given, Anton, 2026-12-22**, in chat, on the rules as they stand here, with a
  shortest term of two days; recorded on PR #787. Two things
  were added after it, both `agent-proposed`: an article set to zero being free for a change
  proposal (EARS-1022 item 5, 1037), and the warning about the end of the period also on a changed
  amount (EARS-1023 item 3). **The opening ahead of the full release: go given,
  Anton, 2026-12-28**, recorded on #775. The longest term, also added after the go of 2026-12-22,
  he made a setting the same day (recorded on #771). The first go, of
  2026-12-15, was on an earlier version of this spec and on spec 748 together, with one added
  requirement, that the numbers are settings (EARS-1047, 1048), recorded on #746. On 2026-12-21 he replaced the repeat round
  by one open vote (recorded on #770). His words and what he was shown: «One open vote»,
  «The go on the open vote», «The opening and the longest term» and «The go» below.
- **Product source:** `docs/product/finance/746-product.md` US-1…US-17.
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
been answered**. This is option (b) of question 1 on #746. What happens when the objector does
not accept the answer he said on 2026-12-21:

**One open vote** (Anton, in chat, 2026-12-21; recorded on #770). When the repeat round was
offered as the next task he said:

> Не понял, как это должно работать? Голосование должно оставаться открытым до финального
> утверждения или отмены. Зачем второй раунд делать? А если и там не согласуют? Не понял идею

("I do not understand how this is meant to work. The vote must stay open until the final
approval or cancellation. Why have a second round? And what if they do not agree there either?
I do not get the idea.")

He was then shown four points: one vote, open until every article is approved or the author
cancels it; a term that closes nothing, before which an article passes only when everybody has
answered; after the term an article comes into force as soon as more than half say yes and its
objections have an answer; and the author may change the amount of an open article inside the
vote. To the question what happens when the author has answered and the objector is still
against, that the majority decides or that the article waits, he answered:

> Решает большинство

("The majority decides.")

**What this reverses.** On 2026-12-15 he agreed that one person can stop a change to an approved
budget (point 3 of the seven below). The rule here is the opposite: the majority decides there
too, and on the closing of a budget and the overall limit. **He said it about an article of a
vote; that it covers these three as well was the lead's reading.** On 2026-12-22 the change of an
approved budget was named to him as the first of the four points of «The go on the open vote»;
the closing and the overall limit were not named there, but the whole rules text he was shown
covers them. He gave the go. The repeat round, the separate stage for replies and «Ответ не
снимает возражение» are gone with it.

**The go on the open vote** (Anton, in chat, 2026-12-22; recorded on PR #787). He was shown the
whole Russian rules text (EARS-1046) and four points to note: one person can no longer stop a
change of an approved budget; with two voters both are needed; a voter who left stays on the list
until the vote ends; a term of one day is short, so at least two are recommended. Asked
«Согласен с правилами и минимумом в 2 дня? Тогда начинаем разработку?» ("Do you agree with the
rules and the minimum of 2 days? Then we start development?"), he answered:

> Го

("Go.")

**The opening and the longest term** (Anton, in chat, 2026-12-24 and 2026-12-28; recorded on #775
and #771). On 2026-12-24 he was asked whether to open the approval of budgets to the team earlier
than the full release, and told that changing an approved budget by vote would not be possible yet.
He answered «Да» ("Yes"). On 2026-12-28 he was shown what is left before the opening and what stays
for later, and answered «Го» ("Go"). About the longest term of 60 days, which he was asked to keep
as a fixed number, he said:

> это вообще должно быть настройкой, которую мы можем менять, так как неизвестно пока, какой срок
> лучше работает

("This should be a setting anyway, one we can change, because it is not known yet which term works
better.") So it is the fifth setting (EARS-1047). That the settings come with the opening is the
lead's decision: a number the team is to tune has to be tunable from the first day.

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

**The go** (Anton, in chat, 2026-12-15; recorded on #746), on the rules as they were then. He
was shown the whole Russian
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
3. one person can stop a change to an approved budget: **reversed on 2026-12-21**, see «One open
   vote» (EARS-1025, 1036);
4. the projects together may exceed the overall limit, with a warning only (EARS-1012,
   1054);
5. a project has no limit until its budget is voted (EARS-1051);
6. the times: 7 days to vote, 3 to reply, 2 to react. **Since 2026-12-21** the 7 days close
   nothing, the 3 days are gone, and the 2 days are for reconsidering an objection
   (EARS-1017, 1027);
7. votes are named and visible to every member (EARS-1020).

**What became a setting** is in EARS-1047. Which numbers these are, their ranges, who
changes them and that an open vote keeps its own are the lead's reading and defaults,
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
  replaced by EARS-1054 and 1055 from the full release (#775).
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
  is not reused: it has no voter list, term, pass rule or link to a subject,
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
| no draft, no discussion, no versions; the edit audit is the history | drafts, one open vote with named answers and objections, versions that can be compared                      |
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
  §H before the full release (EARS-1055). A project never has one.
- **The opening** and **the full release** — the two releases of this spec: #801 opens the section
  to the team, #775 ends direct limits (EARS-1046, 1055).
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
- **Vote** — the vote on a proposal: one, open from the day the author opens it until the
  proposal is over. A **version** is what it votes on, with frozen amounts; an amount changed
  inside the vote makes a new version (EARS-1016, 1022).
- **Term** — the days everybody is given to answer. The vote goes on after it (EARS-1017).
- **Time to reconsider** — the days an objector has after the author's first reply
  (EARS-1027).
- **Open proposal** — a proposal from the opening of its vote until it is
  **over**. A draft is not open. A proposal is over at the first of these:
  1. everything it votes on has passed or was set to zero (EARS-1022, 1025);
  2. its vote is cancelled (EARS-1021);
  3. the budget's last day has ended (EARS-1023).

  In an open proposal only the items that have neither passed nor been set to zero are open.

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
  up none. Days are Moscow calendar days.
- **EARS-1003.** The currency shall be that of the overall limit, which does not change
  once set (EARS-1054). The system shall refuse another one, and a budget WHILE no
  overall limit is in force. A cost expected in another currency is entered as its
  estimate in the budget's currency, with a note on the line.
- **EARS-1004.** The node, the period, the currency, the total and the lines shall be
  editable only WHILE the budget has nothing in force and no proposal is open. So after
  an initial proposal that was cancelled with nothing accepted, the author may correct all
  of them and put forward a **new initial proposal**, with its own voter list and term; the
  earlier ones stay in the history as they were voted. It starts from the previous
  proposal's total and lines, each with the last amount it had there; money given up during
  the vote stays «Не распределено», and everything can be edited (`agent-proposed`). Once
  anything is in force, changes go only through a change proposal (EARS-1036), and a
  different period is a different budget (`agent-proposed`).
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
     with «Не распределено» as its last, hatched segment; in a result where money left out and
     money of no article stand side by side, that segment is called «Без статьи» (EARS-1035). In a draft, dragging an
     edge moves money between the two neighbours. In a vote and in its result the
     edges are fixed and the colour shows the state of each article, with the sum of
     money in each state beside it;
  2. the **table** of all articles below it: the row controls in a draft, the named
     answers, the count and the state in a vote, when and why it passed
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

### B. The vote and its answers

- **EARS-1015.** The author shall open the vote on a proposal. The system
  shall refuse it, saying why, IF an initial proposal has money left in
  «Не распределено» or no line with an amount above zero, a line names an article
  archived since, the moves of a change proposal ask for more than their source now
  holds (a raise of the total in the same proposal counts as already there), a cut of
  the total exceeds what «Не распределено» holds after the moves, a move touches an
  article of another open proposal, fewer people may vote that day
  than EARS-1043 asks for, or the term is outside EARS-1017. For undistributed money it shall
  offer the two ways out: move it into «Резерв», or lower the total to the sum of the
  lines. A line of zero is left out of an initial proposal and is not voted on.
- **EARS-1016.** WHEN a vote opens, the system shall freeze what it votes on as the budget's next
  numbered version: the node, the period, the lines, and the article names as they read that day. A
  limit proposal has no lines and no period: its amount and reason are frozen as the next numbered
  version of the overall limit, with the currency and the first day WHERE it names them
  (EARS-1054). A frozen version is never edited; an amount changed inside the vote makes a new
  version, with the budget's next number, which differs from the previous version **of the same
  proposal** in that article alone (EARS-1022). Another proposal may have taken a number in between
  (EARS-1037). In the act of opening the system shall also take the voter list (EARS-1041).
- **EARS-1017.** A vote shall have a **term**, the time everybody is given to answer. It
  **closes nothing** (owner, 2026-12-21: the vote stays open until approval or
  cancellation): WHEN it is over, an item that has not passed stays open, and answers,
  objections and replies go on as before. The term ends with a Moscow calendar
  day: the voting term ahead by default (seven days), at least the shortest term ahead (two
  full days), at most the longest term ahead (60 days) and not after the period's last day. All
  three are settings (EARS-1047; the longest term by the owner's words of 2026-12-28). The longest
  term holds for every kind of proposal, so also for a limit proposal, which has no period: a silent
  voter can hold back an item with a majority until the term is over, and no longer. WHERE the
  voting term would end after the period's last day, that day is offered instead. The author
  chooses the term on opening. It is not moved afterwards: nobody loses a vote when it is
  over, so there is nothing to prolong (`agent-proposed`).
- **EARS-1018.** A voter shall answer each item with one of «Согласен», «Согласен,
  есть пожелание», «Возражаю» or «Воздерживаюсь». A wish needs a comment and counts as
  a yes. An objection needs a reason and shall be refused without one; the system does
  not judge the reason. In a change proposal the reason says which article it is
  about, if it is about one.
- **EARS-1019.** The board shall offer «Согласен со всем бюджетом» as one act,
  and the same with exceptions: an answer to named articles and a yes to all the
  rest. «Возражаю против бюджета целиком» shall record the same objection against
  every open item. All three concern only the items open at that moment: what has passed
  stays as it is (EARS-1029).
- **EARS-1020.** A voter may change any answer until the item passes (EARS-1029) or its proposal is
  over; the last one counts. Votes are named and visible to every member as soon as they are given,
  with their day. An item a voter has not answered is **silence**. Saving the same answer with the
  same text again records nothing, so a reply to an objection stands. After an objection was lifted
  it is no longer the voter's answer, so the same words again are a new objection (EARS-1027). An
  answer names the version it is given to: IF the amount was changed after the voter opened the
  page, THEN the answer shall be refused and the new amount shown (`agent-proposed`).
- **EARS-1021.** The author may **cancel** a vote at any time while something in it is open.
  What is in force stays in force. The open items are not accepted, their answers are kept in
  the history, and their money becomes «Не распределено» (EARS-1035). An initial proposal with
  nothing in force ends as «Отменено», and the author may correct the budget and put it forward
  again (EARS-1004); with something in force it ends as «Принято частично», and the articles
  left out may be put forward by change proposals, together or one by one (EARS-1036).
  Votes start again there. A cancelled change or limit proposal ends as «Отменено»: the amounts
  in force stay, and it may be put forward again.

  So that nobody can hold a budget by keeping a hopeless vote open, a `platform-admin` may
  cancel it too, once the voting term of the proposal's settings (EARS-1048) has run since the
  vote opened: at the end of the Moscow day that many days ahead. Neither a longer term chosen
  by the author nor a changed amount moves that
  day. The history names whoever cancelled (`agent-proposed`).

- **EARS-1022.** WHILE an article of an initial proposal is open, the author may change its
  amount inside the vote, with a reason. The whole clause is `agent-proposed`; its idea was
  shown to the owner on 2026-12-21.
  1. **Only this article is voted on anew.** Its answers, objections and replies stay in the
     history under the old amount and count no more. The other articles keep theirs. The board
     shows the earlier objections, by name, beside the new amount.
  2. **A new term** starts, as many days long as the one chosen on opening, but not shorter than
     the time to reconsider (EARS-1027), also WHERE that is more than the longest term, and it ends with the period's last day at the
     latest. So the author cannot shake off an objection by changing the amount a little: the
     objector gets at least as long to object again. IF fewer days are left in the period than the
     longer of the shortest term and the time to reconsider, THEN the change shall be refused.
     The term of the vote itself is not moved (EARS-1017). The board names above the vote a term that
     still runs for an open article, that of the vote first, and says so where it is the term of an
     article with a new amount (`agent-proposed`).
  3. **Going back to an earlier amount** is a change like any other: no earlier answer comes
     back.
  4. **The money** moves only between this article and «Не распределено». An increase may take
     what is there and is not held for another proposal (EARS-1037), never from an accepted
     article. The total stays.
  5. **Zero** takes the article out of this vote for good, without a new vote on it and however few
     days are left. It makes a new version like any other changed amount, with no term. The article
     is out at once, and free for a change proposal as soon as something is in force (EARS-1036,
     1037). IF it is the last open article and nothing is in force, THEN zero shall be refused and
     cancelling offered instead (EARS-1021). The board shall send zero only on a press of its own,
     begun on the act that names taking the article out, with the warning that this is for good
     already in view (`agent-proposed`).

  A change proposal and a limit proposal are one item, so a new amount there would drop every
  answer anyway. They are not edited: the author cancels and puts forward a new one, which the
  board offers filled with the old values.

- **EARS-1023.** An open vote shall have a way out in every case (`agent-proposed`):
  1. **Voters who left** stay on the list and in `N`, and the answers they gave count. The
     board marks whoever is no longer an active member. IF the yes votes and all active
     voters who have not said yes are together fewer than the votes needed, THEN the board
     shall say that the votes of the active voters alone are not enough, so the item passes only
     if somebody who left still votes yes (they may, while able to sign in), and that the way out
     is to cancel and open a new vote, which takes a new list.
  2. **An author who left or does not reply** is replaced by a `platform-admin` (EARS-1042).
     The new author replies, changes the amount or cancels.
  3. **The end of the period.** WHEN the budget's last day ends, every open proposal on it is over
     and what has not passed is not accepted. An item that passes at that very moment still counts.
     A time to reconsider that would end later does not prolong the vote, so the board shall warn
     on opening and on a changed amount (EARS-1022), without refusing, WHEN the term ends later
     than the time to reconsider before the end of the period: an objection made at the end of the
     term could then leave the item without a result.

### C. The pass rule

- **EARS-1025.** An item shall **pass**, that is be accepted, at the earliest moment WHEN all
  of these hold:
  1. the voters who say yes are **more than half of all voters on the list**;
  2. **every standing objection is answered** (EARS-1027);
  3. its term is over, **or** every voter on the list has answered the item and no objection
     stands.

  Until then it stays open; no item is ever refused by a count or by a term, only left out by a
  cancelled vote or by the end of the period (EARS-1021, 1023). With `N` voters, `⌊N ÷ 2⌋ + 1`
  yes votes are needed. One
  person has one vote, whatever the number of their roles (owner, 2026-12-15). WHEN the author
  has answered and the objector is still against, **the majority decides** (owner,
  2026-12-21). So an objection alone cannot hold an item; that this covers a change of an approved
  budget, its closing and the overall limit too is the lead's reading. Item 3 is
  `agent-proposed`; its idea was shown to the owner on 2026-12-21.

- **EARS-1026.** An abstention and silence shall both stay in `N` and be neither a
  yes nor an objection: they make a majority harder to reach and never block by
  themselves. An abstention is an answer in the sense of EARS-1025 item 3, silence is not.
  No separate quorum exists. Exactly half is not a majority, and
  nobody has a casting vote.
- **EARS-1027.** An objection **stands** until its voter gives another answer or lifts it with
  «Снимаю возражение», which counts as an abstention. A standing objection shall be
  **answered** WHEN both hold:
  1. the author has replied in writing to it as it is now worded;
  2. the objector's **time to reconsider** (a setting, EARS-1047: two days, that is 48 hours)
     is over. It runs from the author's first reply to that person on this item at this amount.

  The reply lifts nothing: the objector lifts the objection or leaves it. The rest of this
  clause is `agent-proposed`:
  - **Once per person and amount.** An objection that is reworded, or raised anew after it was
    lifted, needs a reply of its own but gives no new time to reconsider. If that time is
    already over, the reply answers it at once. So a person can delay an item by the time to
    reconsider once, and after that only for as long as the author is silent.
  - **A missing reply** always means that the word is the author's: the item does not pass,
    however much time has gone by. The author has no deadline.
  - **A reply** is never edited; a further one may be added and does not restart the time. The
    system judges neither the reason of an objection nor a reply, a one-word one included. What
    guards against an empty reply is that everybody sees it beside the objection, and that
    those who said yes may change their answer during that time.
  - Only the author replies and only the objector lifts. Nobody else, an administrator
    included, can mark an objection as answered.

- **EARS-1029.** WHEN an item passes, it shall be in force from that moment (EARS-1035) and
  closed: no answer, objection, reply or amount in it changes any more. Each article of an
  initial proposal passes at its own moment, and the others stay open. Whoever is about to do
  something that makes an item pass at once shall be told so and asked to confirm: the voter
  by an answer, the objector by «Снимаю возражение», the author by a reply. The check is made
  again when the act is recorded (`agent-proposed`).

  The number 1028, a separate stage for replies until 2026-12-21, is retired and not used again.

- **EARS-1031.** What has passed shall depend only on the voter list, the recorded votes,
  replies, amounts and times, the settings the proposal keeps (EARS-1048) and the Moscow clock:
  whoever opens the board sees what has passed by then, with nobody having to close anything,
  and the same facts always give the same answer. One read function shall compute it, and
  every reader of a limit, or
  of a voted budget's amounts or state, shall use that function: the board, the
  dashboard, the carving, the plan. For the overall limit it also takes the direct limit
  (EARS-1054). No stored result or limit exists for anything voted on. An amount in force can
  change by time alone, article by article. So one reading of a screen shall take one moment
  for all its figures, and no limit shall be kept for a later reading (`agent-proposed`).
  The board shall show for every item the yes votes, the number needed, the objections,
  the abstentions and the silent, and in words why it passed or what it waits for.

  WHEN an item passes by time, nobody performed it, so the edit audit has no entry for
  it and no person is named. The budget's history, which joins the audited acts and the
  computed results, shall show it as «Принято по сроку», with the articles and what ended: the
  term or the time to reconsider. An item that passes with somebody's vote, reply or lifted
  objection names that person and act, and says why it passed then (`agent-proposed`). Before
  the end of its term: «Принято досрочно: ответили все» and, where all had answered already, also
  what this act brought: «набралось большинство», «возражение заменили другим ответом» or
  «возражение снято». After it, «Принято после срока», with what had been missing: one of these
  three or «автор ответил на возражение».

**Worked examples.** One item each, a line of an initial
proposal unless said otherwise. `N` is the voter list, `Y` yes votes, `O` standing
objections, `A` abstentions, `S` silent, at the moment the last column speaks of. The vote
opens on day 0 with the default settings of EARS-1047, so the term is over at the end of day 7
and the time to reconsider is 48 hours. All figures are invented.

| #   | N   | Y   | O   | A   | S   | Needed | What happened                                                                  | Result                                                         |
| --- | --- | --- | --- | --- | --- | ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 1   | 7   | 5   | 0   | 1   | 1   | 4      | one never answers                                                              | passes at the end of day 7                                     |
| 2   | 7   | 5   | 0   | 2   | 0   | 4      | the last answer comes on day 3                                                 | passes on day 3 with that answer                               |
| 3   | 7   | 3   | 0   | 4   | 0   | 4      | everybody has answered                                                         | open: nobody is against, but 3 is not more than half of 7      |
| 4   | 7   | 4   | 0   | 3   | 0   | 4      | as 3, and on day 12 one abstention becomes a yes                               | passes on day 12 with that answer                              |
| 5   | 6   | 3   | 3   | 0   | 0   | 4      | every objection is answered                                                    | open: half is not a majority                                   |
| 6   | 7   | 5   | 1   | 0   | 1   | 4      | the author has not replied by day 20                                           | open: waits for the author                                     |
| 7   | 7   | 5   | 1   | 0   | 1   | 4      | reply on day 2, the objector stays against                                     | passes at the end of day 7: the majority decides               |
| 8   | 7   | 6   | 1   | 0   | 0   | 4      | reply on day 2, everybody has answered, the objection stands                   | passes at the end of day 7, not before                         |
| 9   | 7   | 6   | 0   | 1   | 0   | 4      | as 8, but the objection is lifted on day 5                                     | passes on day 5 with the lifting                               |
| 10  | 7   | 5   | 1   | 0   | 1   | 4      | first reply on day 9 at 10:00                                                  | passes on day 11 at 10:00                                      |
| 11  | 7   | 4   | 2   | 1   | 0   | 4      | two objectors; replies on day 3 and on day 6 at 12:00                          | passes on day 8 at 12:00, when the later time is over          |
| 12  | 7   | 5   | 1   | 0   | 1   | 4      | reply on day 6 at 10:00, reworded on day 7, second reply on day 8 at 09:00     | passes on day 8 at 10:00: the time runs from the first reply   |
| 13  | 7   | 5   | 1   | 0   | 1   | 4      | as 12, but the second reply comes on day 10                                    | passes on day 10 with that reply                               |
| 14  | 7   | 5   | 1   | 0   | 1   | 4      | reply on day 2, lifted on day 3, objected anew on day 6, second reply on day 9 | passes on day 9 with that reply: no second time to reconsider  |
| 15  | 7   | 3   | 1   | 2   | 1   | 4      | a yes becomes an objection on day 7, before the end of the term                | open: 3 yes votes; an answered objection does not add a fourth |
| 16  | 7   | 5   | 0   | 0   | 2   | 4      | the amount is changed on day 5 after five yes votes; then five yes votes again | passes at the end of day 12: the old votes do not count        |
| 17  | 2   | 1   | 0   | 0   | 1   | 2      | one of two voters is silent                                                    | open: of two voters both have to say yes                       |
| 18  | 7   | 5   | 1   | 0   | 1   | 4      | a change or limit proposal, reply on day 2, the objector stays against         | passes at the end of day 7: one person does not stop it        |

A whole budget: total 1,200,000, seven voters, four yes votes needed.

| Line            | Amount    | Share  | Y   | O   | What happened                                                  | Passes         | In force  |
| --------------- | --------- | ------ | --- | --- | -------------------------------------------------------------- | -------------- | --------- |
| Content         | 420,000   | 35.0 % | 6   | 0   | one silent                                                     | end of day 7   | 420,000   |
| Experts         | 300,000   | 25.0 % | 6   | 0   | one silent                                                     | end of day 7   | 300,000   |
| Platform        | 200,000   | 16.7 % | 3   | 2   | no majority; on day 9 lowered to 120,000, then 5 yes, 2 silent | end of day 16  | 120,000   |
| Promotion       | 120,000   | 10.0 % | 5   | 1   | reply on day 6 at 12:00, the objector stays against            | day 8 at 12:00 | 120,000   |
| Editing         | 60,000    | 5.0 %  | 6   | 0   | one silent                                                     | end of day 7   | 60,000    |
| Student support | 36,000    | 3.0 %  | 6   | 0   | one silent                                                     | end of day 7   | 36,000    |
| Services        | 24,000    | 2.0 %  | 6   | 0   | the seventh voter abstains on day 4                            | day 4          | 24,000    |
| Reserve         | 40,000    | 3.3 %  | 6   | 0   | one silent                                                     | end of day 7   | 40,000    |
| **Total**       | 1,200,000 | 100 %  |     |     |                                                                |                | 1,120,000 |

The limit is 24,000 from day 4, 880,000 from the end of day 7, 1,000,000 from day 8 at 12:00,
when 200,000 is still «На голосовании», and 1,120,000 from the end of day 16. The 80,000 the
author gave up is «Не распределено» from day 9, so the total
stays 1,200,000. The slider step of this budget is 10,000: one hundredth of the total
is 12,000.

### D. Coming into force, changes and versions

- **EARS-1035.** WHEN a line of an initial proposal passes, it
  shall be in force from that moment, without waiting for the others. The
  budget's **limit** shall be the sum of the amounts in force, so it grows article by article.
  The money of an open
  line shall be shown as «На голосовании», outside the limit, and
  never spread over other lines. Once the proposal is over, the money of a line that did not
  pass becomes
  «Не распределено», or the starting amount of its line if nothing is in force and a new
  initial proposal is begun (EARS-1004) (`agent-proposed`). The figures of the result show that
  money once, as «Не распределено», and say how much of it the articles left out make, so that
  it and the money in force add up to the total. Where that sum holds both the money of articles
  left out and money that belonged to no article, the ribbon and the treemap show the articles
  left out as areas of their own and call the rest «Без статьи», and the figure names both parts,
  so that two different sums never carry one name (`agent-proposed`). After a vote cancelled with nothing in force they
  show one sum instead, the last amounts of the articles that were on the vote as «Было на
  согласовании», the same sum the running vote showed, and name the total under it where
  money given up inside the vote makes it larger: all of it goes back to a new proposal
  (`agent-proposed`). The budget reads «Утверждён»
  when every line still in the proposal has passed, and «Утверждён
  частично» when some have.
- **EARS-1036.** The author of the budget, or any member who may vote on that budget that
  day (EARS-1041), may put forward a change proposal on a budget with something in
  force: one or several moves, each with its source and its destination, a change of the
  total, or the closing of the budget (EARS-1040), always with a reason. A line is added
  by moving money to it and taken out by moving all of its money away. The proposal is
  one item under the same rule (EARS-1025), so all its moves pass together or not at all, and
  its vote is open until it passes, is cancelled or the period ends
  (`agent-proposed`). A single article is re-agreed by one move between it and «Не
  распределено» or another article. Moves leave the total as it is; a move from or to
  «Не распределено» changes the limit (EARS-1035), which is the sum of the articles
  only. A change of the total itself shall be a separate, named part of the proposal: a
  raise adds money to «Не распределено» before the moves are applied, a cut takes it
  from there after them. That a vote may raise the total, as a separate part, is the
  owner's answer of 2026-12-15; the rest is `agent-proposed`. The board shall show every
  move, the amount of each line before, after and the difference, and the effect on the
  limit and on the total.
- **EARS-1037.** Until a change proposal is accepted, the last accepted amounts shall stay in
  force, and so they shall when it is cancelled or the period ends. An article may be in at most
  one open proposal, the open lines of the initial one included; a second shall be refused, naming
  the first. An article of the initial proposal is free for a change as soon as it has passed or,
  once something is in force, was set to zero (EARS-1022). Money that an open proposal takes from
  «Не распределено» shall be held for it and not be offered to another. WHEN the proposal is over,
  its articles and whatever it held shall be free at the same moment (`agent-proposed`).
- **EARS-1038.** An article set to zero by an accepted proposal shall stay in the
  history as «Исключена» and leave the limit. An article archived in the directory
  stays in every budget that has it and may be changed there, but shall not be
  added to a budget.
- **EARS-1039.** Every proposal, amount, vote, objection, reply and result shall be
  kept, and any two versions of a budget shall be comparable by article: before,
  after, difference, the moves between them, who voted how and what was objected and
  answered. A version is what was put to the vote at one time (EARS-1016), so articles of one
  version may come into force at different moments; the comparison shall say for each article
  whether and when it did (`agent-proposed`). Nothing is overwritten when a newer version comes
  into force.
- **EARS-1040.** WHILE a proposal is open and once anything is in force, the system
  shall refuse every direct change of a voted budget's amounts, total, limit, node,
  period or currency, **whatever the role of the session and however the address is
  reached** (owner, 2026-12-15: without the team's approval a change stays a draft). The
  author's new amount for an open article (EARS-1022) is part of the vote and puts nothing into
  force. A budget closes in one of three ways:
  1. after the last day of its period, by itself, whatever is still open (EARS-1023);
  2. earlier, WHILE it has nothing in force and no proposal is open: by its author or a
     `platform-admin`, without a vote, with a reason. Its days are free at once
     (EARS-1002);
  3. earlier, once something is in force: by a change proposal that has no moves, only
     the closing and its reason. It concerns every article, so it and any other proposal
     cannot be open together. The Moscow day on which it passes, if still inside the period,
     becomes the budget's last day; one that passes at the end of its term belongs to the
     day that ends there.

  A closed budget is «Закрыт»: it is read, not changed, and no new vote opens
  (`agent-proposed`).

### E. Who may do what

- **EARS-1041.** Voters shall come from participation roles (owner, 2026-12-15), and so
  never from a list typed in for a budget (`agent-proposed`, inferred from it). WHEN the
  vote on a proposal opens, the system shall ask spec 748 (EARS-1130) who may
  vote on that Moscow day, on the budget's project or for BBM as a whole, and keep the
  answer as the proposal's voter list, with the roles each person held and where. Each
  person is on it once, however many roles they hold. The list is then fixed for as long as
  the proposal is open, a changed amount included: no later change of a role, and no
  deactivation of a member,
  shall alter it, its `N` or a vote. Nobody shall add or remove a voter,
  `platform-admin` included. A list that no longer fits is replaced by cancelling the
  vote (EARS-1021) and opening a new one. That the list is taken
  on this day and then fixed is `agent-proposed`.
- **EARS-1042.** Creating a budget (node, period, author) shall require
  `finance-approve` or `platform-admin`. The author may be any member, a contractor
  included, because a draft decides nothing; only the author edits the draft, opens the vote,
  changes an open amount and replies to objections. Drawing a budget up gives no vote by
  itself: an author of the budget votes only with a voting role on the project, and then
  like anyone else. A change proposal has its own author (EARS-1036). `platform-admin`
  may appoint another author of a budget, and of a change or limit proposal from among
  those who could put one forward. Together with cancelling a vote that has had its time
  (EARS-1021)
  and closing a budget with nothing in force (EARS-1040) that is all an administrator
  may do to a budget: none of it changes a vote or an amount in force
  (`agent-proposed`).
- **EARS-1043.** A vote shall be accepted only from a member on the proposal's voter
  list, for themselves; the server shall refuse everyone else with a readable message,
  `finance-approve` and `platform-admin` included. Before a vote opens, the board shall
  show who would vote today, with their roles, how many yes votes that takes, and that
  the list is fixed on opening. IF fewer people may vote than the smallest number of voters
  (a setting, EARS-1047: two, and never below two), THEN the vote shall
  not open, and the board shall say so and name who assigns roles. An open vote is not
  checked again. WHILE a budget in force has fewer voters left than that, its
  amounts and limit stay as they are unless a proposal already open is accepted, and no new
  proposal can change it or close it early; the way out is an administrator recording voting
  roles for more people (spec 748) or, WHERE the setting is above two, lowering it. Neither
  takes a vote. The owner wants a change approved by the team, and a single voter would
  approve alone; the number two was shown to him before the go of 2026-12-15.
- **EARS-1044.** Every signed-in member may read every budget, draft, vote and
  objection (decision 32 on #115). A draft is labelled as such wherever it shows.
  A session without `platform-user` is refused as on every finance screen.
- **EARS-1045.** The finance section shall list the overall limit and the budgets, with
  their state and open proposals, and say of each open vote how long it has been open
  (`agent-proposed`, like the details below).
  - **Whose word an open item waits for.** The board, for every open
    item, and the list, in short, shall name all that is still missing: the author, for each
    objection without a reply;
    the objector, until the time to reconsider is over; the term, until its day; and, while
    there is no majority, how many yes votes are missing and who has not answered. Once the
    term is over without a majority the board shall also tell the author the three ways on: wait
    for more votes, change the amount, or cancel; in a change or limit proposal, wait or
    cancel.
  - **What waits for me** stands first. For a voter: an open item they have not answered, a
    changed amount included, and an objection of theirs that got a reply, with the time left.
    For a voter who said yes: an objection raised since. For an author: an objection without a
    reply, and an item whose term is over without a majority. For a `platform-admin`: an open
    vote whose author is no longer an active member.
  - **«Сумма»** of a budget in the list is its full sum, the same in every state. What of it
    is in force, on the vote and in «Не распределено» stands beside it, each under its name.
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
  - **Text.** From the opening exactly the text of «The rules from the opening to the full
    release», and from the full release exactly that of «The rules on the page». The times and the smallest number of
    voters in it shall be the settings in force when the page is opened (EARS-1047), never a second
    copy, and the words around a number shall agree with it as «Numbers and their words» says. The two examples, with five and with six
    voters, are fixed too; the votes they need come from the function the vote itself uses. They
    explain the arithmetic and stay as they are also WHERE the smallest number of voters is set
    above five or six and a vote of that size could not open (`agent-proposed`).
  - **When.** It comes with the opening and not before, so that the page never states a rule that
    is not in force and promises nothing that does not work. A rule and its sentence change
    together: every later release changes its own sentences, here and on the page, in the PR that
    changes the rule. No screen
    edits the text; only its numbers follow the settings. It speaks of projects only; a
    sentence about parts of a project is added together with their budgets (EARS-1001).
- **EARS-1047.** The finance module shall keep the numbers of the vote as **settings** (owner,
  2026-12-15: the numeric values are configurable). Each is a whole number:

  | Setting, as the form names it           | Default | Allowed  | Used in   |
  | --------------------------------------- | ------- | -------- | --------- |
  | «Срок голосования по умолчанию, дней»   | 7       | 2 to 180 | EARS-1017 |
  | «Самый короткий срок голосования, дней» | 2       | 2 to 30  | EARS-1017 |
  | «Самый длинный срок голосования, дней»  | 60      | 2 to 180 | EARS-1017 |
  | «Время подумать над ответом, дней»      | 2       | 1 to 30  | EARS-1027 |
  | «Наименьшее число голосующих»           | 2       | 2 to 20  | EARS-1043 |

  The three terms shall keep their order: the shortest is at most the default one, and the default
  one at most the longest. The shortest term is never below two days (owner, 2026-12-22), and the
  longest is a setting by the owner's words of 2026-12-28. The rest of this clause is
  `agent-proposed`, the name and the range of the longest term included. The 180 days, half a year,
  only guard against a slip of the pen: how long a silent voter may hold back an item is what the
  longest term itself decides. The time to reconsider is not bound by it (EARS-1022).
  1. **Where and who.** One form, «Настройки согласования», in the finance section of the
     portal's administration (`/p/admin/finance/approval-settings`). Only a `platform-admin`
     sees, opens and saves it; the server shall refuse every other session, `finance-entry`
     and `finance-approve` included. Beside each field stand its default and its range, and
     under the form who changed the settings last and when. Every member reads the values in
     force in the rules text.
  2. **What is refused.** A value outside its range, a fraction and an empty field: the form
     names the field. A default term below the shortest or above the longest one, and so also a
     shortest term above the longest: the form names the two fields that disagree. Nothing is saved
     and no other field is adjusted.
     The smallest number of voters shall never be below two, however the address is reached,
     because a single voter would approve alone. IF somebody else saved the settings after
     the form was opened, THEN the save shall be refused as in EARS-1011.
  3. **What is warned about.** WHEN the new smallest number of voters is more than may vote
     today for BBM as a whole or for a project with a budget in force, the form shall name
     them before saving and say that no new vote can open there. It does not refuse.
  4. **History.** Every change is in the edit audit with who, when, the old value and the new
     one (spec 201). The settings are never deleted. A change needs no vote.

- **EARS-1048.** A change of the settings shall apply only to proposals whose vote
  opens after it. WHEN a vote opens, the system shall in the same act copy the five
  values in force onto the proposal, and every rule shall use that copy for this proposal,
  the new term of a changed amount included. So no change of the settings ever moves a
  term, a result or an amount in force. The board of a draft shall show the values in
  force; that of an open or finished proposal shall show its own, marked as earlier ones
  WHERE they differ from today's (`agent-proposed`).

#### The rules on the page

The numbers are shown here with the default settings (EARS-1047). This is the text for one open
vote, rewritten after the owner's words of 2026-12-21. He was shown the whole of it on 2026-12-22,
with one full day as the shortest term, and gave the go with two. «Не больше 60 дней» under «Срок»
was added after that go; on 2026-12-28 he made it a setting (EARS-1047). The sentence on a new
amount of zero was proposed to him and accepted on 2026-12-28. The text stands on the page from the
full release (#775); until then the page shows the text after it.

> **Правила согласования бюджета и лимита**
>
> **Черновик.** Подготовить бюджет или изменение может один человек, но утверждает команда
> голосованием. До этого действуют прежние суммы. Так же меняется и общий лимит BBM. Утвердить
> в одиночку не может никто, в том числе администратор и тот, кто утверждает заявки на оплату.
>
> **Кто предлагает.** Новый бюджет выносит на голосование его автор. Изменение бюджета может
> предложить автор бюджета или любой, кто за этот бюджет голосует. Изменение общего лимита —
> любой, кто голосует за BBM в целом, или тот, кто утверждает заявки на оплату. Если в бюджете
> уже есть утверждённые статьи, закрыть его до конца периода тоже можно только голосованием.
>
> **Кто голосует.** За бюджет проекта голосуют его инвесторы, авторы и соавторы. За общий лимит
> и бюджет BBM в целом — все, кто инвестор, автор или соавтор хотя бы в одном проекте.
> Исполнитель голосует, только если у него есть и одна из этих ролей. У каждого один голос,
> сколько бы ролей у него ни было. Список голосующих составляется в день начала голосования и
> потом не меняется. Если голосовать могут меньше 2 человек, голосование не начинается.
>
> **Как голосуют.** Новый бюджет можно поддержать целиком или по статьям: каждая статья
> утверждается отдельно. Изменение бюджета или общего лимита принимают целиком. Ответы с именами
> видны всем участникам портала. Пока статья не утверждена, свой ответ можно поменять.
>
> **Когда статья утверждена.** Когда выполнены все три условия:
>
> 1. «За» больше половины всех голосующих. Если голосующих 5, нужны 3 голоса, если 6 — нужны 4.
>    «Согласен, есть пожелание» — это голос «за». Кто воздержался или не ответил, тоже входит в
>    число голосующих.
> 2. Автор предложения ответил на каждое возражение, и время подумать над ответом прошло. Если
>    возражение сняли, ждать не нужно.
> 3. Срок голосования прошёл. Ждать его не нужно, если ответили все и возражений не осталось.
>
> Утверждённая статья действует сразу и не ждёт остальных. Если период бюджета ещё не начался,
> она действует с его первого дня. Для изменения бюджета и общего лимита условия те же.
>
> **Возражения.** Если вы возражаете, назовите причину. Автор предложения должен ответить письменно.
> После первого ответа у вас есть 2 дня, чтобы подумать: возражение можно снять или оставить.
> Если вы его оставили, решает большинство: само возражение статью больше не останавливает. На
> ваше новое возражение к той же сумме автор тоже должен ответить, но ещё раз время подумать не
> даётся. Пока автор не ответил, статья не утверждается. Если он не отвечает, администратор может
> назначить другого автора.
>
> **Срок.** На голосование обычно даётся 7 дней. Автор предложения может назначить другой срок,
> но не меньше 2 полных дней, не больше 60 дней и не позже конца периода бюджета. Срок нужен,
> чтобы все успели ответить. Когда он прошёл, голосование не закрывается: оно идёт, пока статья
> не утверждена или голосование не отменено. Срок заканчивается в конце дня по московскому
> времени.
>
> **Если меняют сумму.** Автор бюджета может изменить сумму статьи, которая ещё не утверждена, и
> должен объяснить почему. За эту статью голосуют заново, и срок начинается снова. Если
> новая сумма — ноль, статья уходит из бюджета без голосования. Остальных статей это не касается.
>
> **Отмена.** Автор предложения может отменить голосование в любой момент, пока оно идёт.
> Администратор тоже может, но не раньше чем пройдёт обычный срок голосования. Утверждённые
> статьи продолжают действовать, остальные не приняты, и их можно предложить снова. Когда
> заканчивается период бюджета, голосование по нему тоже заканчивается.
>
> **Настройки.** Сроки и наименьшее число голосующих может изменить администратор портала. На
> голосования, которые уже идут, это не влияет.

#### The rules from the opening to the full release

The text of #801: the text above without what does not work yet. The owner read it on the live stand
and accepted it on 2026-12-28 («принято»), together with the sentence on a new amount of zero,
which was added to both texts. «Автор предложения» reads «Автор
бюджета» here, because by then a budget is the only thing put to the vote and its author is who
replies.

> **Правила согласования бюджета**
>
> **Черновик.** Подготовить бюджет может один человек, но утверждает команда голосованием.
> Утвердить в одиночку не может никто, в том числе администратор и тот, кто утверждает заявки на
> оплату.
>
> **Кто предлагает.** Новый бюджет выносит на голосование его автор.
>
> **Что пока нельзя.** Изменить утверждённую сумму пока нельзя, даже голосованием. Закрыть бюджет
> до конца его периода тоже пока нельзя.
>
> **Общий лимит BBM.** Он пока меняется без голосования. Задать, изменить или закрыть его может
> только тот, кто утверждает заявки на оплату.
>
> **Кто голосует.** За бюджет проекта голосуют его инвесторы, авторы и соавторы. За бюджет BBM в
> целом — все, кто инвестор, автор или соавтор хотя бы в одном проекте. Исполнитель голосует,
> только если у него есть и одна из этих ролей. У каждого один голос, сколько бы ролей у него ни
> было. Список голосующих составляется в день начала голосования и потом не меняется. Если
> голосовать могут меньше 2 человек, голосование не начинается.
>
> **Как голосуют.** Новый бюджет можно поддержать целиком или по статьям: каждая статья
> утверждается отдельно. Ответы с именами видны всем участникам портала. Пока статья не
> утверждена, свой ответ можно поменять.
>
> **Когда статья утверждена.** Когда выполнены все три условия:
>
> 1. «За» больше половины всех голосующих. Если голосующих 5, нужны 3 голоса, если 6 — нужны 4.
>    «Согласен, есть пожелание» — это голос «за». Кто воздержался или не ответил, тоже входит в
>    число голосующих.
> 2. Автор бюджета ответил на каждое возражение, и время подумать над ответом прошло. Если
>    возражение сняли, ждать не нужно.
> 3. Срок голосования прошёл. Ждать его не нужно, если ответили все и возражений не осталось.
>
> Утверждённая статья действует сразу и не ждёт остальных. Если период бюджета ещё не начался,
> она действует с его первого дня.
>
> **Возражения.** Если вы возражаете, назовите причину. Автор бюджета должен ответить письменно.
> После первого ответа у вас есть 2 дня, чтобы подумать: возражение можно снять или оставить.
> Если вы его оставили, решает большинство: само возражение статью больше не останавливает. На
> ваше новое возражение к той же сумме автор тоже должен ответить, но ещё раз время подумать не
> даётся. Пока автор не ответил, статья не утверждается. Если он не отвечает, администратор может
> назначить другого автора.
>
> **Срок.** На голосование обычно даётся 7 дней. Автор бюджета может назначить другой срок, но не
> меньше 2 полных дней, не больше 60 дней и не позже конца периода бюджета. Срок нужен, чтобы все
> успели ответить. Когда он прошёл, голосование не закрывается: оно идёт, пока статья не
> утверждена или голосование не отменено. Срок заканчивается в конце дня по московскому времени.
>
> **Если меняют сумму.** Автор бюджета может изменить сумму статьи, которая ещё не утверждена, и
> должен объяснить почему. За эту статью голосуют заново, и срок начинается снова. Если
> новая сумма — ноль, статья уходит из бюджета без голосования. Остальных статей это не касается.
>
> **Отмена.** Автор бюджета может отменить голосование в любой момент, пока оно идёт.
> Администратор тоже может, но не раньше чем пройдёт обычный срок голосования. Утверждённые
> статьи продолжают действовать, остальные не приняты. Если не утверждена ни одна статья, автор
> может исправить бюджет и вынести его на голосование снова. Если хотя бы одна уже утверждена,
> предложить остальные снова пока нельзя. Когда заканчивается период бюджета, голосование по нему
> тоже заканчивается.
>
> **Настройки.** Сроки и наименьшее число голосующих может изменить администратор портала. На
> голосования, которые уже идут, это не влияет.

Each later release changes its sentences together with the rule:

| Sentences                                                                                                                                                              | Change with                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| «Что пока нельзя»; under «Отмена», that the articles left out cannot be proposed again; what the text above says of a change of a budget, «Автор предложения» included | #772, changing and closing by vote      |
| «Общий лимит BBM» and everything the text above says about voting on the limit                                                                                         | #775, the full release: that text whole |

#### Numbers and their words

`n` is the number shown. "Ends in 1" never includes a number ending in 11, and "ends in 2 to 4" never
one ending in 12 to 14, so 111 to 114 are not there either: those belong to the last column.

| In the text                                   | `n` ends in 1           | `n` ends in 2 to 4 | any other `n`      |
| --------------------------------------------- | ----------------------- | ------------------ | ------------------ |
| the smallest number of voters, after «меньше» | not reached: at most 20 | «меньше 2 человек» | «меньше 5 человек» |
| the voting term, the time to reconsider       | «1 день»                | «2 дня»            | «7 дней»           |
| the shortest term, after «не меньше»          | «21 полного дня»        | «2 полных дней»    | «5 полных дней»    |
| the longest term, after «не больше»           | «21 дня»                | «22 дней»          | «60 дней»          |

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
  else none. It is the amount in force at the moment of the reading, so while a vote is open it may
  grow article by article (EARS-1031, 1035). Only a budget with
  something in force counts here, and one closed before its first day never begins.
  «Spent» of a voted budget is counted from its first to its last day (`agent-proposed`).
- **EARS-1052.** The overall limit shall change only as EARS-1054 says. A period budget of
  BBM as a whole is a plan inside it and never replaces it. In the carving of spec 338
  EARS-351 a project budget shall count, against what it is carved from (EARS-1001), with its
  limit, as it stands at that moment, from the moment it has one until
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
     first day, which is not later than the day its vote opens; that limit is called «Общий
     лимит BBM».
  2. **Who drafts it.** Any member who may vote for BBM as a whole that day, or who holds
     `finance-approve`. The draft is shown as a draft and changes no figure anywhere.
  3. **The vote.** It is one item under the same rule as everything else (sections B, C and E), so
     an objection alone cannot stop it, and it is open until it passes or is cancelled. One limit
     proposal may be open at a time; opening a second shall be refused, naming the first and the
     day from which an administrator may cancel it (EARS-1021).
  4. **Coming into force.** WHEN it is accepted, its amount applies from that moment, and
     spending is still counted from the same first day. Until then, and if it
     is cancelled, the limit in force stays.
  5. **The budgets inside.** No budget changes with it. Before opening and during the vote
     the board shall show the limit in force, the proposed one and the difference, what is
     spent and promised (EARS-1012), and what the projects hold (EARS-1052). It shall
     warn, without refusing, WHEN the new amount is below any of these. Nor does an accepted project
     budget ever raise the overall limit: it may exceed the uncarved rest, and the excess
     is shown (EARS-1012).
  6. **No closing.** The overall limit is changed, never closed, so that every budget has
     one above it.
- **EARS-1055.** From the full release (#775) no limit shall be set, changed or closed
  directly, on the root or on a project, **whatever the role of the session and however
  the address is reached**: the three addresses of spec 584 §H shall refuse and say that a
  limit changes by vote. The full release shall change no figure: the overall limit in force
  that day stays, without a vote to confirm it, and its history calls it «Установлен до
  голосования». On the dashboard «Задать бюджет», «Изменить лимит» and «Закрыть бюджет»
  shall give way to one control, «Предложить изменение лимита», or «Предложить лимит»
  WHERE there is none, shown to those who may draft it and opening a draft filled with the
  limit in force.

  **From the opening to the full release** the section is open and the overall limit keeps its form
  (the owner's decision of 2026-12-24 to open early; the details are `agent-proposed`):
  1. The form works on the overall limit as before the opening, without a vote: a session with
     `finance-approve` sets, changes and closes it, and no other, `platform-admin` included. If it
     closed with the opening, nobody could change that limit until #774.
  2. A project has no direct limit then either. The address that sets a limit refuses every node
     but the root (spec 338 EARS-338), and those that change and close one take no project and refuse
     a voted budget (EARS-1040).
  3. Until #772 no budget is closed before its period ends, and one with something in force is not
     changed either, by vote or without one. The articles a cancelled vote left out wait for #772
     too: starting over needs nothing in force (EARS-1004), and another budget cannot take the
     same days (EARS-1002). With nothing in force the author starts over; closing without a vote
     (EARS-1040 item 2) comes with #772. An ended vote with something in force therefore leaves
     its author nothing to do, and the board does not offer to appoint another one (EARS-1042).

  **The cold start.** The section opens without waiting for the roles (owner, 2026-12-30):
  until two people may vote, members draw budgets up and no vote opens, and the board says why
  (EARS-1043). The full release (#775), which ends the direct change of the overall limit, shall wait
  until at least two people may vote for BBM as a whole. IF after the full release fewer may vote than EARS-1043 asks for, THEN
  the limit in force stays unless a proposal already open is accepted, and no role may set
  another; an administrator records roles without any vote (spec 748), so a vote is always
  possible again (`agent-proposed`).

**What #747 cannot show alone.** Its slices (#765 to #775, #788 to #790, #801) build the function of
EARS-1031 and the board. The rest of these clauses comes with other issues:

| Clause                                           | Built by | Waits for                                                                                  |
| ------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------ |
| 1001, the budget of a part of a project          | #706     | #766 and #705 (the parts); until then a budget is for a project or for BBM as a whole      |
| 1008, refusing a group of articles               | #738     | the groups of articles: until then the directory holds none, so there is nothing to refuse |
| 1014, groups and their sums                      | #738     | the groups of articles; until then colours by article and no group sums                    |
| 1050, the plan on the plan-against-actual screen | #740     | #788                                                                                       |
| 1051, the project's limit on the dashboard       | #706     | #772 (the voted budgets) and #705 (the tree its selector lists)                            |
| 1052, the carving                                | #706     | #772 and #705                                                                              |
| 1012, the warning about the uncarved rest        | #767     | nothing; until #706 the rest is the overall limit less the voted limits                    |

Today the code accepts a limit on BBM as a whole only. #705 and #706
build no direct limit on any other node, so none is ever there to replace, and #706 waits
for #772: before the first voted budget no project has a limit for its selector to show.
#740 neither enters nor edits article totals and keeps the spread by month. The bodies of
#705, #706 and #740 were brought in line on 2026-12-15.

## States

- **Budget:** «Черновик» → «На согласовании» → «Утверждён частично» → «Утверждён»
  → «Закрыт». It is «На согласовании» while a vote is open and nothing is in force, and
  «Черновик» again after a vote cancelled with nothing in force; from «Черновик» it may be
  closed without a vote (EARS-1040). «Утверждён частично» begins with the first article that
  passes and becomes «Утверждён» once every article still in the proposal has passed; if all
  pass at one moment, «Утверждён» comes at once. After a cancelled vote it stays «Утверждён
  частично». A change proposal never moves the
  state, except by closing.
- **Proposal:** «Черновик» → «Идёт голосование» → «Принято» / «Принято частично» /
  «Отменено» / «Не принято». An initial proposal ends as «Принято частично» when it was
  cancelled, or the period ended, with something in force. «Не принято» is only for a proposal
  that the end of the period found with nothing passed. A change proposal ends as «Принято»,
  «Отменено» or «Не принято», a limit proposal as «Принято» or «Отменено».
  Ending a vote early has one word everywhere, «отменить», as in the rules on the page
  («отозвать» until #789; a change of wording alone, `agent-proposed`).
- **Overall limit:** no states of its own: the amount in force and, beside it,
  «Изменение на согласовании» while a limit proposal is open.
- **Article, while open:** «Есть возражение» when a standing objection has no reply;
  else «Автор ответил» while the time to reconsider of a standing objection runs;
  else «Нет большинства» or, when only the term is still awaited, «Большинство есть». The count
  of votes and the standing objections stand beside it in
  every case.
- **Article, otherwise:** «Согласована», «Не согласована» (left out by a cancelled vote or the
  end of the period), «Снята с голосования» (set to zero inside the vote), «Изменение на
  согласовании» (the amount in force beside it), «Исключена».

## Edge cases

| Case                                                                                                                            | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Clause           |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| the term is over without a majority                                                                                             | the vote goes on; the board says how many yes votes are missing and whose answers; the author waits, changes the amount or cancels                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1017, 1045       |
| the term is over and an objection has no reply                                                                                  | the item waits for the author, however long; an administrator may appoint another one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 1023, 1027       |
| a vote is cancelled with nothing in force                                                                                       | a new initial proposal from the previous lines, all editable, or closing without a vote                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1004, 1021, 1040 |
| a vote is cancelled with some articles in force                                                                                 | they stay; the others are not accepted, their money is «Не распределено», and they may come back by a change proposal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 1021, 1036       |
| the same between the opening and #772                                                                                           | they stay; the others are not accepted and cannot be put forward again until #772; the rules on the page say so                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 1046, 1055       |
| after a vote cancelled with nothing in force the budget is no longer wanted, between the opening and #772                       | it cannot be closed yet and keeps its days; the author corrects it and starts over; the rules on the page say that it cannot be closed yet (`agent-proposed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1002, 1004, 1055 |
| between the opening and #775 the form changes the currency of the overall limit, or closes it, while voted budgets exist        | the budgets, their votes and their amounts stay. Without a limit no budget can be created, nor the name and period of a draft saved. After a change of currency new budgets take the new one. A draft in the old one, also of a budget started over after a cancelled vote, keeps it: its amounts can be saved, its name and period cannot, and the board offers no way to change its currency. The comparison of a budget with the rest of the limit is then wrong for the budgets in the old currency, because it does not look at currencies. #775 ends it: neither can be done after it (`agent-proposed`) | 1003, 1012, 1055 |
| a vote was opened with a wrong period                                                                                           | cancelled, corrected and put forward anew while nothing is in force; afterwards the period stays                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1004, 1021       |
| the author keeps a hopeless vote open                                                                                           | its articles and held money are blocked for others, so an administrator may cancel it once the usual term has run since it opened                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 1021, 1037       |
| the author sets the last open article to zero                                                                                   | allowed when something is in force, and the proposal is over; refused when nothing is, cancelling is offered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1022             |
| a change proposal is cancelled                                                                                                  | over; its articles and held money are free; it may be proposed again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1036, 1037       |
| the objector is still against after the reply                                                                                   | the objection stands and is counted; after the time to reconsider the majority decides                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 1025, 1027       |
| an article passes by time and nobody opens the portal                                                                           | the amount is in force for every reader; the history says «Принято по сроку»                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1031             |
| a budget is approved before its period begins                                                                                   | it becomes the project's limit on its first day; until then the limit of the budget before it, or none                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 1051             |
| a voted budget has closed and no other follows                                                                                  | its limit stays on the dashboard until the next voted budget begins                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1051             |
| a budget in force is closed before its period begins                                                                            | it never begins: it takes up no day and never becomes the project's limit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1040, 1051       |
| the objector rewords the objection again and again                                                                              | each wording needs a reply, none gives new time; after the first two days a reply answers it at once                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1027             |
| the objector lifts the objection and later objects again                                                                        | needs a new reply, no new time to reconsider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1027             |
| an objection arrives in the last minute of the term                                                                             | the item waits for the reply and then for the time to reconsider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1025, 1027       |
| the author never replies                                                                                                        | the item does not pass, however many said yes; an administrator may appoint another author                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1023, 1025       |
| the author replies on the last day of the term                                                                                  | the objector still has the whole time to reconsider, two days by default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 1027             |
| the author replies with one word                                                                                                | it counts as a reply; everybody sees it, and those who said yes may change their answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1027             |
| an objection comes so late that the time to reconsider ends after the period                                                    | the item is not accepted; the board warns of this on opening and on a changed amount                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1023, 1027       |
| somebody cancels and puts the same proposal forward again and again, to keep its articles, its money or the overall limit taken | an administrator appoints another author, who cancels it and may put forward their own at once                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 1021, 1042       |
| the author changes the amount a little to get rid of an objection                                                               | all votes on it are gone too, the earlier objections stay in view and a whole new term runs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 1022             |
| the author sets an open article to zero and it is wanted after all                                                              | it does not come back into this vote; once something is in force it may be put forward by a change proposal                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 1022, 1037       |
| the author changes the amount and then changes it back                                                                          | two changes: no earlier answer comes back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1022             |
| a voter answers while the author changes the amount                                                                             | the answer to the old amount is refused and the new amount shown                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1020             |
| the objector leaves the team                                                                                                    | the reply answers the objection once the time to reconsider is over                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1027, 1041       |
| the author of a budget or of a change leaves the team                                                                           | an administrator appoints another author                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 1042             |
| a voter leaves or loses the role during a vote                                                                                  | stays on the list and in `N`, a vote already given counts, and may still vote while able to sign in; the next proposal takes a new list                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1023, 1041       |
| so many voters leave that the active ones alone cannot make a majority                                                          | the board says so; the item passes only if somebody who left still votes; the way out is to cancel and open a new vote with a new list                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 1023             |
| one of only two voters leaves the team during a vote                                                                            | the list stays at two, so an item passes only if that person had already said yes or still does; a new vote opens only once a second person has a voting role                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1023, 1041, 1043 |
| a holder joins during a vote                                                                                                    | votes from the next proposal, also when the amount is changed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1041             |
| a role turns out to be recorded wrongly                                                                                         | corrected under spec 748; the author may cancel and open a new vote                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1021, 1041       |
| the settings are changed while a proposal is open                                                                               | nothing changes for it, a changed amount included; the next proposal takes the new values                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1048             |
| the longest term is set below the voting term by default                                                                        | refused, naming both fields; the default term is not lowered by itself                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 1047             |
| the time to reconsider is set above the longest term                                                                            | allowed; a new amount then gets a term as long as the time to reconsider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 1022, 1047       |
| the shortest term is set above the voting term by default                                                                       | refused, naming both fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 1047             |
| the smallest number of voters is set to one, also by calling the address directly                                               | refused                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 1047             |
| the smallest number of voters is set above the number who may vote                                                              | a warning naming where; allowed; no new vote opens there until roles are recorded or the setting is lowered; amounts in force stay                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1043, 1047       |
| fewer days are left in the period than the shortest term                                                                        | the vote does not open; with nothing in force the period can be corrected, otherwise the amounts stay to the last day                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 1004, 1015, 1017 |
| too few days are left in the period to change an amount                                                                         | refused; the article can still pass as it is or be set to zero                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 1022             |
| the author chooses a term longer than the longest one, also for a limit proposal                                                | the vote does not open; the refusal names the longest term                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1015, 1017       |
| the voting term by default would end after the period                                                                           | the period's last day is offered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1017             |
| two administrators change the settings at once                                                                                  | the second save is refused and keeps what was typed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1047             |
| fewer people may vote than the smallest number                                                                                  | the vote does not open; the board says where roles are assigned                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 1015, 1043       |
| only two people may vote                                                                                                        | both have to say yes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1025, 1043       |
| a project with a budget in force is left with one voter                                                                         | the amounts and the limit stay unless a proposal already open is accepted; no new change and no early closing until an administrator gives one more person a voting role; the budget still closes after its last day                                                                                                                                                                                                                                                                                                                                                                                           | 1040, 1043       |
| a person is both a co-author and a contractor                                                                                   | on the list once, one vote                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1041             |
| a budget of BBM as a whole                                                                                                      | everyone with a voting role on at least one project votes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1041             |
| a finance role wants to raise the overall limit at once                                                                         | a draft, then a vote; the old limit applies until it passes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 1054, 1055       |
| a limit proposal is cancelled                                                                                                   | the limit in force stays; a new one may be proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1054             |
| somebody else's limit proposal finds no majority                                                                                | it blocks a second one; its author cancels it, or an administrator once the usual term has run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 1021, 1054       |
| the overall limit is lowered below what is spent, promised or held by projects                                                  | a warning with the excess; allowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1054             |
| somebody tries to set a limit on a project between the opening and the full release                                             | refused, by the address too; the form of the overall limit works as before                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1055             |
| the full release comes while a limit is in force                                                                                | it stays, with no vote to confirm it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1055             |
| fewer voters than the smallest number are left for BBM as a whole                                                               | the overall limit stays unless a proposal already open is accepted, and no new vote on it opens until an administrator records roles                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 1043, 1055       |
| a project has no voted budget that has begun                                                                                    | it has no limit; its spending counts against the overall one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1051             |
| the period began before the budget was approved                                                                                 | allowed; spent money counts from the first day                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 1051             |
| a budget is created for a period that is already over                                                                           | refused: it would be closed from the start (`agent-proposed`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1001, 1040       |
| the period ends while a vote is open                                                                                            | the vote is over: what has passed by that moment stays, the rest is not accepted; the budget closes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1023, 1040       |
| an article is renamed or merged in the directory                                                                                | the version keeps the name it was voted under; the line follows the article                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 1016             |
| a move asks for more than its source holds                                                                                      | refused, with what is missing and an offer to take what is there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1007             |
| the total is lowered below what is distributed                                                                                  | refused, saying how much to return to «Не распределено» first                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1005             |
| a change cuts the total by more than is undistributed                                                                           | opening is refused, saying what is missing after the moves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 1015             |
| two open changes need the same undistributed money                                                                              | the first holds it; the second sees only the rest                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | 1037             |
| an article is archived between the draft and the vote                                                                           | opening is refused, naming it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | 1015             |
| a draft is saved with an archived article, also when the draft already had it                                                   | refused on every save, naming the article; the line is taken out or the article is brought back in the directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1008             |
| spending lands on an article the budget does not have                                                                           | shown against a plan of zero                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 1050             |
| the new amount is below what is spent and promised                                                                              | a warning with the excess; allowed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1012             |
| a cost in another currency                                                                                                      | an estimate in the budget's currency; the actual is valued by spec 338                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 1003             |
| the overall limit's currency must change                                                                                        | not supported: the currency is fixed with the first limit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 1003, 1054       |

## CRUD check (task-cycle stage 1a)

| Object                    | Create                                                                                               | Update                                                                                             | Delete                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| budget                    | `finance-approve`, `platform-admin`                                                                  | its author, while nothing is in force and no proposal is open; who the author is: `platform-admin` | its author, a draft that never opened a vote (`agent-proposed`); otherwise **no**, it closes (EARS-1040) |
| voter list                | the system, when a vote opens                                                                        | **no**, for any role                                                                               | no                                                                                                       |
| overall limit             | by an accepted limit proposal                                                                        | by an accepted limit proposal                                                                      | **no**, and it is not closed (EARS-1054)                                                                 |
| direct limit              | as before by `finance-approve` until the full release, then **no**, for any role; on a project never | the same; from the full release an accepted limit proposal replaces its amount                     | no                                                                                                       |
| proposal                  | the author; a change also any voter of that budget; a limit: see EARS-1054                           | while a draft, by its author; who the author is: `platform-admin`                                  | while a draft; afterwards **no**, cancel                                                                 |
| vote on a proposal        | the proposal's author                                                                                | **no**: its term is not moved                                                                      | **no**: cancelled, by the author or, after the usual term, by `platform-admin` (EARS-1021)               |
| amount of an open article | with the vote                                                                                        | the author of the budget, with a reason: a new version (EARS-1022)                                 | **no**; zero takes the article out                                                                       |
| answer                    | a voter, own only                                                                                    | until the item passes or its proposal is over                                                      | no; «Воздерживаюсь» instead                                                                              |
| reply                     | the proposal's author                                                                                | no; add another                                                                                    | no                                                                                                       |
| lifting an objection      | the objector, own only                                                                               | no; the voter may answer anew                                                                      | no                                                                                                       |
| settings                  | no: the migrations bring the defaults                                                                | `platform-admin`, within the ranges of EARS-1047                                                   | **no**                                                                                                   |
| result                    | nobody: computed (EARS-1031)                                                                         | no                                                                                                 | no                                                                                                       |

Read: every member, for all of them (EARS-1044); the settings as the numbers of the rules
text, their form only for `platform-admin` (EARS-1047). The rules text has no editing screen
(EARS-1046).

## Data model (lead-level engineering decisions)

The tables came with `0024_finance_budget_approval` (#765) and are changed for the one open vote by
one more migration (#788) that adds and relaxes, with one exception: it raises the lower bound of
two CHECKs of the settings from one day to two. That is safe, because nothing but migration 0024
has written that row (its form comes with #771), and the same migration raises the stored row
first. What is no longer used (the round number, the mark «given up», the days to reply) is left
alone by it and dropped by a later release (#791, `docs/runbooks/migrations-expand-contract.md`).
#771 adds the longest term by a migration of its own, the only one of the opening: a column on the
settings row and one on proposals. It writes 60 to the settings row and to every proposal that
already holds settings, then lets the default term go up to 180 days, adds the CHECKs of the new
column, counts it in the CHECK that a proposal holds all its settings or none, and adds it to the
capture triggers of both tables. Production has no proposals.
Only one migration may be in flight in the repository, so each such slice checks the open PRs
first.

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
- Tables: proposal, with its kind, author and total, on a budget or, for a limit
  proposal, on the root node with the amount and, for a first limit, the currency and first
  day, and with the five settings copied when its vote opens (EARS-1048); the vote of a
  proposal (`finance_budget_round`, one row for each), with
  its version number, the last day of its term and, for a budget, its node and period,
  and the moment it was cancelled; line (article or reserve, name
  as voted, amount, amount before); proposal move (source, destination, amount; in a
  change proposal); proposal voter (the member and the roles held on the day the list was
  taken); vote (item, answer, text); reply; reaction to a reply, of which only «Снимаю
  возражение» is left. All carry audit columns
  and the capture trigger.
- **A changed amount is a new line row** of the same vote and article, with its version number, the
  moment, the last day of its term (none for zero) and the reason. The latest row is the one voted
  on. An answer points to its line row, so the answers to an earlier amount stay with it and count
  no more. The new row's version number is the budget's next one.
- Votes, replies and liftings are only ever added: a changed answer is a new vote, the last
  one counts (EARS-1020), and the earlier ones stay readable (EARS-1039). An objection worded
  anew needs a reply of its own; the time to reconsider is counted from the first reply to any
  objection of that voter on that line row (EARS-1027). Acts of one moment count in this order:
  votes, replies, liftings, changed amounts, and within each as they were recorded
  (`agent-proposed`).
- `finance_approval_settings`: one row, held to one by a CHECK on its key, with
  `voting_days`, `min_voting_days`, `max_voting_days` (#771), `reaction_days`, `min_voters`, audit
  columns and the capture trigger, which records them by value. CHECKs hold the ranges of
  EARS-1047 and that the default term is neither below the shortest nor above the longest. The migration writes the row
  with the defaults, so that the first change already shows an old value. The merged migration
  0024 wrote one day as the shortest term and allows it; the next migration raises a stored
  shortest or default term below two days to two, and then the two CHECKs. The columns have no
  default; the default in `src/lib/finance/approval/settings.ts` follows. There is no history
  table. Opening a vote reads the row under a shared lock in its own transaction, so a
  save at the same moment is wholly before it or wholly after.
- The function of EARS-1031 is pure: facts and a moment in; results, amounts in force,
  limit and states out. The facts include the direct limit and the settings copied onto each
  proposal; it never reads the settings row. It is tested on the
  worked examples. Nothing stores what it returns, and no scheduler is needed.
  It plays the acts and the clock forward for each line row and stops at the first moment
  EARS-1025 holds; whatever is recorded later does not count for it.
  Every period is half-open: at the moment it ends it is already over. So an item whose term
  ends with an act of the same moment has passed before that act, and after exactly 48 hours the
  time to reconsider is over. The end of the budget's last day is the one exception: an item that
  passes at that moment counts (EARS-1023) (`agent-proposed`). Until #772 the function refuses a
  budget with an accepted change
  rather than give amounts without it.
- Every write locks first, only then takes the moment, and asks the function before it
  writes, so a vote on an item that has passed is refused. It **writes that moment
  itself** as the time of the vote, reply, lifting, changed amount or cancellation, and the
  function
  reads that time, never `created_at`: its default is the start of the transaction, which
  can be earlier than the lock. The lock on the budget also keeps an increase of an open amount
  and another proposal from taking the same money of «Не распределено».
- The defaults and the ranges are named once in the finance module; the form, the
  server check and the tests import them, and a test compares them with the CHECKs. The votes
  needed are one function, used by the vote and by the examples of the rules text. A test renders
  the text with the defaults and compares it with this spec, and renders it with other values for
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
- it draws a repeat round, a stage for replies and «Ответ не снимает возражение»: none of them
  exists (EARS-1025, 1027). Articles that have passed and open ones stand on one board, each with
  its own state;
- it has no link to the rules in the header (EARS-1046). Its own layout stays as accepted.

**Not drawn on it,** decided at build in the agent's zone and recorded in the PR:
loading, no access, a member who may only read, the form of the
author's reply, a change proposal, a limit proposal (a short form with the limit before
and after, without ribbon, table and treemap), the settings form (from the existing form
components of the administration section), the new amount of an open article, cancelling, closing a
budget, a new initial proposal and the comparison of two versions.

Top to bottom, the same order on the draft, the open vote and after it:

1. **The ribbon panel**, the dominant one: the key figures, then the ribbon. In a
   draft the form «Переместить / Откуда / Куда» follows, with both amounts before
   and after and the undo of the last move; in a vote, «Согласен со всем бюджетом»
   and the objection to the whole.
2. **The table of all articles**, with the source selector above it in a draft.
3. **The treemap**, beside the table where the width allows and below it on narrower
   screens, with the group sums under it.

After them come what is left to do before the vote and who votes (draft), the
objections and replies with what each open article waits for (vote). The ribbon answers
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
   On a project where nobody or only one person has a voting role the vote does not
   open and the board says why. With money in «Не распределено» it does not open either,
   and two ways out are offered. Move it into «Резерв» and open the vote: the
   draft can no longer be edited and the term is seven days. A term of 61 days is refused.
   The board shows the times this proposal keeps.
3. **Voting** (EARS-1018–1020, 1041, 1043). One voter agrees with everything in one
   act. Another agrees except for «Платформа»; without a reason the objection is
   refused. A member who is not on the list sees everything and has no vote, also
   when the address is called directly.
4. **Articles pass one by one** (EARS-1017, 1025–1027, 1029, 1031, 1035). Play the whole-budget
   example. The seventh answer to «Сервисы» warns that it brings the article into force, and
   the limit becomes 24,000. Then nobody acts: the next person to open the board
   after the term sees 880,000, and after the time to reconsider of «Продвижение» 1,000,000,
   although its objector is still against. 200,000 is «На голосовании»; «Платформа» says how many
   yes votes are missing and whose answers. The history says «Принято по сроку» with the articles
   and names no person. The articles in force take no more answers, «Платформа» does.
5. **A new amount** (EARS-1020, 1022). The author lowers «Платформа» to 120,000 with a reason:
   80,000 is «Не распределено», the answers to 200,000 are in the history and count no more, the
   earlier objections stand beside the new amount, and a new term of seven days runs. A voter who
   still has the old page open is refused and shown the new amount. Five vote yes; after the term
   the limit is 1,120,000 and the budget reads «Утверждён». Ask for more than
   «Не распределено» holds: refused.
6. **Open, and why** (EARS-1025–1027, 1029, 1045). Rows 3, 5, 6, 12 and 13 of the
   worked examples, each with what it waits for in words. In row 13 the author is told before
   the second reply that it brings the article into force. The list shows the voter, the
   objector and the author what waits for each of them.
7. **A change** (EARS-1036, 1037, 1039, 1042). Propose two moves to «Эксперты» as one change:
   40,000 from «Резерв» and 20,000 from «Продвижение». «Эксперты» gains 60,000; the limit and the
   total stay. Until it is accepted the old amounts are in force and a second change of «Эксперты»
   is refused. One voter objects and stays against after the reply: with five yes votes the change
   is still accepted. Then compare the two versions by article. Cancel a change that takes 30,000
   from «Не распределено»: the amounts stay, the 30,000 and the article are free, and the same
   change can be proposed again, filled with the old values. While it is open, as `platform-admin`
   give it another author: that person can reply to objections.
8. **Nobody goes round the vote** (EARS-1040, 1055; what is said of the overall limit from the full
   release on). As `finance-approve` and as
   `platform-admin`, try to change an amount, the period or the limit of that budget on
   its page and by calling the addresses directly. By their addresses also try to change
   and close the overall limit and to set one on a project: refused each time, with the
   reason, and no figure moves.
9. **People change during a vote** (EARS-1021, 1023, 1041, 1042). End one voter's role and give
   another member one while a vote is open: the list, the count and the number needed stay.
   The next proposal is opened with the new people. As `platform-admin`, look for a
   way to change the list: there is none. Deactivate so many voters that the active
   ones cannot make a majority: the board says that the article passes only if somebody who left
   still votes, and what to do. As `platform-admin`, appoint another
   author, who replies to an objection. On the day the vote opened an administrator cannot
   cancel it; once the usual term has run they can, and the history names them.
10. **One plan** (EARS-1050–1053). Spending beyond an article is shown on the board and
    the payment goes through; the overall limit does not change. With #706: a budget
    approved ahead becomes the project's limit on the dashboard on its first day and not
    before, and stays it after the budget has closed, until the next one begins. With
    #740: the plan equals the amounts in force.
11. **Nothing approved** (EARS-1002, 1004, 1021, 1040; the closings from #772 on). Cancel a vote before anything has passed:
    it reads «Отменено». The new draft holds the previous lines and amounts. Change the period
    and two articles and open a new vote: all answers start again, and the first vote is
    still in the history. Cancel it too and close the budget
    without a vote: another budget for the same days can be created. On a budget with
    one article in force neither way is offered. There closing is put to the vote; the
    day it is accepted is the budget's last.
12. **Cancelling with articles in force** (EARS-1021, 1023, 1035, 1037). At 1,000,000 of scenario
    4 a change of «Платформа» is refused, because it is still open, and one of «Контент» is
    not. Cancel that change and then the vote: 200,000 becomes «Не распределено», the
    limit stays 1,000,000 and «Платформа» can be proposed as a change. On a second budget let the
    period end while an article is open: the budget is «Закрыт», the article «Не согласована»,
    and what was in force stays.
13. **A change of the total** (EARS-1036). With nothing undistributed, raise the total
    by 100,000 and move 100,000 to «Эксперты» in one proposal: it opens, and once
    accepted the total and the limit are 100,000 higher. A cut larger than «Не
    распределено» after the moves is refused on opening.
14. **Special cases** (EARS-1011, 1043). Two windows with one draft: the second save is
    refused and what was typed is kept. On a project with two voters one yes is not
    enough. On a budget of BBM as a whole all eight people are on the voter list, each
    once.
15. **The overall limit** (EARS-1052, 1054, 1055; from the full release on). The limit set before the vote shows as
    it did. As `finance-approve` press «Предложить изменение лимита», raise the amount and
    give a reason; no day or currency can be entered. The dashboard still shows the old
    limit, and the change reads as a draft. Open the vote: eight people are on the list,
    five yes votes are needed, and a second limit proposal is refused. One voter stays against
    after the reply. After five yes
    votes and the term the dashboard shows the new limit with the same spent as
    before, and the history shows both limits and the votes. Propose an amount
    below what is spent: a warning, not a refusal. Cancel that one: the limit stays.
16. **The rules** (EARS-1046). As a member without a vote open the budget dashboard: the
    rules stand open at its end, and «Правила согласования» in the header leads to them. The
    text is the one this spec has for that release. Follow the same link from a half-filled draft and from a
    half-given vote: the rules open in a new tab and nothing entered is lost. In a
    test with no limit set the rules are there too.
17. **The settings** (EARS-1046–1048). With one vote open, as `platform-admin` open «Настройки
    согласования»: 7, 2, 60, 2 and 2, each with its range. Set them to 5, 3, 21, 1 and 3. The rules
    now read «даётся 5 дней», «не меньше 3 полных дней», «не больше 21 дня», «есть 1 день, чтобы подумать» and «меньше 3
    человек». The open vote keeps its term and its times, also for a changed amount, and says that
    they are earlier ones. A new proposal gets a term of five days, and one of 22 is refused; on a
    project with two voters it does not open. One voter, 181 days, a shortest term of one day or one
    above the default term, and a longest term below the default one are refused, by the address too. Asking for more voters than a project with a budget in force has
    warns and names it. As `finance-approve` and as a member the form does not open and its address
    refuses. The audit shows who changed what, from which value to which.

## Out of scope

The role model and the assignments (#748) and the screen for them (#760); plan
against actual and the spread by month (#740); the project selector (#706); votes by
share, anonymous votes, delegation, silence as consent; automatic redistribution; several
drafts voted against each other; tolerance thresholds; blocking payments; messages
outside the portal; the legal force of an approval towards investors or under company
documents.

## Open questions

None: questions 1 to 8 of #746 and the one of 2026-12-21 are answered, and the owner gave the go
on the revised rules on 2026-12-22 and on the opening on 2026-12-28 («What the owner said»).

**Agent decisions, not shown to the owner one by one.** On 2026-12-15 he gave the go on the
spec as a whole; the seven points he was shown are in «The go». On 2026-12-21 he decided the two
things in «One open vote», and on 2026-12-22 he gave the go on the
revised rules as a whole, with four points named to him («The go on the open vote»). Where a
choice below was one of those points, it says so; about the others he was not asked one by one.
They are the agents', and he may change any of them. The most important come first:

1. The majority also decides over a standing objection in a change of an approved budget, its
   closing and the overall limit. This reverses what he agreed to on 2026-12-15 (EARS-1025,
   1036, 1054). Shown on 2026-12-22 for the change; the closing and the limit only in the rules
   text.
2. After the author's first reply the objector has two days to reconsider, once for each amount.
   A reworded or new objection needs a reply but gives no new time (EARS-1027).
3. The author's reply has no deadline: without it the article does not pass, and an administrator
   may appoint another author (EARS-1023, 1027).
4. The system does not judge a reply. A one-word reply counts, and the voters judge it by their
   votes (EARS-1027).
5. A changed amount starts the votes and the term of that article anew, never shorter than the
   time to reconsider; going back to an earlier amount brings no votes back (EARS-1022).
6. A change or limit proposal is not edited while it is voted on: it is cancelled and put forward
   anew (EARS-1022).
7. An administrator may cancel a vote too, once the usual term has run since it opened. Without
   this one person could block articles, money or the overall limit by a hopeless proposal
   (EARS-1021).
8. The term is chosen when the vote opens and is not moved. It is at most as long
   as the longest term, 60 days by default. That there is a longest term is the agents'; that it is a
   setting is his word of 2026-12-28 (EARS-1017, 1047).
9. The voter list is taken when the vote opens and then fixed, however long the vote lasts: a
   later change of roles does not alter it, and nobody, an administrator included, adds or
   removes a voter (EARS-1041). Shown on 2026-12-22: a voter who left stays on the list until the
   vote ends. That such a voter may still vote was not (EARS-1023).
10. When the budget's period ends, its open votes end with it, and what has not passed is not
    accepted (EARS-1023).
11. The overall BBM limit changes only by vote, like a project budget: the lead's reading
    of the answer to question 4. The rules text he was shown says it (EARS-1054).
12. The overall limit in force on the day of the full release stays without a new vote
    (EARS-1055).
13. The price of two voters: a project with one holder cannot have a budget approved, and a
    budget already in force there can be neither changed nor closed early, until an
    administrator gives a second person a voting role (EARS-1043). With two voters both have to
    say yes, so there one of them still can stop anything (EARS-1025). Shown on 2026-12-22: with
    two voters both are needed.
14. The full release waits until at least two people may vote for BBM as a whole; the section
    itself opened without waiting for the roles, by the owner's word of 2026-12-30: «Открыть»
    (EARS-1055, spec 748).
15. The finance role cannot set a project's limit directly, as #706 planned. The price: the
    project selector he asked for on 2026-12-08 has no project to show until a first budget
    is voted and has begun (EARS-1051, 1055). A part of a project gets its budget by the vote
    of the project's voters, carved from the project's budget (EARS-1001).
16. The settings: which numbers they are (the longest term is his), their ranges, that the three
    terms keep their order and the longest goes up to 180 days, that only an administrator changes
    them, without a vote, and that a proposal keeps the values it was opened with
    (EARS-1047, 1048). «More than half» is a rule, not a setting.
17. The place of the rules: open at the bottom of the budget dashboard, with a link in the
    header; the other budget pages only link to them (EARS-1046).
18. An accepted article comes into force without waiting for the rest (EARS-1035).
19. Who prepares: a budget is created by the finance role or an administrator, and its
    author may be any member, a contractor included (EARS-1042); a change of a budget is
    proposed by its author or any of its voters (EARS-1036), and a change of the overall
    limit by any voter or the finance role (EARS-1054).
20. A change of the overall limit alters only its amount. Its name, its currency and the day
    spending is counted from are fixed, and it cannot be closed; the form allows all of this
    today. The price: a wrong first day or name cannot be corrected after the full
    release, so both are checked before it, in #775 (EARS-1054). Until then the form can still
    correct them.
21. A budget of BBM as a whole for a period is a plan inside the overall limit, not a new
    limit (EARS-1052).
22. Closing a budget early takes a vote once something is in force. Before that its author
    may start over, and the author or an administrator may close it without a vote
    (EARS-1004, 1040).
23. Money of an article left out by a cancelled vote becomes «Не распределено» and waits for a
    change proposal (EARS-1021, 1035).
24. On the board the table's source is «Не распределено» by default, and a move beyond its
    source or a total below the distributed sum is refused (EARS-1005, 1007, 1013).
25. What passes by time names no person (EARS-1031).
26. «Promised» counts every approved request that is not yet posted, a paid one too
    (EARS-1012, 1054).
27. The two examples in the rules text stay whatever the smallest number of voters is
    (EARS-1046).
28. The settings come with the opening, before changes, comparing versions and the overall limit by
    vote, and the rules on the page have a text of their own for that time (EARS-1046).
29. Until the full release the finance role goes on changing the overall limit alone, although he
    wants a change approved by the team: the vote on it does not exist yet, and without the form
    nobody could change it (EARS-1055). He was told that this limit changes as it does today.

**Wording outside this repository.** The published financial model says rates and
disputes are decided by «владельцы бюджета» without defining them. With question 2
answered, these are the investors, authors and co-authors of the project, or of any
project for BBM as a whole. That text
has to say so too; the change belongs to the knowledge base (`bbm-kb`).
