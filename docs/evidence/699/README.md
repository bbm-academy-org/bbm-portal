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
| `5-capital-before.png`  | The capital before the edit: the castle, its people, the barn (Амбар), the town hall (Ратуша), the shed (Сарай).                                              |
| `5-capital-playing.png` | The edit playing: the barn fading, the shed walking away — nothing else moving.                                                                               |
| `6-capital-after.png`   | After: the barn gone, the shed on its new cell; the castle, the people and the town hall where they were; the capital's streets laid again round what stands. |

Frame rate (headless Chromium, software rendering, `next dev`; the box's load varies between runs,
so compare within one session): an A/B on the same stand and pass gave this branch idle 17.9 fps,
during the diff 15.2 / 11.1, and `main` (#645 code) idle 17.8, during the diff 17.0 / 11.0 — no
change. The final capture (castle on the capital's bottom-right corner, after the review fixes)
ran at idle 14.9, during the diff 13.0 / 11.9 on a busier box.
