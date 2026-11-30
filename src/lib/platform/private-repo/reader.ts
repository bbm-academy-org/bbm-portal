import {
  describeRepoOrigin,
  fetchRepoFile,
  fileProblem,
  PRIVATE_REPO_DEFAULT_REPO,
  PrivateRepoError,
  readExample,
  repoProblem,
  type FetchLike,
  type GithubRepoOrigin,
  type PrivateRepoDocument,
  type PrivateRepoFile,
} from './source'

/**
 * The shared, read-only reader of the private maps repo (#634, spec 633
 * slice 1). It replaces the path map's single global cache slot for new
 * readers: three readers of one repo (path map, contractor process, world)
 * would evict each other from one slot, so here every file has its OWN entry,
 * keyed by repo@branch·path.
 *
 * Per entry: a ≈60 s TTL; one in-flight request shared by parallel reads; a
 * conditional request with the stored ETag after the TTL (a 304 does not count
 * against an authenticated quota, as in `src/lib/processes/source.ts`); on a
 * failed refresh the last good copy served with `stale: true`; a failure with
 * nothing cached remembered and rethrown until the TTL runs out. A `bypass`
 * read skips the TTL at most once per `BYPASS_FLOOR_MS` per file; a bypass
 * inside that window is an ordinary read — the current copy, no error.
 *
 * Access is the path map's (spec 633 §Platform primitives): the token
 * `PATH_MAPS_GITHUB_TOKEN`, the repo `PATH_MAPS_REPO`, the branch
 * `PATH_MAPS_BRANCH` — one maps repo, shared on purpose. Without a token the
 * caller's public example is read per request. The cache is a regenerable view
 * of the repo, never a master, and it lives on `globalThis` so dev HMR keeps it.
 */

export const PRIVATE_REPO_CACHE_TTL_MS = 60_000
export const BYPASS_FLOOR_MS = 10_000

export interface PrivateRepoRead {
  doc: PrivateRepoDocument
  /** When `doc` was last confirmed current by the source (ISO). */
  asOf: string
  /** True when the last refresh failed and `doc` is the last good copy (EARS-816). */
  stale: boolean
  /** Why the copy is stale — the error of the last failed refresh. Absent when fresh. */
  error?: unknown
}

export interface ReadOptions {
  /** Skip the TTL («Перечитать»), at most once per `BYPASS_FLOOR_MS` per file. */
  bypass?: boolean
  now?: Date
}

/** Read-only by type: there is no write operation, whatever the token could do. */
export interface PrivateRepoReader {
  /**
   * Throws `PrivateRepoError` (its `message` is shown to the member, the
   * `cause` goes to the logs) only when there is no copy to fall back to.
   */
  read(file: PrivateRepoFile, options?: ReadOptions): Promise<PrivateRepoRead>
}

/** `process.env`-shaped; the keys read are `PATH_MAPS_GITHUB_TOKEN|REPO|BRANCH`. */
export type PrivateRepoEnv = Readonly<Record<string, string | undefined>>

interface Entry {
  doc: PrivateRepoDocument | null
  etag: string | null
  /** When `doc` was last confirmed (200 or 304). */
  readAt: number
  /** When the last attempt (success or failure) happened — the TTL clock; null before the first. */
  checkedAt: number | null
  /** The last refresh's error; cleared by a successful read. */
  error: unknown
  inflight: Promise<void> | null
  /** When the last honoured bypass started — the floor's clock. */
  lastBypassAt: number | null
}

const globalCache = globalThis as typeof globalThis & {
  __privateRepoCache?: Map<string, Entry>
}
const entries: Map<string, Entry> = (globalCache.__privateRepoCache ??= new Map())

function keyOf(origin: GithubRepoOrigin): string {
  return `${origin.repo}@${origin.branch ?? ''}·${origin.path}`
}

function snapshot(entry: Entry & { doc: PrivateRepoDocument }): PrivateRepoRead {
  const stale = entry.error !== undefined
  return {
    doc: entry.doc,
    asOf: new Date(entry.readAt).toISOString(),
    stale,
    ...(stale ? { error: entry.error } : {}),
  }
}

