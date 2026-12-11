import type React from 'react'

import { cn } from '@/ui/utils'

/**
 * Grow factors of the legend's three groups, top to bottom. The vessel's rim is
 * the plan, the empty part under it is what was spent, the fill is what is
 * left: plan and fact share the spent part (fact opens at its midpoint), and
 * «Осталось» opens exactly at the fill line. Each group keeps at least its own
 * content height (flex `min-height: auto`), so an extreme share shifts a label
 * rather than overlapping one. An unknown share spaces the three evenly.
 */
export function glassZones(remainPct: number | null): { plan: number; fact: number; rest: number } {
  if (remainPct === null) return { plan: 1, fact: 1, rest: 1 }
  const rest = Math.round(Math.min(100, Math.max(0, remainPct)) * 10) / 10
  const half = Math.round((100 - rest) * 5) / 10
  return { plan: half, fact: half, rest }
}

/**
 * The vertical glass (#703 amendment of the owner's pick:
 * `design-source/finance/visual-language/ds.css` `.glass` / `.vessel` /
 * `.glass-legend`). The source draws it at one width; on the page the card is
 * as tall as its grid row and, below `lg`, as wide as the page, so:
 *
 * - the vessel stretches to the row's height — the source's 220 px is its
 *   floor — and the legend beside it stretches with it;
 * - once the card's body is at least 28rem wide — a full row below `lg`, the
 *   4-column card from a ~1720 px viewport — the headline moves into a column of its own
 *   left of the vessel instead of leaving the right half of the card empty.
 *   Keyed to the card (a container query), not to the viewport.
 */
export function BudgetGlass({
  headline,
  remainPct,
  over,
  meterValueText,
  plan,
  fact,
  rest,
  footnote,
}: {
  headline: React.ReactNode
  /** Share of the limit still in the glass, 0–100; null when there is no limit to measure. */
  remainPct: number | null
  over: boolean
  meterValueText: string
  plan: React.ReactNode
  fact: React.ReactNode
  rest: React.ReactNode
  footnote?: React.ReactNode
}) {
  const zones = glassZones(remainPct)
  return (
    <div
      aria-label="Стакан бюджета"
      data-testid="budget-glass"
      className="@container flex flex-1 flex-col"
    >
      <div
        className={cn(
          'grid flex-1 grid-cols-[88px_minmax(0,1fr)] grid-rows-[auto_minmax(220px,1fr)] gap-x-4 gap-y-3',
          '@md:grid-cols-[minmax(0,1fr)_88px_minmax(0,1fr)] @md:grid-rows-[minmax(220px,1fr)] @md:gap-x-6',
        )}
      >
        <div className="col-span-2 @md:col-span-1 @md:self-center">{headline}</div>
        <div
          role="meter"
          aria-label="Остаток лимита"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={remainPct === null ? undefined : Number(remainPct.toFixed(1))}
          aria-valuetext={meterValueText}
          className={cn(
            'relative overflow-hidden rounded-b-[14px] border-2 border-t-0 bg-sunken',
            over ? 'border-neg' : 'border-line-strong',
          )}
        >
          <div className="absolute -inset-x-0.5 top-0 border-t-2 border-dashed border-line-strong" />
          {remainPct !== null && (
            <div
              data-testid="budget-glass-fill"
              className="absolute inset-x-0 bottom-0 bg-series-1"
              style={{ height: `${zones.rest}%` }}
            />
          )}
          {over && (
            <div className="absolute inset-x-0 top-0 bg-bad-bg px-1 py-0.5 text-center text-11 text-neg">
              перерасход
            </div>
          )}
        </div>
        <dl data-testid="budget-glass-legend" className="flex flex-col text-12 text-ink-3">
          <div className="basis-0" style={{ flexGrow: zones.plan }}>
            {plan}
          </div>
          <div className="basis-0" style={{ flexGrow: zones.fact }}>
            {fact}
          </div>
          <div className="basis-0" style={{ flexGrow: zones.rest }}>
            {rest}
          </div>
        </dl>
      </div>
      {footnote}
    </div>
  )
}
