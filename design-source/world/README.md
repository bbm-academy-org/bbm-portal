# `design-source/world/` — the game world `/p/world`

Two decisions live here:

- `b-sheet.png` and the second sheet `b-sheet-2a.png`, `b-sheet-2b.png`,
  `b-sheet-2c.png`, `b-sheet-2d-doctor.png` — the **art** of the scene (style B
  sprites), vendored by #635 and #636 (see «The art sheets» below).
- `page.html` — the **page composition and game UI**, the owner's design-gate pick
  (#637, round 3, variant **3b**), with what it needs to open offline:
  `sprites/` (the cut sprites it draws, byte-identical to `public/p/world/`),
  `fonts/` (Nunito, see below) and `screens/` (one 1440×900 screenshot per state).

Open `page.html?open=<state>` straight from disk; states: `card`, `recipe`, `person`,
`person-long` (add `&scroll=<px|end>`), `problems`, `index`. All names, works and
dates in it are invented. Provenance: `design-source/README.md`, the `page.html` row.

## Rules the build follows

1. **One panel type for everything.** Work card, recipe, person, problems list and
   atlas are the same panel: leather frame with a dashed stitch, one paper sheet
   inside; the sheet has a header (type label, title, optional subtitle, close), a
   body and a footer note. 448 px wide. Nothing else opens as a window.
2. **Docked right.** The panel always sits at the right edge, 16 px in, its top at
   80 px (under the top bar). It never anchors to the clicked object. The camera
   centres the object in the free area to the left of the panel.
3. **Top bar.** Left: «← На портал» and the world name. Right: «Атлас», «Что мешает»
   with its count, and the round «Перечитать мир» button. The button that opened a
   panel shows pressed. No portal chrome, no `src/ui`.
4. **Dim world, lit object.** With a panel open the whole world is dimmed and
   desaturated, the ground under the object included. The selected object (and its
   name tag) is drawn above the dimming in full colour, and a **soft light ring
   without fill** marks it: a blurred warm halo plus a thin cream line. No bright
   cut-out of the ground, no filled spotlight. Atlas opens with no object lit.
5. **Recipe = 3×2 slot grid.** Square slots, three per row: a done slot shows the
   item and a check; a missing slot is dashed with a faint silhouette and its state
   («ждёт ответа клиники», «никто не взялся»). Under each slot, its name and who
   makes it; the count «k из n» sits in the section header.
6. **Long content scrolls inside the panel.** The panel is never taller than the
   viewport: from 80 px to 16 px above the bottom edge. Header and footer note stay
   fixed; only the body scrolls, with a thin scrollbar in the panel's palette (6 px
   tan thumb `#c9a77a`, no track, no arrows; `scrollbar-width: thin` where the
   WebKit pseudo-elements are absent). When the body is scrolled, a hairline rule
   appears under the header. Scrolling the panel never pans the world.
7. **One button, one chip, one font.** Paper buttons (pressed = dark fill), one
   status chip (dot + label), line icons in `currentColor` so UI never reads as a
   world sticker.
8. **Desktop only** (owner ruling, 2026-12-01): designed at 1440×900; no phone,
   tablet or touch layout.

The screenshots are the reference for spacing, colours and sizes; where this list
and `page.html` disagree, `page.html` wins. Where either disagrees with
`docs/specs/633-game-world.md` on data or behaviour, the spec wins.

**Not shown by the mockup** (decided at build): loading and error states, the
refused status write (EARS-865), an empty world, keyboard focus order, panel
open/close motion, and what happens to an open panel on «Перечитать мир».

## The art sheets

The sheets are the source of truth; `public/p/world/*.png` and
`src/lib/world/art-sizes.json` are derived from them by one command and are
never edited by hand:

```bash
node tools/world/cut-sheet.mjs          # = pnpm world:cut (on Node 22)
```

`tools/world/cut-sheet.mjs` → `SHEETS` lists every sheet and how its stickers
are claimed (an anchor point per sprite, or reading order). The cut fails
loudly when a sheet does not match: a sticker no entry claims, two entries on
one sticker, a sprite name cut twice. `tests/unit/world-cut-sheet.spec.ts`
re-cuts every sheet in memory and fails when a committed sprite or size differs.

| Sheet                   | What is cut from it                                                                                                                                                                             | Claimed by        |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `b-sheet.png`           | sheet 1 (#635): look A in four poses, look B and the doctor standing, the conveyor, the barrier, the locked fence, the fortress, document, key, crate                                           | anchors           |
| `b-sheet-2a.png`        | look A waiting and asleep; look B kneeling, carrying, waiting, asleep. Its four doctor poses are dropped (a dark-haired doctor, unlike sheets 1 and 2c)                                         | anchors           |
| `b-sheet-2b.png`        | factory, studio, doctors' town, gatehouse, town hall — each lit and unlit; the construction site; the castle                                                                                    | anchors           |
| `b-sheet-2c.png`        | each look buried under parts and under papers; the fortress with guards; the fence's gate wide open (the ajar gate with a padlock is dropped); the empty chair; fence run, wall run, wall tower | anchors           |
| `b-sheet-2d-doctor.png` | the doctor kneeling, carrying, waiting, asleep (the owner's redraw of 2a's doctor, 2026-12-10)                                                                                                  | reading order (4) |

The sheet-2 files have no alpha: their flat light-grey background is keyed out
(a flood fill from the edges that stops at each sticker's white outline), then
the same rules as sheet 1 apply — alpha 250–254 → 255, alpha below 32 dropped,
specks under 400 px dropped unless they touch a sticker.

**Swapping art by re-cutting.** Overwrite the sheet with its redraw under the
same file name and run the cut, then commit the sheet, `public/p/world/` and
`art-sizes.json`. The doctor's four poses are claimed in reading order, so any
redraw with the four figures in the order kneel, carry, wait, asleep re-cuts
with no code change. An anchor-claimed sheet re-cuts unchanged when the redraw
keeps its layout; if the cut reports an unclaimed sticker, move that entry's
anchor point onto the new sticker. The scene sizes the art from
`art-sizes.json`: a character's figures on one sheet share the scale that
stands its waiting figure as tall as its standing one, a building keeps its kind's width and rises at most 20 % over its footprint, so a redraw at another pixel size lands at the same size on
the map.

## Fonts and licences

- **Nunito** (weights 600–900, variable), `fonts/nunito-latin.woff2` and
  `fonts/nunito-cyrillic.woff2` — the Google Fonts subsets of Nunito v32, © 2014
  The Nunito Project Authors, licensed under the **SIL Open Font License 1.1**
  (`fonts/OFL.txt`). Free to embed and self-host; the build serves its own copy.
- The sprites are the owner's own AI-generated art (the `b-sheet.png` and
  sheet-2 rows of `design-source/README.md`).
