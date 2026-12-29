import {
  describeRepoOrigin,
  PRIVATE_REPO_DEFAULT_REPO,
  PrivateRepoError,
  privateRepoReaderFromEnv,
  type PrivateRepoEnv,
  type PrivateRepoFailure,
  type PrivateRepoFile,
} from '@/lib/platform/private-repo'

import { parseWorld } from './parse'
import type { WorldLayout } from './placement'
import type { World } from './schema'

/**
 * Loading the world for `/p/world` (spec 633 §B, #638).
 *
 * The file is read through the shared read-only private-repo reader (#634):
 * the maps repo `PATH_MAPS_REPO` (branch `PATH_MAPS_BRANCH`, token
 * `PATH_MAPS_GITHUB_TOKEN`), file `WORLD_FILE` (default `worlds/bbm.yaml`);
 * without a token, the public example `content/world/example.yaml` (EARS-812),
 * traced into the standalone build for `/p/world` in `next.config.ts`.
 *
 * `WORLD_SOURCE=stand-fixture` puts the committed stand world in the example's
 * place, as a REAL world with statuses: the cloud stand has no token (#812). It
 * is a development switch — no effect in production or beside a token, and the
 * fixture is deliberately absent from the standalone build.
 *
 * Beside the reader's raw cache this module keeps the LAST PARSED-VALID world
 * per file, in memory: an invalid commit then does not blank the page — the
 * last valid world is returned with the newest file's located errors
 * (EARS-813/814). It is a regenerable view, never a master; after a restart on
 * an invalid file there is none, and the result carries the Russian error
 * naming the repository and the file instead (EARS-815). Never throws.
 */

export const WORLD_FILE_DEFAULT = 'worlds/bbm.yaml'
export const WORLD_EXAMPLE_FILE = 'content/world/example.yaml'
/** The invented stand world of `WORLD_SOURCE=stand-fixture`; also its label, and so the key of its statuses. */
export const WORLD_STAND_FIXTURE_FILE = 'tests/fixtures/world/stand-acceptance.yaml'

export type WorldLoadFailure =
  { kind: 'parse' } | { kind: 'read'; reason: PrivateRepoFailure | 'unknown' }

export interface WorldLoad {
  /** The world to draw: the newest valid one, or the last valid one (EARS-813); null → nothing to draw. */
  world: World | null
  layout: WorldLayout | null
  /** True when `world` is the last valid world kept over an invalid newest file. */
  keptLastValid: boolean
  /** Built from the public example (EARS-809/812). */
  example: boolean
  /** Why the newest file was not used; absent when it was. */
  failure?: WorldLoadFailure
  /** The newest file's located errors (EARS-814), or the read error. Empty when fine. */
  errors: string[]
  /** The member-facing summary when the newest file was not used; names the repository and the file (EARS-815). */
  message?: string
  /** Where the file comes from: `repo@branch · path`, or the path of the committed file. */
  file: string
  /** Blob sha of the text the shown world was parsed from (GitHub only). */
  sha: string | null
  /** The reader served its last good copy because GitHub failed (EARS-816). */
  stale: boolean
  /** When the shown text was last confirmed current (ISO). */
  asOf: string
}

export interface GetWorldOptions {
  env?: PrivateRepoEnv
  fetch?: (input: string, init?: RequestInit) => Promise<Response>
  /** App root for the committed files: the public example and the stand fixture. */
  root?: string
  now?: Date
  /** «Перечитать мир»: skip the reader's TTL (its 10 s floor applies). */
  bypass?: boolean
}

interface LastValid {
  world: World
  layout: WorldLayout
  sha: string | null
  asOf: string
}

const globalStore = globalThis as typeof globalThis & {
  __worldLastValid?: Map<string, LastValid>
}
const lastValid: Map<string, LastValid> = (globalStore.__worldLastValid ??= new Map())

/** Forget every kept world — tests, and nothing else. */
export function resetLastValidWorlds(): void {
  lastValid.clear()
}

