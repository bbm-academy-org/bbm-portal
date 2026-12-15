// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * `tools/platform/operations-register-stand.ts` (issue #737): a second run tells a stand
 * that has every operation from one whose first run stopped half-way.
 */
const stand = vi.hoisted(() => ({
  projects: [] as { id: number; name: string; isFund: boolean }[],
  reversals: 0,
  createProject: vi.fn(async () => {
    throw new Error('writes')
  }),
}))
const nothing = vi.hoisted(() => async () => [])
vi.mock('@/lib/finance', () => ({
  FINANCE_APPROVE_ROLE: 'finance-approve',
  FINANCE_ENTRY_ROLE: 'finance-entry',
  listProjects: async () => stand.projects,
  getOperationsRegister: async () => ({ totals: { operations: stand.reversals } }),
  // The marker an interrupted run used to be taken for a finished one by.
  listCounterparties: async () =>
    stand.projects.length > 1 ? [{ id: 1, name: 'Студия «Ракурс»' }] : [],
  listAccounts: nothing,
  listCategories: nothing,
  listCurrencies: nothing,
  createCurrency: async () => undefined,
  createProject: stand.createProject,
}))
vi.mock('@/lib/member', () => ({ findMemberByEmail: async () => ({ id: 1 }) }))
vi.mock('@/lib/platform/db/client', () => ({ closePlatformDb: async () => undefined }))
vi.mock('../../tools/platform/load-env.mjs', () => ({ loadPlatformToolEnv: () => undefined }))

const FUND = { id: 1, name: 'Фонд BBM', isFund: true }
const PORTAL = { id: 2, name: 'Портал', isFund: false }

async function run(): Promise<{ said: string; exit: number | undefined }> {
  vi.resetModules()
  let exit: number | undefined
  let said = ''
  const heard = (...words: unknown[]) => void (said += words.map(String).join(' '))
  vi.spyOn(console, 'log').mockImplementation(heard)
  vi.spyOn(console, 'error').mockImplementation(heard)
  vi.spyOn(process, 'exit').mockImplementation(((code: number) => {
    exit = code
  }) as never)
  await import('../../tools/platform/operations-register-stand')
  await vi.waitFor(() => expect(said).not.toBe(''))
  await new Promise((resolve) => setTimeout(resolve, 0))
  return { said, exit }
}

describe('the acceptance stand of the operations register', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.stubEnv('PLATFORM_DATABASE_URL', 'postgres://localhost/platform_1')
    stand.createProject.mockClear()
  })

  it('a finished run is left alone', async () => {
    Object.assign(stand, { projects: [FUND, PORTAL], reversals: 1 })
    expect(await run()).toEqual({
      said: 'the stand already has these operations',
      exit: undefined,
    })
  })

  it('a run that stopped half-way is named and fails, with nothing written over it', async () => {
    Object.assign(stand, { projects: [FUND, PORTAL], reversals: 0 })
    const { said, exit } = await run()
    expect(said).toContain('stopped half-way')
    expect(exit).toBe(1)
    expect(stand.createProject).not.toHaveBeenCalled()
  })
})
