import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildScene,
  currentStatuses,
  parseWorld,
  problemCount,
  project,
  SCENE_CELL,
  SCENE_TILT,
  type SceneModel,
  type SceneSprite,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'

/**
 * The world → scene mapping of slice 6a (spec 633 §D/§E, #640): what the
 * Phaser scene draws, as plain data. The scene itself only paints this model,
 * so every «the scene shall draw …» clause that is a fact about WHAT is drawn
 * is asserted here; how a pixel looks is the screenshots' job.
 */

// Line endings normalised: a Windows checkout may carry CRLF, and the cases below splice the text.
const EXAMPLE = readFileSync(join(process.cwd(), 'content/world/example.yaml'), 'utf8').replace(
  /\r\n/g,
  '\n',
)

function load(source = EXAMPLE): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}

const NOW = new Date('2026-12-01T12:00:00Z')

function scene(statuses: Record<string, WorkStatus> = {}, source = EXAMPLE): SceneModel {
  const { world, layout } = load(source)
  const saved = new Map<string, StatusRecord>(
    Object.entries(statuses).map(([id, status]) => [id, { status, changedAt: NOW }]),
  )
  return buildScene(world, layout, currentStatuses(world, saved))
}

const spritesOf = (model: SceneModel, objectId: string): SceneSprite[] =>
  model.sprites.filter((s) => s.objectId === objectId)

const one = (model: SceneModel, objectId: string, kind?: SceneSprite['kind']): SceneSprite => {
  const found = spritesOf(model, objectId).filter((s) => !kind || s.kind === kind)
  expect(found, `${objectId} ${kind ?? ''}`).toHaveLength(1)
  return found[0]
}

describe('the scene projection (EARS-831)', () => {
  it('EARS-831: draws the world top-down with a slight tilt — rows are foreshortened, columns are not', () => {
    expect(SCENE_TILT).toBeGreaterThan(0.6)
    expect(SCENE_TILT).toBeLessThan(1)
    const a = project({ x: 0, y: 0 })
    const right = project({ x: 1, y: 0 })
    const down = project({ x: 0, y: 1 })
    expect(right.x - a.x).toBe(SCENE_CELL)
    expect(down.y - a.y).toBeCloseTo(SCENE_CELL * SCENE_TILT)
  })

  it('EARS-831: objects further down the map are drawn in front (depth follows the screen row)', () => {
    const model = scene()
    for (const s of model.sprites) expect(s.depth).toBeCloseTo(s.y)
  })

  it('EARS-831/832: every object sprite is a style-B sprite or its style-matched placeholder under /p/world/', () => {
    const model = scene()
    for (const s of model.sprites) {
      if (s.src === '') {
        // A goal is a flag drawn by code; a loose conveyor is only its parts.
        expect(['goal', 'conveyor']).toContain(s.kind)
        continue
      }
      expect(s.src).toMatch(/^\/p\/world\/[a-z0-9-]+\.png$/)
    }
    // A `gate` place and the empty chair have no art yet → placeholders (#648 review).
    expect(one(scene(), 'release-launch', 'chair').placeholder).toBe(true)
  })
})

