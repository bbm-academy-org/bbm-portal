// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { middleware } from '@/middleware'

/** The section of budget approval as a request meets it after the opening (#801). */
afterEach(() => {
  vi.unstubAllEnvs()
})

const statusOf = (path: string): number =>
  middleware(
    new NextRequest(`https://portal.bbm.academy${path}`, {
      headers: { host: 'portal.bbm.academy' },
    }),
  ).status

describe('the addresses of budget approval in the middleware', () => {
  it.each(['production', 'development'])('EARS-1046: they are let through under %s', (mode) => {
    vi.stubEnv('NODE_ENV', mode)
    for (const path of [
      '/p/finance/budgets',
      '/p/finance/budgets/1',
      '/p/finance/api/budgets/1',
      '/p/admin/finance/approval-settings',
      '/api/p/finance/admin/approval-settings',
    ]) {
      expect(statusOf(path), path).toBe(200)
    }
  })

  it('an address outside the surface of the portal is still 404', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(statusOf('/finance/budgets')).toBe(404)
  })
})
