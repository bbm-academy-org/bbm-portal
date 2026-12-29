# #760: «Роли в проектах»

The task's own stand (`next dev`, database `platform_760`), signed in through the dev sign-in as the test user `bbm-test`, an administrator.
Every person and record is invented. Two votes are the smallest number in the settings. «Doctor School» has two voters, «BBM Academy» one, «Портал BBM» nobody. The frames were taken by a one-off Playwright script during the walk; the dev server's own badge is hidden.

The files are `<state>-<width>.png`, at 2560x1300, 1440x900, 820x900 and 390x844. The page is shot whole; an open panel is shot as the reader sees it. The date fields are drawn by the script's browser, in its own format.

| State                                                   | What it shows                                                                                      |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `default`                                               | Enough voters, too few, and a project without roles; BBM as a whole above them                     |
| `ended-cancelled`                                       | The past records unfolded: one cancelled with its reason, one ended                                |
| `add`, `select-open`, `add-empty-fields`                | The adding panel as it opens, its list of people, and what it says when nothing was chosen         |
| `second-chosen`                                         | One person added, the next one chosen: the closing button says that this person would not be added |
| `added`                                                 | Two people added in a row and the voters counted again, above the buttons                          |
| `duplicate`                                             | The same record a second time: accepted, told, and still one vote                                  |
| `after-adding`, `toast`                                 | The page behind the closed panel, and after the repeated record was cancelled                      |
| `end`, `end-too-early`, `cancel`                        | Ending, a last day before the first, and cancelling                                                |
| `refusal`                                               | Another administrator cancelled the record first: the server's words, and what was typed kept      |
| `namesakes`                                             | Two members with one name: their records carry the sign-in address                                 |
| `namesakes-end`, `namesakes-select`, `namesakes-chosen` | The same two in the ending panel, in the list of people, and one of them chosen                    |

`compare-1440`, `compare-390` and `compare-open-1440` put the three panels beside the two forms of the budgets they were modelled on, «Сменить автора бюджета» and «Новый бюджет», at the same scale.
