// @vitest-environment node
import { describe, expect, it } from 'vitest'

import type { SceneDiff, SceneSprite } from '@/lib/world'
import { describeDiff, emptyDiff, playable, walkAt, walkMs } from '@/modules/world/view/diff-motion'

/** The moved building's walk and the diff mirror (spec 633 EARS-872, #645). */
describe('walkAt', () => {
  const from = { x: 100, y: 200 }
  const to = { x: 460, y: 200 }

  it('stands exactly on the old place at the start and on the new one at the end', () => {
    expect(walkAt(from, to, 0)).toEqual(from)
    const end = walkAt(from, to, 1)
    expect(end.x).toBeCloseTo(to.x)
    expect(end.y).toBeCloseTo(to.y)
  })

  it('walks — hops a little per step, never sinking below the line', () => {
    const hops = Array.from({ length: 41 }, (_, i) => walkAt(from, to, i / 40).y)
    expect(Math.min(...hops)).toBeLessThan(from.y)
    expect(Math.max(...hops)).toBeLessThanOrEqual(from.y + 1e-9)
  })

  it('moves forward along the line', () => {
    const xs = Array.from({ length: 11 }, (_, i) => walkAt(from, to, i / 10).x)
    for (let i = 1; i < xs.length; i += 1) expect(xs[i]).toBeGreaterThan(xs[i - 1])
  })
})

describe('walkMs', () => {
  it('a longer way takes longer, within bounds', () => {
    expect(walkMs({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(800)
    expect(walkMs({ x: 0, y: 0 }, { x: 600, y: 0 })).toBe(1200)
    expect(walkMs({ x: 0, y: 0 }, { x: 9000, y: 0 })).toBe(2400)
  })
})

describe('describeDiff', () => {
  it('names what appeared (^ rises out of the fog), left and moved', () => {
    const diff: SceneDiff = {
      added: [
        { key: 'goal:north', rises: true },
        { key: 'place:well', rises: false },
      ],
      removed: [{ key: 'place:barn' } as SceneSprite],
      moved: [{ key: 'place:shed', from: { x: 0, y: 0 }, to: { x: 1, y: 1 } }],
      revealed: [],
    }
    expect(describeDiff(diff)).toBe(
      'added=goal:north^,place:well removed=place:barn moved=place:shed revealed=0',
    )
    expect(emptyDiff(diff)).toBe(false)
    expect(emptyDiff({ added: [], removed: [], moved: [], revealed: [] })).toBe(true)
  })
})

describe('playable', () => {
  const some: SceneDiff = {
    added: [{ key: 'goal:north', rises: true }],
    removed: [],
    moved: [],
    revealed: [],
  }

  it('plays a non-empty diff', () => {
    expect(playable(some, false)).toBe(true)
  })

  it('under reduced motion the new world simply shows', () => {
    expect(playable(some, true)).toBe(false)
  })

  it('an empty diff or none plays nothing', () => {
    expect(playable({ added: [], removed: [], moved: [], revealed: [] }, false)).toBe(false)
    expect(playable(undefined, false)).toBe(false)
  })
})
