// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildScene,
  currentStatuses,
  parseWorld,
  type SceneModel,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'
import {
  LOOKS,
  meaningKey,
  meaningOfPlace,
  missingArt,
  SPRITES,
  spriteFor,
  type Meaning,
  type Pose,
} from '@/lib/world/catalogue'
import {
  ART_ASPECT,
  BUILDING_RISE,
  CASTLE_ART,
  CASTLE_BOX,
  figureWidth,
  obstacleWidth,
  spriteBox,
} from '@/lib/world/scene'

import { revealEverything } from './fixtures/world-reveal'

/**
 * The second art sheet (spec 633 slice 4b, #636): every new sprite has its one
 * meaning (EARS-840), nothing a real world needs still resolves to a
 * placeholder (EARS-832), and the new art stands at the scale of sheet B.
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const WORLDS: Record<string, string> = {
  example: read('content/world/example.yaml'),
  'stand-acceptance': read('tests/fixtures/world/stand-acceptance.yaml'),
  'stand-roads': read('tests/fixtures/world/stand-roads.yaml'),
  'stand-mini': read('tests/fixtures/world/stand-mini.yaml'),
  'bbm-production': read('tests/fixtures/world/bbm-production.yaml'),
  'three-roads': read('tests/fixtures/world/three-roads.yaml'),
}
const NOW = new Date('2026-12-01T12:00:00Z')

function load(source: string): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}

/**
 * Every meaning a world file can ever ask the scene to draw, whatever its
 * statuses: each place in each state, each obstacle closed and open with its
 * side-on line, the keys and letters, the empty chair, every person in every
 * action, the capital's castle.
 */
function meaningsOf(world: World): Meaning[] {
  const out: Meaning[] = [{ kind: 'landmark', landmark: 'castle' }]
  for (const place of world.places) {
    for (const state of ['lit', 'unlit'] as const) out.push(meaningOfPlace(place.kind, state))
    if (place.construction) out.push(meaningOfPlace(place.kind, 'construction'))
  }
  for (const obstacle of world.obstacles) {
    for (const state of ['closed', 'open'] as const) {
      out.push({ kind: 'obstacle', obstacle: obstacle.kind, state })
    }
    out.push({ kind: 'item', item: obstacle.kind === 'wall' ? 'document' : 'key' })
    if (obstacle.kind !== 'barrier') {
      out.push({ kind: 'obstacle-line', obstacle: obstacle.kind, piece: 'run' })
    }
    if (obstacle.kind === 'wall')
      out.push({ kind: 'obstacle-line', obstacle: 'wall', piece: 'end' })
  }
  if (world.works.some((w) => !w.person)) out.push({ kind: 'item', item: 'empty-chair' })
  const poses: Pose[] = [
    'stand',
    'kneel',
    'carry',
    'wait',
    'asleep',
    'buried-parts',
    'buried-papers',
  ]
  for (const person of world.people) {
    for (const pose of poses) out.push({ kind: 'character', look: person.look, pose })
  }
  return out
}

