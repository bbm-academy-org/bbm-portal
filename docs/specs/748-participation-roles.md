---
status: In dev
issue: 748
updated: 2026-12-28
---

# Participation roles: who is an investor, author, co-author or contractor on a project, and when — spec (issue #748)

- **Issues:** #748 (this spec and its build), under epic #115. It blocks #747:
  budget voting takes its voters from here (spec 746, EARS-1041).
- **Owner's go: given, Anton, 2026-12-15**, in chat, on this spec and spec 746 together;
  his words are below, recorded on #746.
- **Split the owner allowed:** the data and the assignments first (#748), the screen
  for assigning after them (#760): section F, built on his go of 2026-12-28.

## Why

The holders of a project's budget vote on it, and the portal does not know who they
are. This spec records who takes part in which project, as what and in which period,
and answers one question for the vote: who may vote on project X, or for BBM as a
whole, on day D.

## What the owner said

Anton, in chat, 2026-12-15:

> Для каждого участника bbm предусмотрена своя роль. Он либо инвестор, либо автор,
> либо соавтор, либо исполнитель. Причем эти роли, они могут меняться от проекта к
> проекту и от временного промежутка к временному промежутку. То есть можно сначала
> быть, допустим, автором, потом стать исполнителем, потом стать там на одном
> проекте инвестором и так далее. И можно их совмещать, например, инвестор плюс
> соавтор. Это нормально, и инвестор плюс автор это нормально. И, соответственно,
> исполнитель в каждом проекте, он не имеет права голоса. Все остальные инвесторы,
> авторы и соавторы, они имеют право голоса. Нужно эту штуку добавить тоже на
> портал. Можем это сделать параллельно, можем сделать потом, но, может быть, просто
> сейчас такую вот присвоение роли насчет модели данных добавить, и соответствие
> каждого участника этой роли, и для каждого проекта, и в каждый промежуток времени
> в отдельный, а потом сделаем уже экран, который будет это позволять сделать. Но
> это можно сделать позже, пока там одной отметки достаточно, и просто сделать,
> чтобы голоса проходили для именно вот этих членов команды.

Translation: "Every BBM member has a role: investor, author, co-author or
contractor. These roles can change from project to project and from one period of
time to another. You can first be, say, an author, then become a contractor, then
an investor on one project, and so on. And they can be combined, for example
investor plus co-author. That is normal, and investor plus author is normal. And a
contractor on each project has no right to vote. All the others, investors, authors
and co-authors, have the right to vote. This has to be added to the portal too. We
can do it in parallel or later, but perhaps just add the role assignment to the data
model now, and the match of every member to a role, for every project and for every
separate period, and then make the screen that will allow doing this. That can be
done later; for now a single mark is enough there, and simply make the votes go
through for exactly these team members."

**Requirements taken from it:**

1. A member holds a role on a project for a period.
2. There are four roles: «Инвестор», «Автор», «Соавтор», «Исполнитель».
3. Several at once are allowed, and they change over time.
4. Investor, author and co-author give a vote on the project's budget; contractor
   gives none.
5. The model and the assignments come first, so that the votes are right; the screen
   comes later.

**Two answers** (Anton, in chat, 2026-12-15; each question with its answer is a comment
on #748):

- **Who votes for BBM as a whole,** on the overall limit and on a budget of BBM as a
  whole: «первый вариант» ("the first option"), that is everyone with a vote on at least
  one project, as offered to him (EARS-1133).
- **Does a contractor who is also an investor, author or co-author on the same project
  vote:** «Голосует» ("Votes"), with one vote (EARS-1131).

**The go** (Anton, in chat, 2026-12-15; recorded on #746). He was shown the whole Russian
text of the voting rules, which says who votes, and seven points of spec 746. He was told
that "yes" starts the participation roles first and then the vote itself. He answered:

> Согласен, но все числовые значения должны быть настраиваемыми. Напримео кол-во дней для
> голосования - просто давай сделаем соответствующую настройку.

("Agreed, but all the numeric values must be configurable. For example the number of days
for voting: let's just make a setting for it.") This spec has no number to set: the times
and the smallest number of voters are settings of spec 746 (EARS-1047).

**The go for the screen** (Anton, in chat, 2026-12-28; recorded on #760). Offered the page
«Роли в проектах» in the administration section, to be released before budget approval
opens so that he assigns the roles himself, he answered: «Го, делай справочник до открытия
раздела» ("Go, make the directory before the section opens").

Everything else here is `agent-proposed`. «Пока там одной отметки достаточно» sets its
size: the smallest model that gives the vote to the right people. Rules that do not
change who votes are left out.

## Prior decisions

- **ADR-002 §Decision 3** — a module owns its data and is reached through its public
  API. Placement: «Where it lives».
- **ADR-004 §3, §6, A2** — the table comes through the platform migration pipeline,
  sits in its module's schema directory, carries audit columns, and its link to
  `core.member` is written by hand in the migration.
- **Spec 124 EARS-2, EARS-8** — people are rows of `core.member`, reached through
  `@/lib/member`.
- **Spec 338 EARS-304, EARS-346** — a project is a row of `finance_project`; the fund
  row «Фонд BBM» stands for BBM as a whole and is not a project.
- **Spec 311 EARS-417** — sign-in roles come from the identity provider and only
  they grant access. Nothing here adds or changes one.
- **Owner decision 32 on #115** — every signed-in member may read finance data.

**Platform-primitive cross-check.**

- Who changed what and when: the universal edit audit (spec 201, `core.audit_event`)
  and the row's audit columns. No journal of its own.
- People and projects: the existing registries. No copy of either.
- Permissions: the claims of the identity provider. A participation role is data and
  is never turned into a claim.
- Entering data by a supervised command: the pattern of
  `pnpm platform:member:seed` (a file that is never committed, one transaction, a dry
  run, writes through the module's API).

**Donor & benchmark pass:** done. Taken:
[Effectivity](https://martinfowler.com/eaaDev/Effectivity.html), an object with the
period in which it applies and an open end while it lasts. Not taken: a second period
for "when we learned it", because the edit audit already says when each change was
recorded; and a ban on overlapping periods, because an overlap cannot give a person a
second vote (EARS-1104, 1130). No constraint is inherited from a
donor spec.

## Current behavior → replacement delta

| Today                                                                                                          | After #748                                                             |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `core.member.role` is free text, one per person, with no project and no dates                                  | unchanged: it stays a job title and is never read as a participation   |
| sign-in roles (`platform-user`, `platform-admin`, `finance-entry`, `finance-approve`) say what a person may do | unchanged                                                              |
| `/p/hours` records how much of an accrual a person leaves in the project                                       | unchanged: it is self-declared each month and makes nobody an investor |
| «Команда» / «Подрядчики» on the dashboard comes from the payee's link to a member (#707)                       | unchanged: it groups payouts, see «Words used here»                    |
| nobody can ask the portal who holds a project                                                                  | one function answers, for any project or BBM as a whole and any day    |

## Words used here

- **Participation** («участие») — the fact that a member takes part in a project in
  one of four roles during a period. The code says `participation`, and its role is
  its `kind`: `investor`, `author`, `co_author`, `contractor`. The word "role" alone
  is avoided in code, because it already means a sign-in permission and a job title.
  "Participant" is avoided too: it is the hours module's word.
- **Role** in this text — one of the four, as the owner calls them. On screen they are
  always his words: «Инвестор», «Автор», «Соавтор», «Исполнитель».
- **«Автор»** — an author of the **project**. Whoever draws up a budget is always
  «автор бюджета», in full (spec 746). The two are independent: either may exist
  without the other.
- **«Исполнитель»** — a contractor **on a project**. It is not «Подрядчики» of #707:
  a member of the team may be «Исполнитель» on a project, and their payouts still
  count as «Команда».
- **Voting role** — investor, author or co-author.
- **In force on day D** — not cancelled, begun on D or earlier, and either without a
  last day or with a last day on D or later.

## Requirements

### A. The assignment

- **EARS-1101.** The finance module shall keep participations. Each one names one
  member, one project, one of the four roles, a first day, a last day or none, and a
  **basis**: in words, who decided it and when. A missing last day means "until
  further notice".
- **EARS-1102.** A member may hold several roles on one project at the same time,
  each as its own participation with its own period, and different roles on different
  projects. No combination is refused, «Исполнитель» together with a voting role
  included.
- **EARS-1103.** Days shall be Moscow calendar days, and both the first and the last
  day belong to the period. IF the last day is before the first, THEN the system
  shall refuse it. A first day in the past or in the future is allowed.
- **EARS-1104.** Two participations of the same member, project and role may share days.
  The system shall accept them and list both: they give one vote (EARS-1130).
- **EARS-1105.** A role shall be assigned on a project and holds for the whole of it.
  The system shall refuse an assignment on the fund row «Фонд BBM». There are no
  subprojects yet; whether a role can be given on one is settled by the issue that
  adds them (#705).
- **EARS-1106.** A participation shall say nothing about money: no share, no amount
  invested, no weight of a vote. It shall grant no permission on the portal, and no
  sign-in role shall create or imply a participation.

### B. Changes and history

Three acts exist: add, end and cancel.

- **EARS-1110.** A role ends by setting the last day of a participation that has none.
  A change from one role to another is an ended participation and a new one, so the
  earlier one stays readable with its dates.
- **EARS-1112.** A participation entered wrongly, in any of its parts, shall be
  **cancelled** with a reason and entered again. It stays in the history, is marked as
  cancelled and counts nowhere. A cancellation is not undone. Nothing else in a
  participation can be edited, and none is ever deleted.
- **EARS-1113.** The system shall list the participations of a project, the ended and
  the cancelled included, each with its basis, who entered it and when, and who changed
  it last and when.

### C. Who may assign and who may see

- **EARS-1120.** Only a `platform-admin` may decide that a role is added, ended or
  cancelled. `finance-approve` and `finance-entry` may not: whoever sets limits or
  enters money does not choose who votes on it. There are two ways in and no third: the
  screen of section F, with its one address, and the command of section D. Both go through
  the same function of the finance module, so neither has rules of its own.
- **EARS-1121.** Who holds which role on which project is finance data: wherever the
  portal shows it, every signed-in member may read it, and no public page or public
  address shall show it. The first place is the budget board of #747.

### D. The supervised command

The command came before the screen and stays: for a list entered at once, and for a day
when the screen does not work.

- **EARS-1125.** A supervised command, `pnpm platform:finance:participation <file>`,
  shall add, end and cancel participations from a file. It names people by their sign-in
  address and projects by name; what is ended or cancelled it names by the number
  `--list` shows. IF a name fits no project or more than one, THEN it shall refuse the
  line and say so. It follows sections A and B. With `--list` it shall print what is
  recorded and who may vote today, on each project and for BBM as a whole, and change
  nothing.
- **EARS-1126.** Without `--apply` the command shall write nothing. It shall print
  each change it would make. With `--apply` it shall make all changes of the file or
  none: one refusal names its line and leaves everything as it was.
- **EARS-1127.** The command shall require the member on whose word the change is
  made, a basis for every role added and a reason for every cancellation. The edit
  audit shall record that member as the author and the command as the way in. IF that
  person is not an active member, THEN the command shall refuse. It cannot check the
  `platform-admin` role, which lives in the identity provider; whoever runs it answers
  for that.
- **EARS-1128.** The file holds real names' addresses, so it shall never be
  committed: the repository is public. Tests, stands and documents use invented
  people only.

### E. What the vote asks

- **EARS-1130.** The finance module shall answer **who may vote on project X on day D**:
  every active member with at least one voting role on X in force on D, each once
  however many roles they hold, with the list of those roles, ordered by name. One
  person is one voter with one equal vote (owner, 2026-12-15; spec 746 EARS-1025).
- **EARS-1131.** «Исполнитель» alone gives no vote. Held together with a voting role on
  the same project it takes nothing away: the person votes through the other role, with
  one vote (owner, 2026-12-15).
- **EARS-1132.** The day shall always be given by the caller, as a Moscow calendar
  day. A member who is inactive when the question is asked is left out, whatever their
  participations say; deactivating a member or retiring a project changes no
  participation. IF nobody
  has a voting role, THEN the answer shall be an empty list, not an error and not a
  substitute such as administrators.
- **EARS-1133.** WHEN the question is asked about the fund row «Фонд BBM», that is about
  BBM as a whole, the answer shall be everyone who may vote on at least one project that
  day, each once however many projects and roles they have, with those roles and their
  projects (owner, 2026-12-15). «Исполнитель» on one project takes nothing away from a
  voting role on another.
- **EARS-1134.** The answer is for opening a vote. A budget proposal keeps the list it
  took when its vote opened, for as long as that vote lasts (spec 746 EARS-1041), so
  nothing done later to a role or a member shall alter it.

### F. The screen for assigning (#760)

All of it is `agent-proposed`, inside the go of 2026-12-28.

- **EARS-1140.** The page «Роли в проектах» shall stand at `/p/admin/finance/participation`,
  in the finance group of the administration menu right after «Проекты». The menu, the page
  and its address `/api/p/finance/admin/participation` are for `platform-admin` alone: they
  shall refuse everybody else, `finance-entry` included, although that role enters the rest
  of the group. The page shall answer in production while the section of budget approval is
  still closed, and shall link to nothing in that section.
- **EARS-1141.** The page shall say in short what the roles are for: investors, authors and
  co-authors vote on the project's budget, one vote each, and a contractor does not; a vote
  already open keeps its voters. It shall show every project of the directory, by name; a
  retired one only while anything is recorded on it, marked as retired. The fund row
  «Фонд BBM» is shown apart, above the projects, as BBM as a whole, without a button to add:
  no role is assigned on it (EARS-1105), and the page shall say where its voters come from.
- **EARS-1142.** For each project and for BBM as a whole the page shall show how many people
  may vote today and their names, by the function of section E for today's Moscow day. WHILE
  they are fewer than the smallest number of voters in the settings (spec 746 EARS-1047),
  it shall say that a vote cannot open there and how many are needed. The settings
  are read, never changed here.
- **EARS-1143.** Under each project the page shall list the records that are in force or begin
  later: the person, the role and whether it votes, the first and the last day, the basis,
  who entered it and when, and, when someone changed it since, who and when. A person who is
  no longer an active member shall be marked as such. WHERE two people the page knows of have
  the same name, it shall show their sign-in addresses too: in the records, in the list of
  people to choose from and in the panels that end and cancel. Nobody else's address is
  shown. Ended and cancelled records shall stand folded below, with their number in view, each
  with the same facts; a cancelled one also with its reason.
- **EARS-1144.** Adding, ending and cancelling shall open in the same side panel, the one the
  budgets use for «Сменить автора»: a fixed head, a scrolling body, a fixed foot. WHILE
  anything in it is typed or chosen and not sent, a click beside the panel shall not close it.
  Adding asks for a person, a role, a first day and a basis, in this order. The person is
  chosen from a list of the **active** members, by name; the first day is offered as today in
  Moscow and the basis as «Решение администратора портала», and both can be changed. After a
  record is added the panel shall stay open with the person empty and the rest kept, and shall
  say what was added, so that several people are entered in a row. Beside its button the panel
  shall say what was added and tell the voters of the project as EARS-1142 does, counted again
  after each record; while a person is chosen and not yet added, its closing button shall say
  that nothing is added. WHEN the new record repeats another in full, it is accepted
  (EARS-1104) and the panel shall say so. No last day is asked for: a role that is already over
  is added and then ended.
- **EARS-1145.** A record without a last day may be ended: the page asks for the last day,
  offers today and says that the role still counts on that day. A record that is not cancelled
  may be cancelled: the page asks for a reason and says that a cancellation is not undone.
  There is no way to edit a record or to delete one, and none to end one twice.
- **EARS-1146.** An empty or impossible value shall be told at its field, and nothing is sent.
  IF the server refuses, THEN the page shall show its words, keep what was typed and change
  nothing. After every change made the page shall show the roles and the numbers of voters as
  the server holds them then. IF the page cannot be read, THEN it shall say so and offer to
  try again.

**Examples.** All people are invented; today is 2027-03-10.

| Person | Participations on project X                                 | Votes on 2027-03-10 | Why                              |
| ------ | ----------------------------------------------------------- | ------------------- | -------------------------------- |
| Anna   | co-author from 2027-01-01                                   | yes                 | an open period                   |
| Boris  | investor from 2027-01-01; author 2027-01-01 to 2027-06-30   | yes, one vote       | two roles, one person            |
| Vera   | author 2027-01-01 to 2027-02-28; contractor from 2027-03-01 | no                  | the voting role has ended        |
| Gleb   | investor 2027-01-01 to 2027-03-10                           | yes                 | the last day belongs to the role |
| Dina   | co-author from 2027-03-11                                   | no                  | begins tomorrow                  |
| Egor   | contractor from 2027-01-01; investor from 2027-02-01        | yes, one vote       | through the investor role        |
| Zhanna | author from 2027-01-01, cancelled                           | no                  | entered by mistake               |
| Igor   | author from 2027-01-01, no longer an active member          | no                  | inactive                         |
| Kira   | none on X; author on project Y from 2027-01-01              | no                  | roles do not cross projects      |

For BBM as a whole on the same day five people vote: Anna, Boris, Gleb, Egor and Kira.

## Edge cases

| Case                                                      | What happens                                                                                   | Clause     |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------- |
| the same role with a gap between two periods              | two participations; no vote in the gap                                                         | 1103, 1130 |
| a role is entered a month late                            | the true first day is entered; the audit shows when it was recorded                            | 1103, 1113 |
| the same role is entered twice over the same days         | accepted, one vote; the extra one is cancelled, since ending only one leaves the vote          | 1104, 1112 |
| two projects have the same name                           | the line is refused; one of them is renamed first                                              | 1125       |
| a date, a role, a person or a project was entered wrongly | cancel, enter again                                                                            | 1112       |
| a member is deactivated with an open role                 | no proposal opened from then on includes them                                                  | 1132       |
| the member comes back                                     | a role still in force gives the vote again                                                     | 1132       |
| a role changes while a proposal is open                   | the proposal keeps its list, also when an amount is changed; the next proposal takes a new one | 1134       |
| the project has only contractors                          | an empty list; spec 746 does not open the vote                                                 | 1132       |
| a person invests in BBM as a whole, not in one project    | votes for BBM as a whole only with a voting role on at least one project                       | 1105, 1133 |
| a project has ended, its roles have not                   | they still give a vote, for BBM as a whole too, until each is ended                            | 1132, 1133 |

## CRUD check (task-cycle stage 1a)

| Object        | Create                          | Read                   | Update             | Delete                                |
| ------------- | ------------------------------- | ---------------------- | ------------------ | ------------------------------------- |
| participation | on the word of `platform-admin` | every signed-in member | the last day, once | **no**: cancelled with a reason, kept |

The screen of section F offers the same and no more: add, end, cancel. It has no button to
edit and none to delete, on purpose: a wrong record is cancelled and entered again
(EARS-1112).

## Where it lives and the data model (lead-level engineering decisions)

- **Owner: the finance module**, `src/lib/finance/participation/`, behind
  `@/lib/finance`. A participation joins a member to a project; projects are finance
  rows, and `member` may not import finance
  (`member-must-not-import-finance`). A module of its own would read projects from
  finance while finance reads voters from it, a circle. It moves out when a second
  module needs it or when the circles and membership module starts (spec 338 §E,
  «Dated membership»).
- **Table** `core.finance_participation`: `member_id` (FK to `core.member`, `RESTRICT`,
  written by hand), `project_id` (FK to `finance_project`, `RESTRICT`), `kind` with a
  CHECK of the four values, `starts_on` and nullable `ends_on` as dates, `basis`,
  `cancelled_at`, `cancel_reason`, and `auditColumns()`. A CHECK holds EARS-1103.
- The capture trigger records every column by value except `basis` and
  `cancel_reason`, whose free text may carry personal details: for these the audit
  says only that they changed.
- **One additive migration**, in #748, before the one of #747. Only one migration may
  be in flight in the repository, so the build checks the open PRs first.
- The role rule of EARS-1130…1133 is one function with the project and the day as
  arguments; it can run inside the caller's transaction, so that a vote and its list
  are taken together.
- **Why a command and not something cheaper.** Writing the rows by hand in the
  database costs less to build, but leaves no author in the audit and checks no rule
  beyond the constraints. A list committed to the repository would publish who
  invests in what.

## Acceptance scenarios

On the acceptance stand with invented people. Scenarios 1 to 7 are run with the command of
section D, 8 to 12 on the screen of section F.

1. **Assign** (EARS-1101, 1102, 1125–1127). A file with the people of the examples
   above is run without `--apply`: it prints the changes, and `--list` still shows
   nothing. With `--apply` the list shows them, each with its basis, author and time.
2. **Who votes** (EARS-1103, 1130–1133). Zhanna's role is cancelled and Igor is
   deactivated. `--list` shows who may vote today, each once. The tests ask for the days
   of the examples: for 2027-03-10 the answer is Anna, Boris, Gleb and Egor, for
   2027-03-11 Gleb is gone and Dina is there, and for BBM as a whole on 2027-03-10 Kira is
   added, each person once.
3. **Change over time** (EARS-1104, 1110, 1113). Egor's investor role ends on 2027-04-30
   and he becomes a co-author the next day: both periods are in the list. A second
   co-author period over the same days is accepted and listed, and Egor still has one
   vote.
4. **A mistake** (EARS-1112). A role entered on the wrong project is cancelled with a
   reason: it gives no vote, and the list still shows it as cancelled.
5. **All or nothing** (EARS-1105, 1126). A file with two good lines and one on «Фонд BBM»
   changes nothing and names the bad line. So does one with a project name that two
   projects share.
6. **No side effects** (EARS-1106, 1120). A person made an investor gets no new section
   or button on the portal.
7. **Open vote** (EARS-1121, 1134), shown with #747: a role ended during a vote does not
   change that proposal's list, however long its vote lasts; the next proposal has the new
   one.

8. **See who votes** (EARS-1140–1143). An administrator opens «Роли в проектах» from the
   menu. A project with two voters says so; one with a single voter and one with nobody say
   that a vote cannot open; BBM as a whole has its own number. Someone with `finance-entry`
   sees no such item and is refused at the address.
9. **Several in a row** (EARS-1144). On the project with nobody the administrator adds Anna as
   an author and then Boris as a contractor without closing the form. The project now has one
   voter, and both records carry the administrator's name and the time.
10. **End** (EARS-1145). A role ended yesterday moves to the folded records with both days and
    whoever ended it, and the number of voters goes down.
11. **Cancel** (EARS-1145, 1146). Without a reason nothing happens and the field says why. With
    one the record is marked as cancelled, and its reason, author and time can be read.
12. **A refusal** (EARS-1146). A last day before the first is refused; what was typed stays.

## Out of scope

- Assigning a role on the screen with its last day at once, sorting and filtering the
  records, and a list by person instead of by project.
- Drafting and voting itself — spec 746, #747.
- The size of a share, the amount invested, profit distribution, votes by weight.
- Grouping payouts into «Команда» and «Подрядчики» — #707.
- Contracts with contractors and the legal standing of a role.
- Sign-in roles; telling people that their role changed.

## Open questions

None: both are answered («What the owner said»).

**Agent decisions about the screen** (#760, `agent-proposed`; he may change any of them when
he sees the page):

1. The page goes by project, not by person: the question it answers is whether a project's
   vote can open (EARS-1141, 1142).
2. «Фонд BBM» is shown as BBM as a whole and takes no role (EARS-1105, 1141).
3. Only an administrator opens the page, though every member may read who holds which role
   (EARS-1121): members see it on the budget board (EARS-1140).
4. The form asks for no last day and stays open for the next person (EARS-1144).

The owner saw the first version on 2026-12-29 and did not accept its form: a window of its own
with a search built for this page alone. Agreed with him: the side panel and the ordinary list of
«Сменить автора» for all three acts (EARS-1144). The search went: the directory has 19 active
members.

**Agent decisions, not shown to the owner one by one.** He gave the go on both specs as a
whole; he was not asked about each of these, and he may change any of them. The most
important come first:

1. Only `platform-admin` assigns roles, and so decides who votes (EARS-1120).
2. A person who invests in BBM as a whole votes on its limit only with a voting role on
   at least one project: no role is given on BBM as a whole (EARS-1105, 1133).
3. A person who is no longer an active member does not vote, whatever their roles
   (EARS-1132).
4. Roles on an ended project count until they are ended too (EARS-1132, 1133).
5. Every signed-in member sees who is an investor, author, co-author or contractor
   (EARS-1121).
6. A role is given on a whole project, not on a part of it (EARS-1105).

**Needed from the owner before the first real vote:** the list itself, that is who
has which role on which project and since when. The owner enters it on the page of section F. The
section of budget approval opened (#801) without waiting for it, by his word of 2026-12-30; the
full release (#775) waits until at least two people may vote for BBM as a whole (spec 746
EARS-1055).
