// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { stringify } from 'yaml'

import { buildScene, currentStatuses, parseWorld, type SceneModel } from '@/lib/world'

import { revealEverything } from './fixtures/world-reveal'

/**
 * The `roads` list and its validity rules (spec 633 «The world file», EARS-804,
 * 805, 806 except routing, 807, #668), and the one-release grace for the old
 * format: a file with no `roads` list keeps its region keys `road`/`fog`, each
 * `road: true` region read as a road with no stops («Format change of
 * 2026-12-02»). Every rejection names the road, the obstacle or the region in
 * Russian, with the line of the file.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')
const EXAMPLE = read('content/world/example.yaml')
const LEGACY_EXAMPLE = read('tests/fixtures/world/example-legacy.yaml')
const STAND_MINI = read('tests/fixtures/world/stand-mini.yaml')

/** The smallest new-format world: two roads, each obstacle a stop of one. */
function base() {
  return {
    regions: [
      { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
      { id: 'east', title: 'Восток', cell: [1, 0] },
      { id: 'south', title: 'Юг', cell: [0, 1] },
      { id: 'far', title: 'Даль', cell: [2, 0] },
    ] as Array<Record<string, unknown>>,
    people: [{ id: 'anna', name: 'Анна', look: 'a' }],
    places: [
      { id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' },
      { id: 'mill', title: 'Фабрика', kind: 'factory', region: 'east' },
      { id: 'farm', title: 'Ферма', kind: 'building', region: 'south' },
      { id: 'tower', title: 'Башня', kind: 'building', region: 'far' },
    ],
    obstacles: [
      { id: 'gate', title: 'Ворота', kind: 'fence', region: 'east' },
      { id: 'wall', title: 'Стена', kind: 'wall', region: 'south' },
    ],
    goals: [{ id: 'launch', title: 'Запуск', region: 'east' }],
    works: [
      { id: 'key', title: 'Ключ', place: 'mill', person: 'anna', opens: 'gate' },
      { id: 'key2', title: 'Ключ 2', place: 'hall', opens: 'wall' },
      { id: 'input', title: 'Вход', place: 'mill', fills: 'launch' },
    ],
    roads: [
      { id: 'east-road', to: 'launch', via: ['mill', 'gate'] },
      { id: 'south-road', to: 'south', via: ['farm', 'wall'] },
    ] as Array<Record<string, unknown>>,
  }
}

type W = ReturnType<typeof base>

function errorsOf(world: W | Record<string, unknown>): string[] {
  const result = parseWorld(stringify(world))
  if (result.ok) throw new Error('expected the file to be rejected')
  return result.errors
}

const joined = (world: W) => errorsOf(world).join('\n')

describe('the roads list — a valid new-format file', () => {
  it('a file with roads parses, keeping the stops in the file order', () => {
    const result = parseWorld(stringify(base()))
    expect(result.ok ? [] : result.errors).toEqual([])
    if (!result.ok) return
    expect(result.format).toBe('roads')
    expect(result.world.roads).toEqual([
      { id: 'east-road', to: 'launch', via: ['mill', 'gate'] },
      { id: 'south-road', to: 'south', via: ['farm', 'wall'] },
    ])
  })

  it('`via` defaults to the empty list; meaning and source are optional', () => {
    const w = base()
    w.roads.push({
      id: 'far-road',
      to: 'far',
      meaning: 'Дорога вдаль',
      source: { meeting: 'Планёрка', date: '2026-12-02' },
    })
    const result = parseWorld(stringify(w))
    expect(result.ok ? [] : result.errors).toEqual([])
    if (result.ok) expect(result.world.roads[2].via).toEqual([])
  })

  it('a road object is strict: an unknown key is rejected, naming the road', () => {
    const w = base()
    w.roads[0].through = ['mill']
    expect(joined(w)).toMatch(/дорога «east-road».*«through»/)
  })

  it('a road id shares the one id space of the file', () => {
    const w = base()
    w.roads[1].id = 'mill'
    expect(joined(w)).toMatch(/«mill».*повторяется/)
  })

  it('the public example is in the new format, valid, and every obstacle in it is a via stop', () => {
    const result = parseWorld(EXAMPLE)
    expect(result.ok ? [] : result.errors).toEqual([])
    if (!result.ok) return
    expect(result.format).toBe('roads')
    const stops = new Set(result.world.roads.flatMap((r) => r.via))
    expect(result.world.obstacles.length).toBeGreaterThan(0)
    for (const obstacle of result.world.obstacles) expect(stops.has(obstacle.id)).toBe(true)
  })
})

describe('EARS-804: what a road may end at and stop at', () => {
  it('a `to` that is not a goal or a region is rejected, naming the road and the id', () => {
    const w = base()
    w.roads[1].to = 'ghost'
    expect(joined(w)).toMatch(/строка \d+, дорога «south-road».*to «ghost»/)
  })

  it('a `to` that is a place is rejected, naming the road and the place', () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'farm', via: ['wall'] }
    expect(joined(w)).toMatch(/дорога «south-road».*to «farm».*место/)
  })

  it('a `to` that is the capital is rejected', () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'capital', via: ['wall'] }
    expect(joined(w)).toMatch(/дорога «south-road».*to «capital».*столиц/)
  })

  it('a via entry that is not a place, obstacle or goal is rejected, naming the road and the id', () => {
    const w = base()
    w.roads[1].via = ['wall', 'nowhere']
    expect(joined(w)).toMatch(/дорога «south-road».*via «nowhere»/)
    const r = base()
    r.roads[1].via = ['wall', 'far']
    expect(joined(r)).toMatch(/дорога «south-road».*via «far».*регион/)
  })

  it('a stop in the capital is rejected, naming the road and the stop', () => {
    const w = base()
    w.roads[1].via = ['hall', 'wall']
    expect(joined(w)).toMatch(/дорога «south-road».*«hall».*столиц/)
  })

  it('a road that lists a stop twice is rejected, naming the road and the stop', () => {
    const w = base()
    w.roads[0].via = ['mill', 'gate', 'mill']
    expect(joined(w)).toMatch(/дорога «east-road».*«mill».*дважды/)
  })

  it('a road that ends at one of its own via stops is rejected, naming the road and the stop', () => {
    const w = base()
    w.roads[0].via = ['mill', 'gate', 'launch']
    expect(joined(w)).toMatch(/дорога «east-road».*«launch».*конец/)
  })

  it('an object that is a stop of two roads is rejected, naming the object and both roads', () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'south', via: ['mill', 'wall'] }
    expect(joined(w)).toMatch(/«mill».*«east-road».*«south-road»/)
  })

  it('an obstacle that is a stop of two roads is reported by EARS-804, naming both roads', () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'south', via: ['wall', 'gate'] }
    expect(joined(w)).toMatch(/препятствие «gate».*остановка двух дорог.*«east-road».*«south-road»/)
  })

  it('an obstacle that ends one road and is a stop of another is reported by EARS-804, naming both roads', () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'gate', via: ['farm', 'wall'] }
    expect(joined(w)).toMatch(/препятствие «gate».*остановка двух дорог.*«east-road».*«south-road»/)
  })

  it('two stops in the capital, apart, are reported as capital stops only — not as stops out of order', () => {
    const w = base()
    w.places.push({ id: 'hall-2', title: 'Ратуша 2', kind: 'building', region: 'capital' })
    w.roads[1].via = ['hall', 'farm', 'hall-2', 'wall']
    const errors = joined(w)
    expect(errors).toMatch(/«south-road».*«hall».*столиц/)
    expect(errors).toMatch(/«south-road».*«hall-2».*столиц/)
    expect(errors).not.toMatch(/не подряд/)
  })

  it('a goal that is the end of one road and a stop of another is rejected, naming both roads', () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'south', via: ['wall', 'launch'] }
    expect(joined(w)).toMatch(/«launch».*«east-road».*«south-road»/)
  })
})

