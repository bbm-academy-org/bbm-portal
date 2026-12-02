# #670 — roads, obstacles across them, forest: stand evidence

Own dev stand (`:3001`, branch DB `platform_670`) reading the stand world from
path-maps#4 (`PATH_MAPS_BRANCH=feat/roads-to-goals`, `WORLD_FILE=worlds/stand.yaml`),
every work of the file started on that DB (key works with a person «жду другую
сторону»), so #671's fog lifts over every road and someone waits at each
obstacle. «before» is `origin/main` (8e00983c, with #671's fog), «after» is this
branch; the same statuses and the same camera path for both, taken by
`capture.mjs` (`node --env-file=.env docs/evidence/670/capture.mjs <origin> <dir> <before|after>`).

People's name tags are pixelated by `capture.mjs` itself in every frame: it
reads each character from the page's scene model and pixelates its tag box
before writing the file. The whole-world frames are scaled from 3200×1900 to
2000×1188.

| Frame                                              | What it shows                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `before-whole-world.png` / `after-whole-world.png` | The whole world at zoom 0.3: before, streets run beside and off the roads into grass; after, each road is one path to its goal, every obstacle's band is a dense wall of trees across its region, stops reach their road by a short drive beside the building, at its foot; the one lane down to Doctor.School's lower street is a stop's drive carried on, no lane beside another. |
| `before-opening.png` / `after-opening.png`         | The opening view: the capital and the pilot road leaving its east edge, corners rounded after.                                                                                                                                                                                                                                                                                      |
| `before-zoom-0.3.png` / `after-zoom-0.3.png`       | Zoom 0.3 from the opening view: Doctor.School's lessons factory reaches the road by a narrow drive beside it, not from behind its roof.                                                                                                                                                                                                                                             |
| `*-obstacle-1.png`                                 | The fence of the doctors' town: after, its gate on the road, its line running north and south into the band's wood, trees up to it on both sides (smaller ones south of the road).                                                                                                                                                                                                  |
| `*-obstacle-2.png`                                 | The pharma wall: after, the gate on the road, the wall and its towers running into dense wood both sides; the person waiting stands on the road in front of it.                                                                                                                                                                                                                     |
| `*-obstacle-3.png`                                 | The НМО barrier: after, the housing at the road's south edge, the red-and-white arm across the whole road, the band's trees up to the road's edge north, smaller trees then full ones south.                                                                                                                                                                                        |