describe('regions, roads, fog, grey (EARS-834–837)', () => {
  it('EARS-834: the capital and its buildings are always shown in full', () => {
    const model = scene()
    const capital = model.regions.find((r) => r.capital)!
    expect(capital.fogged).toBe(false)
    expect(one(model, 'town-hall').look).not.toBe('silhouette')
    expect(one(model, 'town-hall').hidden).toBe(false)
  })

  it('EARS-834: a goal outside fogged regions is shown in full, with its label', () => {
    const goal = one(scene(), 'first-release', 'goal')
    expect(goal.look).toBe('full')
    expect(goal.hidden).toBe(false)
    expect(goal.label).toBe('Первый выпуск')
  })

  it('EARS-835: a fogged region with no started current work is covered, only closed obstacles and goals as silhouettes', () => {
    const model = scene()
    expect(model.regions.find((r) => r.id === 'partner-land')!.fogged).toBe(true)
    const wall = one(model, 'partner-wall')
    expect(wall.look).toBe('silhouette')
    expect(wall.hidden).toBe(false)
    expect(wall.label).toBeUndefined()
  })

  it('EARS-835: inside fog everything that is not a closed obstacle or a goal is hidden', () => {
    const source = EXAMPLE.replace(
      '  - id: studio\n    title: Студия\n    kind: studio\n    region: next-stage',
      '  - id: studio\n    title: Студия\n    kind: studio\n    region: next-stage\n  - id: lodge\n    title: Сторожка\n    kind: building\n    region: partner-land',
    )
    const model = scene({}, source)
    expect(one(model, 'lodge').hidden).toBe(true)
  })

  it('EARS-835: the fog lifts once a current work in the region has started', () => {
    const source = EXAMPLE.replace(
      '  - id: studio\n    title: Студия\n    kind: studio\n    region: next-stage',
      '  - id: studio\n    title: Студия\n    kind: studio\n    region: next-stage\n  - id: lodge\n    title: Сторожка\n    kind: building\n    region: partner-land',
    ).replace(
      '  - id: partner-key\n    title: Письмо партнёру\n    place: town-hall',
      '  - id: partner-key\n    title: Письмо партнёру\n    place: lodge',
    )
    expect(scene({}, source).regions.find((r) => r.id === 'partner-land')!.fogged).toBe(true)
    const lifted = scene({ 'partner-key': 'waiting' }, source)
    expect(lifted.regions.find((r) => r.id === 'partner-land')!.fogged).toBe(false)
    expect(one(lifted, 'partner-wall').look).toBe('full')
    expect(one(lifted, 'lodge').hidden).toBe(false)
  })

  it('EARS-835: an open obstacle inside fog is not drawn (only closed ones show as silhouettes)', () => {
    // The wall's key is in the capital, so «готово» opens it without lifting the fog.
    const wall = one(scene({ 'partner-key': 'done' }), 'partner-wall')
    expect(wall.hidden).toBe(true)
  })

  it('EARS-836: a road runs from the capital to each region that declares one, and only to those', () => {
    const model = scene()
    const capital = model.regions.find((r) => r.capital)!
    expect(model.roads.map((r) => r.region).sort()).toEqual(
      ['client-land', 'next-stage', 'partner-land', 'workshops'].sort(),
    )
    for (const road of model.roads) {
      expect(road.from).toEqual({ x: capital.cx, y: capital.cy })
    }
  })

  it('EARS-837: a later-stage region is grey, with its road and its objects', () => {
    const model = scene()
    expect(model.regions.find((r) => r.id === 'next-stage')!.later).toBe(true)
    expect(model.regions.find((r) => r.id === 'workshops')!.later).toBe(false)
    expect(model.roads.find((r) => r.region === 'next-stage')!.later).toBe(true)
    expect(one(model, 'studio').look).toBe('grey')
  })
})

describe('light and construction (EARS-838, EARS-839)', () => {
  it('EARS-838: a place with no active current work is unlit; an active one lights it', () => {
    expect(one(scene(), 'client-workshop').state).toBe('unlit')
    expect(one(scene(), 'client-workshop').look).toBe('unlit')
    expect(one(scene({ 'town-key': 'in_progress' }), 'client-workshop').state).toBe('lit')
    expect(one(scene({ 'town-key': 'delivering' }), 'client-workshop').look).toBe('full')
    // «готово» is not active: the light goes out again.
    expect(one(scene({ 'town-key': 'done' }), 'client-workshop').state).toBe('unlit')
  })

  it('EARS-839: a capital building under construction with a work not «готово» is a construction site', () => {
    expect(one(scene(), 'town-hall').state).toBe('construction')
    expect(one(scene({ 'hall-foundation': 'in_progress' }), 'town-hall').state).toBe('construction')
    expect(one(scene({ 'hall-foundation': 'done' }), 'town-hall').state).not.toBe('construction')
  })
})

