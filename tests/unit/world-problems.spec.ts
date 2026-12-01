// @vitest-environment node
import { describe, expect, it } from 'vitest'

import {
  characterPlans,
  currentStatuses,
  problemCount,
  worldProblems,
  worldSchema,
  type StatusRecord,
  type World,
} from '@/lib/world'

/**
 * The problems list's model (spec 633 slice 6d, #643): a pure function from the
 * shown world, the current statuses and the time to the rows of «Что мешает» —
 * closed obstacles with a started key, «жду другую сторону», stale works and
 * overloaded people (EARS-881), each with the place the camera flies to
 * (EARS-882). Stale and overloaded come from `personState`/`isStale`, the same
 * rules the characters use — there is no second definition here.
 */

const world: World = worldSchema.parse({
  title: 'Тестовый мир',
  settings: { stale_days: 14, overload_threshold: 3 },
  regions: [
    { id: 'capital', title: 'Столица', cell: [0, 0], capital: true },
    { id: 'shops', title: 'Мастерские', cell: [1, 0], road: true },
    { id: 'clients', title: 'Городок врачей', cell: [2, 0], road: true },
  ],
  people: [
    { id: 'ilya', name: 'Илья Смирнов', look: 'a' },
    { id: 'maria', name: 'Мария Ковалёва', look: 'b' },
    { id: 'oleg', name: 'Олег Петров', look: 'a' },
    { id: 'vera', name: 'Вера Лебедева', look: 'b' },
  ],
  places: [
    { id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' },
    { id: 'line', title: 'Конвейер уроков', kind: 'conveyor', region: 'shops' },
    { id: 'clinic', title: 'Клиника', kind: 'building', region: 'clients' },
    { id: 'site', title: 'Сайт школы', kind: 'building', region: 'capital' },
  ],
  obstacles: [
    { id: 'gate', title: 'Ворота в Городок врачей', kind: 'fence', region: 'clients' },
    { id: 'wall', title: 'Стена бумаг', kind: 'wall', region: 'clients' },
    { id: 'bar', title: 'Шлагбаум у студии', kind: 'barrier', region: 'shops' },
  ],
  goals: [{ id: 'launch', title: 'Первый поток школы', region: 'clients' }],
  works: [
    // gate: its key started, not done → a closed obstacle with a started key.
    { id: 'deal', title: 'Договор с клиникой', place: 'clinic', person: 'oleg', opens: 'gate' },
    // wall: its key never started → not a problem.
    { id: 'papers', title: 'Справки', place: 'clinic', opens: 'wall' },
    // bar: its key done → open, not a problem.
    { id: 'pass', title: 'Пропуск', place: 'hall', person: 'ilya', opens: 'bar' },
    { id: 'pilot', title: 'Пилотный выпуск', place: 'hall', person: 'oleg', waits_on: 'gate' },
    { id: 'pages', title: 'Страницы сайта', place: 'site', person: 'vera' },
    { id: 'fresh', title: 'Стойки и рама', place: 'line', person: 'ilya', part_of: 'line' },
    { id: 'old', title: 'Сценарий курса', place: 'hall', person: 'ilya', fills: 'launch' },
    { id: 'm1', title: 'Лента', place: 'line', person: 'maria', part_of: 'line' },
    { id: 'm2', title: 'Шестерня', place: 'line', person: 'maria', part_of: 'line' },
    { id: 'm3', title: 'Анкеты', place: 'clinic', person: 'maria' },
    { id: 'm4', title: 'Расписание', place: 'hall', person: 'maria' },
  ],
})

const NOW = new Date('2026-12-02T10:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()
const rec = (status: StatusRecord['status'], changedAt: string): StatusRecord => ({
  status,
  changedAt,
})

const saved = new Map<string, StatusRecord>([
  ['deal', rec('in_progress', daysAgo(2))],
  ['pass', rec('done', daysAgo(5))],
  ['pilot', rec('waiting', '2026-11-21T09:00:00Z')],
  // Vera's only active work, stale: she is asleep at it — and it is listed.
  ['pages', rec('in_progress', daysAgo(16))],
  // Ilya works at «fresh»; «old» is stale and NOT his shown work.
  ['fresh', rec('in_progress', daysAgo(1))],
  ['old', rec('in_progress', daysAgo(20))],
  ['m1', rec('in_progress', daysAgo(1))],
  ['m2', rec('in_progress', daysAgo(2))],
  ['m3', rec('delivering', daysAgo(3))],
  ['m4', rec('in_progress', daysAgo(4))],
  // A saved status of a work no longer in the file (EARS-867).
  ['gone', rec('waiting', daysAgo(30))],
])
const statuses = currentStatuses(world, saved)
const problems = worldProblems(world, statuses, NOW)

describe('the problems list (spec 633 slice 6d)', () => {
  it('EARS-881: lists the current problems of the four kinds, in kind order', () => {
    expect(problems.map((p) => [p.kind, p.title])).toEqual([
      ['locked', 'Ворота в Городок врачей'],
      ['waiting', 'Олег Петров ждёт: Ворота в Городок врачей'],
      ['stale', 'Страницы сайта'],
      ['stale', 'Сценарий курса'],
      ['overloaded', 'Мария Ковалёва'],
    ])
    expect(problems.map((p) => p.label)).toEqual([
      'Закрытый замок',
      'Жду другую сторону',
      'Давно не двигалось',
      'Давно не двигалось',
      'Перегружен',
    ])
  })

  it('EARS-881: each row says why, in one line', () => {
    expect(problems.map((p) => p.reason)).toEqual([
      'Ключ «Договор с клиникой» начат, но не готов',
      'Пилотный выпуск, ждёт с 21 ноября',
      'Вера Лебедева, без изменений 16 дней',
      'Илья Смирнов, без изменений 20 дней',
      '4 текущие работы одновременно',
    ])
  })

  it('EARS-881: an obstacle whose keys are not started, or all done, is not a problem', () => {
    const ids = problems.map((p) => p.id)
    expect(ids).not.toContain('locked:wall')
    expect(ids).not.toContain('locked:bar')
  })

  it('EARS-881: works that are not current are left out', () => {
    expect(problems.some((p) => p.id.endsWith(':gone'))).toBe(false)
    expect(problems.some((p) => p.reason.includes('gone'))).toBe(false)
  })

  it('EARS-881: the number on «Что мешает» is the length of the list', () => {
    expect(problemCount(world, statuses, NOW)).toBe(problems.length)
    expect(worldProblems(world, currentStatuses(world, new Map()), NOW)).toEqual([])
  })

  it('EARS-858: a stale work that is not a person’s shown work is in the list, not in the scene', () => {
    const plans = characterPlans(world, statuses, NOW)
    const ilya = plans.find((p) => p.personId === 'ilya')
    // The scene draws Ilya at his fresh work, kneeling — the stale one nowhere.
    expect(ilya).toMatchObject({ workId: 'fresh', action: 'kneel' })
    expect(plans.some((p) => p.workId === 'old')).toBe(false)
    expect(problems.find((p) => p.id === 'stale:old')).toMatchObject({
      kind: 'stale',
      target: { kind: 'work', id: 'old', placeId: 'hall' },
    })
  })

  it('EARS-882: every problem names the place the camera flies to', () => {
    expect(problems.map((p) => p.target)).toEqual([
      { kind: 'obstacle', id: 'gate' },
      // Where the person waits: the obstacle the work waits on.
      { kind: 'obstacle', id: 'gate' },
      // Vera sleeps at her stale shown work: the sleeper is lit.
      { kind: 'person', id: 'vera' },
      { kind: 'work', id: 'old', placeId: 'hall' },
      { kind: 'person', id: 'maria' },
    ])
  })

  it('EARS-881: a waiting work that is also stale is one row, not two', () => {
    const late = currentStatuses(world, new Map([['pilot', rec('waiting', daysAgo(40))]]))
    const rows = worldProblems(world, late, NOW)
    expect(rows.map((p) => p.id)).toEqual(['waiting:pilot'])
    expect(problemCount(world, late, NOW)).toBe(1)
  })

  it('EARS-881: a waiting work of nobody is titled by the work; several started keys are counted', () => {
    const w: World = worldSchema.parse({
      ...world,
      works: [
        { id: 'k1', title: 'Ключ 1', place: 'clinic', opens: 'gate' },
        { id: 'k2', title: 'Ключ 2', place: 'clinic', opens: 'gate' },
        { id: 'k3', title: 'Ключ 3', place: 'clinic', opens: 'gate' },
        { id: 'ask', title: 'Запрос в клинику', place: 'clinic' },
      ],
    })
    const s = currentStatuses(
      w,
      new Map([
        ['k1', rec('done', daysAgo(1))],
        ['k2', rec('in_progress', daysAgo(1))],
        ['k3', rec('delivering', daysAgo(1))],
        ['ask', rec('waiting', '2026-11-30T09:00:00Z')],
      ]),
    )
    const rows = worldProblems(w, s, NOW)
    expect(rows[0]).toMatchObject({ kind: 'locked', reason: 'Готово ключей: 1 из 3' })
    expect(rows[1]).toMatchObject({
      kind: 'waiting',
      title: 'Запрос в клинику',
      reason: 'Ждёт: Клиника, с 30 ноября',
      target: { kind: 'work', id: 'ask', placeId: 'clinic' },
    })
  })
})