describe('the second sheet in the catalogue (#636, EARS-840)', () => {
  const sprite = (meaning: Meaning) =>
    SPRITES.find((s) => meaningKey(s.meaning) === meaningKey(meaning))?.sprite

  it('maps each new sprite to exactly one meaning', () => {
    const expected: Array<[string, Meaning]> = [
      ['look-a-wait', { kind: 'character', look: 'a', pose: 'wait' }],
      ['look-a-asleep', { kind: 'character', look: 'a', pose: 'asleep' }],
      ['look-b-kneel', { kind: 'character', look: 'b', pose: 'kneel' }],
      ['look-b-carry', { kind: 'character', look: 'b', pose: 'carry' }],
      ['look-b-wait', { kind: 'character', look: 'b', pose: 'wait' }],
      ['look-b-asleep', { kind: 'character', look: 'b', pose: 'asleep' }],
      ['doctor-kneel', { kind: 'character', look: 'doctor', pose: 'kneel' }],
      ['doctor-carry', { kind: 'character', look: 'doctor', pose: 'carry' }],
      ['doctor-wait', { kind: 'character', look: 'doctor', pose: 'wait' }],
      ['doctor-asleep', { kind: 'character', look: 'doctor', pose: 'asleep' }],
      ['factory-lit', { kind: 'place', place: 'factory', state: 'lit' }],
      ['factory-unlit', { kind: 'place', place: 'factory', state: 'unlit' }],
      ['studio-lit', { kind: 'place', place: 'studio', state: 'lit' }],
      ['studio-unlit', { kind: 'place', place: 'studio', state: 'unlit' }],
      ['town-lit', { kind: 'place', place: 'town', state: 'lit' }],
      ['town-unlit', { kind: 'place', place: 'town', state: 'unlit' }],
      ['gate-lit', { kind: 'place', place: 'gate', state: 'lit' }],
      ['gate-unlit', { kind: 'place', place: 'gate', state: 'unlit' }],
      ['building-lit', { kind: 'place', place: 'building', state: 'lit' }],
      ['building-unlit', { kind: 'place', place: 'building', state: 'unlit' }],
      ['building-construction', { kind: 'place', place: 'building', state: 'construction' }],
      ['castle', { kind: 'landmark', landmark: 'castle' }],
      ...LOOKS.flatMap((look) =>
        (['buried-parts', 'buried-papers'] as const).map(
          (pose) =>
            [
              `${look === 'doctor' ? 'doctor' : `look-${look}`}-${pose}`,
              { kind: 'character', look, pose },
            ] as [string, Meaning],
        ),
      ),
      ['fortress-guarded', { kind: 'obstacle', obstacle: 'wall', state: 'closed' }],
      ['fence-gate-open', { kind: 'obstacle', obstacle: 'fence', state: 'open' }],
      ['empty-chair', { kind: 'item', item: 'empty-chair' }],
      ['fence-run', { kind: 'obstacle-line', obstacle: 'fence', piece: 'run' }],
      ['wall-run', { kind: 'obstacle-line', obstacle: 'wall', piece: 'run' }],
      ['wall-tower', { kind: 'obstacle-line', obstacle: 'wall', piece: 'end' }],
    ]
    expect(expected).toHaveLength(34)
    for (const [name, meaning] of expected) expect(sprite(meaning), meaningKey(meaning)).toBe(name)
  })

  it('a place of any kind under construction is the one construction site (EARS-839)', () => {
    for (const kind of ['factory', 'studio', 'town', 'gate', 'building'] as const) {
      expect(meaningKey(meaningOfPlace(kind, 'construction'))).toBe('place/building/construction')
    }
  })
})

