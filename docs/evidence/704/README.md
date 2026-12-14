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

`zero-income.ts` made the last frame: it feeds synthetic operations to the shipped `buildBudgetDashboard`, renders the
shipped `BudgetHeader` and `WaterlineSvg` from the result inside the stand page, and shoots it. The styles and the width
are the page's; every figure, the runway included, is the shipped function's.

The rows of the runway panel give its headline by hand:

- the stand, where the trailing average is the higher burn: 5 000 000 − 4 010 050 = 989 950 ₽ left, − 291 040 approved =
  698 910 ₽ free, ÷ 495 167 ₽ (average of three months) = 1,41, shown as 1,4;
- the zero-income frame, where the last month is the higher burn: 1 800 000 − 200 000 = 1 600 000 ₽ free, ÷ 650 000 ₽
  (November) = 2,46, rounded down to 2,4.

The net result on the stand: 2 000 000 − 4 010 050 = −2 010 050 ₽.
