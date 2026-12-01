import { headers } from 'next/headers'
import React from 'react'

import { auth, signOut } from '@/auth'
import { hasClaim } from '@/lib/platform/authGate'
import { currentEntry, switcherEntries, WORKSPACE_REGISTRY } from '@/lib/workspace'
import { Button } from '@/ui/button'

import { AppSwitcher } from './AppSwitcher'
import { TopBar } from './TopBar'

// The UI kit's theme entry (#360). Imported HERE rather than in the (platform)
// root layout because `/p/*` is exactly the surface the kit is for: the CMS and
// the (frontend) group keep their own stylesheets untouched. Its base layer IS
// armed since the re-skin, and is scoped to `[data-bbm-ui]` subtrees precisely
// so that loading it on the two surfaces that already lived here restyles
// nothing in them (EARS-429) — the reasoning is in `src/ui/theme.css`'s header,
// and this file names no surface of its own.
import '@/ui/theme.css'

/**
 * The workspace CHROME (spec 311 EARS-425; split from the gate by #640, spec 633
 * «The surface»): the shared top bar with the app switcher and sign-out, and the
 * UI kit's theme. A URL-less route group, so every workspace page under `/p`
 * (home, okr, hours, admin, finance, path, processes, vote) carries the bar BY
 * EXISTING at an unchanged URL, and the two surfaces that already existed gain
 * it and nothing else (EARS-429 — neither page body is touched or restyled, and
 * this file names neither of them).
 *
 * The membership gate is NOT here: it is the parent `p/layout.tsx`, which runs
 * first for every `/p/*` page, this group's included. The full-screen game
 * world (spec 633) sits beside this group, so it is gated by the parent and
 * carries no portal chrome (EARS-425's carve-out for it).
 */
export default async function WorkspaceChromeLayout({ children }: { children: React.ReactNode }) {
  const session = await auth()
  const requestHeaders = await headers()
  const currentPath = requestHeaders.get('x-platform-pathname') ?? '/p'

  // Both readings of the bar come from the ONE registry (EARS-402, EARS-427):
  // the switcher's list and the name of the app the member is in. This layout
  // names no app itself.
  const current = currentEntry(WORKSPACE_REGISTRY, currentPath)
  const links = switcherEntries(WORKSPACE_REGISTRY, (claim) => hasClaim(session, claim)).map(
    (entry) => ({
      key: entry.slug,
      name: entry.name,
      href: entry.kind === 'internal' ? entry.href : entry.url,
      external: entry.kind === 'external',
    }),
  )

  const user = (session?.user ?? {}) as { name?: string | null; email?: string | null }

  return (
    <>
      <TopBar
        homeHref="/p"
        // EARS-470: on `/p` the bar is in its HOME state and names no app of the
        // registry — «Главная» is the bar naming the home, not naming a current
        // app. On any other `/p/*` path the slot holds the app the pathname
        // resolved to (EARS-469, longest prefix wins).
        appName={current ? current.name : 'Главная'}
        memberName={user.name ?? user.email ?? 'Участник'}
        switcher={<AppSwitcher links={links} />}
        actions={
          <form
            action={async () => {
              'use server'
              // Back to `/p`, which is gated — so the visible end of a sign-out
              // is the sign-in screen, not a 404 on a path this host does not
              // serve (ADR-003 §3(a) admits `/p`, `/p/*` and `/api/auth/*`).
              await signOut({ redirectTo: '/p' })
            }}
          >
            <Button type="submit" variant="ghost" size="sm">
              Выйти
            </Button>
          </form>
        }
      />
      {children}
    </>
  )
}
