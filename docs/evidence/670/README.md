# #670 — roads, obstacles across them, forest: stand evidence

Own dev stand (`:3001`, branch DB `platform_670`) reading the stand world from
path-maps#4 (`PATH_MAPS_BRANCH=feat/roads-to-goals`, `WORLD_FILE=worlds/stand.yaml`).
«before» is `origin/main` (dad04f40), «after» is this branch; the same camera
path for both, taken by `capture.mjs` (`node --env-file=.env docs/evidence/670/capture.mjs <origin> <dir> <before|after>`).
People's name tags are kept out: the 1440×900 frames are clipped right of the
capital's crowd, and in the whole-world frames the crowd's and the later
region's name tags are pixelated. Frames are 256-colour PNGs; the whole-world
frames are scaled from 3200×1900 to 2000×1188.

| Frame                                              | What it shows                                                                                                                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `before-opening.png` / `after-opening.png`         | The opening view: the capital's streets and the pilot road leaving its east edge — rounded corners after.                                                                                                                 |
| `before-zoom-0.3.png` / `after-zoom-0.3.png`       | Zoom 0.3 from the opening view: Doctor.School's old streets ran on past the barrier into grass; after, the only street branches off the pilot road before the barrier, and wild forest closes the ground between regions. |
| `before-whole-world.png` / `after-whole-world.png` | The whole world at zoom 0.3 on a 3200×1900 screen: three roads from three capital exits, each one clean path to its goal; regions are clearings in the forest; every obstacle's band of forest crosses its region.        |
| `*-obstacle-1.png`                                 | The fence of the doctors' town: before, a front-on fence beside the road with streets round it; after, its gate on the road and its line running north and south into the wood.                                           |
| `*-obstacle-2.png`                                 | The pharma wall: after, the gate on the road, the wall and its towers running north and south.                                                                                                                            |
| `*-obstacle-3.png`                                 | The НМО barrier: before, the arm along the road; after, the housing at the road's south edge and the red-and-white arm across the whole road.                                                                             |
