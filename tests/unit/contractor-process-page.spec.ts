import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { parseContractorProcess, type ContractorProcess } from '@/lib/contractor-process'

/**
 * `/p/finance/contractor-process` (#545): a thin mount over the process
 * committed at `content/finance/contractor-process.json`. Pinned here: the page
 * hands exactly that file to the view, reads no env and no network to do it,
 * and sits behind the platform sign-in gate. What the view does with a process
 * is `contractor-process-view.spec.ts`; whether the committed file is valid is
 * `contractor-process-data.spec.ts`.
 */

const drawn = vi.hoisted(() => [] as unknown[])

vi.mock('@/modules/contractor-process/view/ContractorProcessView', () => ({
  ContractorProcessView: ({ process }: { process: ContractorProcess }) => {
    drawn.push(process)
    return null
  },
}))
vi.mock('@/auth', () => ({ auth: async () => null }))
vi.mock('next/headers', () => ({
  headers: async () => new Map([['x-platform-pathname', '/p/finance/contractor-process']]),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`)
  },
}))

const importPage = () => import('@/app/(platform)/p/(workspace)/finance/contractor-process/page')

describe('/p/finance/contractor-process page', () => {
  beforeEach(() => {
    drawn.length = 0
  })

  it('draws the process committed in the repo, with no notice and no request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const { default: Page } = await importPage()
    const html = renderToStaticMarkup(await Page())

    const committed = parseContractorProcess(
      readFileSync(
        join(import.meta.dirname, '../../content/finance/contractor-process.json'),
        'utf8',
      ),
    )
    if (!committed.ok) throw new Error(committed.errors.join('\n'))
    expect(drawn).toEqual([committed.process])
    expect(html).not.toContain('role="status"')
    expect(html).not.toContain('role="alert"')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('is headed «Работа с исполнителями», with the way back to finance', async () => {
    const { default: Page, metadata } = await importPage()
    const html = renderToStaticMarkup(await Page())
    expect(html).toContain('<h1>Работа с исполнителями</h1>')
    expect(html).toContain('← Финансы')
    expect(html).toContain('href="/p/finance"')
    expect(metadata.title).toBe('Работа с исполнителями · BBM')
  })

  // The page sets no cache config of its own: the root layout's gate and its
  // `force-dynamic` (pinned in `platform-cache-gate.spec.ts`) cover the subtree.
  it('an anonymous visit is sent to sign in by the layout above it', async () => {
    const { default: PlatformLayout } = await import('@/app/(platform)/layout')
    await expect(PlatformLayout({ children: null })).rejects.toThrow(
      `redirect:/api/auth/signin?callbackUrl=${encodeURIComponent('/p/finance/contractor-process')}`,
    )
  })
})
