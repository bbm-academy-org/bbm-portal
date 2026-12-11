import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

// `overwriteWorkStatuses` (src/lib/world/status-store.ts) skips the member write
// path's equal-status / expected-version decision. It is exported from the public
// `@/lib/world` barrel only because `pnpm boundaries` routes tools through it, and
// its one sanctioned caller is the acceptance-stand seed (#644). This pins that:
// no portal route, component, service or other tool may reach for it.
const ALLOWED = new Set([
  'src/lib/world/status-store.ts', // the definition
  'src/lib/world/index.ts', // the barrel re-export
  'tools/platform/world-acceptance-seed.ts', // the one caller
])
const SCANNED_ROOTS = ['src', 'tools']
const SOURCE = /\.(c|m)?[jt]sx?$/

function sourceFiles(root: string): string[] {
  return readdirSync(join(process.cwd(), root), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && SOURCE.test(entry.name))
    .map((entry) =>
      relative(process.cwd(), join(entry.parentPath, entry.name)).split(sep).join('/'),
    )
}

describe('world overwrite door', () => {
  it('is referenced in src/ and tools/ only by the store, the barrel and the stand seed', () => {
    const users = SCANNED_ROOTS.flatMap(sourceFiles).filter((file) =>
      readFileSync(join(process.cwd(), file), 'utf8').includes('overwriteWorkStatuses'),
    )
    expect(users.filter((file) => !ALLOWED.has(file))).toEqual([])
    expect(users).toContain('tools/platform/world-acceptance-seed.ts')
  }, 30_000) // a cold walk of ~800 files on a busy Windows box can pass the 5 s default
})

// `seedWorkStatuses` (same file) writes statuses with their own change times as
// a service member, outside the member write path; its one sanctioned caller is
// the one-time initial status seed of a team world (#732).
const SEED_ALLOWED = new Set([
  'src/lib/world/status-store.ts', // the definition
  'src/lib/world/index.ts', // the barrel re-export
  'tools/platform/world-status-seed.ts', // the one caller
])

describe('world initial status seed door', () => {
  it('is referenced in src/ and tools/ only by the store, the barrel and the initial seed', () => {
    const users = SCANNED_ROOTS.flatMap(sourceFiles).filter((file) =>
      readFileSync(join(process.cwd(), file), 'utf8').includes('seedWorkStatuses'),
    )
    expect(users.filter((file) => !SEED_ALLOWED.has(file))).toEqual([])
    expect(users).toContain('tools/platform/world-status-seed.ts')
  }, 30_000)
})
