// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PRIVATE_REPO_CACHE_TTL_MS, resetPrivateRepoCache } from '@/lib/platform/private-repo'
import { getWorld, resetLastValidWorlds, WORLD_EXAMPLE_FILE, WORLD_FILE_DEFAULT } from '@/lib/world'

/**
 * Loading the world through the shared private-repo reader (spec 633 §B, #638):
 * the public example without a token (EARS-812), the last parsed-valid world
 * kept beside the reader's raw cache (EARS-813), and the Russian error naming
 * the repository and the file when there is no valid world at all (EARS-815).
 * GitHub is a mocked `fetch`; the clock is passed in.
 */

const TOKEN = 'github_pat_test_world_SECRET'
const T0 = new Date('2026-11-30T10:00:00Z')
const at = (ms: number) => new Date(T0.getTime() + ms)
const EXAMPLE = readFileSync(join(process.cwd(), 'content/world/example.yaml'), 'utf8')
const BROKEN = EXAMPLE.replace('look: b', 'look: robot')
/** The public example in the old format (no `roads` list) — read for one release (#668). */
const LEGACY = readFileSync(join(process.cwd(), 'tests/fixtures/world/example-legacy.yaml'), 'utf8')

function contents(text: string, etag: string) {
  return new Response(
    JSON.stringify({
      type: 'file',
      encoding: 'base64',
      content: Buffer.from(text, 'utf8').toString('base64'),
      sha: `sha-${etag}`,
    }),
    { status: 200, headers: { 'content-type': 'application/json', etag } },
  )
}

function github(responses: Array<() => Response>) {
  const urls: string[] = []
  const fetchImpl = vi.fn(async (input: string) => {
    urls.push(input)
    const next = responses.shift()
    if (!next) throw new Error(`unexpected request ${input}`)
    return next()
  })
  return { fetchImpl, urls }
}

beforeEach(() => {
  resetPrivateRepoCache()
  resetLastValidWorlds()
})
afterEach(() => vi.restoreAllMocks())

