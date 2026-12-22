'use client'

import React from 'react'

import {
  edgeMove,
  pointedAt,
  shareText,
  type DraftBoard,
  type LineId,
  type Place,
} from '@/lib/finance/approval/moves'
import { cn } from '@/ui/utils'

import { amountAt, sliverMarks, widthOf } from '../board-view'

import {
  CHOSEN,
  FILL,
  FOCUS_ON_FILL,
  LiveText,
  ribbonFill,
  useBoard,
  useBoardState,
  useLive,
  usePainter,
  type Live,
} from './board-context'

export const HATCH =
  'bg-[repeating-linear-gradient(135deg,var(--bg-panel)_0_6px,var(--bg-sunken)_6px_12px)]'

/** Shown by the width of the segment itself: nothing, the number, the name on its side, all. */
const SEGMENT_TEXT = cn(
  'flex h-full flex-col items-center gap-0.5 py-2 whitespace-nowrap *:max-w-full *:flex-none *:truncate',
  '@min-[84px]:items-start @min-[84px]:pt-3 @min-[84px]:pr-2.5 @min-[84px]:pb-0 @min-[84px]:pl-3.5',
  '@min-[84px]:@max-[130px]:pr-1 @min-[84px]:@max-[130px]:pl-2',
)
const SEGMENT_NAME = cn(
  'hidden font-semibold @min-[84px]:block',
  // Two lines where the bar is tall enough for them, so that a long name is read whole.
  'md:@min-[84px]:line-clamp-2! md:@min-[84px]:leading-[18px] md:@min-[84px]:break-words md:@min-[84px]:whitespace-normal!',
  // Just wide enough to lie flat: smaller, so that a word is not broken in the middle.
  '@min-[84px]:@max-[108px]:text-12 @min-[84px]:@max-[108px]:hyphens-auto',
  '@min-[26px]:@max-[84px]:block @min-[26px]:@max-[84px]:min-h-0 @min-[26px]:@max-[84px]:flex-[0_1_auto] @min-[26px]:@max-[84px]:text-12 @min-[26px]:@max-[84px]:font-medium @min-[26px]:@max-[84px]:[writing-mode:vertical-rl]',
)

/** «Не распределено» is never cut: it lies on its side until the bar is as wide as its name. */
const FREE_NAME = cn(
  'hidden rounded-sm bg-panel px-1 font-semibold @min-[26px]:block',
  '@min-[26px]:@max-[154px]:text-12 @min-[26px]:@max-[154px]:font-medium @min-[26px]:@max-[154px]:[writing-mode:vertical-rl]',
)

/**
 * Words that are shown whole or not at all, whatever their length: what does not fit the first
 * line of this box goes to the second one, which is cut off. Its display is the caller's.
 */
