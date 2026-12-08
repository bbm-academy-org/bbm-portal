// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml, stringify } from 'yaml'

import { parseWorld, type WorldLayout } from '@/lib/world'

import { scenario10After, scenario10Before } from './fixtures/world-scenario-10'

/**
 * Placement is stable inside a region (spec 633 §C, EARS-824, #699): an object
 * keeps its cell whatever happens to the other objects and roads of its region
 * — adding, removing or changing them never moves it; it moves only when its
 * own placement input (its pin, its `near`, its region, its place in its own
 * road's `via`) changes. Read against the owner's rule of 2026-12-08, over the
 * public example, the stand worlds and scenario 10's edit.
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const EXAMPLE = read('content/world/example.yaml')
const WORLDS: Record<string, string> = {
  example: EXAMPLE,
  'stand-roads': read('tests/fixtures/world/stand-roads.yaml'),
  'stand-acceptance': read('tests/fixtures/world/stand-acceptance.yaml'),
  'scenario 10 before': scenario10Before(EXAMPLE),
}

type Data = Record<string, Array<Record<string, unknown>>>
const LISTS = ['places', 'obstacles', 'goals'] as const

function layoutOf(source: string): WorldLayout {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return parsed.layout
}
/** The layout of an edited file, or null when the edit makes the file invalid. */
function layoutIfValid(data: Data): WorldLayout | null {
  const parsed = parseWorld(stringify(data))
  return parsed.ok ? parsed.layout : null
}
const dataOf = (source: string) => parseYaml(source) as Data
const clone = (data: Data): Data => structuredClone(data)

/** Every object of `before` still in `after`, except `changed`, stands on the same cell. */
function expectStill(
  before: WorldLayout,
  after: WorldLayout,
  changed: ReadonlySet<string>,
  why: string,
) {
  for (const [id, o] of Object.entries(before.objects)) {
    if (changed.has(id) || !after.objects[id]) continue
    expect({ id, region: after.objects[id].region, ...after.objects[id].local }, why).toEqual({
      id,
      region: o.region,
      ...o.local,
    })
  }
}

const allObjects = (data: Data) =>
  LISTS.flatMap((list) => (data[list] ?? []).map((o) => ({ list, o })))
/** Ids that are a road's stop or end. */
const roadIds = (data: Data) =>
  new Set((data.roads ?? []).flatMap((r) => [...((r.via as string[]) ?? []), r.to as string]))

describe('EARS-824: inside a region, adding never moves what stands (#699)', () => {
  for (const [name, source] of Object.entries(WORLDS)) {
    const before = layoutOf(source)
    const regions = (dataOf(source).regions ?? []).map((r) => r.id as string)

    it(`${name}: a new goal, or a new place, in any region moves no object already there`, () => {
      let checked = 0
      for (const region of regions) {
        for (const kind of ['goal', 'place'] as const) {
          const data = dataOf(source)
          if (kind === 'goal') {
            data.goals.push({ id: 'new-goal', title: 'Новая', region })
            data.works.push({
              id: 'new-input',
              title: 'Вход',
              place: firstPlace(data),
              fills: 'new-goal',
            })
          } else {
            data.places.push({ id: 'new-place', title: 'Новое', kind: 'building', region })
          }
          const after = layoutIfValid(data)
          if (!after) continue
          checked++
          expectStill(before, after, new Set(), `${name}: a new ${kind} in ${region}`)
        }
      }
      expect(checked).toBeGreaterThanOrEqual(regions.length)
    })

    it(`${name}: a new object near any existing one moves no object already there`, () => {
      let checked = 0
      for (const { o } of allObjects(dataOf(source))) {
        const data = dataOf(source)
        data.goals.push({ id: 'new-near', title: 'Рядом', region: o.region, near: o.id })
        data.works.push({
          id: 'new-input',
          title: 'Вход',
          place: firstPlace(data),
          fills: 'new-near',
        })
        const after = layoutIfValid(data)
        if (!after) continue
        checked++
        expectStill(before, after, new Set(), `${name}: a new goal near ${o.id as string}`)
      }
      expect(checked).toBeGreaterThan(0)
    })

    it(`${name}: a new road to a new region (a new capital exit) moves no object already there`, () => {
      let checked = 0
      for (const cell of [
        [-1, 0],
        [0, -1],
      ] as Array<[number, number]>) {
        const data = withRoadRegion(dataOf(source), cell)
        const after = layoutIfValid(data)
        if (!after) continue
        checked++
        expectStill(before, after, new Set(), `${name}: a road to [${cell.join(', ')}]`)
      }
      expect(checked).toBeGreaterThan(0)
    })
  }

  it('scenario 10: only the moved shed changes cell; the town hall and everything else stay', () => {
    const before = layoutOf(scenario10Before(EXAMPLE))
    const after = layoutOf(scenario10After(EXAMPLE))
    expectStill(before, after, new Set(['shed']), 'scenario 10')
    expect(after.objects['shed'].local).toEqual({ x: 4, y: 1 })
    expect(after.objects['barn']).toBeUndefined()
  })

  it('a stop appended to a road (before its end) moves none of the road’s earlier stops nor any other object', () => {
    const source = WORLDS['stand-roads']
    const before = layoutOf(source)
    const data = dataOf(source)
    let checked = 0
    for (const road of data.roads) {
      const to = road.to as string
      const end = allObjects(data).find(({ o }) => o.id === to)
      if (!end) continue
      const edited = clone(data)
      edited.places.push({
        id: 'new-stop',
        title: 'Стоянка',
        kind: 'building',
        region: end.o.region,
      })
      const r = edited.roads.find((x) => x.id === road.id)!
      r.via = [...(r.via as string[]), 'new-stop']
      const after = layoutIfValid(edited)
      if (!after) continue
      checked++
      // The road's end follows its new last stop (its place in `via` changed: rule 3).
      expectStill(before, after, new Set([to]), `a stop appended to ${road.id as string}`)
    }
    expect(checked).toBeGreaterThan(0)
  })
})

