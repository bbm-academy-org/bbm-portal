import type { ReactNode } from 'react'

import { auth } from '@/auth'
import { hasClaim } from '@/lib/platform/authGate'
import { switcherEntries, WORKSPACE_REGISTRY } from '@/lib/workspace'
import { PLEX_FONT_VARS } from '@/ui/fonts/plex'
import { OverlayRoot } from '@/ui/overlay-root'
import { cn } from '@/ui/utils'

import { SignOutForm } from '../SignOutForm'

import { FinanceNav } from './FinanceNav'

/**
 * The finance shell in the `/p` visual language (#703, option A of the owner's
 * pick, `design-source/finance/visual-language/option-a.html`): a sidebar that
 * lists the finance sections as one group and the other `/p` sections as their
 * own, beside a full-width content column the pages lay their 12-column grid on.
 * The subtree opts into the kit (`data-bbm-ui`) AND the language
 * (`data-bbm-language`), and defines the Plex font variables the language's
 * `--font-sans` reads (`src/ui/theme.css`); as an `OverlayRoot` it also hosts every
 * overlay a finance page opens, so a sheet or a select carries both (#728). The theme follows the kit's `.dark`
 * class — the toggle is #378. The workspace top bar steps aside here (the
 * finance entry's `ownShell`), so the sidebar also carries what the bar did: the
 * external tools of the switcher and, at its bottom, the member and «Выйти».
 */
export default async function FinanceLayout({ children }: { children: ReactNode }) {
  const session = await auth()
  const platform = switcherEntries(WORKSPACE_REGISTRY, (claim) => hasClaim(session, claim)).flatMap(
    (entry) =>
      entry.kind === 'external'
        ? [{ href: entry.url, name: entry.name, external: true }]
        : entry.href.startsWith('/p/finance')
          ? []
          : [{ href: entry.href, name: entry.name, external: false }],
  )
  const user = (session?.user ?? {}) as { name?: string | null; email?: string | null }

  return (
    <OverlayRoot
      data-bbm-ui
      data-bbm-language
      className={cn(
        PLEX_FONT_VARS,
        'grid min-h-screen grid-rows-[auto_1fr] bg-page text-ink-1 md:grid-cols-[216px_minmax(0,1fr)] md:grid-rows-none',
      )}
    >
      <FinanceNav
        platform={[{ href: '/p', name: 'Главная', external: false }, ...platform]}
        member={{ name: user.name ?? user.email ?? 'Участник', signOut: <SignOutForm /> }}
      />
      <main className="min-w-0">{children}</main>
    </OverlayRoot>
  )
}
