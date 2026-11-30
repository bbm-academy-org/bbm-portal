// @vitest-environment node
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BYPASS_FLOOR_MS,
  PRIVATE_REPO_CACHE_TTL_MS,
  PrivateRepoError,
  privateRepoReaderFromEnv,
  resetPrivateRepoCache,
  type PrivateRepoFile,
  type PrivateRepoReader,
} from '@/lib/platform/private-repo'

/**
 * The shared read-only reader of the private maps repo (#634, spec 633 slice 1).
 * Every GitHub response is a mocked `fetch` — no network. The clock is passed
 * in (`now`), never read from the wall.
 */

const TOKEN = 'github_pat_test_SECRET_value_never_logged'
const ENV = { PATH_MAPS_GITHUB_TOKEN: TOKEN, PATH_MAPS_BRANCH: 'main' }
const T0 = new Date('2026-11-30T10:00:00Z')
const at = (ms: number) => new Date(T0.getTime() + ms)

const WORLD: PrivateRepoFile = { path: 'worlds/bbm.yaml', example: 'content/world/example.yaml' }
const MAP: PrivateRepoFile = {
  path: 'maps/doctor-school.yaml',
  example: 'content/path-map/doctor-school.yaml',
}

function contentsResponse(text: string, etag: string, sha = `sha-${etag}`) {
  return new Response(
    JSON.stringify({
      type: 'file',
      encoding: 'base64',
      content: Buffer.from(text, 'utf8')
        .toString('base64')
        .replace(/(.{60})/g, '$1\n'),
      sha,
    }),
    { status: 200, headers: { 'content-type': 'application/json', etag } },
  )
}

const notModified = () => new Response(null, { status: 304 })

type Call = { url: string; headers: Record<string, string>; method: string }

/** A fake `fetch` answering per file path from a queue of responders. */
function fakeGithub(routes: Record<string, Array<() => Response | Promise<Response>>>) {
  const calls: Call[] = []
  const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>
    calls.push({ url: input, headers, method: init?.method ?? 'GET' })
    const path = decodeURIComponent(new URL(input).pathname.split('/contents/')[1] ?? '')
    const next = routes[path]?.shift()
    if (!next) throw new Error(`unexpected request for ${path}`)
    return next()
  })
  return { fetchImpl, calls, callsFor: (p: string) => calls.filter((c) => c.url.includes(p)) }
}

function reader(fetchImpl: (input: string, init?: RequestInit) => Promise<Response>) {
  return privateRepoReaderFromEnv(ENV, { fetch: fetchImpl })
}

const logSpies: ReturnType<typeof vi.spyOn>[] = []

beforeEach(() => {
  resetPrivateRepoCache()
  logSpies.push(
    vi.spyOn(console, 'warn').mockImplementation(() => {}),
    vi.spyOn(console, 'error').mockImplementation(() => {}),
  )
})

afterEach(() => {
  for (const spy of logSpies) {
    for (const call of spy.mock.calls) {
      const text = call.map((arg: unknown) =>
        arg instanceof Error ? `${arg.message} ${String(arg.cause)}` : String(arg),
      )
      expect(text.join(' ')).not.toContain(TOKEN)
    }
    spy.mockRestore()
  }
  logSpies.length = 0
})

