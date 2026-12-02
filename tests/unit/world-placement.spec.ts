// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

import {
  parseWorld,
  placeWorld,
  REGION_SIZE,
  REGION_STRIDE,
  worldSchema,
  type World,
  type WorldLayout,
} from '@/lib/world'

/**
 * The deterministic placement engine (spec 633 §C, EARS-820–824, #638): no
 * coordinates in the file beyond an optional pin; regions on fixed grid cells;
 * objects inside their region from `region` + `near`.
 */

const EXAMPLE = readFileSync(join(process.cwd(), 'content/world/example.yaml'), 'utf8')

function exampleWorld(): World {
  return worldSchema.parse(parseYaml(EXAMPLE))
}

function layoutOf(world: World): WorldLayout {
  const result = placeWorld(world)
  if (!result.ok) throw new Error(result.errors.join('\n'))
  return result.layout
}

/** A world with several crowded regions, for the stability properties. */
function crowdedWorld(): World {
  const world = exampleWorld()
  for (const region of ['workshops', 'client-land', 'next-stage']) {
    for (let i = 0; i < 12; i++) {
      const id = `${region}-g${i}`
      world.goals.push({
        id,
        title: id,
        region,
        ...(i % 3 === 1 ? { near: `${region}-g${i - 1}` } : {}),
      })
      world.works.push({ id: `${id}-w`, title: id, place: 'factory', fills: id })
    }
  }
  return world
}

function positionsOutside(layout: WorldLayout, region: string) {
  return Object.fromEntries(Object.entries(layout.objects).filter(([, o]) => o.region !== region))
}

describe('placeWorld', () => {
  it('EARS-821: objects land inside their region, an object with near next to its anchor', () => {
    const world = exampleWorld()
    const layout = layoutOf(world)
    for (const list of [world.places, world.obstacles, world.goals]) {
      for (const object of list) {
        const placed = layout.objects[object.id]
        expect(placed, object.id).toBeDefined()
        expect(placed.region).toBe(object.region)
        const region = layout.regions[object.region]
        expect(placed.x - region.x).toBe(placed.local.x)
        expect(placed.y - region.y).toBe(placed.local.y)
        expect(placed.local.x).toBeGreaterThanOrEqual(0)
        expect(placed.local.x).toBeLessThan(REGION_SIZE)
        expect(placed.local.y).toBeGreaterThanOrEqual(0)
        expect(placed.local.y).toBeLessThan(REGION_SIZE)
      }
    }
    // `assembly-line` sits next to `factory` (the nearest free cell of its anchor).
    const a = layout.objects['factory']
    const b = layout.objects['assembly-line']
    expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1)
  })

  it('EARS-821: regions sit on their grid cell, a fixed stride apart', () => {
    const layout = layoutOf(exampleWorld())
    expect(layout.regions['capital']).toMatchObject({ x: 0, y: 0, size: REGION_SIZE })
    expect(layout.regions['partner-land']).toMatchObject({ x: REGION_STRIDE, y: REGION_STRIDE })
  })

  it('EARS-820: the same file always yields the same positions', () => {
    const first = parseWorld(EXAMPLE)
    const second = parseWorld(EXAMPLE)
    expect(first.ok && second.ok).toBe(true)
    if (first.ok && second.ok) expect(second.layout).toEqual(first.layout)
    expect(layoutOf(crowdedWorld())).toEqual(layoutOf(crowdedWorld()))
  })

  it('EARS-822: a pinned object is exactly at its pin, and auto-placed ones go around it', () => {
    const world = exampleWorld()
    const center = Math.floor((REGION_SIZE - 1) / 2)
    // Pin a goal onto the centre — the cell an un-anchored object would take first.
    world.goals.push({ id: 'pinned', title: 'pinned', region: 'workshops', pin: [center, center] })
    world.works.push({ id: 'pinned-w', title: 'w', place: 'factory', fills: 'pinned' })
    const layout = layoutOf(world)
    expect(layout.objects['pinned'].local).toEqual({ x: center, y: center })
    expect(layout.objects['pinned'].pinned).toBe(true)
    expect(layout.objects['factory'].local).not.toEqual({ x: center, y: center })
    expect(layout.objects['client-town'].local).toEqual({ x: 4, y: 4 })
  })

  it('EARS-823: no two objects share a cell', () => {
    for (const world of [exampleWorld(), crowdedWorld()]) {
      const layout = layoutOf(world)
      const cells = Object.values(layout.objects).map((o) => `${o.x},${o.y}`)
      expect(new Set(cells).size).toBe(cells.length)
    }
  })

  it('EARS-823: a full region still places every object without overlap', () => {
    const world = exampleWorld()
    // A region no road enters: every one of its cells is free for objects.
    world.regions.push({ id: 'wilds', title: 'Глушь', cell: [3, 3] })
    const capacity = REGION_SIZE * REGION_SIZE
    const already = world.goals.length + world.places.length + world.obstacles.length
    for (let i = 0; i < capacity; i++) {
      world.goals.push({ id: `fill-${i}`, title: 'f', region: 'wilds' })
      world.works.push({ id: `fill-${i}-w`, title: 'w', place: 'factory', fills: `fill-${i}` })
    }
    const layout = layoutOf(world)
    const inRegion = Object.values(layout.objects).filter((o) => o.region === 'wilds')
    expect(inRegion).toHaveLength(capacity)
    expect(new Set(inRegion.map((o) => `${o.x},${o.y}`)).size).toBe(capacity)
    expect(Object.keys(layout.objects).length).toBeGreaterThan(already)
  })

  it('EARS-824: adding or removing an object never moves objects of other regions', () => {
    const before = layoutOf(crowdedWorld())

    for (const region of ['workshops', 'client-land', 'next-stage', 'partner-land']) {
      const added = crowdedWorld()
      added.goals.unshift({ id: 'new-one', title: 'n', region })
      added.works.push({ id: 'new-one-w', title: 'w', place: 'factory', fills: 'new-one' })
      const afterAdd = layoutOf(added)
      expect(positionsOutside(afterAdd, region)).toEqual(positionsOutside(before, region))
      expect(afterAdd.regions).toEqual(before.regions)

      const removed = crowdedWorld()
      // Not a road's stop or end: removing one of those changes the road (a file
      // with a road to a missing goal is not even valid).
      const stops = new Set(removed.roads.flatMap((r) => [...r.via, r.to]))
      const victim = removed.goals.find((g) => g.region === region && !g.near && !stops.has(g.id))
      if (!victim) continue
      removed.goals = removed.goals.filter((g) => g.id !== victim.id && g.near !== victim.id)
      removed.works = removed.works.filter(
        (w) => removed.goals.some((g) => g.id === w.fills) || !w.fills,
      )
      const afterRemove = layoutOf(removed)
      expect(positionsOutside(afterRemove, region)).toEqual(positionsOutside(before, region))
      expect(afterRemove.regions).toEqual(before.regions)
    }
  })

  it('EARS-824: adding a region never moves the other regions', () => {
    const before = layoutOf(exampleWorld())
    const world = exampleWorld()
    world.regions.push({ id: 'far', title: 'Далеко', cell: [-1, 3], road: true })
    const after = layoutOf(world)
    for (const [id, region] of Object.entries(before.regions))
      expect(after.regions[id]).toEqual(region)
    expect(after.objects).toEqual(before.objects)
  })
})
