# Evidence — #737, the page of the operations register

**Live stand.** Port 3001, branch DB `platform_737`, seeded by `pnpm dev:seed` and then
`tools/platform/operations-register-stand.ts`: 77 operations, every name and amount invented.
Signed in through the dev Zitadel: frames 04 as `bbm-member` (a plain platform member), the rest
as `bbm-test` (all roles). Dark is the `.dark` class on the document root. No frame scrolls
sideways. Each frame is one screen (2560×1440, 1440×900, 390×844), not the whole page.

Frames 08 use a minted session and the same database with its finance tables emptied; it was
seeded again afterwards.

| Frame                                              | What it shows                                                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `01-list-{2560,1440,390}-{light,dark}`             | The list by month. At 390 the filters are folded and four operations stand whole on the first screen          |
| `02-card-{2560,1440,390}-{light,dark}`             | An open card: a column at 2560, a sheet over the list below 1700 px                                           |
| `03-filters-by-article-card-2560-{light,dark}`     | Three filters, grouped by article, with a card the filters exclude: it says so. A transfer gives its sum once |
| `04-reversed-request-payment-{2560,390}-*`         | A reversed request payment as a plain member sees it: the note and the document's content are closed          |
| `05-figure-mode-{2560,1440}-{light,dark}`          | The address of one dashboard line: its operations, their sum, and what is left out                            |
| `06-no-matches-1440-{light,dark}`                  | Nothing found                                                                                                 |
| `07-filter-not-found-{2560,1440,390}-{light,dark}` | A filter that names nothing: no rows, and no sums in the article panel                                        |
| `08-empty-ledger-1440-dark`, `-390-light`          | No operations at all                                                                                          |
| `09-all-filters-card-2560-{light,dark}`            | Every filter set beside an open card: the filters take two lines                                              |
| `10-page-two-2560-{light,dark}`                    | The second page: September goes on under its header with the sums of the whole month                          |
| `11-filters-open-390-{light,dark}`                 | The phone with the filters unfolded, two of them set                                                          |

The layout the owner picked is `design-source/finance/operations/picked-register.png`.
