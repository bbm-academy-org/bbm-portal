# #760: «Роли в проектах»

The task's own stand (`next dev`, database `platform_760`), signed in through the dev sign-in as the test user `bbm-test`, an administrator.
Every person and record is invented. Two votes are the smallest number in the settings. «Doctor School» has two voters, «BBM Academy» one, «Портал BBM» nobody. The frames were taken by a one-off Playwright script during the walk; the dev server's own badge is hidden.

The files are `<state>-<width>.png`, at 2560x1300, 1440x900, 820x900 and 390x844. Pages are shot whole, dialogs as the reader sees them.

| State                            | What it shows                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `default`                        | Enough voters, too few, and a project without roles; BBM as a whole above them                |
| `ended-cancelled`                | The past records unfolded: one cancelled with its reason, one ended                           |
| `add`, `add-empty-fields`        | The form as it opens, and what it says when nothing was chosen                                |
| `second-chosen`                  | One person added, the next one chosen: the closing button says that he would not be added     |
| `added`, `added-at-the-button`   | Two people added in a row and the voters counted again, next to the button on a phone         |
| `duplicate`                      | The same record a second time: accepted, told, and still one vote                             |
| `after-adding`, `toast`          | The page behind the closed form, and after the repeated record was cancelled                  |
| `end`, `end-too-early`, `cancel` | Ending, a last day before the first, and cancelling                                           |
| `refusal`                        | Another administrator cancelled the record first: the server's words, and what was typed kept |

The dates in the fields follow the language of the browser; the script's browser is English.
