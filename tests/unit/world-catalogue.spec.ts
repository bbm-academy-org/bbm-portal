// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs'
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
  type Meaning,
} from '@/lib/world/catalogue'

const PUBLIC_WORLD = path.join(process.cwd(), 'public', 'world')
const fileOf = (src: string) => path.join(process.cwd(), 'public', src)

describe('world sprite catalogue (spec 633 slice 4a)', () => {
  it('EARS-840: the committed catalogue maps each sprite to exactly one meaning', () => {
    expect(validateCatalogue(SPRITES)).toEqual([])
  })

  it('EARS-840: a sprite listed under two meanings is rejected', () => {
    const broken = [
      ...SPRITES,
      { sprite: 'key', meaning: { kind: 'item', item: 'empty-chair' } as Meaning },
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
    expect(spriteFor({ kind: 'character', look: 'b', pose: 'asleep' })).toEqual({
      src: '/world/placeholder-character.png',
      placeholder: true,
    })
    expect(spriteFor({ kind: 'place', place: 'factory', state: 'lit' })).toEqual({
      src: '/world/placeholder-building.png',
      placeholder: true,
    })
    expect(spriteFor({ kind: 'obstacle', obstacle: 'fence', state: 'open' })).toEqual({
      src: '/world/placeholder-obstacle.png',
      placeholder: true,
    })
    expect(spriteFor({ kind: 'item', item: 'empty-chair' })).toEqual({
      src: '/world/placeholder-item.png',
      placeholder: true,
    })
    expect(spriteFor({ kind: 'tile', tile: 'road' })).toEqual({
      src: '/world/placeholder-tile.png',
      placeholder: true,
    })
  })

  it('EARS-832: drawn art resolves to its own sprite', () => {
    expect(spriteFor({ kind: 'character', look: 'a', pose: 'kneel' })).toEqual({
      src: '/world/look-a-kneel.png',
      placeholder: false,
    })
    expect(spriteFor({ kind: 'obstacle', obstacle: 'barrier', state: 'closed' })).toEqual({
      src: '/world/barrier-red.png',
      placeholder: false,
    })
  })

  it('EARS-832: a meaning the model does not know (unvalidated data) falls back instead of throwing', () => {
    const unknown = { kind: 'character', look: 'dragon', pose: 'fly' } as unknown as Meaning
    expect(spriteFor(unknown)).toEqual({
      src: '/world/placeholder-character.png',
      placeholder: true,
    })
    const alien = { kind: 'spaceship' } as unknown as Meaning
    expect(spriteFor(alien)).toEqual({ src: '/world/placeholder-item.png', placeholder: true })
  })

  it('missingArt lists exactly the meanings that fall back to a placeholder', () => {
    const missing = missingArt().map(meaningKey)
    expect(missing).toContain('character/a/asleep')
    expect(missing).toContain('item/empty-chair')
    expect(missing).not.toContain('character/a/stand')
    expect(missing.length + SPRITES.length).toBe(ALL_MEANINGS.length)
  })
})