describe('getWorld', () => {
  it('EARS-812: without a repository token the world is built from the public example', async () => {
    const { fetchImpl } = github([])
    const load = await getWorld({ env: {}, fetch: fetchImpl, now: T0 })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(load.example).toBe(true)
    expect(load.file).toBe(WORLD_EXAMPLE_FILE)
    expect(load.world?.regions.some((r) => r.capital)).toBe(true)
    expect(load.layout).not.toBeNull()
    expect(load.errors).toEqual([])
  })

  it('reads WORLD_FILE from the maps repo, defaulting to worlds/bbm.yaml', async () => {
    const { fetchImpl, urls } = github([
      () => contents(EXAMPLE, 'e1'),
      () => contents(EXAMPLE, 'e2'),
    ])
    const load = await getWorld({
      env: { PATH_MAPS_GITHUB_TOKEN: TOKEN },
      fetch: fetchImpl,
      now: T0,
    })
    expect(WORLD_FILE_DEFAULT).toBe('worlds/bbm.yaml')
    expect(urls[0]).toContain('/repos/bbm-academy-org/path-maps/contents/worlds/bbm.yaml')
    expect(load.example).toBe(false)
    expect(load.world).not.toBeNull()

    await getWorld({
      env: { PATH_MAPS_GITHUB_TOKEN: TOKEN, WORLD_FILE: 'worlds/stand.yaml' },
      fetch: fetchImpl,
      now: T0,
    })
    expect(urls[1]).toContain('/contents/worlds/stand.yaml')
  })

  it('EARS-813: an invalid newest file keeps the last valid world and carries the located errors', async () => {
    const env = { PATH_MAPS_GITHUB_TOKEN: TOKEN }
    const { fetchImpl } = github([() => contents(EXAMPLE, 'v1'), () => contents(BROKEN, 'v2')])
    const first = await getWorld({ env, fetch: fetchImpl, now: T0 })
    expect(first.world).not.toBeNull()

    const second = await getWorld({ env, fetch: fetchImpl, now: at(PRIVATE_REPO_CACHE_TTL_MS + 1) })
    expect(second.world).toEqual(first.world)
    expect(second.layout).toEqual(first.layout)
    expect(second.keptLastValid).toBe(true)
    expect(second.failure).toEqual({ kind: 'parse' })
    expect(second.errors.join('\n')).toMatch(/«boris».*look/)
  })

  it('EARS-815: an invalid file with no valid world read before yields the error naming the repository and the file', async () => {
    const { fetchImpl } = github([() => contents(BROKEN, 'v1')])
    const load = await getWorld({
      env: { PATH_MAPS_GITHUB_TOKEN: TOKEN, PATH_MAPS_REPO: 'acme/maps' },
      fetch: fetchImpl,
      now: T0,
    })
    expect(load.world).toBeNull()
    expect(load.layout).toBeNull()
    expect(load.keptLastValid).toBe(false)
    expect(load.message).toMatch(/мир/i)
    expect(load.message).toContain('acme/maps')
    expect(load.message).toContain('worlds/bbm.yaml')
    expect(load.errors.join('\n')).toMatch(/«boris»/)
  })

  it('EARS-815: an unreachable repository with nothing cached yields the error naming the repository and the file', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fetchImpl } = github([() => new Response('nope', { status: 404 })])
    const load = await getWorld({
      env: { PATH_MAPS_GITHUB_TOKEN: TOKEN },
      fetch: fetchImpl,
      now: T0,
    })
    expect(load.world).toBeNull()
    expect(load.failure).toMatchObject({ kind: 'read' })
    expect(load.message).toContain('bbm-academy-org/path-maps')
    expect(load.message).toContain('worlds/bbm.yaml')
  })

  it('a stale copy from the reader is passed through with its flag', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = { PATH_MAPS_GITHUB_TOKEN: TOKEN }
    const { fetchImpl } = github([
      () => contents(EXAMPLE, 'v1'),
      () => new Response('down', { status: 502 }),
    ])
    await getWorld({ env, fetch: fetchImpl, now: T0 })
    const load = await getWorld({ env, fetch: fetchImpl, now: at(PRIVATE_REPO_CACHE_TTL_MS + 1) })
    expect(load.stale).toBe(true)
    expect(load.world).not.toBeNull()
  })

  it('an old-format file (no roads list) is read, with a Russian warning naming the file, once per version', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = { PATH_MAPS_GITHUB_TOKEN: TOKEN, WORLD_FILE: 'worlds/stand.yaml' }
    const { fetchImpl } = github([
      () => contents(LEGACY, 'v1'),
      () => contents(LEGACY, 'v1'),
      () => contents(LEGACY.replace('Пример мира', 'Пример мира 2'), 'v2'),
    ])
    const load = await getWorld({ env, fetch: fetchImpl, now: T0 })
    expect(load.world).not.toBeNull()
    expect(load.errors).toEqual([])
    expect(load.world?.roads.map((r) => r.to)).toEqual([
      'client-land',
      'workshops',
      'partner-land',
      'next-stage',
    ])
    expect(load.world?.regions.find((r) => r.id === 'partner-land')?.fog).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toMatch(
      /старом формате.*worlds\/stand\.yaml|worlds\/stand\.yaml.*старом формате/,
    )
    expect(String(warn.mock.calls[0][0])).toContain('roads')

    // The same version polled again: no second warning; a new version warns again.
    await getWorld({ env, fetch: fetchImpl, now: at(1_000), bypass: true })
    await getWorld({ env, fetch: fetchImpl, now: at(PRIVATE_REPO_CACHE_TTL_MS * 3), bypass: true })
    const legacyWarnings = warn.mock.calls.filter((c) => String(c[0]).includes('старом формате'))
    expect(legacyWarnings).toHaveLength(2)
  })

  it('a new-format file is read with no old-format warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fetchImpl } = github([() => contents(EXAMPLE, 'v1')])
    const load = await getWorld({
      env: { PATH_MAPS_GITHUB_TOKEN: TOKEN },
      fetch: fetchImpl,
      now: T0,
    })
    expect(load.world?.roads.length).toBeGreaterThan(0)
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('старом формате'))).toEqual([])
  })

  it('bypass is forwarded to the reader («Перечитать мир»)', async () => {
    const env = { PATH_MAPS_GITHUB_TOKEN: TOKEN }
    const { fetchImpl } = github([() => contents(EXAMPLE, 'v1'), () => contents(EXAMPLE, 'v2')])
    await getWorld({ env, fetch: fetchImpl, now: T0 })
    await getWorld({ env, fetch: fetchImpl, now: at(1_000), bypass: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})
