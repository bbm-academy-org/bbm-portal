# #645 — the world animates a new version (spec 633 EARS-872, scenario 10)

Captured by `capture.ts` on a local stand (`PORT=3004`, branch DB `platform_645`, signed in as
`bbm-member`) reading the public example world: the script writes the example on disk, presses
«Перечитать мир» and restores the file at the end — no page reload (a marker set on the page
survives every step). The edit is `tests/unit/fixtures/world-scenario-10.ts`: a goal in a region at
`cell: [0, -1]` on a new road behind a fortress, a barn removed, a pinned shed moved.

`data-diff` after the edit:
`added=goal:north-goal^ removed=place:barn moved=character:anna,character:boris,character:vera,key:partner-key,place:shed,place:town-hall revealed=9`
(`^` — rises out of the fog; the capital's other places and its idle people move because the
shed's pin and the new north exit re-lay the capital, which the edit touched; no other region moves).

| Frame                   | Shows                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0-before.png`          | Zoomed out, the land north of the capital: all fog.                                                                                                      |
| `1-playing.png`         | Right after «Перечитать мир»: a cloud lies over the new goal's patch.                                                                                    |
| `2-playing.png`         | The cloud thins; the goal and its patch's trees rise out of it.                                                                                          |
| `4-after.png`           | The goal on its patch with its «0/1» plate; the road to it and the fortress stay under the fog (only the road's end inside the patch is revealed, #671). |
| `5-capital-playing.png` | The capital mid-diff: the barn still fading, the shed and the town hall walking to their new places.                                                     |
| `6-capital-after.png`   | The capital after: the barn gone, the shed and the town hall standing in their new places.                                                               |

Frame rate (headless Chromium, software rendering, `next dev`): idle 26.6 fps; during the diff
23.3 fps, and 17.0 fps on the pass whose measurement window opens on the scene's rebuild itself.
