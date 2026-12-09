// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  boxesOverlap,
  buildScene,
  cellBox,
  currentStatuses,
  parseWorld,
  REGION_PX,
  sceneryBox,
  type SceneBox,
  type SceneModel,
  type World,
  type WorldLayout,
} from '@/lib/world'

import { revealEverything } from './fixtures/world-reveal'
import { scenario10Before } from './fixtures/world-scenario-10'

/**
 * Less empty lawn, and a goal's patch as a square clearing (#719, spec 633
 * slice 14; EARS-831, 834). Every cell keeps its one fixed place on the scene
 * (#699 — `world-placement-stability.spec.ts`); what changes is how much
 * ground a region keeps round its grid, how far the capital's wood comes in,
 * and how much of a goal patch's ground the fog uncovers.
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const EXAMPLE = read('content/world/example.yaml')
const WORLDS: Record<string, string> = {
  example: EXAMPLE,
  'stand-roads': read('tests/fixtures/world/stand-roads.yaml'),
  'stand-acceptance': read('tests/fixtures/world/stand-acceptance.yaml'),
  'bbm-production': read('tests/fixtures/world/bbm-production.yaml'),
  'scenario 10 before': scenario10Before(EXAMPLE),
}
const NOW = new Date('2026-12-01T12:00:00Z')

function load(source: string): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}

const union = (boxes: readonly SceneBox[]): SceneBox => ({
  left: Math.min(...boxes.map((b) => b.left)),
  right: Math.max(...boxes.map((b) => b.right)),
  top: Math.min(...boxes.map((b) => b.top)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
})

describe('a region keeps less ground round its grid (#719)', () => {
  it('a region’s ground is smaller than the #713 one (3000 × 4210) on both axes', () => {
    expect(REGION_PX.width).toBeLessThan(3000)
    expect(REGION_PX.height).toBeLessThan(4210)
  })
})

describe('the capital is a clearing round its town (#719, EARS-831)', () => {
  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: outside its town the capital’s ground is wood, not open lawn`, () => {
      const { world, layout } = load(source)
      const model: SceneModel = buildScene(
        world,
        layout,
        currentStatuses(world, new Map()),
        NOW,
        revealEverything(layout),
      )
      const capital = model.regions.find((r) => r.capital)!
      const ground: SceneBox = {
        left: capital.x,
        right: capital.x + capital.width,
        top: capital.y,
        bottom: capital.y + capital.height,
      }
      const streets = model.streets.filter((st) => st.region === capital.id)
      const town = union(
        streets.map((st) => ({
          left: Math.min(st.from.x, st.to.x),
          right: Math.max(st.from.x, st.to.x),
          top: Math.min(st.from.y, st.to.y),
          bottom: Math.max(st.from.y, st.to.y),
        })),
      )
      // The ground below the town and the ground above it, inside the
      // capital's edge strip (where #713 already grew trees) and a clearing
      // away from the town: where #713 left open lawn.
      const inner = 300
      const bands: SceneBox[] = [
        { ...ground, top: town.bottom + inner, bottom: ground.bottom - inner },
        { ...ground, top: ground.top + inner, bottom: town.top - inner },
      ]
        .map((b) => ({ ...b, left: ground.left + inner, right: ground.right - inner }))
        .filter((b) => b.bottom - b.top > 300)
      expect(bands.length, 'open ground above or below the town').toBeGreaterThan(0)
      for (const band of bands) {
        const area = ((band.right - band.left) * (band.bottom - band.top)) / 1e6
        const trees = model.scenery.filter((t) => boxesOverlap(sceneryBox(t), band)).length
        // The wild wood's lattice grows about 15 per million px²; the roads
        // through the capital clear some of it. Open lawn grows none.
        expect(trees / area, `${capital.id} ${JSON.stringify(band)}`).toBeGreaterThan(6)
      }
    })
  }
})

describe('a goal’s patch reads as a square clearing (#719, EARS-834)', () => {
  it('a cell of the patch an object stands on keeps its whole ground, and the object is drawn (stand-roads: the doctors’ town under the pilot goal)', () => {
    const { world, layout } = load(WORLDS['stand-roads'])
    const statuses = currentStatuses(world, new Map())
    const model = buildScene(world, layout, statuses, NOW)
    const goal = layout.objects['obs-pilot']
    let checked = 0
    for (const [id, o] of Object.entries(layout.objects)) {
      if (Math.abs(o.x - goal.x) > 1 || Math.abs(o.y - goal.y) !== 1) continue
      const cell = model.revealed.find((c) => c.x === o.x && c.y === o.y)!
      const whole = cellBox(model.grid, { x: o.x, y: o.y })
      expect(cell.box.bottom - cell.box.top, id).toBeCloseTo(whole.bottom - whole.top, 0)
      const sprite = model.sprites.find((s) => s.objectId === id && s.kind !== 'character')
      expect(sprite, `${id} drawn`).toBeDefined()
      checked++
    }
    expect(checked, 'an object in the pilot goal’s patch, above or below its row').toBeGreaterThan(
      0,
    )
  })

  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: each goal’s patch, with nothing started, uncovers ground about as tall as it is wide`, () => {
      const { world, layout } = load(source)
      const model = buildScene(world, layout, currentStatuses(world, new Map()), NOW)
      let checked = 0
      for (const goal of world.goals) {
        const at = layout.objects[goal.id]
        const patch = model.revealed.filter(
          (c) => Math.abs(c.x - at.x) <= 1 && Math.abs(c.y - at.y) <= 1,
        )
        // A patch that meets the capital or another patch is not a lone
        // clearing; the rule is about the lone ones — nothing else revealed
        // within two cells of the goal.
        const around = model.revealed.filter(
          (c) => Math.abs(c.x - at.x) <= 2 && Math.abs(c.y - at.y) <= 2,
        )
        if (patch.length !== 9 || around.length !== 9) continue
        const box = union(patch.map((c) => c.box))
        const width = box.right - box.left
        const height = box.bottom - box.top
        expect(height / width, `${goal.id}: ${width} × ${height}`).toBeLessThanOrEqual(1.2)
        expect(height / width, `${goal.id}: ${width} × ${height}`).toBeGreaterThanOrEqual(0.8)
        checked++
      }
      expect(checked, 'goals with a lone patch').toBeGreaterThan(0)
    })
  }
})
