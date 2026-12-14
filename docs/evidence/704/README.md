# #704: the budget header, variant «Б»

`capture.ts` took the `budget-*` frames on the task's own stand (`http://localhost:3000/p/finance/reports/budget`,
database `platform_704`, the dev seed, signed in as the plain member `bbm-member`). It also checks that no text runs
out of its card or off the page at 390, 768, 1280, 1440, 1920 and 2560 px, in roubles and in dollars: all twelve fit.
The dev server's own badge is hidden in the frames.

| Frame                                           | What it shows                                                                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `budget-2560-light.png`, `budget-2560-dark.png` | The owner's main screen: five figures in one row, the loss over the waterline beside the runway, then the period part. |
| `budget-1440-light.png`, `budget-1440-dark.png` | The same on a laptop.                                                                                                  |
| `budget-390-light.png`, `budget-390-dark.png`   | A phone: the investment tile takes the full width, the other four stand in pairs.                                      |
| `zero-income-1440-light.png` (component render) | Income at zero with the word «дохода нет». The stand's seed has income, so this state is not on the stand.             |

`zero-income.ts` made the last frame: it renders the shipped `BudgetHeader` and `WaterlineSvg` with synthetic figures
inside the stand page, so the styles and the width are the page's and the numbers are not anyone's data.

The figures on the stand reconcile by hand: 2 000 000 − 4 010 050 = −2 010 050 ₽ (net result);
5 000 000 − 4 010 050 = 989 950 ₽ left, − 291 040 approved = 698 910 ₽ free, ÷ 495 167 ₽ a month ≈ 1,4 months.