describe('reading the private maps repo (spec 633 §B)', () => {
  it('EARS-811: reads the file from the maps repo with the path map’s token, repo and branch', async () => {
    const gh = fakeGithub({ 'worlds/bbm.yaml': [() => contentsResponse('regions: []\n', '"e1"')] })
    const read = await reader(gh.fetchImpl).read(WORLD, { now: T0 })

    expect(read.doc.content).toBe('regions: []\n')
    expect(read.doc.sha).toBe('sha-"e1"')
    expect(read.doc.origin).toEqual({
      kind: 'github',
      repo: 'bbm-academy-org/path-maps',
      branch: 'main',
      path: 'worlds/bbm.yaml',
    })
    expect(read.stale).toBe(false)
    expect(gh.calls).toHaveLength(1)
    expect(gh.calls[0].url).toBe(
      'https://api.github.com/repos/bbm-academy-org/path-maps/contents/worlds/bbm.yaml?ref=main',
    )
    expect(gh.calls[0].headers.Authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('EARS-811: honours PATH_MAPS_REPO and reads the default branch when PATH_MAPS_BRANCH is unset', async () => {
    const gh = fakeGithub({ 'worlds/bbm.yaml': [() => contentsResponse('x: 1\n', '"e1"')] })
    const r = privateRepoReaderFromEnv(
      { PATH_MAPS_GITHUB_TOKEN: TOKEN, PATH_MAPS_REPO: 'acme/maps' },
      { fetch: gh.fetchImpl },
    )
    await r.read(WORLD, { now: T0 })
    expect(gh.calls[0].url).toBe('https://api.github.com/repos/acme/maps/contents/worlds/bbm.yaml')
  })

  it('EARS-811: two files keep separate cache entries — reading one never evicts the other', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [() => contentsResponse('world\n', '"w1"')],
      'maps/doctor-school.yaml': [() => contentsResponse('map\n', '"m1"')],
    })
    const r = reader(gh.fetchImpl)

    await r.read(WORLD, { now: T0 })
    await r.read(MAP, { now: at(1_000) })
    const world = await r.read(WORLD, { now: at(2_000) })
    const map = await r.read(MAP, { now: at(3_000) })

    expect(world.doc.content).toBe('world\n')
    expect(map.doc.content).toBe('map\n')
    // One request per file: neither read pushed the other out of the cache.
    expect(gh.callsFor('worlds/bbm.yaml')).toHaveLength(1)
    expect(gh.callsFor('maps/doctor-school.yaml')).toHaveLength(1)
  })

  it('EARS-811: the same path on another branch is another cache entry', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('main\n', '"a"'),
        () => contentsResponse('stand\n', '"b"'),
      ],
    })
    const main = privateRepoReaderFromEnv(ENV, { fetch: gh.fetchImpl })
    const stand = privateRepoReaderFromEnv(
      { ...ENV, PATH_MAPS_BRANCH: 'stand' },
      { fetch: gh.fetchImpl },
    )
    expect((await main.read(WORLD, { now: T0 })).doc.content).toBe('main\n')
    expect((await stand.read(WORLD, { now: T0 })).doc.content).toBe('stand\n')
    expect((await main.read(WORLD, { now: at(1) })).doc.content).toBe('main\n')
    expect(gh.calls).toHaveLength(2)
  })
})

describe('the TTL and conditional requests', () => {
  it('a repeated read inside the TTL makes no request', async () => {
    const gh = fakeGithub({ 'worlds/bbm.yaml': [() => contentsResponse('v1\n', '"e1"')] })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const again = await r.read(WORLD, { now: at(PRIVATE_REPO_CACHE_TTL_MS - 1) })
    expect(again.doc.content).toBe('v1\n')
    expect(gh.calls).toHaveLength(1)
  })

  it('the TTL is about a minute', () => {
    expect(PRIVATE_REPO_CACHE_TTL_MS).toBeGreaterThanOrEqual(30_000)
    expect(PRIVATE_REPO_CACHE_TTL_MS).toBeLessThanOrEqual(120_000)
  })

  it('a revalidation after the TTL sends the stored ETag, and a 304 keeps the cached copy', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [() => contentsResponse('v1\n', 'W/"e1"'), notModified],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const later = at(PRIVATE_REPO_CACHE_TTL_MS)
    const revalidated = await r.read(WORLD, { now: later })

    expect(gh.calls[0].headers['If-None-Match']).toBeUndefined()
    expect(gh.calls[1].headers['If-None-Match']).toBe('W/"e1"')
    expect(revalidated.doc.content).toBe('v1\n')
    expect(revalidated.stale).toBe(false)
    expect(revalidated.asOf).toBe(later.toISOString())
    // The 304 restarted the TTL: the next read inside it makes no request.
    await r.read(WORLD, { now: at(PRIVATE_REPO_CACHE_TTL_MS + 1_000) })
    expect(gh.calls).toHaveLength(2)
  })

  it('a changed file after the TTL replaces the copy and its ETag', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => contentsResponse('v2\n', '"e2"'),
        notModified,
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const v2 = await r.read(WORLD, { now: at(PRIVATE_REPO_CACHE_TTL_MS) })
    expect(v2.doc.content).toBe('v2\n')
    await r.read(WORLD, { now: at(2 * PRIVATE_REPO_CACHE_TTL_MS) })
    expect(gh.calls[2].headers['If-None-Match']).toBe('"e2"')
  })

  it('parallel reads of one file share one request', async () => {
    const gh = fakeGithub({ 'worlds/bbm.yaml': [() => contentsResponse('v1\n', '"e1"')] })
    const r = reader(gh.fetchImpl)
    const [a, b] = await Promise.all([r.read(WORLD, { now: T0 }), r.read(WORLD, { now: T0 })])
    expect(a.doc.content).toBe('v1\n')
    expect(b.doc.content).toBe('v1\n')
    expect(gh.calls).toHaveLength(1)
  })
})

