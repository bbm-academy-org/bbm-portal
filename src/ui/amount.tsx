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

export function Amount({
  text,
  size = 'm',
  tone,
  withheld = false,
  className,
}: {
  text: string
  size?: AmountSize
  tone?: 'pos' | 'neg' | 'none'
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
      className={cn(
        'whitespace-nowrap tabular-nums',
        SIZE[size],
        tone === 'pos' && 'text-pos',
        tone === 'neg' && 'text-neg',
        tone === 'none' && 'text-ink-3',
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
              tone === 'neg' ? 'text-neg opacity-80' : 'text-ink-2',
              big && 'text-[0.62em]',
            )}
          >
            {match[2]}
          </span>
        </>
      )}
    </span>
  )
}
