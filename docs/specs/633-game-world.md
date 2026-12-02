---
status: In dev
issue: 633
updated: 2026-12-02
---

# Team game world — a Phaser 4 page over `world.yaml`, statuses in the portal — spec (issue #633)

- **Issues:** #633 (epic); slices 1 #634, 2 #638, 3 #639, 4a #635, 4b #636 (owner-produced art), 5 #637, 6a #640, 6b #641, 6c #642, 6d #643, 7 #644, 8 #645, 9 `bbm-academy-org/bbm-kb#222`, 10a #668, 10b #669, 10c #670, 10d #671, 10e #672 (roads, fog and obstacles; head #668). Two critical-path heads by design: the data track (#634) and the art track (#635) share no technical dependency.
- **Go:** Anton, in session on 2026-11-30 («Го») — on this revision, after four independent review rounds.
- **Product source:** the owner's brief of 2026-11-26 (private HQ repo `bbm`, `outputs/2026-11-26-work-map-game/brief.md`; Plane BBMP-290 / BBMP-292). Not vendored: this repo is public.
- **Owner rulings recorded here:** Phaser 4 inside the portal (2026-11-26); art style B «paper-doll cut-out» (2026-11-26, BBMP-291); a separate page, not linked to the path map — if the world is accepted the path map is removed later (2026-11-30); **a character's state is read from what the character does, not from badges** — overloaded = buried under a pile of what they work with, stale = asleep on a sofa (2026-11-30). The action ruling supersedes the brief's dictionary row «Значок над головой — ждёт / перегружен / давно не двигалось» and §6 «ждёт — stand + значок»; **the world is a game, not a portal screen** — from the portal it takes only the sign-in (a signed-in member reaches it by a link without signing in again, and it is not reachable without that sign-in); it is not embedded in the portal: no portal header, no portal UI elements, its own game interface (2026-11-30). The game-UI ruling supersedes the earlier design-gate line «the HTML around the scene uses `src/ui`»; **desktop first, desktop only** — the world is built for a computer's browser; no phone or tablet layout and no touch adaptation (2026-12-01). The desktop ruling removes the earlier phone clauses: EARS-833 «on a phone», the design gate's «how it reads at 390 px» and the «Phone» acceptance scenario; **design-gate pick: variant 3b** (2026-12-01, #637) — one panel type docked at the right edge, the world dimmed under an open panel with the selected object lit, the recipe as a slot grid, long lists scrolling inside the panel, a minimal top bar (vendored in `design-source/world/`, rules in its `README.md`). The pick supersedes the earlier diegetic forms of the game UI (the recipe as a scroll or sign at the goal, the card as a note, the problems list as a notice board or journal); **roads, fog and obstacles, after the live stand** (2026-12-02): every road is its own path from the capital to a goal and reads where it leads — roads never glue into one; the fog is the Heroes-of-Might-and-Magic kind — everything is under fog except where the team works, a goal shows with a small patch of land around it and the way to it stays fogged until it is walked («we know the goal is out there; we don't know the way yet and must scout it»); every obstacle stands on the road to what it guards, across it, and cannot be walked around. The ruling supersedes the per-region fog (`fog: true`, the whole region lifting at once, silhouettes in fog), the region-level `road: true`, and obstacles placed freely in a region.
- **Artifact passports:** brief — `bbm/outputs/2026-11-26-work-map-game/brief.md`, owner Anton (decisions), written by an agent, original. Art — `bbm/outputs/2026-11-26-work-map-game/style-test/b-sheet.png` (sheet) and `b-cutout.png` (scene), owner Anton, original (AI-generated, BBMP-291). The sheet is not secret: sprites cut from it are committed publicly under `public/p/world/` (served at `/p/world/<name>.png`) and the sheet itself under `design-source/world/`.
- **Independent spec reviews (2026-11-30):** round 1 REQUEST_CHANGES → fixed; round 2 APPROVE with fixes → fixed; round 3 (fresh, full, after the action ruling) REQUEST_CHANGES, 2 blockers + 12 should-fix + 7 nits → addressed; round 4 (delta) APPROVE, 3 should-fix + 6 nits → addressed.

## Why

The tracker, the kanban, the OKR tables and the path map do not let the team see at a glance where it is, where it is heading and what blocks it. Two prototypes that drew the task graph itself were rejected — they came out harder to read than the tracker. The world shows the work as a place: characters at buildings, obstacles as objects (a fence with a lock, a wall with guards, a barrier with a lamp), keys lying somewhere in the world, goals with their recipes, the unknown under fog.

## Prior decisions

- `ADR-002 §3` — a module is a route + an isolated library inside this app; no separate service, the file fetch runs in the monolith; the world never imports path-map internals.
- `ADR-002 §5` — end users sign in through Zitadel; Payload auth is not used.
- `ADR-003 §3` — the page mounts at `/p/world` under the shared `/p/*` prefix; no allowlist change; the `/p` layout gate (sign-in redirect, `forbidden()` without `platform-user`) is inherited, not re-implemented — the gate only, not the workspace chrome (see «The surface»).
- Spec 311 `EARS-425` (the shared top bar on every `/p/*` page) — `/p/world` is the one page outside it, by the owner's game-UI ruling; slice 6a writes that carve-out into EARS-425's wording and its test in the same PR as the layout split. Spec 311 `EARS-430` (new screens from `src/ui`) binds only the screens spec 311 introduces, so it does not reach the world.
- `ADR-004 §1/§3/§6/A2` — statuses live in the `platform` DB, schema `core`, table `core.world_work_status` (files under `src/lib/platform/db/schema/world/`) with `auditColumns()`, migrations through `platform:migrate`, table ownership enforced by `pnpm boundaries`.
- `ADR-005 §2` — a live, clickable surface is a portal module.
- Spec 201 (universal edit audit) — every status change is recorded by `core.audit_row_change`; every column of `core.world_work_status` is whitelisted by value: `world_key`, `work_id`, `status`, `status_changed_at`, `version`, plus `created_at`/`created_by`; `updated_at`/`updated_by` are skipped by `core.audit_row_change` (migration 0016), as for every `core` table. No module-owned history table, no new ledger reader (spec 201 EARS-23 unchanged).

## Current behavior → replacement delta

- **Today:** there is no world. The nearest surface is the path map (`/p/path`): DOM + SVG, data in `bbm-academy-org/path-maps` read through the GitHub contents API (`src/lib/path-map/source.ts`, `cache.ts`: one global ≈60 s in-memory slot, stale copy on fetch error, a public example without a token, Russian errors naming the place), «Перечитать карту» = a page refresh through the TTL, edits written back to the YAML as commits, no DB state, obstacles with an index-addressed `tasks` list (#536).
- **Inherited for the world:** the contents-API read with the same token and repo, the ≈60 s cache, stale-on-fetch-error, the public example, Russian located errors.
- **New vs the donor:**
  - a shared, read-only private-repo reader at platform level (`src/lib/platform/private-repo/`) with **one cache entry per file** (keyed by repo@branch·path) and conditional requests (`If-None-Match` with the stored ETag, as `src/lib/processes/source.ts` does); the path map's own-write lag logic stays with the path-map writer;
  - the server keeps the **last parsed-valid world** beside the raw cache, so an invalid commit does not blank the page (after a restart with an invalid file there is no last valid world → EARS-815);
  - «Перечитать мир» truly bypasses the TTL, with a floor of one bypass per 10 s per file;
  - a canvas scene (Phaser 4, the portal's first), stable object ids, statuses in Postgres; the portal never writes the world file (the source interface is read-only by type, though the shared token can write).
- **Collision to order:** open PR #546 (the contractor process, currently in merge conflict) adds its own cache and exports helpers from `src/lib/path-map/source.ts`. Order: the shared reader lands first (slice 1); #546 is rebased onto it in the follow-up that moves the path map and the contractor process onto the shared reader.
- **Removal of `/p/path`** is a later, separate task, opened only after the owner accepts the world.

## Platform primitives and donors

- **Primitive cross-check.** Identity and roles → the `/p` layout gate + `memberRoute` / a Server Action (`platform-user`); writes → `platformTransaction` with the member's email; history → spec 201 ledger; «who changed it last» → the row's `updated_by` (`auditColumns()`), the name resolved through the member module's public API, not its table; «when» and staleness → the domain column `status_changed_at` (not `updated_at`, which the audit-columns trigger resets on every write and which cannot be seeded); the optimistic check → an integer `version`; launcher tile → a `WorkspaceModule` registry entry; repo token → the existing `PATH_MAPS_GITHUB_TOKEN`; repo and branch → `PATH_MAPS_REPO` / `PATH_MAPS_BRANCH`, shared on purpose (one maps repo); file → new optional `WORLD_FILE` (default `worlds/bbm.yaml`), so no new required host variable.
- **Donor & benchmark pass:** donors are the path map (#533/#536) and the contractor process (#545/PR #546). Inherited and justified for us (same repo, same token): the cache, stale-on-error, the public example, Russian located errors. Deliberately NOT inherited: writing the file from the UI (the owner put state in the DB and the file under agents and people), index-path addressing (state needs stable ids), the single cache slot (three readers would evict each other). Benchmarks from the brief's research: the problem is marked on its place and a list only leads there (Factorio alerts); the map is not the task graph (Dormans 2011); the lock is visible before the key, the key lies somewhere in the world; fog for the unknown; no points or ratings; in worker simulations the state of a worker is read from its behaviour, which the owner's action ruling makes the rule here.

## The world file (lead-level format decisions)

`world.yaml` in the maps repo, schema-validated (zod). Every object has a stable `id`, optional `meaning` and `source` (meeting + date); placeable objects have `region: <id>`, optional `near: <id>` and optional `pin` (cell inside their region). **An id is never reused for a different thing** (a reused work id inherits the old status). Lists:

- `regions` — the capital and the zones; a required `cell` on the region grid (so regions never shift when others are added), one size for every region (a constant of the placement engine), optional `stage: later` (drawn grey). A region carries neither fog nor a road: fog is derived from the works (EARS-835), roads are their own list. The retired keys `fog` and `road` are rejected with a message that says so (EARS-807).
- `people` — display name, `look` from the catalogue.
- `places` — buildings and scenery: `kind` from the catalogue (factory, studio, town, gate, building, conveyor…), optional `material: parts | papers` (what piles up on an overloaded worker; default by kind — factory and conveyor → parts, everything else → papers); `construction: true` marks a capital building under construction.
- `works` — the unit that has a status: title, place, person (or none → an empty chair), at most one of `opens: <obstacle>`, `fills: <goal>`, `part_of: <conveyor place>`, `builds: <construction place>`, and optional `waits_on: <obstacle>` (where its person waits while «жду другую сторону»; default: the obstacle it `opens`, else its own place).
- `obstacles` — `kind` fence (a gate with a lock) | wall (a fortress wall with guards, e.g. the pharma fortress) | barrier (with a lamp); its key works are the works that `opens` it. An obstacle is always a stop on exactly one road, never its end (EARS-805); **what it guards is derived, not declared:** every stop after it on its road and the road's end.
- `goals` — the target; its recipe is the works that `fills` it. A goal may be a road's end, a stop on one road, or on no road (a goal seen with no way planned to it yet).
- `roads` — each road is one path from the capital to a goal or a region: `to: <goal | region>` (the end; a region is not the capital) and `via: [<id>, …]` — the stops along the road **in the file's order**, from the capital outwards; a stop is a place, an obstacle or a goal (default `[]`: a road straight to its end). A road leaves the capital through its own exit and meets no other road outside the capital (EARS-836, 829): an object is a stop of at most one road, a road's stops in one region are consecutive (it enters a region once), and a region other than the capital is entered by at most one road (EARS-804, 806). The capital's own places are never stops. A road is drawn grey WHILE its end (the `to` region, or the region of the `to` goal) is a later stage — no field of its own. Places that are not stops stand on their region's streets, which branch off the one road through that region (or stand alone in a region no road enters).
- `settings` — the «давно не двигалось» threshold in days (default 14) and the overload threshold (default 3 active works per person).

The file carries meaning and placement; it never carries a status, and never a fog state (EARS-835 is derived).

**Format change of 2026-12-02 ships as one step.** The new portal rejects the retired `fog`/`road` keys and the old portal rejects `roads` (every object is strict), so the maps-repo change (`worlds/bbm.yaml`, `worlds/stand.yaml`) merges right before the portal slice that reads `roads` is deployed; in between, a running old portal keeps its last valid world (EARS-813). The public example `content/world/example.yaml` moves in the same portal slice. The stand reads `worlds/stand.yaml` (`WORLD_FILE` set in the stand's `.env`, token from the dev-stand credentials), never the team's file. The public example lives at `content/world/example.yaml` and is traced for `/p/world` in `next.config.ts`; `WORLD_FILE` is documented in `.env.example`, `deploy/.env.prod.example` and `deploy/.env.preview.example`.

## The surface: a game page behind the portal sign-in (lead-level decisions)

- **Full screen, no portal chrome.** `/p/world` is a full-screen game page: no portal top bar, app switcher, sign-out bar or other workspace chrome, no `src/ui` component and no `src/ui/theme.css`. The launcher tile stays (EARS-801) — the portal links to the world; the way back is «← На портал» on the game's own top bar.
- **How the gate is kept without the chrome.** Today `src/app/(platform)/p/layout.tsx` does two jobs: the `platform-user` gate (`resolveClaimGate` → sign-in redirect / `forbidden()`) and the top bar. Slice 6a splits them: `p/layout.tsx` keeps the gate and nothing else; the top bar, the app switcher, the sign-out form and the `@/ui/theme.css` import move into a URL-less route group layout `src/app/(platform)/p/(workspace)/layout.tsx`, which wraps every existing `/p/*` page (the home, okr, hours, admin, finance, path, processes, vote) — their URLs do not change. `/p/world` sits beside the group, under `p/layout.tsx` only, so it inherits the `(platform)` root sign-in gate (spec 059) and the `/p` claim gate by existing, and the page re-implements neither. `src/app/forbidden.tsx` stays the refusal boundary. The world's route handlers under `/api/p/*` call `claimGateResponse` themselves, as every handler does.
- **Not reachable without the sign-in.** The world's data (the file, the statuses, the names) is served only behind those gates. The sprites under `public/p/world/` are static and public on purpose (the art is not secret, «Artifact passports»); they carry no team data.
- **Its own game UI in style B, as picked at the design gate (3b).** Everything around the scene is the game's interface, HTML laid over the canvas (so EARS-868 and EARS-870 hold). The pick vendored in `design-source/world/` (`page.html`, `screens/`, the rules in `README.md`) is the reference for the look; this spec stays the source for data and behaviour:
  - **Top bar, minimal.** Left: «← На портал» and the world name «Мир команды». Right: «Атлас» (the index), «Что мешает» with the number of current problems, and the round «Перечитать мир» button. The button that opened a panel shows pressed. Nothing else sits on the bar.
  - **One panel type.** The work card, the obstacle's keys, the recipe, the person's list, the problems list and the atlas all open as the same panel: a leather frame with one paper sheet inside — a header (type label, title, optional subtitle, close), a body and a footer note. Nothing else opens as a window; one panel is open at a time.
  - **Docked at the right edge**, under the top bar; it never anchors to the clicked object. The camera centres the selected object in the free area to the left of the panel.
  - **Dimmed world, lit object.** While a panel is open the whole world is dimmed and desaturated; the selected object is drawn above the dimming in full colour and marked by a soft light ring without fill. The atlas opens with no object lit.
  - **Recipe as a slot grid.** Square slots, three per row (3×2 for six inputs): a done slot shows the item and a check, a missing slot is dashed with its state; under each slot its name and who makes it; the count «k из n» sits in the section header.
  - **Long lists scroll inside the panel.** The panel is never taller than the viewport; its header and footer note stay fixed and only the body scrolls. Scrolling the panel never pans the world.
  - **Desktop only** (owner ruling 2026-12-01).

  `src/ui`, its theme and the whitelist registry (`docs/design/ui-whitelist.md`) do not apply to `/p/world`: every element class there, the status picker included, is bespoke game UI. Basis, recorded for `pnpm lint:whitelist-blocks` and carried by the slice-6 PRs:
  `Bespoke-UI: GO — Anton, 2026-11-30 — the game world /p/world has its own game UI in style B; src/ui and the ui-whitelist do not apply`

- **Bundle.** Phaser is pinned to an exact 4.x release and the scene is loaded client-only (`dynamic(…, { ssr: false })`) so the rest of `/p` does not pay its bundle.

## Requirements

**Terms.** A work is **started** WHILE its status is not «не начато». A work is **active** WHILE its status is «в работе», «несу результат» or «жду другую сторону». A work is **current** WHILE its id is in the shown world file; only current works count toward anything derived (positions, actions, obstacles, goals, fog, problems). A work is **stale** WHILE it is active and its `status_changed_at` is older than the file's threshold. A person is **overloaded** WHILE they have more active current works than the file's overload threshold. A person's **shown work** is their most recently changed active current work. Ground is measured in the placement engine's world-grid cells (Euclidean distance between cell centres). Ground is **revealed** WHILE it lies in the capital region, or within `REVEAL_WORK_RADIUS` cells of a started current work's place or of the obstacle that work `opens` or `waits_on`, or within `REVEAL_GOAL_RADIUS` cells of a goal; all other ground is **fogged**. The radii are constants of the engine, not of the file: `REVEAL_WORK_RADIUS = 3`, `REVEAL_GOAL_RADIUS = 1` (a region is 8 cells on a side, so a started work lights most of its neighbourhood and a goal only its own patch). A started key work reveals its obstacle because the team is working at that lock — the lock is known once someone tries it.

### A. Surface and access

- **EARS-801.** The portal shall serve the world at `/p/world` to signed-in members with the platform role and show it as a tile in the workspace launcher.
- **EARS-802.** IF a visitor is not signed in, THEN the portal shall send them to sign-in before showing the world.
- **EARS-803.** The world page shall not link to, read from or change the path map.

### B. Reading the world file

- **EARS-811.** The world shall be built from the world file in the private maps repository, using the same access as the path map.
- **EARS-812.** WHILE the repository token is not configured, the world shall be built from the public anonymised example.
- **EARS-809.** WHILE the world is built from the public example, the page shall say «пример, не рабочий мир».
- **EARS-813.** IF the newest world file is invalid and a valid world was read before, THEN the page shall keep showing the last valid world.
- **EARS-814.** IF the newest world file is invalid, THEN the page shall show a Russian error naming the place in the file (object id or line).
- **EARS-815.** IF there is no valid world to show, THEN the page shall show the Russian error naming the repository and the file instead of an empty scene.
- **EARS-816.** IF the repository cannot be reached and a cached copy exists, THEN the page shall show the cached world with the note «данные могли устареть».
- **EARS-817.** WHEN a member presses «Перечитать мир», the system shall fetch the file again bypassing the cache, at most once per 10 seconds per file; a press inside the 10 seconds returns the current copy without an error.
- **EARS-818.** IF two pinned objects overlap, or a pin lies outside its region, or a region's objects do not fit in its bounds, THEN the world file shall be rejected as invalid with an error naming the ids.
- **EARS-819.** IF an obstacle has no key work, a goal no recipe input, or a conveyor or construction no work, THEN the world file shall be rejected as invalid with an error naming the object.
- **EARS-804.** IF a road's `to` is not a goal or a region other than the capital, a `via` entry is not a place, obstacle or goal, a stop lies in the capital, a road lists a stop twice or ends at one of its own `via` stops, or an object is a stop (`via` or `to`) of more than one road, THEN the world file shall be rejected as invalid with an error naming the road and the id.
- **EARS-805.** IF an obstacle is not a `via` stop of exactly one road, THEN the world file shall be rejected as invalid with an error naming the obstacle.
- **EARS-806.** IF a road's stops in one region are not consecutive, or two roads have stops in (or end at) the same region other than the capital, or the roads cannot be routed without sharing a cell outside the capital (EARS-829), THEN the world file shall be rejected as invalid with an error naming the roads and the region.
- **EARS-807.** IF a region carries the retired key `fog` or `road`, THEN the world file shall be rejected as invalid with an error naming the region and saying that fog is now derived from the works and roads are the `roads` list.
- **EARS-810.** IF ids repeat, two regions share a `cell`, a reference does not resolve, a `near` chain loops or leaves its region, a `look` or `kind` is not in the catalogue, or a work serves more than one of opens/fills/part_of/builds, THEN the world file shall be rejected as invalid with an error naming the id.

### C. Placement

- **EARS-821.** The system shall place objects inside their region from the region and the `near` anchor, without coordinates in the file.
- **EARS-820.** The same world file shall always produce the same object positions.
- **EARS-822.** WHERE an object has a pin, the system shall place it exactly there, and auto-placed objects shall go around pinned ones.
- **EARS-823.** The system shall not draw two objects on top of each other.
- **EARS-824.** WHEN an object is added to or removed from the file, the system shall not move the objects of other regions.
- **EARS-827.** The system shall place a road's stops along the road in its `via` order: a stop with no `pin` and no `near` is placed next to the previous stop on its road, and a road's first stop in a region next to that region's side facing the region (or the capital) the road comes from — so the road never doubles back between consecutive stops.
- **EARS-828.** The system shall place each obstacle on its road, across it, so that the road's only way on passes through the obstacle, and shall flank it on both sides with a band of impassable terrain (dense forest of the style's trees and bushes) at least `FLANK_CELLS = 2` cells long, touching the obstacle with no gap; WHERE the obstacle is its road's first stop in its region, the band runs the full width of the region's side the road enters through. No other object, street or road shall cross the band.
- **EARS-829.** The system shall route every road on the world grid from its own exit of the capital, in front of each place and goal stop and through each obstacle stop, to its end, and no two roads shall share a cell outside the capital; the route is a pure function of the file (EARS-820).
- **EARS-825.** WHILE several characters stand at one place, the scene shall fan them out so each stays visible.

### D. The scene

- **EARS-831.** The scene shall draw the world top-down with a slight tilt, using sprites in the approved style B.
- **EARS-832.** WHERE an object kind, an object state or a character action has no art yet, the scene shall draw a placeholder in the same style (development only — the owner's acceptance runs on real art, slice 4b).
- **EARS-833.** The scene shall let members pan by dragging and zoom by the mouse wheel or a trackpad pinch, in a desktop browser.
- **EARS-834.** The scene shall always show the capital in full and every goal with the ground within `REVEAL_GOAL_RADIUS` cells of it, whatever the statuses.
- **EARS-835.** WHILE ground is fogged, the scene shall cover it with fog and draw nothing on it — no object, key, chair, character, street or road, and no silhouette.
- **EARS-808.** The scene shall draw a road only on its revealed cells: a road stays under fog between revealed patches until the team has worked along it.
- **EARS-836.** The scene shall draw each road as one continuous path from its own exit of the capital, past its stops in the file's order, to its end; roads meet only at the capital.
- **EARS-837.** WHILE a region is marked as a later stage, the scene shall draw it grey.
- **EARS-838.** WHILE no current work at a place is active, the scene shall draw that place unlit.
- **EARS-839.** WHILE a capital building marked as under construction has a current work that is not «готово», the scene shall draw it as a construction site.
- **EARS-840.** The sprite catalogue shall map each sprite to exactly one meaning.
- **EARS-830.** The page shall use at most five status colours, and only on the game's panels (the status mark on the work card and in the problems list), never as markers on characters or objects in the scene.

### E. Obstacles, keys, goals and recipes

- **EARS-841.** WHILE any current key work of an obstacle is not «готово», the scene shall draw the obstacle closed across its road: a locked gate, a wall with guards, a barrier with a red lamp — including before any key work has started.
- **EARS-842.** WHILE all current key works of an obstacle are «готово», the scene shall draw it open: the gate open, the guards gone, the lamp green, the road through it clear; the flanking terrain stays.
- **EARS-848.** The scene shall draw each key work as a key or a document at its place, lying there until it is «готово» and gone from there once «готово».
- **EARS-849.** WHEN a member clicks an obstacle, the page shall show its key works: each one, whether it is done, and who does it.
- **EARS-844.** The scene shall show on each goal how many of its recipe inputs are done out of the total, as «k/n».
- **EARS-845.** WHEN a member clicks a goal, the page shall show its recipe: each input as a slot marked done or missing, who is doing the missing ones, and the count «k из n».
- **EARS-846.** The scene shall draw a conveyor as loose parts with each «готово» part in its place.
- **EARS-826.** WHILE all parts of a conveyor are «готово», the scene shall draw it assembled.
- **EARS-847.** The scene shall draw a work with no person as an empty chair with an outline at its place.

### F. Characters: state through action

- **EARS-850.** The scene shall show a character's state only through what the character does and what surrounds it in the world, never through badges or icons over the head.
- **EARS-851.** Every work shall have one of the statuses «не начато», «в работе», «несу результат», «жду другую сторону», «готово».
- **EARS-859.** A work never changed in the portal shall be «не начато».
- **EARS-852.** The scene shall draw each person exactly once — at the place of their shown work, or, while that work is «жду другую сторону», at the obstacle it waits on — choosing one action in this order: overloaded → buried; else shown work stale → asleep; else the shown work's status action.
- **EARS-857.** WHILE the shown work's status action applies, the scene shall act it out: «в работе» — kneeling and working with a tool; «несу результат» — carrying a document; «жду другую сторону» — standing at the obstacle it waits on, looking at it, impatient.
- **EARS-854.** WHILE a person's shown work is stale and they are not overloaded, the scene shall draw them asleep on a sofa or bench at that place.
  _«That place» is where EARS-852 shows the person:_ a person whose stale shown work is «жду другую сторону» is drawn asleep at the obstacle that work waits on, not at the work's own place. `TODO(Антон): confirm at #643 acceptance`
- **EARS-855.** WHILE a person is overloaded, the scene shall draw them buried under a pile of the material of their shown work's place (parts or papers), the pile growing with how far over the threshold they are.
- **EARS-853.** WHILE a person has no active current work, the scene shall stand their character in the capital.
- **EARS-858.** The page shall list stale works that are not a person's shown work in the problems list only.
- **EARS-856.** The world shall show no points, ratings or comparisons between people.

### G. Changing a status in the game

- **EARS-861.** WHEN a member clicks a work, the page shall show its card: title, place, person, status, and who changed it last and when.
- **EARS-860.** WHEN a member clicks a character, the page shall list that person's current works, each opening its card.
- **EARS-862.** WHEN a member picks a new status in a work card, the system shall save it with the member as its author, set its change time to now and increase its version by one.
- **EARS-863.** WHEN a status is saved, the scene shall update the character, the obstacle, the goal and the conveyor it affects without reloading the page.
- **EARS-864.** The system shall record every status change in the portal's edit journal with its author, time, old and new value.
- **EARS-866.** IF the picked status equals the current one, THEN the system shall save nothing and record nothing; this check runs before the version check of EARS-865.
- **EARS-865.** IF the work's status changed after the member opened its card (compared by the integer version; «no saved status yet» is version 0), THEN the system shall refuse the change, say who changed it and when, and show the current status.
- **EARS-869.** IF the work id is not in the shown valid world, or the world shown is the public example or unavailable, THEN the system shall refuse the change and save nothing.
- **EARS-867.** IF a work's id disappears from the file, THEN the system shall keep its saved status, leave it out of everything derived, and use it again when the id returns.
- **EARS-868.** The page shall offer an index — the atlas — of goals, obstacles and people with their works in the HTML layer, each entry opening its card or recipe.
- **EARS-870.** The top-bar controls and every panel (the atlas, the work card, the obstacle's keys, the recipe, the person's list, the problems list) shall be reachable and operable from the keyboard.

### H. Live rebuild

- **EARS-871.** WHILE the page is open, it shall check for statuses changed by others and for a new world version every 30 seconds and on returning to the tab, so that a file change appears within two minutes.
- **EARS-872.** WHEN a new world version arrives, the scene shall show the difference without a page reload: new objects appear (a new goal rises out of the fog with its patch of land; a new object on fogged ground stays under the fog), removed ones fade, moved ones walk to their new place.
- **EARS-873.** WHILE a newer world file is invalid, an open page shall keep the world it already draws.

### I. Problems lead to their place

- **EARS-881.** The page shall list the current problems — closed obstacles with a started key, «жду другую сторону», stale works, overloaded people — and show their number on «Что мешает» in the top bar.
- **EARS-882.** WHEN a member clicks a problem in the list, the camera shall move to its place and light it above the dimmed world with a soft ring.

## CRUD check (task-cycle stage 1a) — the work status

- **Create:** not in the UI — works come from the file; a status row (keyed by world file + work id) appears on the first change; an insert that loses a race to another first write is refused by EARS-865.
- **Read:** the scene, the work card, the person's list, the recipe, the obstacle's keys, the index, the problems list.
- **Update:** the status, by any member (EARS-862, 865, 866, 869).
- **Delete:** not supported — removing a work is a file edit; its status row is kept (EARS-867). Clearing = setting «не начато»; fog returns over ground no started work reveals any more (EARS-835 is a WHILE rule over the derived «revealed» ground, deliberately with no stored «revealed» flag: the fog is a pure function of the file and the current statuses).
- World objects (regions, places, obstacles, goals, people): create/update/delete only through the file (agent or people; git history is the world's chronicle). Mouse editing is out of scope.

## Design gate (stage 1b)

Passed. The owner picked variant **3b** on 2026-12-01 (#637, round 3, after round 2's feedback), with two follow-ups folded in before vendoring: long lists scroll inside the panel, and the selected object is marked by a soft ring instead of a filled spotlight. The pick is vendored into `design-source/world/` with its provenance row; `design-source/world/README.md` lists the rules the build follows («The surface» carries them as decisions) and the states the mockup does not show (loading and error, the refused write, an empty world, focus order, panel motion, an open panel on «Перечитать мир») — those are decided at build within these rules.

**Roads, fog and obstacles against the pick (2026-12-02).** The ruling changes the world's geography, not the game UI, so 3b stands. Checked against `design-source/world/screens/`: the fog in the mockup is already a soft-edged cloud over unexplored ground at the world's edge (consistent with EARS-835 — the build keeps that look, now over everything not revealed); the fenced doctors' town sits on the road with the fence across it (consistent with EARS-828). Two conflicts, where this spec wins on behaviour and the screens stay the reference for the look only: (1) `card.png` stands the barrier at the roadside with the road running past it — under EARS-828 the barrier's arm lies across the road, flanked by forest; (2) the mockup's roads fork from one another away from the castle — under EARS-836/829 every road leaves the castle by its own exit and never forks or joins. The flanking terrain uses the scene's existing trees and bushes (code-drawn scenery in the style), packed dense; rocks or a river would need new art on the owner's second sheet. `TODO(Антон): forest only, or add rocks and a river to sheet 2 (#636) as further impassable terrain`

## Acceptance scenarios

Live stand, signed in as the seeded member, reading the stand-only world file (the starter world, ≈20 objects from the brief's sketch, plus a barrier with its key) with seeded statuses. File changes on the stand are made by asking the agent to commit them to the stand file.

1. **Open the world.** Open `/p/world` from the launcher tile without signing in again: the page fills the screen with the game's own interface and no portal top bar — only the game's top bar («← На портал», «Мир команды», «Атлас», «Что мешает» with its number, «Перечитать мир»). Everything is under fog except the capital (with a building under construction), the ground around the places where work has started, and a small patch around each goal. Three roads leave the capital, each by its own exit, and never touch again: the pilot road runs past the factory with loose conveyor parts, the podcast studio (unlit, an empty chair) and the platform site (the doctors' fence key lying there), to the НМО barrier standing across the road with a red lamp and forest on both sides — nobody could walk around it — and then disappears into the fog; beyond the fog the pilot goal stands on its own patch, «k/n» on its flag. The pharma goal shows on its own patch with its fortress (a wall with guards) standing across the road right before it, and the road from the capital to the fortress under fog; the later-stage road leaves the capital grey and runs into the fog. Two people working at the factory stand side by side, both visible. Drag and zoom. — EARS-801, 808, 811, 820, 821, 822, 823, 825, 827, 828, 829, 831, 833, 834, 835, 836, 837, 838, 839, 841, 844, 847, 848.
2. **Signed out.** Open `/p/world` in a private window: sent to sign-in. — EARS-802.
3. **Read a goal and a lock.** Click the pilot goal: the panel opens at the right edge, the world dims and the goal stays lit with a soft ring; the goal shows «k/n», the panel its recipe slots, «k из n», the done inputs and who does the missing ones. Click the doctors' fence: its keys and who makes them, in the same panel. Open the same goal from «Атлас» with the keyboard only. — EARS-844, 845, 849, 868, 870.
4. **Move a person.** Click a character: their works are listed. Open one and set «в работе»: the character walks there and kneels with a tool, and the card shows you as the last author. Set «несу результат»: they carry a document. Set «жду другую сторону» on a work that waits on the pharma fortress: the fog opens wider around the fortress — forest on both sides of it now in view — and they stand at the wall, impatient; the road between the capital and the fortress stays fogged where nothing reveals it. Set «готово» on the fortress key: the guards leave. Then set «готово» on the barrier's key: the lamp turns green and the road through it is clear, the forest stays. Start the last key of the doctors' fence: the fog lifts around the fence across the pilot road; set it «готово»: the key disappears and the gate opens. Set every work that revealed a stretch back to «не начато»: the fog closes over it again. Set «готово» on the last conveyor part: the conveyor is assembled. When that person has no active work left, they walk back to the capital. Set a status equal to the current one: nothing changes. — EARS-808, 835, 842, 846, 826, 850, 851, 852, 853, 857, 859, 860, 861, 862, 863, 866.
5. **Two windows.** Open the same work's card in two windows; change it in one, then in the other: the second is refused, naming who changed it and when, and shows the current status. — EARS-865.
6. **How people are doing.** A person seeded with a work «в работе» changed longer ago than the threshold sleeps on a sofa at that place. A person seeded with four active works at the factory sits buried under a pile of parts; one seeded with six works at the studio is buried under a taller pile of papers. A person with a fresh work and a stale one works at the fresh one, and the stale one shows up only in the problems list. No icons over heads; status colours only on the work card and in the problems list. Open «Что мешает» (its number matches the list) and click «жду другую сторону»: the camera flies to the place and lights it with a soft ring. — EARS-830, 850, 852, 854, 855, 858, 881, 882.
7. **The world updates.** Ask the agent to add a region with a goal, and a new road to it with a fortress on it, to the stand file and to remove a building; press «Перечитать мир» (or wait up to two minutes): the new goal appears on its patch, the road to it under fog, the building is gone, the other regions do not move. Remove a work and put it back: its status returns. — EARS-817, 824, 867, 871.
8. **A broken file.** Ask the agent to commit an invalid stand file: the world stays, and an error names the object. — EARS-813, 814, 873.
9. **Nothing else touched.** The path map works as before. — EARS-803.
10. **The world animates (after slice 8).** Repeat scenario 7 with another goal on a new road with a fortress, and a pinned building moved: the goal rises out of the fog with its patch of land while its road stays under the fog, the removed building fades, the moved one walks over. — EARS-872.

### Verified by CI, not by the owner

EARS-809, 812, 815, 816 (source fallbacks), 804, 805, 806, 807, 810, 818, 819 (file validity), 820, 821, 822, 823, 824, 827, 828, 829 (placement determinism, pins, no overlap, stability, stops in road order, obstacles across their road with unbroken flanks, roads sharing no cell outside the capital), 808, 834, 835 (the revealed ground as a pure function of the file and the statuses, including fog returning when a work goes back to «не начато»), 832 (placeholder fallback), 840 (catalogue: one meaning per sprite), 856 (no score fields in the model), 864 (an integration test asserts the `core.audit_event` row with old and new `status`), 865, 867, 869 (concurrency, orphaned statuses and refused writes at the data layer).

## Delivery slices (opened by `spec-issue-graph` after the go)

1. Shared read-only private-repo reader at platform level: per-file cache entries, conditional requests, bounded bypass.
2. World file schema, parser with located errors and validity rules, last-valid keeping, placement engine, the public example, `WORLD_FILE` in the three `.env` examples and the `next.config.ts` trace.
3. Status storage: `core.world_work_status` (world_key, work_id, status, status_changed_at, version) + migration + audit trigger + the member read/write endpoint with the version and current-world checks. Landed in #639: `world_key` is the loader's file label (`WorldLoad.file`, `repo@branch · path`), one row per (world_key, work_id) under a unique index, the author is the database-stamped `updated_by`, migration `0022_world_work_status`; the read and write operations are `workStatuses()` / `changeWorkStatus()` in `src/lib/world/status-service.ts` (the shown world is an input of the checks) and the member write endpoint is the Server Action `changeWorkStatusAction` in `src/modules/world/actions.ts`, which checks against the world the server shows (`getWorld()`), never a list sent by the client.
4. Art.
   a. Cut sheet B (alpha 250–254 → 255, dust < 32 → 0, connected regions) into `public/p/world/` (served at `/p/world/<name>.png`), the catalogue, style-matched placeholders; the sheet vendored into `design-source/world/`.
   b. The second sheet — **produced by the owner** from a prompt the agent prepares: the empty chair, the factory, studio and doctors' town buildings, the action poses (asleep on a sofa/bench, buried under parts, buried under papers, impatient waiting, kneel and carry for every catalogue look), the open gate, the wall with and without guards, lit and unlit buildings, a construction site, capital buildings, ground and road tiles, fence corners, back and side views; then cut like 4a. Name plates are drawn by code in the style's lettering, not from art.
5. Design gate: 2–3 game-UI compositions in style B, no portal chrome → the owner's pick (3b, 2026-12-01) vendored into `design-source/world/` (#637).
6. The page and the scene, in four reviewable steps:
   a. the `/p` layout split (gate without chrome, «The surface») and the full-screen page, scene, camera, regions, objects, fog, grey, light;
   Landed in #640: the scene model is built on the server by `buildScene` (`src/lib/world/scene.ts`, pure, no status or colour in it — EARS-830) and painted by a Phaser 4.2.1 scene loaded client-only (`src/modules/world/view/phaser-scene.ts`); «top-down with a slight tilt» is rows foreshortened by `SCENE_TILT`; a goal is a flag drawn by code with its «k/n» plate; a wall's key lies as a document, a gate's or a barrier's as a key; «Атлас» and «Что мешает» render inert until 6c/6d, the number already counts (EARS-881's definition); «Перечитать мир» is the Server Action `rereadWorldAction` (re-read bypassing the cache, then re-render — a failed read shows as the page's own source message).
   b. characters, actions and the per-person precedence;
   Landed in #641: the precedence is the pure `characterPlans` (`src/lib/world/characters.ts`: one plan per person — action and spot — from `personState`), and `buildScene` (now given the request time) turns it into sprites. Each place's and obstacle's yard — the ground between its base and the street in front — is sized from the file alone (EARS-820): for everyone who can ever stand there (`possibleCrowds`: the people with a work at that place, or a «жду другую сторону» work waiting on that obstacle), each at their widest shape (the bench, or the pile at the most works over the threshold the file allows), so statuses and the passing of time never move a building, an obstacle, a goal or a street. Today's crowd is packed inside that fixed yard (`packCharacters`), always at full size — never shrunk: people stand side by side on the ground strip in front of the base, up to four per line, nearest the middle and off the spot's own name tag; the next line steps further forward on the yard. No figure (with its pile or bench) or name tag meets a building, another figure or tag, the things lying there or a street. The things lying at a place moved to slots behind that line, off the street. Asleep is the look's standing cut-out turned onto a code-drawn bench; buried is that cut-out behind a pile of conveyor parts and crates or of documents, three pieces more per work over the threshold, at most three layers high — beyond that the pile grows wider, so the head and shoulders always stay in view; «в работе» rocks over the tool and «жду другую сторону» shifts impatiently, leaning towards the obstacle (Phaser tweens — movement, never a marker). Until sheet 2 (4b) cuts kneel and carry for every look, a look without them borrows look A's.
   c. work card, person list, obstacle keys, recipe, index, status writes, polling;
   Landed in #642: the panels' data is the pure `worldPanels` (`src/lib/world/panels.ts`: cards, people, obstacles' keys, goals' recipes and the atlas from the shown world and the saved statuses, current works only — EARS-867), built on the server beside the scene; the panels (`src/modules/world/view/WorldPanels.tsx`) are the one `WorldPanel` with different bodies, every entry a button (EARS-870), the status chip the only place status colours appear (EARS-830). A click on a work (part, key, chair), a character (standing, buried, asleep), an obstacle or a goal opens its panel (`focus.ts` maps sprites to objects); while a panel is open the main camera is dimmed and desaturated (colour-matrix filter plus a veil) and a second «lift» camera draws only the opened object and its soft ring, flown into the free area left of the panel; a work with no sprite of its own lights its place. The card writes through `changeWorkStatusAction` (#639) and shows its refusal (EARS-865) and the current status; a new model repaints the running scene in place, keeping the camera and the open panel (EARS-863). The page re-renders itself every 30 s and on tab return (`polling.ts`, EARS-871); with the reader's ≈60 s cache a file change shows within 90 s, and an invalid newer file keeps the drawn world because `getWorld()` serves the last valid one (EARS-873). The README's «not shown by the mockup» items are decided as: the refusal is a tinted line under the picker; Escape or «Закрыть» closes a panel and returns the focus to where it was; a panel opens without motion while the camera flies (≈0.4 s, none under reduced motion); an open panel stays open across «Перечитать мир» and the 30 s checks, showing the new data.
   d. problems list and fly-to.
   Landed in #643 (code; the owner's acceptance on real art stays with #643 until #636): the list is the pure `worldProblems` (`src/lib/world/problems.ts`), read through `isStale` / `personState` — no second definition of stale or overloaded — and `problemCount` is its length, so the number on «Что мешает» and the rows cannot disagree (EARS-881). Rows come in kind order: closed obstacle with a started key («Закрытый замок»), «жду другую сторону», stale («Давно не двигалось»), overloaded («Перегружен»); a waiting work that is also stale is one row, as waiting. Each row is the type label, the title, a one-line reason and «Показать» (pressed «Показываю» on the shown row). «Показать» keeps the list open and focuses the problem's object: an obstacle; a waiting work's obstacle or place; a stale shown work's sleeper, any other stale work's own sprite or place (EARS-858: drawn nowhere else); an overloaded person — the 6c dim, ring and camera flight (EARS-882). Opened with no row shown, the list dims the world and lights nothing, like the atlas. A click on a panel button no longer reaches a sprite under it (Phaser hears releases outside the canvas), and the status picker stays focusable while a save runs (`aria-disabled`, not `disabled`).
7. The starter world (≈20 objects from the brief's sketch) committed to the maps repo as `worlds/bbm.yaml`, and its stand copy `worlds/stand.yaml` with a barrier and its key.
   Landed in #644: `worlds/stand.yaml` is `worlds/bbm.yaml` plus objects marked «Только стенд» — the barrier (`nmo-barrier`) and its key, four stand people and their works for scenario 6, and a stand-only studio (`stand-studio`), because scenario 1 needs the podcast studio unlit while scenario 6 needs six active works at a studio. The statuses come from `pnpm platform:world:acceptance-seed` (`tools/platform/world-acceptance-seed.ts`): opt-in (`WORLD_ACCEPTANCE_SEED=1`), refuses production and any `WORLD_FILE` but `worlds/stand.yaml`, checks the scenario 1/4/6 preconditions against the loaded stand file with the scene's own derivations before writing, sets staleness through `status_changed_at`, and on a rerun writes nothing or restores the acceptance state (works not in its plan go back to «не начато»).
   **— cut line: the owner's acceptance of the world (scenarios 1–9) runs on the stand in #643 (slice 6d), once 4b's real art, 7's stand world and 10's roads, fog and obstacles are in.**
8. Diff animation on a new world version (EARS-872, scenario 10).
9. The user instruction in the knowledge base (documentation DoD, `bbm-kb`).
10. Roads, fog and obstacles (owner ruling 2026-12-02), in five reviewable steps; the maps-repo files move in `bbm-academy-org/path-maps` PR `bbm-academy-org/path-maps#4` (merged right before 10a deploys, «The world file»):
    a. #668 the format: the `roads` list (`to`, `via`), the retired region keys `fog`/`road`, the road and obstacle validity rules, the public example moved — EARS-804, 805, 807, and 806 except routing.
    b. #669 placement and routing: stops placed in road order, each obstacle on its road with its flanking bands reserved, every road routed from its own capital exit sharing no cell outside the capital; the layout exposes road and flank cells — EARS-827, 828, 829, 806 (routing), 820, 824 still hold.
    c. #670 the scene's roads and obstacles: one continuous road per `roads` entry instead of the region-to-region curves, obstacles drawn across their road, dense forest on the flanks, grey roads to a later stage — EARS-836, 841, 842, 837.
    d. #671 the fog: the revealed ground derived from the file and the statuses (Terms), the fog over everything else with nothing drawn under it, roads drawn only on revealed cells, the region fog and the silhouettes removed — EARS-834, 835, 808, 872's appear rule handed to slice 8.
    e. #672 the stand: the acceptance seed's preconditions rewritten for scenarios 1 and 4 (what must be revealed, fogged, and across a road), checked with the scene's own derivations.

Follow-ups, not in this epic: retire `/p/path` after the owner accepts the world; move the path map and the contractor process (PR #546) onto the shared reader.

## Retired clause ids

Retired while Draft, never reused: the clause numbered 843 in the 8xx range.

## Out of scope

- **Phones, tablets and touch.** No phone or tablet layout, no responsive or narrow-viewport adaptation, no touch gestures; the world targets a desktop browser only (owner ruling 2026-12-01).

Live presence of other people and multiplayer; Plane sync; filling the world from transcripts, Plane and chat (BBMP-293); the controllable facilitator character (BBMP-294); personal characters per colleague (v1 uses the catalogue looks with a name plate); resources travelling along the road from the capital (brief §3 — decoration, after v1); editing the world with the mouse; a UI over the edit journal; points, ratings, rewards; a webhook from GitHub; removing or changing the path map.

## Open questions

None block the build. The owner's dependency: the second art sheet (slice 4b) gates the acceptance, not the build — development proceeds on placeholders (EARS-832). Open for the owner, decided by default until then:

- `TODO(Антон): forest only, or add rocks and a river to sheet 2 (#636) as further impassable terrain` — default: dense forest from the existing scenery.
- `TODO(Антон): confirm the reveal radii on the stand at #643 acceptance` — default: 3 cells around a started work's place, 1 cell around a goal.
- `TODO(Антон): the world's content behind the new roads` — the pharma goal and its recipe, and the stop order of the pilot road, are drafted in the maps-repo files with their own `TODO(Антон)` lines; content, not format, so they do not block any slice.
