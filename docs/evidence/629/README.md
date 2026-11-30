# Evidence — #629, the average labels of «Расход по месяцам»

Component-level frames of `MonthlyBurnChart` (`src/app/(platform)/p/finance/reports/budget/BudgetCharts.tsx`),
rendered server-side with `react-dom/server` and captured with Playwright at 2× scale, both
geometries side by side (`CHART_WIDTH.wide` 510 and `CHART_WIDTH.narrow` 360). «Before» is the
component at `eed670ea` (origin/main), «after» is this PR's head. The data is real-shaped: six
months of ~0.4 M ₽ burn with few refunds, so the gross average (417 200 ₽) and the net average
(408 600 ₽) sit a few pixels apart — the case prod showed. Theme colours are light-mode stand-ins
for the `--chart-*` tokens; the frames judge label placement, not palette.

| Frame                                    | What it shows                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `monthly-burn-close-averages-before.png` | «ср. чистый» is drawn on top of «417 200 ₽» (and, in the narrow geometry, the two tags merge into one block)                         |
| `monthly-burn-close-averages-after.png`  | The two tags stacked a full tag apart (label over value, 32 viewBox units), the caption under the lower one; both geometries legible |
