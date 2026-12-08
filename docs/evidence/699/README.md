# #699 — placement stable inside a region (spec 633 EARS-824, scenario 10)

Captured by `capture.ts` (a copy of `docs/evidence/645/capture.ts` that also frames the capital
before the edit) on a local stand (`PORT=3006`, branch DB `platform_699`, signed in as
`bbm-member`) reading the public example world; the script writes the example on disk, presses
«Перечитать мир» and restores the file at the end — no page reload. The edit is
`tests/unit/fixtures/world-scenario-10.ts`: a goal in a region at `cell: [0, -1]` on a new road
behind a fortress, a barn removed, a pinned shed moved.

`data-diff` after the edit (both passes):
`added=goal:north-goal^ removed=place:barn moved=place:shed revealed=9`

Before #699 the same edit gave
`moved=character:anna,character:boris,character:vera,key:partner-key,place:shed,place:town-hall`
(`docs/evidence/645/README.md`): the barn's removal re-laid the capital and the town hall, the
key lying at it and the people by the castle walked although nobody touched them. Now only the
edited shed walks.

| Frame                   | Shows                                                                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `2-playing.png`         | Right after «Перечитать мир»: the new goal rises out of the fog with its patch.                                                                               |
| `4-after.png`           | The goal on its patch with its «0/1» plate; its road and fortress stay under the fog.                                                                         |
| `5-capital-before.png`  | The capital before the edit: the castle, its people, the barn (Амбар), the town hall (Ратуша); the shed stands below the frame.                               |
| `5-capital-playing.png` | The edit playing: the barn fading, the shed walking in at the bottom edge — nothing else moving.                                                              |
| `6-capital-after.png`   | After: the barn gone, the shed on its new cell; the castle, the people and the town hall where they were; the capital's streets laid again round what stands. |

Frame rate (headless Chromium, software rendering, `next dev`, same box and stand, same pass):
this branch idle 17.9 fps, during the diff 15.2 / 11.1; `main` (#645 code) idle 17.8, during the
diff 17.0 / 11.0 — no change (the #645 figures of 26.6 / 23.3 were taken on a less loaded box).
