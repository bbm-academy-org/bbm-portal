# #770: a new amount inside the vote, and starting over

The task's own stand (`next dev`, database `platform_770`). Every budget, amount and person is
invented; the suffix after a name belongs to the run and makes names longer than real ones. The budgets are those of the e2e support
file. The frames were taken by a one-off Playwright script; the dev server's own badge is hidden.

The code the frames show: `5b03abfe` for the states marked with an asterisk, retaken after the UX findings; `f60b86da` for
`sheet-vote-cancelled`; `a4321921` for `details-stale` and `except-changed-amount`; `ee22b940` for the rest, whose screens have not changed since.

The files are `<state>-<width>-<theme>.png`, at 2560x1440, 1440x900 and 390x844. Pages are shot whole; the sheets as the window shows
them.

| State                       | Frames                               | What it shows                                                                                                                      |
| --------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `sheet-first` *             | 1440 light and dark; 390 light       | «Изменить сумму» as it opens, with nothing free: the amount can only go down; the hint says that 0 takes the article out           |
| `sheet-lower` *             | 1440 light                           | The amount lowered with the slider: the difference and what is left                                                                |
| `sheet-with-free` *         | 1440 light                           | Another article, with 80 000 ₽ free: its amount can go up                                                                          |
| `sheet-more-than-free` *    | 1440 light and dark; 390 light       | More than there is, refused at the field                                                                                           |
| `sheet-no-reason` *         | 1440 light; 390 dark                 | Sent without a reason                                                                                                              |
| `sheet-zero`                | 1440 light and dark; 390 light       | Zero: the act becomes «Снять статью с голосования»                                                                                 |
| `sheet-late-term` *         | 1440 light and dark; 390 light       | The warning about a new term too near the end of the period; it refuses nothing                                                    |
| `sheet-vote-cancelled`      | 1440 light; 390 dark                 | The vote was cancelled while the sheet was open: the refusal, what was entered, nothing to send                                    |
| `toast-changed`             | 2560 light                           | Right after the change: the toast                                                                                                  |
| `changed-author` *          | 2560 light and dark; 1440, 390 light | Scenario 5 for the author: 120 000 ₽ on the vote anew, 80 000 ₽ «Не распределено»                                                  |
| `changed-voter` *           | 2560 light and dark; 1440, 390 light | The same vote for one whose objection was to the earlier amount; another article is taken out                                      |
| `stale-page` *              | 1440 light; 390 dark                 | An answer from a page older than the change: refused, with the new amount in view                                                  |
| `taken-out-author` *        | 2560 light and dark; 1440, 390 light | An article taken out of the vote                                                                                                   |
| `past-term-changed` *       | 2560 light                           | The first term is over; the board names the term that still runs, that of the changed article                                      |
| `accepted-1120000`          | 2560 light and dark; 1440, 390 light | Scenario 5 after the term: 1 120 000 ₽ in force, «Утверждён»                                                                       |
| `cancelled-partly-in-force` | 2560 light; 1440 dark                | Scenario 12: cancelled at 1 000 000 ₽, the 200 000 ₽ of the article left out are «Не распределено»                                 |
| `period-ended`              | 2560 light; 390 dark                 | Scenario 12: the period ended with an article open, «Закрыт»                                                                       |
| `cancelled-author` *        | 2560 light and dark; 1440, 390 light | Scenario 11: cancelled with nothing in force: 1 060 000 ₽ were on the vote, of 1 200 000 ₽, and «Исправить и предложить снова»     |
| `cancelled-voter` *         | 2560 dark                            | The same for a voter, who has no such act                                                                                          |
| `new-draft` *               | 2560 light and dark; 1440, 390 light | The draft after starting over: the previous lines and last amounts                                                                 |
| `details-form`              | 1440 light and dark; 390 light       | «Название и период» of a draft                                                                                                     |
| `details-stale`             | 1440 light; 390 dark                 | The same form after somebody else changed the draft: refused, what was typed stays, and the saved draft can be loaded              |
| `except-changed-amount`     | 1440 light; 390 dark                 | «Согласен, кроме…» with an answer prepared for an amount that has changed since                                                    |
| `earlier-votes` *           | 2560, 1440, 390 light                | The cancelled vote, opened below the new draft: its sum, the former amount, why it changed, and the former objections with a reply |
| `left-out-and-free`         | 2560 light and dark; 1440, 390 light | An article left out and money of no article: two sums, two names                                                                   |
| `before-left-out-and-free`  | 2560 light                           | The same state before `84c6c132`: «Не распределено» named both 200 000 ₽ and the free 80 000 ₽                                     |

`act-{send,take-out,start-over,link}-{rest,hover,focus-visible,active}-{light,dark}.png`: the primary control of the sheet, its
destructive form at zero, the primary act after a cancelled vote, and the quiet link in a row, each state forced through CDP
(`CSS.forcePseudoState`).

Not captured, covered by unit tests: a check without an answer, the refusal as a toast, and the short waiting texts «Считаем новый
срок…», «Отправляем…» and «Снимаем…».
