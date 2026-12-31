# Evidence — #389, slice 2: entering, correcting and cancelling an operation

`/p/finance/operations` on the implementer's dev stand: branch database `platform_389`, the standard dev seed and the
data of `tools/platform/operations-register-stand.ts`, signed in as a holder of both finance roles. Names and sums are
invented. Playwright, headless Chromium, the light theme, taken for PR #820: steps 12, 13, 15 and 20–23 after its
fourth rework, the others after the third, unchanged since. The number after the
step is the width: 2560, 1440 or 390 px.

| Step                   | What it shows                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-form-expense`      | an expense filled in, with a receipt: the form in the right column at 2560 px, a sheet below 1700 px                                               |
| `02-form-income`       | an income; the account and the project are filled from the last operation with the payer, and it says so                                           |
| `03-form-transfer`     | a transfer between two rouble accounts with a bank fee                                                                                             |
| `04-form-conversion`   | an exchange with both sums, the rate they make and a fee                                                                                           |
| `05-form-contribution` | a member's contribution                                                                                                                            |
| `06-refusal-at-field`  | a dollar bill paid from a rouble account: the field asks what the account was charged                                                              |
| `07-similar`           | an operation that looks like a recorded one: it is shown, and the form asks                                                                        |
| `08-leave-question`    | a filled form being closed: the question before it is dropped                                                                                      |
| `09-correct`           | «Исправить» with the reason                                                                                                                        |
| `10-card-acts`         | the card with «Исправить» and «Сторнировать»                                                                                                       |
| `11-cancel`            | «Сторнировать» asks for the reason; the button that does nothing is «Не сторнировать»                                                              |
| `12-check-refusal`     | an exchange corrected to less than was spent of it since: the refusal, its way out and a link to that operation                                    |
| `13-history`           | the card of a replacement: three linked rows, the date of the money and the time of the correction each named                                      |
| `14-request-no-acts`   | the payment of a request: no act is offered, and it says why                                                                                       |
| `15-waiting`           | «Ждут проведения»: one item without a document, one with its document linked and ready to be posted                                                |
| `16-waiting-empty`     | the same list with nothing in it                                                                                                                   |
| `17-correct-loading`   | «Исправить» while the operation is read                                                                                                            |
| `18-posted`            | a new operation posted: its card opens beside the list (2560 px only)                                                                              |
| `19-attach-document`   | attaching to a waiting item: the kind stands with the file; at 390 px on a line of its own                                                         |
| `20-currency-question` | an income of 96 400 ₽ whose account was changed to a dollar one: the field is emptied, names the old sum and asks for the new one                  |
| `21-recorded-already`  | an earlier send was recorded with another sum: its date and sum, and the way on as the only act. The second answer is stubbed                      |
| `22-fee-asks`          | an exchange with a fee of 5 ₽ whose «Откуда» was changed to a euro account; «Сохранить» was pressed and sent nothing; «убрать» answers with no fee |
| `23-register`          | the register with an operation of the next year: its date is whole                                                                                 |

Not in the frames: the dark theme, a browser other than Chromium.
