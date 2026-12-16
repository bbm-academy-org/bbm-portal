'use client'

import React from 'react'

import { edgeMove, shareText, type Place } from '@/lib/finance/approval/moves'
import { cn } from '@/ui/utils'

import { amountAt, sliverMarks, widthOf } from '../board-view'

import { articleStyle, CHOSEN, FOCUS_ON_FILL, useBoard } from './board-context'

export const HATCH =
  'bg-[repeating-linear-gradient(135deg,var(--bg-panel)_0_6px,var(--bg-sunken)_6px_12px)]'

/** Shown by the width of the segment itself: nothing, the number, the name on its side, all. */
const SEGMENT_TEXT = cn(
  'flex h-full flex-col items-center gap-0.5 py-2 whitespace-nowrap *:max-w-full *:flex-none *:truncate',
  '@min-[84px]:items-start @min-[84px]:pt-3 @min-[84px]:pr-2.5 @min-[84px]:pb-0 @min-[84px]:pl-3.5',
)
const SEGMENT_NAME = cn(
  'hidden font-semibold @min-[84px]:block',
  '@min-[26px]:@max-[84px]:block @min-[26px]:@max-[84px]:min-h-0 @min-[26px]:@max-[84px]:flex-[0_1_auto] @min-[26px]:@max-[84px]:text-12 @min-[26px]:@max-[84px]:font-medium @min-[26px]:@max-[84px]:[writing-mode:vertical-rl]',
)

/** «Не распределено» is never cut: it lies on its side until the bar is as wide as its name. */
const FREE_NAME = cn(
  'hidden rounded-sm bg-panel px-1 font-semibold @min-[26px]:block',
  '@min-[26px]:@max-[154px]:text-12 @min-[26px]:@max-[154px]:font-medium @min-[26px]:@max-[154px]:[writing-mode:vertical-rl]',
)

/** An amount is shown whole or not at all: from the width its own length needs. */
function amountRoom(text: string): string {
  if (text.length <= 8) return '@min-[84px]:block'
  if (text.length <= 9) return '@min-[96px]:block'
  if (text.length <= 11) return '@min-[110px]:block'
  if (text.length <= 12) return '@min-[118px]:block'
  if (text.length <= 14) return '@min-[132px]:block'
  return '@min-[164px]:block'
}

