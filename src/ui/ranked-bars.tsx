import type React from 'react'

import { cn } from '@/ui/utils'

/**
 * The ranked bar list of the `/p` visual language (#703, `design-source/finance/visual-language/`
 * `.bars` / `.bar` + `mock.js` `rankedRows`) — it replaces the treemap: name ·
 * amount · share on one line, a thin track under it whose fill is the line's
 * size against the LARGEST line, in the line's identity colour. A `minor` line
 * (an exchange result, «прочее») is set in the quiet ink. With `onSelect` every
 * line is a button that opens the line; without it the list is read-only.
 */
export type RankedBar = {
  key: string
  name: React.ReactNode
  /** The amount, formatted by the surface's one money formatter. */
  value: React.ReactNode
  /** `value` is a sentence saying why there is no amount: it wraps, and has no share. */
  withheld?: boolean
  /** The share of the whole, without the per-cent sign; null when not counted. */
  share: string | null
  /** The size the track is drawn from; its sign is ignored. */
  magnitude: number
  /** A CSS colour for the swatch and the fill — an identity token, e.g. `var(--p-1)`. */
  color?: string
  /** Overrides the fill (e.g. a hatch for an exchange result). */
  fill?: string
  minor?: boolean
  /** A mark after the name (e.g. «предварительно»). */
  mark?: React.ReactNode
}

export function RankedBars({
  rows,
  label,
  onSelect,
  className,
  ...rest
}: {
  rows: RankedBar[]
  label: string
  onSelect?: (key: string) => void
  className?: string
} & Omit<React.ComponentProps<'div'>, 'children' | 'onSelect'>) {
  const max = Math.max(0, ...rows.map((row) => Math.abs(row.magnitude)))
  return (
    <div
      role="list"
      aria-label={label}
      className={cn('flex flex-col gap-0.5', className)}
      {...rest}
    >
      {rows.map((row) => {
        const color = row.color ?? 'var(--p-none)'
        const width = max === 0 ? 0 : (Math.abs(row.magnitude) / max) * 100
        const line = (
          <>
            <span className="flex min-w-0 items-center gap-2">
              <i
                aria-hidden
                className="size-2.5 flex-none rounded-[3px]"
                style={{ background: row.fill ?? color }}
              />
              <span className="truncate">{row.name}</span>
              {row.mark}
            </span>
            <span
              data-bar-value
              className={cn(
                'text-13',
                row.withheld
                  ? 'text-right text-ink-3'
                  : 'whitespace-nowrap text-ink-2 tabular-nums',
              )}
            >
              {row.value}
              {!row.withheld && (
                <span className="ml-1.5 inline-block min-w-[3.2em] text-right text-ink-3">
                  {row.share === null ? '—' : `${row.share}%`}
                </span>
              )}
            </span>
            <span
              aria-hidden
              className="col-span-full h-1.5 overflow-hidden rounded-[3px] bg-sunken"
            >
              <b
                data-bar-fill
                className="block h-full rounded-r-[3px]"
                style={{ width: `${width}%`, background: row.fill ?? color }}
              />
            </span>
          </>
        )
        const shape = cn(
          'grid w-full items-center gap-x-3 gap-y-[3px] rounded-md px-1.5 py-1 text-left text-14',
          row.withheld ? 'grid-cols-2' : 'grid-cols-[minmax(0,1fr)_auto]',
          row.minor ? 'text-ink-3' : 'text-ink-1',
        )
        return (
          <div role="listitem" key={row.key}>
            {onSelect === undefined ? (
              <div className={shape}>{line}</div>
            ) : (
              <button
                type="button"
                onClick={() => onSelect(row.key)}
                className={cn(
                  shape,
                  'transition-colors hover:bg-raised focus-visible:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-hover [&:hover_.truncate]:underline [&:hover_.truncate]:underline-offset-3',
                )}
              >
                {line}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