describe('EARS-832: no world draws a placeholder once the second sheet is in (#636)', () => {
  const missing = new Set(missingArt().map(meaningKey))

  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: no meaning the file can ask for is missing art`, () => {
      const { world } = load(source)
      const needed = [...new Set(meaningsOf(world).map(meaningKey))]
      expect(needed.filter((key) => missing.has(key))).toEqual([])
    })
  }

  it('what is still missing is never drawn: tiles (the ground is painted by code) and the doctor walking', () => {
    expect([...missing].sort()).toEqual([
      'character/doctor/walk',
      'tile/fence-corner',
      'tile/ground',
      'tile/road',
    ])
  })

  type Seed = Record<string, WorkStatus | [WorkStatus, number]>
  const sceneOf = (source: string, seed: (world: World) => Seed): SceneModel => {
    const { world, layout } = load(source)
    const saved = new Map<string, StatusRecord>(
      Object.entries(seed(world)).map(([id, v]) => {
        const [status, age] = Array.isArray(v) ? v : [v, 1]
        return [id, { status, changedAt: new Date(NOW.getTime() - age * 86_400_000).toISOString() }]
      }),
    )
    return buildScene(world, layout, currentStatuses(world, saved), NOW, revealEverything(layout))
  }
  const all = (status: WorkStatus | [WorkStatus, number]) => (world: World) =>
    Object.fromEntries(world.works.map((w) => [w.id, status]))
  const STATES: Record<string, (world: World) => Seed> = {
    'nothing started': () => ({}),
    'everything at work (overloaded)': all('in_progress'),
    'everything waiting': all('waiting'),
    'everything stale': all(['in_progress', 60]),
    'everything done': all('done'),
  }

  for (const [name, source] of Object.entries(WORLDS)) {
    for (const [state, seed] of Object.entries(STATES)) {
      it(`${name}, ${state}: every sprite the scene draws is real art`, () => {
        const m = sceneOf(source, seed)
        // (A goal is a flag drawn by code, a loose conveyor only its parts: no image of their own.)
        const placeholders = m.sprites.filter((s) => s.placeholder)
        expect(placeholders.map((s) => `${s.key} → ${s.art}`)).toEqual([])
      })
    }
  }
})

describe('the second sheet stands at sheet B’s scale (#636)', () => {
  const height = (look: (typeof LOOKS)[number], pose: Pose) =>
    figureWidth(look, pose) * ART_ASPECT[`character/${look}/${pose}`]

  it('each look waits as tall as it stands (its 2a/2d figures share that scale)', () => {
    for (const look of LOOKS) {
      expect(Math.abs(height(look, 'wait') - height(look, 'stand')), look).toBeLessThan(1.5)
    }
  })

  it('kneeling, carrying, asleep and buried figures are no taller than the look standing', () => {
    for (const look of LOOKS) {
      const stand = height(look, 'stand')
      for (const pose of ['kneel', 'carry', 'asleep', 'buried-parts', 'buried-papers'] as const) {
        const h = height(look, pose)
        expect(h, `${look}/${pose}`).toBeGreaterThan(stand * 0.6)
        expect(h, `${look}/${pose}`).toBeLessThan(stand * 1.1)
      }
    }
  })

  it('buildings keep the size of the drawings they replace; the castle is bigger than every building', () => {
    const m = sceneOf(WORLDS['bbm-production'])
    const places = m.sprites.filter((s) => s.kind === 'place')
    expect(places.length).toBeGreaterThan(3)
    const castleHeight = CASTLE_ART.width * ART_ASPECT['landmark/castle']
    expect(castleHeight).toBeLessThanOrEqual(-CASTLE_BOX.top + 0.5)
    expect(CASTLE_ART.width).toBeLessThanOrEqual(CASTLE_BOX.right - CASTLE_BOX.left)
    for (const p of places) {
      const box = spriteBox(p)
      // at most BUILDING_RISE over the footprint (the widest kind, a factory: 300 × 260/300)
      expect(box.bottom - box.top, p.key).toBeLessThanOrEqual(260 * BUILDING_RISE + 0.5)
      expect(box.right - box.left, p.key).toBeGreaterThan(180)
      expect(box.right - box.left, p.key).toBeLessThan(CASTLE_ART.width)
      // the capital's own buildings stand lower than its castle
      if (p.art.startsWith('place/building/')) {
        expect(box.bottom - box.top, p.key).toBeLessThan(castleHeight)
      }
    }
  })

  function sceneOf(source: string): SceneModel {
    const { world, layout } = load(source)
    return buildScene(
      world,
      layout,
      currentStatuses(world, new Map()),
      NOW,
      revealEverything(layout),
    )
  }

  // review of #724: an obstacle's two states are one object, drawn at one size
  it('the open fence gate stands as tall as the locked one; the guarded fortress as wide as the open one', () => {
    const height = (obstacle: 'fence' | 'wall', state: 'open' | 'closed') =>
      obstacleWidth(obstacle, state) * ART_ASPECT[`obstacle/${obstacle}/${state}`]
    expect(Math.abs(height('fence', 'open') - height('fence', 'closed'))).toBeLessThan(1.5)
    const open = obstacleWidth('wall', 'open')
    expect(Math.abs(obstacleWidth('wall', 'closed') - open) / open).toBeLessThan(0.05)
  })

  it('the castle and the obstacle lines resolve to their art', () => {
    expect(spriteFor({ kind: 'landmark', landmark: 'castle' })).toEqual({
      src: '/p/world/castle.png',
      placeholder: false,
    })
    expect(CASTLE_ART.src).toBe('/p/world/castle.png')
  })
})