function hasDoc(entry: Entry): entry is Entry & { doc: PrivateRepoDocument } {
  return entry.doc !== null
}

async function readThroughCache(
  token: string,
  origin: GithubRepoOrigin,
  options: ReadOptions,
  fetchImpl: FetchLike,
): Promise<PrivateRepoRead> {
  const key = keyOf(origin)
  let entry = entries.get(key)
  if (!entry) {
    entry = {
      doc: null,
      etag: null,
      readAt: 0,
      checkedAt: null,
      error: undefined,
      inflight: null,
      lastBypassAt: null,
    }
    entries.set(key, entry)
  }
  const current = entry
  const t = (options.now ?? new Date()).getTime()

  const bypass =
    options.bypass === true &&
    (current.lastBypassAt === null || t - current.lastBypassAt >= BYPASS_FLOOR_MS)
  if (bypass) current.lastBypassAt = t

  if (!current.inflight) {
    const fresh = current.checkedAt !== null && t - current.checkedAt < PRIVATE_REPO_CACHE_TTL_MS
    if (fresh && !bypass) {
      if (hasDoc(current)) return snapshot(current)
      if (current.error !== undefined) throw current.error
    }
    // An ETag is sent only with a copy to fall back on: a 304 must have something to confirm.
    const etag = current.doc ? current.etag : null
    current.inflight = fetchRepoFile({ token, origin }, etag, fetchImpl)
      .then(
        (result) => {
          if (result.status === 'modified') {
            current.doc = result.doc
            current.etag = result.etag
          } else if (!current.doc) {
            throw new PrivateRepoError(
              `GitHub ответил 304 без сохранённой копии ${describeRepoOrigin(origin)}`,
              'bad-response',
              304,
            )
          }
          current.readAt = t
          current.checkedAt = t
          current.error = undefined
        },
        (error: unknown) => {
          current.checkedAt = t
          current.error = error
          throw error
        },
      )
      .finally(() => {
        current.inflight = null
      })
  }

  try {
    await current.inflight
  } catch (error) {
    if (!hasDoc(current)) throw error
    console.warn(
      `[private-repo] read of ${describeRepoOrigin(origin)} failed, serving the copy from ${new Date(current.readAt).toISOString()}:`,
      error,
    )
  }
  if (!hasDoc(current)) throw current.error
  return snapshot(current)
}

/**
 * Token present → the private repo; absent (or blank) → each file's public
 * example. A malformed `PATH_MAPS_REPO` or file path is a `config` error the
 * page shows — never a silent fall back to the example (that would pass the
 * example off as live), and never a request carrying the token to whatever URL
 * the configuration happened to spell.
 */
export function privateRepoReaderFromEnv(
  env: PrivateRepoEnv = process.env,
  deps: { fetch?: FetchLike; root?: string } = {},
): PrivateRepoReader {
  const token = env.PATH_MAPS_GITHUB_TOKEN?.trim()
  const repo = env.PATH_MAPS_REPO?.trim() || PRIVATE_REPO_DEFAULT_REPO
  const branch = env.PATH_MAPS_BRANCH?.trim() || undefined
  const fetchImpl = deps.fetch ?? fetch
  const root = deps.root ?? process.cwd()

  async function read(file: PrivateRepoFile, options: ReadOptions = {}): Promise<PrivateRepoRead> {
    if (!token) {
      const doc = await readExample(root, file.example)
      return { doc, asOf: (options.now ?? new Date()).toISOString(), stale: false }
    }
    const path = file.path.replace(/^\/+/, '')
    const problem = repoProblem(repo) ?? fileProblem(path)
    if (problem) {
      const where = describeRepoOrigin({
        kind: 'misconfigured',
        repo,
        path,
        ...(branch ? { branch } : {}),
      })
      throw new PrivateRepoError(`${problem} (${where})`, 'config')
    }
    const origin: GithubRepoOrigin = { kind: 'github', repo, path, ...(branch ? { branch } : {}) }
    return readThroughCache(token, origin, options, fetchImpl)
  }

  return { read }
}

/** Drop every cached copy — tests, and anything that must force the next reads to GitHub. */
export function resetPrivateRepoCache(): void {
  entries.clear()
}
