# #704: the budget header with its verdict

## The stand

The `budget-*` frames show the task's own stand (`http://localhost:3002/p/finance/reports/budget`, database
`platform_704`, the dev seed, signed in as the plain member `bbm-member`) at the code head `ba30867a`. A one-off script
with the sign-in of `capture.ts` took them. `capture.ts` itself ran at the same head: at 390, 768, 1280, 1440, 1920 and
2560 px, in roubles and in dollars, it checks that no text runs off the page or out of its card and that no two labels of
a chart overlap, and all twelve pass. The dev server's own badge is hidden in the frames.

| Frame                                           | What it shows                                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `budget-2560-light.png`, `budget-2560-dark.png` | The owner's main screen: the band, five figures in one row, the result over the waterline, the runway |
| `budget-1440-light.png`, `budget-1440-dark.png` | The same on a laptop                                                                                  |
| `budget-390-light.png`, `budget-390-dark.png`   | A phone: the investment tile takes the full width, the other four stand in pairs                      |

The stand is in the red state. By hand: 5 000 000 − 4 010 050 = 989 950 ₽ left, − 291 039,83 approved = 698 910,17 ₽ free,
÷ 495 167 ₽ (the three-month average, above November's 293 000 ₽) = 1,41, shown as 1,4 months, so the limit ends at the
end of January 2027. The net result is 2 000 000 − 4 010 050 = −2 010 050 ₽.

## The other pages the KPI tile changes

`kpi-tile.tsx`, `amount.tsx` and `ranked-bars.tsx` are shared, so these pages were shot too: the same stand, member and
head `ba30867a`, each at 2560 px light and dark and at 390 px light. The people and companies in them are the dev seed's.

| Frame                                                       | What it shows                                                                      |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `overview-{2560-light,2560-dark,390-light}.png`             | `/p/finance`: four tiles without a tone, and the ranked bars of «Куда ушли деньги» |
| `requests-{2560-light,2560-dark,390-light}.png`             | `/p/finance/requests`: the queue's tiles, «Последняя заявка» without its chip      |
| `requests-liabilities-{2560-light,2560-dark,390-light}.png` | The same page, «Обязательства»: the one tile with the total                        |
| `market-rate-{2560-light,2560-dark,390-light}.png`          | `/p/finance/reports/market-rate`: the good, warn and bad chips                     |

`/p/finance/operations` uses only variants of the amount and the chip that did not change, so it has no frame here.

### SYNTHETIC: the alarm border and the chips

The seed calls for neither the border nor a chip in a tile's label row. For these frames the class names `KpiTile` and
`KpiChip` render were injected into the live page in the browser; nothing was written to the database. They show the look,
not that the page picks the state: the figures beside them are the seed's and do not match it. Top of the page only.

| Frame                                                     | What was injected                                                                    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `synthetic-overview-{2560-light,2560-dark,390-light}.png` | The alarm border on «Остаток лимита», the chip «не рассчитано» on «На счетах сейчас» |
| `synthetic-requests-{2560-light,2560-dark,390-light}.png` | The chip «новых за сутки: 12» on «Последняя заявка»                                  |

### Not captured

- The alarm border and the chips «не рассчитано» and «новых за сутки» on real data.
- The note «лимит занят одобренными заявками» on the overview's limit tile.
- Hover states.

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
