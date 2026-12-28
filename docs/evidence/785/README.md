# #785: the draft of a budget on a tablet

The task's own stand (`next dev`, database `platform_785`), a session of a seeded member, a one-off Playwright script. Every budget,
article and amount is invented. The files are `<state>-<width>-<theme>.png`; pages are shot whole. An article takes its colours from its
id, so they differ between the runs. The round badge at the lower left is the dev server's.

| State      | Frames                         | What it shows                                                                                            |
| ---------- | ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `before`   | 768, 820, 1024 light           | The table scrolls sideways at 768 and 820; «Откуда» and «Куда» lose their names at all three             |
| `after`    | 768, 820, 1024 light; 820 dark | Cards at 768 and 820, the table at 1024; both places of the move form with the name and the amount       |
| `after`    | 390, 1440, 2560 light          | The accepted widths: every cell, field and button of the table and the form stands where it stood before |
| `refused`  | 768 light                      | Refused entries in the form, in a percentage and in an amount, each with its offer                       |
| `spending` | 768 light, the table only      | An article with spending and the warning that the amount does not cover it                               |
