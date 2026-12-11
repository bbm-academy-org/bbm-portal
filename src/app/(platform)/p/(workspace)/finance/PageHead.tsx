import { ArrowLeftIcon } from 'lucide-react'
import Link from 'next/link'
import type React from 'react'

import { Button } from '@/ui/button'

/**
 * The page head of the option-A shell (#703, `design-source/finance/visual-language/`
 * `.topbar`): the page title and one quiet line of what it counts, the page's
 * own controls at the right edge. A full-width strip over the content column.
 * A page below a section's overview leads with a way back (`back`): #702, the
 * owner found a muted crumb did not read as one (2026-12-03 demo).
 */
export function PageHead({
  title,
  titleId,
  sub,
  actions,
  back,
}: {
  title: string
  titleId: string
  sub?: React.ReactNode
  actions?: React.ReactNode
  back?: { href: string; label: string; testId?: string }
}) {
  return (
    <header className="flex min-h-14 flex-wrap items-center gap-3 border-b border-line bg-page px-5 py-3">
      <div className="min-w-0">
        {back !== undefined && (
          <Button asChild variant="ghost" size="sm" className="-ml-2.5 h-7 text-12 text-ink-3">
            <Link href={back.href} data-testid={back.testId}>
              <ArrowLeftIcon aria-hidden />
              {back.label}
            </Link>
          </Button>
        )}
        <h1 id={titleId} className="text-20 font-semibold tracking-[-0.01em] text-ink-1">
          {title}
        </h1>
        {sub !== undefined && <div className="text-12 text-ink-3">{sub}</div>}
      </div>
      {actions !== undefined && (
        <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  )
}

/**
 * The content column: the 4 px-based padding the 12-column grid sits in. Full
 * width and fluid at every viewport, with no max-width (owner decision
 * 2026-12-11, #703): a 1536 px centred cap left wide empty bands on a 2560 px
 * screen. A panel that would get too sparse caps its own contents instead.
 */
export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-3 px-5 pt-4 pb-8">{children}</div>
}

/**
 * The centred, padded column a finance section that is not yet composed in the
 * language keeps under the sidebar shell — the container the section had before
 * #703 moved the shell up. Each section drops it when its own composition lands.
 */
export function SectionColumn({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1160px] px-4 py-10 sm:px-6">{children}</div>
}
