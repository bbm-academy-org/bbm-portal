// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildScene,
  characterPlans,
  currentStatuses,
  fanOut,
  parseWorld,
  type SceneModel,
  type SceneSprite,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'

/**
 * Characters of slice 6b (spec 633 §F, #641): each person once, at the place of
 * the shown work or the obstacle it waits on, doing ONE action chosen by the
 * precedence overloaded → buried, stale → asleep, else the status action. The
 * pure plan (`characterPlans`) and its sprites (`buildScene`) are asserted
 * here; how a pixel looks is the stand screenshots' job (docs/evidence/641).
 */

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
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString()

type Seed = Record<string, WorkStatus | [WorkStatus, number]>

function statusesOf(world: World, seed: Seed) {
  const saved = new Map<string, StatusRecord>(
    Object.entries(seed).map(([id, v]) => {
      const [status, age] = Array.isArray(v) ? v : [v, 1]
      return [id, { status, changedAt: daysAgo(age) }]
    }),
  )
  return currentStatuses(world, saved)
}

function plans(seed: Seed, source = EXAMPLE) {
  const { world } = load(source)
  return new Map(characterPlans(world, statusesOf(world, seed), NOW).map((p) => [p.personId, p]))
}

function scene(seed: Seed, source = EXAMPLE): SceneModel {
  const { world, layout } = load(source)
  return buildScene(world, layout, statusesOf(world, seed), NOW)
}

const characters = (m: SceneModel) => m.sprites.filter((s) => s.kind === 'character')
const characterOf = (m: SceneModel, person: string): SceneSprite => {
  const found = characters(m).filter((s) => s.objectId === person)
  expect(found, person).toHaveLength(1)
  return found[0]
}
const anchorOf = (m: SceneModel, objectId: string): SceneSprite =>
  m.sprites.find((s) => s.objectId === objectId && (s.kind === 'place' || s.kind === 'obstacle'))!

/** A world with four more works for Борис at the factory, so he can be overloaded. */
function withExtraWorks(n: number, place = 'factory', person = 'boris'): string {
  const extra = Array.from(
    { length: n },
    (_, i) =>
      `  - id: extra-${i}\n    title: Ещё работа ${i}\n    place: ${place}\n    person: ${person}\n`,
  ).join('')
  return EXAMPLE.replace(/\nworks:\n/, `\nworks:\n${extra}`)
}

describe('the per-person precedence (EARS-852)', () => {
  it('EARS-852: the scene draws each person exactly once, also when they have several active works', () => {
    const m = scene({
      'line-frame': 'in_progress',
      'quality-check': 'delivering',
      'town-key': 'waiting',
      'release-content': 'in_progress',
    })
    const { world } = load()
    expect(
      characters(m)
        .map((s) => s.objectId)
        .sort(),
    ).toEqual(world.people.map((p) => p.id).sort())
  })

  it('EARS-852: at the place of the shown work — the most recently changed active one', () => {
    const p = plans({ 'line-frame': ['in_progress', 5], 'release-content': 'in_progress' })
    // Борис has one active work at the factory.
    expect(p.get('boris')!.spot).toEqual({ kind: 'place', id: 'factory' })
    expect(p.get('vera')!.spot).toEqual({ kind: 'place', id: 'client-workshop' })
    const q = plans({ 'line-belt': ['in_progress', 5], 'hall-foundation': ['delivering', 1] })
    expect(q.get('anna')!.workId).toBe('hall-foundation')
    expect(q.get('anna')!.spot).toEqual({ kind: 'place', id: 'town-hall' })
  })

  it('EARS-852: while the shown work is «жду другую сторону», at the obstacle it waits on', () => {
    const p = plans({ 'town-key': 'waiting' })
    expect(p.get('vera')!.spot).toEqual({ kind: 'obstacle', id: 'town-fence' })
    const m = scene({ 'town-key': 'waiting' })
    const vera = characterOf(m, 'vera')
    const fence = anchorOf(m, 'town-fence')
    expect(Math.abs(vera.x - fence.x)).toBeLessThan(240)
    expect(Math.abs(vera.y - fence.y)).toBeLessThan(120)
  })

  it('EARS-852: overloaded comes first — buried even when the shown work is stale or waiting', () => {
    const source = withExtraWorks(3)
    const p = plans(
      {
        'line-frame': ['waiting', 30],
        'quality-check': ['in_progress', 40],
        'extra-0': ['in_progress', 41],
        'extra-1': ['in_progress', 42],
      },
      source,
    )
    expect(p.get('boris')!.action).toBe('buried')
  })

  it('EARS-852: else a stale shown work comes before the status action', () => {
    expect(plans({ 'town-key': ['waiting', 30] }).get('vera')!.action).toBe('asleep')
    expect(plans({ 'town-key': ['waiting', 2] }).get('vera')!.action).toBe('wait')
  })
})