export const WHOLE =
  "flex-wrap content-start overflow-hidden whitespace-nowrap [block-size:1lh] before:[block-size:1lh] before:[inline-size:0] before:content-[''] *:flex-none"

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
  const filled = useBoardState(({ board }) =>
    lines.filter((line) => amountAt(board, line) > 0n).join(),
  ).split(',')
  const places: Place[] = lines.filter(
    (line) => filled.includes(String(line)) || (mayEdit && held?.includes(line)),
  )
  places.push('undistributed')

  return (
    <div>
      <div className="relative h-[120px] contain-layout contain-size md:h-[152px] min-[106.25rem]:h-[168px]">
        <div ref={bar} className="flex h-full overflow-hidden rounded-lg">
          {[...lines, 'undistributed' as const].map((place) => (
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
  const shared = useBoard()
  const { send, total, money, nameOf, numberOf } = shared
  const ref = React.useRef<HTMLButtonElement>(null)
  const amount = useBoardState(({ board }) => amountAt(board, place))
  const on = useBoardState(({ selected }) => selected === place)
  // A place without money has no segment, but it is there for a drag that gives it some.
  const style = (width: number) => ({
    width: `${width}%`,
    display: width === 0 ? 'none' : 'block',
  })
  const width = useLive(
    ({ exact }) => widthOf(amountAt(exact, place), total),
    (next) => Object.assign(ref.current?.style ?? {}, style(next)),
  )
  const free = place === 'undistributed'
  const amountClass = (from: string) =>
    cn(
      'hidden font-medium tabular-nums',
      free ? 'rounded-sm bg-panel px-1 @min-[164px]:block' : from,
    )
  const amountOf = ({ state }: Live) => money.text(amountAt(state.board, place))
  const room = useLive(
    (live) => amountRoom(amountOf(live)),
    (next) => ref.current?.querySelector('[data-amount]')?.setAttribute('class', amountClass(next)),
  )
  const text = money.text(amount)
  const state = free ? undefined : shared.standingOf?.(place)
  const says = state === undefined ? `${shareText(amount, total)} %` : state.word
  return (
    // primitives-first-ok: a segment of the bar, sized by its amount; the kit button has its own size and padding
    <button
      ref={ref}
      type="button"
      data-segment={place}
      aria-pressed={on}
      aria-label={`${nameOf(place)}: ${text}, ${says}`}
      title={`${nameOf(place)}: ${text}${state === undefined ? '' : `, ${state.word}`}`}
      onClick={() => send({ type: 'select', place })}
      style={{ ...style(width), ...(!free && ribbonFill(shared, place)) }}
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
            '@max-[14px]:after:shadow-[inset_0_5px_0_var(--brand),inset_0_-5px_0_var(--brand)]',
          ),
      )}
    >
      <span className={SEGMENT_TEXT}>
        {!free && (
          <span
            className={cn(
              'hidden text-12 @min-[11px]:block',
              state === undefined ? 'text-ink-2 [button:hover_&]:text-ink-1' : 'text-ink-1',
            )}
          >
            {numberOf(place)}
          </span>
        )}
        <span className={free ? FREE_NAME : SEGMENT_NAME}>{nameOf(place)}</span>
        <LiveText data-amount="" className={amountClass(room)} read={amountOf} />
        {state === undefined ? (
          <LiveText
            className={cn(
              'hidden text-12 tabular-nums',
              free ? 'rounded-sm bg-panel px-1 @min-[154px]:block' : '@min-[84px]:block',
            )}
            read={(live) => `${shareText(amountAt(live.state.board, place), total)} %`}
          />
        ) : (
          <span className={cn(WHOLE, 'hidden text-12 @min-[84px]:flex')}>
            <span>{state.word}</span>
          </span>
        )}
      </span>
    </button>
  )
})

/** The numbers of the segments too narrow for one. Their line is always there in a draft: an
 *  article turned into a sliver by a drag must not push the table. Amounts that nobody moves
 *  need it only where there is a number in it. */
