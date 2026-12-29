// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join, matchesGlob, normalize } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PRIVATE_REPO_CACHE_TTL_MS, resetPrivateRepoCache } from '@/lib/platform/private-repo'
import {
  getWorld,
  resetLastValidWorlds,
  WORLD_EXAMPLE_FILE,
  WORLD_FILE_DEFAULT,
  WORLD_STAND_FIXTURE_FILE,
} from '@/lib/world'

import nextConfig from '../../next.config'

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
/** The public example with a retired region key — the old format, rejected since #674 (EARS-807). */
const RETIRED = EXAMPLE.replace(/( {4}cell: \[1, 0\]\r?\n)/, '$1    road: true\n')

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
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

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

  it('EARS-807: a file with a retired region key is not read — the located Russian error, and no world (#674)', async () => {
    expect(RETIRED).not.toBe(EXAMPLE)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const env = { PATH_MAPS_GITHUB_TOKEN: TOKEN, WORLD_FILE: 'worlds/stand.yaml' }
    const { fetchImpl } = github([() => contents(RETIRED, 'v1')])
    const load = await getWorld({ env, fetch: fetchImpl, now: T0 })
    expect(load.world).toBeNull()
    expect(load.errors.join('\n')).toMatch(/строка \d+, регион «workshops».*«road».*roads/)
  })

  it('bypass is forwarded to the reader («Перечитать мир»)', async () => {
    const env = { PATH_MAPS_GITHUB_TOKEN: TOKEN }
    const { fetchImpl } = github([() => contents(EXAMPLE, 'v1'), () => contents(EXAMPLE, 'v2')])
    await getWorld({ env, fetch: fetchImpl, now: T0 })
    await getWorld({ env, fetch: fetchImpl, now: at(1_000), bypass: true })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

describe('getWorld — the committed stand world behind WORLD_SOURCE=stand-fixture (#812)', () => {
  const SWITCH = { WORLD_SOURCE: 'stand-fixture' }

  it('reads the fixture as a real world, under a label that names it', async () => {
    const { fetchImpl } = github([])
    const load = await getWorld({ env: SWITCH, fetch: fetchImpl, now: T0 })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(WORLD_STAND_FIXTURE_FILE).toBe('tests/fixtures/world/stand-acceptance.yaml')
    expect(load.file).toBe(WORLD_STAND_FIXTURE_FILE)
    expect(load.example).toBe(false)
    expect(load.errors).toEqual([])
    expect(load.world?.works.map((w) => w.id)).toContain('stand-sleeper')
  })

  it.each(['', 'example', '1', 'true', WORLD_STAND_FIXTURE_FILE])(
    'EARS-812: any other value (%j) still means the public example',
    async (value) => {
      const load = await getWorld({ env: { WORLD_SOURCE: value }, now: T0 })
      expect(load.file).toBe(WORLD_EXAMPLE_FILE)
      expect(load.example).toBe(true)
    },
  )

  it('has no effect in production, named by the given environment or by the process', async () => {
    const given = await getWorld({ env: { ...SWITCH, NODE_ENV: 'production' }, now: T0 })
    expect(given.file).toBe(WORLD_EXAMPLE_FILE)
    expect(given.example).toBe(true)

    vi.stubEnv('NODE_ENV', 'production')
    const process = await getWorld({ env: SWITCH, now: T0 })
    expect(process.file).toBe(WORLD_EXAMPLE_FILE)
    expect(process.example).toBe(true)
  })

  it('has no effect beside a repository token: the real world wins', async () => {
    const { fetchImpl, urls } = github([() => contents(EXAMPLE, 'v1')])
    const load = await getWorld({
      env: { ...SWITCH, PATH_MAPS_GITHUB_TOKEN: TOKEN },
      fetch: fetchImpl,
      now: T0,
    })
    expect(urls).toHaveLength(1)
    expect(load.file).toBe('bbm-academy-org/path-maps · worlds/bbm.yaml')
    expect(load.example).toBe(false)
  })

  it('a token that fails does not fall back to the fixture', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fetchImpl } = github([() => new Response('nope', { status: 401 })])
    const load = await getWorld({
      env: { ...SWITCH, PATH_MAPS_GITHUB_TOKEN: TOKEN },
      fetch: fetchImpl,
      now: T0,
    })
    expect(load.world).toBeNull()
    expect(load.failure).toMatchObject({ kind: 'read' })
  })

  it('no tracing pattern of the standalone build takes the fixture in', () => {
    const taking = (file: string, patterns: string[]) =>
      patterns.filter((pattern) => matchesGlob(file, normalize(pattern)))
    const patterns = Object.values(nextConfig.outputFileTracingIncludes ?? {}).flat()
    expect(taking(WORLD_STAND_FIXTURE_FILE, patterns)).toEqual([])
    // The match itself works: on the example, and on patterns that never say `tests/`.
    expect(taking(WORLD_EXAMPLE_FILE, patterns)).toHaveLength(1)
    const broad = ['./**/*', '**/*.yaml', './*/fixtures/**/*']
    expect(taking(WORLD_STAND_FIXTURE_FILE, broad)).toEqual(broad)
  })
})