describe('EARS-805: every obstacle on exactly one road, never its end', () => {
  it('an obstacle that is a via stop of no road is rejected, naming the obstacle', () => {
    const w = base()
    w.roads[1].via = []
    expect(joined(w)).toMatch(/строка \d+, препятствие «wall».*не стоит ни на одной дороге/)
  })

  it("an obstacle that is a road's `to` is rejected, naming the obstacle and the road", () => {
    const w = base()
    w.roads[1] = { id: 'south-road', to: 'wall' }
    const errors = joined(w)
    expect(errors).toMatch(/препятствие «wall».*конец дороги «south-road»/)
  })
})

describe('EARS-806: one road per region, its stops in a region consecutive (routing is #669)', () => {
  it('a road whose stops in one region are not consecutive is rejected, naming the road and the region', () => {
    const w = base()
    w.roads[0] = { id: 'east-road', to: 'launch', via: ['mill', 'tower', 'gate'] }
    expect(joined(w)).toMatch(/дорога «east-road».*регионе «east».*подряд/)
  })

  it('the end counts: a road that leaves a region and ends back in it is rejected', () => {
    const w = base()
    w.roads[0] = { id: 'east-road', to: 'launch', via: ['mill', 'gate', 'tower'] }
    expect(joined(w)).toMatch(/дорога «east-road».*регионе «east».*подряд/)
  })

  it('two roads with stops in one region are rejected, naming both roads and the region', () => {
    const w = base()
    w.roads.push({ id: 'far-road', to: 'far', via: ['farm'] })
    w.roads[1] = { id: 'south-road', to: 'south', via: ['wall'] }
    expect(joined(w)).toMatch(
      /регион «south».*«south-road».*«far-road»|регион «south».*«far-road».*«south-road»/,
    )
  })

  it('two roads ending at one region are rejected, naming both roads and the region', () => {
    const w = base()
    w.roads.push({ id: 'second', to: 'south' })
    expect(joined(w)).toMatch(/регион «south».*«south-road».*«second»/)
  })
})

