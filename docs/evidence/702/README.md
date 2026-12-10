# #702 — budget dashboard defects: evidence

Captured by `capture.ts` (this folder) on the session's own stand: `PORT=3000 pnpm dev` in
`.claude/worktrees/702`, branch DB `platform_702` (`pnpm dev:db:branch`, dev seed with its budget
dashboard ledger), Bank of Russia rates synced with `pnpm platform:finance:fx:sync --from 2026-05-01`.
Signed in as the dev IdP's human test user. `findings.txt` is the script's own measurements.

| Frame                                                  | Defect                    | What it shows                                                                              |
| ------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------ |
| `before-01-header--desktop--light.png`                 | 1 — no way back           | the old muted «Финансы / Отчёты» crumb                                                     |
| `01-header--desktop--light.png`                        | 1                         | «← Финансы» back link above the title, to `/p/finance`                                     |
| `before-02-detail-table--{desktop,phone}--light.png`   | 2 — table renders crooked | the sheet stuck at 384 px, the table (6 × 150 px) clipped at its edge — amounts off screen |
| `02-detail-table--{desktop,phone}--{light,dark}.png`   | 2                         | the table inside the sheet, amounts right-aligned; on a phone two columns                  |
| `03-counterparties--{desktop,phone}--{light,dark}.png` | 3 — counterparties grey   | unchanged by this PR; see the PR body for the mechanism                                    |
| `04-eur--{desktop,phone}--{light,dark}.png`            | 4 — no € figures          | the dashboard in EUR (`?currency=EUR`)                                                     |

The € frames prove the page renders in EUR end to end; they do NOT reproduce prod's cause on their
own, because the dev seed registers EUR in `core.finance_currency` and prod does not. The prod
cause is pinned by the unit test «knows the minor units of every fixed candidate the ledger does not
register» in `tests/unit/finance-budget-display-currency.spec.ts`.

Measured (`findings.txt`): table right edge 1974 px vs sheet 1440 px before, 1423 vs 1440 after
(desktop); 1016 vs 390 before, 373 vs 390 after (phone).
