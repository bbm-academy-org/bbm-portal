# #801: budget approval open to the team

The task's own stand (`next dev`, database `platform_801`), signed in through the dev IdP. `bbm-test` is «Алексей Тестов» there,
a `platform-admin` and the author of two of the budgets; `bbm-member` is «Мария Проверкина», an ordinary member who votes. The other
people, the projects and every amount are invented. The frames were taken by a one-off Playwright script; the dev server's own badge
is hidden.

The files are `<state>-<width>-<theme>.png`, at 2560x1440, 1440x900, 820x1180 and 390x844. Pages are shot whole, except `after-link`.

| State         | Frames                                     | What it shows                                                                                                    |
| ------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `dashboard`   | 2560, 1440, 820, 390 light; 2560, 390 dark | «Бюджет BBM» with a limit: «Бюджеты» in the navigation, the two links in the header, the rules as the last block |
| `no-limit`    | 2560, 1440, 820, 390 light                 | The same page without a limit: the rules and both links are still there                                          |
| `after-link`  | 2560, 1440, 390 light                      | The window after a click on «Правила согласования»: the rules at its top                                         |
| `collapsed`   | 1440 light                                 | The rules collapsed                                                                                              |
| `budgets`     | 2560, 1440, 820, 390 light                 | The list: «Летняя школа 2027» on the vote, «Онлайн-практикум, весна 2027» a draft, «Подкаст, зима 2027» approved |
| `draft`       | 2560, 1440, 390 light                      | The draft, opened by its author; the link to the rules stands under the title                                    |
| `vote`        | 2560, 1440, 390 light                      | The open vote with an objection that waits for the author                                                        |
| `approved`    | 1440 light                                 | The approved budget, read by an administrator: nothing on it offers a change, «Сменить автора» included          |
| `admin-index` | 2560, 1440, 820, 390 light                 | «Настройки согласования» in the menu and in the index of the administration, for a `platform-admin`              |

`controls-{hover,focus-visible,active}-1440-{light,dark}.png`: the header links of the dashboard, each state forced through CDP
(`CSS.forcePseudoState`), all at once.
