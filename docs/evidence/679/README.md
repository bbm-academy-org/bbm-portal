# #679 — people overflowing the capital square stay inside the capital

The stand reads `worlds/stand.yaml` of `bbm-academy-org/path-maps#4`
(`feat/roads-to-goals`) on this branch's own stand. Person name tags are
pixelated (`docs/evidence/670/capture.mjs`'s `shot`).

| Frame                            | What it shows                                                                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-all-idle-capital-zoom-1.png` | Zoom 1, every stand work set to «не начато» in the branch DB (so all 8 people stand idle in the capital — more than the square holds): all 8 stand beside the castle, the overflow in further rows under it. On `main` 2 of them land in the later-stage region below. |
| `02-seeded-capital-zoom-1.png`   | Zoom ≈1, after `pnpm platform:world:acceptance-seed`: the capital's idle people beside the castle as before (no overflow in this state).                                                                                                                               |