/**
 * Whether the committed stand world is asked for, outside production. The build
 * inlines `process.env.NODE_ENV`, so a production build stays locked whatever
 * environment it is started with.
 */
function standFixtureOn(env: PrivateRepoEnv): boolean {
  const production = [env.NODE_ENV, process.env.NODE_ENV].includes('production')
  return !production && env.WORLD_SOURCE?.trim() === 'stand-fixture'
}

/** The file the reader is asked for, and the label errors name. */
export function worldFileFromEnv(env: PrivateRepoEnv): {
  file: PrivateRepoFile
  label: string
  example: boolean
} {
  const path = env.WORLD_FILE?.trim() || WORLD_FILE_DEFAULT
  const file = { path, example: WORLD_EXAMPLE_FILE }
  if (!env.PATH_MAPS_GITHUB_TOKEN?.trim()) {
    if (standFixtureOn(env)) {
      // Without a token the reader reads the committed file it is given.
      return {
        file: { path, example: WORLD_STAND_FIXTURE_FILE },
        label: WORLD_STAND_FIXTURE_FILE,
        example: false,
      }
    }
    return { file, label: WORLD_EXAMPLE_FILE, example: true }
  }
  const repo = env.PATH_MAPS_REPO?.trim() || PRIVATE_REPO_DEFAULT_REPO
  const branch = env.PATH_MAPS_BRANCH?.trim() || undefined
  return {
    file,
    label: describeRepoOrigin({ kind: 'github', repo, path, ...(branch ? { branch } : {}) }),
    example: false,
  }
}

export async function getWorld(options: GetWorldOptions = {}): Promise<WorldLoad> {
  const env = options.env ?? process.env
  const now = options.now ?? new Date()
  const { file, label, example } = worldFileFromEnv(env)
  const reader = privateRepoReaderFromEnv(env, { fetch: options.fetch, root: options.root })
  const kept = lastValid.get(label)

  let read
  try {
    read = await reader.read(file, { now, ...(options.bypass ? { bypass: true } : {}) })
  } catch (error) {
    const reason = error instanceof PrivateRepoError ? error.reason : 'unknown'
    const detail = error instanceof PrivateRepoError ? error.message : 'ошибка чтения'
    console.error(`[world] cannot read the world from ${label}:`, error)
    return {
      ...(kept
        ? {
            world: kept.world,
            layout: kept.layout,
            keptLastValid: true,
            sha: kept.sha,
            asOf: kept.asOf,
          }
        : { world: null, layout: null, keptLastValid: false, sha: null, asOf: now.toISOString() }),
      example,
      failure: { kind: 'read', reason },
      errors: [detail],
      message: `Мир не прочитан: ${label} — ${detail}`,
      file: label,
      stale: kept !== undefined,
    }
  }

  const parsed = parseWorld(read.doc.content)
  if (parsed.ok) {
    lastValid.set(label, {
      world: parsed.world,
      layout: parsed.layout,
      sha: read.doc.sha,
      asOf: read.asOf,
    })
    return {
      world: parsed.world,
      layout: parsed.layout,
      keptLastValid: false,
      example,
      errors: [],
      file: label,
      sha: read.doc.sha,
      stale: read.stale,
      asOf: read.asOf,
    }
  }

  if (kept) {
    return {
      world: kept.world,
      layout: kept.layout,
      keptLastValid: true,
      example,
      failure: { kind: 'parse' },
      errors: parsed.errors,
      message: `Новая версия мира в ${label} содержит ошибки — показан последний корректный мир`,
      file: label,
      sha: kept.sha,
      stale: read.stale,
      asOf: kept.asOf,
    }
  }
  return {
    world: null,
    layout: null,
    keptLastValid: false,
    example,
    failure: { kind: 'parse' },
    errors: parsed.errors,
    message: `Нет корректного мира для показа: файл ${label} содержит ошибки`,
    file: label,
    sha: read.doc.sha,
    stale: read.stale,
    asOf: read.asOf,
  }
}
