// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { placeWorld } from '@/lib/world/placement'
import { worldSchema, type World } from '@/lib/world/schema'

/**
 * The author of a saved status reaches every member's browser (#642: each card
 * of `panels.cards` and the conflict line). Spec 633 §Primitive cross-check:
 * the author is the member's display NAME — a member without one is shown as
 * «участник», and the e-mail never leaves the server (review of #664, note 1).
 *
 * The database and the member registry are mocked; the real storage door, the
 * status service and the panel models run, so what is asserted is the payload
 * the page hands to the client.
 */

const EMAIL = 'nameless.member@bbm.academy'

const rows = vi.hoisted(() => ({ value: [] as unknown[] }))
const members = vi.hoisted(() => ({ getMembersByIds: vi.fn() }))

vi.mock('@/lib/platform/db/client', () => ({
  getPlatformDb: () => ({
    select: () => ({ from: () => ({ where: async () => rows.value }) }),
  }),
}))
vi.mock('@/lib/member', () => members)

const { workStatuses } = await import('@/lib/world/status-service')
const { worldPanels } = await import('@/lib/world/panels')

const world: World = worldSchema.parse({
  title: 'Тестовый мир',
  regions: [{ id: 'capital', title: 'Столица', cell: [0, 0], capital: true }],
  people: [{ id: 'ilya', name: 'Илья Смирнов', look: 'a' }],
  places: [{ id: 'hall', title: 'Ратуша', kind: 'building', region: 'capital' }],
  goals: [{ id: 'launch', title: 'Первый поток школы', region: 'capital' }],
  works: [
    { id: 'script', title: 'Сценарий курса', place: 'hall', person: 'ilya', fills: 'launch' },
    { id: 'deck', title: 'Презентация', place: 'hall', fills: 'launch' },
  ],
})
const placed = placeWorld(world)
if (!placed.ok) throw new Error(placed.errors.join(' / '))
const shown = { world, example: false, file: 'stand · world.yaml' }
const session = { user: { email: 'reader@bbm.academy', roles: ['platform-user'] } }

const row = (workId: string, updatedBy: number) => ({
  workId,
  status: 'in_progress',
  statusChangedAt: new Date('2026-12-01T18:33:00Z'),
  version: 1,
  updatedBy,
})

beforeEach(() => {
  rows.value = [row('script', 7), row('deck', 8)]
  members.getMembersByIds.mockResolvedValue([
    { id: 7, name: '', email: EMAIL },
    { id: 8, name: 'Мария Ковалёва', email: 'maria@bbm.academy' },
  ])
})

describe('the author of a saved status sent to the client', () => {
  it('carries no e-mail for a member without a display name (shown as «участник»)', async () => {
    const result = await workStatuses(session as never, shown)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const panels = worldPanels(world, result.value, { example: false, layout: placed.layout })
    const payload = JSON.stringify(panels)

    expect(payload).not.toContain(EMAIL)
    expect(payload).not.toContain('@')
    // null → the card paints «участник» (WorldPanels `Последним менял`).
    expect(panels.cards.script?.changedBy).toBeNull()
    expect(panels.cards.deck?.changedBy).toBe('Мария Ковалёва')
  })

  it('treats a blank (whitespace) name as no name, never the e-mail', async () => {
    members.getMembersByIds.mockResolvedValue([{ id: 7, name: '   ', email: EMAIL }])
    rows.value = [row('script', 7)]
    const result = await workStatuses(session as never, shown)
    if (!result.ok) throw new Error('read refused')
    expect(result.value.get('script')?.changedBy).toBeNull()
    expect(
      JSON.stringify(worldPanels(world, result.value, { example: false, layout: placed.layout })),
    ).not.toContain(EMAIL)
  })
})
