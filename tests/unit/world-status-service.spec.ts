// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { World } from '@/lib/world/schema'

/**
 * The session-gated work status operations of the game world (spec 633 slice 3,
 * #639). The storage door (`@/lib/world/status-store`) is mocked: what is under
 * test is which writes reach storage at all — the five statuses only, a work id
 * of the shown valid world only, never on the public example or an unavailable
 * world — and how each storage outcome is reported to the member. The storage
 * itself (version, race, audit, kept rows) is `tests/int/platform/world-status.int.spec.ts`.
 */

const store = vi.hoisted(() => ({
  readSavedStatuses: vi.fn(),
  writeWorkStatus: vi.fn(),
}))

// Only the two storage calls are mocked; the store's pure helpers
// (`isWorkStatus`, `NEVER_CHANGED`) stay real — the service imports them.
vi.mock('@/lib/world/status-store', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/world/status-store')>()),
  ...store,
}))

const service = await import('@/lib/world/status-service')
const { WORK_STATUSES } = await import('@/lib/world/derive')

const member = { user: { email: ' Yulia@BBM.academy ', roles: ['platform-user'] } }
const stranger = { user: { email: 'guest@example.com', roles: [] } }

const world = { works: [{ id: 'w-site' }, { id: 'w-deck' }] } as unknown as World
const shown = { world, example: false, file: 'bbm-academy-org/maps@main · world.yaml' }

function saved(overrides: Record<string, unknown> = {}) {
  return {
    workId: 'w-site',
    status: 'in_progress',
    changedAt: new Date('2026-11-30T09:15:00Z'),
    version: 3,
    changedBy: 'Антон',
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('reading work statuses', () => {
  it('EARS-859: a work with no row reads as «не начато» at version 0', async () => {
    store.readSavedStatuses.mockResolvedValue(new Map())
    const result = await service.workStatuses(member, shown)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.get('w-deck')).toEqual({
      workId: 'w-deck',
      status: 'not_started',
      changedAt: null,
      version: 0,
      changedBy: null,
    })
    expect(store.readSavedStatuses).toHaveBeenCalledWith(shown.file)
  })

  it('EARS-867: a saved row whose work id left the file is kept by storage but left out of the shown works', async () => {
    store.readSavedStatuses.mockResolvedValue(
      new Map([
        ['w-site', saved()],
        ['w-gone', saved({ workId: 'w-gone', status: 'done' })],
      ]),
    )
    const result = await service.workStatuses(member, shown)
    expect(result.ok && [...result.value.keys()]).toEqual(['w-site', 'w-deck'])
    expect(result.ok && result.value.get('w-site')?.version).toBe(3)
  })

  it('refuses a session without platform-user before reading storage', async () => {
    const result = await service.workStatuses(stranger, shown)
    expect(result.ok).toBe(false)
    expect(store.readSavedStatuses).not.toHaveBeenCalled()
  })
})

describe('changing a work status', () => {
  it('EARS-851: accepts exactly the five statuses and refuses any other value before storage', async () => {
    expect([...WORK_STATUSES]).toEqual([
      'not_started',
      'in_progress',
      'delivering',
      'waiting',
      'done',
    ])
    for (const status of ['', 'started', 'DONE', null, 3]) {
      const result = await service.changeWorkStatus(member, shown, {
        workId: 'w-site',
        status,
        version: 0,
      })
      expect(result.ok).toBe(false)
    }
    expect(store.writeWorkStatus).not.toHaveBeenCalled()
  })

  it('EARS-862: a save goes to storage keyed by the shown world file, with the member as the actor', async () => {
    store.writeWorkStatus.mockResolvedValue({ kind: 'saved', current: saved({ version: 4 }) })
    const result = await service.changeWorkStatus(member, shown, {
      workId: 'w-site',
      status: 'in_progress',
      version: 3,
    })
    expect(result).toEqual({ ok: true, outcome: 'saved', current: saved({ version: 4 }) })
    expect(store.writeWorkStatus).toHaveBeenCalledWith(
      { actorEmail: 'yulia@bbm.academy', source: 'portal' },
      { worldKey: shown.file, workId: 'w-site', status: 'in_progress', expectedVersion: 3 },
    )
  })

  it('EARS-866: an equal status is reported as unchanged, not as a refusal', async () => {
    store.writeWorkStatus.mockResolvedValue({ kind: 'unchanged', current: saved() })
    const result = await service.changeWorkStatus(member, shown, {
      workId: 'w-site',
      status: 'in_progress',
      version: 1,
    })
    expect(result).toEqual({ ok: true, outcome: 'unchanged', current: saved() })
  })

  it('EARS-865: an outdated version is refused naming who changed it and when, with the current status', async () => {
    store.writeWorkStatus.mockResolvedValue({ kind: 'conflict', current: saved() })
    const result = await service.changeWorkStatus(member, shown, {
      workId: 'w-site',
      status: 'done',
      version: 2,
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.current).toEqual(saved())
    expect(result.error).toContain('Антон')
    expect(result.error).toContain('30.11.2026, 12:15')
    expect(result.error).toContain('в работе')
  })

  it('EARS-865: a refusal with an unknown author still says when', async () => {
    store.writeWorkStatus.mockResolvedValue({
      kind: 'conflict',
      current: saved({ changedBy: null }),
    })
    const result = await service.changeWorkStatus(member, shown, {
      workId: 'w-site',
      status: 'done',
      version: 0,
    })
    expect(!result.ok && result.error).toContain('30.11.2026, 12:15')
  })

  it('refuses a version that is not a non-negative integer', async () => {
    for (const version of [-1, 1.5, '2', null]) {
      const result = await service.changeWorkStatus(member, shown, {
        workId: 'w-site',
        status: 'done',
        version,
      })
      expect(result.ok).toBe(false)
    }
    expect(store.writeWorkStatus).not.toHaveBeenCalled()
  })

  it('EARS-869: refuses a work id that is not in the shown valid world and saves nothing', async () => {
    const result = await service.changeWorkStatus(member, shown, {
      workId: 'w-gone',
      status: 'done',
      version: 0,
    })
    expect(result.ok).toBe(false)
    expect(store.writeWorkStatus).not.toHaveBeenCalled()
  })

  it('EARS-869: refuses any change while the shown world is the public example', async () => {
    const result = await service.changeWorkStatus(
      member,
      { ...shown, example: true },
      { workId: 'w-site', status: 'done', version: 0 },
    )
    expect(result.ok).toBe(false)
    expect(store.writeWorkStatus).not.toHaveBeenCalled()
  })

  it('EARS-869: refuses any change while the world is unavailable', async () => {
    const result = await service.changeWorkStatus(
      member,
      { ...shown, world: null },
      { workId: 'w-site', status: 'done', version: 0 },
    )
    expect(result.ok).toBe(false)
    expect(store.writeWorkStatus).not.toHaveBeenCalled()
  })

  it('refuses a session without platform-user before storage', async () => {
    const result = await service.changeWorkStatus(stranger, shown, {
      workId: 'w-site',
      status: 'done',
      version: 0,
    })
    expect(result.ok).toBe(false)
    expect(store.writeWorkStatus).not.toHaveBeenCalled()
  })
})
