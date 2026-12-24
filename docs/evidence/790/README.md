# #790: what waits for whom, and people who left

The task's own stand (`next dev`, database `platform_790`), signed in through the dev IdP as its two test users: `bbm-test`, who is an
administrator, votes and is the author of some budgets, and `bbm-member`, who only votes. Every budget, amount and person is invented,
the names of the two users in the registry too. The frames were taken by a one-off Playwright script; the dev server's own badge is
hidden. The code the frames show: `c4c5b917` for the two states of the list, `856214b8` for
the board; `list-controls-*` were taken on `17b37a96`.

The files are `<state>-<width>-<theme>.png`, at 2560x1440, 1440x900 and 390x844. Pages are shot whole.

| State                     | Frames                                     | What it shows                                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list-all-roles`          | 2560 light and dark; 1440 light; 390 both  | «Ждёт вас» for an author, voter and administrator: the acts first, the news last and quieter. Below, twelve budgets; «Летний поток» has articles past their term, one whose term runs and two times to reconsider |
| `list-member`             | 2560 light; 1440 light and dark; 390 light | The same for a voter: a reply to their objection with the time left, votes, and a term that is over while the answer is due                                                                                       |
| `board-voter`             | 1440 light; 390 dark                       | Seven articles, none answered by the reader                                                                                                                                                                       |
| `board-objector`          | 2560, 390 light                            | The author replied to the reader's objection, and there is time to reconsider; another objection came after the reader's yes                                                                                      |
| `board-author`            | 2560 dark; 1440 light                      | The same budget for its author: an objection waits for a reply                                                                                                                                                    |
| `board-admin-author-left` | 1440 dark; 390 light                       | The author is no longer a member: an administrator is asked for another one                                                                                                                                       |
| `board-author-left`       | 1440 light                                 | The same budget for a voter, who is told that an administrator appoints another author                                                                                                                            |
| `board-too-few`           | 2560, 1440 light; 390 dark                 | Three voters left, and the active ones cannot make a majority: said once, with the way out and, for a reader who may not cancel, who may                                                                          |
| `board-term-over`         | 1440, 390 light                            | The term is over without a majority: the author has three ways on                                                                                                                                                 |
| `board-silent`            | 2560 dark; 1440 light                      | Nine voters, most of them silent: a few names and the rest on a press                                                                                                                                             |

`list-controls-{hover,focus-visible,active}-{light,dark}.png`: «Создать» and the first entry of «Ждёт вас», each state forced through CDP
(`CSS.forcePseudoState`), both controls at once.

Not captured, covered by unit tests: nothing waits for the reader, no overall limit, and no budgets.
