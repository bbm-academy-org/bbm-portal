'use client'

import React from 'react'

import {
  edgeMove,
  pointedAt,
  shareText,
  type LineId,
  type Place,
} from '@/lib/finance/approval/moves'
import { cn } from '@/ui/utils'

import { amountAt, drawnBoard, sliverMarks, widthOf } from '../board-view'

import { CHOSEN, FILL, FOCUS_ON_FILL, useBoard, useBoardState } from './board-context'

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
export const Ribbon = React.memo(function Ribbon() {
  const { lines, mayEdit } = useBoard()
  const bar = React.useRef<HTMLDivElement>(null)
  // An edge in hand keeps both neighbours in the bar also when one of them is emptied:
  // otherwise the edge would disappear from under the pointer or the focus.
  const [held, setHeld] = React.useState<readonly [Place, Place] | null>(null)
  const filled = useBoardState(({ board, drawn }) =>
    lines
      .filter((line) =>
        [board, drawn].some((amounts) => amounts !== null && amountAt(amounts, line) > 0n),
      )
      .join(),
  ).split(',')
  const places: Place[] = lines.filter(
    (line) => filled.includes(String(line)) || (mayEdit && held?.includes(line)),
  )
  places.push('undistributed')

  return (
    <div>
      <div className="relative h-[120px] md:h-[152px] min-[106.25rem]:h-[168px]">
        <div ref={bar} className="flex h-full overflow-hidden rounded-lg">
          {places.map((place) => (
            <Segment key={place} place={place} />
          ))}
        </div>
        {mayEdit &&
          places
            .slice(0, -1)
            .map((left, index) => (
              <Edge
                key={`${left}-${places[index + 1]}`}
                left={left}
                right={places[index + 1]!}
                bar={bar}
                onHold={setHeld}
              />
            ))}
      </div>
      <Slivers bar={bar} />
    </div>
  )
})

const Segment = React.memo(function Segment({ place }: { place: Place }) {
  const { send, total, money, nameOf, numberOf, colourOf } = useBoard()
  const amount = useBoardState(({ board }) => amountAt(board, place))
  const drawn = useBoardState((state) => amountAt(drawnBoard(state), place))
  const on = useBoardState(({ selected }) => selected === place)
  const free = place === 'undistributed'
  const text = money.text(amount)
  const share = `${shareText(amount, total)} %`
  if (free && amount === 0n && drawn === 0n) return null
  return (
    // primitives-first-ok: a segment of the bar, sized by its amount; the kit button has its own size and padding
    <button
      type="button"
      data-segment={place}
      aria-pressed={on}
      aria-label={`${nameOf(place)}: ${text}, ${share}`}
      title={`${nameOf(place)}: ${text}`}
      onClick={() => send({ type: 'select', place })}
      style={{ width: `${widthOf(drawn, total)}%`, ...(!free && colourOf(place)) }}
      className={cn(
        '@container relative h-full min-w-0 flex-none overflow-hidden border-r-2 border-panel text-left text-13 text-ink-1 focus-visible:z-1 md:text-14',
        free
          ? cn(HATCH, 'border-r-0 shadow-[inset_0_0_0_1px_var(--line-strong)]')
          : cn(FILL, 'hover:bg-(--article-on) active:bg-(--article-line)'),
        FOCUS_ON_FILL,
        // A sliver would be all frame: it has the frame only at its top and foot.
        on &&
          cn(
            CHOSEN,
            !free && 'bg-(--article-on)',
            '@max-[14px]:after:shadow-[inset_0_5px_0_var(--brand),inset_0_-5px_0_var(--brand)]',
          ),
      )}
    >
      <span className={SEGMENT_TEXT}>
        {!free && (
          <span className="hidden text-12 text-ink-2 @min-[11px]:block">{numberOf(place)}</span>
        )}
        <span className={free ? FREE_NAME : SEGMENT_NAME}>{nameOf(place)}</span>
        <span
          className={cn(
            'hidden font-medium tabular-nums',
            free ? 'rounded-sm bg-panel px-1 @min-[164px]:block' : amountRoom(text),
          )}
        >
          {text}
        </span>
        <span
          className={cn(
            'hidden text-12 tabular-nums',
            free ? 'rounded-sm bg-panel px-1 @min-[154px]:block' : '@min-[84px]:block',
          )}
        >
          {share}
        </span>
      </span>
    </button>
  )
})

