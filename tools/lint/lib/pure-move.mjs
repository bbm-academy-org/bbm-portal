// bbm-portal — «is this rename a PURE MOVE?» (#661), the one rule the UI-diff
// definition (`renderFiles` in `stage-b-lint.mjs`) applies before it counts a
// touched view file as a UI diff. `stage-b`, `ux-record` and `design-fidelity`
// all read that definition, so the three gates agree on what a move is.
//
// WHY. PR #660 `git mv`-ed every `/p/*` page into the URL-less route group
// `p/(workspace)/` — URLs unchanged, only import paths and comments edited — and
// `design-fidelity` BLOCKed it with one `wireframe` finding per moved file,
// demanding an owner design GO for a refactor nobody can see.
//
// THE RULE — narrow on purpose, because every entry it excuses leaves a BLOCK
// gate. A file is a pure move only when ALL of these hold:
//   1. the listing says `renamed` and names the source (`previousPath`), and the
//      extension is unchanged;
//   2. a Next.js route-convention file (page / layout / template / default /
//      error / not-found / loading / global-error) keeps its URL: only `(group)`
//      segments may differ — a page moved to another URL is a visible change;
//   3. its content is unchanged (0 additions, 0 deletions — an R100 rename), OR
//      the patch is present and EVERY changed line is one of:
//        • a blank line;
//        • a comment: `// …` (TSX only), a `/* … */` / `{/* … */}` line, or a
//          line INSIDE a block comment — established from the hunk itself
//          (an opener above it, or a hunk that starts mid-comment), so JSX text
//          or a CSS `* {` selector that merely starts with `*` is not one;
//        • an `import` / `export … from` line (TSX only) whose bindings are
//          byte-identical to a removed/added partner and whose specifier
//          resolves to the SAME module — relative specifiers resolved against
//          the old and the new location, `@/` against `src/`, and a target the
//          same PR renamed followed to its new path. Swapping what is imported,
//          or retargeting it at another module, is a code change.
//   An edited rename whose patch the API did not return (large diffs) is NOT a
//   pure move: the gate fails closed on what it cannot read.
//
// Nothing here imports `lib/guard.mjs`: this module is plumbing, not a guard
// (`guard-test-coverage` keys «is a guard» off that import, canon §8). Its cases
// live in `guard-tests/stage-b-lint.spec.ts`, next to `renderFiles`.

import { posix } from 'node:path'

/** A Next.js route-convention file: the ones whose LOCATION is the URL. */
const ROUTE_CONVENTION_RE =
  /^src\/app\/(?:.*\/)?(page|layout|template|default|error|global-error|not-found|loading)\.tsx$/