describe('EARS-824: inside a region, removing leaves a gap, nothing closes it (#699)', () => {
  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: removing any object that is not a road stop moves no other object`, () => {
      const before = layoutOf(source)
      const data = dataOf(source)
      const onRoads = roadIds(data)
      let checked = 0
      for (const { list, o } of allObjects(data)) {
        const id = o.id as string
        if (onRoads.has(id)) continue
        if (allObjects(data).some(({ o: other }) => other.near === id)) continue
        const edited = clone(data)
        edited[list] = edited[list].filter((x) => x.id !== id)
        edited.works = edited.works.filter((w) =>
          ['place', 'fills', 'opens', 'builds', 'part_of', 'waits_on'].every((k) => w[k] !== id),
        )
        const after = layoutIfValid(edited)
        if (!after) continue
        checked++
        expectStill(before, after, new Set(), `${name}: ${id} removed`)
      }
      expect(checked).toBeGreaterThan(0)
    })
  }
})

describe('EARS-822/824: an object moves only when its own placement input changes (#699)', () => {
  for (const [name, source] of Object.entries(WORLDS)) {
    it(`${name}: pinning one object elsewhere moves only that object`, () => {
      const before = layoutOf(source)
      const data = dataOf(source)
      const onRoads = roadIds(data)
      let checked = 0
      for (const { list, o } of allObjects(data)) {
        const id = o.id as string
        if (onRoads.has(id) || o.pin) continue
        if (allObjects(data).some(({ o: other }) => other.near === id)) continue
        for (const cell of freeCells(before, o.region as string)) {
          const edited = clone(data)
          edited[list].find((x) => x.id === id)!.pin = cell
          const after = layoutIfValid(edited)
          if (!after) continue
          checked++
          expectStill(before, after, new Set([id]), `${name}: ${id} pinned to [${cell.join(', ')}]`)
          expect(after.objects[id].local).toEqual({ x: cell[0], y: cell[1] })
          break
        }
      }
      expect(checked).toBeGreaterThan(0)
    })

    it(`${name}: giving one object another near anchor moves only that object`, () => {
      const before = layoutOf(source)
      const data = dataOf(source)
      const onRoads = roadIds(data)
      let checked = 0
      for (const { list, o } of allObjects(data)) {
        const id = o.id as string
        if (onRoads.has(id) || o.pin) continue
        if (allObjects(data).some(({ o: other }) => other.near === id)) continue
        const anchor = allObjects(data).find(
          ({ o: other }) => other.region === o.region && other.id !== id && other.id !== o.near,
        )
        if (!anchor) continue
        const edited = clone(data)
        edited[list].find((x) => x.id === id)!.near = anchor.o.id
        const after = layoutIfValid(edited)
        if (!after) continue
        checked++
        expectStill(before, after, new Set([id]), `${name}: ${id} near ${anchor.o.id as string}`)
      }
      expect(checked).toBeGreaterThan(0)
    })

    it(`${name}: the same file twice gives the same layout (EARS-820)`, () => {
      expect(layoutOf(source)).toEqual(layoutOf(source))
    })
  }
  it('pinning one object onto the road between stops moves only that object — the road goes round it', () => {
    let checked = 0
    for (const [name, source] of Object.entries(WORLDS)) {
      const before = layoutOf(source)
      const data = dataOf(source)
      const onRoads = roadIds(data)
      for (const { list, o } of allObjects(data)) {
        const id = o.id as string
        if (onRoads.has(id) || o.pin) continue
        if (allObjects(data).some(({ o: other }) => other.near === id)) continue
        for (const cell of freeCells(before, o.region as string, true)) {
          const edited = clone(data)
          edited[list].find((x) => x.id === id)!.pin = cell
          const after = layoutIfValid(edited)
          if (!after) continue
          checked++
          expectStill(
            before,
            after,
            new Set([id]),
            `${name}: ${id} pinned onto the road at [${cell.join(', ')}]`,
          )
          const at = after.objects[id]
          for (const road of after.roads) {
            expect(
              road.path.some((c) => c.x === at.x && c.y === at.y),
              `${road.id as string} through ${id}`,
            ).toBe(false)
          }
          break
        }
      }
    }
    expect(checked).toBeGreaterThan(0)
  })
})

function firstPlace(data: Data): string {
  return data.places[0].id as string
}

/** A new region at `cell` with a goal behind a fortress, on a new road from the capital. */
function withRoadRegion(data: Data, cell: [number, number]): Data {
  const id = `new-${cell[0]}-${cell[1]}`.replace(/-+/g, '-')
  data.regions.push({ id, title: id, cell })
  data.obstacles.push({ id: `${id}-fortress`, title: 'Крепость', kind: 'wall', region: id })
  data.goals.push({ id: `${id}-goal`, title: 'Цель', region: id })
  data.works.push({
    id: `${id}-key`,
    title: 'Письмо',
    place: firstPlace(data),
    opens: `${id}-fortress`,
  })
  data.works.push({
    id: `${id}-input`,
    title: 'Вход',
    place: firstPlace(data),
    fills: `${id}-goal`,
  })
  data.roads = [
    ...(data.roads ?? []),
    { id: `${id}-road`, to: `${id}-goal`, via: [`${id}-fortress`] },
  ]
  return data
}

/**
 * Cells of a region to pin an object on, nearest its middle first: no object,
 * no obstacle's band of forest (a band is a whole line across the region and
 * cannot bend round a pin) and, unless `road`, no road cell; with `road`, a
 * road cell between stops, not in front of one.
 */
function freeCells(layout: WorldLayout, region: string, road = false): Array<[number, number]> {
  const box = layout.regions[region]
  const toLocal = (c: { x: number; y: number }) => `${c.x - box.x},${c.y - box.y}`
  const objects = new Set(
    Object.values(layout.objects)
      .filter((o) => o.region === region)
      .map((o) => `${o.local.x},${o.local.y}`),
  )
  const bands = new Set(Object.values(layout.bands).flat().map(toLocal))
  const roads = new Set(layout.roads.flatMap((r) => r.path).map(toLocal))
  // The road right before and beyond an obstacle is the obstacle's own (EARS-827).
  const obstacleSides = new Set(
    Object.values(layout.objects)
      .filter((o) => o.region === region && o.list === 'obstacles')
      .flatMap((o) =>
        [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => `${o.local.x + dx},${o.local.y + dy}`)),
      ),
  )
  const cells: Array<[number, number]> = []
  for (let y = 1; y < 7; y++) {
    for (let x = 1; x < 7; x++) {
      const k = `${x},${y}`
      if (objects.has(k) || bands.has(k) || obstacleSides.has(k)) continue
      if (roads.has(k) !== road) continue
      // On the road: not where it passes in front of a place or goal (it may have no other way there).
      if (
        road &&
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => objects.has(`${x + dx},${y + dy}`))
      )
        continue
      cells.push([x, y])
    }
  }
  return cells.sort(
    (a, b) =>
      Math.abs(a[0] - 3.5) + Math.abs(a[1] - 3.5) - (Math.abs(b[0] - 3.5) + Math.abs(b[1] - 3.5)),
  )
}
