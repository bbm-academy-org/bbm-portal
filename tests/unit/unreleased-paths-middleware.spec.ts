// @vitest-environment node
import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { UNRELEASED_PATH_PREFIXES } from '@/lib/platform/hostAllowlist'
import { middleware } from '@/middleware'

/** The release switch (#765) as a request meets it: NODE_ENV decides. */
afterEach(() => {
  vi.unstubAllEnvs()
})

const statusOf = (path: string): number =>
  middleware(
    new NextRequest(`https://portal.bbm.academy${path}`, {
      headers: { host: 'portal.bbm.academy' },
    }),
  ).status

describe('the release switch in the middleware', () => {
  it('answers 404 in production for a page and an address of the vote', () => {
    vi.stubEnv('NODE_ENV', 'production')
    for (const prefix of UNRELEASED_PATH_PREFIXES) {
      expect(statusOf(prefix), prefix).toBe(404)
      expect(statusOf(`${prefix}/1`), prefix).toBe(404)
    }
    expect(statusOf('/p/finance/api/budget')).toBe(200)
  })

  it('lets them through under `next dev`', () => {
    vi.stubEnv('NODE_ENV', 'development')
    for (const prefix of UNRELEASED_PATH_PREFIXES) expect(statusOf(prefix), prefix).toBe(200)
  })
})
