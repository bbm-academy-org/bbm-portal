import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { parseEnv } from 'node:util'

import { describe, expect, it } from 'vitest'

import {
  CLOUD_ENV_MARKER,
  assertCloudEnv,
  renderCloudEnv,
  setEnvValues,
} from '../../tools/dev/cloud.mjs'
import { DEV_SEED_MEMBERS } from '../../tools/platform/dev-seed-plan'

/**
 * `tools/dev/cloud.mjs` (#799): the env file it generates and what it refuses.
 * The stand itself is proven live.
 */
const REPO_ROOT = resolve(__dirname, '../..')
const template = readFileSync(join(REPO_ROOT, '.env.example'), 'utf8')
const render = () => renderCloudEnv({ home: '/state', browser: '/bin/chromium' })
const parsed = () => parseEnv(render()) as Record<string, string>

describe('renderCloudEnv()', () => {
  it('fills every database, IdP and secret name of .env.example', () => {
    const env = parsed()
    const names = Object.keys(parseEnv(template)).filter((name) =>
      /^(PAYLOAD|SEED|DATABASE|POSTGRES|PLATFORM|IDP|AUTH)_/.test(name),
    )
    expect(names.length).toBeGreaterThan(10)
    // The client pair is the provisioner's output, written later in `start`.
    const later = ['IDP_CLIENT_ID', 'IDP_CLIENT_SECRET']
    for (const name of names.filter((n) => !later.includes(n))) expect(env[name], name).toBeTruthy()
  })

  it('draws fresh secrets on every call, in the format each service checks', () => {
    const [a, b] = [parsed(), parsed()]
    for (const key of ['PAYLOAD_SECRET', 'AUTH_SECRET', 'POSTGRES_PASSWORD', 'IDP_SECRET_KEY'])
      expect(a[key], key).not.toBe(b[key])
    expect(a.IDP_SECRET_KEY).toHaveLength(32)
    expect(a.IDP_TEST_USER_PASSWORD).toMatch(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/)
    expect(new URL(a.DATABASE_URL).password).toBe(a.POSTGRES_PASSWORD)
  })

  it('gives the platform two roles of its own, apart from the login of DATABASE_URL', () => {
    const env = parsed()
    const users = ['DATABASE_URL', 'PLATFORM_DATABASE_URL', 'PLATFORM_MIGRATE_DATABASE_URL'].map(
      (name) => new URL(env[name]).username,
    )
    expect(new Set(users).size).toBe(3)
  })

  it('signs both accounts in as active seeded members, so that their writes have an author', () => {
    const env = parsed()
    const active = DEV_SEED_MEMBERS.filter((m) => m.status === 'active').map((m) => m.email)
    expect(active).toContain(env.IDP_TEST_EMAIL)
    expect(active).toContain(env.IDP_MEMBER_EMAIL)
    expect(env.IDP_TEST_EMAIL).not.toBe(env.IDP_MEMBER_EMAIL)
  })
})

describe('assertCloudEnv()', () => {
  const check = (text: string, shell = {}) => assertCloudEnv(text, { template, shell })

  it('accepts its own file', () => {
    expect(render().startsWith(CLOUD_ENV_MARKER)).toBe(true)
    expect(() => check(render(), { DOCKER_HOST: 'unix:///var/run/docker.sock' })).not.toThrow()
  })

  it.each([
    ['DATABASE_URL', 'postgres://payload:pw@box:5444/cms'],
    ['PLATFORM_DATABASE_URL', 'postgres://app:pw@localhost,box:5444/platform'],
    ['IDP_ISSUER', 'http://localhost.example.test:9180'],
    ['IDP_EXTERNAL_DOMAIN', 'box'],
    ['DEV_SSH_HOST', 'box'],
    ['DOCKER_HOST', 'tcp://box:2375'],
    ['DOCKER_CONTEXT', 'box'],
    ['MATTERMOST_HOURS_WEBHOOK_URL', 'https://box/hooks/pw'],
  ])('refuses %s=%s in the file or in the shell, by name only', (name, value) => {
    for (const run of [
      () => check(setEnvValues(render(), { [name]: value })),
      () => check(render(), { [name]: value }),
    ]) {
      expect(run).toThrow(new RegExp(`another machine.*${name}`))
      expect(run).not.toThrow(/pw/)
    }
  })
})

describe('dev:cloud start', () => {
  it.each([
    ['a foreign .env', '.env', () => 'PAYLOAD_SECRET=x\n', /was not generated/],
    ['a .env.local, which Next.js reads first', '.env.local', () => 'A=1\n', /\.env\.local/],
    [
      'its own file that names another machine',
      '.env',
      () => setEnvValues(render(), { IDP_ISSUER: 'http://box:9180' }),
      /another machine.*IDP_ISSUER/,
    ],
  ])('refuses %s before it touches Docker', (_case, name, text, message) => {
    // The command takes the repository from its own location: a copy gets a root of its own.
    const root = mkdtempSync(join(tmpdir(), 'dev-cloud-'))
    try {
      mkdirSync(join(root, 'tools/dev'), { recursive: true })
      copyFileSync(join(REPO_ROOT, 'tools/dev/cloud.mjs'), join(root, 'tools/dev/cloud.mjs'))
      writeFileSync(join(root, '.env.example'), template)
      const content = text()
      writeFileSync(join(root, name), content)
      for (const bin of ['docker', 'dockerd'])
        writeFileSync(join(root, bin), `#!/bin/sh\n: > "${root}/${bin}.called"\nexit 1\n`, {
          mode: 0o755,
        })
      const before = readdirSync(root).sort()
      const r = spawnSync(process.execPath, [join(root, 'tools/dev/cloud.mjs'), 'start'], {
        encoding: 'utf8',
        env: { ...process.env, HOME: root, PATH: `${root}${delimiter}${process.env.PATH}` },
      })
      expect(r.status).toBe(1)
      expect(r.stderr).toMatch(message)
      expect(readdirSync(root).sort()).toEqual(before)
      expect(readFileSync(join(root, name), 'utf8')).toBe(content)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('setEnvValues()', () => {
  it('replaces in place, appends what is new, keeps every other line and a literal `$&`', () => {
    expect(setEnvValues('# c\nA=1\nB=\n', { B: 'x$&y', C: '3' })).toBe('# c\nA=1\nB=x$&y\nC=3\n')
  })
})
