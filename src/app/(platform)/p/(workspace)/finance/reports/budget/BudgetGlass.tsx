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

function Vessel({
  remainPct,
  over,
  calm,
  meterValueText,
  className,
}: {
  remainPct: number | null
  over: boolean
  calm: boolean
  meterValueText: string
  className?: string
}) {
  const zones = glassZones(remainPct)
  return (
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
        className,
      )}
    >
      <div className="absolute -inset-x-0.5 top-0 border-t-2 border-dashed border-line-strong" />
      {remainPct !== null && (
        <div
          data-testid="budget-glass-fill"
          className={cn(
            'absolute inset-x-0 bottom-0 border-t-2',
            calm ? 'border-series-1 bg-series-1' : 'border-state-line bg-state-solid',
          )}
          style={{ height: `${zones.rest}%` }}
        />
      )}
      {over && (
        <div className="absolute inset-x-0 top-0 bg-bad-bg px-1 py-0.5 text-center text-11 text-neg">
          перерасход
        </div>
      )}
    </div>
  )
}

/**
 * A legend group whose first line is centred on the level it names (the inner
 * box is lifted half a line), with a leader tick from that line to the vessel.
 * The tick is positioned in the lifted box, so it lands on the level itself.
 */
function Level({
  grow,
  tick,
  children,
}: {
  grow: number
  tick: string
  children: React.ReactNode
}) {
  return (
    <div className="relative basis-0" style={{ flexGrow: grow }}>
      <div className="-translate-y-[0.5lh]">
        <i
          aria-hidden
          data-testid="budget-glass-tick"
          className={cn('absolute top-[0.5lh] -left-5 w-4 border-t', tick)}
        />
        {children}
      </div>
    </div>
  )
}

/**
 * The vertical glass (#703 amendment of the owner's pick:
 * `design-source/finance/visual-language/ds.css` `.glass` / `.vessel` /
 * `.glass-legend`), composed as one unit at every card width (fix round 5):
 *
 * - the headline figure opens the card at its top-left and the instrument —
 *   the vessel and its legend — sits under it. A card at least 28rem wide (only
 *   ever the full row below `lg`; from `lg` the card is ≤ 26rem) puts the
 *   instrument beside the headline instead, both starting at the top line, so
 *   the row reads figure · vessel · levels from left to right. The instrument
 *   keeps 16rem there, so a long line under the figure wraps instead of pushing
 *   the levels out of the card;
 * - the vessel keeps a beaker's proportion: about a third of the card's width,
 *   88–128 px, as tall as the row leaves it (220 px floor). The card itself
 *   never grows wide — the pair grid caps its track (`PAIR_GRID`);
 * - each legend group's first line is centred on the level it names and a
 *   leader tick runs from it to the vessel: plan at the rim, «Осталось» at the
 *   fill line, fact at the middle of the spent part (`glassZones`).
 *
 * Keyed to the card (a container query), not to the viewport.
 */
export function BudgetGlass({
  headline,
  remainPct,
  over,
  calm,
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
  /** A calm verdict fills the glass blue; otherwise it takes the state's colour (EARS-747). */
  calm: boolean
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
          'grid flex-1 grid-rows-[auto_minmax(220px,1fr)] gap-y-5',
          '@md:grid-cols-[minmax(9.5rem,auto)_minmax(16rem,1fr)] @md:grid-rows-[minmax(220px,1fr)] @md:gap-x-10',
        )}
      >
        <div data-testid="budget-glass-headline">{headline}</div>
        <div
          data-testid="budget-glass-instrument"
          className="grid grid-cols-[clamp(88px,32cqw,128px)_minmax(0,1fr)] gap-x-5"
        >
          <Vessel remainPct={remainPct} over={over} calm={calm} meterValueText={meterValueText} />
          <dl data-testid="budget-glass-legend" className="flex flex-col text-12 text-ink-3">
            <Level grow={zones.plan} tick="border-dashed border-line-strong">
              {plan}
            </Level>
            <Level grow={zones.fact} tick="border-line-strong">
              {fact}
            </Level>
            <Level grow={zones.rest} tick="border-line-strong">
              {rest}
            </Level>
          </dl>
        </div>
      </div>
      {footnote}
    </div>
  )
}
