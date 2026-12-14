import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { parseWorld, type World } from '@/lib/world'
import type { SeedRunResult } from '@/lib/world'

import {
  formatReport,
  parseArgs,
  parsePlan,
  SEED_AUTHOR,
  seedWorldStatuses,
  WorldStatusSeedRefusal,
  type WorldStatusPlan,
  type WorldStatusSeedApi,
} from '../../tools/platform/world-status-seed'

/**
 * The one-time initial status seed of a team world (#732): the plan file's
 * checks and the refusals that keep a wrong plan from reaching storage. The
 * storage half — the author, the journal, the row lock that keeps a person's
 * own status, the rerun that writes nothing — is pinned against the real table
 * in `tests/int/platform/world-status-seed.int.spec.ts`.
 */

const NOW = new Date('2026-12-11T12:00:00Z')
const LABEL = 'bbm-academy-org/path-maps@main · worlds/bbm.yaml'

function fixtureWorld(): World {
  const source = readFileSync(resolve(__dirname, '../fixtures/world/stand-acceptance.yaml'), 'utf8')
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return parsed.world
}

const world = fixtureWorld()
const [first, second, third] = world.works.map((w) => w.id)

function planText(works: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ world_file: 'worlds/bbm.yaml', as_of: '2026-12-11', works, ...extra })
}

const ROW = (
  id: string,
  status = 'in_progress',
  changed_at: string | null = '2026-12-10T09:58:00+03:00',
) => ({
  id,
  status,
  changed_at,
  reason: 'причина',
  source: 'встреча 2026-12-10 09:58',
})

function fakeApi(load: Partial<Awaited<ReturnType<WorldStatusSeedApi['loadWorld']>>> = {}) {
  const seed = vi.fn(
    async (
      input: Parameters<WorldStatusSeedApi['seedWorkStatuses']>[0],
    ): Promise<SeedRunResult> => ({
      applied: input.apply,
      author: { created: true },
      rows: input.rows.map((planned) => ({
        planned,
        decision: planned.status === 'not_started' ? 'in_place' : 'insert',
        before: {
          workId: planned.workId,
          status: 'not_started',
          changedAt: null,
          version: 0,
          changedBy: null,
        },
      })),
    }),
  )
  const api: WorldStatusSeedApi = {
    loadWorld: vi.fn(async () => ({ world, file: LABEL, example: false, ...load })),
    seedWorkStatuses: seed,
  }
  return { api, seed }
}

describe('world status seed — the plan file', () => {
  it('accepts a well-formed plan', () => {
    const plan = parsePlan(planText([ROW(first), ROW(second, 'not_started', null)]), NOW)
    expect(plan.works.map((w) => w.status)).toEqual(['in_progress', 'not_started'])
  })

  it('refuses a status outside the five, an unknown field and a missing reason', () => {
    expect(() => parsePlan(planText([ROW(first, 'paused')]), NOW)).toThrow(WorldStatusSeedRefusal)
    expect(() => parsePlan(planText([{ ...ROW(first), author: 'Антон' }]), NOW)).toThrow(
      /malformed/,
    )
    expect(() => parsePlan(planText([{ ...ROW(first), reason: '' }]), NOW)).toThrow(/malformed/)
  })

  it('refuses a work listed twice, a started status without its evidence date, a dated «не начато» and a future date', () => {
    expect(() => parsePlan(planText([ROW(first), ROW(first)]), NOW)).toThrow(/listed twice/)
    expect(() => parsePlan(planText([ROW(first, 'waiting', null)]), NOW)).toThrow(
      /needs the date of its evidence/,
    )
    expect(() => parsePlan(planText([ROW(first, 'not_started')]), NOW)).toThrow(/no change time/)
    expect(() =>
      parsePlan(planText([ROW(first, 'done', '2026-12-12T09:00:00+03:00')]), NOW),
    ).toThrow(/in the future/)
  })

  it('the committed plan for 2026-12-11 is well-formed and reasoned row by row', () => {
    const text = readFileSync(
      resolve(__dirname, '../../docs/world-seeds/2026-12-11-bbm.json'),
      'utf8',
    )
    const plan = parsePlan(text, NOW)
    expect(plan.world_file).toBe('worlds/bbm.yaml')
    expect(plan.works.length).toBeGreaterThan(0)
  })
})

