# #684 — a closed obstacle at the fog frontier is drawn whatever its tag

The stand read `worlds/stand.yaml` of `bbm-academy-org/path-maps#4`
(`feat/roads-to-goals`) with the barrier's title put back to the original long
«Шлагбаум аккредитации НМО» in a **local copy only** (served to this session's
own stand in place of GitHub's response; path-maps#4 is unchanged), after
`WORLD_ACCEPTANCE_SEED=1 pnpm platform:world:acceptance-seed`.

| Frame                             | What it shows                                                                                                                                                                                                                                            |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `01-long-title-barrier-drawn.png` | The НМО barrier, flown to from «Атлас»: closed (red lamp, arm across the pilot road) with its full long title, at the edge of the fog. On `main` the scene drops it from the model (its tag reaches past the revealed cells), so it is not drawn at all. |
