# #789: the board of the open vote

The task's own stand (`next dev`, database `platform_789`), on the code of commit `ce891d09`. Every budget, amount and person is
invented. The frames were taken by one-off Playwright scripts; the dev server's own badge is hidden. `confirm-*`,
`cancel-administrator`, `period-ended` and `open-sheet-late-term` are of the earlier `0ae3426a`, and `cancelled-*` and
`list-with-accepted` of the later `068f17e7`. What changed between these commits alters nothing the other frames are here to show.

Two sets of data stand behind them. `open-*`, `confirm-*`, `cancel-administrator` and `period-ended` use the budgets of the e2e
support file: the suffix after a name belongs to the run, and it makes the names of articles longer than real ones. The rest use
the acceptance budgets of the stand. Two of those states were reached by acts in the browser: `cancelled-partly-in-force` by
cancelling an open vote, `accepted` by opening a draft and having its four voters agree.

The files are `<state>-<width>-<theme>.png`, at 2560x1440, 1440x900, 820x1180 and 390x844. Pages are shot whole; the sheet and the
dialogs as the window shows them.

| State                        | Frames                                    | What it shows                                                                                  |
| ---------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `open-voter`                 | 2560 light and dark; 1440, 820, 390 light | A voter with two articles to answer; money in force beside money on the vote; three objections |
| `open-author`                | 2560 light and dark; 1440, 820, 390 light | The same vote for the author, from whom one reply is awaited; each objection has its own state |
| `confirm-lift`               | 2560 light and dark                       | The question before «Снимаю возражение» makes the article pass                                 |
| `confirm-reply`              | 2560 light and dark                       | The question before a reply that makes the article pass                                        |
| `cancel-administrator`       | 2560 light and dark                       | An administrator cancels after the usual term                                                  |
| `period-ended`               | 2560 light and dark; 390 light            | A vote ended by the end of the budget's period, with one article in force                      |
| `open-sheet-late-term`       | 2560 light and dark                       | «Открыть голосование» with the warning about a term too near the end of the period             |
| `past-term-open`             | 2560 light and dark; 1440, 390 light      | The term is over and four articles stay open; «голосование идёт и после срока» beside the date |
| `cancelled-partly-in-force`  | 2560 light and dark; 1440, 390 light      | A cancelled vote with one article in force; the money of the others is «Не распределено»       |
| `cancelled-nothing-in-force` | 2560 light and dark; 1440, 390 light      | A cancelled vote with nothing in force                                                         |
| `accepted`                   | 2560 light and dark; 1440, 390 light      | Every article has passed                                                                       |
| `list`                       | 2560 light and dark; 1440, 390 light      | The list of budgets: on the vote, approved in part, draft; a cancelled vote has both its chips |
| `list-with-accepted`         | 2560, 390 light                           | A budget approved whole; one cancelled in part, with both chips and 390 000 ₽, as on its board |

Not captured: a changed amount with its reason and a term of an article's own, which no act can produce before #770 (unit tests cover
them).

[`docs/evidence/788/`](../788/README.md) shows the board as it was before #789, with its older words and figures. The forced states of
the primary control «Согласен со всем бюджетом» stand there: neither the control nor its name has changed since.
