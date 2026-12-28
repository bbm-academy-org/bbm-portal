# #799: the dev stand on a clean cloud machine

`pnpm dev:cloud prepare`, `pnpm dev:cloud start` and `pnpm dev` on a cloud machine, both accounts signed in through the login page of
the stand's own Zitadel. Every person and amount is invented by `pnpm dev:seed`. The frames were taken by a one-off Playwright script at
1440x900, light theme, double pixel density; the dev server's own badge is hidden.

| File                              | What it shows                                                                    |
| --------------------------------- | -------------------------------------------------------------------------------- |
| `home-member-1440-light.png`      | `/p` as `bbm-member`, who holds `platform-user` alone: no «Админка» tile         |
| `home-admin-1440-light.png`       | `/p` as `bbm-test`, who holds every role                                         |
| `finance-overview-1440-light.png` | `/p/finance` with the seeded accounts, operations and requests                   |
| `finance-saved-1440-light.png`    | A project saved by `bbm-test` in the administration: the write that answered 403 |
