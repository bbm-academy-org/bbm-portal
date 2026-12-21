# #769: the vote on a budget and its result

The task's own stand (`next dev`, database `platform_769`), all frames retaken in review round 2 on the code of commit `25c5ef2a`.
Every budget, amount and person is invented. The frames were taken by a one-off Playwright script; the dev server's
own badge is hidden.

Each state has six frames, `<state>-{2560,1440,390}-{light,dark}.png`, at 2560x1440, 1440x900 and 390x844. Pages are
shot whole from their top; `form`, `sheet`, `objections`, `reply`, `reaction` and the open dialogs are shot as the window shows them.

| State                 | What it shows                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `draft-ready`         | The author's draft that can go to a vote: who votes today, how many votes an article needs, the times                                          |
| `draft-blocked`       | The same with 40 000 ₽ left over: what is still to do and the two ways out                                                                     |
| `open-confirm`        | «Открыть голосование»: the last day, and what opening fixes                                                                                    |
| `vote`                | A voter who has not answered: the four answers per article and the word on the whole budget                                                    |
| `voted`               | The same voter after «Согласен со всем бюджетом»: the chosen answers, and that they can still be changed                                       |
| `no-vote`             | The same vote for a member outside the list: no answers, one line with the reason                                                              |
| `form`                | «Возражаю» with its reason being typed: the answer is marked as not recorded yet                                                               |
| `sheet`               | «Согласен, кроме…»: everything agreed with, one article objected to                                                                            |
| `objections`          | The author's side of the objections: without a reply, with a rejected one, with one waiting                                                    |
| `author`              | The whole page of the author during a vote: the own vote first, then the line that names what the author owes; «Отозвать» and «Перенести срок» |
| `deadline`            | «Перенести срок» with the days it may move to                                                                                                  |
| `withdraw-confirm`    | The question before a vote is withdrawn                                                                                                        |
| `ending`              | Two voters: the question before the answer that ends the vote                                                                                  |
| `answering`           | The deadline has passed and the objections are being answered                                                                                  |
| `reply`               | The author's form of a reply, reached with «Ответить на возражение»                                                                            |
| `reaction`            | The objector at the reply: «Ответ не снимает возражение» or «Снимаю возражение»                                                                |
| `second-reply`        | The objector after a rejected reply and a further one: only lifting the objection helps now, and silence leaves it standing                    |
| `second-reply-author` | The same moment for the author: nothing is asked of them, and they may still add to the reply                                                  |
| `result`              | The result by time: the money in force, «Не согласовано», the reason per article, «Итог по сроку» in the history                               |
| `withdrawn`           | A withdrawn vote: no result, nothing in force, the answers kept                                                                                |

`primary-{rest,hover,focus-visible,active}-{light,dark}.png`: the primary control «Согласен со всем бюджетом», each
state forced through CDP (`CSS.forcePseudoState`).

Not captured: the question before a lifted objection or a rejected reply that ends the vote (the dialog of `ending` with
other words; `tests/unit/finance-budget-objections.spec.ts` holds it), «Не распределено» once a proposal is over, and the times marked as earlier ones after the settings have changed (it would change the settings of the
whole stand). `tests/unit/finance-budget-round.spec.ts` holds it.
