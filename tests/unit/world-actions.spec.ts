// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'

/**
 * The game world's member write endpoint (`src/modules/world/actions.ts`, spec
 * 633 slice 3, #639): an action is a public endpoint, so a body that is not an
 * object is refused, never a TypeError (500) — and nothing reaches the service.
 */

const lib = vi.hoisted(() => ({ changeWorkStatus: vi.fn(), getWorld: vi.fn() }))
vi.mock('@/auth', () => ({ auth: async () => null }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('@/lib/world', () => lib)

const { changeWorkStatusAction } = await import('@/modules/world/actions')

describe('changeWorkStatusAction', () => {
  it.each([null, undefined, 'w-site', 42])(
    'refuses a %s body without calling the service',
    async (body) => {
      const result = await changeWorkStatusAction(body as never)
      expect(result).toEqual({ ok: false, error: 'Некорректный запрос.' })
      expect(lib.changeWorkStatus).not.toHaveBeenCalled()
    },
  )
})
