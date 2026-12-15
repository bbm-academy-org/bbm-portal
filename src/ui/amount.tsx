import type React from 'react'

import { cn } from '@/ui/utils'

/**
 * A money figure in the `/p` visual language (#703): tabular figures, the real
 * minus the formatter wrote, and the currency symbol a step quieter than the
 * number. The TEXT comes formatted from the one money formatter of the surface
 * («1 234 567 ₽», no kopecks on a dashboard) — this unit only sets it.
 *
 * Whether the text IS a figure is the caller's fact, passed as `withheld`
 * (`figureText` returns it): a withheld amount (spec 584 EARS-720 — «не
 * посчитано: USD», «нет курса ЦБ на 5 марта 2026 и ещё 3 даты») is a sentence,
 * set as wrapping quiet text and never at a hero size. The text's shape is not
 * evidence — the multi-date sentence ends in «3 даты», which reads like «3 ₽».
 */
export type AmountSize = 's' | 'm' | 'l' | 'xl'

const SIZE: Record<AmountSize, string> = {
  s: 'text-13',
  m: 'text-14 font-medium',
  l: 'text-20 font-medium tracking-[-0.01em]',
  xl: 'text-26 leading-[1.25] font-medium tracking-[-0.015em]',
}

const TRAILING_SYMBOL = /^(.*\d)\s+(\D+)$/

/**
 * The drawn width of a headline figure in ems of its own size, tracking and the
 * smaller symbol included. Plex's tabular digits and signs share one advance, so
 * a short table is exact to a hundredth; a spelled-out code or unit is rounded up.
 */
function headlineWidth(figure: string, symbol: string): number {
  let width = symbol === '' ? 0 : symbol.length === 1 ? 0.527 : 0.155 + 0.45 * symbol.length
  for (const char of figure) width += /\s/.test(char) ? 0.222 : /[.,]/.test(char) ? 0.274 : 0.585
  return Number(width.toFixed(3))
}

export function Amount({
  text,
  size = 'm',
  tone,
  withheld = false,
  className,
}: {
  text: string
  size?: AmountSize
  /** `state` follows the nearest `data-verdict` (`theme.css`), the symbol with it. */
  tone?: 'pos' | 'neg' | 'none' | 'state'
  withheld?: boolean
  className?: string
}) {
  if (withheld) {
    return <span className={cn('text-13 text-ink-3', className)}>{text}</span>
  }
  const match = TRAILING_SYMBOL.exec(text)
  const big = size === 'l' || size === 'xl'
  return (
    <span
      // For a holder that fits the headline to its own width (`KpiTile`).
      {...(size === 'xl' && {
        'data-headline': '',
        style: {
          '--figure-em': headlineWidth(match?.[1] ?? text, match?.[2] ?? ''),
        } as React.CSSProperties,
      })}
      className={cn(
        'whitespace-nowrap tabular-nums',
        SIZE[size],
        tone === 'pos' && 'text-pos',
        tone === 'neg' && 'text-neg',
        tone === 'none' && 'text-ink-3',
        tone === 'state' && 'text-state-ink',
        className,
      )}
    >
      {match === null ? (
        text
      ) : (
        <>
          {match[1]}
          <span
            className={cn(
              'ml-[0.25em] font-normal',
              tone === 'neg' && 'text-neg opacity-80',
              tone !== 'neg' && tone !== 'state' && 'text-ink-2',
              big && 'text-[0.62em]',
              size === 'xl' && 'leading-[1.25]',
            )}
          >
            {match[2]}
          </span>
        </>
      )}
    </span>
  )
}
