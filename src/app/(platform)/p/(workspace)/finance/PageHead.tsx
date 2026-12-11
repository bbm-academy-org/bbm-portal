import { ArrowLeftIcon } from 'lucide-react'
import Link from 'next/link'
import type React from 'react'

import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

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
    <header className="border-b border-line bg-page">
      <div className={cn(CONTENT_COLUMN, 'flex min-h-14 flex-wrap items-center gap-3 py-3')}>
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
      </div>
    </header>
  )
}

/**
 * The content column the head and the body share (#703, fix round 6): 1536 px
 * of content (96rem, the kit's `2xl` container) inside the 20 px page padding,
 * centred in the space beside the sidebar. Uncapped, a 2560 px screen stretched
 * a four-column table to ~1500 px and a KPI tile to 560 px around a short
 * figure; centred rather than left-aligned, so a wide screen frames the
 * composition instead of leaving a dead band at its right. The head's strip
 * (its bottom rule) still spans the full width; its content keeps this column.
 */
export const CONTENT_COLUMN = 'mx-auto w-full max-w-[calc(96rem+2.5rem)] px-5'

/** The content column: the 4 px-based padding the 12-column grid sits in. */
export function PageBody({ children }: { children: React.ReactNode }) {
  return <div className={cn(CONTENT_COLUMN, 'flex flex-col gap-3 pt-4 pb-8')}>{children}</div>
}

/**
 * The centred, padded column a finance section that is not yet composed in the
 * language keeps under the sidebar shell — the container the section had before
 * #703 moved the shell up. Each section drops it when its own composition lands.
 */
export function SectionColumn({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1160px] px-4 py-10 sm:px-6">{children}</div>
}
