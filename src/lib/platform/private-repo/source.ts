import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * The transport half of the shared private-repo reader (#634, spec 633 slice 1):
 * one GET of one file through the GitHub contents API, conditional on the
 * stored ETag, or the public example committed in this repo. Deliberately has
 * NO write path — the shared token can write, the reader cannot (spec 633:
 * the portal never writes the world file). The path map's own PUT stays in
 * `src/lib/path-map/source.ts` with its writer.
 */

export const PRIVATE_REPO_DEFAULT_REPO = 'bbm-academy-org/path-maps'

const GITHUB_API = 'https://api.github.com'

/** One file the reader can be asked for: its path in the repo and its public stand-in here. */
export interface PrivateRepoFile {
  /** Path inside the private repo, e.g. `worlds/bbm.yaml`. */
  path: string
  /** The public example, relative to the app root — read when no token is configured. */
  example: string
}

export interface GithubRepoOrigin {
  kind: 'github'
  repo: string
  path: string
  branch?: string
}
export interface LocalRepoOrigin {
  kind: 'local'
  path: string
}
/** `PATH_MAPS_*` or the file path do not form a valid repo/path — the raw values, for the error state. */
export interface MisconfiguredRepoOrigin {
  kind: 'misconfigured'
  repo: string
  path: string
  branch?: string
}
export type PrivateRepoOrigin = GithubRepoOrigin | LocalRepoOrigin | MisconfiguredRepoOrigin

export interface PrivateRepoDocument {
  /** The file text, decoded. */
  content: string
  /** The git blob sha (GitHub only). */
  sha: string | null
  origin: PrivateRepoOrigin
}

export type PrivateRepoFailure =
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'rate-limit'
  | 'network'
  | 'bad-response'
  | 'not-a-file'
  | 'config'
  | 'local-read'

/** A failed read. `message` is Russian and member-readable; it never carries the token. */
export class PrivateRepoError extends Error {
  constructor(
    message: string,
    readonly reason: PrivateRepoFailure,
    readonly status?: number,
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = 'PrivateRepoError'
  }
}

/** Human label of where a file came from — what error states name. */
export function describeRepoOrigin(origin: PrivateRepoOrigin): string {
  if (origin.kind === 'local') return origin.path
  const where = `${origin.repo}${origin.branch ? `@${origin.branch}` : ''} · ${origin.path}`
  return origin.kind === 'misconfigured' ? `${where} (настройки сервера)` : where
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** A 200 with the file, or a 304 confirming the copy behind `etag`. */
export type ConditionalRead =
  { status: 'modified'; doc: PrivateRepoDocument; etag: string | null } | { status: 'not-modified' }

function rateLimitWait(res: Response): string {
  const retryAfter = Number(res.headers.get('retry-after'))
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  const seconds =
    Number.isFinite(retryAfter) && retryAfter > 0
      ? retryAfter
      : Number.isFinite(reset) && reset > 0
        ? reset - Date.now() / 1000
        : NaN
  if (!Number.isFinite(seconds) || seconds <= 0) return 'повторите позже'
  return `повторите через ${Math.max(1, Math.ceil(seconds / 60))} мин`
}

function httpError(res: Response, origin: GithubRepoOrigin): PrivateRepoError {
  const where = describeRepoOrigin(origin)
  const status = res.status
  const cause = new Error(`GitHub contents API ${status} on ${origin.repo}/${origin.path}`)
  if (status === 429 || (status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) {
    return new PrivateRepoError(
      `Превышен лимит запросов к GitHub — файл ${where} сейчас не прочитать, ${rateLimitWait(res)} (${status})`,
      'rate-limit',
      status,
      { cause },
    )
  }
  if (status === 401) {
    return new PrivateRepoError(
      `GitHub отклонил токен доступа к репозиторию ${origin.repo} (401): токен недействителен, истёк или отозван`,
      'unauthorized',
      status,
      { cause },
    )
  }
  if (status === 403) {
    return new PrivateRepoError(
      `У токена нет прав на чтение репозитория ${origin.repo} (403)`,
      'forbidden',
      status,
      { cause },
    )
  }
  if (status === 404) {
    return new PrivateRepoError(
      `Файл не найден в GitHub: ${where} (404) — файла нет по этому пути или у токена нет доступа к репозиторию`,
      'not-found',
      status,
      { cause },
    )
  }
  return new PrivateRepoError(
    `GitHub ответил ${status} на запрос файла ${where}`,
    'bad-response',
    status,
    {
      cause,
    },
  )
}

/** GET /repos/{repo}/contents/{path}[?ref=branch], with `If-None-Match` when an ETag is known. */
export async function fetchRepoFile(
  config: { token: string; origin: GithubRepoOrigin },
  etag: string | null,
  fetchImpl: FetchLike,
): Promise<ConditionalRead> {
  const { origin } = config
  const encodedPath = origin.path.split('/').map(encodeURIComponent).join('/')
  const url =
    `${GITHUB_API}/repos/${origin.repo}/contents/${encodedPath}` +
    (origin.branch ? `?ref=${encodeURIComponent(origin.branch)}` : '')
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${config.token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  }
  if (etag) headers['If-None-Match'] = etag

  let res: Response
  try {
    // The reader keeps its own TTL cache (./reader.ts); Next must not add a second layer.
    res = await fetchImpl(url, { method: 'GET', headers, cache: 'no-store' })
  } catch (error) {
    throw new PrivateRepoError(
      `GitHub недоступен — не удалось прочитать ${describeRepoOrigin(origin)}`,
      'network',
      undefined,
      { cause: error },
    )
  }
  if (res.status === 304) return { status: 'not-modified' }
  if (!res.ok) throw httpError(res, origin)

  let body: { type?: string; encoding?: string; content?: string; sha?: string }
  try {
    body = (await res.json()) as typeof body
  } catch (error) {
    throw new PrivateRepoError(
      `GitHub вернул нечитаемый ответ на запрос файла ${describeRepoOrigin(origin)}`,
      'bad-response',
      res.status,
      { cause: error },
    )
  }
  // A directory listing is an array; a file over 1 MB comes back with encoding "none".
  if (
    body.type !== 'file' ||
    body.encoding !== 'base64' ||
    typeof body.content !== 'string' ||
    !body.sha
  ) {
    throw new PrivateRepoError(
      `По пути ${describeRepoOrigin(origin)} в GitHub не файл (или файл больше 1 МБ)`,
      'not-a-file',
      res.status,
      {
        cause: new Error(
          `unexpected contents payload: type=${body.type} encoding=${body.encoding}`,
        ),
      },
    )
  }
  return {
    status: 'modified',
    doc: { content: Buffer.from(body.content, 'base64').toString('utf8'), sha: body.sha, origin },
    etag: res.headers.get('etag'),
  }
}

/** The public example committed in this repo. */
export async function readExample(root: string, path: string): Promise<PrivateRepoDocument> {
  const origin: LocalRepoOrigin = { kind: 'local', path }
  try {
    return { content: await readFile(join(root, path), 'utf8'), sha: null, origin }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    throw new PrivateRepoError(
      code === 'ENOENT'
        ? `файл примера не найден: ${path}`
        : `файл примера не прочитан: ${path} (${code ?? 'ошибка чтения'})`,
      'local-read',
      undefined,
      { cause: error },
    )
  }
}

/** A GitHub owner/repo/path segment: non-empty, not `.`/`..`, no backslash. */
function validSegment(segment: string): boolean {
  return segment.length > 0 && !/^\.+$/.test(segment) && !segment.includes('\\')
}

/** `owner/name`, each `[A-Za-z0-9_.-]`, neither all dots. */
export function repoProblem(repo: string): string | null {
  const parts = repo.split('/')
  if (parts.length !== 2 || !parts.every((p) => /^[\w.-]+$/.test(p) && validSegment(p))) {
    return `PATH_MAPS_REPO задан неверно: «${repo}» — ожидается вид владелец/репозиторий`
  }
  return null
}

/** A relative path inside the repo: segments joined by `/`, none empty, `.` or `..`. */
export function fileProblem(path: string): string | null {
  if (!path.split('/').every(validSegment)) {
    return `путь к файлу задан неверно: «${path}» — ожидается путь внутри репозитория без «.», «..», «//» и «\\»`
  }
  return null
}