/** `import … from '…'` / `export … from '…'` on one line. */
const FROM_LINE_RE = /^((?:import|export)\b.*?)\bfrom\s*(['"])([^'"]+)\2\s*;?$/
/** The closing line of a multi-line import: `} from '…'`. */
const CLOSE_FROM_RE = /^(\}.*?)\bfrom\s*(['"])([^'"]+)\2\s*;?$/
/** A side-effect import: `import '…'`. */
const SIDE_EFFECT_RE = /^(import)\s*(['"])([^'"]+)\2\s*;?$/

const toPosix = (p) => String(p ?? '').replace(/\\/g, '/')
const extOf = (p) => /\.[^./]+$/.exec(p)?.[0] ?? ''

/** A module target with its script extension and a trailing `/index` dropped. */
function moduleKey(path) {
  return toPosix(path)
    .replace(/\.(?:tsx?|jsx?|mjs|cjs)$/, '')
    .replace(/\/index$/, '')
}

/** The URL a route-convention file serves: its directory minus `(group)` segments. */
function routeUrl(path) {
  return posix
    .dirname(toPosix(path))
    .split('/')
    .filter((seg) => !/^\(.*\)$/.test(seg))
    .join('/')
}

/** Resolve an import specifier written in `fromFile` to a repo-relative module key. */
function resolveSpecifier(spec, fromFile) {
  if (spec.startsWith('@/')) return moduleKey(`src/${spec.slice(2)}`)
  if (spec.startsWith('.'))
    return moduleKey(posix.normalize(posix.join(posix.dirname(fromFile), spec)))
  return `pkg:${spec}` // a bare package specifier is compared verbatim
}

/** `{binding, spec}` of an import / export-from line, or null. */
function parseImportLine(trimmed) {
  const m =
    FROM_LINE_RE.exec(trimmed) ?? CLOSE_FROM_RE.exec(trimmed) ?? SIDE_EFFECT_RE.exec(trimmed)
  return m ? { binding: m[1].replace(/\s+/g, ' ').trim(), spec: m[3] } : null
}

/**
 * Split a unified diff into hunks of `{kind: ' '|'-'|'+', text}` lines, each
 * hunk with its old/new start lines.
 */
function parseHunks(patch) {
  const hunks = []
  let current = null
  for (const raw of String(patch ?? '').split(/\r?\n/)) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
    if (header) {
      current = { oldStart: Number(header[1]), newStart: Number(header[2]), lines: [] }
      hunks.push(current)
      continue
    }
    if (!current || raw.startsWith('\\')) continue
    const kind = raw[0]
    if (kind === ' ' || kind === '-' || kind === '+')
      current.lines.push({ kind, text: raw.slice(1) })
    else if (raw === '') current.lines.push({ kind: ' ', text: '' })
  }
  return hunks
}

// A line that continues a block comment: a lone star, a star + text, the closer.
const CONTINUATION_RE = /^\*(?:\s|\/|$)/

/**
 * For ONE side of a hunk (old = context+removed, new = context+added), mark
 * which lines are entirely comment. Block-comment state is tracked from the
 * hunk's first line; a hunk that does not start at line 1 and OPENS on a
 * continuation line is taken to start inside a comment (the opener sits above
 * the hunk). Anything else starts outside one.
 */
function commentMask(lines, startsAtTop, allowLineComments) {
  const firstNonBlank = lines.find((l) => l.text.trim() !== '')
  let inBlock =
    !startsAtTop && firstNonBlank !== undefined && CONTINUATION_RE.test(firstNonBlank.text.trim())
  return lines.map(({ text }) => {
    const t = text.trim()
    if (t === '') return true
    if (inBlock) {
      const close = t.indexOf('*/')
      if (close === -1) return true
      inBlock = false
      return t.slice(close + 2).trim() === ''
    }
    if (allowLineComments && t.startsWith('//')) return true
    if (/^\{\/\*.*\*\/\}$/.test(t)) return true
    if (t.startsWith('/*')) {
      const close = t.indexOf('*/', 2)
      if (close === -1) {
        inBlock = true
        return true
      }
      return t.slice(close + 2).trim() === ''
    }
    return false
  })
}

/**
 * Is this listing entry a pure move? `renames` maps the module key of every
 * rename SOURCE in the PR to the module key of its destination.
 *
 * @param {{path?: string, previousPath?: string, status?: string,
 *          additions?: number, deletions?: number, patch?: string}} file
 * @param {Map<string, string>} [renames]
 */
export function isPureMove(file, renames = new Map()) {
  if (!file || typeof file !== 'object' || file.status !== 'renamed') return false
  const path = toPosix(file.path)
  const prev = toPosix(file.previousPath)
  if (!path || !prev || extOf(path) !== extOf(prev)) return false
  if (ROUTE_CONVENTION_RE.test(path) || ROUTE_CONVENTION_RE.test(prev)) {
    if (routeUrl(path) !== routeUrl(prev)) return false
  }
  if (file.additions === 0 && file.deletions === 0) return true
  if (!file.patch) return false

  const isTsx = extOf(path) === '.tsx'
  const removedImports = []
  const addedImports = []
  for (const hunk of parseHunks(file.patch)) {
    for (const side of ['-', '+']) {
      const lines = hunk.lines.filter((l) => l.kind === ' ' || l.kind === side)
      const startsAtTop = (side === '-' ? hunk.oldStart : hunk.newStart) <= 1
      const mask = commentMask(lines, startsAtTop, isTsx)
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].kind !== side || mask[i]) continue
        const parsed = isTsx ? parseImportLine(lines[i].text.trim()) : null
        if (!parsed) return false
        if (side === '-') {
          const target = resolveSpecifier(parsed.spec, prev)
          removedImports.push(`${parsed.binding}\u0000${renames.get(target) ?? target}`)
        } else {
          addedImports.push(`${parsed.binding}\u0000${resolveSpecifier(parsed.spec, path)}`)
        }
      }
    }
  }
  if (removedImports.length !== addedImports.length) return false
  const a = [...removedImports].sort()
  const b = [...addedImports].sort()
  return a.every((v, i) => v === b[i])
}

/** The rename map of a whole listing: source module key → destination module key. */
export function renameMap(files) {
  const map = new Map()
  for (const f of files ?? []) {
    if (f && typeof f === 'object' && f.status === 'renamed' && f.previousPath && f.path)
      map.set(moduleKey(f.previousPath), moduleKey(f.path))
  }
  return map
}
