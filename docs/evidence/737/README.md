# Evidence — #737, the page of the operations register

**Live stand.** Port 3001, branch DB `platform_737`, seeded by `pnpm dev:seed` and then
`tools/platform/operations-register-stand.ts`: 77 operations, every name and amount invented.
Frames 06 and the 1440 and 390 ones of 07 were signed in through the dev Zitadel. The rest were
retaken with the marks of the kinds, with minted sessions of the same roles: frames 04 as a plain
platform member, the others with all roles. Dark is the `.dark` class on the document root. No frame scrolls
sideways. A frame is one screen (2560×1440, 1440×900, 390×844), except `01-list-full-*`, which
are the whole page, and `12-states-*`, which are a part of the screen at 2560. The frames are of
15 December 2026, except 08.

Frames `01-list-full-*` and 03 were retaken last, after the review: the contribution of 1 October now
names the member who made it. The others show no such row. The space under a group's header is up to
1 px less than in them.

Frames 08 are of 14 December: they use a minted session and the same database with its finance
tables emptied; it was seeded again afterwards. They were not retaken, because the stand's data is
kept for the acceptance.

In frames 12 each state is forced through CDP (`CSS.forcePseudoState`) on the third operation
(«Медиабаза») and on the filter «Счёт». Focus is forced only on what takes it, the operation's name
and the filter; the outline round the row is the row's answer to its name being focused.

| Frame                                                      | What it shows                                                                                                                          |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `01-list-{2560,1440,390}-{light,dark}`                     | The list by month. At 390 the filters are folded and four operations stand whole on the first screen                                   |
| `01-list-full-{2560,1440,390}-{light,dark}`                | The same list, the whole page down to the pager. September goes on over the page, and its header says so                               |
| `02-card-{2560,1440,390}-{light,dark}`                     | An open card: a column at 2560, a sheet over the list below 1700 px                                                                    |
| `03-filters-by-article-card-2560-{light,dark}`             | Three filters, grouped by article, with a card the filters exclude: it says so. A transfer gives its sum once                          |
| `04-reversed-request-payment-{2560,390}-*`                 | A reversed request payment as a plain member sees it: the note and the document's content are closed                                   |
| `05-figure-mode-{2560,1440,390}-{light,dark}`              | The address of one dashboard line: its operations, their sum, and what is left out                                                     |
| `06-no-matches-1440-{light,dark}`                          | Nothing found                                                                                                                          |
| `07-filter-not-found-{2560,1440,390}-{light,dark}`         | A filter that names nothing: no rows, and no sums in the article panel                                                                 |
| `08-empty-ledger-1440-dark`, `-390-light`                  | No operations at all                                                                                                                   |
| `09-all-filters-card-2560-{light,dark}`                    | Every filter set beside an open card: the filters take two lines                                                                       |
| `10-page-two-2560-{light,dark}`                            | The second page: September goes on under its header with the sums of the whole month. The open card is an exchange of dollars for baht |
| `11-filters-open-390-{light,dark}`                         | The phone with the filters unfolded, two of them set                                                                                   |
| `12-states-{hover,focus-visible,active}-2560-{light,dark}` | A row, its name and a filter under the pointer, under keyboard focus and pressed                                                       |
| `13-kind-filter-open-1440-{light,dark}`                    | The kind filter as a picker, open: the mark and name of all six kinds                                                                  |

The stand has no reimbursement, so its mark is seen in the filter only (frames 01 and 13). In a row
and a card it is covered by the unit tests.

The layout the owner picked is `design-source/finance/operations/picked-register.png`.
