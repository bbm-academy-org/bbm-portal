import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { render, waitFor } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

import {
  buildScene,
  currentStatuses,
  parseWorld,
  boxesOverlap,
  distanceToSegment,
  footprintOf,
  problemCount,
  REGION_PX,
  ROAD_CLEARANCE,
  SCENE_CELL,
  SCENE_TILT,
  sceneryBox,
  spreadAxis,
  wayLines,
  type SceneModel,
  type SceneSprite,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'

// The page's canvas host without Phaser: what it asks of the scene is recorded.
const setModel = vi.fn()
const createWorldGame = vi.fn(() => ({
  game: { destroy: () => undefined },
  control: { setModel, setFocus: () => undefined },
}))
vi.mock('@/modules/world/view/phaser-scene', () => ({ createWorldGame }))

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
/**
 * The same world in the old format (regions carry `road` and `fog`, #668): the
 * region fog cases read it until the derived fog (#671) replaces the region
 * flag — the new format has no fog key.
 */
const LEGACY = readFileSync(
  join(process.cwd(), 'tests/fixtures/world/example-legacy.yaml'),
  'utf8',
).replace(/\r\n/g, '\n')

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
  return buildScene(world, layout, currentStatuses(world, saved), NOW)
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
    const columns = spreadAxis([3, 4], SCENE_CELL, 2000)
    const rows = spreadAxis([3, 4], SCENE_CELL * SCENE_TILT, 2000)
    expect(columns.get(4)! - columns.get(3)!).toBe(SCENE_CELL)
    expect(rows.get(4)! - rows.get(3)!).toBeCloseTo(SCENE_CELL * SCENE_TILT)
  })

  it('maps the used grid lines of a region around its centre, in order, with no holes for empty lines', () => {
    const axis = spreadAxis([0, 3, 3, 7], 400, 2200)
    expect([...axis.keys()]).toEqual([0, 3, 7])
    expect(axis.get(0)).toBe(-400)
    expect(axis.get(3)).toBe(0)
    expect(axis.get(7)).toBe(400)
    // A single line stands at the centre.
    expect(spreadAxis([5], 400, 2200).get(5)).toBe(0)
  })

  it('compresses a crowded axis to fit the region, never below a pitch wider than any object (EARS-823)', () => {
    const axis = spreadAxis([0, 1, 2, 3, 4, 5, 6, 7], 400, 2200)
    const offsets = [...axis.values()]
    expect(offsets[7] - offsets[0]).toBeLessThanOrEqual(2240)
    for (let i = 1; i < offsets.length; i += 1) {
      expect(offsets[i] - offsets[i - 1]).toBeGreaterThanOrEqual(300)
    }
    const model = scene()
    for (const s of model.sprites.filter((x) => x.kind !== 'part')) {
      expect(s.width).toBeLessThan(320)
    }
  })

  it("spreads a region's objects over its own ground, centred on it, not packed into a corner", () => {
    const model = scene()
    for (const region of model.regions) {
      const own = model.sprites.filter(
        (s) =>
          (s.kind === 'place' ||
            s.kind === 'obstacle' ||
            s.kind === 'goal' ||
            s.kind === 'conveyor') &&
          s.x >= region.x &&
          s.x <= region.x + region.width &&
          s.y >= region.y &&
          s.y <= region.y + region.height,
      )
      if (own.length === 0) continue
      const xs = own.map((s) => s.x)
      const middle = (Math.min(...xs) + Math.max(...xs)) / 2
      expect(Math.abs(middle - (region.x + region.width / 2))).toBeLessThan(1)
      for (const s of own) {
        expect(s.y - 260).toBeGreaterThan(region.y)
        expect(s.y + 60).toBeLessThan(region.y + region.height)
      }
    }
    expect(REGION_PX.width).toBeGreaterThan(2000)
  })

  it('no two name tags of one row can meet: neighbouring objects stand further apart than a wrapped tag is wide', () => {
    const model = scene()
    // Objects only: characters' name tags have their own rule (world-characters.spec.ts).
    const labelled = model.sprites.filter(
      (s) => s.label && !s.hidden && s.kind !== 'goal' && s.kind !== 'character',
    )
    for (const a of labelled) {
      for (const b of labelled) {
        if (a === b || Math.abs(a.y - b.y) > 1) continue
        // A tag is at most 270 px of text + 28 px of pill; the column pitch is wider.
        expect(Math.abs(a.x - b.x)).toBeGreaterThan(300)
      }
    }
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
    // A `gate` place and the empty chair have no art yet → placeholders (#648 review),
    // which the scene paints as the meaning's style-B stand-in.
    const chair = one(scene(), 'release-launch', 'chair')
    expect(chair.placeholder).toBe(true)
    expect(chair.art).toBe('item/empty-chair')
    const workshop = one(scene(), 'client-workshop')
    expect(workshop.art).toMatch(/^place\/[a-z]+\/unlit$/)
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
    const model = scene({}, LEGACY)
    expect(model.regions.find((r) => r.id === 'partner-land')!.fogged).toBe(true)
    const wall = one(model, 'partner-wall')
    expect(wall.look).toBe('silhouette')
    expect(wall.hidden).toBe(false)
    expect(wall.label).toBeUndefined()
  })

  it('EARS-835: inside fog everything that is not a closed obstacle or a goal is hidden', () => {
    const source = LEGACY.replace(
      '  - id: studio\n    title: Студия\n    kind: studio\n    region: next-stage',
      '  - id: studio\n    title: Студия\n    kind: studio\n    region: next-stage\n  - id: lodge\n    title: Сторожка\n    kind: building\n    region: partner-land',
    )
    const model = scene({}, source)
    expect(one(model, 'lodge').hidden).toBe(true)
  })

  it('EARS-835: the fog lifts once a current work in the region has started', () => {
    const source = LEGACY.replace(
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
    const wall = one(scene({ 'partner-key': 'done' }, LEGACY), 'partner-wall')
    expect(wall.hidden).toBe(true)
  })

  it('EARS-836: a road runs from the capital to the end region of each road, and only to those', () => {
    const model = scene()
    const capital = model.regions.find((r) => r.capital)!
    expect(model.roads.map((r) => r.region).sort()).toEqual(
      ['client-land', 'next-stage', 'partner-land'].sort(),
    )
    const inside = (p: { x: number; y: number }, r: typeof capital) =>
      p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height
    for (const road of model.roads) {
      expect(inside(road.points[0], capital)).toBe(true)
      expect(
        inside(
          road.points[road.points.length - 1],
          model.regions.find((r) => r.id === road.region)!,
        ),
      ).toBe(true)
    }
  })

  it('the places of a region stand along its streets, which meet the roads', () => {
    const model = scene()
    // A place's street runs along the front of its yard — the ground in front of
    // the base where its people can stand, sized from the file (#641).
    for (const s of model.sprites.filter((x) => x.kind === 'place' && !x.hidden)) {
      const near = model.streets.some((st) => distanceToSegment(s, st.from, st.to) < 300)
      expect(near, s.objectId).toBe(true)
    }
    // Each road starts on a capital street, never in the grass beside one (#669).
    const capital = model.regions.find((r) => r.capital)!
    for (const road of model.roads) {
      const [p] = road.points
      const meets = model.streets.some(
        (st) => st.region === capital.id && distanceToSegment(p, st.from, st.to) < 1,
      )
      expect(meets, road.id).toBe(true)
    }
  })

  it('grows trees and bushes on free ground: never on an object or its tag, never on a road, never in fog', () => {
    const model = scene()
    expect(model.scenery.length).toBeGreaterThan(40)
    const lines = wayLines(model.roads, model.streets)
    for (const tree of model.scenery) {
      const box = sceneryBox(tree)
      for (const s of model.sprites) expect(boxesOverlap(footprintOf(s), box)).toBe(false)
      for (const [a, b] of lines) {
        expect(distanceToSegment({ x: tree.x, y: tree.y }, a, b)).toBeGreaterThan(ROAD_CLEARANCE)
      }
      for (const r of model.regions.filter((x) => x.fogged)) {
        const inRegion =
          tree.x > r.x && tree.x < r.x + r.width && tree.y > r.y && tree.y < r.y + r.height
        expect(inRegion).toBe(false)
      }
    }
    // The same file grows the same wood.
    expect(scene().scenery).toEqual(model.scenery)
  })

  it('the first view frames the capital and the start of its first road', () => {
    const model = scene()
    const capital = model.regions.find((r) => r.capital)!
    const f = model.frame
    for (const s of model.sprites.filter(
      (x) =>
        x.kind === 'place' && x.x < capital.x + capital.width && x.y < capital.y + capital.height,
    )) {
      expect(s.x).toBeGreaterThanOrEqual(f.x)
      expect(s.x).toBeLessThanOrEqual(f.x + f.width)
    }
    expect(capital.landmark).toBeDefined()
    expect(model.start).toEqual({ x: f.x + f.width / 2, y: f.y + f.height / 2 })
    // Small enough to open at a readable zoom on a 1440×900 screen.
    expect(f.width).toBeLessThan(2400)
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

describe('things lying at places never land on each other', () => {
  it('keys, documents and empty chairs of neighbouring places keep apart', () => {
    const fixture = readFileSync(
      join(process.cwd(), 'tests/fixtures/world/stand-mini.yaml'),
      'utf8',
    )
    for (const model of [scene(), scene({}, fixture)]) {
      const lying = model.sprites.filter((s) => s.kind === 'key' || s.kind === 'chair')
      for (const a of lying) {
        for (const b of lying) {
          if (a === b) continue
          expect(Math.hypot(a.x - b.x, a.y - b.y), a.key + ' / ' + b.key).toBeGreaterThan(60)
        }
      }
    }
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

describe('a live poll with nothing changed (EARS-871, #667)', () => {
  it('builds the very same model 30 s later', () => {
    const { world, layout } = load()
    const saved = new Map<string, StatusRecord>([
      ['line-belt', { status: 'in_progress', changedAt: new Date('2026-11-20T09:00:00Z') }],
    ])
    const first = buildScene(world, layout, currentStatuses(world, saved), NOW)
    const later = new Date(NOW.getTime() + 30_000)
    const second = buildScene(world, layout, currentStatuses(world, saved), later)
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
  })

  it('so the page does not repaint the scene for it; a changed model repaints it once', async () => {
    const { world, layout } = load()
    const model = (statuses: Map<string, StatusRecord>) =>
      buildScene(world, layout, currentStatuses(world, statuses), NOW)
    const { default: WorldScene } = await import('@/modules/world/view/WorldScene')
    const props = { focus: null, onPick: () => undefined }
    const view = render(React.createElement(WorldScene, { model: model(new Map()), ...props }))
    await waitFor(() => expect(createWorldGame).toHaveBeenCalledTimes(1))

    // A poll hands a new, equal model object.
    view.rerender(React.createElement(WorldScene, { model: model(new Map()), ...props }))
    expect(setModel).not.toHaveBeenCalled()

    const changed = new Map<string, StatusRecord>([
      ['line-belt', { status: 'in_progress', changedAt: new Date('2026-11-20T09:00:00Z') }],
    ])
    view.rerender(React.createElement(WorldScene, { model: model(changed), ...props }))
    view.rerender(React.createElement(WorldScene, { model: model(changed), ...props }))
    expect(setModel).toHaveBeenCalledTimes(1)
    view.unmount()
  })
})