/** The numbers of the segments too narrow for one. Their line is always there: an article
 *  turned into a sliver by a drag must not push the table. */
function Slivers({ bar }: { bar: React.RefObject<HTMLDivElement | null> }) {
  const { nameOf, numberOf, colourOf } = useBoard()
  const board = useBoardState(drawnBoard)
  const selected = useBoardState((state) => state.selected)
  const [width, setWidth] = React.useState(0)
  React.useEffect(() => {
    const observer = new ResizeObserver(() => setWidth(bar.current?.clientWidth ?? 0))
    if (bar.current !== null) observer.observe(bar.current)
    return () => observer.disconnect()
  }, [bar])
  const marks = sliverMarks(board, width)
  return (
    <div aria-hidden className="relative mt-0.5 h-[22px] text-11 leading-4 text-ink-2 tabular-nums">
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
          style={{ left: at, ...colourOf(place) }}
          className={cn(
            'absolute top-1.5 -translate-x-1/2 rounded-[2px] bg-(--article-on) px-px text-ink-1',
            selected === place && 'font-semibold ring-2 ring-brand',
          )}
        >
          {numberOf(place)}
        </span>
      ))}
    </div>
  )
}

/**
 * The edge between two neighbours: what one of them gains, the other loses. It is a
 * slider of the left one, so it has the slider's keys (EARS-1010).
 */
const Edge = React.memo(function Edge({
  left,
  right,
  bar,
  onHold,
}: {
  left: Place
  right: Place
  bar: React.RefObject<HTMLDivElement | null>
  onHold: (edge: readonly [Place, Place] | null) => void
}) {
  const { store, send, drag, lines, total, money, step, pointerStep, nameOf } = useBoard()
  const before = useBoardState(({ board }) => amountAt(board, left))
  const after = useBoardState(({ board }) => amountAt(board, right))
  const upToHere = useBoardState((state) =>
    lines
      .slice(0, lines.indexOf(left as LineId) + 1)
      .reduce((sum, line) => sum + amountAt(drawnBoard(state), line), 0n),
  )
  const nearLeft = useBoardState(({ selected }) => selected === left)
  const nearRight = useBoardState(({ selected }) => selected === right)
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
    const move = edgeMove(store.get().board, left, right, by)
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
    const { board } = store.get()
    const [least, most] = [-amountAt(board, left), amountAt(board, right)]
    const grid = pointerStep(width)
    // The cursor and the look of the edge stay its own also where the pointer is off it.
    event.currentTarget.setPointerCapture?.(pointer)
    const move = (moved: PointerEvent) => {
      if (moved.pointerId !== pointer) return
      const drawn = BigInt(Math.round(((moved.clientX - from) / width) * Number(total)))
      drag({ type: 'edge', left, right, by: pointedAt(drawn, grid, least, most), drawn })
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
      style={{ left: `${widthOf(upToHere, total)}%` }}
      className={cn(
        'group/edge absolute inset-y-0 z-2 -ml-[13px] w-6 cursor-ew-resize touch-none place-items-center outline-none',
        // On a phone only the edges of the selected article, one above the other.
        nearLeft || nearRight ? 'grid max-md:-ml-[17px] max-md:w-8' : 'hidden md:grid',
        nearLeft && 'max-md:top-1/2',
        nearRight && 'max-md:bottom-1/2',
      )}
    >
      <span className="h-9 w-1.5 rounded-[3px] bg-panel shadow-[0_0_0_1px_var(--ink-3)] transition-[height] group-hover/edge:h-12 group-hover/edge:bg-brand group-focus-visible/edge:h-12 group-focus-visible/edge:bg-brand group-focus-visible/edge:ring-3 group-focus-visible/edge:ring-ring/50 group-active/edge:bg-brand motion-reduce:transition-none md:h-11 md:group-hover/edge:h-[72px] md:group-focus-visible/edge:h-[72px]" />
    </div>
  )
})
