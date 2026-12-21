# #769: the vote on a budget and its result

The task's own stand (`next dev`, database `platform_769`). The code is that of commit `6ccffd8d`; `answering`,
`author`, `no-vote`, `objections` and `primary` were taken just before it, and it changes nothing at their widths.
Every budget, amount and person is invented. The frames were taken by a one-off Playwright script; the dev server's
own badge is hidden.

Each state has six frames, `<state>-{2560,1440,390}-{light,dark}.png`, at 2560x1440, 1440x900 and 390x844. Pages are
shot whole from their top; `form`, `sheet`, `objections` and `ending` are shot as the window shows them.

| State           | What it shows                                                                                                    |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `draft-ready`   | The author's draft that can go to a vote: who votes today, how many votes an article needs, the times            |
| `draft-blocked` | The same with 40 000 ₽ left over: what is still to do and the two ways out                                       |
| `vote`          | A voter who has not answered: the four answers per article and the word on the whole budget                      |
| `no-vote`       | The same vote for a member outside the list: no answers, one line with the reason                                |
| `form`          | «Возражаю» with its reason being typed                                                                           |
| `sheet`         | «Согласен, кроме…»: everything agreed with, one article objected to                                              |
| `objections`    | The author's side of the objections: without a reply, with a rejected one, with one waiting                      |
| `author`        | The whole page of the author, with «Отозвать» and «Перенести срок»                                               |
| `ending`        | Two voters: the question before the answer that ends the vote                                                    |
| `answering`     | The deadline has passed and the objections are being answered                                                    |
| `result`        | The result by time: the money in force, «Не согласовано», the reason per article, «Итог по сроку» in the history |
| `withdrawn`     | A withdrawn vote: no result, nothing in force, the answers kept                                                  |

`primary-{rest,hover,focus-visible,active}-{light,dark}.png`: the primary control «Согласен со всем бюджетом», each
state forced through CDP (`CSS.forcePseudoState`).

Not captured: the times marked as earlier ones after the settings have changed (it would change the settings of the
whole stand). `tests/unit/finance-budget-round.spec.ts` holds it.
