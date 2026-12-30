// Specifies the shell of option A (#703, owner's pick 2026-12-09, vendored at
// design-source/finance/visual-language/option-a.html) against spec 311 as amended
// by #703: a module that draws its own chrome (`ownShell` in its registry entry)
// gets no workspace top bar (EARS-425), its sidebar carries the home link, the
// switcher's entries, the member and sign-out, and below 768 px the sidebar
// collapses into a menu button that opens the same sidebar as a sheet (EARS-428).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

  it("EARS-425: an ownShell entry's page carries no top bar, and the page itself", async () => {
    const html = await layoutHtml('/p/finance/reports/budget')
    expect(html).toContain('id="body"')
    expect(html).not.toContain('data-top-bar-app')
  })

  it('EARS-425: a section without ownShell keeps the top bar', async () => {
    const html = await layoutHtml('/p/hours')
    expect(html).toContain('data-top-bar-app')
  })
})

describe('the finance sidebar (option A)', () => {
  it('EARS-425: the ownShell sidebar carries the home link, the external tools, the member and sign-out', async () => {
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
    const member = screen.getAllByRole('group', { name: 'Участник' })[0]
    expect(within(member).getByText('Анна Ковалёва')).toBeTruthy()
    expect(within(member).getByText('АК')).toBeTruthy()
    expect(within(member).getByRole('button', { name: 'Выйти' })).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Главная' })[0].getAttribute('href')).toBe('/p')
    const plane = screen.getAllByRole('link', { name: /Plane/ })[0]
    expect(plane.getAttribute('target')).toBe('_blank')
    expect(plane.getAttribute('rel')).toContain('noopener')
  })

  it("EARS-425: the layout feeds the sidebar the switcher's entries and the member", async () => {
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

describe('the budgets in the menu (spec 746, #801)', () => {
  const navAt = async (path: string) => {
    pathname = path
    const { FinanceNav } = await import('@/app/(platform)/p/(workspace)/finance/FinanceNav')
    return render(
      React.createElement(FinanceNav, { platform: [], member: { name: 'А', signOut: null } }),
    ).container
  }

  it.each(['/p/finance/budgets', '/p/finance/budgets/7'])(
    'on %s the menu and the narrow bar say «Бюджеты», not «Обзор»',
    async (path) => {
      const container = await navAt(path)
      const current = container.querySelectorAll('aside [aria-current=page]')
      expect([...current].map((link) => link.textContent)).toEqual(['Бюджеты'])
      const bar = container.querySelector<HTMLElement>('[data-finance-narrow-bar]')!
      expect(within(bar).getByText('Бюджеты')).toBeTruthy()
      expect(within(bar).queryByText('Обзор')).toBeNull()
    },
  )

  it.each(['/p/finance', '/p/finance/reports/budget', '/p/finance/operations'])(
    'EARS-1046: the page %s links to them, after «Бюджет»',
    async (path) => {
      const links = [...(await navAt(path)).querySelectorAll('aside a')].map((a) => [
        a.textContent,
        a.getAttribute('href'),
      ])
      expect(links.slice(1, 3)).toEqual([
        ['Бюджет', '/p/finance/reports/budget'],
        ['Бюджеты', '/p/finance/budgets'],
      ])
    },
  )
})

describe('the finance sidebar on a narrow screen (spec 311 EARS-428)', () => {
  function renderNav() {
    pathname = '/p/finance/reports/budget'
    return import('@/app/(platform)/p/(workspace)/finance/FinanceNav').then(({ FinanceNav }) =>
      render(
        React.createElement(FinanceNav, {
          platform: [
            { href: '/p', name: 'Главная', external: false },
            { href: '/p/hours', name: 'Часы', external: false },
            { href: 'https://plane.bbm.academy', name: 'Plane', external: true },
          ],
          member: {
            name: 'Анна Ковалёва',
            signOut: React.createElement('button', { type: 'submit' }, 'Выйти'),
          },
        }),
      ),
    )
  }

  it('EARS-428: below 768 px the sidebar steps aside for a menu button that names the section', async () => {
    const { container } = await renderNav()
    const aside = container.querySelector('aside')
    expect(aside?.className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(aside?.className).toContain('md:block')
    const bar = container.querySelector('[data-finance-narrow-bar]')
    expect(bar?.className).toContain('md:hidden')
    const menu = within(bar as HTMLElement).getByRole('button', { name: 'Меню' })
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    expect(within(bar as HTMLElement).getByText('Бюджет')).toBeTruthy()
  })

  it('EARS-901: «Операции» follows the two entries of the budget and leads to the register, with no role asked', async () => {
    const { container } = await renderNav()
    const links = within(container.querySelector('aside')!).getAllByRole('link')
    const names = links.map((link) => link.textContent)
    const at = names.indexOf('Операции')
    expect(names.slice(at - 2, at)).toEqual(['Бюджет', 'Бюджеты'])
    expect(links[at]!.getAttribute('href')).toBe('/p/finance/operations')
  })

  it('EARS-428: the menu button opens the same sidebar as a sheet, and a link closes it', async () => {
    await renderNav()
    fireEvent.click(screen.getByRole('button', { name: 'Меню' }))
    const sheet = await screen.findByRole('dialog', { name: 'Меню' })
    for (const name of [
      'Обзор',
      'Бюджет',
      'Операции',
      'Заявки',
      'Курс против рынка',
      'Работа с исполнителями',
      'Главная',
      'Часы',
    ]) {
      expect(within(sheet).getByRole('link', { name })).toBeTruthy()
    }
    expect(
      within(sheet).getByRole('link', { name: 'Работа с исполнителями' }).getAttribute('href'),
    ).toBe('/p/finance/contractor-process')
    expect(within(sheet).getByRole('link', { name: 'Бюджет' }).getAttribute('aria-current')).toBe(
      'page',
    )
    expect(within(sheet).getByRole('link', { name: /Plane/ }).getAttribute('target')).toBe('_blank')
    const member = within(sheet).getByRole('group', { name: 'Участник' })
    expect(within(member).getByRole('button', { name: 'Выйти' })).toBeTruthy()
    fireEvent.click(within(sheet).getByRole('link', { name: 'Часы' }))
    expect(screen.queryByRole('dialog', { name: 'Меню' })).toBeNull()
  })
})
