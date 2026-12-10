// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  ALL_MEANINGS,
  CONVEYOR_PARTS,
  PLACEHOLDER_SPRITES,
  SPRITES,
  meaningKey,
  missingArt,
  spriteFor,
  validateCatalogue,
  WORLD_PLACE_KINDS,
  meaningOfPlace,
  SPRITE_URL_PREFIX,
  type Meaning,
} from '@/lib/world/catalogue'
import { evaluateRequest } from '@/lib/platform/hostAllowlist'

const PUBLIC_WORLD = path.join(process.cwd(), 'public', 'p', 'world')
const fileOf = (src: string) => path.join(process.cwd(), 'public', src)

describe('world sprite catalogue (spec 633 slice 4a)', () => {
  it('EARS-840: the committed catalogue maps each sprite to exactly one meaning', () => {
    expect(validateCatalogue(SPRITES)).toEqual([])
  })

  it('EARS-840: a sprite listed under two meanings is rejected', () => {
    const broken = [
      ...SPRITES,
      { sprite: 'key', meaning: { kind: 'tile', tile: 'road' } as Meaning },
    ]
    expect(validateCatalogue(broken)).toEqual([
      expect.stringContaining('sprite «key» has 2 meanings'),
    ])
  })

  it('EARS-840: two sprites claiming one meaning are rejected (the lookup would be ambiguous)', () => {
    const broken = [
      ...SPRITES,
      { sprite: 'look-a-stand-copy', meaning: { kind: 'character', look: 'a', pose: 'stand' } },
    ] as typeof SPRITES
    expect(validateCatalogue(broken)).toEqual([
      expect.stringContaining('meaning «character/a/stand» has 2 sprites'),
    ])
  })

  it('EARS-840: a meaning outside the model is rejected', () => {
    const broken = [
      ...SPRITES,
      { sprite: 'dragon', meaning: { kind: 'character', look: 'dragon', pose: 'stand' } },
    ] as unknown as typeof SPRITES
    expect(validateCatalogue(broken)).toEqual([
      expect.stringContaining('sprite «dragon» means «character/dragon/stand»'),
    ])
  })

  it('every catalogued sprite and placeholder is a committed file, and no cut file is unnamed', () => {
    const catalogued = [
      ...SPRITES.map((s) => `${s.sprite}.png`),
      ...Object.values(PLACEHOLDER_SPRITES).map((name) => `${name}.png`),
    ]
    for (const file of catalogued)
      expect(existsSync(path.join(PUBLIC_WORLD, file)), file).toBe(true)
    const onDisk = readdirSync(PUBLIC_WORLD).filter((f) => f.endsWith('.png'))
    expect(onDisk.sort()).toEqual([...catalogued].sort())
  })

  it('the loose conveyor parts are catalogued as parts, in the order the scene places them', () => {
    expect(CONVEYOR_PARTS.length).toBe(13)
    for (const name of CONVEYOR_PARTS) {
      expect(SPRITES.find((s) => s.sprite === name)?.meaning.kind).toBe('conveyor-part')
    }
  })

  it('EARS-832: every kind, state and action of the model resolves — art where drawn, a placeholder otherwise', () => {
    for (const meaning of ALL_MEANINGS) {
      const resolved = spriteFor(meaning)
      expect(existsSync(fileOf(resolved.src)), meaningKey(meaning)).toBe(true)
      const drawn = SPRITES.some((s) => meaningKey(s.meaning) === meaningKey(meaning))
      expect(resolved.placeholder, meaningKey(meaning)).toBe(!drawn)
    }
  })

  it('EARS-832: art without a drawing yet gets the placeholder of its own category', () => {
    // Since the second sheet (#636) only the doctor walking and the tiles lack
    // art; the other categories are shown with meanings no sheet draws.
    expect(spriteFor({ kind: 'character', look: 'doctor', pose: 'walk' })).toEqual({
      src: '/p/world/placeholder-character.png',
      placeholder: true,
    })
    const unDrawn = (meaning: object) => spriteFor(meaning as Meaning)
    expect(unDrawn({ kind: 'place', place: 'factory', state: 'ruined' })).toEqual({
      src: '/p/world/placeholder-building.png',
      placeholder: true,
    })
    expect(unDrawn({ kind: 'landmark', landmark: 'tower' })).toEqual({
      src: '/p/world/placeholder-building.png',
      placeholder: true,
    })
    expect(unDrawn({ kind: 'obstacle', obstacle: 'fence', state: 'broken' })).toEqual({
      src: '/p/world/placeholder-obstacle.png',
      placeholder: true,
    })
    expect(unDrawn({ kind: 'obstacle-line', obstacle: 'fence', piece: 'end' })).toEqual({
      src: '/p/world/placeholder-obstacle.png',
      placeholder: true,
    })
    expect(unDrawn({ kind: 'item', item: 'lamp' })).toEqual({
      src: '/p/world/placeholder-item.png',
      placeholder: true,
    })
    expect(spriteFor({ kind: 'tile', tile: 'road' })).toEqual({
      src: '/p/world/placeholder-tile.png',
      placeholder: true,
    })
  })

  it('EARS-832: drawn art resolves to its own sprite', () => {
    expect(spriteFor({ kind: 'character', look: 'a', pose: 'kneel' })).toEqual({
      src: '/p/world/look-a-kneel.png',
      placeholder: false,
    })
    expect(spriteFor({ kind: 'obstacle', obstacle: 'barrier', state: 'closed' })).toEqual({
      src: '/p/world/barrier-red.png',
      placeholder: false,
    })
  })

  it('EARS-832: a meaning the model does not know (unvalidated data) falls back instead of throwing', () => {
    const unknown = { kind: 'character', look: 'dragon', pose: 'fly' } as unknown as Meaning
    expect(spriteFor(unknown)).toEqual({
      src: '/p/world/placeholder-character.png',
      placeholder: true,
    })
    const alien = { kind: 'spaceship' } as unknown as Meaning
    expect(spriteFor(alien)).toEqual({ src: '/p/world/placeholder-item.png', placeholder: true })
  })

  it('missingArt lists exactly the meanings that fall back to a placeholder', () => {
    const missing = missingArt().map(meaningKey)
    expect(missing).toContain('character/doctor/walk')
    expect(missing).toContain('tile/road')
    expect(missing).not.toContain('character/a/stand')
    expect(missing).not.toContain('character/a/asleep')
    expect(missing).not.toContain('item/empty-chair')
    expect(missing.length + SPRITES.length).toBe(ALL_MEANINGS.length)
  })

  // review of #648, blocker 1: the key must not depend on property order
  it('EARS-832: a meaning written with its fields in another order still resolves to its art', () => {
    const reordered = { pose: 'kneel', look: 'a', kind: 'character' } as unknown as Meaning
    expect(spriteFor(reordered)).toEqual({ src: '/p/world/look-a-kneel.png', placeholder: false })
    const obstacle = {
      state: 'closed',
      obstacle: 'barrier',
      kind: 'obstacle',
    } as unknown as Meaning
    expect(spriteFor(obstacle)).toEqual({ src: '/p/world/barrier-red.png', placeholder: false })
    expect(meaningKey(reordered)).toBe('character/a/kneel')
  })

  it('EARS-840: a catalogue entry written in another field order is still a known, valid meaning', () => {
    const entries = SPRITES.map((s) =>
      s.sprite === 'key'
        ? { ...s, meaning: { item: 'key', kind: 'item' } as unknown as Meaning }
        : s,
    )
    expect(validateCatalogue(entries)).toEqual([])
  })

  // review of #648, blocker 2: place kinds are the spec's, pinned against the spec text
  it('EARS-832: the place kinds are exactly the ones the spec’s world file lists, and each resolves', () => {
    const spec = readFileSync(
      path.join(process.cwd(), 'docs', 'specs', '633-game-world.md'),
      'utf8',
    )
    const line = spec.split('\n').find((l) => l.startsWith('- `places`'))
    const listed = /`kind` from the catalogue \(([^)]*)\)/.exec(line ?? '')?.[1]
    const kinds = (listed ?? '')
      .replace(/…$/, '')
      .split(',')
      .map((k) => k.trim())
    expect([...WORLD_PLACE_KINDS].sort()).toEqual(kinds.sort())
    for (const kind of WORLD_PLACE_KINDS) {
      for (const state of ['lit', 'unlit'] as const) {
        const resolved = spriteFor(meaningOfPlace(kind, state))
        expect(existsSync(fileOf(resolved.src)), `${kind}/${state}`).toBe(true)
      }
    }
  })

  it('EARS-832: a conveyor place maps to the conveyor art, a gate place to the gatehouse art', () => {
    expect(spriteFor(meaningOfPlace('conveyor', 'lit'))).toEqual({
      src: '/p/world/conveyor-assembled.png',
      placeholder: false,
    })
    expect(spriteFor(meaningOfPlace('gate', 'lit'))).toEqual({
      src: '/p/world/gate-lit.png',
      placeholder: false,
    })
  })

  it('only the building kind has a construction state (the spec’s `construction: true`; the scene draws it in #640)', () => {
    const construction = ALL_MEANINGS.filter(
      (m) => m.kind === 'place' && m.state === 'construction',
    )
    expect(construction.map(meaningKey)).toEqual(['place/building/construction'])
  })

  it('a kind inherited from Object.prototype falls back to a placeholder, not to undefined', () => {
    for (const kind of ['constructor', 'toString', '__proto__']) {
      const resolved = spriteFor({ kind } as unknown as Meaning)
      expect(resolved).toEqual({ src: '/p/world/placeholder-item.png', placeholder: true })
    }
  })

  // review of #648, finding 3: the sprites must be reachable through the host allowlist
  it('every sprite URL is passed by the portal host allowlist (no allowlist change needed)', () => {
    expect(SPRITE_URL_PREFIX).toBe('/p/world/')
    for (const meaning of ALL_MEANINGS) {
      const { src } = spriteFor(meaning)
      expect(evaluateRequest('portal.bbm.academy', src, 'production'), src).toBe('pass')
    }
  })
})
