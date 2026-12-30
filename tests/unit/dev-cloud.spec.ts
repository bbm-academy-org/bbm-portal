import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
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
  seedCommands,
  setEnvValues,
} from '../../tools/dev/cloud.mjs'
import { DEV_SEED_MEMBERS } from '../../tools/platform/dev-seed-plan'
import { assertWorldAcceptanceSeedAllowed } from '../../tools/platform/world-acceptance-seed'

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

describe('seedCommands()', () => {
  it('seeds the test world’s statuses after the members, one of whom is the author (#812)', () => {
    const env = parsed()
    const commands = seedCommands(env)
    const names = commands.map(({ script }) => script)
    const world = commands.find(({ script }) => script === 'platform:world:acceptance-seed')
    expect(names.indexOf('dev:seed')).toBeGreaterThanOrEqual(0)
    expect(names.indexOf('platform:world:acceptance-seed')).toBeGreaterThan(
      names.indexOf('dev:seed'),
    )
    const active = DEV_SEED_MEMBERS.filter((m) => m.status === 'active').map((m) => m.email)
    expect(active).toContain(world?.env?.WORLD_ACCEPTANCE_ACTOR_EMAIL)
    // The seed's own locks accept what `start` runs it with, and nothing less.
    expect(() => assertWorldAcceptanceSeedAllowed({ ...env, ...world?.env })).not.toThrow()
    expect(() => assertWorldAcceptanceSeedAllowed(env)).toThrow(/opt-in/)
  })
})

describe('assertCloudEnv()', () => {
  const check = (text: string, shell = {}) => assertCloudEnv(text, { template, shell })

  it('accepts its own file', () => {
    expect(render().startsWith(CLOUD_ENV_MARKER)).toBe(true)
    expect(() => check(render())).not.toThrow()
  })

  it.each([
    ['DATABASE_URL', 'postgres://payload:pw@box:5444/cms'],
    ['PLATFORM_DATABASE_URL', 'postgres://app:pw@localhost,box:5444/platform'],
    ['DATABASE_URL', 'postgres://payload:pw@localhost:5444/cms?host=box'],
    ['IDP_ISSUER', 'http://localhost.example.test:9180'],
    ['IDP_EXTERNAL_DOMAIN', 'box'],
    ['DEV_SSH_HOST', 'box'],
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

/**
 * The real command in a repository of its own (it takes the root from its location), with
 * stand-ins that record their calls ahead of the real binaries.
 */
function runCommand(
  command: string,
  { files = {}, uid = 0, endpoint = 'unix:///var/run/docker.sock' }: RunOptions = {},
) {
  const root = mkdtempSync(join(tmpdir(), 'dev-cloud-'))
  try {
    mkdirSync(join(root, 'tools/dev'), { recursive: true })
    copyFileSync(join(REPO_ROOT, 'tools/dev/cloud.mjs'), join(root, 'tools/dev/cloud.mjs'))
    writeFileSync(join(root, '.env.example'), template)
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, name), text)
    for (const bin of ['docker', 'dockerd', 'pnpm'])
      writeFileSync(
        join(root, bin),
        `#!/bin/sh\necho "${bin} $*" >> "${root}/calls"\n` +
          `case "$1" in context) echo "\${DOCKER_CONTEXT:+ssh://}${endpoint}";; info|volume) ;; *) exit 1;; esac\n`,
        { mode: 0o755 },
      )
    const r = spawnSync(process.execPath, [join(root, 'tools/dev/cloud.mjs'), command], {
      encoding: 'utf8',
      env: {
        ...process.env,
        HOME: root,
        PATH: `${root}${delimiter}${process.env.PATH}`,
        NODE_OPTIONS: `--import=data:text/javascript,process.getuid=()=>${uid}`,
      },
    })
    const read = (name: string) =>
      existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : null
    const env = read('.env')
    const left = Object.keys(files).every((name) => read(name) === files[name])
    return { status: r.status, stderr: r.stderr, calls: read('calls') ?? '', env, left }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
type RunOptions = { files?: Record<string, string>; uid?: number; endpoint?: string }

// The stand-ins are shell scripts, and the command itself refuses any other system.
describe.skipIf(process.platform !== 'linux')('dev:cloud, the command', () => {
  it.each([
    ['a foreign .env', { '.env': 'PAYLOAD_SECRET=x\n' }, /was not generated/],
    ['a .env.local, which Next.js reads first', { '.env.local': 'A=1\n' }, /\.env\.local/],
    [
      'its own file that names another machine',
      { '.env': setEnvValues(render(), { IDP_ISSUER: 'http://box:9180' }) },
      /another machine.*IDP_ISSUER/,
    ],
  ])('start refuses %s and calls nothing', (_case, files, message) => {
    const r = runCommand('start', { files: files as Record<string, string> })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(message)
    expect(r.calls).toBe('')
    expect(r.left).toBe(true)
  })

  it.each(['prepare', 'start'])('%s refuses a Docker endpoint on another machine', (command) => {
    const r = runCommand(command, { endpoint: 'ssh://user@box' })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Docker.*another machine/)
    // The one call is the question itself.
    expect(r.calls).toMatch(/^docker context inspect [^\n]*\n$/)
    expect(r.env).toBeNull()
  })

  it('start asks Docker with the settings of .env, which its own calls get', () => {
    const own = setEnvValues(render(), { DOCKER_CONTEXT: 'box' })
    const r = runCommand('start', { files: { '.env': own } })
    expect(r.stderr).toMatch(/Docker.*another machine/)
    expect(r.calls).not.toMatch(/info|compose/)
  })

  it.each(['prepare', 'start'])('%s refuses a user that is not root', (command) => {
    const r = runCommand(command, { uid: 1000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Linux.*root/)
    expect(r.calls).not.toMatch(/info|compose|pnpm|dockerd/)
    expect(r.env).toBeNull()
  })

  it('start refuses a volume of its own project without the .env that has its password', () => {
    const r = runCommand('start')
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/volume bbm-portal-cloud_pgdata exists/)
    expect(r.calls).toContain('docker volume inspect bbm-portal-cloud_pgdata')
    expect(r.calls).not.toContain('compose')
    expect(r.env).toBeNull()
  })
})

describe('setEnvValues()', () => {
  it('replaces in place, appends what is new, keeps every other line and a literal `$&`', () => {
    expect(setEnvValues('# c\nA=1\nB=\n', { B: 'x$&y', C: '3' })).toBe('# c\nA=1\nB=x$&y\nC=3\n')
  })
})