describe('world status seed — refusals before storage', () => {
  const plan = (works: WorldStatusPlan['works']): WorldStatusPlan => ({
    world_file: 'worlds/bbm.yaml',
    as_of: '2026-12-11',
    works,
  })
  const row = (id: string): WorldStatusPlan['works'][number] => ({
    id,
    status: 'in_progress',
    changed_at: '2026-12-10T09:58:00+03:00',
    reason: 'r',
    source: 's',
  })

  it('refuses unknown work ids and writes nothing', async () => {
    const { api, seed } = fakeApi()
    await expect(
      seedWorldStatuses(
        plan([row(first), row('no-such-work'), row('gone-too')]),
        { apply: true },
        api,
      ),
    ).rejects.toThrow(/not in worlds\/bbm\.yaml: no-such-work, gone-too/)
    expect(seed).not.toHaveBeenCalled()
  })

  it('refuses the public example, another world file and an invalid file', async () => {
    const example = fakeApi({ example: true })
    await expect(
      seedWorldStatuses(plan([row(first)]), { apply: true }, example.api),
    ).rejects.toThrow(/public example/)
    const stand = fakeApi({ file: 'bbm-academy-org/path-maps@main · worlds/stand.yaml' })
    await expect(seedWorldStatuses(plan([row(first)]), { apply: true }, stand.api)).rejects.toThrow(
      /the plan is for worlds\/bbm\.yaml/,
    )
    const invalid = fakeApi({ failure: new Error('bad yaml') })
    await expect(
      seedWorldStatuses(plan([row(first)]), { apply: true }, invalid.api),
    ).rejects.toThrow(/not readable as a valid world/)
    for (const { seed } of [example, stand, invalid]) expect(seed).not.toHaveBeenCalled()
  })

  it('hands the store the loaded file as world key, the service author and the dry/apply mode', async () => {
    const { api, seed } = fakeApi()
    const report = await seedWorldStatuses(plan([row(first), row(second)]), { apply: false }, api)
    expect(seed).toHaveBeenCalledWith(
      expect.objectContaining({
        worldKey: LABEL,
        author: SEED_AUTHOR,
        source: 'cli:world-status-seed',
        apply: false,
      }),
    )
    expect(seed.mock.calls[0][0].rows[0]).toEqual({
      workId: first,
      status: 'in_progress',
      statusChangedAt: new Date('2026-12-10T06:58:00Z'),
    })
    expect(report.unplanned).toContain(third)
    expect(report.unplanned).not.toContain(first)
  })

  it('the service author is not a person: a non-deliverable address and a name saying so', () => {
    expect(SEED_AUTHOR.email.endsWith('.invalid')).toBe(true)
    expect(SEED_AUTHOR.name).toBe('BBMka (по встречам)')
  })
})

describe('world status seed — the report and the command line', () => {
  it('prints every work with its decision, then the counts; a dry run says nothing was written', async () => {
    const { api } = fakeApi()
    const report = await seedWorldStatuses(
      {
        world_file: 'worlds/bbm.yaml',
        as_of: '2026-12-11',
        works: [
          {
            id: first,
            status: 'waiting',
            changed_at: '2026-12-07T09:59:00+03:00',
            reason: 'r',
            source: 's',
          },
          { id: second, status: 'not_started', changed_at: null, reason: 'r', source: 's' },
        ],
      },
      { apply: false },
      api,
    )
    const text = formatReport(report)
    expect(text).toContain('dry run (rolled back, nothing written)')
    expect(text).toContain(`${first}: не начато (never changed) → жду другую сторону`)
    expect(text).toContain('written 1 (new 1, updated 0) · in place 1 · kept 0')
  })

  it('takes one plan path and an optional --apply, nothing else', () => {
    expect(parseArgs(['plan.json'])).toEqual({ planPath: 'plan.json', apply: false })
    expect(parseArgs(['plan.json', '--apply'])).toEqual({ planPath: 'plan.json', apply: true })
    expect(() => parseArgs([])).toThrow(/usage/)
    expect(() => parseArgs(['plan.json', '--force'])).toThrow(/unknown flag/)
  })
})
