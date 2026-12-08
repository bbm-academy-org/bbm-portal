import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { render, waitFor } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

import {
  buildScene,
  currentStatuses,
  parseWorld,
  placeWorld,
  ART_ASPECT,
  boxesOverlap,
  distanceToSegment,
  footprintOf,
  growForest,
  problemCount,
  REGION_PX,
  ROAD_CLEARANCE,
  ROAD_HALF,
  SCENE_CELL,
  SCENE_TILT,
  sceneryBox,
  lineOffset,
  ROW_PITCH,
  REGION_SIZE,
  spriteBox,
  wayLines,
  sceneDiff,
  type SceneDiff,
  type SceneModel,
  type SceneSprite,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'
import { CONVEYOR_PART_IDS } from '@/lib/world/catalogue'

// The page's canvas host without Phaser: what it asks of the scene is recorded.
const setModel = vi.fn()
const createWorldGame = vi.fn(() => ({
  game: { destroy: () => undefined },
  control: { setModel, setFocus: () => undefined },
}))
vi.mock('@/modules/world/view/phaser-scene', () => ({ createWorldGame }))

import { revealEverything } from './fixtures/world-reveal'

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
/** A world file of `tests/fixtures/world/`, line endings normalised. */
function fixture(name: string): string {
  return readFileSync(join(process.cwd(), `tests/fixtures/world/${name}.yaml`), 'utf8').replace(
    /\r\n/g,
    '\n',
  )
}
function load(source = EXAMPLE): { world: World; layout: WorldLayout } {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return { world: parsed.world, layout: parsed.layout }
}

const NOW = new Date('2026-12-01T12:00:00Z')

/**
 * The scene on ground revealed everywhere: the drawing rules below apply on
 * revealed ground (spec 633 §D), so they are read on every object whatever the
 * statuses. The derived fog is `world-fog.spec.ts`; `fogged` here builds on it.
 */
function scene(statuses: Record<string, WorkStatus> = {}, source = EXAMPLE): SceneModel {
  const { world, layout } = load(source)
  const saved = new Map<string, StatusRecord>(
    Object.entries(statuses).map(([id, status]) => [id, { status, changedAt: NOW }]),
  )
  return buildScene(world, layout, currentStatuses(world, saved), NOW, revealEverything(layout))
}

/** The scene on the ground the statuses reveal (#671). */
function fogged(statuses: Record<string, WorkStatus> = {}, source = EXAMPLE): SceneModel {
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
  it('EARS-831: draws the world top-down with a slight tilt — the things lying at a place are foreshortened', () => {
    expect(SCENE_TILT).toBeGreaterThan(0.6)
    expect(SCENE_TILT).toBeLessThan(1)
  })

  it('every line of a region’s 8×8 grid has its fixed place, used or not — columns SCENE_CELL apart, rows ROW_PITCH apart, centred on the region (#699)', () => {
    for (const pitch of [SCENE_CELL, ROW_PITCH]) {
      const offsets = Array.from({ length: REGION_SIZE }, (_, line) => lineOffset(line, pitch))
      for (let i = 1; i < offsets.length; i += 1) expect(offsets[i] - offsets[i - 1]).toBe(pitch)
      expect(offsets[0] + offsets[REGION_SIZE - 1]).toBe(0)
    }
    // A row holds an object, the yard in front of it and the street: rows are further apart than columns.
    expect(ROW_PITCH).toBeGreaterThan(SCENE_CELL)
    const { layout } = load()
    const model = scene()
    for (const s of model.sprites.filter((x) => x.kind === 'place' || x.kind === 'obstacle')) {
      const placed = layout.objects[s.objectId!]
      const region = model.regions.find((r) => r.id === placed.region)!
      expect(s.x - (region.x + region.width / 2), s.key).toBeCloseTo(
        lineOffset(placed.local.x, SCENE_CELL),
      )
    }
  })

  it('no object is wider than a column, so neighbouring cells never cover each other (EARS-823)', () => {
    const model = scene()
    for (const s of model.sprites.filter((x) => x.kind !== 'part')) {
      expect(s.width).toBeLessThan(SCENE_CELL - 80)
    }
  })

  it("a region's ground holds every line of its grid: every object, roof to street, stands on its own region", () => {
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
      for (const s of own) {
        expect(s.y - 260).toBeGreaterThan(region.y)
        expect(s.y + 60).toBeLessThan(region.y + region.height)
        expect(s.x - s.width / 2).toBeGreaterThan(region.x)
        expect(s.x + s.width / 2).toBeLessThan(region.x + region.width)
      }
    }
    expect(REGION_PX.width).toBeGreaterThanOrEqual((REGION_SIZE - 1) * SCENE_CELL + 400)
    expect(REGION_PX.height).toBeGreaterThanOrEqual((REGION_SIZE - 1) * ROW_PITCH + 500)
  })

  it('no two name tags of one row can meet: neighbouring objects stand further apart than a wrapped tag is wide', () => {
    const model = scene()
    // Objects only: characters' name tags have their own rule (world-characters.spec.ts).
    const labelled = model.sprites.filter(
      (s) => s.label && s.kind !== 'goal' && s.kind !== 'character',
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
  it('EARS-834: the capital and its buildings are always shown in full, whatever the statuses', () => {
    const model = fogged()
    const capital = model.regions.find((r) => r.capital)!
    expect(capital.plateRevealed).toBe(true)
    expect(one(model, 'town-hall').state).toBe('construction')
  })

  it('EARS-834: a goal is shown in full on its patch with its label, whatever the statuses', () => {
    const goal = one(fogged(), 'first-release', 'goal')
    expect(goal.look).toBe('full')
    expect(goal.label).toBe('Первый выпуск')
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
    // the base where its people can stand, sized from the file (#641). A road's
    // stop stands by its road and a short drive joins the two (#670); the
    // streets serve the rest.
    for (const s of model.sprites.filter((x) => x.kind === 'place')) {
      const ways = [
        ...model.roads.flatMap((r) => r.points.slice(1).map((p, i) => [r.points[i], p] as const)),
        ...model.streets.map((st) => [st.from, st.to] as const),
      ]
      const near = Math.min(...ways.map(([a, b]) => distanceToSegment(s, a, b)))
      expect(near, s.objectId).toBeLessThan(300)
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

  it('grows trees and bushes on free ground: never on an object or its tag, never on a road', () => {
    const model = scene()
    expect(model.scenery.length).toBeGreaterThan(40)
    const forest = growForest(model.forest, model.revealed)
    expect(forest.length).toBeGreaterThan(400)
    const lines = wayLines(model.roads, model.streets)
    for (const tree of [...model.scenery, ...forest]) {
      const box = sceneryBox(tree)
      for (const s of model.sprites) {
        // The forest of the bands and the gaps (EARS-828, #670) closes up to an
        // obstacle across its road — kept off the road by the clearance below —
        // and the people waiting there stand on the road in front of it.
        if ((tree.band || tree.wild) && (s.kind === 'obstacle' || s.kind === 'character')) continue
        expect(
          boxesOverlap(footprintOf(s), box),
          `${tree.kind} at ${tree.x},${tree.y} × ${s.key}`,
        ).toBe(false)
      }
      for (const [a, b] of lines) {
        // A band's wood closes in to the road's edge (#670); any other keeps its clearance.
        const clear = tree.band ? ROAD_HALF + 14 : ROAD_CLEARANCE
        expect(distanceToSegment({ x: tree.x, y: tree.y }, a, b)).toBeGreaterThan(clear)
      }
    }
    // The same file grows the same wood, and a status grows no other: the
    // forest's recipe holds nothing a status sets (#670).
    expect(scene().scenery).toEqual(model.scenery)
    expect(scene({ 'town-key': 'done', 'quality-check': 'waiting' }).forest).toEqual(model.forest)
  }, 30_000)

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
  function expectApart(model: SceneModel) {
    const lying = model.sprites.filter((s) => s.kind === 'key' || s.kind === 'chair')
    for (const a of lying) {
      for (const b of lying) {
        if (a === b) continue
        expect(Math.hypot(a.x - b.x, a.y - b.y), a.key + ' / ' + b.key).toBeGreaterThan(60)
      }
    }
  }

  it('keys, documents and empty chairs of neighbouring places keep apart', () => {
    expectApart(scene())
  })

  // #690: on the stand's roads chairs and a key at the road-stop place
  // `lessons-factory` landed on one point; production's world had two such pairs.
  it.each(['stand-mini', 'stand-acceptance', 'bbm-production'])(
    'the same on the %s world (#690)',
    (name) => {
      expectApart(scene({}, fixture(name)))
    },
  )
})

describe('placed sprites never overlap (#690, EARS-820)', () => {
  // Things lying at places, loose conveyor parts and people, on every world the
  // tests know: the example, both stand fixtures and production's geometry.
  const WORLDS: Array<[string, string]> = [
    ['example', EXAMPLE],
    ...['stand-mini', 'stand-acceptance', 'bbm-production'].map((name): [string, string] => [
      name,
      fixture(name),
    ]),
  ]
  const PLACED = new Set(['chair', 'key', 'part', 'character'])

  it.each(WORLDS)('no two of them cover one another on the %s world', (_, source) => {
    const placed = scene({}, source).sprites.filter((s) => PLACED.has(s.kind))
    expect(placed.length).toBeGreaterThan(5)
    const overlaps: string[] = []
    placed.forEach((a, i) => {
      for (const b of placed.slice(i + 1)) {
        if (boxesOverlap(spriteBox(a), spriteBox(b))) overlaps.push(a.key + ' / ' + b.key)
      }
    })
    expect(overlaps).toEqual([])
  })

  it('where things lie comes from the file: the same file gives the same spots', () => {
    for (const [, source] of WORLDS) {
      const spots = (m: SceneModel) =>
        m.sprites.filter((s) => PLACED.has(s.kind)).map((s) => [s.key, s.x, s.y])
      expect(spots(scene({}, source))).toEqual(spots(scene({}, source)))
    }
  })

  it('a key turning «готово» moves no other thing lying at its place', () => {
    const source = fixture('stand-mini')
    const before = scene({}, source)
    const after = scene({ 'nmo-accreditation': 'done' }, source)
    expect(after.sprites.some((s) => s.key === 'key:nmo-accreditation')).toBe(false)
    for (const s of after.sprites.filter((x) => x.kind === 'chair')) {
      const was = before.sprites.find((x) => x.key === s.key)!
      expect([s.x, s.y], s.key).toEqual([was.x, was.y])
    }
  })

  it('every conveyor part art has its height over width (the box the scene keeps apart)', () => {
    for (const part of CONVEYOR_PART_IDS) {
      const png = readFileSync(join(process.cwd(), 'public/p/world', `conveyor-part-${part}.png`))
      const ratio = png.readUInt32BE(20) / png.readUInt32BE(16)
      expect(ART_ASPECT[`conveyor-part/${part}`], part).toBeCloseTo(ratio, 2)
    }
  })

  describe('an assembled conveyor part never covers a loose one, whatever the mix (#695)', () => {
    // Production's conveyor as filed, and the same conveyor grown to 14, 20 and
    // 26 parts: from the 14th part on, the belt or a leg lies on the back line,
    // taller than the room the row left under it (`conveyorPartSpots`).
    const production = load(fixture('bbm-production'))
    const conveyor = production.world.works.find((w) => w.part_of)!.part_of!
    const filed = production.world.works.filter((w) => w.part_of === conveyor)
    const grown = (n: number): [string, { world: World; layout: WorldLayout }] => {
      const world: World = {
        ...production.world,
        works: [
          ...production.world.works,
          ...Array.from({ length: n - filed.length }, (_, i) => ({
            ...filed[1],
            id: `extra-part-${i + 1}`,
          })),
        ],
      }
      const placed = placeWorld(world)
      if (!placed.ok) throw new Error(placed.errors.join('\n'))
      return [`bbm-production, ${n} parts`, { world, layout: placed.layout }]
    }
    const WORLDS: Array<[string, { world: World; layout: WorldLayout }]> = [
      ['example', load(EXAMPLE)],
      ['bbm-production', production],
      ...[14, 20, 26].map(grown),
    ]

    it.each(WORLDS)(
      'on the %s world',
      (_, { world, layout }) => {
        const parts = world.works.filter((w) => w.part_of).map((w) => w.id)
        expect(parts.length).toBeGreaterThan(1)
        // Mixed statuses: every other part done (both ways), each part alone done,
        // each part alone loose, the first half done.
        const mixes: string[][] = [
          parts.filter((_, i) => i % 2 === 0),
          parts.filter((_, i) => i % 2 === 1),
          ...parts.map((id) => [id]),
          ...parts.map((id) => parts.filter((p) => p !== id)),
          parts.slice(0, Math.ceil(parts.length / 2)),
        ]
        const overlaps: string[] = []
        for (const done of mixes) {
          const saved = new Map<string, StatusRecord>(
            done.map((id) => [id, { status: 'done', changedAt: NOW }]),
          )
          const model = buildScene(
            world,
            layout,
            currentStatuses(world, saved),
            NOW,
            revealEverything(layout),
          )
          const sprites = model.sprites.filter((s) => s.kind === 'part')
          const assembled = sprites.filter((s) => s.state === 'in-place')
          const loose = sprites.filter((s) => s.state === 'loose')
          expect(assembled.length + loose.length, done.join(',')).toBe(parts.length)
          for (const a of assembled) {
            for (const b of loose) {
              if (boxesOverlap(spriteBox(a), spriteBox(b))) {
                overlaps.push(`${a.key} / ${b.key} (done: ${done.join(',')})`)
              }
            }
          }
        }
        expect(overlaps).toEqual([])
      },
      30_000,
    ) // a scene per mix: up to 55 builds of a world whose regions hold every grid line (#699)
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
    const props = { focus: null, onPick: () => undefined, version: 'v1' }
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

describe('a new world version animates its diff (EARS-872, #645)', () => {
  it('a status change repaints without a diff; a new version repaints with the diff and mirrors it', async () => {
    setModel.mockClear()
    createWorldGame.mockClear()
    const shed = (pin: string) =>
      EXAMPLE.replace(
        'places:\n',
        `places:\n  - id: shed\n    title: Сарай\n    kind: building\n    region: capital\n    pin: ${pin}\n`,
      )
    const { world, layout } = load(shed('[1, 4]'))
    const before = buildScene(world, layout, currentStatuses(world, new Map()), NOW)
    const { default: WorldScene } = await import('@/modules/world/view/WorldScene')
    const props = { focus: null, onPick: () => undefined }
    const view = render(React.createElement(WorldScene, { model: before, version: 'v1', ...props }))
    await waitFor(() => expect(createWorldGame).toHaveBeenCalledTimes(1))

    const started = buildScene(
      world,
      layout,
      currentStatuses(
        world,
        new Map([['line-belt', { status: 'in_progress', changedAt: NOW } as StatusRecord]]),
      ),
      NOW,
    )
    view.rerender(React.createElement(WorldScene, { model: started, version: 'v1', ...props }))
    expect(setModel).toHaveBeenCalledTimes(1)
    expect(setModel.mock.calls[0]).toHaveLength(1)

    const edited = load(shed('[4, 1]'))
    const moved = buildScene(
      edited.world,
      edited.layout,
      currentStatuses(
        edited.world,
        new Map([['line-belt', { status: 'in_progress', changedAt: NOW } as StatusRecord]]),
      ),
      NOW,
    )
    view.rerender(React.createElement(WorldScene, { model: moved, version: 'v2', ...props }))
    expect(setModel).toHaveBeenCalledTimes(2)
    const [, diff] = setModel.mock.calls[1] as [SceneModel, SceneDiff]
    expect(diff).toEqual(sceneDiff(started, moved))
    expect(diff.moved.map((m) => m.key)).toContain('place:shed')
    const host = view.container.querySelector<HTMLElement>('[data-world-scene]')!
    expect(host.dataset.diff).toContain('place:shed')

    // A status change after it is not a new version: the mirror no longer names that diff.
    const restarted = buildScene(
      edited.world,
      edited.layout,
      currentStatuses(edited.world, new Map()),
      NOW,
    )
    view.rerender(React.createElement(WorldScene, { model: restarted, version: 'v2', ...props }))
    expect(setModel).toHaveBeenCalledTimes(3)
    expect(setModel.mock.calls[2]).toHaveLength(1)
    expect(host.dataset.diff).toBeUndefined()
    view.unmount()
  })
})
