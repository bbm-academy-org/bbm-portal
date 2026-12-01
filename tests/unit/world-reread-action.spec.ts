// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * «Перечитать мир» (spec 633 EARS-817, #640): the press asks the loader for the
 * file again BYPASSING the cache (the reader's 10 s floor bounds it), then has
 * the page re-rendered. The press itself never reports the read's outcome: the
 * page shows whatever `getWorld()` shows — so a press inside the floor on a file
 * never read successfully surfaces as the page's EARS-815 «no valid world»
 * error, not as a press error (#647 review).
 */

const lib = vi.hoisted(() => ({ changeWorkStatus: vi.fn(), getWorld: vi.fn() }))
const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
let session: unknown = null
vi.mock('@/auth', () => ({ auth: async () => session }))
vi.mock('next/cache', () => cache)
vi.mock('@/lib/world', () => lib)

const { rereadWorldAction } = await import('@/modules/world/actions')

beforeEach(() => {
  lib.getWorld.mockReset()
  cache.revalidatePath.mockReset()
  session = { user: { email: 'anna@example.org', roles: ['platform-user'] } }
})

describe('rereadWorldAction (EARS-817)', () => {
  it('EARS-817: fetches the world again bypassing the cache and re-renders /p/world', async () => {
    lib.getWorld.mockResolvedValue({ world: null })
    await expect(rereadWorldAction()).resolves.toEqual({ ok: true })
    expect(lib.getWorld).toHaveBeenCalledWith({ bypass: true })
    expect(cache.revalidatePath).toHaveBeenCalledWith('/p/world')
  })

  it('EARS-817: a failed read is not a press error — the page shows the loader’s own message', async () => {
    lib.getWorld.mockResolvedValue({
      world: null,
      failure: { kind: 'read', reason: 'unknown' },
      message: 'Мир не прочитан: org/maps@main · worlds/stand.yaml — ошибка чтения',
    })
    await expect(rereadWorldAction()).resolves.toEqual({ ok: true })
  })

  it('refuses a session without the platform role and reads nothing', async () => {
    session = { user: { email: 'x@example.org', roles: [] } }
    await expect(rereadWorldAction()).resolves.toEqual({ ok: false })
    session = null
    await expect(rereadWorldAction()).resolves.toEqual({ ok: false })
    expect(lib.getWorld).not.toHaveBeenCalled()
  })
})
