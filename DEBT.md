# DEBT.md — minor convention deviations (decision-debt lite)

Rules (issue #65, owner decision 2026-07-24; #92, 2026-07-30):

- **Significance threshold:** anything serious gets its own GitHub issue —
  never a line here. This file is for small, deliberate deviations only.
- **"First incident" is a BANNED return condition** for gaps touching
  money/computed data or the only editing path for an entity — those are not
  small deviations and go straight to their own issue (#92, 2026-07-30).
- **Every line carries a return condition** (what event or date brings it
  back). Lines without one do not survive a sweep.
- **Mandatory sweep** on every `/wrap` and at every epic close: each line is
  either fixed, promoted to an issue, or explicitly written off — never
  silently kept.
- **Entry end anchors are immutable:** every active debt block is followed by
  `<!-- debt-entry-end: <stable-id> -->`. A sweep that removes/promotes the body
  MUST preserve that anchor as the tombstone for Git's union merge.
- **Permanent append marker:** add new active entries immediately before the
  `debt-append-marker` HTML-comment line — named here without its `<!--` /
  `-->` delimiters on purpose, so the literal marker string occurs exactly ONCE
  in this file and a naive `String.replace` cannot hit a quotation of it instead
  (PR #488 and PR #495 each did). Each new entry carries a new unique end
  anchor. Historical sweep notes live after that marker.
- **Merge semantics:** root `.gitattributes` sets `/DEBT.md merge=union`, so
  two branches that append different root-ledger entry blocks keep both blocks
  instead of conflicting. Union does not guarantee relative order between two
  concurrent appends; the invariant is structural: every body stays with its
  anchor, every anchor stays unique, and the permanent marker remains after all
  active blocks. The immutable anchor is the line both sides keep when a sweep
  removes a body while another branch appends: union then has no body line to
  resurrect, but still has a stable insertion boundary. The tradeoff is that if
  a sweep deletes the anchor too, Git can silently resurrect the removed body;
  preserving anchors is therefore part of the file format and is checked against
  repository history by the unit test.
- **Why not newest-first:** putting new entries at the top would still make
  concurrent branches edit the same top hunk. It helps sweep ergonomics, not the
  merge-conflict root cause, so this file stays append-only with the union
  driver handling additive branches.

Entry format:

```
- [ ] YYYY-MM-DD <what was deviated & why> — return condition: <trigger> (#N)
<!-- debt-entry-end: YYYY-MM-DD-stable-id -->
```

<!-- entries below this line -->

<!-- debt-entry-end: 2026-08-11-8fcb3c6ffc -->

<!-- debt-entry-end: 2026-08-11-a0f80803db -->

- [ ] 2026-08-11 `decideEscapeBlock` still calls a session isolated whenever its
      `cwd` matches the worktree pattern, so a session that OWNS the main
      checkout and merely `cd`-ed into `.claude/worktrees/<N>` is blocked from a
      legitimate shared-checkout write (cwd `<main>/.claude/worktrees/79`,
      target `<main>/DEBT.md` → block), and the message then advises writing
      into worktree 79 — the mirror image of #187's false positives. Telling that
      session from a genuine worktree session needs true session identity, which
      `cwd` cannot carry; #187's approved design explicitly rejected inferring it,
      so the residual class is routed rather than fixed — return condition: first
      Edit/Write block of a legitimate shared-checkout write from a session that
      owns the main checkout (mirror of #187; PR #189 review blocker 2)

<!-- debt-entry-end: 2026-08-11-6583582d65 -->

- [ ] 2026-08-10 the `/p/okr` DASHBOARD surface (`src/app/(platform)/p/(workspace)/okr`)
      still has no vendored design source in `design-source/` after another touch
      (#181, a geometry-only fix like #79/#180 before it): the design-process rule
      back-fills a pre-#138 surface "on first touch", but the original is a
      Claude.Design canvas only the owner can export, and the owner declined to
      engage with the back-fill question in-session (2026-08-10). Geometry fixes
      measure against live-stand reference numbers (PR #180 / PR #188 comments),
      so nothing was built from prose — return condition: the first task that
      changes THIS surface's DESIGN (layout/palette/composition) rather than its
      geometry vendors the canvas before building (#181). **Scope narrowed
      2026-09-02 (#440 sweep), because the naked phrase "the OKR surface" was
      about to catch the wrong screen.** `e38de64` (#404) and `7724147` (#416)
      both touched `src/app/(platform)/p/(workspace)/admin/okr` — the OKR section of the
      `/p/admin` cabinet, a DIFFERENT surface which already has its own
      provenance row (`design-source/p-admin-shell.html`, `fidelity: wireframe`,
      #315) and therefore its own, separate readiness question. The `/p/okr`
      dashboard itself has had no commit since 2026-08-10, so THIS condition has
      not fired.

<!-- debt-entry-end: 2026-08-10-caa8c9f751 -->

<!-- debt-entry-end: 2026-08-07-de2021c1b9 -->

- [ ] 2026-08-07 `provision.sh`: `IDP_DEV_HOSTS=','` yields origins with empty
      hosts (`http://:3000`) — pre-existing input-validation hole, orthogonal to
      #170's diff, flagged as nit 5 of PR #179's review and deliberately not
      fixed there — return condition: the next task that touches
      `generate_uris` or adds host-axis configuration (#170)

<!-- debt-entry-end: 2026-08-07-482a0dce22 -->

- [ ] 2026-08-07 agent-opened PRs trip the `assignee-milestone` guard on every
      open: `gh pr create` sets neither assignee nor milestone, so each
      implementer patches both by hand and re-runs the job (bit #178 and #179 on
      the same day). Root fix is a create-side wrapper (or a `pr:land`-style
      tail) copying assignee + milestone from the linked issue (#80).
      **Return condition FIRED 2026-09-02 (#440 sweep): PR #430** (the finance
      requests board, #388) is open with `assignees: []`, `milestone: null`
      and a FAILING `assignee-milestone` check — the dispatch-brief instruction
      is prose, and prose does not fire. Note what the merged history proves and
      does not prove: the last 60 merged PRs all carry both fields, because each
      implementer patched them by hand AFTER the guard went red. The guard works;
      nothing sets the fields at create time. **Promoted 2026-09-02 to #442**
      (the create-side wrapper). The line stays here until #442 lands, because
      until the wrapper exists the deviation is still live — return condition,
      superseding the above: #442 closed.

<!-- debt-entry-end: 2026-08-07-01f12872fe -->

<!-- debt-entry-end: 2026-08-06-01cdf09cad -->

<!-- debt-entry-end: 2026-08-06-9c4363b31b -->

<!-- debt-entry-end: 2026-08-06-620bacd10f -->

<!-- debt-entry-end: 2026-08-05-6f37d6258d -->

- [ ] 2026-08-05 `deploy:prod --rollback <sha>` accepts any sha with no
      ancestor/deployed-history check — an operator typo can "roll back" to an
      arbitrary commit (#137, review of PR #155). The original return condition
      «first rollback in anger» is a **first-incident trigger on the production
      deploy path**: the incident IS the loss (the running production app, plus
      recovery by another deploy under incident conditions), which is the same
      argument this file's own rules use to ban that shape for money and computed
      data. Replaced rather than waited on. **Promoted 2026-09-02 to #443**
      (validate the sha before anything is shipped) — return condition,
      superseding the above: #443 closed.

<!-- debt-entry-end: 2026-08-05-00c2fc95bc -->

- [ ] 2026-08-05 inaugural release digest walks the full release history
      serially — return condition: digest step visibly slow (>30 s) once
      release count grows (#137, review of PR #155)

<!-- debt-entry-end: 2026-08-05-0a2c516a3d -->

- [ ] 2026-08-05 migration-ledger read in `deploy:prod` hard-requires `psql`
      on the workstation — return condition: first deploy attempt from a box
      without psql (#137, review of PR #155)

<!-- debt-entry-end: 2026-08-05-69629acc81 -->

<!-- debt-entry-end: 2026-08-05-e5366ddfb7 -->

- [ ] 2026-08-05 `tools/lint/test-presence-lint.mjs` (called
      `tdd-signal-lint.mjs` until the #355 rename on 2026-08-27): substring path
      matching — a spec that merely MENTIONS a module path counts as covering it
      (nothing masked today; anchor needles to import statements like
      `IMPORTS_GUARD_LIB_RE` does) — return condition: first test-presence
      finding disputed as false, or the guard's WARN→BLOCK promotion review
      (2026-09-02 window) (#136, review of PR #154). `tdd-order-lint.mjs`
      inherits the same `needlesFor` and so the same weakness, one direction
      milder: there the needle is matched against ADDED PATCH lines only.
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `test-presence`:
      **promoted to
      BLOCK**, with THIS defect weighed and recorded in the register's promotion
      cell as an accepted limit: the substring match is a false **PASS** — it can
      let a violation through, it cannot invent one, and a guard that only
      under-reports cannot stop legitimate work. **The decision is taken; the
      defect is not fixed,** and its cost changed direction — at BLOCK the gate
      now certifies test presence it never actually verified. Return condition,
      superseding the above: the first `test-presence` or `tdd-order` finding
      disputed as false, or the next edit to `needlesFor` — whichever comes
      first.

<!-- debt-entry-end: 2026-08-05-8fa8f75d9b -->

<!-- debt-entry-end: 2026-08-05-39d11e3194 -->

- [ ] 2026-08-05 `tools/gh/handoff-verify.mjs`: a segment naming ≥2 refs with one
      claim pins the claim on none of them and degrades to INFO (a false PASS is
      cheaper than a false STALE in a gate that exits 1) — return condition:
      revisit if real handoff runs produce INFO rows that should have been caught
      as STALE, i.e. the rule starts hiding genuine drift (#134, review of PR #150)

<!-- debt-entry-end: 2026-08-05-05b8797876 -->

- [ ] 2026-08-05 legacy Russian agent-tool prose (owner ruling, 2026-08-05: all
      project artifacts are English) — return condition: translate each file in
      its own no-behaviour-change commit before the next material edit. Worked
      off 2026-08-06 (#142) for `tools/gh/pr-land.mjs` and its spec. Worked off
      2026-08-16 (#238) and 2026-08-17 (#253) for the agent-facing `tools/gh` CLI
      files, their matching test prose, and
      `.claude/skills/spec-issue-graph/SKILL.md`; legacy Russian parser fixtures
      remain only as intentional compatibility data. **The trigger has now fired
      on every remaining file and was missed twice** (#440 sweep, 2026-09-02):
      `tools/gh/lib/gh.mjs` (~90 lines of prose plus user-facing error strings)
      was materially edited by `39973aa` (#234); `tools/hooks/dispatch-guard.mjs`
      by `2f4a2cd` (#393); `tools/hooks/deviations-gate.mjs` by `320d60d` (#417)
      and `2f4a2cd` (#393). Two things the sweep checked and is recording so the
      next one does not re-file them: the Cyrillic in
      `tools/dev/task-worktree.mjs` is a **transliteration table** (data, not
      prose) and stays, and the Russian tokens inside `deviations-gate.mjs`'s
      `DEVIATIONS_MARKER_RE` and its «нет» recognizer are **functional** — they
      match the stage-7 marker agents actually write. **Promoted 2026-09-02 to
      #444** — return condition, superseding the above: #444 closed.

<!-- debt-entry-end: 2026-08-05-61162d4aea -->

- [ ] 2026-08-06 `pnpm pr:land <n>` on an ALREADY-MERGED PR resumes the tail with
      no gate in front of it (#142): a mistyped number moves the board of whatever
      that PR closes and runs `worktree:teardown` for its issue numbers. Accepted
      because the gate never protected a merged PR either — it refused it outright —
      and the blast radius is bounded (a Done set on a Done, teardown behind an
      existence check, a read-only sweep). Return condition: a real run moves the
      wrong issue's board row, or the resume path grows a stage that is not
      idempotent — then gate the resume on the `Closes #N` of the PR matching the
      worktree/branch the caller is in (review of PR #161)

<!-- debt-entry-end: 2026-08-06-3c9d79cef1 -->

- [ ] 2026-08-06 `tools/dev/worktree-teardown.mjs` `cleanupBranch()` never deletes
      a branch merged by `--squash`: it tests `git merge-base --is-ancestor`, which
      a squash merge never satisfies, so every landed task branch is kept and
      accumulates locally (`chore/dev-stand-contract`, `docs/108-…`, `feat/13-…`,
      `fix/48-…` were all merged and all still present when this was written).
      `pr:land` now tells the truth about this instead of promising teardown will
      do it (#142). Teaching teardown to recognise a squash merge (e.g.
      `git cherry`, or `--is-ancestor` against the PR's merge commit) is a
      behaviour change to a destructive tool, hence its own task, not a rider on
      #142 (review of PR #161). **Return condition rewritten 2026-09-02 (#440
      sweep): the previous text stated the REMEDY where the trigger goes, so this
      line could never fire and no sweep could ever act on it.** Return condition:
      the next edit to `cleanupBranch` or to `worktree-teardown.mjs`'s branch
      handling, or a local checkout carrying ≥10 merged-but-undeleted task
      branches (`git branch --merged` against the squash-merged set), whichever
      comes first.

<!-- debt-entry-end: 2026-08-06-fe94868264 -->

<!-- debt-entry-end: 2026-08-04-a2a203497d -->

- [ ] 2026-08-04 Тесты `gh-board-tools`: фикстуры `parsed` собраны руками, не
      через parseArgs — дрейф CLI-контракта тесты не поймают. Замечание ревью
      PR #141 — return condition: первое изменение CLI-флагов set-board-status (#132)

<!-- debt-entry-end: 2026-08-04-0cf7baa7fd -->

- [ ] 2026-07-30 `worktree-teardown.mjs`: в robocopy-фолбэке финальный
      `cmd /c rmdir /s /q \\?\<путь>` — no-op (cmd.exe не понимает `\\?\`-префикс);
      первая ступень PS 5.1 отрабатывает, так что исход — честный exit 1, не потеря
      данных. Лечится вызовом rmdir с обычным `winPath` — return condition: первый
      реальный заход в robocopy-фолбэк (teardown упал с exit 1 на long-path) (#90)

<!-- debt-entry-end: 2026-07-30-4ac165c83d -->

- [ ] 2026-08-14 `pnpm install` в свежем worktree печатает
      `[ERROR] Was not able to set git hooks … ENOTDIR: mkdir '<wt>/.git/hooks'`:
      `simple-git-hooks` не знает, что в worktree `.git` — файл, а хуки живут в
      общем каталоге основного чекаута. Хук на деле РАБОТАЕТ (lint-staged
      отработал на первом же коммите в worktree 214), то есть сообщение ложное, но
      читается как «хука нет» — в этой сессии я на нём построил неверный вывод и
      сообщил его владельцу. Лечится проверкой на worktree перед вызовом
      `simple-git-hooks` в `prepare` — return condition: первый случай, когда
      сессия из-за этого сообщения пропустит проверки «раз хука всё равно нет»,
      или ближайшая правка `prepare`. Всплыло при работе над #214, чинится в
      worktree-тулинге (#90). **Promoted 2026-09-03 to #453** — return condition
      сработала: сессия #436 (worktree 436, PR #451) прочитала ERROR в конце
      `pnpm install` и сделала все девять коммитов с `--no-verify`, считая, что
      хука нет. Вреда не вышло только потому, что вся линтерная и тестовая
      батарея была прогнана руками перед PR. Строка остаётся до мержа #453 —
      пока `prepare` печатает ложную ошибку, отклонение живое.

<!-- debt-entry-end: 2026-08-14-0dea1e1a7d -->

- [ ] 2026-11-09 Бокс macOS (Юлия) не описан: `.claude/rules/dev-env.md` знает
      только Windows-бокс (portable Node 22 в `%LOCALAPPDATA%`, PowerShell-команды
      гашения стенда). Здесь Node 22 — `brew node@22` первым в PATH через
      `~/.zshrc`. И, в отличие от записи выше, хуков здесь ДЕЙСТВИТЕЛЬНО нет:
      в основном чекауте `pnpm install` не запускался, общий `.git/hooks` пуст
      (только `*.sample`), а `prepare` в worktree их поставить не может (тот же
      ENOTDIR). Вся работа по #545 шла без pre-commit, батарея прогонялась
      руками. Лечится разделом про macOS в `dev-env.md` и установкой хуков в
      общий каталог (или фиксом #453) — return condition: следующая сессия на
      этом боксе, либо мерж #453. Всплыло при работе над #545.

<!-- debt-entry-end: 2026-11-09-6d8caae4df -->

- [ ] 2026-08-14 `.github/branch-protection.json` and the live protection on `main`
      drift independently: editing the file does not touch the branch, and editing
      the protection in the GitHub UI does not touch the file. Nothing detects the
      divergence — a guard could diff the payload against
      `GET …/branches/main/protection` on every PR. Low stakes while both are
      changed by hand in the same motion, which is what #216 did. Return condition:
      the first time the two are found out of sync, or the next edit to either
      (#216)

<!-- debt-entry-end: 2026-08-14-731955ffe7 -->

- [ ] 2026-08-14 `gateConditions` in `tools/gh/pr-land.mjs` still inspects
      `mergeStateStatus` value by value (only `BEHIND` today), so every state the
      now-live protection can produce has to be remembered one at a time. `BLOCKED`
      — what an unresolved inline review thread produces under
      `required_conversation_resolution` — slips past, and the gate reports green
      while the server refuses. Reachable today only via a human inline comment:
      the reviewer subagent posts plain PR comments, which create no threads. The
      structural fix is a THREE-way classification, not a two-way allow-list —
      merge / refuse / poll again. Whoever picks this up must not map
      `BLOCKED → RED`: `BLOCKED` is the normal state of a PR whose required `ci`
      check has not gone green YET, and `pr:land` is designed to be launched into
      exactly that state and wait it out (`--timeout`), so reddening it would abort
      the gate before the wait it exists to perform. Observed on this very PR:
      `BLOCKED` with `lint-and-typecheck` pending, `CLEAN` minutes later. `UNKNOWN`
      is transient for the same reason — GitHub has not finished computing
      mergeability. So this is a design change to the gate on the critical path of
      every merge, not a three-line edit — which is why it is routed rather than
      rushed in. Return condition «the next edit to `gateConditions`» FIRED in #222,
      which edited the `findAgentApproval` call site and the stale-verdict message —
      and the three-way classification was deliberately still not made there, because
      #222 declares it out of scope and a redesign of the merge gate is not a thing to
      smuggle into a freshness fix. Explicitly re-deferred, with a trigger that no
      longer fires on any edit to the function: the first inline review thread on any
      PR, or the next edit that touches `mergeStateStatus` handling itself (#216,
      re-deferred in #222)

<!-- debt-entry-end: 2026-08-14-2d19fac77b -->

- [ ] 2026-08-14 `isBaseMergeCommit` (`tools/gh/pr-land.mjs`, #222) cannot tell a
      `gh pr update-branch` merge from one committed through GitHub's **web
      conflict editor** («Resolve conflicts» → «Commit merge»), and the second one
      carries whatever a human typed into the merged file. GitHub builds both
      server-side, so both come back with two parents, the base tip as the second,
      committer `GitHub <noreply@github.com>` and a valid signature — all four
      clauses pass. Confirmed from GitHub's own docs, not inferred: «GitHub will
      automatically use GPG to sign commits you make using the web interface» plus
      «click Commit merge. This merges the entire base branch into your head
      branch». The button is offered on the PR page at exactly the moment
      `update-branch` refuses, so it sits one click off the path this fix serves;
      `.claude/skills/merge-when-green/SKILL.md` now says not to take it, which is
      prose, not a guard. Separating the two needs CONTENT, not provenance —
      the merge's tree against a clean 3-way merge of its parents
      (`git merge-tree`), i.e. a fetch plus local git on the critical path of every
      merge; the cheaper `compare(base…merge)` variant was costed and refused
      because its false «dirty» rate is highest exactly in this repo's common raced
      case (two PRs appending to `DEBT.md` shift each other's hunk headers), which
      would disable the fix where it is needed most. Priced and declined, not
      overlooked. Return condition: the first time a session resolves a conflict in
      the web editor on any PR (its own action, so it is known at the time), or the
      next edit to `isBaseMergeCommit` (#222, round-2 review of PR #226)

<!-- debt-entry-end: 2026-08-14-6327d2f70c -->

<!-- debt-entry-end: 2026-08-14-a50a7e5e21 -->

- [ ] 2026-08-14 #220 added a top-level `permissions: contents: read` floor to `ci.yml`
      and `pr-body-guards.yml`, but NOTHING enforces that a workflow has one. A workflow
      added tomorrow with no top-level block silently inherits the repo default
      (`default_workflow_permissions: read` — read on every scope) and reproduces exactly
      the gap #220 was filed to close, with no guard noticing. `workflow-auth` is the
      natural home — it already parses every workflow and already resolves permissions the
      way GitHub does (job block else workflow block) — but today it only audits gh-GATED
      jobs, so a workflow of nothing but tree-local jobs is invisible to it. Not built in
      #220 deliberately: a new finding class in a guard is its own deliverable with its own
      spec fixtures and `guard-tests` spec (§8), and smuggling it into a posture PR would
      ship an untested rule on the meta-guard that polices every other workflow — return
      condition: the next workflow file added under `.github/workflows/`, or the
      `workflow-auth` WARN→BLOCK promotion review (2026-09-02 window), whichever comes
      first (#220, review of PR #223)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `workflow-auth`:
      **promoted to
      BLOCK**, with all three of its recorded defects — this one included —
      weighed as false **PASSES**: the guard never claimed to check a top-level
      `permissions:` floor, so the missing rule can only under-report. **The
      decision is taken; the defect is not fixed** — a workflow of nothing but
      tree-local jobs is still invisible to it, now under a BLOCK badge. Return
      condition, superseding the above: the line's own FIRST trigger, still
      unfired — the next workflow file added under `.github/workflows/`.

<!-- debt-entry-end: 2026-08-14-f2de673c1f -->

<!-- debt-entry-end: 2026-08-15-01bc69afb6 -->

- [ ] 2026-08-15 `pnpm lint:stage-b` classifies a PR as a UI diff **by path** — a
      non-test `*.tsx` / `*.css` under `src/` — so an **asset-only** change to a
      visual surface is invisible to it. PR #246 replaces the three vendored
      `/p/okr` WOFF2 binaries, which is exactly a change to how that page renders,
      and the `stage-b` check went green without ever looking for a marker. The
      blind spot is worst where it is least affordable: an asset regression is
      silent by nature — a wrongly-subsetted font does not error, it draws tofu,
      which is the same reason #230 was filed as an issue rather than a debt line.
      Widening the classifier is not one line (it has to say which asset types
      under which paths count as visual, without turning every `README.md` in a
      module into a UI diff), and doing it inside a font PR would put an untested
      rule change into a guard that gates acceptance — return condition: the next
      task that changes a visual surface WITHOUT touching a `*.tsx` or `*.css`, or
      the `stage-b` WARN→BLOCK promotion review (2026-09-02 window), whichever
      comes first (#230, iteration-end gate of PR #246)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `stage-b`:
      **promoted to
      BLOCK**, with all three of its recorded defects — this one included —
      weighed as false **PASSES**: the path-only classifier can miss a UI diff,
      it cannot invent one. **The decision is taken; the defect is not fixed,**
      and the cost is now larger, not smaller: a BLOCK guard answering «no UI
      diff» to an asset-only visual change reads as a cleared acceptance gate
      rather than a WARN nobody weighed. Return condition, superseding the above:
      the line's own FIRST trigger, still unfired — the next task that changes a
      visual surface WITHOUT touching a `*.tsx` or `*.css`.

<!-- debt-entry-end: 2026-08-15-586bd87345 -->

- [ ] 2026-08-15 `tools/lint/workflow-auth-lint.mjs` recognises a guard step by its
      `run:` line, so a guard invoked through a **composite action** (`uses:`) is
      invisible to `unaggregated-warn-step` — the step could carry
      `continue-on-error: true` with no aggregation row and the guard would say
      nothing. Deliberately not built in #207: closing it means resolving the
      composite's own `action.yml`, which is a different rule class with its own
      fixture shape, and no composite action exists in this repo today — so it
      would ship an untested rule on the meta-guard that polices every other
      workflow, for a shape nothing produces. Recorded in the guard header and
      `docs/ci-guardrails.md` §8 as a known limit, but prose does not fire and a
      return condition does — return condition: the first composite action added
      under `.github/`, or the `workflow-auth` WARN→BLOCK promotion review
      (2026-09-02 window), whichever comes first (#207, round-2 review of PR #245)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `workflow-auth`:
      **promoted to
      BLOCK**; this defect was weighed as a false **PASS** (a guard reached
      through a composite `uses:` action is simply not seen) and recorded as an
      accepted limit in the register's promotion cell. **The decision is taken;
      the defect is not fixed.** Return condition, superseding the above: the
      line's own FIRST trigger, still unfired — the first composite action added
      under `.github/` (none exists in the repo today).

<!-- debt-entry-end: 2026-08-15-25ed97380d -->

- [ ] 2026-08-15 the same guard-step detection misses a **matrix-interpolated**
      invocation: `run: pnpm lint:${{ matrix.guard }}` resolves to a guard only at
      runtime, so a matrix job running every guard as a WARN step would be exempt
      from `unaggregated-warn-step` entirely — the one shape where the rule matters
      most, since a matrix is how you would batch guards in the first place. Not a
      false positive but a silent hole, and it is adjacent to the batch collapse
      (#205 / PR #206) this whole check exists to make safe to re-attempt. Found by
      the round-2 reviewer of PR #245 while stress-testing the alias matcher —
      return condition: the first `.github/workflows/**` job that invokes a guard
      through a matrix or any other expression, or the same 2026-09-02 promotion
      review (#207, round-2 review of PR #245)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `workflow-auth`:
      **promoted to
      BLOCK**; this defect was weighed as a false **PASS** (a matrix-interpolated
      invocation resolves to a guard only at runtime, so the rule stays silent)
      and recorded as an accepted limit in the register's promotion cell. **The
      decision is taken; the defect is not fixed** — and it is still the shape
      where the rule matters most, since a matrix is how guards would be batched.
      Return condition, superseding the above: the line's own FIRST trigger,
      still unfired — the first `.github/workflows/**` job that invokes a guard
      through a matrix or any other expression.

<!-- debt-entry-end: 2026-08-15-51ba26ac00 -->

<!-- debt-entry-end: 2026-08-17-a1f0c255e1 -->

<!-- debt-entry-end: 2026-08-17-b2e1d255e2 -->

- [ ] 2026-08-17 the dev-stand sign-in helper of `tests/e2e/hours-core-parity.e2e.spec.ts`
      duplicates the one in `tests/e2e/hours-prod.e2e.spec.ts` (absolute prod origin
      vs `baseURL` stand) — return condition «the next e2e spec that signs in, or
      the first edit of either helper» (#255, PR #259) **FIRED**: seven signing-in
      specs have been added since (`finance-f1b`, `finance-documents`,
      `member-admin`, `member-admin-pagination`, `p-admin-cabinet`, `p-launcher`,
      `platform-claim-gate`), every one of them on the shared helpers. **Promoted
      2026-09-02 to #445** together with the `2026-08-25-6b0d4c1a83` line, which
      had converged on the same remedy — return condition, superseding the above:
      #445 closed.

<!-- debt-entry-end: 2026-08-17-c3d2e255e3 -->

<!-- debt-entry-end: 2026-08-18-d4c3b256f1 -->

<!-- debt-entry-end: 2026-08-19-e7a1b201f2 -->

- [ ] 2026-08-20 `stage-b-lint` now reads the Stage-B verdict off the `Part of #N`
      parent's comments (#299, PR #303), so ONE `Stage-B: GO` recorded on a
      long-lived parent satisfies the check for every later slice of it,
      indefinitely — the verdict is not slice-scoped. Correct direction (that is
      where a slice's GO is actually recorded) and harmless at WARN, but a real
      weakening ahead of the BLOCK promotion — return condition: before the
      `stage-b` BLOCK promotion window opens, earliest 2026-09-02
      (`docs/ci-guardrails.md` §5) (#299, PR #303 review round 2, N2)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `stage-b`:
      **promoted to
      BLOCK**; the parent-GO weakness was weighed as a false **PASS** and
      recorded as an accepted limit in the register's promotion cell. **The
      decision is taken; the defect is not fixed,** and the promotion is exactly
      the event this line said to act BEFORE — so what was accepted is that a
      BLOCK gate can be satisfied for a slice by a verdict the owner gave on an
      earlier one. This line had NO event-shaped trigger left (its only one was
      «before the window opens»), so the restatement supplies one. Return
      condition, superseding the above: the first slice PR observed clearing
      `stage-b` on a parent `Stage-B: GO` recorded BEFORE that slice's work
      began (noticed in review or by the iteration-end gate), or the next edit to
      `extractLinkedIssues` / the parent-comment resolution in
      `tools/lint/stage-b-lint.mjs`, whichever comes first.

<!-- debt-entry-end: 2026-08-20-b7f41c9a02 -->

- [ ] 2026-08-20 `spec-link-lint` resolves the linked issue from `Part of #N` too
      (#299, PR #303), so a chore-class slice of a `Feature`-typed epic parent
      inherits the parent's type and can be asked for a spec link it does not owe.
      WARN and low volume today — return condition: before the `spec-link` BLOCK
      promotion window opens, earliest 2026-09-02 (`docs/ci-guardrails.md` §5), or
      the first slice PR this fires on, whichever comes first (#299, PR #303
      review round 2, N3)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `spec-link`:
      **promoted to
      BLOCK** — and this is the one promoted guard whose recorded defect is a
      live false **BLOCK** class, not a false PASS. It was promotable because
      `docs/ci-guardrails.md` §3 clause (d) is satisfied: `spec-exempt: <reason>`
      is reachable without leaving the PR, so a wrongly-typed slice costs one
      escape line rather than a dead end. **The decision is taken; the defect is
      not fixed,** and each firing now costs a red gate plus that escape line
      instead of a WARN nobody had to answer. Return condition, superseding the
      above: the line's own second trigger, still unfired — the first slice PR
      this fires on.

<!-- debt-entry-end: 2026-08-20-4e6a80d1c7 -->

- [ ] 2026-08-24 a tracker issue body must be edited by downloading it to a file
      and writing it back with `gh issue edit --body-file`, with a **post-write
      non-ASCII integrity check** (re-read the body and compare its non-ASCII
      characters against the source): an in-place regex rewrite of #112's body on
      2026-08-24 round-tripped the text through a non-UTF-8 codepage on this
      Windows box and corrupted every em dash into mojibake, caught only by eye.
      The class is the pipeline, not that one issue — any `gh issue edit` /
      `gh pr edit` that pipes body text through a shell here can do it, and the
      damage is silent because GitHub stores the mojibake without complaint.
      Recorded rather than fixed because the remedy belongs inside `tools/gh/`
      (a shared read-modify-write helper with the check built in), not bolted
      onto a retro's DEBT commit — return condition: a second corruption incident
      on any issue or PR body, or the next tooling touch of `tools/gh/`,
      whichever comes first (session retro 2026-08-24). **Promoted 2026-08-26 to
      #361** (the `tools/gh/` text-integrity helper): the line stays here until
      #361 lands, because until the helper exists the deviation is still live and
      a deleted line is one nobody re-reads — return condition, superseding the
      above: #361 closed.

<!-- debt-entry-end: 2026-08-24-9b3c71ad04 -->

<!-- debt-entry-end: 2026-08-24-4f7e02c8b1 -->

- [ ] 2026-08-25 `src/auth.ts` `jwt()` stamps the roles claim only under
      `if (profile)` — `profile` is present on the sign-in pass only, so a
      sign-in pass where the provider returns NO profile leaves the token
      unstamped. `rolesClaimAbsent` then reads true on a token that has just
      been through sign-in, and the session loops back through re-sign-in
      instead of failing closed on a bare 403 — the recovery path the gate uses
      for a genuinely stale token becomes an endless one for this shape. Not
      fixed in #313 because telling «no profile on this pass» from «not a
      sign-in pass at all» needs a positive sign-in marker on the token rather
      than the absence of a field, which is a change to the token contract every
      gate reads, not a guard clause — return condition: the first observed
      sign-in loop in dev or prod, or the next task touching `src/auth.ts`'s
      `jwt` callback (#313, PR #334 review round 2, non-blocking residual)

<!-- debt-entry-end: 2026-08-25-3ac91f2e70 -->

- [ ] 2026-08-25 `tests/e2e/hours-core-parity.e2e.spec.ts` still carries the
      pre-hardening COPY of the Zitadel sign-in flow; the hardened shared helper
      extracted by #313 is `tests/e2e/support/zitadel-sign-in.ts`, and the
      sibling was deliberately left untouched — migrating it means actually
      RUNNING the hours parity suite, which mutates the stand it signs into, so
      it is a run with its own port and its own dev-stand state, not a
      mechanical import swap inside a claim-gate PR (#313, PR #334). Return
      condition «the next task that touches hours e2e» **FIRED** with `d46e65a`
      (#317 / PR #412), which edited this very spec. **Promoted 2026-09-02 to
      #445**, which owns both this line and `2026-08-17-c3d2e255e3` — the two
      describe the same pair of specs from opposite ends and have one remedy —
      return condition, superseding the above: #445 closed.

<!-- debt-entry-end: 2026-08-25-6b0d4c1a83 -->

<!-- debt-entry-end: 2026-08-25-3f7ac91d02 -->

<!-- debt-entry-end: 2026-08-25-b71e40cc59 -->

- [ ] 2026-08-25 The dispatched-agent/SDK discriminator now lives in TWO places:
      the hand-rolled `grep -qE '"promptSource":"sdk"|"isSidechain":true'` in
      `.claude/skills/wrap/SKILL.md` phase 0 and `AGENT_LOG_MARKERS` in
      `tools/session/last-report.mjs`. They are not merged in this PR because the
      two jobs differ — phase 0 selects THIS session's segments by a content MARK
      before dispatching the retro agent, the tool finds the PREVIOUS session's
      report — so the shared part is the constant, not the procedure, and
      collapsing them means giving the tool a segment-selection mode nobody has
      asked for — return condition: the next change to the discriminator itself
      (a new marker, a harness that actually emits `"isSidechain":true`), which
      must then land in both (#349, PR #345 review non-blocking 4)

<!-- debt-entry-end: 2026-08-25-4d7ac91b52 -->

- [ ] 2026-08-25 `isSessionLog` in `tools/session/last-report.mjs` tests the
      agent markers as a WHOLE-FILE substring, so one occurrence anywhere
      excludes the entire session log. Verified not to false-positive today
      (nested JSON escapes the quotes, so a quoted mention inside message text
      does not match), and the per-entry form
      `entry.promptSource === 'sdk' || entry.isSidechain === true` would need the
      parse to run before the cheap exclusion that keeps the full-corpus scan at
      ~2 s — hardening, not a live bug — return condition: the first session log
      wrongly excluded, or any change that parses entries before the exclusion
      anyway (#349, PR #345 review non-blocking 2)

<!-- debt-entry-end: 2026-08-25-9e51f0c7ab -->

- [ ] 2026-08-26 the cold-start fix for the e2e `beforeAll` budget
      (`COLD_START_HOOK_TIMEOUT_MS` in `tests/helpers/login.ts`, applied by the
      sign-in hooks of `admin.e2e.spec.ts` and `publish-panel.e2e.spec.ts`) has
      never been OBSERVED green: PR #364 landed it without a stand, so the claim
      "180 s covers Next dev's first compile of `/admin` on this box" is reasoned
      from the 2026-08-15 measurement, not measured after the change (#362, PR
      #364 review non-blocking N2). `tests/helpers/login.ts` is unchanged since,
      and no run has been recorded against this line. **Return condition sharpened
      2026-09-02 (#440 sweep) with a date backstop, because "the first cold run"
      alone has no owner and can idle indefinitely** — return condition: the first
      cold `E2E_PORT=<n> pnpm test:e2e` run of `admin.e2e.spec.ts` /
      `publish-panel.e2e.spec.ts` on this box, whose outcome is recorded HERE
      (green → delete the line; still red → the budget is the wrong remedy, not
      merely the wrong number); **and if no such run is recorded by 2026-10-01,
      the next sweep files the measurement as its own task** rather than carrying
      an unverified number for a second month.

<!-- debt-entry-end: 2026-08-26-7c4de91b83 -->

- [ ] 2026-08-26 `stage-b-lint.mjs` keeps the inherited `GO_RE`-before-
      `PLACEHOLDER_RE` ordering that `design-fidelity-lint.mjs` had to fix
      (an unfilled `GO — <owner, date>` shape could classify as a record);
      left as-is because the stage-b plane is WARN and its template shape is
      HTML-commented, never printed back at the violator — return condition:
      stage-b promotion to BLOCK per `docs/ci-guardrails.md` §4 (earliest
      2026-09-02), or the first observed placeholder clearing the guard
      (#359, PR #371 fix round)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `stage-b`:
      **promoted to
      BLOCK**; the ordering weakness was weighed as a false **PASS** and recorded
      as an accepted limit in the register's promotion cell. **The decision is
      taken; the defect is not fixed — and the reason this line gave for leaving
      it is now void:** «the stage-b plane is WARN» was half the justification,
      and that plane is BLOCK as of 2026-09-02. What still holds is the other
      half (the template shape is HTML-commented and never printed back at the
      violator). Return condition, superseding the above: the first observed
      placeholder clearing the guard, or the next edit to the marker
      classification (`GO_RE` / `PLACEHOLDER_RE` in
      `tools/lint/stage-b-lint.mjs`), whichever comes first.
      **Promoted 2026-09-16 to #498** (DEBT sweep of the 2026-09-15 retro,
      #496): the superseding return condition FIRED — #485 / PR #493 rewrote the
      marker classification (`PLACEHOLDER_RE` replaced by the shared
      `isPlaceholderValue`, `GO_RE` call sites moved) and did NOT touch the
      ordering, so `isEvidence('GO — <owner, date>')` still returns `true` — the
      unfilled PR-template placeholder clearing a BLOCK acceptance gate, verified
      at `3ba626c`. The line stays until #498 lands, because until then the
      deviation is live — return condition, superseding the above: #498 closed.

<!-- debt-entry-end: 2026-08-26-3b59d1e0f4 -->

- [ ] 2026-08-26 `design-fidelity-lint.mjs` (and `stage-b-lint.mjs` alike)
      accepts `batched at #N` without checking that issue #N exists or is
      open, so a `batched at` marker naming a never-filed gate issue would
      clear the gate; left as-is because `checkDesignFidelity` is an IO-free
      pure seam by design — an existence check adds a network call per marker
      and turns a token or rate-limit hiccup into a red BLOCK on a correct
      PR — and because a fabricated gate number is a deliberate forgery, the
      class a guard cannot detect, not the «nobody checked» class #359
      closes; the `covers` globs still have to reach the touched file —
      return condition: the first `batched at #N` marker observed naming a
      non-existent or closed issue, or the stage-b promotion to BLOCK per
      `docs/ci-guardrails.md` §4 (earliest 2026-09-02), whichever is first
      (#359, PR #371 review round 2, finding N2)
      **2026-09-02 (#440 sweep): the deferral target arrived and the review has
      ALREADY RUN.** The `docs/ci-guardrails.md` §5 promotion review dated
      2026-09-02 was performed in **#438 / PR #449**, not in the #446 this sweep
      first filed for it — #446 is closed as a duplicate of #438, and pointing a
      line at a duplicate is pointing it at nothing. Verdict for `stage-b`:
      **promoted to
      BLOCK**. This line spans two guards and both planes are now blocking:
      `design-fidelity` has been BLOCK since 2026-08-26 and `stage-b` joined it
      on 2026-09-02, so a `batched at #N` marker naming a never-filed gate issue
      clears a BLOCK gate on both. That does not change the verdict — a
      fabricated gate number is a deliberate forgery, the class a guard cannot
      detect, and the `covers` globs still have to reach the touched file — but
      it states the accepted limit at its real size. **The decision is taken; the
      defect is not fixed.** Return condition, superseding the above: the line's
      own first trigger, still unfired — the first `batched at #N` marker
      observed naming a non-existent or closed issue.

<!-- debt-entry-end: 2026-08-26-9f27ac4d15 -->

- [ ] 2026-08-27 a fresh numeric task worktree cannot run the Payload-backed
      integration specs until the non-`PLATFORM_*` secrets (`PAYLOAD_SECRET`,
      S3, IdP) are hand-copied from the shared checkout's `.env` — neither
      `pnpm task:worktree` nor `pnpm dev:db:branch` carries them, and 8 int
      specs fail on "missing secret key"; the #380 session copied them by hand,
      nothing committed — return condition: the next session that hits the
      missing-secret int failures in a fresh worktree promotes this to a tooling
      issue (extend `task:worktree`/`dev:db:branch` to copy or reference the
      base keys) (#380). **Promoted 2026-08-27 to #403** — the return condition
      fired the same day it was written: the #382 session's worktree stand came
      up with no `AUTH_SECRET` (no sign-in at all), and the implementer merged
      the main checkout's `.env` by hand (recorded on PR #402). The line stays
      until #403 lands, because until the tooling carries the base keys the
      deviation is still live — return condition, superseding the above: #403
      closed.

<!-- debt-entry-end: 2026-08-27-4b1e7d92c3 -->

- [ ] 2026-08-27 the role-less-member witness of acceptance scenario 9
      (`tests/e2e/finance-documents.e2e.spec.ts`, #382/PR #402) signs in with a
      **minted Auth.js session cookie** (`tests/e2e/support/platform-session.ts`
      signs with the stand's own `AUTH_SECRET`), not a real OIDC hop: the dev
      Zitadel has no account holding `platform-user` and neither finance flow
      role — `bbm-test` holds `platform-admin` plus both flow roles after
      `provision.sh` step 8 — and no `E2E_MEMBER_*` credentials exist on this
      box. `auth()`, the claim gate and the EARS-523 authorization join all run
      untouched; only the OIDC redirect dance is skipped, which is
      `platform-claim-gate.e2e.spec.ts`'s own subject — return condition: a
      role-less member account is provisioned in the dev Zitadel (then the
      helper's callers switch to a real sign-in), or the first e2e defect that
      a real OIDC hop would have caught and the minted cookie masked (#382,
      PR #402)

<!-- debt-entry-end: 2026-08-27-5c8f2a1d94 -->

<!-- debt-entry-end: 2026-08-30-317-tdd-order-windows -->

<!-- debt-entry-end: 2026-08-31-416-tdd-order-402 -->

- [ ] 2026-08-31 `GET /api/p/member/admin/members` calls `listMembers()` without
      query bounds, then filters, sorts and slices in JavaScript, so every page
      reads the full `core.member` table. This is correct at the current registry
      scale but must not become the copied server-pagination pattern — return
      condition: the next material edit to `listMembers` or the admin members
      list route, or the registry reaching 500 members, whichever comes first;
      move filtering, numeric sorting and paging into the database query then
      (#416)

<!-- debt-entry-end: 2026-08-31-416-member-list-query -->

- [ ] 2026-08-31 `endpoint-authz-lint` covers platform API `route.ts` boundaries
      but not equally reachable `'use server'` boundaries. The existing Server
      Actions gate correctly, so this is a guard-coverage gap rather than a live
      authorization defect; changing process canon or guard machinery is outside
      this remediation PR — return condition: the next task that adds or
      materially edits a `'use server'` boundary, or the next separate
      process-canon/guard task touching `endpoint-authz-lint`, whichever comes
      first; extend this guard or add a sibling in that separate PR (#416)

<!-- debt-entry-end: 2026-08-31-416-server-action-authz -->

- [ ] 2026-09-02 nothing checks the open backlog before a new issue is filed:
      `pnpm issue:create` (`tools/gh/create-issue.mjs`) validates the SHAPE of an
      issue (type, channel, milestone, Source) and never asks whether one with the
      same trigger is already open, and `task-canon` §3 governs links, not
      duplicates. This sweep filed **#446** for the 2026-09-02 WARN→BLOCK promotion
      review while the parallel session on #438 was performing that very review the
      same day; #446 was closed as a duplicate hours later, after nine DEBT lines
      had already been pointed at it. Cheap to hit and cheap to undo (one close, one
      re-edit of the lines), so it is a line and not an issue — but it is a
      PARALLEL-SESSION failure mode, and this repo runs parallel sessions by default
      (`.claude/rules/parallel-sessions.md`) — return condition: the second
      duplicate issue filed by a parallel session or a sweep, or the next material
      edit to `tools/gh/create-issue.mjs`, whichever comes first (#440, PR #450
      decision-debt pass)

<!-- debt-entry-end: 2026-09-02-440-duplicate-filing -->

- [ ] 2026-09-02 the five `pr-body-guards.yml` guards promoted to BLOCK by #438 —
      `epic-autoclose`, `assignee-milestone`, `spec-link`, `stage-b`,
      `spec-deletion` — turn `pnpm pr:land` red but do NOT gate branch
      protection: `needs` cannot span workflows and
      `.github/branch-protection.json` still requires only the `ci` context, so a
      merge performed by hand in the GitHub UI lands the PR with those five red.
      What a bypass costs is tracker and process state, not data, money or access
      (task-canon §6 clause 2, hence a line and not an issue): a live epic
      auto-closed by a `Closes #<epic>` line, a spec or ADR deleted without the
      sanctioned `spec-deletion:` escape, a UI diff with no `Stage-B:` record, a
      feature PR resolving to no spec, an un-triageable PR row — each reversible
      by reopening, reverting or editing after the fact. Adding a cross-workflow
      context to the required list is the obvious fix and is rejected today
      because it would wedge merges the day that job legitimately skips — return
      condition: the first PR merged into `main` whose checks show any of those
      five with conclusion `failure` (`gh pr checks <n>` on the merged PR), or the
      next edit to `.github/branch-protection.json`, whichever comes first;
      decide then between adding the required contexts and giving
      `pr-body-guards.yml` its own `if: always()` aggregate job that CAN be
      required (#438, PR #449)

<!-- debt-entry-end: 2026-09-02-438-pr-body-guard-ui-merge-bypass -->

<!-- debt-entry-end: 2026-09-02-438-unpaged-files-array -->

- [ ] 2026-09-02 a subagent ran `pnpm install` in the SHARED main checkout
      instead of in its own worktree, unasked. `.claude/rules/parallel-sessions.md`
      says the session's work lives in `.claude/worktrees/<N>`, but nothing
      mechanically stops an install — or any other node/pnpm command — from
      landing in the main checkout under a live stand. Left as prose rather than
      fixed in this canon PR: the fix is a hook, which is its own diff — return
      condition: the next recurrence of an install/build command run outside the
      session's worktree; then a hook that refuses install commands whose cwd is
      not the session's worktree (sibling of #322's lead-dispatch hook) (#433)

<!-- debt-entry-end: 2026-09-02-433-install-outside-worktree -->

- [ ] 2026-09-02 the six UX facets (composition / controls / grouping / states /
      feedback / post-submit) now live in FOUR places: the canon in
      `.claude/skills/build-ui-from-design-system/SKILL.md` step 4, the fill-in
      slots in `.github/pull_request_template.md`, the `FACETS` constant in
      `tools/lint/ux-record-lint.mjs`, and an enumeration in prose in the
      `docs/ci-guardrails.md` §5 register row. The template and the constant are
      operational copies the mechanism needs (a form to fill, strings to match);
      the §5 prose enumeration is a second retelling of the canon in the sense
      `AGENTS.md`'s «Path is the contract» bans, kept because the register row is
      read standalone — return condition: the first change to the facet SET
      (adding, renaming or dropping a facet); that PR replaces the §5
      enumeration with a pointer at step 4 and updates the template and the
      constant in the same diff (#433)

<!-- debt-entry-end: 2026-09-02-433-ux-facets-four-copies -->

- [ ] 2026-09-02 both always-on rules files touched by #433 grew by APPEND with
      nothing relocated — `.claude/rules/design-process.md` +17 lines (119/200,
      60 % of the per-file budget) and `.claude/rules/dev-env.md` +10 (74/200,
      37 %), the latter restating the «seeded by `provision.sh`, steps 2 and 8»
      fact the same file already carries one bullet up.
      `pnpm lint:instruction-budget` is PASS (corpus 77 %, 618/800), so nothing
      forced a compaction pass and none was run; `.claude/skills/wrap/SKILL.md`
      phase 3 («adding signal means relocating detail out») binds a wrap session
      and this was not one — return condition: the first NEAR or FAIL row for
      either file or for the corpus in `pnpm lint:instruction-budget`, or the
      next `/wrap` phase 3, whichever comes first; then the incident narratives
      in both bullets move to the skills that own them (#433)
      **Promoted 2026-09-16 to #499** (DEBT sweep of the 2026-09-15 retro,
      #496): the return condition FIRED — `pnpm lint:instruction-budget` at
      `3ba626c` reports the CORPUS row NEAR (85 %, 680/800 lines,
      65411/102400 bytes) while every per-file row is still PASS. Promoted rather
      than fixed in the retro PR because the remedy is no longer the shape this
      line described: three more guard sections have landed in
      `.claude/rules/design-process.md` since #433, so the pass is a judged
      compaction of the whole corpus, not a relocation of two bullets — return
      condition, superseding the above: #499 closed.

<!-- debt-entry-end: 2026-09-02-433-rules-appended-not-compacted -->

<!-- debt-entry-end: 2026-09-02-433-debt-marker-ambiguous -->

<!-- debt-entry-end: 2026-09-02-439-dispatch-not-write-evidence -->

- [ ] 2026-09-02 Root `.gitattributes` sets `/DEBT.md merge=union`, but that driver
      is a LOCAL git config: GitHub's SERVER-side mergeability computation ignores
      it. So every append to `DEBT.md` that lands on `main` flips each still-open PR
      that also touches `DEBT.md` to `CONFLICTING` — which suppresses that PR's CI
      runs (GitHub will not build an unmergeable head), and makes
      `gh pr update-branch` refuse with «merge conflict between base and head». The
      union driver then only helps whoever merges `origin/main` LOCALLY, which is
      the manual step the driver was adopted to remove. Today (#440 sweep wave) it
      cost three local `git merge origin/main` rounds across PRs #448/#449/#450 and
      one accidental push of conflict markers into a PR branch. Not fixed here
      because both candidate fixes are structural, not a one-liner: split the ledger
      into per-entry files under a `debt/` directory (no shared hunk, so no
      server-side conflict at all), or serialize DEBT-touching PRs by convention —
      the first is a format migration touching the sweep tooling and
      `tests/unit/debt-merge-driver.spec.ts`, the second trades throughput for calm
      — return condition: the next parallel wave that has ≥2 open PRs touching
      `DEBT.md` at the same time, or a decision to split debt into per-entry files,
      whichever comes first (#440, review of PR #450)

<!-- debt-entry-end: 2026-09-02-440-union-driver-not-server-side -->

<!-- debt-entry-end: 2026-09-03-ev1dence434 -->

- [ ] 2026-09-03 Two React-Compiler-era eslint rules — `react-hooks/set-state-in-effect`, `react-hooks/static-components` — switched off for `src/ui/**` alone in `eslint.config.mjs` (#434); `react-hooks/immutability` was off in the first cut and re-enabled by the review fix `bf7b6a7`, so it is NOT part of this concession. The current upstream shadcn/Refine sources trip both, and fixing them in place is a silent fork the next `shadcn add` reverts. Scoped by directory and by rule name so the app's own components keep every one of them — return condition: the next refresh of the kit from its registries, when each rule is re-enabled one at a time and the ones upstream has fixed stay on.

<!-- debt-entry-end: 2026-09-03-uikitl1nt -->

- [ ] 2026-09-03 `src/ui/refine-ui/data-table/data-table-filter.tsx` is the one file of the vendored `data-table` registry item deliberately NOT kept (#434): its operator map is missing `eqs`/`nes` and it does not typecheck against `@refinedev/core` 5.x. Nothing needs column filters yet, so the gap is invisible today — return condition: the first cabinet screen that needs a per-column filter, which is also the moment to decide between patching the map here and dropping the item.

<!-- debt-entry-end: 2026-09-03-dtf1lter -->

- [ ] 2026-09-03 The `interaction-states` port (#435) DROPS two of the ds-platform original's three scopes rather than adapting them: scope (a), the layer-1 `@layer base` reset in `packages/design-system/src/styles/globals.css` (`cursor: pointer` on the interactive element list, `cursor: not-allowed` for `:disabled`, the `prefers-reduced-motion` guard), and scope (b), the `interactiveBase` focus-ring fragment every primitive composes. This repo has neither object: the kit is stock shadcn/ui vendored through Refine (#360/#434), whose primitives carry their states inline and whose theme entry is `src/ui/theme.css`. Porting them would have asserted a contract nobody agreed to. The consequence is real and worth naming: #435 measured `cursor-pointer` at ZERO occurrences in `src`, and nothing now checks that a global clickable reset exists at all — return condition: the first task that adds a base-layer interaction reset to `src/ui/theme.css`, at which point scope (a) becomes portable as a one-file integrity check.

<!-- debt-entry-end: 2026-09-03-435-no-layer1-check -->

- [ ] 2026-09-03 (amended 2026-09-15, #483/PR #488) `interaction-states` (#435) originally skipped every CAPITALISED JSX tag carrying `onClick`, on the reasoning that a component owns its own states and a component whose import lies outside the diff cannot be classified from the diff alone. That is the conservative direction (the guard misses rather than invents, canon §8), and PR #470's clickable `<TableRow onClick=… className="cursor-pointer">` walked through it — the owner reported that defect by hand on the 2026-09-15 stand (#481, item 2). **CLOSED by #483 (PR #488) for KIT components:** a capitalised tag is now judged by the same rule when its name is exported by `src/ui/*.tsx` in the tree or imported from `@/ui/…` in the diff, is not one of the enumerated `STATE_OWNING_KIT_CONTROLS` and carries no `asChild`; the judgement is of the CALL SITE. **STILL OPEN, and the hole is still real:** a clickable wrapper DECLARED IN THE SAME FILE — the shape PR #430's own `NativeSelect` has — is treated as a SHADOWED name by `resolveComponentNames` and skipped, so a local `<ClickableRow onClick=…>` with no states is invisible to the guard even though its raw inner tag is fully visible to `primitives-first`. Not fixed in #483 either, and for the same reason: resolving a LOCAL component's definition — following the name to its JSX body and judging the states there — is a different class of parser than the rest of this family, and shadowing is what keeps the widened rule from judging a name it cannot classify — return condition: the first review that catches an untreated clickable of the LOCAL-wrapper shape this guard should have caught, or the guard's §4 promotion review on 2026-10-13 (the restarted clock, PR #488), whichever comes first.

<!-- debt-entry-end: 2026-09-03-435-uppercase-hole -->

- [ ] 2026-09-03 The stage-5 eyes-on matrix (#437) is captured by a ONE-OFF script per task: `tools/dev/journey-437.ts` drove the members register through 9 states × 2 breakpoints × 2 themes with CDP-forced pseudo-states and was deleted with the run, exactly as #434's journey was. The protocol text in `.claude/skills/task-cycle/SKILL.md` stage 5 therefore describes a procedure every task re-implements — the breakpoints, the `.dark` toggle and the `CSS.forcePseudoState` plumbing are re-typed each time and can silently drift from the written matrix. Two runs are not yet a harness — return condition: the THIRD surface that needs the matrix, at which point the shared pieces belong in a committed helper under `tools/dev/` (or `tests/e2e/support/`) that the skill can name instead of describing.

<!-- debt-entry-end: 2026-09-03-437-journey-harness -->

<!-- debt-entry-end: 2026-09-03-437-guard-only-target -->

- [ ] 2026-09-15 #487's fix moved the `[data-bbm-ui]` scope into the seven kit
      components that portal, and `tests/unit/ui-kit.spec.ts` asserts it by
      RENDERING each of them open — so the list of covered surfaces is
      enumerated by hand. An EIGHTH portaled component added to the kit (a
      `HoverCard`, a `ContextMenu`, a `Menubar`) is scoped only if whoever adds
      it also adds a case there; nothing fails otherwise. A mechanical guard —
      a lint that reads the kit's sources and refuses a Radix `Portal` whose
      child carries no `data-bbm-ui` — was deliberately NOT built here: #487's
      own scope says to route that question rather than widen the task, and the
      kit is seven files with one reviewer-visible convention — return
      condition: the first `shadcn add` of a component that portals, or the
      third time that test's list is edited (#487)

<!-- debt-entry-end: 2026-09-15-487portalscope -->

- [ ] 2026-09-15 `interaction-states` (#483, PR #488) can now INVENT a finding in one bounded case, which is a break with this family's «the guard can miss, it cannot invent» direction (canon §8) and is written down rather than left to be found. `resolveComponentNames` reads the diff's ADDED lines only, so a file whose import lines are not part of the diff, rendering an APP-LOCAL component whose name the kit also exports (`Card`, `Table`, `Badge`, `Alert` are all plausible local names), falls through `shadowed` and is judged as kit because `kit.has(name)` is true from the tree. The tree lookup is deliberately NOT weakened to close this: it is what catches PR #470's row when the import line is outside the diff. Bounded by the name collision, the WARN dial and the call-site `interaction-states-ok: <reason>` escape — return condition: the FIRST confirmed false positive of this shape (which under §4 clause 3 also blocks promotion), or the guard's §4 promotion review on 2026-10-13, whichever comes first; the fix is resolving names against the file at HEAD rather than against added lines.

<!-- debt-entry-end: 2026-09-15-483-samename-collision -->

<!-- debt-entry-end: 2026-09-03-388-tdd-order-ported-contract -->

- [ ] 2026-09-03 `/p/finance/requests` (#388, PR #470) does NOT go through the cabinet data provider `src/lib/platform/cabinet/dataProvider.ts` that #315 established as the workspace pattern this surface was blocked on. It ships its own `custom`-only provider (`request-board-provider.ts`) whose CRUD methods throw `501`, because ONE authenticated GET answers with the board, the reference tables, the reader's permissions and the liability view at once (`RequestsSnapshot`) — a kanban that fetched five collections would render five different moments of the same ledger, and the cabinet provider speaks the paged `/p/api/<module>/admin/<resource>` contract this endpoint is not. What IS shared is the part that must be identical everywhere: the Refine query plumbing and the single feedback channel (`useNotificationProvider` → the kit's sonner `Toaster`, #434). Deliberate and reversible, and the rationale is in the file header — but one screen-shaped snapshot provider is a sample of one, and the pattern is currently unnamed anywhere the next surface would look — return condition: the SECOND workspace surface that needs a whole-screen snapshot instead of a paged resource (#389, the intake workspace, is the likely one), at which point the snapshot provider belongs beside the cabinet provider under `src/lib/platform/` with a named contract (#388, PR #470). **Amended 2026-09-15 (#388 wave 3):** the provider is no longer `custom`-only — it answers `getList` for two registers (`finance-requests`, `finance-liabilities`) from that same one GET, because the owner's acceptance withdrew the «a snapshot is not a paged resource» argument and put the register on the whitelist's List block. The deviation itself STANDS and so does its return condition: the screen still does not go through the cabinet data provider, and the pattern is still unnamed. What changed is that this provider now speaks a resource contract of its own on top of the snapshot, which makes the naming question more pressing, not less. A second, smaller property of the same one-GET choice, recorded with it: the snapshot is UNPAGED and reads documents per item (`listIntakeItems` has no LIMIT by design — paging is the surface's call — and `GET /p/finance/api/requests` runs one `listFinanceDocuments` per request), which is right at the ledger's current size and grows linearly with its history; the paging and the batched document read belong to the same named contract and land with it (review of PR #470).

<!-- debt-entry-end: 2026-09-03-388-snapshot-provider-sample-of-one -->

- [ ] 2026-09-15 `pnpm ui:inventory` (#494, PR #495) reads exports with a regex scan over comment-stripped source, not a TypeScript parse — a deliberate call: dependency-free and runnable in a fresh worktree before `pnpm install` finishes. The forms it understands are the ones its spec pins (`export function|const|class|type|interface`, `export { a, b as c }`, `export default`); an export written any other way (`export * from`, a re-export chain, a declaration inside a namespace) is silently absent from the table, and an absent line is exactly what the two-source rule reads as «the kit lacks X» — return condition: the first vendored `src/ui` file whose exports the inventory misses (caught by comparing `pnpm ui:inventory` against `tsc --declaration` output, or by a gap claim that turns out false again), at which point the scanner is replaced by a TS-AST walk.

<!-- debt-entry-end: 2026-09-15-494-regex-inventory -->

- [ ] 2026-09-16 The requests and liabilities registers (#388, PR #470) sort money columns as zero-padded MINOR-UNIT STRINGS (`request-table-model.ts`: `amount` and `balance` → `padStart(24, '0')`), not as money: a negative balance orders by magnitude inverted (`-100` before `-500`) and two currencies compare by raw minor units. Unreachable today — neither «Сумма» nor «Долг» renders a `DataTableSorter`, the only sortable ids are the text columns — and recorded rather than fixed because the fix is a money comparator (sign, then currency, then magnitude) that no sortable column yet needs (review of PR #470, round 8). Return condition: the first money column that gains a sorter on either register, or a mixed-currency register in prod, whichever comes first; at that point the comparator lands with a RED test on negative and mixed-currency rows.

<!-- debt-entry-end: 2026-09-16-388-money-sort-as-string -->

- [ ] 2026-11-19 The vote module (#575) shipped under a hard deadline (facilitated session 2026-11-20, 10:00 MSK) with three small deviations from the module pattern, recorded together: (1) no light spec in `docs/specs/` — scope and acceptance live in issue #575 and the organiser's plan, per the issue's «no spec» line; (2) the consent ballot's three answers are kit `Button`s in a `role="radiogroup"` with `role="radio"` / `aria-checked`, because `src/ui` vendors no `radio-group` and adding one is a kit change the deadline did not leave room for; (3) the cabinet resource `vote.polls` declares a zod record schema the cabinet data provider never fetches — the screens are server components posting Server Actions, like `/p/hours`, not Refine resource screens over `/api/p/vote` — return condition: the values session (the next use of this module named in #575), or the first change to the vote screens after 2026-11-20, whichever comes first; at that point the module gets its spec, the kit gets `radio-group`, and the cabinet resource either moves onto the data provider or the schema is documented as declaration-only.

<!-- debt-entry-end: 2026-11-19-575-vote-deadline-deviations -->

- [ ] 2026-11-24 `worktree-path-guard` v2 (#594, PR #595) classifies an Edit/Write `file_path` after `absolutePath` + `canonicalPath`, and three path forms are not normalised to the registered roots: the extended-length prefix (`\\?\C:\…`), a local UNC admin share (`\\localhost\C$\…`), and the MSYS form (`/c/Users/…`, which resolves to `C:\c\Users\…`, outside the repo). A write spelled that way into the shared checkout or another worktree is classified `ok`. Recorded rather than fixed because no agent produces these forms by accident, ds-platform and v1 have the same holes, and the 8.3 short-name hole from the same review was closed (`realpathSync.native`) — return condition: a real cross-worktree write observed through one of these forms, or the next change to `worktree-path-guard`, whichever comes first; at that point `absolutePath` maps MSYS the way `commandReachPaths` does and strips the `\\?\` prefix / folds local UNC before classifying, with a RED test per form.

<!-- debt-entry-end: 2026-11-24-594-worktree-guard-path-forms -->

<!-- debt-entry-end: 2026-11-25-597-ship-prose-only -->

- [ ] 2026-11-25 Change tiers (#606, PR #607): the presentational Ship class reads paths only, so a modified plain `*.tsx` under `src/` that adds a data fetch, a `'use server'` directive or an async server component classifies as Ship and merges with no review; ds-platform's classifier has the same gap. Recorded rather than fixed because the owner asked for the ds-platform shape without extra machinery (review of PR #607, MAJOR). Return condition: a Ship PR that changed data access or server behaviour in a `.tsx` is found in review or a retro; at that point a patch-content check (`'use server'`, `server-only`, an async component) is added to `tools/lint/lib/change-tier.mjs` with a RED test per signal.

<!-- debt-entry-end: 2026-11-25-606-ship-path-only-tsx -->

- [ ] 2026-11-25 Budget dashboard Stage A (#585, PR #611): the researched-but-unbuilt whitelist section for the chart and KPI-tile class lives in `design-source/finance/BudgetDashboard.research.md`, beside the vendored pick, although `design-source/` is documented as the home of vendored design originals and no rule names where a researched section waits between Stage A and Stage B (`research-ui-element` says only that the row is added after the build passes Stage B). Placed there so the pick, its token proposal and its contrast audit survive the session as one hand-off to #586. Return condition: #586's PR adds the whitelist row — at that point the section's settled content moves into `docs/design/ui-whitelist.md` and the research file is either removed (with its passport-row mention) or kept as the row's backing record by an explicit decision in that PR.

<!-- debt-entry-end: 2026-11-25-585-research-in-design-source -->

- [ ] 2026-11-26 Budget dashboard (#586, PR #624): the shared chart palette in `src/ui/theme.css` was repointed for its first consumer — `--chart-1..5` went from the stock greys to the research's blue/amber steps, and `--chart-6..11`, `--chart-ink-*` and `--mark-provisional*` were added — instead of budget-scoped tokens. Nothing else reads `--chart-*` today, so the change is invisible elsewhere, and a shared chart palette is the intended home. Return condition: a second surface renders a chart (it then uses these tokens as they are, or the palette is split by an explicit decision in that PR), or the chart/KPI whitelist row lands, whichever comes first.

<!-- debt-entry-end: 2026-11-26-586-shared-chart-palette -->

- [ ] 2026-11-26 Budget dashboard (#586, PR #624): treemap tile label ink is fixed per colour slot (light on slots 0–1, dark on amber and neutral) rather than computed from the tile colour, because the research's re-stepped palette makes the per-slot value the measured contrast result. Return condition: any change to `--chart-*` values or the slot order — the per-slot ink is then re-measured, or replaced by a computed contrast choice, in that PR.

<!-- debt-entry-end: 2026-11-26-586-tile-ink-per-slot -->

- [ ] 2026-11-26 Budget dashboard (#586, PR #624): the monthly-burn and waterline charts render two server-side SVG geometries (510 units at md and up, 360 below) switched by CSS, because the charts take no client measurement; every chart ships twice in the markup. Return condition: a chart on the page gains client interactivity or a third breakpoint is needed — the charts then move to one responsive geometry (client measurement or `viewBox` scaling) in that PR.

<!-- debt-entry-end: 2026-11-26-586-two-chart-geometries -->

- [ ] 2026-11-26 Deploy Ship (#623, PR #625): the workstation→`portal-prod-tw` link carries only ~40 KB/s per connection (RTT 278 ms, while the same workstation uploads 3.4 MB/s to Cloudflare), and the cause was not investigated; #623 removed the symptom by shrinking the archive (~77 MiB → ~3 MiB, Ship ~1.5 min) instead of fixing the path. Recorded rather than filed because nothing is lost at the current archive size and no deliverable waits on it. Return condition: a Ship of the lean archive takes longer than 5 min, or a deploy needs to move a payload larger than ~10 MiB, or the next change to `tools/deploy/prod.mjs` Ship transport — at that point the path is measured (per-hop RTT/loss, a parallel or multiplexed transfer, the box's TCP window) and fixed or explicitly accepted.

<!-- debt-entry-end: 2026-11-26-623-slow-link-to-prod -->

- [ ] 2026-11-26 Deploy Ship watchdog (#623, PR #625): one 2-min no-progress budget (`STALL_BUDGET_SHIP_MS`) covers both the upload and the silent tail after the last byte is handed to ssh (~2 MiB still in the ssh channel window, then extract + swap). At ~40 KB/s that tail is ~50–60 s, a ~2x margin; below ~17 KB/s the watchdog would kill a healthy deploy and print the "may be mid-swap" branch. The complete-upload branch of `formatShipStallMessage` also has no unit test. Threshold chosen by the implementer, not by a spec. Return condition: a `STALLED: ship` with "The whole archive was sent" is observed, or a measured link below ~20 KB/s, or the next change to `streamShipArchive` — at that point the post-upload phase gets its own longer budget and a RED test covers the complete branch.

<!-- debt-entry-end: 2026-11-26-623-ship-tail-budget -->

- [ ] 2026-12-02 World client bundle (#642, PR #664): client modules under `src/modules/world/view/**` may import only TYPES from `@/lib/world`. The index re-exports the server reader (`getWorld`, status store, `@/lib/member`, the DB client), so a value import pulls the server reader into the client bundle and breaks the `/p/world` Turbopack compile with a misleading build-manifest ENOENT instead of a "server module in client" error. Today it holds only by convention (every view import is `import type`); there is no machine guard. Proposed guard: a `.dependency-cruiser.cjs` rule (run by `pnpm boundaries`) forbidding any non-type dependency from `src/modules/world/view` (and other `'use client'` modules) to `src/lib/world/index.ts`, or an ESLint `no-restricted-imports` override for those files with `allowTypeImports: true`; or a client-safe entry (`@/lib/world/client`) plus `import 'server-only'` in the reader. Return condition: the next client module that needs a runtime value from `@/lib/world`, or the first ENOENT/compile break of `/p/world` traced to such an import, or #643's close — whichever comes first; the guard (or the client-safe entry + `server-only`) lands in that PR.

<!-- debt-entry-end: 2026-12-02-642-world-client-type-only-imports -->

- [ ] 2026-12-15 Operations register (#737, slice 2): an amount in baht ends with the code «THB» where roubles, dollars and euros end with a sign, because the shared money format (`formatMoney` in `src/app/(platform)/p/(workspace)/finance/reports/budget/budget-view.ts`) knows only those three signs. The figure itself is right, and the register's currency filter already says «баты». Not changed here: the format belongs to every finance screen, and the open PR #756 edits the same file. Return condition: the next PR that changes `budget-view.ts` after #756 lands, or #737's third slice, whichever comes first; it adds the sign to the shared format, not to the register.

<!-- debt-entry-end: 2026-12-15-737-baht-sign -->

- [ ] 2026-12-23 Local e2e of the platform module (#770, PR #794): a run against a hand-started stand without the CMS database needs a private copy of `playwright.config.ts` with `webServer: undefined`. The config probes the stand at `/`, which is the CMS side and answers 500 without its database, so Playwright takes the named stand for absent and boots a second `next dev`. The copy lived in the git-ignored `.playwright-mcp/` and is not in the repo; the specs themselves are the committed ones. Return condition: the next task that runs platform e2e on a stand without the CMS database, or any change to `webServer` in `playwright.config.ts`: the probe then moves to an address the platform answers by itself, or a named stand skips `webServer`, in that PR.

<!-- debt-entry-end: 2026-12-23-770-e2e-webserver-probe -->

<!-- debt-append-marker -->

_(Swept 2026-09-02 (#440, owner-requested full sweep of the 44 open lines: 43
real entries plus the `- [ ]` example inside the entry-format code fence, which
is documentation and not an entry). **43 entries in, 40 out — counted at the sweep's base commit `fe1508d`,
not at the merged head, which carries later 2026-09-02 arrivals from `main`
that this sweep did not cover. Every return
condition was checked against the repo, the tracker and the guard register —
none was assumed.**

**Discharged in this PR — three, bodies removed, anchors kept:** the
pinned-commit shipping rule (`2026-08-07-de2021c1b9`), whose trigger «the next
supervised `provision.sh` run» fired with `6b9b9c0`/#380 (finance flow roles) —
the recipe now carries the `git show origin/main:… | ssh … bash -s --` form and
the 2026-08-07 incident that motivates it, in `infra/dev-stand/idp/bootstrap.md`
§5, one step above where the run actually happens; the missing Node-version
guard on the standalone deploy subcommands (`2026-08-05-6f37d6258d`) — two
`predeploy:*` lines in `package.json`, the `task-canon` §6 floor exactly (one
line, no decision, so it is APPLIED, not filed); and `set-board-status`'s
`process.exit(0)` after the DONE write (`2026-08-04-a2a203497d`) — the default
`io.exit` seam now sets `process.exitCode` and returns, and `main()`'s two raw
exits went the same way, so a Windows TTY can finish flushing before the process
ends.

**Promoted — four issues covering five lines,** each line kept in place with
a superseding «#N closed» condition, because until the issue lands the deviation
is still live and a deleted line is one nobody re-reads:
`2026-08-07-01f12872fe` → **#442** (assignee/milestone set at PR create time; the
firing event is PR #430, open with both fields empty and the guard red);
`2026-08-05-00c2fc95bc` → **#443** (`deploy:prod --rollback` ancestry check —
promoted specifically to retire a banned-shape first-incident trigger on the
production deploy path); `2026-08-05-61162d4aea` → **#444** (the last Russian
agent-facing prose, whose on-touch trigger fired on all three remaining files and
was missed twice; the sweep also recorded the two Cyrillic cases that must NOT be
translated — the transliteration table and the functional stage-7 marker
regexes); and `2026-08-17-c3d2e255e3` + `2026-08-25-6b0d4c1a83` → **#445**, one
issue for two lines that describe the same pair of hours e2e specs from opposite
ends and have one remedy.

**The 2026-09-02 promotion review was not ours to file — it had already been
done.** Nine lines (`2026-08-05-8fa8f75d9b`, `2026-08-14-f2de673c1f`,
`2026-08-15-586bd87345`, `2026-08-15-25ed97380d`, `2026-08-15-51ba26ac00`,
`2026-08-20-b7f41c9a02`, `2026-08-20-4e6a80d1c7`, `2026-08-26-3b59d1e0f4`,
`2026-08-26-9f27ac4d15`) deferred themselves, by their own text, to the
WARN→BLOCK promotion review dated 2026-09-02 in `docs/ci-guardrails.md` §5. This
sweep filed **#446** for that review; the parallel **#438 / PR #449** had already
performed it on the same day — 12 guards examined, 10 promoted to BLOCK,
`ears-naming` and `ears-test` held at WARN until 2026-09-30 (narrowing filed as
#447; #288 open). #446 is therefore closed as a duplicate of #438, and all nine
lines are **restated** against the verdict rather than left pointing at it: every
one of their guards was promoted, every defect was weighed BY DIRECTION and
recorded as an accepted limit in the register's promotion cell, and none was
fixed. Eight of the nine got their own surviving, event-shaped first trigger
back; `2026-08-20-b7f41c9a02` had none left and was given one. A deferred
decision that has been TAKEN is not the same thing as a gap that has been
CLOSED, so no body was removed.

**Restated — twelve** (the nine above, plus three).
`2026-08-06-fe94868264` stated its REMEDY where the trigger
belongs, so it could never fire and no sweep could act on it; it now has one
(`cleanupBranch` edited, or ≥10 merged-but-undeleted local task branches).
`2026-08-10-caa8c9f751` was narrowed to the `/p/okr` DASHBOARD, because `e38de64`
(#404) and `7724147` (#416) touched `/p/admin/okr` — a different surface with its
own provenance row — and the loose phrase «the OKR surface» was about to be read
as a firing. `2026-08-26-7c4de91b83` gained a 2026-10-01 backstop: «the first
cold run» has no owner and can idle forever.

**Written off — none. Kept unchanged — 23,** every trigger re-checked rather than
assumed. The checks that could plausibly have fired and did not: `tools/lint/lib/`
still holds exactly the two files #154 created, so the `guard-test-coverage`
false-positive trigger is unfired; no workflow has been ADDED under
`.github/workflows/` and no composite action or matrix-interpolated guard
invocation exists anywhere under `.github/`, so all three `workflow-auth` lines
are unfired on their first trigger (they moved on their second, the promotion
review); `package.json`'s `prepare` and `.github/branch-protection.json` are both
untouched since their lines were written; `mergeStateStatus` handling and
`isBaseMergeCommit` in `pr-land.mjs` have had no edit since #226, so neither
merge-gate line has fired (`1ca16c9`/#399 taught the gate the WARN plane, which
is a different function); `src/auth.ts`'s `jwt` callback has had no commit since
#334 created its line; `listMembers`, the admin members route,
`endpoint-authz-lint.mjs` and any `'use server'` boundary are all untouched since
2026-08-31; and `#361` and `#403` are both still open, which is exactly what the
two «#N closed» lines say they are waiting for.)_

_(Swept 2026-07-30 (#92): the /p/hours upsert-without-prefill line — the very
gap the money rule above now bans from this file — was fixed in #85/#86, not
written off.)_

_(Swept 2026-08-15 (#239, owner-requested full tech-debt sweep). 35 open lines in,
32 out. **Deleted as dead — three:** the 2026-08-05 `workflow-auth`
"undeclared-severity catches neither but not both" line, which had already been
promoted to the open #207 and was a second copy of it; the 2026-08-14
`strict: true` / `update-branch` line, fixed in #222 (`isBaseMergeCommit`) and
itself saying it goes at the next sweep; the 2026-08-15 `next dev` /
`AGENTS.md` line, which duplicates the open #229 — #229 owns the fix and this
sweep, not #229's PR, removes the line. **Promoted — three,** each marked in
place and to be deleted at the sweep after its issue closes: the
`release-digest.yml` empty-sha backfill → #236 (trigger fired: `cce6631`/#215
edited the workflow without the fix); `handoff-verify` false rows → #237 (a false
`STALE` plus a new wrong-repo subclass, both observed live on this session's own
handoff); the Russian `tools/gh` CLI surfaces → #238 (trigger fired in
`39973aa`/#234 and was missed for the second time, so an on-touch rule became a
bounded task). **Written off — none.** **Kept — the remaining 29,** every trigger
re-checked against the repo rather than assumed. Four checks that could plausibly
have fired and did not: only one platform migration exists
(`0000_create_core_schema.sql`), so neither `audit-coverage` nor
`migration-index` has a trigger; no file has been added under `tools/lint/lib/`
since #154 created both of the two there; the `assignee-milestone` guard passed
on all eight agent-opened PRs from #213 to #234, so its "trips one more time"
trigger has not fired; and #227 was SSH hardening, not a `deploy:prod --rollback`,
so the rollback-ancestor trigger has not fired either. Also considered and left
alone: #230 (OKR font subsetting) does not fire the `/p/okr` `design-source`
back-fill trigger, which asks for a change to the surface's DESIGN — layout,
palette, composition — and subsetting changes none of them.)_

_(Swept 2026-08-05 (/wrap, retro of the 7.2 session): the 2026-07-31
`frontend-design` line closed as fixed — the skill is now registered and
available in the plugin catalog (`frontend-design:frontend-design`), which is
exactly its return condition. Remaining lines kept: none of their return
conditions have fired (board:status output complete twice today, no CLI-flag
changes, no robocopy-fallback entry).)_

_(Swept 2026-08-18 (#256, PR-2). **Two lines closed by the work, bodies removed,
anchors kept:** the `HoursDataError`-twice line (`2026-08-17-b2e1d255e2`) — its
return condition «#256 deletes `store.ts`» fired, the JSON store is gone and the
class now exists once, in `src/lib/hours/core/errors.ts`; the refusal-sentence
duplication line (`2026-08-17-a1f0c255e1`) — its return condition «#256, the JSON
store leaves and the domain files are next touched» fired, and the sentences moved
into one source, `src/lib/hours/messages.ts`, which `document.ts`,
`publication.ts` and `core/refusals.ts` all import. The third #255 line (the e2e
sign-in helper duplication, `2026-08-17-c3d2e255e3`) is UNTOUCHED: its trigger —
the next e2e spec that signs in — has not fired.)_

_(Swept 2026-08-19 (#276). **One line closed by the work, body removed, anchor kept:**
the `audit-coverage` guard line (`2026-08-11-8fcb3c6ffc`) — its return condition «the
first product table lands in `core`» fired with #125/#255 (six `core` tables) and the
rule could finally be stated concretely once #273 attached the triggers. The guard is
`tools/lint/audit-coverage-lint.mjs` (`pnpm lint:audit-coverage`), WARN in `ci.yml`,
registered in `docs/ci-guardrails.md` §5, paired with
`tools/lint/guard-tests/audit-coverage-lint.spec.ts`. Note what it turned out to be: not
«every `core` table carries its audit COLUMNS» as the 2026-08-11 line guessed, but «every
`core` table carries the capture TRIGGER and every column has a whitelist decision» —
spec 201 replaced the per-table-columns design with one generic trigger, so the line's
subject moved before it was discharged.)_
_(Swept 2026-08-19 (`/wrap` retro of the #201 session). **Five lines promoted to
their own issues, bodies removed, anchors kept.** Per line, what actually
happened to its return condition:

- `2026-08-11-a0f80803db` (`migration-index`) → **#285**. Return condition «the
  third platform migration» — FIRED: the chain now holds four
  (`0000_create_core_schema`, `0001_member`, `0002_hours`,
  `0003_universal_edit_audit`), so it fired at `0002` and was missed once.
- `2026-08-05-39d11e3194` (no `.mjs` is ever prettier-checked) → **#286**.
  Return condition «the next PR that touches `package.json`'s script block» —
  FIRED repeatedly and missed each time: `b188988` (#243), `91312c0` (#200),
  `81e7ebc` (#255) and `3b922fd` (#256) all edited that block.
- `2026-08-18-d4c3b256f1` (caller-less `src/lib/hours/core/import.ts`) → **#287**.
  Return condition «the next task that touches `src/lib/hours/core/`» — FIRED
  with `c99caaa` (#273/PR #280), the audit-capture work.
- `2026-08-19-e7a1b201f2` (flat `EARS-N` id space) → **#288**. Promoted **ahead
  of its trigger**: neither «the #201 implementation task lands its tests» nor
  «a third spec starts at `EARS-1`» has happened. The promotion stands anyway
  because the live symptom is already in the tree — `tools/lint/ears-test-lint.mjs`
  carries a flat-key deferral allowlist as the workaround for exactly this
  conflation, and a workaround with no owning issue is what this file's sweep
  rule exists to end.
- `2026-08-06-9c4363b31b` (`.claude/rules/dev-env.md` untranslated) → **#289**.
  Return condition «the next task that substantively reworks `dev-env.md`» —
  FIRED on 2026-08-07 with `6783739` (#170/PR #179), a 12-insertion rewrite of
  the provisioning bullet; the file is still all-Russian.

Promotion rather than a fix in place for all five: each is a bounded task with
its own diff, and none of them belongs inside the retro's canon-file PR.)_

_(Swept 2026-09-03 (#437): `2026-09-03-ev1dence434` — «`docs/evidence/<issue>/`
invented as the home for committed acceptance screenshots» — is CLOSED. Its
return condition («the SECOND task that needs to commit acceptance screenshots»)
fired on this task, and `.claude/skills/task-cycle/SKILL.md` stage 5 now names
both the path and the retention rule: one folder per issue, a re-taken frame
REPLACES its predecessor rather than adding a `-v2`, and the folder is dropped
when its epic closes. The body is removed; the anchor stays as the tombstone.)_

_(Swept 2026-09-16 (#496, the DEBT sweep of the 2026-09-15 session retro —
mandatory `/wrap` phase 4). **57 active entry bodies in, 54 out**, walked one by
one against the repo, the tracker and the guard register at `3ba626c`; the
remaining 20 anchors in the active region are tombstones from earlier sweeps. Full
verdict table: the PR body of this sweep's PR.

**Discharged — three, bodies removed, anchors kept.** `2026-09-02-433-debt-marker-ambiguous`
(the permanent append marker occurring TWICE in this file) fired on BOTH of its
triggers — the second misplaced insertion happened twice in one day (PR #488,
PR #495, each a `String.replace` that hit the QUOTED copy), and this is the next
`/wrap` DEBT sweep. Fixed at the root in this same PR: the «Permanent append
marker» rules bullet now NAMES the marker instead of quoting it, so the literal
string occurs exactly once, and `tests/unit/debt-merge-driver.spec.ts` asserts that
count. `2026-09-03-437-guard-only-target` — `task-cycle` stage 5 calling
`.playwright-mcp/` «the only target the screenshot-path-guard accepts» when the
guard also accepts `test-results` and `playwright-report` — is the `task-canon` §6
floor exactly (one line, no decision), so it was APPLIED here rather than
carried: the stage now says «the target the screenshot-path-guard steers capture
to». `2026-08-05-e5366ddfb7` (a helper in `tools/lint/lib/` importing `guard.mjs`
would be flagged `nested` with a wrong remedy) is **written off**: its trigger
«the first new file added under `tools/lint/lib/`» fired on 2026-09-03 with
`ui-diff.mjs` (#435 / PR #459), that file imports no `guard.mjs`, and
`pnpm lint:guard-test-coverage` is green over all 145 scanned sources — the
trigger ran and produced no finding.

**Promoted — two issues, both lines kept in place** with a superseding «#N
closed» condition. `2026-08-26-3b59d1e0f4` → **#498**: `stage-b-lint.mjs` still
classifies `GO` before it asks whether the value is the PR template's unfilled
placeholder, so `isEvidence('GO — <owner, date>')` returns `true` — and since
2026-09-02 that clears a **BLOCK** gate, standing in for an owner's live-stand
«принято» that was never given (`task-canon` §6 clause 2: the asset lost is the
acceptance record of a user-visible surface). Its return condition fired with
#485 / PR #493, which rewrote the marker classification without touching the
ordering. `2026-09-02-433-rules-appended-not-compacted` → **#499**: the corpus row
of `pnpm lint:instruction-budget` is NEAR (85 %) while every per-file row is
PASS, which is this line's own trigger; promoted rather than fixed here because
`instruction-budget` is BLOCK, so the first canon addition that crosses the cap
reddens every later canon PR (§6 clause 1, the critical path), and the remedy has
outgrown «move the two #433 bullets».

**Kept — 52**, each with a return condition checked and found UNFIRED. The seven
lines pointing at an open promotion issue (#361, #403, #442, #443, #444, #445,
#453) were verified open on 2026-09-16 and stay by construction. Two were checked
and kept with the reason recorded rather than assumed: `2026-09-03-437-journey-harness`
(«the THIRD surface that needs the eyes-on matrix») and
`2026-09-02-440-union-driver-not-server-side` («≥2 open PRs touching `DEBT.md`»)
both turn on the state of PR #470 / #388, which this session was explicitly
scoped out of reading; neither was written off on an unverified assumption.
`2026-08-14-0dea1e1a7d` was met live — this session's own `pnpm install` in a fresh
worktree printed the false «Was not able to set git hooks» ERROR while the hooks
in fact ran on every commit — and stays pointed at the open #453.)_

_(Written off 2026-11-24 (#589, PR #592), body removed, anchor kept:
`2026-09-02-439-dispatch-not-write-evidence`. Its subject was the write-evidence
list of `isWriteToolUse()` in `tools/hooks/completion-report-gate.mjs`, and the
residual it named — a lead that dispatches an implementer and reports «done»
while landing nothing itself trips none of the Stop gates — only mattered while
those gates ran. #589 retired all three Stop gates (owner decision, Anton,
2026-11-24; register: `docs/ci-guardrails.md` §6 «Retired hook guards»), so the
function and its evidence list no longer exist and neither return condition can
fire.)_

_(Written off 2026-11-25 (#621, PR #622), bodies removed, anchors kept:
`2026-08-31-416-tdd-order-402` and `2026-09-03-388-tdd-order-ported-contract`.
Both recorded commit-order inversions — a module committed before, or together
with, its first citing test — and both waited on the `tdd-order` WARN→BLOCK
promotion. #621 retired commit order as evidence of TDD (owner decision, Anton,
2026-11-25): the criterion is tests that cover the change, green, and confirmed
by review, which both entries already said held. The guard's CI job is removed
and the promotion cancelled, so neither premise nor return condition remains.
The same change removed the guard's PR mode, whose pagination on Windows
`2026-08-30-317-tdd-order-windows` was about; that body is removed too, anchor
kept — its subject no longer exists.)_
