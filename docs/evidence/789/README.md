# #789: the board of the open vote

The task's own stand (`next dev`, database `platform_789`), on the code of commit `49f6a74b`. Every budget, amount and person is
invented; the suffix after a name belongs to the run, and it makes the names of articles longer than real ones. The frames were
taken by a one-off Playwright script; the dev server's own badge is hidden.

The files are `<state>-<width>-<theme>.png`, at 2560x1440, 1440x900, 820x1180 and 390x844. Pages are shot whole; the sheet and the
dialogs as the window shows them.

| State                  | Frames                                    | What it shows                                                                                  |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `open-voter`           | 2560 light and dark; 1440, 820, 390 light | A voter with two articles to answer; money in force beside money on the vote; three objections |
| `open-author`          | 2560 light and dark; 1440, 820, 390 light | The same vote for the author, from whom one reply is awaited; each objection has its own state |
| `confirm-lift`         | 2560 light and dark                       | The question before «Снимаю возражение» makes the article pass                                 |
| `confirm-reply`        | 2560 light and dark                       | The question before a reply that makes the article pass                                        |
| `cancel-administrator` | 2560 light and dark                       | An administrator cancels after the usual term                                                  |
| `period-ended`         | 2560 light and dark; 390 light            | A vote ended by the end of the budget's period, with one article in force                      |
| `open-sheet-late-term` | 2560 light and dark                       | «Открыть голосование» with the warning about a term too near the end of the period             |

Not captured: a changed amount with its reason and a term of an article's own, which no act can produce before #770 (unit tests cover
them). The other states of the vote are unchanged in layout and stand in [`docs/evidence/788/`](../788/README.md), with the older
wording «Отозвать».
