import type React from 'react'

import { cn } from '@/ui/utils'

/**
 * The panel of the `/p` visual language (#703, `design-source/finance/visual-language/ds.css`
 * `.panel` / `.panel-head` / `.panel-body`): one surface step above the page, a
 * 13 px semibold title, a quiet sub line that says what the panel counts, and an
 * actions slot at the right edge. Panels in one grid row stretch to equal height.
 * `alarm` draws the border in the negative colour, as `KpiTile` does (#704) — the
 * tone, never the only signal: the panel says why in words.
 */
export function Panel({
  title,
  titleId,
  sub,
  actions,
  alarm = false,
  children,
  className,
  bodyClassName,
  ...rest
}: {
  title?: React.ReactNode
  titleId?: string
  sub?: React.ReactNode
  actions?: React.ReactNode
  alarm?: boolean
  children: React.ReactNode
  className?: string
  bodyClassName?: string
} & Omit<React.ComponentProps<'section'>, 'title' | 'children'>) {
  return (
    <section
      className={cn(
        'flex min-w-0 flex-col rounded-lg border border-line bg-panel',
        alarm && 'border-neg/45',
        className,
      )}
      aria-labelledby={title === undefined ? undefined : titleId}
      {...rest}
    >
      {title !== undefined && (
        <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3">
          <h2 id={titleId} className="shrink-0 scroll-mt-4 text-13 font-semibold text-ink-1">
            {title}
          </h2>
          {sub !== undefined && (
            <span className="min-w-[120px] flex-1 text-12 text-ink-3">{sub}</span>
          )}
          {actions !== undefined && (
            <div className="ml-auto flex items-center gap-2">{actions}</div>
          )}
        </div>
      )}
      <div className={cn('min-w-0 flex-1 px-4 pt-3 pb-4', bodyClassName)}>{children}</div>
    </section>
  )
}
