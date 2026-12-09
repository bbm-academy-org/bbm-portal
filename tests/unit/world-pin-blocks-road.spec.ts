// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { parse as parseYaml, stringify } from 'yaml'

import { parseWorld, REGION_SIZE, type WorldLayout } from '@/lib/world'

import { scenario10Before } from './fixtures/world-scenario-10'

/**
 * A pinned object that blocks a road (spec 633 EARS-818, EARS-824, #717): the
 * engine never makes room for it by moving other objects — no stepping aside of
 * the objects next to the road's places, no re-laying of the road's stops round
 * the pin, no objects stepping off the road. The file is rejected instead, with
 * a Russian error naming the pinned object, its cell and the road, and an open
 * page keeps the last valid world (EARS-873, unchanged).
 */

const read = (path: string) =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\r\n/g, '\n')
const EXAMPLE = read('content/world/example.yaml')
const WORLDS: Record<string, string> = {
  example: EXAMPLE,
  'stand-roads': read('tests/fixtures/world/stand-roads.yaml'),
  'stand-acceptance': read('tests/fixtures/world/stand-acceptance.yaml'),
  'bbm-production': read('tests/fixtures/world/bbm-production.yaml'),
  'three-roads': read('tests/fixtures/world/three-roads.yaml'),
  'scenario 10 before': scenario10Before(EXAMPLE),
}

type Data = Record<string, Array<Record<string, unknown>>>
const LISTS = ['places', 'obstacles', 'goals'] as const

const dataOf = (source: string) => parseYaml(source) as Data
const allObjects = (data: Data) =>
  LISTS.flatMap((list) => (data[list] ?? []).map((o) => ({ list, o })))
const roadIds = (data: Data) =>
  new Set((data.roads ?? []).flatMap((r) => [...((r.via as string[]) ?? []), r.to as string]))

function layoutOf(source: string): WorldLayout {
  const parsed = parseWorld(source)
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'))
  return parsed.layout
}

const BLOCKS =
  /«([^»]+)»: закреплён \(pin\) в клетке \[(\d+), (\d+)\] — перекрывает дорогу «([^»]+)»; перенесите pin/

interface Probe {
  world: string
  id: string
  cell: [number, number]
  before: WorldLayout
  nearOf: ReadonlyMap<string, string>
  after: WorldLayout | null
  errors: string[]
}

/**
 * Every loose object of every real world pinned, in turn, onto every cell of
 * its region that no other object and no obstacle's band of forest stands on —
 * the road's cells included. (A pin onto another object's cell is exception
 * (a), one onto a band exception (b); both are covered by
 * `world-placement-stability.spec.ts`.)
 */
function* probes(): Generator<Probe> {
  for (const [world, source] of Object.entries(WORLDS)) {
    const before = layoutOf(source)
    const data = dataOf(source)
    const onRoads = roadIds(data)
    const nearOf = new Map(allObjects(data).map(({ o }) => [o.id as string, o.near as string]))
    for (const { list, o } of allObjects(data)) {
      const id = o.id as string
      if (onRoads.has(id) || o.pin) continue
      if (allObjects(data).some(({ o: other }) => other.near === id)) continue
      const region = before.objects[id].region
      const standing = new Set(
        Object.entries(before.objects)
          .filter(([other, b]) => other !== id && b.region === region)
          .map(([, b]) => `${b.local.x},${b.local.y}`),
      )
      const box = before.regions[region]
      for (const c of Object.values(before.bands).flat())
        standing.add(`${c.x - box.x},${c.y - box.y}`)
      for (let y = 0; y < REGION_SIZE; y++) {
        for (let x = 0; x < REGION_SIZE; x++) {
          if (standing.has(`${x},${y}`)) continue
          const edited = structuredClone(data)
          edited[list].find((it) => it.id === id)!.pin = [x, y]
          const parsed = parseWorld(stringify(edited))
          yield {
            world,
            id,
            cell: [x, y],
            before,
            nearOf,
            after: parsed.ok ? parsed.layout : null,
            errors: parsed.ok ? [] : parsed.errors,
          }
        }
      }
    }
  }
}

