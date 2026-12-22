# #788: the open vote on a budget

The task's own stand (`next dev`, database `platform_788`), on the code of commit `50fd95de`. Every budget, amount and person is
invented; the suffix after a name belongs to the run. The frames were taken by a one-off Playwright script; the dev server's own
badge is hidden.

Each state has six frames, `<state>-{2560,1440,390}-{light,dark}.png`, at 2560x1440, 1440x900 and 390x844. `open-voter` and
`open-author-objection` also have 820x1180. Pages are shot whole; the sheet and the dialogs as the window shows them.

| State                        | What it shows                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `draft-open-sheet`           | «Открыть голосование»: the last day, its range, and what opening fixes                    |
| `open-voter`                 | A voter who has not answered; the four states of an open article side by side             |
| `open-author-objection`      | The author, from whom a reply to an objection is awaited                                  |
| `open-objector-replied`      | The objector whose objection the author has answered, with the time to reconsider running |
| `open-member-without-vote`   | The same vote for a member outside the list                                               |
| `partly-in-force`            | Four articles have passed and are in force, four are open; the two greens of the ribbon   |
| `past-term-open`             | The term is over and one article stays open, with what it waits for                       |
| `confirm-pass-whole`         | The question before «Согласен со всем бюджетом» makes every article pass                  |
| `confirm-pass-one`           | The same before an answer to one article                                                  |
| `over`                       | Everything has passed: the result                                                         |
| `cancel-confirm-partly`      | The question before cancelling, with articles in force                                    |
| `cancelled-partly-in-force`  | After it: what stays in force, and what each article left out was still waiting for       |
| `cancel-confirm-nothing`     | The question before cancelling, with nothing in force                                     |
| `cancelled-nothing-in-force` | After it: the budget is a draft again                                                     |

`primary-{rest,hover,focus-visible,active}-{light,dark}.png`: the primary control «Согласен со всем бюджетом», each state forced
through CDP (`CSS.forcePseudoState`).

Not captured: the questions before «Снимаю возражение» and before a reply that makes an article pass, cancelling by an
administrator, and a vote ended by the end of the budget's period.
