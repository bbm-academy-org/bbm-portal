// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'
import { stringify } from 'yaml'

import { parseWorld, worldSchema } from '@/lib/world'

/**
 * The world file's validity rules (spec 633 «The world file», EARS-810/814/818/
 * 819/856, #638). Every rejection must name the object id (or the line) in
 * Russian, so the person or agent who broke the file can find the place.
 */

const EXAMPLE = readFileSync(join(process.cwd(), 'content/world/example.yaml'), 'utf8')

/** The smallest valid world; tests mutate a fresh copy. */
function base() {
  return {
    regions: [
      { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
      { id: 'east', title: 'Восток', cell: [1, 0] },
    ],
    people: [{ id: 'anna', name: 'Анна', look: 'a' }],
    places: [
      { id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' },
      { id: 'mill', title: 'Фабрика', kind: 'factory', region: 'east' },
    ] as Array<Record<string, unknown>>,
    obstacles: [{ id: 'gate', title: 'Ворота', kind: 'fence', region: 'east', near: 'mill' }],
    goals: [{ id: 'launch', title: 'Запуск', region: 'east' }],
    works: [
      { id: 'key', title: 'Ключ', place: 'mill', person: 'anna', opens: 'gate' },
      { id: 'input', title: 'Вход', place: 'mill', fills: 'launch' },
    ] as Array<Record<string, unknown>>,
    roads: [{ id: 'east-road', to: 'launch', via: ['mill', 'gate'] }],
  }
}

type W = ReturnType<typeof base>

function parse(world: W | Record<string, unknown>) {
  return parseWorld(stringify(world))
}

function errorsOf(world: W | Record<string, unknown>): string[] {
  const result = parse(world)
  if (result.ok) throw new Error('expected the file to be rejected')
  return result.errors
}

describe('parseWorld — a valid file', () => {
  it('accepts the public example', () => {
    const result = parseWorld(EXAMPLE)
    expect(result.ok ? [] : result.errors).toEqual([])
  })

  it('accepts the smallest world and fills the settings defaults', () => {
    const result = parse(base())
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.world.settings).toEqual({ stale_days: 14, overload_threshold: 3 })
  })
})

describe('parseWorld — EARS-810 (ids, cells, references, near chains, catalogue, one role)', () => {
  it('EARS-810: a repeated id is rejected, across lists, naming the id', () => {
    const w = base()
    w.goals.push({ id: 'mill', title: 'Дубль', region: 'east' })
    const errors = errorsOf(w)
    expect(errors.join('\n')).toMatch(/«mill».*повторяется/)
  })

  it('EARS-810: two regions on one cell are rejected, naming both ids', () => {
    const w = base()
    w.regions[1].cell = [0, 0]
    expect(errorsOf(w).join('\n')).toMatch(/«east».*«capital»|«capital».*«east»/)
  })

  it('EARS-810: an unresolved reference is rejected, naming the object and the missing id', () => {
    const w = base()
    w.works[0].person = 'ghost'
    w.places[1].region = 'nowhere'
    const text = errorsOf(w).join('\n')
    expect(text).toMatch(/«key».*«ghost»/)
    expect(text).toMatch(/«mill».*«nowhere»/)
  })

  it('EARS-810: a reference of the wrong kind is rejected (part_of a non-conveyor)', () => {
    const w = base()
    w.works[1] = { id: 'input', title: 'Вход', place: 'mill', part_of: 'hall' }
    w.works.push({ id: 'fill', title: 'В рецепт', place: 'mill', fills: 'launch' })
    expect(errorsOf(w).join('\n')).toMatch(/«input».*part_of.*«hall»/)
  })

  it('EARS-810: a looping near chain is rejected, naming the ids', () => {
    const w = base()
    w.places[1].near = 'gate'
    expect(errorsOf(w).join('\n')).toMatch(/near.*(«mill».*«gate»|«gate».*«mill»)/)
  })

  it('EARS-810: a near that leaves its region is rejected, naming the id', () => {
    const w = base()
    w.places[0].near = 'mill'
    expect(errorsOf(w).join('\n')).toMatch(/«hall».*near.*«mill».*регион/)
  })

  it('EARS-810: a look or kind outside the catalogue is rejected, naming the id', () => {
    const w = base()
    w.people[0].look = 'pirate'
    w.places[1].kind = 'castle'
    w.obstacles[0].kind = 'moat'
    const text = errorsOf(w).join('\n')
    expect(text).toMatch(/«anna».*look/)
    expect(text).toMatch(/«mill».*kind/)
    expect(text).toMatch(/«gate».*kind/)
  })

  it('EARS-810: a work serving more than one of opens/fills/part_of/builds is rejected', () => {
    const w = base()
    w.works[0].fills = 'launch'
    expect(errorsOf(w).join('\n')).toMatch(/«key».*opens.*fills/)
  })
})

describe('parseWorld — EARS-819 (every obstacle, goal, conveyor and construction is served)', () => {
  it('EARS-819: an obstacle with no key work is rejected, naming the obstacle', () => {
    const w = base()
    w.works = w.works.filter((x) => x.id !== 'key')
    expect(errorsOf(w).join('\n')).toMatch(/«gate».*ключ/)
  })

  it('EARS-819: a goal with no recipe input is rejected, naming the goal', () => {
    const w = base()
    w.works = w.works.filter((x) => x.id !== 'input')
    expect(errorsOf(w).join('\n')).toMatch(/«launch».*рецепт/)
  })

  it('EARS-819: a conveyor or a construction with no work is rejected, naming the place', () => {
    const w = base()
    w.places.push({ id: 'line', title: 'Конвейер', kind: 'conveyor', region: 'east' })
    ;(w.places[0] as Record<string, unknown>).construction = true
    const text = errorsOf(w).join('\n')
    expect(text).toMatch(/«line».*конвейер/i)
    expect(text).toMatch(/«hall».*стро/)
  })
})

describe('parseWorld — EARS-818 (pins and fitting)', () => {
  it('EARS-818: two pinned objects on one cell are rejected, naming both ids', () => {
    const w = base()
    ;(w.places[1] as Record<string, unknown>).pin = [2, 2]
    ;(w.goals[0] as Record<string, unknown>).pin = [2, 2]
    expect(errorsOf(w).join('\n')).toMatch(/(«mill».*«launch»|«launch».*«mill»)/)
  })

  it('EARS-818: a pin outside its region is rejected, naming the id and the region', () => {
    const w = base()
    ;(w.goals[0] as Record<string, unknown>).pin = [99, 0]
    expect(errorsOf(w).join('\n')).toMatch(/«launch».*pin.*«east»/)
  })

  it('EARS-818: a region whose objects do not fit is rejected, naming the region and the ids', () => {
    const w = base()
    for (let i = 0; i < 70; i++) {
      w.goals.push({ id: `g-${i}`, title: `Цель ${i}`, region: 'east' })
      w.works.push({ id: `w-${i}`, title: `Вход ${i}`, place: 'mill', fills: `g-${i}` })
    }
    const text = errorsOf(w).join('\n')
    expect(text).toMatch(/«east».*не помещаются/)
    expect(text).toMatch(/«g-69»/)
  })
})

describe('parseWorld — EARS-814 (located Russian errors)', () => {
  it('EARS-814: a schema error names the object id and its line', () => {
    const source = stringify({
      ...base(),
      people: [
        { id: 'anna', name: 'Анна', look: 'a' },
        { id: 'boris', name: 'Борис', look: 'robot' },
      ],
    })
    const result = parseWorld(source)
    expect(result.ok).toBe(false)
    if (result.ok) return
    const line = source.split('\n').findIndex((l) => l.includes('robot')) + 1
    expect(result.errors.join('\n')).toMatch(new RegExp(`строка ${line}.*«boris»`))
  })

  it('EARS-814: a cross-check error names the line of the object', () => {
    const w = base()
    w.works[0].person = 'ghost'
    const source = stringify(w)
    const result = parseWorld(source)
    if (result.ok) throw new Error('expected rejection')
    const line = source.split('\n').findIndex((l) => l.includes('id: key')) + 1
    expect(result.errors.join('\n')).toContain(`строка ${line}`)
  })

  it('EARS-814: a YAML syntax error names the line, in Russian', () => {
    const result = parseWorld('regions:\n  - id: a\n    cell: [0, 0\n')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[0]).toMatch(/строка \d+/)
  })

  it('an empty file is rejected with a Russian hint', () => {
    const result = parseWorld('')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors[0]).toMatch(/пуст/)
  })

  it('exactly one capital region is required', () => {
    const w = base()
    delete (w.regions[0] as Record<string, unknown>).capital
    expect(errorsOf(w).join('\n')).toMatch(/столиц/)
  })

  it('a misspelt key is an error, not a silently dropped field', () => {
    const w = base()
    ;(w.places[0] as Record<string, unknown>).reigon = 'capital'
    expect(errorsOf(w).join('\n')).toMatch(/«hall».*неизвестное поле «reigon»/)
  })
})

