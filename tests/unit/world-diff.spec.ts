// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildScene,
  currentStatuses,
  parseWorld,
  sceneDiff,
  worldVersion,
  type SceneModel,
  type World,
} from '@/lib/world'

import { scenario10After, scenario10Before } from './fixtures/world-scenario-10'

/**
 * The diff a new world version is animated by (`src/lib/world/diff.ts`; spec 633 EARS-872, slice 8,
 * #645): what appeared, what left and what moved between the scene the page
 * draws and the scene of the newer file. Read against acceptance scenario 10:
 * a goal in a new region at `cell: [0, -1]` on a new road with a fortress, a
 * removed building and a moved pinned building — the goal rises out of the fog
 * with its patch of land while its road and fortress stay under the fog, the
 * removed building fades, the moved one walks over, and nothing else moves.
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const NOW = new Date('2026-12-02T12:00:00Z')

const EXAMPLE = read('content/world/example.yaml')
const BEFORE = scenario10Before(EXAMPLE)
const AFTER = scenario10After(EXAMPLE)

function world(source: string): World {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return parsed.world
}

function scene(source: string): SceneModel {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return buildScene(parsed.world, parsed.layout, currentStatuses(parsed.world, new Map()), NOW)
}

describe('sceneDiff — scenario 10 (EARS-872)', () => {
  const before = scene(BEFORE)
  const after = scene(AFTER)
  const diff = sceneDiff(before, after)
  const keys = (sprites: Array<{ key: string }>) => sprites.map((s) => s.key).sort()

  it('the new goal appears, rising out of the fog with its patch of land', () => {
    expect(diff.added.map((a) => a.key)).toContain('goal:north-goal')
    expect(diff.added.find((a) => a.key === 'goal:north-goal')?.rises).toBe(true)
    const goal = after.sprites.find((s) => s.key === 'goal:north-goal')!
    const patch = diff.revealed.map((c) => `${c.x},${c.y}`)
    expect(patch).toContain(`${goal.cell.x},${goal.cell.y}`)
  })

  it('its fortress stays under the fog: nothing on fogged ground appears', () => {
    expect(after.sprites.some((s) => s.objectId === 'north-wall')).toBe(false)
    expect(diff.added.map((a) => a.key)).not.toContain('obstacle:north-wall')
    const revealed = new Set(after.revealed.map((c) => `${c.x},${c.y}`))
    for (const added of diff.added) {
      const sprite = after.sprites.find((s) => s.key === added.key)!
      expect(revealed.has(`${sprite.cell.x},${sprite.cell.y}`)).toBe(true)
    }
  })

  it('the newly revealed ground is only the new goal’s patch — its road stays fogged', () => {
    const goal = after.sprites.find((s) => s.key === 'goal:north-goal')!
    for (const cell of diff.revealed) {
      expect(
        Math.max(Math.abs(cell.x - goal.cell.x), Math.abs(cell.y - goal.cell.y)),
      ).toBeLessThanOrEqual(1)
    }
  })

  it('the removed building fades: it is listed with the place it stood', () => {
    expect(keys(diff.removed)).toEqual(['place:barn'])
    const barn = before.sprites.find((s) => s.key === 'place:barn')!
    expect(diff.removed[0]).toEqual(barn)
  })

  it('the moved pinned building walks from its old place to its new one', () => {
    const from = before.sprites.find((s) => s.key === 'place:shed')!
    const to = after.sprites.find((s) => s.key === 'place:shed')!
    expect(diff.moved).toContainEqual({
      key: 'place:shed',
      from: { x: from.x, y: from.y },
      to: { x: to.x, y: to.y },
    })
  })

  it('nothing in the regions the edit does not touch moves', () => {
    const untouched = new Set(['workshops', 'client-land', 'partner-land', 'next-stage'])
    for (const move of diff.moved) {
      const sprite = after.sprites.find((s) => s.key === move.key)!
      const region = after.regions.find(
        (r) =>
          sprite.x >= r.x &&
          sprite.x <= r.x + r.width &&
          sprite.y >= r.y &&
          sprite.y <= r.y + r.height,
      )
      expect(untouched.has(region?.id ?? '')).toBe(false)
    }
    expect(diff.moved.map((m) => m.key)).toContain('place:shed')
  })

  it('only the moved shed walks: the town hall, the castle, the people and every other sprite stand still (#699)', () => {
    expect(diff.moved.map((m) => m.key)).toEqual(['place:shed'])
    const castle = (model: SceneModel) => model.regions.find((r) => r.capital)!.landmark
    expect(castle(after)).toEqual(castle(before))
  })

  it('a new object on fogged ground stays under the fog (not added)', () => {
    // The fortress's key lies at a revealed place, the fortress does not.
    const added = diff.added.map((a) => a.key)
    expect(added).not.toContain('obstacle:north-wall')
    for (const a of diff.added) expect(a.key.startsWith('obstacle:')).toBe(false)
  })
})

describe('sceneDiff — the same world', () => {
  it('is empty when nothing changed', () => {
    const model = scene(BEFORE)
    expect(sceneDiff(model, scene(BEFORE))).toEqual({
      added: [],
      removed: [],
      moved: [],
      revealed: [],
    })
  })

  it('an object appearing on ground already revealed appears without rising', () => {
    const before = scene(BEFORE)
    const after = scene(
      BEFORE.replace(
        'places:\n',
        `places:
  - id: well
    title: Колодец
    kind: building
    region: capital
`,
      ),
    )
    const diff = sceneDiff(before, after)
    expect(diff.added).toContainEqual({ key: 'place:well', rises: false })
    expect(diff.revealed).toEqual([])
  })
})

describe('worldVersion', () => {
  it('is the same for the same file and differs for a changed one', () => {
    expect(worldVersion(world(BEFORE))).toBe(worldVersion(world(BEFORE)))
    expect(worldVersion(world(AFTER))).not.toBe(worldVersion(world(BEFORE)))
  })

  it('does not depend on the order keys were written in', () => {
    const w = world(BEFORE)
    const reordered = Object.fromEntries(Object.entries(w).reverse()) as unknown as World
    expect(worldVersion(reordered)).toBe(worldVersion(w))
  })
})