describe('the status actions (EARS-857)', () => {
  it('EARS-857: «в работе» kneels with a tool, «несу результат» carries a document, «жду другую сторону» waits impatient', () => {
    const p = plans({
      'line-frame': 'in_progress',
      'release-content': 'delivering',
      'partner-key': 'waiting',
    })
    expect(p.get('boris')!.action).toBe('kneel')
    expect(p.get('vera')!.action).toBe('carry')
    expect(p.get('anna')!.action).toBe('wait')
    const m = scene({
      'line-frame': 'in_progress',
      'release-content': 'delivering',
      'partner-key': 'waiting',
    })
    expect(characterOf(m, 'boris').pose).toBe('kneel')
    expect(characterOf(m, 'vera').pose).toBe('carry')
    const anna = characterOf(m, 'anna')
    expect(anna.pose).toBe('wait')
    expect(anna.motion).toBe('impatient')
    // Looking at it: turned towards the obstacle it waits on.
    const wall = anchorOf(m, 'partner-wall')
    expect(Math.sign(wall.x - anna.x) || 1).toBe(anna.toward)
  })

  it('EARS-857: the kneeling and carrying characters are drawn with the pose art, not a placeholder', () => {
    const m = scene({ 'line-belt': ['in_progress', 5], 'partner-key': 'delivering' })
    const anna = characterOf(m, 'anna')
    expect(anna.placeholder).toBe(false)
    expect(anna.src).toMatch(/look-a-carry\.png$/)
    const k = scene({ 'line-belt': 'in_progress' })
    expect(characterOf(k, 'anna').src).toMatch(/look-a-kneel\.png$/)
  })
})