describe('the world model — EARS-856 (no points, ratings or comparisons)', () => {
  const SCORE = /score|point|rating|rank|xp|level|karma|badge|leader|compar|kpi/i

  function keysOf(schema: unknown, seen = new Set<unknown>()): string[] {
    if (!schema || typeof schema !== 'object' || seen.has(schema)) return []
    seen.add(schema)
    const def = (schema as { _zod?: { def?: Record<string, unknown> } })._zod?.def
    if (!def) return []
    const out: string[] = []
    if (def.shape && typeof def.shape === 'object') {
      for (const [key, child] of Object.entries(def.shape as Record<string, unknown>)) {
        out.push(key, ...keysOf(child, seen))
      }
    }
    for (const k of ['innerType', 'element', 'out', 'in', 'schema'])
      out.push(...keysOf(def[k], seen))
    if (Array.isArray(def.items)) for (const i of def.items) out.push(...keysOf(i, seen))
    return out
  }

  it('EARS-856: no field of the world model carries a score, rating or comparison', () => {
    const keys = keysOf(worldSchema)
    expect(keys).toContain('people')
    expect(keys).toContain('look')
    expect(keys.filter((k) => SCORE.test(k))).toEqual([])
  })

  it('EARS-856: a file that adds points to a person is rejected', () => {
    const w = base()
    ;(w.people[0] as Record<string, unknown>).points = 10
    expect(errorsOf(w).join('\n')).toMatch(/«anna».*«points»/)
  })
})