describe('EARS-818/824: a pinned object never makes other objects step aside (#717)', () => {
  const all = [...probes()]

  it('a pin that is accepted moves no other object — road stops included — beyond exception (a), and no road runs through it', () => {
    let accepted = 0
    for (const p of all) {
      const after = p.after
      if (!after) continue
      accepted++
      const why = `${p.world}: ${p.id} pinned at [${p.cell.join(', ')}]`
      // Exception (a) of EARS-824 only: an object that stood aside for the
      // pinned one may return into a cell it or another such object left, and
      // what is `near` a moved object follows it. Nothing steps aside for the
      // pin's road.
      const key = (o: { region: string; local: { x: number; y: number } }) =>
        `${o.region}:${o.local.x},${o.local.y}`
      const moved = Object.keys(p.before.objects).filter(
        (other) => other !== p.id && key(after.objects[other]) !== key(p.before.objects[other]),
      )
      const left = new Set([p.id, ...moved].map((other) => key(p.before.objects[other])))
      for (const other of moved) {
        const follows = moved.includes(p.nearOf.get(other) ?? '')
        expect(
          follows || left.has(key(after.objects[other])),
          `${why}: ${other} moved into a cell nobody left`,
        ).toBe(true)
      }
      const at = after.objects[p.id]
      for (const road of after.roads) {
        expect(
          road.path.some((c) => c.x === at.x && c.y === at.y),
          `${why}: ${road.id} through the pin`,
        ).toBe(false)
      }
    }
    expect(accepted).toBeGreaterThan(0)
  })

  it('the public example: a workshop pinned in front of the town fence is rejected, the fence does not move', () => {
    const p = all.find(
      (x) =>
        x.world === 'example' && x.id === 'client-workshop' && x.cell[0] === 3 && x.cell[1] === 2,
    )
    expect(p?.after).toBeNull()
    // The road passes the town in front of it, on the fence's approach: the
    // only way through. The file's line comes first (EARS-814).
    expect(p?.errors).toEqual([
      expect.stringMatching(
        /^строка \d+, «client-workshop»: закреплён \(pin\) в клетке \[3, 2\] — перекрывает дорогу «release-road»; перенесите pin$/,
      ),
    ])
  })

  it('a pin across a road it cannot be laid round is rejected naming the object, its cell and the road', () => {
    const blocked = all.filter((p) => p.errors.some((e) => BLOCKS.test(e)))
    expect(blocked.length, 'some real-world pin blocks a road').toBeGreaterThan(0)
    for (const p of blocked) {
      const message = p.errors.find((e) => BLOCKS.test(e))!
      const [, id, x, y, road] = message.match(BLOCKS)!
      expect(id, message).toBe(p.id)
      expect([Number(x), Number(y)], message).toEqual(p.cell)
      // The named road runs through the pinned object's region.
      const box = p.before.regions[p.before.objects[p.id].region]
      const named = p.before.roads.find((r) => r.id === road)
      expect(named, message).toBeDefined()
      expect(
        named!.path.some(
          (c) => c.x >= box.x && c.y >= box.y && c.x < box.x + box.size && c.y < box.y + box.size,
        ),
        message,
      ).toBe(true)
    }
  })

  it('two pins on one road are both named in one go, so one edit of the file clears them', () => {
    const data = dataOf(WORLDS['stand-roads'])
    const pin = (id: string, cell: [number, number]) => {
      for (const list of LISTS) for (const o of data[list] ?? []) if (o.id === id) o.pin = cell
    }
    pin('outer-gates', [0, 2])
    pin('stand-studio', [1, 3])
    const parsed = parseWorld(stringify(data))
    expect(parsed.ok).toBe(false)
    if (parsed.ok) return
    const named = parsed.errors.flatMap((e) => {
      const m = e.match(BLOCKS)
      return m ? [`${m[1]} [${m[2]}, ${m[3]}] ${m[4]}`] : []
    })
    expect(named).toEqual(['outer-gates [0, 2] pilot-road', 'stand-studio [1, 3] pilot-road'])
  })
})
