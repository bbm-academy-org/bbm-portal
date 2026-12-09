// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  placeWorld,
  worldPanels,
  worldSchema,
  type PanelStatus,
  type World,
  type WorldLayout,
} from '@/lib/world'

/**
 * The game panels' models (spec 633 slice 6c, #642): pure functions from the
 * shown world and the saved statuses to what the work card, the person's list,
 * the obstacle's keys, the goal's recipe and the atlas show. The panels in
 * `src/modules/world/view/**` only paint these.
 */

const world: World = worldSchema.parse({
  title: 'Тестовый мир',
  regions: [
    { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
    { id: 'shops', title: 'Мастерские', cell: [1, 0] },
    { id: 'clients', title: 'Городок врачей', cell: [2, 0] },
  ],
  people: [
    { id: 'ilya', name: 'Илья Смирнов', look: 'a' },
    { id: 'maria', name: 'Мария Ковалёва', look: 'b' },
    { id: 'oleg', name: 'Олег Петров', look: 'a' },
  ],
  places: [
    { id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' },
    { id: 'line', title: 'Конвейер уроков', kind: 'conveyor', region: 'shops' },
    { id: 'clinic', title: 'Клиника', kind: 'building', region: 'clients' },
  ],
  obstacles: [
    { id: 'gate', title: 'Ворота в Городок врачей', kind: 'fence', region: 'clients' },
    { id: 'wall', title: 'Стена бумаг', kind: 'wall', region: 'clients' },
  ],
  goals: [{ id: 'launch', title: 'Первый поток школы', region: 'clients' }],
  works: [
    { id: 'frame', title: 'Стойки и рама', place: 'line', person: 'ilya', part_of: 'line' },
    { id: 'script', title: 'Сценарий курса', place: 'hall', person: 'ilya', fills: 'launch' },
    { id: 'deal', title: 'Договор с клиникой', place: 'clinic', person: 'oleg', opens: 'gate' },
    { id: 'papers', title: 'Справки', place: 'clinic', person: 'maria', opens: 'wall' },
    { id: 'lectors', title: 'Список лекторов', place: 'clinic', person: 'maria', fills: 'launch' },
    {
      id: 'pilot',
      title: 'Пилотный выпуск',
      place: 'hall',
      person: 'oleg',
      fills: 'launch',
      waits_on: 'gate',
    },
    { id: 'edit', title: 'Монтаж выпусков', place: 'hall', fills: 'launch' },
  ],
})

/** The world's layout: the atlas lists only the obstacles on revealed ground (#671). */
function layoutOf(w: World): WorldLayout {
  const placed = placeWorld(w)
  if (!placed.ok) throw new Error(placed.errors.join(' / '))
  return placed.layout
}
const layout = layoutOf(world)

const at = (iso: string) => new Date(iso)
const saved = (
  status: PanelStatus['status'],
  version: number,
  changedBy: string | null = 'Мария Ковалёва',
  changedAt: Date | null = at('2026-11-28T11:05:00Z'),
): PanelStatus => ({ status, version, changedBy, changedAt })

const statuses = new Map<string, PanelStatus>([
  ['frame', saved('in_progress', 3)],
  ['script', saved('done', 2, 'Илья Смирнов')],
  ['deal', saved('in_progress', 1)],
  ['papers', saved('done', 1)],
  ['lectors', saved('done', 4)],
  ['pilot', saved('waiting', 2)],
])

const panels = worldPanels(world, statuses, { example: false, layout })

describe('world panels (spec 633 slice 6c)', () => {
  it('EARS-861: a work card shows title, place, person, status and who changed it last and when', () => {
    const card = panels.cards.frame
    expect(card).toMatchObject({
      id: 'frame',
      title: 'Стойки и рама',
      place: 'Конвейер уроков',
      region: 'Мастерские',
      person: 'Илья Смирнов',
      status: 'in_progress',
      version: 3,
      changedBy: 'Мария Ковалёва',
      editable: true,
    })
    // Moscow time, the day and the month in words (design pick 3b card).
    expect(card.changedAt).toBe('28 ноября, 14:05')
  })

  it('EARS-859/861: a work never changed is «не начато» at version 0 with no author', () => {
    const card = panels.cards.edit
    expect(card).toMatchObject({ status: 'not_started', version: 0, changedBy: null })
    expect(card.changedAt).toBeNull()
    expect(card.person).toBeNull()
  })

  it('EARS-869: in the public example no card is editable', () => {
    const example = worldPanels(world, statuses, { example: true, layout })
    expect(Object.values(example.cards).every((c) => !c.editable)).toBe(true)
    expect(example.example).toBe(true)
  })

  it('EARS-860: a person lists their current works in file order, each with its place and status', () => {
    expect(panels.people.maria).toEqual({
      id: 'maria',
      name: 'Мария Ковалёва',
      works: [
        {
          id: 'papers',
          title: 'Справки',
          place: 'Клиника',
          person: 'Мария Ковалёва',
          status: 'done',
        },
        {
          id: 'lectors',
          title: 'Список лекторов',
          place: 'Клиника',
          person: 'Мария Ковалёва',
          status: 'done',
        },
      ],
    })
  })

  it('EARS-867: a saved status of a work no longer in the file is left out', () => {
    const withGone = new Map(statuses).set('gone', saved('in_progress', 7))
    const p = worldPanels(world, withGone, { example: false, layout })
    expect(p.cards.gone).toBeUndefined()
    expect(p.people.ilya.works.map((w) => w.id)).toEqual(['frame', 'script'])
  })

  it('EARS-849: an obstacle shows each key work, whether done, and who does it', () => {
    expect(panels.obstacles.gate).toEqual({
      id: 'gate',
      title: 'Ворота в Городок врачей',
      region: 'Городок врачей',
      open: false,
      keys: [
        {
          id: 'deal',
          title: 'Договор с клиникой',
          place: 'Клиника',
          person: 'Олег Петров',
          status: 'in_progress',
        },
      ],
    })
    expect(panels.obstacles.wall.open).toBe(true)
  })

  it('EARS-845: a goal recipe shows each input done or missing, who does the missing ones, and «k из n»', () => {
    const r = panels.goals.launch
    expect(r).toMatchObject({ id: 'launch', title: 'Первый поток школы', done: 2, total: 4 })
    expect(r.slots).toEqual([
      {
        workId: 'script',
        title: 'Сценарий курса',
        who: 'Илья Смирнов',
        done: true,
        nobody: false,
        state: 'готово',
        item: 'document',
      },
      {
        workId: 'lectors',
        title: 'Список лекторов',
        who: 'Мария Ковалёва',
        done: true,
        nobody: false,
        state: 'готово',
        item: 'document',
      },
      {
        workId: 'pilot',
        title: 'Пилотный выпуск',
        who: 'Олег Петров',
        done: false,
        nobody: false,
        state: 'ждёт: Ворота в Городок врачей',
        item: 'document',
      },
      {
        workId: 'edit',
        title: 'Монтаж выпусков',
        who: 'стул пустой',
        done: false,
        nobody: true,
        state: 'никто не взялся',
        item: 'document',
      },
    ])
  })

  it('a recipe slot shows the art of where its input is made: a conveyor, a town, else a document', () => {
    const w = worldSchema.parse({
      ...world,
      works: world.works.map((x) =>
        x.id === 'script'
          ? { ...x, place: 'line' }
          : x.id === 'pilot'
            ? { ...x, place: 'clinic' }
            : x,
      ),
      places: [
        ...world.places.filter((p) => p.id !== 'clinic'),
        { ...world.places[2], kind: 'town' },
      ],
    })
    const slots = worldPanels(w, statuses, { example: false, layout: layoutOf(w) }).goals.launch
      .slots
    expect(slots.map((s) => s.item)).toEqual([
      'conveyor-assembled',
      'doctor-stand',
      'doctor-stand',
      'document',
    ])
  })

  it('EARS-868: the atlas lists goals with «k из n», obstacles open or closed, people with their work counts', () => {
    expect(panels.atlas).toEqual({
      goals: [{ id: 'launch', title: 'Первый поток школы', done: 2, total: 4 }],
      obstacles: [
        { id: 'gate', title: 'Ворота в Городок врачей', open: false },
        { id: 'wall', title: 'Стена бумаг', open: true },
      ],
      people: [
        { id: 'ilya', name: 'Илья Смирнов', works: 2 },
        { id: 'maria', name: 'Мария Ковалёва', works: 2 },
        { id: 'oleg', name: 'Олег Петров', works: 2 },
      ],
      // The one work nobody does (`edit`) is a recipe input: in the recipe, not here (#720).
      places: [],
    })
  })

  it('is plain data: it survives the server → client boundary unchanged', () => {
    expect(JSON.parse(JSON.stringify(panels))).toEqual(panels)
  })
})
