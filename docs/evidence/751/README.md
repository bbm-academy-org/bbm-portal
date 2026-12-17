# Evidence — #751, the labels of «Платежи впереди»

`/p/finance` on the implementer's dev stand: branch database `platform_751`, the standard dev seed, signed in as `bbm-test`.
Playwright, headless Chromium, taken by `capture.ts` (read only). The code is this folder's own commit.

- `overview-{2560-light,2560-dark,390-light}.png` — the whole page. `panel-*.png` — the same panel alone.
- First row, seed request `req-fx-05`: paid from a company account, approved by nobody — «оплачена 31.08.2026, не проведена».
  The rows under it are approved requests with their decision date.
- The «К оплате» tile still counts 8 requests in stage `pay` and 11 awaiting a decision.

The requests awaiting a decision are not in the frames: the 8 requests in stage `pay` come first, and the panel shows at most 5 rows;
from 1280 px up it shows only those that fit whole beside the accounts: 3 here, at 2560 px too.
Their chip is unchanged and covered by `tests/unit/finance-overview-{view,page}.spec.ts`.

Measured by `capture.ts` at 360, 390, 1280 (the panel's narrowest column beside the accounts, 333 px), 1440 and 2560 px: every label is
on one line, the smallest gap between the new label and its amount is 29 px (at 360 px), and nothing overflows.
