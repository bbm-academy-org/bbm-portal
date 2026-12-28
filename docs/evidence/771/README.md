# #771: the settings of the budget vote

The task's own stand (`next dev`, database `platform_771`), signed in as the test user `bbm-test`, an administrator. The other
administrator in the frames is «Анна Ковалёва», an invented member of the seed. Two project budgets are in force: «Doctor School» with
three voters and «BBM Academy» with five; every amount is invented. The frames were taken by a one-off Playwright script; the dev
server's own badge is hidden.

The files are `<state>-<width>-<theme>.png`, at 2560x1440, 1440x900, 820x1180 and 390x844. Pages are shot whole.

| State      | Frames                          | What it shows                                                                                                 |
| ---------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `default`  | 2560, 1440, 820, 390 light      | The five numbers unchanged, «Сохранить» disabled, and who changed them last or that the defaults are in force |
| `refusal`  | 2560, 820, 390 light; 1440 dark | A usual term above the longest one, told at both fields, and a fraction, told at its own                      |
| `warning`  | 1440 light; 2560, 820, 390 dark | Four voters asked for where «Doctor School» has three: named before saving, and «Сохранить» stays active      |
| `conflict` | 1440, 390 light; 2560, 820 dark | Another administrator saved first: who, what happens to the typed numbers, and the way to load the saved ones |
| `saved`    | 1440 light                      | The toast, and the new author and moment next to the button                                                   |
| `failed`   | 1440 light                      | The settings could not be read (a 500 answered by the script), with a retry                                   |

`controls-{hover,focus-visible,active}-1440-{light,dark}.png`: «Сохранить» and the first field, each state forced through CDP
(`CSS.forcePseudoState`), both controls at once.

In dark, the page outside the administration shell stays white: that is the shell's own and is not changed here.