describe('asleep, buried, in the capital (EARS-853, EARS-854, EARS-855)', () => {
  it('EARS-854: a non-overloaded person whose shown work is stale sleeps on a bench at that place', () => {
    const m = scene({ 'line-frame': ['in_progress', 20] })
    const boris = characterOf(m, 'boris')
    expect(boris.pose).toBe('asleep')
    // Lying down on the bench.
    expect(Math.abs(boris.rotation ?? 0)).toBeGreaterThan(60)
    const bench = m.sprites.filter((s) => s.kind === 'bench' && s.objectId === 'boris')
    expect(bench).toHaveLength(1)
    expect(Math.abs(bench[0].x - boris.x)).toBeLessThan(40)
    expect(boris.depth).toBeGreaterThan(bench[0].depth)
    const factory = anchorOf(m, 'factory')
    expect(Math.abs(bench[0].x - factory.x)).toBeLessThan(260)
  })

  it('EARS-855: an overloaded person is buried under the place material — parts at a factory', () => {
    const m = scene(
      {
        'line-frame': 'in_progress',
        'quality-check': 'in_progress',
        'extra-0': 'in_progress',
        'extra-1': 'in_progress',
      },
      withExtraWorks(2),
    )
    const boris = characterOf(m, 'boris')
    expect(boris.pose).toBe('buried')
    const pile = m.sprites.filter((s) => s.kind === 'pile' && s.objectId === 'boris')
    expect(pile.length).toBeGreaterThan(2)
    expect(pile.every((s) => s.art.startsWith('conveyor-part/') || s.art === 'item/crate')).toBe(
      true,
    )
    // The pile is in front of the character.
    expect(Math.min(...pile.map((s) => s.depth))).toBeGreaterThan(boris.depth)
  })

  it('EARS-855: papers everywhere else, and a place may name its own material', () => {
    const vera = (source: string) =>
      scene(
        {
          'town-key': 'in_progress',
          'release-content': 'in_progress',
          'extra-0': 'in_progress',
          'extra-1': 'in_progress',
        },
        source,
      ).sprites.filter((s) => s.kind === 'pile' && s.objectId === 'vera')
    const papers = vera(withExtraWorks(2, 'client-workshop', 'vera'))
    expect(papers.length).toBeGreaterThan(2)
    expect(papers.every((s) => s.art === 'item/document')).toBe(true)
    const parts = vera(
      withExtraWorks(2, 'client-workshop', 'vera').replace(
        'kind: building\n    region: client-land',
        'kind: building\n    material: parts\n    region: client-land',
      ),
    )
    expect(parts.every((s) => s.art.startsWith('conveyor-part/') || s.art === 'item/crate')).toBe(
      true,
    )
  })

  it('EARS-855: the pile grows with how far over the threshold the person is', () => {
    const height = (extra: number) => {
      const seed: Seed = { 'line-frame': 'in_progress', 'quality-check': 'in_progress' }
      for (let i = 0; i < extra; i += 1) seed[`extra-${i}`] = 'in_progress'
      const m = scene(seed, withExtraWorks(extra))
      const pile = m.sprites.filter((s) => s.kind === 'pile' && s.objectId === 'boris')
      const boris = characterOf(m, 'boris')
      return { top: boris.y - Math.min(...pile.map((s) => s.y)), count: pile.length }
    }
    const one = height(2) // 4 active, threshold 3 → over by 1
    const three = height(4) // over by 3
    expect(three.count).toBeGreaterThan(one.count)
    expect(three.top).toBeGreaterThan(one.top)
  })

  it('EARS-853: a person with no active current work stands in the capital', () => {
    const p = plans({ 'line-frame': 'done', 'quality-check': 'not_started' })
    expect(p.get('boris')).toMatchObject({
      action: 'stand',
      spot: { kind: 'capital' },
      workId: null,
    })
    const m = scene({})
    const capital = m.regions.find((r) => r.capital)!
    for (const person of ['anna', 'boris', 'vera']) {
      const c = characterOf(m, person)
      expect(c.pose).toBe('stand')
      expect(c.x).toBeGreaterThan(capital.x)
      expect(c.x).toBeLessThan(capital.x + capital.width)
      expect(c.y).toBeGreaterThan(capital.y)
      expect(c.y).toBeLessThan(capital.y + capital.height)
    }
  })
})