describe('when the repository cannot be reached', () => {
  it('EARS-816: with a cached copy, returns that copy flagged as possibly outdated', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => Promise.reject(new TypeError('fetch failed')),
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const stale = await r.read(WORLD, { now: at(PRIVATE_REPO_CACHE_TTL_MS) })

    expect(stale.doc.content).toBe('v1\n')
    expect(stale.stale).toBe(true)
    expect(stale.asOf).toBe(T0.toISOString())
    expect(stale.error).toBeInstanceOf(PrivateRepoError)
    expect((stale.error as PrivateRepoError).reason).toBe('network')
  })

  it('EARS-816: a GitHub 5xx with a cached copy also serves the copy as stale', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => new Response('{}', { status: 502 }),
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const stale = await r.read(WORLD, { now: at(PRIVATE_REPO_CACHE_TTL_MS) })
    expect(stale.stale).toBe(true)
    expect(stale.doc.content).toBe('v1\n')
  })

  it('EARS-816: once the repository answers again the copy is fresh, not stale', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => Promise.reject(new TypeError('fetch failed')),
        notModified,
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    await r.read(WORLD, { now: at(PRIVATE_REPO_CACHE_TTL_MS) })
    const back = await r.read(WORLD, { now: at(2 * PRIVATE_REPO_CACHE_TTL_MS) })
    expect(back.stale).toBe(false)
    expect(back.error).toBeUndefined()
    expect(gh.calls[2].headers['If-None-Match']).toBe('"e1"')
  })

  it('without a copy, throws a Russian error naming the repo and the file — and does not retry inside the TTL', async () => {
    const gh = fakeGithub({ 'worlds/bbm.yaml': [() => new Response('{}', { status: 404 })] })
    const r = reader(gh.fetchImpl)
    const first = await r.read(WORLD, { now: T0 }).catch((e: unknown) => e)
    expect(first).toBeInstanceOf(PrivateRepoError)
    expect((first as PrivateRepoError).reason).toBe('not-found')
    expect((first as PrivateRepoError).message).toContain('bbm-academy-org/path-maps')
    expect((first as PrivateRepoError).message).toContain('worlds/bbm.yaml')
    const second = await r.read(WORLD, { now: at(1_000) }).catch((e: unknown) => e)
    expect(second).toBe(first)
    expect(gh.calls).toHaveLength(1)
  })

  it('classifies 401, a plain 403, a rate limit and a non-file payload', async () => {
    const cases: Array<[Response, string]> = [
      [new Response('{}', { status: 401 }), 'unauthorized'],
      [new Response('{}', { status: 403 }), 'forbidden'],
      [
        new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
        'rate-limit',
      ],
      [new Response('[]', { status: 200 }), 'not-a-file'],
      [new Response('not json', { status: 200 }), 'bad-response'],
    ]
    for (const [response, reason] of cases) {
      resetPrivateRepoCache()
      const gh = fakeGithub({ 'worlds/bbm.yaml': [() => response] })
      const error = await reader(gh.fetchImpl)
        .read(WORLD, { now: T0 })
        .catch((e: unknown) => e)
      expect((error as PrivateRepoError).reason).toBe(reason)
      expect((error as PrivateRepoError).message).not.toContain(TOKEN)
    }
  })
})

describe('the bypass («Перечитать мир»)', () => {
  it('EARS-817: a bypass fetches again inside the TTL', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => contentsResponse('v2\n', '"e2"'),
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const fresh = await r.read(WORLD, { now: at(1_000), bypass: true })
    expect(fresh.doc.content).toBe('v2\n')
    expect(gh.calls).toHaveLength(2)
    // Conditional even when bypassing: an unchanged file costs a 304.
    expect(gh.calls[1].headers['If-None-Match']).toBe('"e1"')
  })

  it('EARS-817: a second bypass of the same file inside 10 s returns the current copy without an error and without a request', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => contentsResponse('v2\n', '"e2"'),
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    await r.read(WORLD, { now: at(1_000), bypass: true })
    const pressedAgain = await r.read(WORLD, { now: at(1_000 + BYPASS_FLOOR_MS - 1), bypass: true })
    expect(pressedAgain.doc.content).toBe('v2\n')
    expect(pressedAgain.stale).toBe(false)
    expect(gh.calls).toHaveLength(2)
  })

  it('EARS-817: the floor is 10 seconds, per file — after it a bypass fetches again, and another file is not held back', async () => {
    expect(BYPASS_FLOOR_MS).toBe(10_000)
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => contentsResponse('v2\n', '"e2"'),
        () => contentsResponse('v3\n', '"e3"'),
      ],
      'maps/doctor-school.yaml': [
        () => contentsResponse('m1\n', '"m1"'),
        () => contentsResponse('m2\n', '"m2"'),
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    await r.read(MAP, { now: T0 })
    await r.read(WORLD, { now: at(1_000), bypass: true })
    const map = await r.read(MAP, { now: at(1_500), bypass: true })
    expect(map.doc.content).toBe('m2\n')
    const world = await r.read(WORLD, { now: at(1_000 + BYPASS_FLOOR_MS), bypass: true })
    expect(world.doc.content).toBe('v3\n')
    expect(gh.calls).toHaveLength(5)
  })

  it('EARS-817: a bypass retries a remembered failure inside the TTL', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => Promise.reject(new TypeError('fetch failed')),
        () => contentsResponse('v1\n', '"e1"'),
      ],
    })
    const r = reader(gh.fetchImpl)
    await expect(r.read(WORLD, { now: T0 })).rejects.toBeInstanceOf(PrivateRepoError)
    const recovered = await r.read(WORLD, { now: at(1_000), bypass: true })
    expect(recovered.doc.content).toBe('v1\n')
  })

  it('EARS-817: a bypass that cannot reach the repository serves the cached copy as stale, not an error', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [
        () => contentsResponse('v1\n', '"e1"'),
        () => Promise.reject(new TypeError('fetch failed')),
      ],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    const read = await r.read(WORLD, { now: at(1_000), bypass: true })
    expect(read.doc.content).toBe('v1\n')
    expect(read.stale).toBe(true)
  })
})