describe('EARS-807: the retired region keys in a file with a roads list', () => {
  it.each(['fog', 'road'])(
    'a region with `%s` is rejected, naming the region and the new rule',
    (key) => {
      const w = base()
      w.regions[1][key] = true
      const errors = joined(w)
      expect(errors).toMatch(new RegExp(`строка \\d+, регион «east».*«${key}»`))
      expect(errors).toMatch(/туман.*выводится из работ/)
      expect(errors).toMatch(/списк.* roads/)
    },
  )

  it('an empty roads list is still the new format: a region `road` is rejected', () => {
    const w = base()
    w.roads = []
    w.obstacles = []
    w.works = w.works.filter((x) => !('opens' in x))
    w.regions[1].road = true
    expect(joined(w)).toMatch(/регион «east».*«road»/)
  })
})

describe('the old format, read for one release (no roads list)', () => {
  function legacy() {
    const { roads: _roads, ...rest } = base()
    void _roads
    rest.regions[1].road = true
    rest.regions[2].road = true
    rest.regions[2].fog = true
    rest.regions[0].road = true // the capital's own flag draws nothing, as before
    return rest
  }

  it('parses, maps each `road: true` region to a road with no stops, keeps `fog`', () => {
    const result = parseWorld(stringify(legacy()))
    expect(result.ok ? [] : result.errors).toEqual([])
    if (!result.ok) return
    expect(result.format).toBe('legacy')
    expect(result.world.roads.map((r) => ({ to: r.to, via: r.via }))).toEqual([
      { to: 'east', via: [] },
      { to: 'south', via: [] },
    ])
    expect(result.world.regions.find((r) => r.id === 'south')!.fog).toBe(true)
  })

  it('a generated road id never takes an id the file already uses', () => {
    const w = legacy()
    w.places.push({ id: 'road-east', title: 'Дорожная', kind: 'building', region: 'east' })
    const result = parseWorld(stringify(w))
    expect(result.ok ? [] : result.errors).toEqual([])
    if (!result.ok) return
    expect(result.world.roads.map((r) => r.id)).toEqual(['road-east-2', 'road-south'])
    const ids = [
      ...result.world.places,
      ...result.world.obstacles,
      ...result.world.goals,
      ...result.world.roads,
      ...result.world.regions,
    ].map((o) => o.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('does not apply EARS-804–806: its obstacles stand on no road', () => {
    // `gate` and `wall` are on no road at all — fine in the old format.
    expect(parseWorld(stringify(legacy())).ok).toBe(true)
  })

  it('the old public example and the stand fixture still parse as the old format', () => {
    for (const source of [LEGACY_EXAMPLE, STAND_MINI]) {
      const result = parseWorld(source)
      expect(result.ok ? [] : result.errors).toEqual([])
      if (result.ok) expect(result.format).toBe('legacy')
    }
  })
})

describe('the scene reads roads from the roads list', () => {
  const NOW = new Date('2026-12-01T12:00:00Z')
  function sceneOf(source: string): SceneModel {
    const parsed = parseWorld(source)
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
    // On ground revealed everywhere: these read the roads' geometry, not the fog (#671).
    return buildScene(
      parsed.world,
      parsed.layout,
      currentStatuses(parsed.world, new Map()),
      NOW,
      revealEverything(parsed.layout),
    )
  }

  it('an old-format road is drawn from its own capital exit into its region, a point per path cell and elbows only where a step turns', () => {
    const parsed = parseWorld(LEGACY_EXAMPLE)
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
    const model = sceneOf(LEGACY_EXAMPLE)
    expect(model.roads.map((r) => r.region)).toEqual(parsed.world.roads.map((r) => r.to))
    model.roads.forEach((road, i) => {
      expect(road.id).toBe(parsed.layout.roads[i].id)
      expect(road.points.length).toBeGreaterThanOrEqual(parsed.layout.roads[i].path.length)
      expect(road.points.length).toBeLessThanOrEqual(3 * parsed.layout.roads[i].path.length)
    })
    expect(new Set(model.roads.map((r) => `${r.points[0].x},${r.points[0].y}`)).size).toBe(
      model.roads.length,
    )
  })

  it("a road to a goal is drawn to the goal's region", () => {
    const model = sceneOf(stringify(base()))
    expect(model.roads.map((r) => r.region)).toEqual(['east', 'south'])
  })
})
