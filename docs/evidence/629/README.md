# Evidence — #629, the average tags of «Расход по месяцам»

Two sets of frames, both at code head `e9089b45`.

**Live stand.** Port 3006, branch DB `platform_629` (migrated and seeded by `pnpm dev:db:branch`,
which includes the synthetic budget of `tools/platform/budget-dashboard-seed.ts`), signed in
through the dev Zitadel as `bbm-member`, a plain platform member. Full-page frames at 1440×900 and
390×844, in light and in dark (the `.dark` class on the document root), plus the chart card alone.
On this seed the two averages sit far apart (gross 612 033 ₽, net −54 633 ₽): those frames show the
mockup placement (gross tag on its line, net tag below its own line) and the real caption
«за 3 мес.: авг–окт», which fits the gutter. No frame scrolls sideways (0 px overflow at 390).

**Close averages.** The seed cannot produce averages a few pixels apart, so this case is a
component-level render of `MonthlyBurnChart` (`react-dom/server`, Playwright at 2×, both
geometries) with real-shaped data: gross 417 200 ₽ vs net 408 600 ₽. «Before» is `eed670ea`
(origin/main). Theme colours there are light-mode stand-ins for the `--chart-*` tokens.

| Frame                                       | What it shows                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| `budget-{desktop,mobile}-{light,dark}.png`  | The whole dashboard on the live stand                                           |
| `monthly-{desktop,mobile}-{light,dark}.png` | The monthly chart card alone: far-apart averages, mockup placement, the caption |
| `monthly-burn-close-averages-before.png`    | Close averages before: «ср. чистый» drawn over «417 200 ₽»                      |
| `monthly-burn-close-averages-after.png`     | Close averages after: the net tag stacked a full tag under the gross one        |