describe('without a token: the public example', () => {
  function exampleRoot(text: string) {
    const root = mkdtempSync(join(tmpdir(), 'private-repo-'))
    mkdirSync(join(root, 'content/world'), { recursive: true })
    writeFileSync(join(root, WORLD.example), text)
    return root
  }

  it('reads the committed example and makes no request', async () => {
    const fetchImpl = vi.fn()
    const r = privateRepoReaderFromEnv({}, { fetch: fetchImpl, root: exampleRoot('example\n') })
    const read = await r.read(WORLD, { now: T0 })
    expect(read.doc.content).toBe('example\n')
    expect(read.doc.sha).toBeNull()
    expect(read.doc.origin).toEqual({ kind: 'local', path: WORLD.example })
    expect(read.stale).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('a blank token counts as no token', async () => {
    const fetchImpl = vi.fn()
    const r = privateRepoReaderFromEnv(
      { PATH_MAPS_GITHUB_TOKEN: '  ' },
      { fetch: fetchImpl, root: exampleRoot('example\n') },
    )
    expect((await r.read(WORLD, { now: T0 })).doc.origin.kind).toBe('local')
  })

  it('a missing example is a Russian local-read error naming the file', async () => {
    const root = mkdtempSync(join(tmpdir(), 'private-repo-'))
    const error = await privateRepoReaderFromEnv({}, { root })
      .read(WORLD, { now: T0 })
      .catch((e: unknown) => e)
    expect((error as PrivateRepoError).reason).toBe('local-read')
    expect((error as PrivateRepoError).message).toContain(WORLD.example)
  })
})

describe('a malformed configuration', () => {
  it('a malformed PATH_MAPS_REPO is a config error, never a request and never the example', async () => {
    const fetchImpl = vi.fn()
    const r = privateRepoReaderFromEnv(
      { PATH_MAPS_GITHUB_TOKEN: TOKEN, PATH_MAPS_REPO: 'https://evil.example/x' },
      { fetch: fetchImpl },
    )
    const error = await r.read(WORLD, { now: T0 }).catch((e: unknown) => e)
    expect((error as PrivateRepoError).reason).toBe('config')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('a file path with «..» is a config error', async () => {
    const fetchImpl = vi.fn()
    const error = await reader(fetchImpl)
      .read({ path: '../secrets.yaml', example: WORLD.example }, { now: T0 })
      .catch((e: unknown) => e)
    expect((error as PrivateRepoError).reason).toBe('config')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('read-only by type', () => {
  it('the reader exposes no write operation', () => {
    const r: PrivateRepoReader = reader(vi.fn())
    // @ts-expect-error — the source interface has no write method (spec 633: the portal never writes the world file)
    expect(r.write).toBeUndefined()
    expect(Object.keys(r).sort()).toEqual(['read'])
  })

  it('never sends anything but a GET', async () => {
    const gh = fakeGithub({
      'worlds/bbm.yaml': [() => contentsResponse('v1\n', '"e1"'), notModified],
    })
    const r = reader(gh.fetchImpl)
    await r.read(WORLD, { now: T0 })
    await r.read(WORLD, { now: at(1_000), bypass: true })
    expect(gh.calls.every((c) => c.method === 'GET')).toBe(true)
  })
})