/** The total as one bar: widths are amounts, «Не распределено» is last (EARS-1014). */
export function Ribbon() {
  const { state, send, mayEdit, money, nameOf, numberOf } = useBoard()
  const bar = React.useRef<HTMLDivElement>(null)
  // An edge in hand keeps both neighbours in the bar also when one of them is emptied:
  // otherwise the edge would disappear from under the pointer or the focus.
  const [held, setHeld] = React.useState<readonly [Place, Place] | null>(null)
  const { board } = state
  const [width, setWidth] = React.useState(0)
  React.useEffect(() => {
    const observer = new ResizeObserver(() => setWidth(bar.current?.clientWidth ?? 0))
    if (bar.current !== null) observer.observe(bar.current)
    return () => observer.disconnect()
  }, [])
  const places: Place[] = board.lines
    .filter(({ id, amount }) => amount > 0n || (mayEdit && held?.includes(id)))
    .map(({ id }) => id)
  places.push('undistributed')
  const marks = sliverMarks(board, width)

  return (
    <div>
      <div className="relative h-[120px] md:h-[152px] min-[106.25rem]:h-[168px]">
        <div ref={bar} className="flex h-full overflow-hidden rounded-lg">
          {places.map((place) => {
            const amount = amountAt(board, place)
            const free = place === 'undistributed'
            const on = state.selected === place
            if (free && amount === 0n) return null
            return (
              // primitives-first-ok: a segment of the bar, sized by its amount; the kit button has its own size and padding
              <button
                key={place}
                type="button"
                data-segment={place}
                aria-pressed={on}
                aria-label={`${nameOf(place)}: ${money.text(amount)}, ${shareText(amount, board.total)} %`}
                title={`${nameOf(place)}: ${money.text(amount)}`}
                onClick={() => send({ type: 'select', place })}
                style={{
                  width: `${widthOf(amount, board.total)}%`,
                  ...(!free && articleStyle(place)),
                }}
                className={cn(
                  '@container relative h-full min-w-0 flex-none overflow-hidden text-left text-13 text-ink-1 hover:brightness-[1.06] focus-visible:z-1 active:brightness-95 md:text-14',
                  FOCUS_ON_FILL,
                  free
                    ? cn(HATCH, 'shadow-[inset_0_0_0_1px_var(--line-strong)]')
                    : 'border-r-2 border-panel bg-(--article)',
                  // A sliver would be all frame: it has the ink only at its top and foot.
                  on &&
                    cn(
                      CHOSEN,
                      '@max-[14px]:after:shadow-[inset_0_5px_0_var(--ink-1),inset_0_-5px_0_var(--ink-1)]',
                    ),
                )}
              >
                <span className={SEGMENT_TEXT}>
                  {!free && (
                    <span className="hidden text-12 @min-[11px]:block">{numberOf(place)}</span>
                  )}
                  <span className={free ? FREE_NAME : SEGMENT_NAME}>{nameOf(place)}</span>
                  <span
                    className={cn(
                      'hidden font-medium tabular-nums',
                      free
                        ? 'rounded-sm bg-panel px-1 @min-[164px]:block'
                        : amountRoom(money.text(amount)),
                    )}
                  >
                    {money.text(amount)}
                  </span>
                  <span
                    className={cn(
                      'hidden text-12 tabular-nums',
                      free ? 'rounded-sm bg-panel px-1 @min-[154px]:block' : '@min-[84px]:block',
                    )}
                  >
                    {shareText(amount, board.total)} %
                  </span>
                </span>
              </button>
            )
          })}
        </div>
        {mayEdit &&
          places
            .slice(0, -1)
            .map((left, index) => (
              <Edge
                key={`${left}-${places[index + 1]}`}
                left={left}
                right={places[index + 1]!}
                at={places
                  .slice(0, index + 1)
                  .reduce<number>(
                    (sum, place) => sum + widthOf(amountAt(board, place), board.total),
                    0,
                  )}
                bar={bar}
                onHold={setHeld}
              />
            ))}
      </div>
      {/* Always there: an article turned into a sliver by a drag must not push the table. */}
      <div
        aria-hidden
        className="relative mt-0.5 h-[22px] text-11 leading-4 text-ink-2 tabular-nums"
      >
        <svg className="absolute inset-x-0 top-0 h-1.5 w-full overflow-visible stroke-ink-3">
          {marks.map(({ place, at, under }) => (
            <line key={place} x1={under} y1={0} x2={at} y2={6} />
          ))}
        </svg>
        {marks.map(({ place, at }) => (
          <span
            key={place}
            data-sliver={place}
            title={nameOf(place)}
            style={{ left: at, ...articleStyle(place) }}
            className={cn(
              'absolute top-1.5 -translate-x-1/2 rounded-[2px] bg-(--article) px-px text-ink-1',
              state.selected === place && 'font-semibold ring-2 ring-ink-1',
            )}
          >
            {numberOf(place)}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * The edge between two neighbours: what one of them gains, the other loses. It is a
 * slider of the left one, so it has the slider's keys (EARS-1010).
 */
function Edge({
  left,
  right,
  at,
  bar,
  onHold,
}: {
  left: Place
  right: Place
  at: number
  bar: React.RefObject<HTMLDivElement | null>
  onHold: (edge: readonly [Place, Place] | null) => void
}) {
  const { state, send, money, step, nameOf } = useBoard()
  const { board } = state
  const [before, after] = [amountAt(board, left), amountAt(board, right)]
  const unit = 10 ** money.precision
  const stop = React.useRef<(() => void) | null>(null)
  React.useEffect(() => () => stop.current?.(), [])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const by = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
      PageUp: 10n * step,
      PageDown: -10n * step,
      Home: -before,
      End: after,
    }[event.key]
    if (by === undefined) return
    event.preventDefault()
    const move = edgeMove(board, left, right, by)
    if (move.amount === 0n) return
    send({ type: 'edge', left, right, by })
    send({ type: 'settle' })
  }

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.focus()
    const from = event.clientX
    const pointer = event.pointerId
    const width = bar.current?.clientWidth || 1
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointer) return
      const steps = (((moved.clientX - from) / width) * Number(board.total)) / Number(step)
      send({ type: 'edge', left, right, by: BigInt(Math.round(steps)) * step })
    }
    const end = (ended?: PointerEvent) => {
      if (ended !== undefined && ended.pointerId !== pointer) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      stop.current = null
      send({ type: 'settle' })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    stop.current = () => end()
  }

  const nearLeft = state.selected === left
  const nearRight = state.selected === right
  return (
    <div
      role="slider"
      tabIndex={0}
      data-edge={`${left}|${right}`}
      aria-label={`Граница: ${nameOf(left)} и ${nameOf(right)}`}
      aria-valuemin={0}
      aria-valuemax={Number(before + after) / unit}
      aria-valuenow={Number(before) / unit}
      aria-valuetext={`${nameOf(left)} ${money.text(before)}, ${nameOf(right)} ${money.text(after)}`}
      onFocus={() => onHold([left, right])}
      onBlur={() => onHold(null)}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      style={{ left: `${at}%` }}
      className={cn(
        'group/edge absolute inset-y-0 z-2 -ml-[13px] w-6 cursor-ew-resize touch-none place-items-center outline-none',
        // On a phone only the edges of the selected article, one above the other.
        nearLeft || nearRight ? 'grid max-md:-ml-[17px] max-md:w-8' : 'hidden md:grid',
        nearLeft && 'max-md:top-1/2',
        nearRight && 'max-md:bottom-1/2',
      )}
    >
      <span className="h-9 w-1.5 rounded-[3px] bg-ink-1 shadow-[0_0_0_2px_var(--bg-panel)] transition-[height] group-hover/edge:h-12 group-hover/edge:bg-brand group-focus-visible/edge:h-12 group-focus-visible/edge:bg-brand group-focus-visible/edge:ring-3 group-focus-visible/edge:ring-ring/50 group-active/edge:bg-brand motion-reduce:transition-none md:h-11 md:group-hover/edge:h-[72px] md:group-focus-visible/edge:h-[72px]" />
    </div>
  )
}