function Slivers({ bar }: { bar: React.RefObject<HTMLDivElement | null> }) {
  const shared = useBoard()
  const { lines, mayEdit, nameOf, numberOf } = shared
  const board = useBoardState((state) => state.board)
  const selected = useBoardState((state) => state.selected)
  const [width, setWidth] = React.useState(0)
  React.useEffect(() => {
    const observer = new ResizeObserver(() => setWidth(bar.current?.clientWidth ?? 0))
    if (bar.current !== null) observer.observe(bar.current)
    return () => observer.disconnect()
  }, [bar])
  const ref = React.useRef<HTMLDivElement>(null)
  // All the marks are there, drawn hidden until the bar is measured. Which are seen and where
  // is written here and nowhere else, for a drag and for the settled board alike.
  const put = (amounts: DraftBoard) => {
    const marks = new Map(sliverMarks(amounts, width).map((mark) => [mark.place, mark]))
    ref.current?.toggleAttribute('data-marks', marks.size > 0)
    const leaders = ref.current?.querySelectorAll('line') ?? []
    const numbers = ref.current?.querySelectorAll('span') ?? []
    for (const [index, line] of lines.entries()) {
      const mark = marks.get(line)
      const [leader, number] = [leaders[index], numbers[index]]
      if (leader === undefined || number === undefined) continue
      leader.style.display = number.style.display = mark === undefined ? 'none' : ''
      if (mark === undefined) continue
      leader.setAttribute('x1', String(mark.under))
      leader.setAttribute('x2', String(mark.at))
      number.style.left = `${mark.at}px`
    }
  }
  React.useLayoutEffect(() => put(board))
  usePainter((live) => put(live?.exact ?? board))
  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(
        'relative mt-0.5 h-[22px] text-11 leading-4 text-ink-2 tabular-nums contain-layout contain-size',
        !mayEdit && 'md:not-data-marks:h-1.5',
      )}
    >
      <svg className="absolute inset-x-0 top-0 h-1.5 w-full overflow-visible stroke-ink-3">
        {lines.map((line) => (
          <line key={line} y1={0} y2={6} style={{ display: 'none' }} />
        ))}
      </svg>
      {lines.map((line) => (
        <span
          key={line}
          data-sliver={line}
          title={nameOf(line)}
          style={{ ...ribbonFill(shared, line), display: 'none' }}
          className={cn(
            'absolute top-1.5 -translate-x-1/2 rounded-[2px] bg-(--article-on) px-px text-ink-1',
            selected === line && 'font-semibold ring-2 ring-brand',
          )}
        >
          {numberOf(line)}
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
  const { store, send, drag, drop, lines, total, money, step, pointerStep, nameOf } = useBoard()
  const ref = React.useRef<HTMLDivElement>(null)
  const before = useBoardState(({ board }) => amountAt(board, left))
  const after = useBoardState(({ board }) => amountAt(board, right))
  const at = useLive(
    ({ exact }) =>
      widthOf(
        lines
          .slice(0, lines.indexOf(left as LineId) + 1)
          .reduce((sum, line) => sum + amountAt(exact, line), 0n),
        total,
      ),
    (next) => {
      if (ref.current !== null) ref.current.style.left = `${next}%`
    },
  )
  const nearLeft = useBoardState(({ selected }) => selected === left)
  const nearRight = useBoardState(({ selected }) => selected === right)
  const unit = 10 ** money.precision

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
  }

  // The pointer that is down: the scale and how far the edge can go, read once.
  const hand = React.useRef<{
    pointer: number
    from: number
    width: number
    least: bigint
    most: bigint
    by: bigint
  } | null>(null)
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    if (hand.current !== null) return
    event.currentTarget.focus()
    // The cursor and the look of the edge stay its own also where the pointer is off it.
    event.currentTarget.setPointerCapture(event.pointerId)
    const width = bar.current?.clientWidth || 1
    const { board } = store.get()
    hand.current = {
      pointer: event.pointerId,
      from: event.clientX,
      width,
      least: -amountAt(board, left),
      most: amountAt(board, right),
      by: 0n,
    }
  }
  const onPointerMove = (event: React.PointerEvent) => {
    const { current } = hand
    if (current === null || event.pointerId !== current.pointer) return
    const gone = (event.clientX - current.from) / current.width
    const exact = BigInt(Math.round(gone * Number(total)))
    current.by = pointedAt(exact, pointerStep(current.width), current.least, current.most)
    drag({ type: 'edge', left, right, by: current.by }, { type: 'edge', left, right, by: exact })
  }
  const onPointerEnd = (event: React.PointerEvent, made: boolean) => {
    if (hand.current === null || event.pointerId !== hand.current.pointer) return
    const { by } = hand.current
    hand.current = null
    if (made && by !== 0n) send({ type: 'edge', left, right, by })
    else drop()
  }
  // An edge beside an empty article goes with the focus, which a second finger can take.
  React.useEffect(
    () => () => {
      if (hand.current !== null) drop()
    },
    [drop],
  )

  return (
    <div
      ref={ref}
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
      onPointerMove={onPointerMove}
      onPointerUp={(event) => onPointerEnd(event, true)}
      onPointerCancel={(event) => onPointerEnd(event, false)}
      onLostPointerCapture={(event) => onPointerEnd(event, true)}
      style={{ left: `${at}%` }}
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
