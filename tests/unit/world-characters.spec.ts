// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  buildScene,
  characterPlans,
  currentStatuses,
  ART_ASPECT,
  boxesOverlap,
  packCharacters,
  spriteBox,
  tagBox,
  type SceneBox,
  parseWorld,
  type SceneModel,
  type SceneSprite,
  type StatusRecord,
  type World,
  type WorldLayout,
  type WorkStatus,
} from '@/lib/world'

import type { Look, Pose } from '@/lib/world/catalogue'
import { figureWidth } from '@/lib/world/scene'

import { revealEverything } from './fixtures/world-reveal'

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

/** On ground revealed everywhere: the drawing rules apply on revealed ground (#671). */
function scene(seed: Seed, source = EXAMPLE): SceneModel {
  const { world, layout } = load(source)
  return buildScene(world, layout, statusesOf(world, seed), NOW, revealEverything(layout))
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
  it('EARS-854: a non-overloaded person whose shown work is stale sleeps in an armchair at that place', () => {
    const m = scene({ 'line-frame': ['in_progress', 20] })
    const boris = characterOf(m, 'boris')
    expect(boris.pose).toBe('asleep')
    // One sprite (#636): the armchair is part of the sleeping figure's art.
    expect(boris.art).toMatch(/^character\/[a-z]+\/asleep$/)
    expect(boris.placeholder).toBe(false)
    expect(boris.rotation).toBeUndefined()
    expect(m.sprites.filter((s) => s.objectId === 'boris')).toHaveLength(1)
    const factory = anchorOf(m, 'factory')
    expect(Math.abs(boris.x - factory.x)).toBeLessThan(260)
  })

  const overloaded = (extra: number, source?: string) => {
    const seed: Seed = { 'line-frame': 'in_progress', 'quality-check': 'in_progress' }
    for (let i = 0; i < extra; i += 1) seed[`extra-${i}`] = 'in_progress'
    return scene(seed, source ?? withExtraWorks(extra))
  }

  it('EARS-855: an overloaded person is buried under the place material — parts at a factory', () => {
    const m = overloaded(4) // 6 active, threshold 3 → over by 3
    const boris = characterOf(m, 'boris')
    expect(boris.pose).toBe('buried')
    expect(boris.art).toMatch(/^character\/[a-z]+\/buried-parts$/)
    expect(boris.placeholder).toBe(false)
    const spill = m.sprites.filter((s) => s.kind === 'pile' && s.objectId === 'boris')
    expect(spill.length).toBeGreaterThan(2)
    expect(spill.every((s) => s.art.startsWith('conveyor-part/') || s.art === 'item/crate')).toBe(
      true,
    )
    // What spills lies in front of the person.
    expect(Math.min(...spill.map((s) => s.depth))).toBeGreaterThan(boris.depth)
  })

  it('EARS-855: papers everywhere else, and a place may name its own material', () => {
    const vera = (source: string) =>
      scene(
        {
          'town-key': 'in_progress',
          'release-content': 'in_progress',
          'extra-0': 'in_progress',
          'extra-1': 'in_progress',
          'extra-2': 'in_progress',
          'extra-3': 'in_progress',
        },
        source,
      ).sprites.filter((s) => s.objectId === 'vera')
    const papers = vera(withExtraWorks(4, 'client-workshop', 'vera'))
    expect(papers.find((s) => s.kind === 'character')!.art).toMatch(/\/buried-papers$/)
    const paperSpill = papers.filter((s) => s.kind === 'pile')
    expect(paperSpill.length).toBeGreaterThan(2)
    expect(paperSpill.every((s) => s.art === 'item/document')).toBe(true)
    const parts = vera(
      withExtraWorks(4, 'client-workshop', 'vera').replace(
        'kind: building\n    region: client-land',
        'kind: building\n    material: parts\n    region: client-land',
      ),
    )
    expect(parts.find((s) => s.kind === 'character')!.art).toMatch(/\/buried-parts$/)
    expect(
      parts
        .filter((s) => s.kind === 'pile')
        .every((s) => s.art.startsWith('conveyor-part/') || s.art === 'item/crate'),
    ).toBe(true)
  })

  it('EARS-855: the pile grows with how far over the threshold the person is — wider, never over the shoulders', () => {
    const pileOf = (extra: number, source?: string) => {
      const m = overloaded(extra, source)
      const boris = characterOf(m, 'boris')
      const spill = m.sprites.filter((s) => s.kind === 'pile' && s.objectId === 'boris')
      const boxes = [boris, ...spill].map((s) => spriteBox(s))
      return {
        boris,
        arts: spill.map((s) => s.art),
        count: spill.length,
        width: Math.max(...boxes.map((b) => b.right)) - Math.min(...boxes.map((b) => b.left)),
        top: Math.min(...spill.map((s) => spriteBox(s).top)),
      }
    }
    const one = pileOf(2) // 4 active, threshold 3 → over by 1: the buried art alone
    const three = pileOf(4) // over by 3
    const seven = pileOf(8) // over by 7
    expect(one.count).toBe(0)
    expect(three.count).toBeGreaterThan(one.count)
    expect(seven.count).toBeGreaterThan(three.count)
    expect(seven.width).toBeGreaterThan(three.width)
    expect(three.width).toBeGreaterThan(one.width)
    // Nothing that spills rises past the lower half of the buried figure.
    for (const { boris, top } of [three, seven]) {
      const figure = spriteBox(boris)
      expect(top, 'spill top').toBeGreaterThanOrEqual(
        figure.top + 0.5 * (figure.bottom - figure.top),
      )
    }
    // Under papers too (a place that names its own material).
    const papers = pileOf(
      4,
      withExtraWorks(4).replace(/(\n  - id: factory\n)/, '$1    material: papers\n'),
    )
    expect(papers.boris.art).toMatch(/\/buried-papers$/)
    expect(papers.arts.every((a) => a === 'item/document')).toBe(true)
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
  it('EARS-825: packCharacters stands everyone on the yard in front of the base, then a line further forward — nothing meets', () => {
    const figure = { left: -40, right: 40, top: -124, bottom: 0 }
    const tag = { left: -50, right: 50, top: 7, bottom: 48 }
    const area = { left: -170, right: 170, top: 4, bottom: 1400 }
    const own = { left: -70, right: 70, top: 7, bottom: 48 }
    const spots = packCharacters(Array(5).fill({ figure, tag }), area, [own])
    expect(spots.every(Boolean)).toBe(true)
    const placed = spots.map((p) => ({
      figure: { left: p!.x - 40, right: p!.x + 40, top: p!.y - 124, bottom: p!.y },
      tag: { left: p!.x - 50, right: p!.x + 50, top: p!.y + 7, bottom: p!.y + 48 },
    }))
    // The first two stand on the front line, heads clear of the base, right
    // then left of the own tag; the rest step forward, never back onto the base.
    expect(spots[0]!.y).toBe(128)
    expect(spots[1]!.y).toBe(128)
    expect(spots[0]!.x).toBeGreaterThan(0)
    expect(spots[1]!.x).toBeLessThan(0)
    expect(spots[2]!.y).toBeGreaterThan(128)
    for (const [i, a] of placed.entries()) {
      for (const b of [a.figure, a.tag]) {
        expect(b.left).toBeGreaterThanOrEqual(area.left)
        expect(b.right).toBeLessThanOrEqual(area.right)
        expect(b.top).toBeGreaterThanOrEqual(area.top)
        expect(boxesOverlap(b, own)).toBe(false)
      }
      for (const other of placed.slice(i + 1)) {
        for (const x of [a.figure, a.tag])
          for (const y of [other.figure, other.tag]) expect(boxesOverlap(x, y)).toBe(false)
      }
    }
    // A crowd larger than the ground is told so, not stacked on itself.
    const shallow = { ...area, bottom: 200 }
    expect(packCharacters(Array(6).fill({ figure, tag }), shallow, [own]).some((p) => !p)).toBe(
      true,
    )
  })

  it('EARS-825: the boxes the scene packs by match the cut art', () => {
    const m = scene(
      {
        'line-frame': 'in_progress',
        'quality-check': 'in_progress',
        'extra-0': 'in_progress',
        'extra-1': 'in_progress',
        'line-belt': 'delivering',
        'release-content': 'in_progress',
      },
      withExtraWorks(2),
    )
    const drawn = m.sprites.filter((s) => (s.kind === 'character' || s.kind === 'pile') && s.src)
    expect(drawn.length).toBeGreaterThan(2)
    for (const s of drawn) {
      const png = readFileSync(join(process.cwd(), 'public', s.src))
      const ratio = png.readUInt32BE(20) / png.readUInt32BE(16)
      expect(ART_ASPECT[s.art], s.art).toBeCloseTo(ratio, 2)
    }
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
      const tagged = m.sprites.filter((s) => s.label && s.kind !== 'goal')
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

/** Two more people, so four can be at the factory at once. */
function crowdedFactory(extraForBoris: number, more: number = 0): string {
  const extras = Array.from({ length: more }, (_, i) => i)
  const source = withExtraWorks(extraForBoris).replace(
    /\npeople:\n/,
    '\npeople:\n  - id: katya\n    name: Катя\n    look: a\n  - id: fyodor\n    name: Фёдор (стенд)\n    look: b\n' +
      extras.map((i) => `  - id: guest-${i}\n    name: Гость ${i}\n    look: b\n`).join(''),
  )
  return source.replace(
    /\nworks:\n/,
    '\nworks:\n  - id: katya-work\n    title: Работа Кати\n    place: factory\n    person: katya\n' +
      '  - id: fyodor-work\n    title: Работа Фёдора\n    place: factory\n    person: fyodor\n' +
      extras
        .map(
          (i) =>
            `  - id: guest-work-${i}\n    title: Гость ${i}\n    place: factory\n    person: guest-${i}\n`,
        )
        .join(''),
  )
}

const union = (bs: SceneBox[]): SceneBox =>
  bs.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    right: Math.max(a.right, b.right),
    top: Math.min(a.top, b.top),
    bottom: Math.max(a.bottom, b.bottom),
  }))

/** How tall a place, an obstacle or a goal may be drawn above its foot (`scene.ts` OBJECT_HEIGHT). */
const OBJECT_HEIGHT = 250

/** The box everything that is not a character covers on the scene plane. */
function artBox(s: SceneSprite): SceneBox {
  if (s.kind === 'place' || s.kind === 'obstacle' || s.kind === 'conveyor' || s.kind === 'goal') {
    return {
      left: s.x - s.width / 2,
      right: s.x + s.width / 2,
      top: s.y - OBJECT_HEIGHT,
      bottom: s.y,
    }
  }
  return spriteBox(s)
}

/**
 * The hard rules of #641 for every character of a scene: its figure (with its
 * spill) meets no building, obstacle, conveyor, goal, key or chair, no
 * other character, no name tag and no street; it is drawn at ≥ 90 % of its
 * full size; its tag hangs under it and meets no other tag.
 */
function expectCharactersClear(m: SceneModel) {
  const people = characters(m)
  const figureOf = (c: SceneSprite) =>
    union(
      m.sprites
        .filter((s) => s.objectId === c.objectId && (s.kind === 'character' || s.kind === 'pile'))
        .map(spriteBox),
    )
  const tagOf = (s: SceneSprite) => tagBox(s.label!, s.x, s.labelY ?? s.y + 10)
  const art = m.sprites.filter((s) => !['character', 'pile'].includes(s.kind))
  const objectTags = art
    .filter((s) => s.label && s.kind !== 'goal')
    .map((s) => ({ key: s.key, box: tagOf(s) }))
  const streets = m.streets.map((st) => ({
    left: Math.min(st.from.x, st.to.x) - 27,
    right: Math.max(st.from.x, st.to.x) + 27,
    top: Math.min(st.from.y, st.to.y) - 27,
    bottom: Math.max(st.from.y, st.to.y) + 27,
  }))
  const capital = m.regions.find((r) => r.landmark)?.landmark
  const castle = capital
    ? { left: capital.x - 165, right: capital.x + 165, top: capital.y - 280, bottom: capital.y }
    : null
  const shapes = people.map((c) => ({ c, figure: figureOf(c), tag: tagOf(c) }))
  for (const [i, { c, figure, tag }] of shapes.entries()) {
    for (const s of art) {
      expect(boxesOverlap(figure, artBox(s)), `${c.key} on ${s.key}`).toBe(false)
    }
    for (const t of objectTags) {
      expect(boxesOverlap(figure, t.box), `${c.key} on tag ${t.key}`).toBe(false)
      expect(boxesOverlap(tag, t.box), `${c.key} tag on tag ${t.key}`).toBe(false)
    }
    for (const [n, st] of streets.entries()) {
      expect(boxesOverlap(figure, st), `${c.key} on street ${n}`).toBe(false)
      expect(boxesOverlap(tag, st), `${c.key} tag on street ${n}`).toBe(false)
    }
    if (castle) expect(boxesOverlap(figure, castle), `${c.key} on the castle`).toBe(false)
    for (const o of shapes.slice(i + 1)) {
      const pair = `${c.key} / ${o.c.key}`
      expect(boxesOverlap(figure, o.figure), `${pair} figures`).toBe(false)
      expect(boxesOverlap(tag, o.tag), `${pair} tags`).toBe(false)
      expect(boxesOverlap(figure, o.tag), `${pair} figure / tag`).toBe(false)
      expect(boxesOverlap(tag, o.figure), `${pair} tag / figure`).toBe(false)
    }
    // The tag hangs under its own person.
    expect(Math.abs((tag.left + tag.right) / 2 - (figure.left + figure.right) / 2)).toBeLessThan(
      (figure.right - figure.left) / 2,
    )
    expect(tag.top, `${c.key} tag under the figure`).toBeGreaterThanOrEqual(figure.bottom - 15)
    // Never drawn smaller than 90 % of its full size.
    const [, look, pose] = c.art.split('/')
    const full = figureWidth(look as Look, pose as Pose)
    expect(c.width, `${c.key} size`).toBeGreaterThanOrEqual(0.9 * full)
  }
}

describe('a crowd at one place stays readable (EARS-852, EARS-825)', () => {
  const buried: Seed = {
    'line-frame': 'in_progress',
    'quality-check': 'in_progress',
    'extra-0': 'in_progress',
    'extra-1': 'in_progress',
  }
  const cases: Array<[string, Seed, string[], number, number]> = [
    ['2: buried + kneeling', { ...buried, 'line-belt': 'in_progress' }, ['boris', 'anna'], 2, 0],
    [
      '3: buried + kneeling + asleep',
      { ...buried, 'line-belt': 'in_progress', 'katya-work': ['in_progress', 30] },
      ['boris', 'anna', 'katya'],
      2,
      0,
    ],
    [
      '4: buried + kneeling + asleep + carrying',
      {
        ...buried,
        'line-belt': 'in_progress',
        'katya-work': ['in_progress', 30],
        'fyodor-work': 'delivering',
      },
      ['boris', 'anna', 'katya', 'fyodor'],
      2,
      0,
    ],
    [
      '3: a tall pile + kneeling + carrying',
      {
        ...buried,
        'extra-2': 'in_progress',
        'extra-3': 'in_progress',
        'line-belt': 'in_progress',
        'fyodor-work': 'delivering',
      },
      ['boris', 'anna', 'fyodor'],
      4,
      0,
    ],
    [
      '8: everyone at the factory',
      {
        ...buried,
        'line-belt': 'in_progress',
        'katya-work': ['in_progress', 30],
        'fyodor-work': 'delivering',
        'guest-work-0': 'in_progress',
        'guest-work-1': 'delivering',
        'guest-work-2': ['in_progress', 30],
        'guest-work-3': 'in_progress',
      },
      ['boris', 'anna', 'katya', 'fyodor', 'guest-0', 'guest-1', 'guest-2', 'guest-3'],
      2,
      4,
    ],
  ]

  for (const [name, seed, ids, extra, more] of cases) {
    it(`EARS-852: ${name} — on the yard in front of the place, at full size, nothing meets`, () => {
      const m = scene(seed, crowdedFactory(extra, more))
      const factory = anchorOf(m, 'factory')
      const others = m.sprites.filter(
        (s) => (s.kind === 'place' || s.kind === 'obstacle') && s.objectId !== 'factory',
      )
      for (const id of ids) {
        const c = characterOf(m, id)
        // In front of the factory's base, and in its own yard: nearer the
        // factory than any other place's or obstacle's side.
        expect(c.y, id).toBeGreaterThan(factory.y)
        for (const o of others) {
          expect(Math.abs(c.x - factory.x), `${id} / ${o.key}`).toBeLessThan(
            Math.abs(c.x - o.x) + Math.abs(c.y - o.y),
          )
        }
      }
      expect(ids.some((id) => characterOf(m, id).pose === 'buried')).toBe(true)
      // Up to four stand side by side on one front line, as the design shows them.
      if (ids.length <= 4) {
        // Everyone, asleep in an armchair or buried too, stands on the art's foot.
        const feet = ids.map((id) => characterOf(m, id).y)
        expect(new Set(feet).size, feet.join(' ')).toBe(1)
      }
      expectCharactersClear(m)
    })
  }

  it('EARS-825: keys and empty chairs never lie on a street', () => {
    const mini = readFileSync(join(process.cwd(), 'tests/fixtures/world/stand-mini.yaml'), 'utf8')
    for (const m of [scene({}), scene(cases[4][1], crowdedFactory(2, 4)), scene({}, mini)]) {
      const lying = m.sprites.filter((s) => s.kind === 'key' || s.kind === 'chair')
      expect(lying.length).toBeGreaterThan(0)
      for (const s of lying) {
        for (const st of m.streets) {
          const band = {
            left: Math.min(st.from.x, st.to.x) - 27,
            right: Math.max(st.from.x, st.to.x) + 27,
            top: Math.min(st.from.y, st.to.y) - 27,
            bottom: Math.max(st.from.y, st.to.y) + 27,
          }
          expect(boxesOverlap(spriteBox(s), band), s.key).toBe(false)
        }
      }
    }
  })

  it('EARS-820: places, obstacles, goals and streets stand where the file puts them — whatever the statuses and the time', () => {
    // The review's case: guests at a second place too, a crowd that turns stale
    // overnight — the yards are sized from the file, so nothing moves.
    const source = crowdedFactory(2, 4).replace(
      /(  - id: guest-work-[0-2]\n    title: [^\n]+\n    place: )factory/g,
      '$1client-workshop',
    )
    const { world, layout } = load(source)
    const geometry = (m: SceneModel) => ({
      anchors: m.sprites
        .filter((s) => s.kind === 'place' || s.kind === 'obstacle' || s.kind === 'goal')
        .map((s) => `${s.objectId}@${s.x},${s.y}`)
        .sort(),
      streets: m.streets.map((st) => [st.region, st.from.x, st.from.y, st.to.x, st.to.y]),
      roads: m.roads.map((r) => r.points),
      landmarks: m.regions.map((r) => r.landmark ?? null),
    })
    const statusSets: Seed[] = [
      {},
      { ...cases[4][1], 'guest-work-0': ['in_progress', 13], 'guest-work-1': ['delivering', 13] },
    ]
    const later = new Date(NOW.getTime() + 2 * 86_400_000)
    const shots: SceneModel[] = []
    for (const seed of statusSets) {
      const statuses = statusesOf(world, seed)
      for (const now of [NOW, later]) {
        shots.push(buildScene(world, layout, statuses, now, revealEverything(layout)))
      }
    }
    const first = geometry(shots[0])
    expect(first.anchors.length).toBeGreaterThan(5)
    for (const shot of shots.slice(1)) expect(geometry(shot)).toEqual(first)
    // The crowded scene really differs from the empty one — and stays clear.
    expect(characters(shots[2]).filter((c) => c.pose !== 'stand').length).toBeGreaterThan(5)
    for (const shot of shots) expectCharactersClear(shot)
  })

  it('EARS-852: characters are always drawn at full size — never shrunk to fit', () => {
    const m = scene({ 'line-frame': 'in_progress', 'line-belt': 'in_progress' })
    // Both kneel: each look's kneeling cut at its full width.
    for (const id of ['boris', 'anna']) {
      const c = characterOf(m, id)
      expect(c.width, id).toBe(figureWidth(c.art.split('/')[1] as Look, 'kneel'))
    }
    const crowd = scene(cases[4][1], crowdedFactory(2, 4))
    for (const c of characters(crowd)) {
      expect(c.width, c.key).toBeGreaterThanOrEqual(64)
    }
  })

  it('EARS-825: the example and stand-mini worlds under many seeds — no character on art, a tag, a street or another', () => {
    const mini = readFileSync(join(process.cwd(), 'tests/fixtures/world/stand-mini.yaml'), 'utf8')
    for (const seed of [
      {},
      { 'line-frame': 'in_progress', 'line-belt': 'in_progress', 'quality-check': 'delivering' },
      { 'line-frame': ['in_progress', 30], 'line-belt': 'delivering', 'town-key': 'waiting' },
      { 'line-frame': 'waiting', 'line-belt': 'waiting', 'release-content': 'in_progress' },
    ] as Seed[]) {
      expectCharactersClear(scene(seed))
      expectCharactersClear(scene(seed, mini))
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
      ]).toContain(k)
    }
    for (const c of characters(m)) {
      // The name plate under the feet is the only text; no state words.
      expect(c.label).toMatch(/^[А-ЯЁA-Z][а-яёa-z]+$/)
      // Nothing of the person's own hangs above the head.
      const above = m.sprites.filter(
        (s) => s.objectId === c.objectId && s !== c && s.kind !== 'pile',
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