describe('obstacles and keys (EARS-841, EARS-842, EARS-848)', () => {
  it('EARS-841: an obstacle is closed while any key work is not «готово» — including before any start', () => {
    expect(one(scene(), 'town-fence').state).toBe('closed')
    expect(one(scene(), 'town-fence').src).toBe('/p/world/fence-gate-locked.png')
    expect(one(scene({ 'quality-check': 'in_progress' }), 'quality-barrier').state).toBe('closed')
    expect(one(scene(), 'quality-barrier').src).toBe('/p/world/barrier-red.png')
  })

  it('EARS-842: an obstacle is open once all its key works are «готово»', () => {
    const open = scene({ 'quality-check': 'done', 'town-key': 'done' })
    expect(one(open, 'quality-barrier').state).toBe('open')
    expect(one(open, 'quality-barrier').src).toBe('/p/world/barrier-green.png')
    expect(one(open, 'town-fence').state).toBe('open')
  })

  it('EARS-848: each key work lies at its place as a key or a document until «готово», then is gone', () => {
    const closed = scene()
    const key = one(closed, 'town-key', 'key')
    const workshop = one(closed, 'client-workshop')
    expect(key.src).toBe('/p/world/key.png')
    expect(Math.abs(key.x - workshop.x)).toBeLessThan(SCENE_CELL)
    expect(Math.abs(key.y - workshop.y)).toBeLessThan(SCENE_CELL)
    // A wall's key is a document (a letter to the other side), drawn in the capital.
    expect(one(closed, 'partner-key', 'key').src).toBe('/p/world/document.png')
    expect(spritesOf(scene({ 'town-key': 'done' }), 'town-key')).toHaveLength(0)
  })
})

describe('goals, conveyors, empty chairs (EARS-844, EARS-846, EARS-826, EARS-847)', () => {
  it('EARS-844: a goal shows «k/n» of its recipe inputs', () => {
    expect(one(scene(), 'first-release', 'goal').progress).toEqual({ done: 0, total: 2 })
    expect(one(scene({ 'release-content': 'done' }), 'first-release', 'goal').progress).toEqual({
      done: 1,
      total: 2,
    })
  })

  it('EARS-846: a conveyor is loose parts with gaps, each «готово» part in its place', () => {
    const model = scene({ 'line-frame': 'done' })
    const parts = model.sprites.filter((s) => s.objectId === 'assembly-line' && s.kind === 'part')
    expect(parts).toHaveLength(2)
    const [frame, belt] = parts
    expect(frame.state).toBe('in-place')
    expect(belt.state).toBe('loose')
    expect(frame.src).toMatch(/^\/p\/world\/conveyor-part-[a-z0-9-]+\.png$/)
    // Loose parts are drawn apart, never touching (the #635 cut-notch note).
    expect(Math.hypot(frame.x - belt.x, frame.y - belt.y)).toBeGreaterThan(frame.width / 2)
    expect(one(model, 'assembly-line', 'conveyor').state).toBe('loose')
  })

  it('EARS-826: a conveyor whose parts are all «готово» is drawn assembled', () => {
    const model = scene({ 'line-frame': 'done', 'line-belt': 'done' })
    const conveyor = one(model, 'assembly-line', 'conveyor')
    expect(conveyor.state).toBe('assembled')
    expect(conveyor.src).toBe('/p/world/conveyor-assembled.png')
    expect(model.sprites.filter((s) => s.kind === 'part')).toHaveLength(0)
  })

  it('EARS-847: a work with no person is an empty chair at its place', () => {
    const model = scene()
    const chair = one(model, 'release-launch', 'chair')
    const town = one(model, 'client-town')
    expect(Math.abs(chair.x - town.x)).toBeLessThan(SCENE_CELL)
    // A work with a person has no chair.
    expect(spritesOf(model, 'release-content').filter((s) => s.kind === 'chair')).toHaveLength(0)
  })
})

describe('status colours stay off the scene (EARS-830)', () => {
  it('EARS-830: the scene model carries no status and no colour — nothing to paint a marker with', () => {
    const model = scene({ 'town-key': 'waiting', 'line-belt': 'in_progress' })
    const keys = new Set(model.sprites.flatMap((s) => Object.keys(s)))
    for (const forbidden of ['status', 'color', 'colour', 'tint', 'marker']) {
      expect(keys.has(forbidden)).toBe(false)
    }
    expect(JSON.stringify(model)).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })
})

describe('the «Что мешает» number on the top bar (its list is slice 6d)', () => {
  it('counts closed obstacles with a started key, waiting and stale works, overloaded people', () => {
    const { world } = load()
    const at = (status: WorkStatus, days = 0): StatusRecord => ({
      status,
      changedAt: new Date(NOW.getTime() - days * 86_400_000),
    })
    expect(problemCount(world, currentStatuses(world, new Map()), NOW)).toBe(0)
    const saved = new Map<string, StatusRecord>([
      ['town-key', at('in_progress')], // town-fence: closed with a started key → 1
      ['release-launch', at('waiting')], // waiting → 1
      ['line-belt', at('in_progress', 30)], // stale → 1
    ])
    expect(problemCount(world, currentStatuses(world, saved), NOW)).toBe(3)
  })
})
