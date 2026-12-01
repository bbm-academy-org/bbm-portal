# `design-source/world/` — the game world `/p/world`

Two decisions live here:

- `b-sheet.png` — the **art** of the scene (style B sprites), vendored by #635.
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

## Fonts and licences

- **Nunito** (weights 600–900, variable), `fonts/nunito-latin.woff2` and
  `fonts/nunito-cyrillic.woff2` — the Google Fonts subsets of Nunito v32, © 2014
  The Nunito Project Authors, licensed under the **SIL Open Font License 1.1**
  (`fonts/OFL.txt`). Free to embed and self-host; the build serves its own copy.
- The sprites are the owner's own AI-generated art (`b-sheet.png` row).
