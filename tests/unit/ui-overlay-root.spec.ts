// Specifies src/ui/overlay-root.tsx (#728): the kit's portalled overlays open inside
// the nearest OverlayRoot, so they inherit the `/p` visual language of #703 instead of
// the stock theme `document.body` carries; with no OverlayRoot above them they portal to
// `document.body` exactly as before. The finance layout is the one that mounts it.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { cleanup, render, screen } from '@testing-library/react'
import { createElement as h, type ReactElement, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/ui/dropdown-menu'
import { OverlayRoot } from '@/ui/overlay-root'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/ui/tooltip'

vi.mock('@/ui/fonts/plex', () => ({ PLEX_FONT_VARS: 'plex-latin plex-cyrillic plex-ext' }))
vi.mock('@/auth', () => ({
  auth: async () => ({ user: { email: 'member@bbm.test', roles: ['platform-user'] } }),
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/p/finance' }))

Element.prototype.hasPointerCapture ??= () => false
Element.prototype.scrollIntoView ??= () => {}

afterEach(cleanup)

const OVERLAYS: Record<string, { slots: string[]; tree: () => ReactElement }> = {
  sheet: {
    slots: ['sheet-content', 'sheet-overlay'],
    tree: () =>
      h(
        Sheet,
        { open: true },
        h(SheetContent, null, h(SheetTitle, null, 'T'), h(SheetDescription, null, 'D')),
      ),
  },
  dialog: {
    slots: ['dialog-content', 'dialog-overlay'],
    tree: () =>
      h(
        Dialog,
        { open: true },
        h(DialogContent, null, h(DialogTitle, null, 'T'), h(DialogDescription, null, 'D')),
      ),
  },
  'alert dialog': {
    slots: ['alert-dialog-content', 'alert-dialog-overlay'],
    tree: () =>
      h(
        AlertDialog,
        { open: true },
        h(
          AlertDialogContent,
          null,
          h(AlertDialogTitle, null, 'T'),
          h(AlertDialogDescription, null, 'D'),
        ),
      ),
  },
  select: {
    slots: ['select-content'],
    tree: () =>
      h(
        Select,
        { open: true, value: 'a' },
        h(SelectTrigger, null, 'a'),
        h(SelectContent, null, h(SelectItem, { value: 'a' }, 'a')),
      ),
  },
  'dropdown menu': {
    slots: ['dropdown-menu-content'],
    tree: () =>
      h(
        DropdownMenu,
        { open: true },
        h(DropdownMenuTrigger, null, 'a'),
        h(DropdownMenuContent, null, 'x'),
      ),
  },
  popover: {
    slots: ['popover-content'],
    tree: () =>
      h(Popover, { open: true }, h(PopoverTrigger, null, 'a'), h(PopoverContent, null, 'x')),
  },
  tooltip: {
    slots: ['tooltip-content'],
    tree: () =>
      h(
        TooltipProvider,
        null,
        h(Tooltip, { open: true }, h(TooltipTrigger, null, 'a'), h(TooltipContent, null, 'x')),
      ),
  },
}

const slot = (name: string) => {
  const found = document.querySelector(`[data-slot="${name}"]`)
  expect(found, name).not.toBeNull()
  return found!
}

describe('OverlayRoot — portalled overlays stay in the subtree that opened them', () => {
  for (const [name, { slots, tree }] of Object.entries(OVERLAYS)) {
    it(`a ${name} opens inside the root`, () => {
      render(h(OverlayRoot, { 'data-testid': 'root' } as object, tree()))
      const root = screen.getByTestId('root')
      for (const part of slots) expect(root.contains(slot(part)), part).toBe(true)
    })

    it(`a ${name} with no root above it portals to the body, as before`, () => {
      const { container } = render(tree())
      for (const part of slots) expect(container.contains(slot(part)), part).toBe(false)
    })
  }

  it('keeps the overlays out of the content flow: their host is one boxless node after it', () => {
    render(
      h(
        OverlayRoot,
        { 'data-testid': 'root' } as object,
        h('p', null, 'page'),
        OVERLAYS.sheet!.tree(),
      ),
    )
    const root = screen.getByTestId('root')
    const host = slot('sheet-content').parentElement!
    expect(host.parentElement).toBe(root)
    expect(root.lastElementChild).toBe(host)
    expect(host.className).toBe('contents')
  })
})

describe('the finance section opens its overlays in the language (#728)', () => {
  const css = readFileSync(resolve(__dirname, '../../src/ui/theme.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  )

  it('puts a sheet opened from a finance page under the language root, with Plex defined', async () => {
    const layout = await import('@/app/(platform)/p/(workspace)/finance/layout')
    render(
      (await layout.default({ children: OVERLAYS.sheet!.tree() as ReactNode })) as ReactElement,
    )
    const language = slot('sheet-content').closest('[data-bbm-language]')
    expect(language).not.toBeNull()
    expect(language!.className).toContain('plex-latin')
  }, 60_000)

  it('re-points the font role itself, so an overlay and its title read Plex by inheritance', () => {
    expect(css).toMatch(
      /^\[data-bbm-language\] \{[^}]*--font-sans:\s*var\(--font-plex-latin\),\s*var\(--font-plex-cyrillic\),/m,
    )
    // sonner names a system font and its own status hues on its root
    expect(css).toMatch(
      /\[data-bbm-language\] \[data-sonner-toaster\]\[data-sonner-theme\] \{[^}]*font-family: inherit/,
    )
  })
})
