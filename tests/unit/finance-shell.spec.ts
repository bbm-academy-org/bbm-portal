// Specifies the shell of option A (#703, owner's pick 2026-12-09, vendored at
// design-source/finance/visual-language/option-a.html): a module that draws its
// own chrome (`ownShell` in its registry entry) gets no workspace top bar, and the
// finance sidebar carries the member block and sign-out at its bottom, plus the
// external tools the top bar's switcher used to list.
import { cleanup, render, screen, within } from '@testing-library/react'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { WorkspaceEntry } from '@/lib/workspace/contract'

const FIXTURE: WorkspaceEntry[] = [
  {
    kind: 'internal',
    slug: 'finance',
    name: 'Финансы',
    description: 'Счета и деньги BBM',
    href: '/p/finance',
    icon: 'finance',
    ownShell: true,
  },
  {
    kind: 'internal',
    slug: 'hours',
    name: 'Часы',
    description: 'Учёт часов',
    href: '/p/hours',
    icon: 'hours',
  },
  {
    kind: 'external',
    slug: 'plane',
    name: 'Plane',
    description: 'Задачи и проекты',
    url: 'https://plane.bbm.academy',
    icon: 'plane',
  },
]

vi.mock('@/lib/workspace/registry', () => ({
  WORKSPACE_REGISTRY: FIXTURE,
  PORTFOLIO_LATER: 'портфель, позже',
}))
vi.mock('@/auth', () => ({
  auth: async () => ({ user: { name: 'Анна Ковалёва', roles: ['platform-user'] } }),
  signOut: async () => undefined,
}))
let pathname = '/p/finance'
vi.mock('next/headers', () => ({
  headers: async () => new Map([['x-platform-pathname', pathname]]),
}))
vi.mock('next/navigation', () => ({ usePathname: () => pathname }))
vi.mock('@/ui/fonts/plex', () => ({ PLEX_FONT_VARS: 'plex' }))

afterEach(cleanup)

describe('the workspace chrome steps aside for a module with its own shell', () => {
  beforeEach(() => {
    pathname = '/p/finance'
  })

  async function layoutHtml(path: string) {
    pathname = path
    const { default: Layout } = await import('@/app/(platform)/p/(workspace)/layout')
    const tree = await Layout({ children: React.createElement('div', { id: 'body' }, 'тело') })
    return renderToStaticMarkup(tree as React.ReactElement)
  }

  it('renders no top bar on a finance page, and the page itself', async () => {
    const html = await layoutHtml('/p/finance/reports/budget')
    expect(html).toContain('id="body"')
    expect(html).not.toContain('data-top-bar-app')
  })

  it('keeps the top bar on a section that has not moved yet', async () => {
    const html = await layoutHtml('/p/hours')
    expect(html).toContain('data-top-bar-app')
  })
})

describe('the finance sidebar (option A)', () => {
  it('ends with the member block and a sign-out, and lists the external tools', async () => {
    pathname = '/p/finance'
    const { FinanceNav } = await import('@/app/(platform)/p/(workspace)/finance/FinanceNav')
    render(
      React.createElement(FinanceNav, {
        platform: [
          { href: '/p', name: 'Главная', external: false },
          { href: 'https://plane.bbm.academy', name: 'Plane', external: true },
        ],
        member: {
          name: 'Анна Ковалёва',
          signOut: React.createElement('button', { type: 'submit' }, 'Выйти'),
        },
      }),
    )
    const member = screen.getByRole('group', { name: 'Участник' })
    expect(within(member).getByText('Анна Ковалёва')).toBeTruthy()
    expect(within(member).getByText('АК')).toBeTruthy()
    expect(within(member).getByRole('button', { name: 'Выйти' })).toBeTruthy()
    const plane = screen.getByRole('link', { name: /Plane/ })
    expect(plane.getAttribute('target')).toBe('_blank')
    expect(plane.getAttribute('rel')).toContain('noopener')
  })

  it('passes the sidebar its member and the external tools from the layout', async () => {
    const { default: FinanceLayout } = await import('@/app/(platform)/p/(workspace)/finance/layout')
    const tree = (await FinanceLayout({ children: null })) as React.ReactElement<{
      children: React.ReactNode
    }>
    const nav = React.Children.toArray(tree.props.children).find(
      (child) => React.isValidElement(child) && 'platform' in (child.props as object),
    ) as React.ReactElement<{
      platform: { name: string; external: boolean }[]
      member: { name: string }
    }>
    expect(nav.props.member.name).toBe('Анна Ковалёва')
    expect(nav.props.platform).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Часы', external: false }),
        expect.objectContaining({ name: 'Plane', external: true }),
      ]),
    )
    expect(nav.props.platform.map((entry) => entry.name)).not.toContain('Финансы')
  })
})
