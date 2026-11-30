# Evidence — #635 sheet B cut into sprites (spec 633 slice 4a)

`contact-sheet.png` — every file `pnpm world:cut` writes to `public/p/world/` (served at `/p/world/*.png`): the
28 sprites cut from `design-source/world/b-sheet.png` (13 of them the loose
conveyor parts, split from one shared backing) and the 5 style-matched
placeholders, each labelled with its file name and size in pixels, on a grey
ground so the white die-cut outline stays visible. Downscaled and palette-encoded (≈0.33 MB): evidence, not art. Regenerate with
`pnpm world:cut --contact docs/evidence/635/contact-sheet.png`.

Not a screen: the scene that draws these sprites is #640.
