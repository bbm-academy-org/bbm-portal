import Link from 'next/link'
import type React from 'react'

import { cn } from '@/ui/utils'

/**
 * A headline figure keeps 26 px while it fits the tile and steps down with its
 * length (`--figure-em`, from `Amount` xl) when it does not; its line keeps the
 * 26 px height, so the notes of a row stay level. The room is the tile's content
 * box. From 1440 px, where six tiles share a row, a long figure may first run
 * through the right padding, so the accepted 26 px stays.
 */
const FIGURE_ROOM = cn(
  '@container [--figure-room:100cqi] min-[90rem]:[--figure-room:calc(100cqi+1rem)]',
  '[&_[data-headline]]:text-[length:min(26px,calc(var(--figure-room)/var(--figure-em)))]',
  '[&_[data-headline]]:leading-[32.5px]',
)

/**
 * The kind of money a tile shows, as a muted colour (#704, spec 584 EARS-747):
 * it never changes with the figure, so it reads as a place and not as a signal.
 * `warn` keeps its figure in normal ink — amber is no text colour — and `empty`
 * is a figure that has nothing in it yet: a dashed outline and no colour.
 */
export type KpiTone = 'brand' | 'pos' | 'neg' | 'warn' | 'cash' | 'empty'

const TONE: Record<KpiTone, { surface: string; icon: string; value: string }> = {
  brand: {
    surface: '[--tile:var(--brand)] [--tile-mix:5%]',
    icon: 'bg-brand-soft text-brand',
    value: '[&_[data-headline]]:text-brand',
  },
  pos: {
    surface: '[--tile:var(--pos-solid)] [--tile-mix:9%]',
    icon: 'bg-pos-solid/18 text-pos',
    value: '[&_[data-headline]]:text-pos',
  },
  neg: {
    surface: '[--tile:var(--neg)] [--tile-mix:5%]',
    icon: 'bg-bad-bg text-neg',
    value: '[&_[data-headline]]:text-neg',
  },
  warn: {
    surface: '[--tile:var(--warn-solid)] [--tile-mix:13%]',
    icon: 'bg-warn-solid text-on-warn-solid',
    value: '',
  },
  cash: {
    surface: '[--tile:var(--cash)] [--tile-mix:5%]',
    icon: 'bg-cash-bg text-cash',
    value: '[&_[data-headline]]:text-cash',
  },
  empty: { surface: '', icon: 'bg-sunken text-ink-2', value: '' },
}

const TINTED = cn(
  'bg-[color-mix(in_srgb,var(--tile)_var(--tile-mix),var(--bg-panel))]',
  'border-[color:color-mix(in_srgb,var(--tile)_calc(var(--tile-mix)_+_var(--tile-edge,17%)),var(--line))]',
)

/**
 * The KPI tile of the `/p` visual language (#703, `design-source/finance/visual-language/`
 * `.stat` + `mock.js` `tile`): label → value → one-fact note lines → sparkline,
 * pinned to the bottom so the tiles of a row line up. With a destination the
 * WHOLE tile is one link (hover lifts it one surface step, the arrow says it
 * goes somewhere); without one it is a plain panel and claims no affordance.
 * `alarm` draws the tile's border in the negative colour (#704: the former tint
 * was invisible) — the tone, never the only signal: the note says why in words.
 * `tone` with `icon` tints the tile by the kind of money it shows (`KpiTone`).
 */
export function KpiTile({
  label,
  chip,
  value,
  notes = [],
  spark,
  href,
  alarm = false,
  tone,
  icon,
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
  tone?: KpiTone
  /** The tone's mark beside the label, decorative: the label names the figure. */
  icon?: React.ReactNode
  className?: string
} & Omit<React.ComponentProps<'div'>, 'children'>) {
  const look = tone === undefined ? undefined : TONE[tone]
  const quiet = look === undefined ? 'text-ink-3' : 'text-ink-2'
  const body = (
    <div className="flex h-full flex-col gap-0.5 px-4 py-3">
      <div className="flex items-center gap-2 text-12 text-ink-2">
        {icon !== undefined && (
          <span
            aria-hidden
            className={cn(
              'inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] [&_svg]:size-3.5',
              look?.icon,
            )}
          >
            {icon}
          </span>
        )}
        {chip === undefined ? (
          label
        ) : (
          // The chip drops under the label where the tile is too narrow for both.
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            {label}
            {chip}
          </div>
        )}
        {href !== undefined && (
          <span aria-hidden className={cn('ml-auto', quiet)}>
            →
          </span>
        )}
      </div>
      <div
        className={cn(
          'min-w-0',
          FIGURE_ROOM,
          look !== undefined && '[&_[data-headline]>span]:text-inherit',
          look?.value,
        )}
      >
        {value}
      </div>
      {notes.length > 0 && (
        <div className={cn('text-12', quiet)}>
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
    look !== undefined && tone !== 'empty' && TINTED,
    look?.surface,
    tone === 'empty' && 'border-dashed border-ink-3',
    alarm && 'border-neg/45',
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
          'h-full transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          look === undefined || tone === 'empty'
            ? 'hover:bg-raised active:bg-hover'
            : 'hover:[--tile-edge:40%] active:[--tile-edge:65%]',
        )}
      >
        {body}
      </Link>
    </div>
  )
}

/**
 * A short status word for a tile's label row: `warn` / `bad` / `good` tints, always
 * a word. `notice` is the amber tint under normal ink, for a toned row of tiles.
 */
export function KpiChip({
  tone,
  children,
}: {
  tone: 'warn' | 'notice' | 'bad' | 'good' | 'neutral'
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-1.5 text-11 leading-4 whitespace-nowrap',
        tone === 'warn' && 'bg-warn-bg text-warn',
        tone === 'notice' && 'bg-warn-tint text-ink-1',
        tone === 'bad' && 'bg-bad-bg text-neg',
        tone === 'good' && 'bg-good-bg text-pos',
        tone === 'neutral' && 'bg-raised text-ink-2',
      )}
    >
      {children}
    </span>
  )
}
