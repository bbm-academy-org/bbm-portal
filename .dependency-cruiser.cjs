/**
 * Module-boundary rules for the BBM Platform modular monolith (ADR-002):
 * a module = route + isolated lib; boundaries are machine-enforced, not
 * convention. Run: `pnpm boundaries` (CI job runs it on every PR).
 */
module.exports = {
  forbidden: [
    {
      name: 'okr-must-not-import-cms',
      comment:
        'ADR-002: the OKR module (src/lib/okr + src/modules/okr) must not import CMS internals — ' +
        'collections/globals/endpoints/hooks/fields/admin/seed/migrations or the Payload config.',
      severity: 'error',
      from: { path: '^src/(lib/okr|modules/okr)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'cms-must-not-import-okr-internals',
      comment:
        'ADR-002/ADR-003: the CMS side may not reach into OKR module internals ' +
        '(src/lib/okr, src/modules/okr). Only the (platform) route group renders the ' +
        'OKR views (the Zitadel-gated /p/okr surface) — it is deliberately absent from ' +
        'this from-set. app/(frontend) IS listed (ADR-003 consequence: the CMS frontend ' +
        'group must not import platform-module internals either).',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/okr|modules/okr)' },
    },
    {
      name: 'hours-must-not-import-cms',
      comment:
        'ADR-002 (spec 081 req.28): the hours module (src/lib/hours + src/modules/hours) must not ' +
        'import CMS internals — collections/globals/endpoints/hooks/fields/admin/seed/migrations ' +
        'or the Payload config. The module owns a JSON document on disk, not a Payload collection.',
      severity: 'error',
      from: { path: '^src/(lib/hours|modules/hours)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'hours-must-not-import-okr-internals',
      comment:
        'ADR-002 (spec 081 req.28): two modules of the same monolith stay independent — hours may ' +
        'not reach into OKR internals (and vice versa, see okr-must-not-import-hours-internals). ' +
        'Anything genuinely shared belongs in src/lib/platform.',
      severity: 'error',
      from: { path: '^src/(lib/hours|modules/hours)' },
      to: { path: '^src/(lib/okr|modules/okr)' },
    },
    {
      name: 'okr-must-not-import-hours-internals',
      comment: 'ADR-002 (spec 081 req.28): the mirror rule — OKR may not reach into hours.',
      severity: 'error',
      from: { path: '^src/(lib/okr|modules/okr)' },
      to: { path: '^src/(lib/hours|modules/hours)' },
    },
    {
      name: 'cms-must-not-import-hours-internals',
      comment:
        'ADR-002/ADR-003 (spec 081 req.28): the CMS side may not reach into hours module internals. ' +
        'Only the (platform) route group mounts the hours surface (the Zitadel-gated /p/hours) — it ' +
        'is deliberately absent from this from-set, exactly as in the OKR rule above.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/hours|modules/hours)' },
    },
    {
      name: 'finmodel-must-not-import-cms',
      comment:
        'ADR-002 (#192): the finmodel module (src/lib/finmodel + src/modules/finmodel) must not ' +
        'import CMS internals — collections/globals/endpoints/hooks/fields/admin/seed/migrations ' +
        'or the Payload config. The module owns no persisted data at all: its variables come from ' +
        'a committed snapshot of the bbm-kb master (src/lib/finmodel/snapshot, `pnpm ssot:pull`).',
      severity: 'error',
      from: { path: '^src/(lib/finmodel|modules/finmodel)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'finmodel-must-not-import-hours-internals',
      comment:
        'ADR-002 (#192): two modules of the same monolith stay independent. The duplication this ' +
        'forbids is deliberate and already present — src/lib/finmodel/format.ts carries its own ' +
        'copy of formatRub/formatPercent with that reason written above it. Anything genuinely ' +
        'shared belongs in src/lib/platform, not in a cross-module import.',
      severity: 'error',
      from: { path: '^src/(lib/finmodel|modules/finmodel)' },
      to: { path: '^src/(lib/hours|modules/hours)' },
    },
    {
      name: 'hours-must-not-import-finmodel-internals',
      comment: 'ADR-002 (#192): the mirror rule — hours may not reach into finmodel.',
      severity: 'error',
      from: { path: '^src/(lib/hours|modules/hours)' },
      to: { path: '^src/(lib/finmodel|modules/finmodel)' },
    },
    {
      name: 'finmodel-must-not-import-okr-internals',
      comment: 'ADR-002 (#192): the same independence towards OKR.',
      severity: 'error',
      from: { path: '^src/(lib/finmodel|modules/finmodel)' },
      to: { path: '^src/(lib/okr|modules/okr)' },
    },
    {
      name: 'okr-must-not-import-finmodel-internals',
      comment: 'ADR-002 (#192): the mirror rule — OKR may not reach into finmodel.',
      severity: 'error',
      from: { path: '^src/(lib/okr|modules/okr)' },
      to: { path: '^src/(lib/finmodel|modules/finmodel)' },
    },
    {
      name: 'cms-must-not-import-finmodel-internals',
      comment:
        'ADR-002/ADR-003 (#192): the CMS side may not reach into finmodel module internals. ' +
        'The from-set is the SAME as the hours and OKR mirrors above, but for a different ' +
        'reason, and the difference is the point: those two modules HAVE a surface, and their ' +
        'route group is the door left out of the from-set. This module has NO surface at all ' +
        'today. #192 expected a public one in app/(frontend); #193 built a gated one at ' +
        '/p/model/rules and the owner then dropped it (2026-08-24) — the normative document is ' +
        'rendered by the KB (kb.bbm.academy/finmodel), and what stays here is the snapshot, the ' +
        'calculations and the text-vs-code guard. So no route group is excused: every CMS-side ' +
        'entry point, app/(frontend) included, is closed out of this module. WHEN a surface ' +
        'appears, whoever builds it decides its route group and removes exactly that path from ' +
        'this from-set — deliberately, in that PR, not by inheriting a hole nobody chose.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/finmodel|modules/finmodel)' },
    },
    {
      name: 'path-map-must-not-import-cms',
      comment:
        'ADR-002 (#530): the path-map module (src/lib/path-map + src/modules/path-map) must not ' +
        'import CMS internals. It owns no persisted data: the map is one committed YAML file under ' +
        'content/path-map/, read per request.',
      severity: 'error',
      from: { path: '^src/(lib/path-map|modules/path-map)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'world-must-not-import-cms',
      comment:
        'ADR-002 (spec 633, #635): the game-world module (src/lib/world + src/modules/world) must ' +
        'not import CMS internals. Its meaning lives in world.yaml in the maps repo, its statuses ' +
        'in the platform DB.',
      severity: 'error',
      from: { path: '^src/(lib/world|modules/world)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'world-must-not-import-path-map-internals',
      comment:
        'ADR-002 §3 as applied by spec 633 «Prior decisions»: the world never imports path-map ' +
        'internals; the two share the platform private-repo reader, not each other.',
      severity: 'error',
      from: { path: '^src/(lib/world|modules/world)' },
      to: { path: '^src/(lib/path-map|modules/path-map)' },
    },
    {
      name: 'processes-must-not-import-cms',
      comment:
        'ADR-002 (#553): the processes module (src/lib/processes + src/modules/processes) must not ' +
        'import CMS internals. It owns no persisted data: a model is read per request from the repo ' +
        'that masters it (bbm-kb), the invented example from content/processes/example/.',
      severity: 'error',
      from: { path: '^src/(lib/processes|modules/processes)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\.config|^src/payload-types',
      },
    },
    {
      name: 'vote-must-not-import-cms',
      comment:
        'ADR-002 (#575): the vote module (src/lib/vote + src/modules/vote) must not import CMS ' +
        'internals. Its polls and ballots are platform data in `core` (ADR-004 §1).',
      severity: 'error',
      from: { path: '^src/(lib/vote|modules/vote)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'cms-must-not-import-vote-internals',
      comment:
        'ADR-002/ADR-003 (#575): the mirror. Only the (platform) route group mounts the vote ' +
        'surfaces (/p/vote, /p/admin/vote) — it is absent from this from-set, as in every rule above.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/vote|modules/vote)' },
    },
    {
      name: 'vote-must-import-member-only-via-api',
      comment:
        'The same shape as `hours-must-import-member-only-via-api` (#575): the vote module shows ' +
        "voters by name, and it reads the names through the member module's public API " +
        '(src/lib/member/index.ts) only — never its repository or tables.',
      severity: 'error',
      from: { path: '^src/(lib/vote|modules/vote)' },
      to: {
        path: '^src/lib/member/',
        pathNot: '^src/lib/member/index\\.ts$',
      },
    },
    {
      name: 'cms-must-not-import-path-map-internals',
      comment:
        'ADR-002/ADR-003 (#530): the CMS side may not reach into path-map internals. Only the ' +
        '(platform) route group mounts the surface (the Zitadel-gated /p/path) — it is deliberately ' +
        'absent from this from-set, exactly as in the OKR and hours rules above.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/path-map|modules/path-map)' },
    },
    {
      name: 'contractor-process-must-not-import-cms',
      comment:
        'ADR-002 (#545): the contractor-process module (src/lib/contractor-process + ' +
        'src/modules/contractor-process) must not import CMS internals. It owns no persisted data: ' +
        'the process is one JSON file read from the private path-maps repo (or the committed ' +
        'example under content/finance/), cached briefly in memory.',
      severity: 'error',
      from: { path: '^src/(lib/contractor-process|modules/contractor-process)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'cms-must-not-import-contractor-process-internals',
      comment:
        'ADR-002/ADR-003 (#545): the CMS side may not reach into contractor-process internals. ' +
        'Only the (platform) route group mounts the surface (the Zitadel-gated ' +
        '/p/finance/contractor-process) — it is deliberately absent from this from-set, exactly ' +
        'as in the path-map rules above.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/contractor-process|modules/contractor-process)' },
    },
    {
      name: 'finance-must-not-import-cms',
      comment:
        'ADR-002 §3 / spec 338 EARS-323 (#356): the finance module (src/lib/finance + ' +
        'src/modules/finance) must not import CMS internals. The ledger is platform data in the ' +
        '`platform` database (ADR-004 §1); Payload knows nothing about it and must stay that way, ' +
        'the same closure `cms-must-not-import-platform-db` states from the other side.',
      severity: 'error',
      from: { path: '^src/(lib/finance|modules/finance)' },
      to: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations)|^src/payload\\.config|^src/payload-types',
      },
    },
    {
      name: 'cms-must-not-import-finance-internals',
      comment:
        'ADR-002/ADR-003 (#356): the mirror. The finance surfaces are `/p/finance` and ' +
        '/p/admin/finance/* (spec 338 EARS-324/325, delivered by #357), i.e. the (platform) route ' +
        'group — which is why that group is the one left out of the from-set, exactly as in the ' +
        'hours and OKR mirrors. app/(frontend) IS closed out: BBM money has no public surface at ' +
        'all (EARS-325), and that is a product decision, not an oversight.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/(lib/finance|modules/finance)' },
    },
    {
      name: 'finance-must-not-import-hours-internals',
      comment:
        'ADR-002 §3 (#356): two modules of the same monolith stay independent. Finance will need ' +
        "hours data eventually — F2's accruals (spec 338, Out of scope) — and when it does it " +
        "asks through `@/lib/hours`'s public API and gets its own reviewed rule pair, the way " +
        'hours got one for member. It does not inherit the access by importing an internal.',
      severity: 'error',
      from: { path: '^src/(lib/finance|modules/finance)' },
      to: { path: '^src/(lib/hours|modules/hours)' },
    },
    {
      name: 'hours-must-not-import-finance-internals',
      comment: 'ADR-002 §3 (#356): the mirror rule — hours may not reach into finance.',
      severity: 'error',
      from: { path: '^src/(lib/hours|modules/hours)' },
      to: { path: '^src/(lib/finance|modules/finance)' },
    },
    {
      name: 'finance-must-not-import-okr-internals',
      comment: 'ADR-002 §3 (#356): the same independence towards OKR.',
      severity: 'error',
      from: { path: '^src/(lib/finance|modules/finance)' },
      to: { path: '^src/(lib/okr|modules/okr)' },
    },
    {
      name: 'okr-must-not-import-finance-internals',
      comment: 'ADR-002 §3 (#356): the mirror rule — OKR may not reach into finance.',
      severity: 'error',
      from: { path: '^src/(lib/okr|modules/okr)' },
      to: { path: '^src/(lib/finance|modules/finance)' },
    },
    {
      name: 'finance-must-not-import-finmodel-internals',
      comment:
        'ADR-002 §3 / ADR-005 §2 (#356): the finmodel snapshot is the PLAN (a committed snapshot ' +
        'of the bbm-kb master), the finance ledger is the FACT. Two things that look adjacent and ' +
        'must not be wired together: a plan variable leaking into a recorded amount would make ' +
        'the ledger restate itself whenever `pnpm ssot:pull` runs, which is the opposite of ' +
        'EARS-319. Comparing plan against fact is a report (F3), computed from both, owned by ' +
        'neither.',
      severity: 'error',
      from: { path: '^src/(lib/finance|modules/finance)' },
      to: { path: '^src/(lib/finmodel|modules/finmodel)' },
    },
    {
      name: 'finmodel-must-not-import-finance-internals',
      comment: 'ADR-002 §3 (#356): the mirror rule — finmodel may not reach into finance.',
      severity: 'error',
      from: { path: '^src/(lib/finmodel|modules/finmodel)' },
      to: { path: '^src/(lib/finance|modules/finance)' },
    },
    {
      name: 'finance-must-import-member-only-via-api',
      comment:
        'spec 338 EARS-322 (#356), the same shape as the hours rule below. The finance ledger ' +
        'names a person on a posting (`finance_posting.member_id`), and that link is an SQL ' +
        'foreign key written in migration 0008 — so the module imports nothing from ' +
        '`src/lib/member` TODAY. The rule is written anyway, and now rather than with F2: ' +
        '`module-must-not-import-foreign-tables` guards the TABLE directory ' +
        '(src/lib/platform/db/schema/member/), so without this one an import of ' +
        '`@/lib/member/repository` would keep every boundary green while pinning finance to the ' +
        "member module's internal shape. The exception is the barrel file itself, which is what " +
        '`@/lib/member` resolves to — so when F2 does need people data, the door it walks through ' +
        'is already the only one open.',
      severity: 'error',
      from: { path: '^src/(lib/finance|modules/finance)' },
      to: {
        path: '^src/lib/member/',
        pathNot: '^src/lib/member/index\\.ts$',
      },
    },
    {
      name: 'member-must-not-import-finance',
      comment:
        'spec 338 EARS-323 (#356), the mirror: the shared people registry has no business with ' +
        'the ledger in either direction. `member` is imported BY modules, it does not reach into ' +
        'them — and a registry that knew about money would make «delete this person» a finance ' +
        'question, which is exactly what the ON DELETE RESTRICT foreign key answers instead.',
      severity: 'error',
      from: { path: '^src/lib/member/' },
      to: { path: '^src/(lib/finance|modules/finance)' },
    },
    {
      name: 'hours-must-import-member-only-via-api',
      comment:
        'spec 124 EARS-8: the hours module reaches `member` data ONLY through the member module ' +
        'public API (src/lib/member/index.ts) — never through member internals. ADR-004 §6 alone ' +
        'is not enough here: `module-must-not-import-foreign-tables` guards the TABLE files ' +
        '(src/lib/platform/db/schema/member/), so without this rule an import of ' +
        '`@/lib/member/repository` would keep every boundary green while pinning hours to the ' +
        'member module internal shape. The exception is the barrel file itself, which is exactly ' +
        'what `@/lib/member` resolves to.',
      severity: 'error',
      from: { path: '^src/(lib/hours|modules/hours)' },
      to: {
        path: '^src/lib/member/',
        pathNot: '^src/lib/member/index\\.ts$',
      },
    },
    {
      name: 'cms-and-okr-must-not-import-member',
      comment:
        'spec 124 EARS-8, the mirror half: the CMS side and the OKR module have no business with ' +
        'the member registry AT ALL — not its internals and not its API. Same shape as ' +
        '`cms-must-not-import-hours-internals` / `okr-must-not-import-hours-internals`: a module ' +
        'that needs people data gets its own reviewed rule (hours has one above), rather than ' +
        'inheriting access because the barrel happens to be importable. The (platform) route ' +
        'group is deliberately absent from the from-set, as in every rule above.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\)|lib/okr|modules/okr)|^src/payload\\.config',
      },
      to: { path: '^src/lib/member' },
    },
    {
      name: 'cms-must-not-import-platform-db',
      comment:
        'ADR-002/ADR-003 (#125): the CMS side may not open the PLATFORM database. Payload owns ' +
        'the `cms` database through its own adapter; src/lib/platform/db is the only door to the ' +
        'separate `platform` database and its `core` schema (spec 2026-08-04 §4). Same from-set ' +
        'as the two rules above — the (platform) route group is deliberately absent, since that ' +
        'is where the platform surfaces legitimately live.',
      severity: 'error',
      from: {
        path: '^src/(collections|globals|endpoints|hooks|fields|admin|seed|migrations|app/\\(payload\\)|app/\\(frontend\\))|^src/payload\\.config',
      },
      to: { path: '^src/lib/platform/db' },
    },
    {
      name: 'module-must-not-import-foreign-tables',
      comment:
        'ADR-002 (#125, spec 2026-08-04 §4): «модуль не импортирует внутренности чужого модуля и ' +
        'не трогает чужие таблицы напрямую». A module owns the tables under the schema directory ' +
        'that BEARS ITS NAME (src/lib/platform/db/schema/<module>/) and reaches every other ' +
        "module's data through that module's API, never through its tables. Expressed as a group " +
        'match rather than as one pair of rules per module — unlike the okr/hours pairs above, ' +
        'this rule has to hold for modules that do not exist yet (member, hours tables land with ' +
        'their product cycles, #124). src/lib/platform/ is excluded from the from-set so the ' +
        'schema files may reference each other and the shared schema/core.ts handle (which sits ' +
        'flat, outside any module directory, and is therefore not matched by the to-set at all). ' +
        'The `$1` in the to-set is dependency-cruiser group matching — it carries the module name ' +
        'captured in `from.path` into the exception. NUMBERED, not named: the implementation ' +
        '(src/utl/regex-util.mjs, replaceGroupPlaceholders) substitutes `$1`, `$2`, … only, so a ' +
        '`$<module>` placeholder would never be replaced and the rule would fire on every module ' +
        'touching its OWN tables.',
      severity: 'error',
      from: {
        path: '^src/(?:lib|modules)/([^/]+)/',
        pathNot: '^src/lib/platform/',
      },
      to: {
        path: '^src/lib/platform/db/schema/[^/]+/',
        pathNot: '^src/lib/platform/db/schema/$1/',
      },
    },
    {
      name: 'route-layer-must-not-import-tables',
      comment:
        'ADR-002/ADR-004 §6 (#125): the route layer never holds a table handle. ' +
        '`module-must-not-import-foreign-tables` keys on ^src/(lib|modules)/<module>/ and ' +
        '`cms-must-not-import-platform-db` deliberately omits the (platform) route group, so ' +
        "without this rule a page under src/app/(platform)/ could import ANY module's tables " +
        'directly and both other rules would stay green — the invariant would be stated but not ' +
        "enforced. A route renders; it asks a module for data through the module's API, and the " +
        'module talks to its own tables. Hence no per-module exception here: unlike the rule ' +
        'above, there is no module name a route legitimately owns.',
      severity: 'error',
      from: { path: '^src/app/' },
      to: { path: '^src/lib/platform/db/schema/[^/]+/' },
    },
    {
      name: 'ui-kit-must-not-import-src',
      comment:
        'Spec 311 EARS-458 / consolidation §10: «любой модуль может импортировать `src/ui`; ' +
        '`src/ui` не импортирует ни один модуль». The half that needs a rule is the second one — ' +
        'the first is the ABSENCE of a rule, and the fixture `module-imports-ui` pins that it ' +
        'stays absent. Written wider than the word "module" on purpose: a kit that may not ' +
        'import src/lib/hours but MAY import src/app, src/collections or src/lib/platform/db is ' +
        'not context-free, it has just leaked through a door nobody named. So the to-set is ALL ' +
        'of src/ with src/ui/ excepted — the kit is composed of its own files and of nothing ' +
        'else. That is what makes it reusable by every module at once: it has no opinion about ' +
        'the session, the registry or the database, because it cannot reach any of them. ' +
        'Note the asymmetry with every rule above: those wall two peers off from each other and ' +
        'each names a route group it deliberately leaves out. This one has no exception at all — ' +
        'there is no caller src/ui is allowed to know about.',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: '^src/', pathNot: '^src/ui/' },
    },
    {
      name: 'private-repo-reader-must-not-import-src',
      comment:
        'Spec 633 slice 1 (#634): src/lib/platform/private-repo is the shared, read-only reader ' +
        'of the private maps repo that the path map, the contractor process and the world sit ' +
        'ON TOP of. A platform primitive that imported one of its readers (or the CMS side) ' +
        'would close a cycle the moment those readers move onto it, and would stop being shared ' +
        'by becoming one consumer wearing a platform name. So, like the UI kit, it is composed ' +
        'of its own files and of nothing else in src/.',
      severity: 'error',
      from: { path: '^src/lib/platform/private-repo/' },
      to: { path: '^src/', pathNot: '^src/lib/platform/private-repo/' },
    },
    {
      name: 'module-must-not-import-workspace-registry',
      comment:
        'Spec 311 EARS-456 / D-3: a module declares its own workspace entry against ' +
        '`src/lib/workspace/contract` (types), and must not be able to read ' +
        '`src/lib/workspace/registry` (the composition root). Two reasons, and the second is ' +
        'the load-bearing one: the registry imports every module, so a module importing it ' +
        'back closes an import cycle — and a module that can read the registry can read its ' +
        'NEIGHBOURS, which is exactly the coupling ADR-002 §3 forbids and the reason the ' +
        'contract and the root are two files at all. The to-set names the barrel as well as ' +
        'registry.ts: `src/lib/workspace/index.ts` re-exports the root, so without it the rule ' +
        'would be one import specifier away from meaning nothing. The ALLOWED half — a module ' +
        'importing the contract — is the ABSENCE of a rule, pinned by the fixture ' +
        '`module-imports-workspace-contract`.',
      severity: 'error',
      from: { path: '^src/(lib|modules)/', pathNot: '^src/lib/workspace/' },
      to: { path: '^src/lib/workspace/(registry|index)' },
    },
    {
      name: 'workspace-registry-is-not-importable-outside-the-frame',
      comment:
        'Spec 311 EARS-457: only `src/lib/workspace` itself and the `(platform)` route group ' +
        'may import the composition root. The frame renders it — the launcher, the top bar and ' +
        'the cabinet shell — and nothing else has a reason to know what this workspace ' +
        'contains. Deliberately OVERLAPS the module rule above rather than partitioning with ' +
        'it: EARS-456 and EARS-457 are two clauses with two tests, and a module reaching for ' +
        'the registry should trip both, the same way a rule that lost half its from-set should ' +
        'still leave the dependency reported. The Payload side, `src/auth.ts`, ' +
        '`src/middleware.ts` and the (payload) route group are the callers this one catches ' +
        'alone.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^(src/lib/workspace/|src/app/\\(platform\\)/)' },
      to: { path: '^src/lib/workspace/(registry|index)' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    exclude: { path: '\\.(css|scss)$' },
  },
}
