import { Minus, MoveRight, TrendingDown, TrendingUp } from 'lucide-react'
import type React from 'react'

import { Provisional } from './budget-parts'
import type { VerdictView } from './verdict-view'

/**
 * The state's mark (spec 584 EARS-747): it always stands beside the state's word,
 * so it is decorative to a screen reader. The bent arrow of a shrinking loss is
 * the frame's own; the icon set has none.
 */
export function VerdictIcon({
  view,
  className,
}: {
  view: Pick<VerdictView, 'tone' | 'trend'>
  className?: string
}) {
  if (view.trend === 'easing')
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className={className}
      >
        <path d="M3 4c1 9 6 12 17 12" />
        <path d="M16 12l4 4-4 4" />
      </svg>
    )
  const Icon =
    view.tone === 'none'
      ? Minus
      : { down: TrendingDown, up: TrendingUp, flat: MoveRight }[view.trend]
  return <Icon aria-hidden className={className} />
}

/**
 * The verdict band (spec 584 EARS-742…747, #704), tier 0 of the page: how the
 * budget is doing in one sentence, when the limit ends and what would change it.
 * A named region read as state → headline → sentence → fixes; it is part of the
 * page as loaded, so it is not a live region.
 */
export function BudgetVerdict({ view }: { view: VerdictView }) {
  return (
    <section
      data-testid="budget-verdict"
      data-verdict={view.tone}
      aria-labelledby="budget-verdict-word budget-verdict-title"
      className="grid overflow-hidden rounded-lg border border-[color:color-mix(in_srgb,var(--state-line)_45%,var(--line))] bg-state-bg xl:grid-cols-[76px_minmax(0,1fr)_minmax(0,auto)]"
    >
      <div className="flex items-center justify-center bg-state-solid p-2.5 text-state-on">
        <VerdictIcon view={view} className="size-[30px] xl:size-[38px]" />
      </div>
      <div className="flex min-w-0 flex-col gap-1 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2 text-13 font-semibold text-ink-1">
          <span id="budget-verdict-word">{view.word}</span>
          {view.provisional && <Provisional tone="neutral" />}
        </div>
        <h2
          id="budget-verdict-title"
          className="text-22 leading-[1.25] font-semibold tracking-[-0.015em] text-balance text-ink-1 xl:text-28 min-[120rem]:text-32"
        >
          {view.headline}
        </h2>
        {view.sentence.length > 0 && (
          <p className="text-14 text-ink-1">
            {view.sentence.map((run, index) =>
              run.strong ? <b key={index}>{run.text}</b> : <span key={index}>{run.text}</span>,
            )}
          </p>
        )}
        {view.basis !== null && <p className="text-12 text-ink-2">{view.basis}</p>}
      </div>
      {view.fixTitle !== null && (
        <div className="border-t border-state-line/30 px-5 py-3.5 xl:max-w-[26rem] xl:border-t-0 xl:border-l min-[120rem]:max-w-none">
          <h3 className="text-13 font-semibold text-ink-1">{view.fixTitle}</h3>
          {view.fixes.length > 0 && (
            <dl className="mt-2 grid gap-2.5 min-[120rem]:grid-flow-col min-[120rem]:gap-10">
              {view.fixes.map((fix) => (
                <div key={fix.label}>
                  <dt className="inline text-13 text-ink-2">{fix.label}</dt>{' '}
                  <dd className="inline text-16 font-semibold text-ink-1">{fix.value}</dd>
                  <dd className="text-12 text-ink-2">{fix.note}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </section>
  )
}

/** The state's word and mark beside the net result (EARS-733, EARS-747). */
export function ResultBadge({ view }: { view: VerdictView }) {
  if (view.resultBadge === null) return null
  return (
    <span className="inline-flex items-center gap-[5px] rounded-full border border-state-line/55 bg-panel px-2 text-12 leading-5 font-semibold whitespace-nowrap text-state-ink">
      <VerdictIcon view={view} className="size-3 text-state-line" />
      {view.resultBadge}
    </span>
  )
}
