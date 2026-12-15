# #704: the budget header with its verdict

## The stand

`capture.ts` took the `budget-*` frames on the task's own stand (`http://localhost:3002/p/finance/reports/budget`,
database `platform_704`, the dev seed, signed in as the plain member `bbm-member`). At 390, 768, 1280, 1440, 1920 and
2560 px, in roubles and in dollars, it also checks that no text runs off the page or out of its card and that no two
labels of a chart overlap: all twelve pass. The dev server's own badge is hidden in the frames.

| Frame                                           | What it shows                                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `budget-2560-light.png`, `budget-2560-dark.png` | The owner's main screen: the band, five figures in one row, the result over the waterline, the runway |
| `budget-1440-light.png`, `budget-1440-dark.png` | The same on a laptop                                                                                  |
| `budget-390-light.png`, `budget-390-dark.png`   | A phone: the investment tile takes the full width, the other four stand in pairs                      |

The stand is in the red state. By hand: 5 000 000 − 4 010 050 = 989 950 ₽ left, − 291 039,83 approved = 698 910,17 ₽ free,
÷ 495 167 ₽ (the three-month average, above November's 293 000 ₽) = 1,41, shown as 1,4 months, so the limit ends at the
end of January 2027. The net result is 2 000 000 − 4 010 050 = −2 010 050 ₽.

## The states: SYNTHETIC component renders, not stand data

A stand shows one state at a time. `states.ts` feeds made-up operations, the same book as the approved frame, to the
shipped `buildBudgetDashboard`, renders the shipped `BudgetHeader` and `WaterlineSvg` from the result inside the stand
page, and shoots it at 2560 px. Every figure is the shipped function's; every input amount is invented.

| Frame                              | State                                                                                                                                                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `state-loss-2560-{light,dark}`     | «убыток»: no income at all, the limit ends in under three months                                                                                                                                          |
| `state-level-2560-{light,dark}`    | «выравниваемся»: the loss shrank two months running                                                                                                                                                       |
| `state-plus-2560-{light,dark}`     | «плюс»: income above spend, more than half a year of limit                                                                                                                                                |
| `state-windfall-2560-{light,dark}` | «убыток» over a result of +1 500 000 ₽: one large income in July, losses since. The figure is in normal ink without the badge; the band and the line stay red. The approved frame does not draw this case |
| `state-none-2560-{light,dark}`     | No verdict: the budget started this month. The approved frame does not draw this state                                                                                                                    |
