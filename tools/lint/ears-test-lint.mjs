#!/usr/bin/env node
// ears-test — the COVERAGE half of the EARS↔test contract (#157, guard tranche 2).
//
// Canon: docs/specs/README.md ("EARS — ADOPTED", 2026-08-05: the clause is the
// unit of testing, the test covering `EARS-3` is named `it('EARS-3: …')`) and
// docs/ci-guardrails.md §8 (the guard contract). Companion:
// `ears-naming-lint.mjs` owns the FORMAT direction (a malformed id).
//
// Traceability is BIDIRECTIONAL, and this guard owns both coverage directions:
//   FORWARD — a clause declared in a spec that no test title references.
//   ORPHAN  — a test title citing a clause no spec declares (a dangling id, the
//             failure the canon's "never renumbered" rule exists to prevent).
// Only requirement-level tests carry an id; a plain unit test is never flagged.
//
// ── Two adaptations of the ds-platform original ──────────────────────────────
// 1. IDS COME FROM THE `## Requirements` SECTION, not from the whole document.
//    ds scans the whole spec because its specs are single-purpose
//    `NNN-requirements.md` files. Ours are multi-section (docs/specs/README.md
//    template: Why / Prior decisions / Requirements / Acceptance scenarios /
//    Out of scope) and the acceptance scenarios NAME the clauses they exercise —
//    a whole-doc scan would read those pointers as second declarations. The
//    template's own example lives in docs/specs/README.md, which is an index and
//    is excluded by `SPEC_FILE_RE`.
// 2. ds's SPEC-SCOPED deferral machinery is dropped, not ported dead. It keys a
//    deferral to a feature by reading a `NNN EARS-…` prefix off test titles; this
//    repo's canon is a bare `it('EARS-3: …')`, so that scope can never be
//    resolved here and every code path would degenerate to "compatible". The
//    deferral allowlist itself stays, with flat keys.
//
// ── Id keyspace (inherited from ds, deliberately) ────────────────────────────
// EARS numbering is flat PER SPEC, so `EARS-1` is only unique within its file,
// and the guard resolves coverage in a single GLOBAL keyspace: an `EARS-1` test
// satisfies `EARS-1` wherever it is declared. That is the canon's own contract —
// the test name it prescribes carries no spec scope — and the looser direction
// is the safe one: it can only fail to flag, never flag falsely. Tightening it
// means changing the naming canon first, not the guard.
//
// ── Fold-matching ────────────────────────────────────────────────────────────
// A flat `EARS-N` and its nested children `EARS-N.M` describe the same
// requirement at different granularities, so ids match by component-wise dotted
// PREFIX ancestry rather than string equality: `EARS-18` ↔ `EARS-18.1` match,
// `EARS-3.1` ↔ `EARS-3.2` (siblings) do NOT — folding siblings together would
// hide a real gap — and `EARS-1` never folds into `EARS-18`.
//
// ── Two empty states, only one of them clean ─────────────────────────────────
// Zero CLAUSES across a real spec corpus exits 0 with an explicit note: it is
// not the "check that never ran" class, because docs/specs/README.md adopts EARS
// with "No mass rewrite pass. Existing specs are upgraded ON TOUCH", so an
// un-upgraded corpus is the DOCUMENTED state of the migration. The orphan
// direction still runs in it — a test citing `EARS-7` with no spec anywhere is a
// finding whether or not any spec has clauses.
// Zero spec FILES is the opposite: `docs/specs/` is a committed directory, so
// scanning none of it means the guard was pointed at the wrong tree and cleared
// nothing. That exits 1 (canon §8 gives a CI guard only 0 and 1 — the §2.3
// "exit 2, not a verdict" code belongs to the CLI plane, which is why
// instruction-budget can use it for the same class of input problem and this
// guard cannot).
//
// SEVERITY: WARN — docs/ci-guardrails.md §5, job in `.github/workflows/ci.yml`
// with `continue-on-error: true`; the script exits 1 on a finding (canon §4
// clause 1). Promotion per §4; the earliest date lives in §5's row and in the
// job's own `continue-on-error` comment, deliberately not restated here.
//
// Run: `pnpm lint:ears-test`. Findings: stderr + exit 1. Clean: stdout + exit 0.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import {
  isEntryPoint,
  isFixturePath,
  reporter,
  repoRoot,
  runMain,
  walkFiles,
} from './lib/guard.mjs'

const TAG = 'ears-test'

/**
 * The two spec trees of this repo. `README.md` is excluded by name in both: an
 * index carrying the TEMPLATE's example clauses is not a declaration.
 */
export const SPEC_FILE_RE = /^docs\/(?:specs|superpowers\/specs)\/(?!README\.md$)[^/]+\.md$/

/** Same file set `ears-naming` scans — see that guard's header for why. */
export const TEST_FILE_RE = /^(?:tests|src)\/.*\.(?:spec|test)\.(?:ts|tsx)$/