describe('several characters at one place (EARS-825)', () => {
  it('EARS-825: fanOut spreads several widths so none covers another, and stays centred', () => {
    const xs = fanOut([80, 80, 80], 1000)
    expect(xs[0]).toBeLessThan(xs[1])
    expect(xs[1]).toBeLessThan(xs[2])
    expect(xs[0] + xs[2]).toBeCloseTo(0)
    expect(xs[1] - xs[0]).toBeGreaterThanOrEqual(80)
    // Squeezed: neighbours overlap a little, but each keeps most of itself in view.
    const tight = fanOut([80, 80, 80, 80, 80], 200)
    for (let i = 1; i < tight.length; i += 1)
      expect(tight[i] - tight[i - 1]).toBeGreaterThanOrEqual(44)
  })

  it('EARS-825: everyone standing at one spot is fanned out and visible', () => {
    // Nobody active: all three stand together in the capital.
    const m = scene({})
    const cs = characters(m)
    for (const a of cs) {
      for (const b of cs) {
        if (a === b) continue
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.key} / ${b.key}`).toBeGreaterThan(
          0.55 * Math.max(a.width, b.width),
        )
      }
    }
    // Two people working at the factory.
    const f = scene({ 'line-frame': 'in_progress', 'line-belt': 'in_progress' })
    const [boris, anna] = [characterOf(f, 'boris'), characterOf(f, 'anna')]
    expect(Math.hypot(boris.x - anna.x, boris.y - anna.y)).toBeGreaterThan(
      0.55 * Math.max(boris.width, anna.width),
    )
  })

  it("EARS-825: characters keep off the things lying at places and off each place's name tag", () => {
    const m = scene({
      'line-frame': 'in_progress',
      'line-belt': 'in_progress',
      'release-content': 'in_progress',
    })
    const lying = m.sprites.filter((s) => s.kind === 'key' || s.kind === 'chair')
    for (const c of characters(m)) {
      for (const item of lying) {
        expect(Math.hypot(c.x - item.x, c.y - item.y), `${c.key} / ${item.key}`).toBeGreaterThan(60)
      }
    }
  })

  it("EARS-825: a character's name tag never meets another tag — the place's own or a neighbour's", () => {
    const tagBox = (s: SceneSprite) => {
      const w = Math.min(270, (s.label ?? '').length * 10.5) + 28
      const y = s.labelY ?? s.y + 10
      return { left: s.x - w / 2, right: s.x + w / 2, top: y, bottom: y + 32 }
    }
    for (const m of [
      scene({}),
      scene({
        'line-frame': 'in_progress',
        'line-belt': 'in_progress',
        'quality-check': 'delivering',
      }),
      scene({
        'line-frame': ['in_progress', 30],
        'line-belt': 'delivering',
        'town-key': 'waiting',
      }),
    ]) {
      const tagged = m.sprites.filter((s) => s.label && !s.hidden && s.kind !== 'goal')
      for (const c of characters(m)) {
        const a = tagBox(c)
        for (const other of tagged) {
          if (other === c) continue
          const b = tagBox(other)
          const meet = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
          expect(meet, `${c.key} / ${other.key}`).toBe(false)
        }
      }
    }
  })
})

describe('no badges, no ratings (EARS-850, EARS-856)', () => {
  it('EARS-850: nothing is drawn over a head — a character is one sprite, and nothing else hangs on it', () => {
    const m = scene({
      'line-frame': 'in_progress',
      'town-key': 'waiting',
      'partner-key': ['delivering', 30],
    })
    const kinds = new Set(m.sprites.map((s) => s.kind))
    for (const k of kinds) {
      expect([
        'place',
        'conveyor',
        'part',
        'obstacle',
        'goal',
        'key',
        'chair',
        'character',
        'pile',
        'bench',
      ]).toContain(k)
    }
    for (const c of characters(m)) {
      // The name plate under the feet is the only text; no state words.
      expect(c.label).toMatch(/^[А-ЯЁA-Z][а-яёa-z]+$/)
      // Nothing of the person's own hangs above the head.
      const above = m.sprites.filter(
        (s) => s.objectId === c.objectId && s !== c && s.kind !== 'pile' && s.kind !== 'bench',
      )
      expect(above).toHaveLength(0)
    }
    const json = JSON.stringify(m)
    expect(json).not.toMatch(/badge|icon|marker|status/i)
  })

  it('EARS-856: the scene carries no points, ratings or comparisons between people', () => {
    const m = scene({
      'line-frame': 'in_progress',
      'line-belt': 'delivering',
      'release-content': 'in_progress',
    })
    const keys = new Set(m.sprites.flatMap((s) => Object.keys(s)))
    for (const forbidden of ['score', 'points', 'rating', 'rank', 'count', 'progressOf']) {
      expect(keys.has(forbidden)).toBe(false)
    }
    // Character labels are the names only — no numbers next to a person.
    for (const c of characters(m)) expect(c.label).not.toMatch(/\d/)
  })
})
