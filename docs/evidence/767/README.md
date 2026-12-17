# #767: the draft board of a budget

The task's own stand (`next dev`, database `platform_76702`) at commit `e8c6ec54`: every frame was taken anew on that
code, after the light palette and the smooth drag. Every budget, article and amount is invented, and the people are the dev
seed's. The frames were taken by a one-off Playwright script; the dev server's own badge is hidden. The seed has approved requests in EUR and USDT without a rate, so «обещано» of one
article is honestly «не посчитано».

Each state has six frames, `<state>-{2560,1440,390}-{light,dark}.png`, at 2560x1440, 1440x900 and 390x844. Pages are
shot whole from their top, so «Последнее перемещение» stands in its place above the rows; in the window it stays in
sight along them. Sheets, dialogs and the drag are shot as the window shows them.

| State             | What it shows                                                                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `list`            | The list of budgets with «Создать», for a member with `finance-approve`                                  |
| `list-reader`     | The same list for a plain member: no «Создать»                                                           |
| `create`          | The creation form                                                                                        |
| `create-errors`   | The form sent empty                                                                                      |
| `create-refused`  | The server refuses days another budget has taken                                                         |
| `board`           | The board of its author, saved: ten lines, one below what is spent, two articles outside                 |
| `board-reader`    | The same draft for another member: no controls                                                           |
| `thirteen`        | Thirteen articles: amounts with kopecks, long names, four at zero                                        |
| `thirteen-reader` | The same draft for another member: the same colours, no controls                                         |
| `narrow-chosen`   | The same draft with an article selected that is too narrow for a label                                   |
| `empty`           | A draft without a total, for an administrator who is its author                                          |
| `no-lines`        | A total and no article yet                                                                               |
| `one-line`        | One article that holds everything                                                                        |
| `drag`            | An edge of the ribbon held in the middle of a drag: the treemap still stands at the old amounts          |
| `moved`           | After a move: both sides before and after in the toolbar of the table, with «Отменить», unsaved          |
| `refusals`        | Four refusals at once, each under its own field: the total, a row's amount, a row's percentage, the form |
| `over-limit`      | A total above the free rest of the overall limit: a warning, no refusal                                  |
| `all-articles`    | Every article of the directory is in the budget                                                          |
| `stale`           | The second of two windows: the save is refused, what was typed stays                                     |
| `server-refusal`  | The server refuses a save in its own words. SYNTHETIC: the answer was substituted in the browser         |
| `no-answer`       | The server does not answer. SYNTHETIC: the request was dropped in the browser                            |
| `author-sheet`    | «Сменить автора», for an administrator                                                                   |
| `author-error`    | The same sheet sent empty                                                                                |
| `author-unsaved`  | The same sheet when the administrator is the author and has unsaved changes                              |
| `delete`          | The confirmation of «Удалить черновик»                                                                   |
| `dashboard`       | `/p/finance/reports/budget` after the merge: it shares the reading of the approved requests              |

`save-{rest,hover,focus-visible,active}-{light,dark}.png`: the primary control «Сохранить черновик», each state forced
through CDP (`CSS.forcePseudoState`). On hover and press the kit's primary button falls to a contrast of 3.7 to 4.1.

Not captured, because the portal cannot reach them yet: a budget without a draft, and any state but «Черновик».