/** A flat or arbitrarily nested id, as it appears in a spec clause. */
const EARS_ID_RE = /\bEARS-\d+(?:\.\d+)*\b/g
/** In a TITLE an id may also be compound (`EARS-3/4`); the whole token is captured. */
const EARS_TOKEN_RE = /\bEARS-\d+(?:[./]\d+)*\b/g
/** An `it(` / `test(` / `describe(` title — the first string-literal argument. */
const TITLE_RE = /\b(?:it|test|describe)\s*\(\s*(['"`])([\s\S]*?)\1/g

/**
 * Clauses whose real test genuinely cannot be written yet, each tracked by an
 * OPEN issue: reported as a note instead of a finding, so `main` runs clean while
 * the obligation stays visible. Keep it SHORT; the stale check below makes it a
 * ratchet that only tightens. Seam: `LINT_EARS_DEFERRALS` (JSON) replaces it.
 *
 * **Today: spec 201's EARS-23, plus spec 311's whole clause set.** The first
 * list stayed short because the guard's id namespace is FLAT: spec 124 declares
 * EARS-1..22 and EARS-25..32 and its own tests cite every one of those ids, so
 * the guard reads spec 201's clauses sharing them as covered and a deferral for
 * them would be reported stale. EARS-23, EARS-24 and EARS-33 are the only ids
 * spec 124 skips (it stops at EARS-32), which is why they were the whole list
 * while spec 201 was `Draft`. #273 landed EARS-24 and EARS-33 with real tests
 * (`tests/int/platform/audit-*.int.spec.ts`), so they left the list; EARS-23 —
 * the read path, «SQL run by an agent» — has no automated counterpart until a
 * surface over the ledger exists.
 * That conflation is recorded as decision debt in `DEBT.md`; the entries here
 * are only the ids the guard genuinely reports uncovered.
 *
 * **The 2026-08-25 round is a new state for this repo and is why the list is no
 * longer short.** `docs/specs/311-portal-workspace.md` (epic #112, the portal
 * workspace frame) was approved by the owner BEFORE its first line of code —
 * a spec that leads its implementation rather than following it — and it is
 * decomposed into six issues that each build one slice of it. Its 70 live
 * clauses are numbered EARS-401..478 precisely so the flat keyspace above does
 * NOT swallow them (they would otherwise read as covered by spec 124's and
 * spec 201's tests), which means they are all genuinely uncovered on the day
 * the spec lands. Every one of them is keyed below to the OPEN issue that
 * implements it, taken from that spec's own «Follow-up tasks» and
 * «Frame-level work that must be budgeted inside those issues» tables. The
 * ratchet works as designed: each issue's PR writes the tests, the stale check
 * then fails until that issue's ids are dropped from this list, and the list
 * shrinks back to short as epic #112 lands.
 *
 * The previous round was spec 124's
 * **EARS-15** — «archive the JSON and delete its code path» — which could not be
 * tested before it happened: its trigger was the owner accepting a live stand.
 * The stand was accepted on 2026-08-18, PR-2 of #256 deleted
 * `src/lib/hours/store.ts`, `HOURS_DATA_FILE` and the import command, and
 * `tests/unit/hours-json-store-removed.spec.ts` asserts the absence. The shape
 * below is kept (keyed by OWNING ISSUE, ids inside) because that is how the two
 * previous rounds of this list were written and how the next one should be.
 *
 * @type {Record<number, {ids: string[], reason: string}>}
 */
const DEFERRALS_BY_ISSUE = {
  201: {
    ids: ['EARS-23'],
    reason:
      'spec 201 EARS-23 is the READ path — «SQL run by an agent, result pasted into the issue» — which has no automated counterpart by construction: there is no route, no UI and no code to assert on until a surface over the ledger exists. EARS-24 and EARS-33 left this list when #273 landed their tests under tests/int/platform/audit-*.int.spec.ts',
  },
  333: {
    ids: ['EARS-459'],
    reason:
      'spec 311 §B, the REVOCATION half: «when a role is revoked, the next request lands in EARS-418». #313 landed the rest of §B and stopped here on purpose — the roles are read once, at sign-in, and then ride the Auth.js JWT session cookie, so a revoke in Zitadel is invisible until that session ends. The grant direction (EARS-460) is satisfied as written; «next request» is not something a claim carried in a cookie can promise, and picking a staleness window nobody chose would put a number into the security boundary. #333 decides the mechanism or amends the clause',
  },
  315: {
    ids: [],
    reason:
      "spec 311 §D (the /p/admin Refine shell, its navigation, breadcrumbs, save answers and attribution) and §G (the OKR cabinet section and the one read-only accessor it needs), which the spec's Follow-up tasks both assign to #315. The list is EMPTY because #315 landed: §D and §G are asserted in tests/unit/cabinet-shell.spec.ts, cabinet-data-provider.spec.ts, okr-cabinet-section.spec.ts and platform-module-api.spec.ts, and EARS-463..465 (the /api/p/* host-allowlist change and its Host-matrix rows) in platform-host-allowlist.spec.ts. One id did NOT stay here and did not become covered either: EARS-439, cabinet WRITE attribution, moved to the #316 entry — #315 opens no write at all (the OKR section is read-only by EARS-455), so a test for it here could only re-read a type, which is the green light for a surface nobody built that EARS-409/EARS-410 were moved OUT of #314 to avoid",
  },
  316: {
    ids: [],
    reason:
      'spec 311 §E — the members resource, its aliases, the read-only email and deactivation-instead-of-delete. The list is EMPTY because #316 landed: EARS-439 and EARS-441…445 are asserted by the member contract, handler, UI and core.audit_event integration tests.',
  },
  317: {
    ids: [],
    reason:
      "spec 311 §F — moving the hours administration into the cabinet and retiring /p/hours/admin. EARS-421 (HOURS_ADMIN_EMAILS gone from the shipped code) sits here rather than in §B because the spec's «Frame-level work» table gives #317 the rewrite-or-retire of the five unit specs that assert the old env gate",
  },
  548: {
    ids: [],
    reason:
      'spec 339 §I (owner payment queue, #547): the Bank of Russia rate store, its sync job and the display-conversion rule. The list is EMPTY because #548 landed: EARS-550/552/553 are asserted in tests/unit/finance-fx-cbr.spec.ts, finance-fx-display-rule.spec.ts, finance-fx-sync-cli.spec.ts and tests/int/platform/finance-fx-rates.int.spec.ts.',
  },
  549: {
    ids: [],
    reason:
      'spec 339 §I (#547): stage derivation, mark-paid without a document, reimbursement in one act with the mandatory settles_item link, attach-later and the bulk retroactive act. The list is EMPTY because #549 landed: EARS-535/543/544/545/547/548 are asserted in tests/int/platform/finance-payment-queue.int.spec.ts, tests/unit/finance-request-stage.spec.ts and tests/unit/finance-requests-api.spec.ts.',
  },
  550: {
    ids: [],
    reason:
      'spec 339 §I (#547): the queue screen — groups, sums, columns, sort, search, filters, role-gated row acts, the display-currency switch and the «нет курса» / «без N заявок» rendering. The list is EMPTY because #550 landed: EARS-536…541/549/551 are asserted in tests/unit/finance-request-queue-model.spec.ts, finance-request-queue-display.spec.ts and finance-requests-queue-ui.spec.ts.',
  },
  551: {
    ids: [],
    reason:
      'spec 339 §I (#547): the details sheet with «как оплатить», the «без чека» marker in the sheet and the queue rows, the mark-paid / reimburse forms and the bulk dialog, and the §J «Курс против рынка» block (EARS-563). The list is EMPTY because #551 landed: EARS-542/546/563 are asserted in tests/unit/finance-request-sheet-model.spec.ts, finance-request-market-block.spec.ts and finance-requests-queue-ui.spec.ts.',
  },
  593: {
    ids: [],
    reason:
      'spec 338 §D (budget and funding: the equity kind, the contribution operation, the budget record and the budget cost-basis reading), spec 339 §K (the contribution intake kind) and spec 339 EARS-568 (the cross-currency reimbursement through a payment agent), added by the #581 amendment (PR #591). The list is EMPTY because #593 landed: EARS-335…345/567/568 are asserted in tests/unit/finance-budget-replay.spec.ts, finance-equity-contribution.spec.ts, finance-contribution-intake.spec.ts, finance-intake-account-placement.spec.ts and tests/int/platform/finance-budget.int.spec.ts, finance-budget-reading.int.spec.ts and finance-payment-queue.int.spec.ts.',
  },
  766: {
    ids: [],
    reason:
      'spec 746 — create a budget and keep its draft, server side. The list is EMPTY because #766 landed: EARS-1001/1002/1003/1005/1008/1011/1042/1044 are asserted in tests/int/platform/finance-budget-draft.int.spec.ts. The part of EARS-1001 about parts of a project is built by #706; refusing a GROUP of articles (EARS-1008) waits for #738, which gives the directory its groups.',
  },
  768: {
    ids: [],
    reason:
      'spec 746 — open a round, vote, object and reply, server side. The list is EMPTY because #768 landed: EARS-1015/1016/1017/1018/1020/1021/1041/1043/1048 are asserted in tests/int/platform/finance-budget-vote.int.spec.ts, with the open-vote half of EARS-1134 of spec 748. Where the one open vote changed a clause, #788 rewrites its tests under the same id, which this lint cannot see. The checks of EARS-1015 about a change proposal are built by #772; the version of a limit proposal (EARS-1016) by #774.',
  },
  769: {
    ids: [],
    reason:
      'spec 746 — the vote and its result on the board. The list is EMPTY because #769 landed: EARS-1019 is asserted in tests/int/platform/finance-budget-vote-board.int.spec.ts, with what the board reads for EARS-1027/1031/1041/1043/1048. The tests of the earlier rules among them are rewritten by #788 (server) and #789 (board).',
  },
  770: {
    ids: [],
    reason:
      'spec 746 — a new amount inside the open vote and starting over after a cancelled one. The list is EMPTY because #770 landed: EARS-1022 is asserted in tests/int/platform/finance-budget-amount.int.spec.ts and EARS-1004 in tests/int/platform/finance-budget-start-over.int.spec.ts.',
  },
  790: {
    ids: [],
    reason:
      'spec 746 — the ways out of an open vote when voters or its author leave, and what waits for each member. The list is EMPTY because #790 landed: EARS-1023 and EARS-1045 are asserted in tests/int/platform/finance-budget-waiting.int.spec.ts and tests/unit/finance-approval-waiting.spec.ts, and the warning of EARS-1023 item 3 in tests/unit/finance-approval-term.spec.ts.',
  },
  771: {
    ids: [],
    reason:
      'spec 746 — the settings of the vote in the administration section. The list is EMPTY because #771 landed: EARS-1047 is asserted in tests/int/platform/finance-approval-settings.int.spec.ts, tests/int/platform/finance-approval-schema.int.spec.ts and tests/unit/finance-approval-settings.spec.ts.',
  },
  772: {
    ids: ['EARS-1036', 'EARS-1037', 'EARS-1038', 'EARS-1040', 'EARS-1053'],
    reason:
      'spec 746 — change or close an approved budget by vote; written before any code. #772, a slice of #747, builds these clauses with tests named after these ids and drops them from this list.',
  },
  773: {
    ids: ['EARS-1039'],
    reason:
      'spec 746 — compare two versions of a budget; written before any code. #773, a slice of #747, builds these clauses with tests named after these ids and drops them from this list.',
  },
  774: {
    ids: ['EARS-1054'],
    reason:
      'spec 746 — the overall limit by vote; written before any code. #774, a slice of #747, builds these clauses with tests named after these ids and drops them from this list.',
  },
  801: {
    ids: [],
    reason:
      'spec 746 — open the section to the team, with the rules of what works by then on the dashboard. The list is EMPTY because #801 landed: EARS-1046 is asserted in tests/unit/finance-approval-rules.spec.ts, tests/unit/finance-budget-page-header.spec.ts, tests/unit/finance-budget-board.spec.ts, tests/unit/finance-shell.spec.ts, tests/unit/platform-host-allowlist.spec.ts, tests/int/platform/finance-budget-opening.int.spec.ts and tests/e2e/finance-approval-rules.e2e.spec.ts. #772 and #775 change the text together with their rules.',
  },
  775: {
    ids: ['EARS-1055'],
    reason:
      'spec 746 — the full release of the vote: the end of direct limits; written before any code. #775, a slice of #747, builds this clause with tests named after this id and drops it from this list.',
  },
  815: {
    ids: [
      'EARS-1201',
      'EARS-1202',
      'EARS-1203',
      'EARS-1204',
      'EARS-1205',
      'EARS-1206',
      'EARS-1207',
      'EARS-1208',
      'EARS-1209',
      'EARS-1210',
      'EARS-1211',
      'EARS-1212',
      'EARS-1213',
      'EARS-1214',
      'EARS-1215',
      'EARS-1216',
      'EARS-1217',
      'EARS-1218',
      'EARS-1219',
      'EARS-1220',
      'EARS-1221',
      'EARS-1222',
      'EARS-1223',
    ],
    reason:
      'spec 815 — entry and correction of finance operations through BBMka and the page on how we keep the finances; written before any code. #815 builds these clauses after #389, with tests named after these ids, and drops them from this list.',
  },
  740: {
    ids: ['EARS-1050'],
    reason:
      'spec 746 §F — the approved budget is the plan the plan-against-actual screen reads; written before any code. #740 builds that screen after #788, with a test named after this id, and drops it from this list.',
  },
  586: {
    ids: [
      'EARS-701',
      'EARS-702',
      'EARS-703',
      'EARS-704',
      'EARS-709',
      'EARS-714',
      'EARS-718',
      'EARS-723',
      'EARS-724',
      'EARS-725',
      'EARS-726',
      'EARS-727',
    ],
    reason:
      'spec 584 (the BBM budget dashboard on /p/finance/reports/budget: the widget-to-§D-figure mapping, monthly burn, trailing average, runway, waterline, the three breakdowns with drill-down, provisional/withheld states, the reporting-currency switch and the budget-limit form) — EARS-701…729 (EARS-728 the actual-rate conversion, EARS-729 its labelled Bank of Russia fallback), written before any code, like spec 338 §D. #586 builds the screen on the #593 read model and the #585 chart element, with tests named after these ids, and drops them from this list.',
  },
  559: {
    ids: [],
    reason:
      'spec 339 §J (#547): the «Курс против рынка» report on /p/finance/reports/market-rate. The list is EMPTY because #559 landed: EARS-564/565/566 are asserted in tests/unit/finance-fx-market-report.spec.ts, finance-market-rate-report-ui.spec.ts and finance-overview-page.spec.ts.',
  },
  634: {
    ids: [],
    reason:
      'spec 633 slice 1 (the shared private-repo reader). The list is EMPTY because #634 landed: EARS-811/816/817 are asserted at reader level in tests/unit/private-repo-reader.spec.ts (#640 only renders 816/817 on the page; the public-example fallback EARS-812 is proven in #638).',
  },
  635: {
    ids: [],
    reason:
      'spec 633 slice 4a (sprites and catalogue). The list is EMPTY because #635 landed: EARS-832 (placeholder fallback) and EARS-840 (one meaning per sprite) are asserted in tests/unit/world-catalogue.spec.ts. EARS-831 did NOT become covered here and moved to the #640 entry: the catalogue can prove the sprites are the style-B cut, not that the scene draws the world top-down with a slight tilt — that is a rendering fact of the scene',
  },
  638: {
    ids: [],
    reason:
      'spec 633 slice 2 (world file schema, parser and placement engine). The list is EMPTY because #638 landed: EARS-810/814/818/819/856 are asserted in tests/unit/world-parse.spec.ts, EARS-812/813/815 at data level in tests/unit/world-load.spec.ts (#640 only renders them on the page), EARS-820–824 in tests/unit/world-placement.spec.ts.',
  },
  639: {
    ids: [],
    reason:
      'spec 633 slice 3 (status storage). The list is EMPTY because #639 landed: EARS-851/859/862/865/866/869 are asserted in tests/unit/world-status-service.spec.ts (gate, vocabulary, world checks, outcomes) and tests/int/platform/world-status.int.spec.ts (version, insert race, author), EARS-864 (the core.audit_event row) and EARS-867 (data layer: the kept row) in the integration suite; EARS-851 is also pinned to the CHECK in tests/unit/world-status-schema.spec.ts.',
  },
  640: {
    ids: [],
    reason:
      'spec 633 slice 6a (page, scene, objects, fog). The list is EMPTY because #640 landed: EARS-801/802/803/809/813–817 (page level), 830 and 833 are asserted in tests/unit/world-page.spec.ts (+ tests/unit/world-reread-action.spec.ts for 817, tests/e2e/p-world.e2e.spec.ts for 802/833 on a stand); EARS-826/831/834–839/841/842/844/846–848 — what the scene draws — in tests/unit/world-scene.spec.ts against the scene model the Phaser scene paints.',
  },
  641: {
    ids: [],
    reason:
      'spec 633 slice 6b (characters and actions). The list is EMPTY because #641 landed: EARS-825/850/852–857 are asserted in tests/unit/world-characters.spec.ts against the pure per-person plan (`characterPlans`) and the character sprites of the scene model.',
  },
  642: {
    ids: [],
    reason:
      'spec 633 slice 6c (cards, recipe, index, status writes, polling). The list is EMPTY because #642 landed: EARS-845/849/860/861/868 (the panel contents) are asserted in tests/unit/world-panels.spec.ts against the pure `worldPanels`, EARS-862/865/866/869 (the card picker) and EARS-873 (a re-render keeps the last valid world) in tests/unit/world-panels-view.spec.ts, EARS-871 (30 s and tab return) in tests/unit/world-polling.spec.ts, and on a stand EARS-845/849/860 (canvas clicks), 862/863 (no reload), 865 (two windows), 868/870 (keyboard only) and 871 (a change made elsewhere arrives by itself) in tests/e2e/p-world-panels.e2e.spec.ts.',
  },
  643: {
    ids: [],
    reason:
      'spec 633 slice 6d (problems list and fly-to). The list is EMPTY because #643 landed: EARS-858/881/882 are asserted in tests/unit/world-problems.spec.ts against the pure `worldProblems`, the list view (EARS-870/881/882) in tests/unit/world-panels-view.spec.ts, and on a stand the keyboard path and the camera flight (EARS-870/881/882) in tests/e2e/p-world-problems.e2e.spec.ts.',
  },
  645: {
    ids: [],
    reason:
      "spec 633 slice 8 (diff animation on a new world version). The list is EMPTY because #645 landed: EARS-872 is asserted in tests/unit/world-diff.spec.ts against the pure `sceneDiff` on acceptance scenario 10's edit, in tests/unit/world-scene.spec.ts (only a new world version hands the scene a diff) and on a stand by docs/evidence/645/capture.ts.",
  },
  668: {
    ids: [],
    reason:
      'spec 633 slice 10a (the world-file roads list and its validity rules, owner ruling 2026-12-02). The list is EMPTY because #668 landed: EARS-804/805/807 and EARS-806 without its routing clause are asserted in tests/unit/world-roads.spec.ts against `parseWorld`; the routing clause of EARS-806 is tested with EARS-827–829 in #669.',
  },
  669: {
    ids: [],
    reason:
      'spec 633 slice 10b (stops in road order, obstacle bands across the region, non-merging road routing). The list is EMPTY because #669 landed: EARS-827/828/829 and the routing clause of EARS-806 are asserted in tests/unit/world-routing.spec.ts against `parseWorld` and the layout it returns.',
  },
  671: {
    ids: [],
    reason:
      'spec 633 slice 10d (the derived fog: revealed ground, walked frontiers, roads clipped to revealed cells). The list is EMPTY because #671 landed: EARS-808/834/835 and the fog parts of EARS-868/882 are asserted in tests/unit/world-fog.spec.ts against `revealedGround`, `buildScene`, `worldPanels` and `worldProblems`.',
  },
  704: {
    ids: [],
    reason:
      "spec 584 §I — the header's first row, the net result as a loss and the revised runway. The list is EMPTY because #704 landed: EARS-733/734 are asserted in tests/unit/finance-budget-header.spec.ts and tests/unit/finance-budget-header-view.spec.ts.",
  },
  705: {
    ids: ['EARS-346', 'EARS-347', 'EARS-348', 'EARS-349', 'EARS-350', 'EARS-977'],
    reason:
      "spec 736 §D (the project tree in the projects directory); spec 338 §E — the project tree (root, project, subproject, lesson), node codes, roll-up, reparenting and the posting's node shape, added by the #701 amendment (dashboard v2 methodology, umbrella #700), written before any code like spec 338 §D; the issue builds it with tests named after these ids and drops them from this list.",
  },
  706: {
    ids: [
      'EARS-351',
      'EARS-352',
      'EARS-730',
      'EARS-731',
      'EARS-732',
      'EARS-735',
      'EARS-1051',
      'EARS-1052',
    ],
    reason:
      'spec 338 §E and spec 584 §I — budgets on any node, per-node readings, the project selector, the carve-out display and the per-node project breakdown, added by the #701 amendment (dashboard v2 methodology, umbrella #700), written before any code like spec 338 §D; the issue builds it with tests named after these ids and drops them from this list. EARS-1051 and EARS-1052 (spec 746 §F, the voted limit of a project and its carving) are built here after #772, the last slice that changes a voted budget.',
  },
  707: {
    ids: [
      'EARS-353',
      'EARS-354',
      'EARS-355',
      'EARS-569',
      'EARS-572',
      'EARS-736',
      'EARS-974',
      'EARS-978',
    ],
    reason:
      "spec 736 §D (the member link in the counterparty directory and what a merge does to it); spec 338 §E, spec 339 §L and spec 584 §I — the payout attribute, the counterparty's member link that decides the team, the payout's work period and the «Команда» / «Подрядчики» cut, added by the #701 amendment (dashboard v2 methodology, umbrella #700), written before any code like spec 338 §D; the issue builds it with tests named after these ids and drops them from this list.",
  },
  708: {
    ids: [
      'EARS-101',
      'EARS-102',
      'EARS-103',
      'EARS-104',
      'EARS-105',
      'EARS-106',
      'EARS-356',
      'EARS-357',
      'EARS-358',
      'EARS-359',
      'EARS-360',
      'EARS-361',
      'EARS-362',
      'EARS-367',
      'EARS-368',
      'EARS-570',
      'EARS-571',
      'EARS-573',
      'EARS-737',
      'EARS-738',
      'EARS-739',
      'EARS-953',
    ],
    reason:
      "spec 736 §C (a correction carries the attribution over); spec 124 (hours per project), spec 338 §E (the read-time attribution overlay), spec 339 §L (the request's attribution modes and after-posting correction) and spec 584 §I (parts in drill-down, methodology, per-node monthly burn), added by the #701 amendment (dashboard v2 methodology, umbrella #700), written before any code like spec 338 §D; the issue builds it with tests named after these ids and drops them from this list.",
  },
  709: {
    ids: ['EARS-363', 'EARS-364', 'EARS-365', 'EARS-366', 'EARS-740', 'EARS-741'],
    reason:
      'spec 338 §E and spec 584 §I — the capitalisation policy, the platform investment split and the platform investment figures, added by the #701 amendment (dashboard v2 methodology, umbrella #700), written before any code like spec 338 §D; the issue builds it with tests named after these ids and drops them from this list.',
  },
  384: {
    ids: ['EARS-970', 'EARS-971', 'EARS-972', 'EARS-973', 'EARS-975'],
    reason:
      'spec 736 §D — the counterparty directory (archive, merge, undo) and the purpose-proposal queue, written before any code; the issue builds it with tests named after these ids and drops them from this list.',
  },
  389: {
    ids: [
      'EARS-921',
      'EARS-922',
      'EARS-924',
      'EARS-925',
      'EARS-926',
      'EARS-927',
      'EARS-928',
      'EARS-930',
      'EARS-931',
      'EARS-932',
      'EARS-941',
      'EARS-942',
      'EARS-944',
      'EARS-945',
      'EARS-946',
      'EARS-947',
      'EARS-948',
      'EARS-949',
      'EARS-951',
      'EARS-952',
      'EARS-956',
      'EARS-959',
    ],
    reason:
      'spec 736 §B, §C and the boundary to #742 — entry, correction and reversal of operations without a request, written before any code; the issue builds it with tests named after these ids and drops them from this list.',
  },
  519: {
    ids: ['EARS-969'],
    reason:
      'spec 736 §D — the account owner in the accounts directory, written before any code; the issue builds it with a test named after this id and drops it from this list.',
  },
  738: {
    ids: [
      'EARS-961',
      'EARS-962',
      'EARS-963',
      'EARS-964',
      'EARS-965',
      'EARS-966',
      'EARS-967',
      'EARS-968',
      'EARS-976',
    ],
    reason:
      'spec 736 §D — the directories inside the finance section and the article groups, written before any code; the issue builds it with tests named after these ids and drops them from this list.',
  },
}

export const BUILTIN_DEFERRALS = Object.fromEntries(
  Object.entries(DEFERRALS_BY_ISSUE).flatMap(([issue, { ids, reason }]) =>
    ids.map((id) => [id, { issue: Number(issue), reason }]),
  ),
)

/**
 * The `## Requirements` section of a spec, or '' when it declares none.
 * Terminated by the next `##`-or-higher heading, so a `###` sub-heading inside
 * Requirements stays in.
 *
 * @param {string} text
 * @returns {string}
 */
export function requirementsSection(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const start = lines.findIndex((l) => /^##\s+Requirements\s*$/i.test(l))
  if (start === -1) return ''
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => /^#{1,2}\s+\S/.test(l))
  return (end === -1 ? rest : rest.slice(0, end)).join('\n')
}

/**
 * The clause ids a spec DECLARES — its `## Requirements` section only.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function specEarsIds(text) {
  const section = requirementsSection(text)
  return [...new Set([...section.matchAll(EARS_ID_RE)].map((m) => m[0]))]
}

/** Expand a title token into its component ids (`EARS-3/4` → `EARS-3`, `EARS-4`). */
function expandToken(token) {
  return token
    .slice('EARS-'.length)
    .split('/')
    .map((part) => `EARS-${part}`)
}

/**
 * The clause ids a test file CITES — from `it`/`test`/`describe` titles only, so
 * a fixture datum or an assertion string is never mistaken for a reference.
 *
 * @param {string} src
 * @returns {string[]}
 */
export function titleEarsIds(src) {
  const ids = new Set()
  for (const title of String(src ?? '').matchAll(TITLE_RE)) {
    for (const tok of title[2].matchAll(EARS_TOKEN_RE)) {
      for (const id of expandToken(tok[0])) ids.add(id)
    }
  }
  return [...ids]
}

/** Numeric dotted components of an id: `EARS-18.1` → [18, 1]. */
function components(id) {
  return String(id)
    .slice('EARS-'.length)
    .split('.')
    .map((n) => Number.parseInt(n, 10))
}

/** True iff `a` is a component-wise prefix of `b` (equal length counts). */
function isPrefix(a, b) {
  return a.length <= b.length && a.every((v, i) => v === b[i])
}

/**
 * Two ids trace to the same requirement iff one is a dotted-prefix ancestor of
 * the other. Component-wise, so `EARS-1` (=[1]) never matches `EARS-18` (=[18]).
 *
 * @param {string} idA
 * @param {string} idB
 * @returns {boolean}
 */
export function matches(idA, idB) {
  const a = components(idA)
  const b = components(idB)
  return isPrefix(a, b) || isPrefix(b, a)
}

/**
 * The pure decision seam. No IO.
 *
 * @param {{specIds: Map<string,string[]>, testIds: Map<string,string[]>,
 *          deferrals?: Record<string,{issue:number,reason:string}>}} input
 * @returns {{findings: number, empty: boolean,
 *           uncovered: {id: string, specs: string[]}[],
 *           orphans: {id: string, tests: string[]}[],
 *           stale: {id: string, issue: number}[],
 *           deferred: {id: string, issue: number, reason: string}[]}}
 */
export function evaluateTraceability({ specIds, testIds, deferrals = {} }) {
  const specList = [...specIds.keys()]
  const testList = [...testIds.keys()]
  const isCovered = (id) => testList.some((t) => matches(id, t))
  const isDeclared = (id) => specList.some((s) => matches(id, s))

  const uncovered = []
  const deferred = []
  for (const [id, specs] of specIds) {
    const deferral = deferrals[id]
    if (deferral) {
      if (!isCovered(id)) deferred.push({ id, ...deferral })
      continue // a covered deferral is reported by the stale loop, not here
    }
    if (!isCovered(id)) uncovered.push({ id, specs })
  }

  const stale = []
  for (const [id, deferral] of Object.entries(deferrals)) {
    if (isCovered(id)) stale.push({ id, issue: deferral.issue })
  }

  const orphans = []
  for (const [id, tests] of testIds) {
    if (!isDeclared(id)) orphans.push({ id, tests })
  }

  return {
    findings: uncovered.length + stale.length + orphans.length,
    empty: specList.length === 0 && testList.length === 0,
    uncovered,
    orphans,
    stale,
    deferred,
  }
}

function loadDeferrals(out) {
  const raw = process.env.LINT_EARS_DEFERRALS
  if (!raw) return process.env.LINT_FIXTURE_ROOT ? {} : BUILTIN_DEFERRALS
  try {
    return JSON.parse(raw)
  } catch (e) {
    out.info(`ignoring malformed LINT_EARS_DEFERRALS: ${String(e?.message ?? e).split('\n')[0]}`)
    return BUILTIN_DEFERRALS
  }
}

/** Read every matching file under `root` into an id map: id -> [files]. */
function collect(root, fileRe, extract) {
  const index = new Map()
  const files = walkFiles(root, { include: (rel) => fileRe.test(rel) && !isFixturePath(rel) })
  for (const rel of files) {
    let text
    try {
      text = readFileSync(resolve(root, rel), 'utf8')
    } catch {
      continue // an unreadable file declares nothing; it is not a traceability finding
    }
    for (const id of extract(text)) {
      index.set(id, [...(index.get(id) ?? []), rel])
    }
  }
  return { index, scanned: files.length }
}

async function main() {
  const out = reporter(TAG)
  const root = repoRoot()

  const specs = collect(root, SPEC_FILE_RE, specEarsIds)
  const tests = collect(root, TEST_FILE_RE, titleEarsIds)

  // Zero CLAUSES and zero spec FILES are different states, and only the first is
  // legitimate (review of PR #160, MINOR). `docs/specs/` is a committed
  // directory: scanning zero files means the wrong tree, so the guard cleared
  // nothing and must not print the reassuring on-touch message. Canon §8 gives a
  // CI guard only exit 0 and exit 1, so fail-closed here is exit 1 — the same
  // reasoning as instruction-budget's empty-corpus decision, adjusted for a
  // plane that has no exit 2.
  if (specs.scanned === 0) {
    out.fail(
      'no spec files found under docs/specs or docs/superpowers/specs. This run cleared ' +
        'nothing — an input problem (wrong tree), not an un-upgraded corpus. A corpus that ' +
        'HAS specs but no EARS clauses yet is the documented on-touch state and exits 0.',
    )
    return
  }

  out.info(
    `${specs.scanned} spec file(s) -> ${specs.index.size} clause id(s); ` +
      `${tests.scanned} test file(s) -> ${tests.index.size} referenced id(s)`,
  )

  const verdict = evaluateTraceability({
    specIds: specs.index,
    testIds: tests.index,
    deferrals: loadDeferrals(out),
  })

  for (const d of verdict.deferred) {
    out.info(`deferred: ${d.id} uncovered — tracked in #${d.issue} (${d.reason})`)
  }

  if (verdict.findings === 0) {
    out.ok(
      verdict.empty
        ? 'no EARS clauses declared and none referenced — EARS is adopted on touch ' +
            '(docs/specs/README.md), so an un-upgraded corpus is the expected state, not a gap.'
        : `every declared clause has a test and no test cites an undeclared clause ` +
            `(${specs.index.size} clause id(s)).`,
    )
  }

  for (const u of verdict.uncovered) {
    out.finding(`uncovered  ${u.id}  declared in ${u.specs.join(', ')}  ->  no test title cites it`)
  }
  for (const o of verdict.orphans) {
    out.finding(`orphan     ${o.id}  cited in ${o.tests.join(', ')}  ->  no spec declares it`)
  }
  for (const s of verdict.stale) {
    out.finding(`stale defer ${s.id}  is now covered  ->  drop it from the allowlist (#${s.issue})`)
  }
  out.fail(
    `${verdict.findings} traceability finding(s): ${verdict.uncovered.length} uncovered clause(s), ` +
      `${verdict.orphans.length} orphan reference(s), ${verdict.stale.length} stale deferral(s). ` +
      "Name the clause in the test title (`it('EARS-N: …')`) or declare it in the spec's " +
      '`## Requirements` — docs/specs/README.md, "EARS — ADOPTED".',
  )
}

if (isEntryPoint(import.meta.url)) runMain(TAG, main)
