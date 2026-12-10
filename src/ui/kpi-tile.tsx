import Link from 'next/link'
import type React from 'react'

import { cn } from '@/ui/utils'

/**
 * The KPI tile of the `/p` visual language (#703, `design-source/finance/visual-language/`
 * `.stat` + `mock.js` `tile`): label → value → one-fact note lines → sparkline,
 * pinned to the bottom so the tiles of a row line up. With a destination the
 * WHOLE tile is one link (hover lifts it one surface step, the arrow says it
 * goes somewhere); without one it is a plain panel and claims no affordance.
 * `alarm` rings the tile in the negative tint — the tone, never the only signal:
 * the note says why in words.
 */
export function KpiTile({
  label,
  chip,
  value,
  notes = [],
  spark,
  href,
  alarm = false,
  className,
  ...rest
}: {
  label: React.ReactNode
  /** A short status word beside the label (`chip` of the language). */
  chip?: React.ReactNode
  value: React.ReactNode
  notes?: React.ReactNode[]
  spark?: React.ReactNode
  href?: string
  alarm?: boolean
  className?: string
} & Omit<React.ComponentProps<'div'>, 'children'>) {
  const body = (
    <div className="flex h-full flex-col gap-0.5 px-4 py-3">
      <div className="flex items-center gap-2 text-12 text-ink-2">
        {label}
        {chip}
        {href !== undefined && (
          <span aria-hidden className="ml-auto text-ink-3">
            →
          </span>
        )}
      </div>
      <div className="min-w-0">{value}</div>
      {notes.length > 0 && (
        <div className="text-12 text-ink-3">
          {notes.map((note, index) => (
            <span key={index} className="block">
              {note}
            </span>
          ))}
        </div>
      )}
      {spark !== undefined && spark !== null && (
        <div className="mt-auto h-[38px] pt-2">{spark}</div>
      )}
    </div>
  )
  const surface = cn(
    'block min-w-0 rounded-lg border border-line bg-panel',
    alarm && 'shadow-[inset_0_0_0_1px_var(--bad-bg)]',
  )
  if (href === undefined) {
    return (
      <div className={cn(surface, className)} {...rest}>
        {body}
      </div>
    )
  }
  // The caller's className places the tile in its grid, so it belongs on the
  // grid item — the wrapper — and never on the link inside it.
  return (
    <div className={cn('min-w-0', className)} {...rest}>
      <Link
        href={href}
        className={cn(
          surface,
          'h-full transition-colors duration-200 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-hover',
        )}
      >
        {body}
      </Link>
    </div>
  )
}

/** A short status word for a tile's label row: `warn` / `bad` / `good` tints, always a word. */
export function KpiChip({
  tone,
  children,
}: {
  tone: 'warn' | 'bad' | 'good' | 'neutral'
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-1.5 text-11 leading-4 whitespace-nowrap',
        tone === 'warn' && 'bg-warn-bg text-warn',
        tone === 'bad' && 'bg-bad-bg text-neg',
        tone === 'good' && 'bg-good-bg text-pos',
        tone === 'neutral' && 'bg-raised text-ink-2',
      )}
    >
      {children}
    </span>
  )
}
