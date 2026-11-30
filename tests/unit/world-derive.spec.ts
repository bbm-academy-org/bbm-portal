// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

import {
  conveyorParts,
  currentStatuses,
  goalProgress,
  keyWorks,
  obstacleOpen,
  personState,
  recipe,
  waitTarget,
  worldSchema,
  type StatusRecord,
  type World,
} from '@/lib/world'

/**
 * «Current works» derivation helpers the scene will need (spec 633 Terms, #638).
 * Pure functions over a parsed world and the status records; the clauses they
 * serve (EARS-841/844/852/867 …) are proven where the scene uses them.
 */

const EXAMPLE = readFileSync(join(process.cwd(), 'content/world/example.yaml'), 'utf8')
const world: World = worldSchema.parse(parseYaml(EXAMPLE))
const NOW = new Date('2026-11-30T10:00:00Z')
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString()

const rec = (status: StatusRecord['status'], changedAt = daysAgo(1)): StatusRecord => ({
  status,
  changedAt,
})

describe('world derivation helpers', () => {
  it('currentStatuses keeps only ids in the file and defaults the rest to not started', () => {
    const statuses = currentStatuses(
      world,
      new Map([
        ['line-frame', rec('done')],
        ['removed-work', rec('in_progress')],
      ]),
    )
    expect(statuses.get('line-frame')?.status).toBe('done')
    expect(statuses.get('line-belt')).toEqual({ status: 'not_started', changedAt: null })
    expect(statuses.has('removed-work')).toBe(false)
    expect(statuses.size).toBe(world.works.length)
  })

  it('keyWorks, recipe and conveyorParts list the serving works by id', () => {
    expect(keyWorks(world, 'town-fence').map((w) => w.id)).toEqual(['town-key'])
    expect(recipe(world, 'first-release').map((w) => w.id)).toEqual([
      'release-content',
      'release-launch',
    ])
    expect(conveyorParts(world, 'assembly-line').map((w) => w.id)).toEqual([
      'line-frame',
      'line-belt',
    ])
  })

  it('an obstacle is open only when all its current key works are done', () => {
    expect(obstacleOpen(world, 'town-fence', currentStatuses(world, new Map()))).toBe(false)
    const done = currentStatuses(world, new Map([['town-key', rec('done')]]))
    expect(obstacleOpen(world, 'town-fence', done)).toBe(true)
  })

  it('goalProgress counts done recipe inputs out of the total', () => {
    const statuses = currentStatuses(world, new Map([['release-content', rec('done')]]))
    expect(goalProgress(world, 'first-release', statuses)).toEqual({ done: 1, total: 2 })
  })

  it('waitTarget: explicit waits_on, else the obstacle it opens, else its own place', () => {
    const byId = (id: string) => world.works.find((w) => w.id === id)!
    expect(waitTarget(byId('release-launch'))).toEqual({ kind: 'obstacle', id: 'town-fence' })
    expect(waitTarget(byId('town-key'))).toEqual({ kind: 'obstacle', id: 'town-fence' })
    expect(waitTarget(byId('line-frame'))).toEqual({ kind: 'place', id: 'factory' })
  })

  it('personState: shown work is the most recently changed active one; stale and overload follow the settings', () => {
    const statuses = currentStatuses(
      world,
      new Map([
        ['hall-foundation', rec('in_progress', daysAgo(30))],
        ['line-belt', rec('delivering', daysAgo(2))],
        ['partner-key', rec('done', daysAgo(1))],
      ]),
    )
    const anna = personState(world, 'anna', statuses, NOW)
    expect(anna.shownWork?.id).toBe('line-belt')
    expect(anna.activeWorks.map((w) => w.id).sort()).toEqual(['hall-foundation', 'line-belt'])
    expect(anna.stale).toBe(false)
    expect(anna.overloaded).toBe(false)
    expect(anna.staleWorks.map((w) => w.id)).toEqual(['hall-foundation'])

    const onlyOld = currentStatuses(
      world,
      new Map([['hall-foundation', rec('waiting', daysAgo(15))]]),
    )
    expect(personState(world, 'anna', onlyOld, NOW).stale).toBe(true)

    const none = personState(world, 'vera', currentStatuses(world, new Map()), NOW)
    expect(none.shownWork).toBeNull()
  })

  it('personState: overloaded above the threshold, with how far over it', () => {
    const crowded: World = {
      ...world,
      settings: { ...world.settings, overload_threshold: 1 },
    }
    const statuses = currentStatuses(
      crowded,
      new Map([
        ['hall-foundation', rec('in_progress')],
        ['line-belt', rec('in_progress')],
        ['partner-key', rec('waiting')],
      ]),
    )
    const anna = personState(crowded, 'anna', statuses, NOW)
    expect(anna.overloaded).toBe(true)
    expect(anna.overBy).toBe(2)
  })
})
