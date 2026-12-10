// @vitest-environment node
import { describe, expect, it } from 'vitest'

import { placeWorld, worldPanels, worldSchema, type PanelStatus, type World } from '@/lib/world'

/**
 * The atlas lists the works nobody does that no other list reaches (spec 633
 * EARS-868, #720): a work with no person is in no person's list, and unless it
 * is a key (`opens`) or a recipe input (`fills`) it is in no keys panel or
 * recipe either — only a click on its chair found it. The atlas lists such
 * works under their place, places on revealed ground only (EARS-835: nothing
 * on fogged ground is listed or flown to).
 */

const world: World = worldSchema.parse({
  title: 'Мир атласа',
  regions: [
    { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
    { id: 'far', title: 'Дальний край', cell: [2, 0] },
  ],
  people: [{ id: 'ilya', name: 'Илья Смирнов', look: 'a' }],
  places: [
    { id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' },
    { id: 'shed', title: 'Сарай', kind: 'building', region: 'capital' },
    { id: 'lab', title: 'Лаборатория', kind: 'studio', region: 'far' },
  ],
  obstacles: [{ id: 'gate', title: 'Ворота', kind: 'fence', region: 'far' }],
  goals: [{ id: 'launch', title: 'Запуск', region: 'far' }],
  roads: [{ id: 'far-road', to: 'launch', via: ['lab', 'gate'] }],
  works: [
    // Somebody does it: in that person's list, not here.
    { id: 'plan', title: 'План', place: 'hall', person: 'ilya' },
    // Nobody does them, and they are neither a key nor a recipe input: listed.
    { id: 'shelf', title: 'Полка для архива', place: 'hall' },
    { id: 'roof', title: 'Крыша сарая', place: 'shed' },
    { id: 'sign', title: 'Вывеска', place: 'hall' },
    // A key and a recipe input nobody does: in the keys panel and the recipe.
    { id: 'pass', title: 'Пропуск', place: 'hall', opens: 'gate' },
    { id: 'demo', title: 'Демо', place: 'hall', fills: 'launch' },
    // On fogged ground (nothing started near the lab, its road unwalked): not listed.
    { id: 'probe', title: 'Пробы', place: 'lab' },
  ],
})

const placed = placeWorld(world)
if (!placed.ok) throw new Error(placed.errors.join(' / '))
const layout = placed.layout

const NEVER = new Map<string, PanelStatus>()

describe('the atlas lists works nobody does under their place (EARS-868, #720)', () => {
  it('lists, per place on revealed ground, the works with no person that are neither a key nor a recipe input', () => {
    const panels = worldPanels(world, NEVER, { example: false, layout })
    expect(panels.atlas.places).toEqual([
      {
        id: 'hall',
        title: 'Ратуша',
        works: [
          { id: 'shelf', title: 'Полка для архива', status: 'not_started' },
          { id: 'sign', title: 'Вывеска', status: 'not_started' },
        ],
      },
      {
        id: 'shed',
        title: 'Сарай',
        works: [{ id: 'roof', title: 'Крыша сарая', status: 'not_started' }],
      },
    ])
  })

  it('a place on fogged ground is not listed; it is once the ground around it is revealed', () => {
    const fogged = worldPanels(world, NEVER, { example: false, layout })
    expect(fogged.atlas.places.map((p) => p.id)).not.toContain('lab')
    // A started work at the lab reveals the ground round it (EARS-834,
    // «Terms»); works do not move objects, so the layout is the same.
    const trial = { id: 'trial', title: 'Опыт', place: 'lab', person: 'ilya' }
    const started = worldPanels(
      { ...world, works: [...world.works, trial] },
      new Map([['trial', { status: 'in_progress', version: 1, changedBy: null, changedAt: null }]]),
      { example: false, layout },
    )
    expect(started.atlas.places.find((p) => p.id === 'lab')?.works).toEqual([
      { id: 'probe', title: 'Пробы', status: 'not_started' },
    ])
  })

  it('each listed work has its card, which opens the same way a person’s list entry does', () => {
    const panels = worldPanels(world, NEVER, { example: false, layout })
    for (const place of panels.atlas.places) {
      for (const work of place.works) {
        expect(panels.cards[work.id]).toMatchObject({
          id: work.id,
          placeId: place.id,
          person: null,
        })
      }
    }
  })
})
