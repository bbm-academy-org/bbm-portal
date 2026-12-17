'use client'

import * as React from 'react'
import { Slider as SliderPrimitive } from 'radix-ui'
import { flushSync } from 'react-dom'

import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/ui/input-group'
import { cn } from '@/ui/utils'

/**
 * The shadcn slider (`radix-nova`, MIT, © 2023 shadcn) for one exact amount — spec 746
 * «The slider». It departs from the source in what the spec asks for:
 *
 *  - amounts are bigint: the primitive only draws them, every new value is counted here;
 *  - it stops at `reach`, which the track shows, while its scale runs on to `max`;
 *  - an arrow moves exactly one step also from an amount off the grid of steps, which the
 *    primitive would round;
 *  - the pointer is counted here, along the track the thumb travels: the primitive counts it
 *    along the whole root, so a press on a thumb standing at an end would move it;
 *  - a thumb goes by as much as the pointer that holds it, and only once that has really
 *    moved: a finger put on it off its centre changes no amount;
 *  - a pointer sets whole steps of its own, finer than those of the keys, while the thumb
 *    stands exactly under it. Until it is let go nothing is rendered: the thumb and its fill
 *    are written into the page (`paint`), and the owner hears of one change at the end;
 *  - the first pointer on it has it until it is let go, a second one is ignored;
 *  - a press takes the focus before it counts, so a field left by it has handed over its text.
 */
type SliderProps = {
  /** What is being set, for a screen reader. */
  label: string
  /** The value in words: the amount and the share. */
  valueText: string
  value: bigint
  /** The end of the scale. */
  max: bigint
  /** The step of the keys, and of a pointer without one of its own. */
  step: bigint
  /** The step of a pointer on a scale that is `pixels` long. */
  pointerStep?: (pixels: number) => bigint
  /** The largest value that can be set now. */
  reach: bigint
  mark?: { value: bigint; title: string }
  size?: 'default' | 'lg'
  disabled?: boolean
  className?: string
  /** One finished change: a key, a click or a whole drag. */
  onValueChange: (value: bigint) => void
  /** A position of a drag: the value it means, and the same before rounding to a step. */
  onDrag?: (value: bigint, exact: bigint) => void
  /** The drag is over and changed nothing. */
  onDragCancel?: () => void
  ref?: React.Ref<SliderHandle>
}

/** For an owner that shows a change made elsewhere before it is rendered. */
export type SliderHandle = {
  /** Draws the thumb, its fill and the reach anew; null puts back what was rendered. */
  paint: (at: { value: bigint; reach: bigint } | null) => void
}

/** How far a pointer goes before it drags the thumb it was put on, in pixels. */
const SLACK = 3

const atMost = (value: bigint, limit: bigint) => (value < limit ? value : limit)

/** How much of the scale an amount takes, in percent. */
const shareOf = (amount: bigint, max: bigint) =>
  max === 0n ? 0 : Number((atMost(amount, max) * 1_000_000n) / max) / 10_000

const TRACK = 'relative h-1.5 rounded-full bg-sunken ring-1 ring-line ring-inset'
// A row with a colour of its own gives it as `--slider-fill`.
const RANGE = 'absolute h-full rounded-full bg-(--slider-fill,var(--series-1))'

const STEPS: Partial<Record<string, bigint>> = {
  ArrowRight: 1n,
  ArrowUp: 1n,
  ArrowLeft: -1n,
  ArrowDown: -1n,
  PageUp: 10n,
  PageDown: -10n,
}

function Slider({
  label,
  valueText,
  value,
  max,
  step,
  pointerStep,
  reach,
  mark,
  size = 'default',
  disabled = false,
  className,
  onValueChange,
  onDrag,
  onDragCancel,
  ref,
}: SliderProps) {
  const root = React.useRef<HTMLSpanElement>(null)
  const share = (amount: bigint) => shareOf(amount, max)
  const part = (slot: 'thumb' | 'range' | 'reach') =>
    root.current?.querySelector<HTMLElement>(`[data-slot=slider-${slot}]`) ?? null
  // What was rendered, kept while something else is painted over it.
  const rendered = React.useRef<{ travel: number; range: string; reach: string } | null>(null)
  const paint: SliderHandle['paint'] = (at) => {
    const [thumb, range, bar] = [part('thumb'), part('range'), part('reach')]
    if (root.current === null || thumb === null || range === null || bar === null) return
    if (at === null) {
      if (rendered.current === null) return
      thumb.style.translate = ''
      range.style.right = rendered.current.range
      bar.style.width = rendered.current.reach
      rendered.current = null
      return
    }
    rendered.current ??= {
      travel: root.current.offsetWidth - thumb.offsetWidth,
      range: range.style.right,
      reach: bar.style.width,
    }
    const by = ((share(at.value) - share(value)) / 100) * rendered.current.travel
    thumb.style.translate = `${by}px`
    range.style.right = `${100 - share(at.value)}%`
    bar.style.width = `${share(at.reach)}%`
  }
  React.useImperativeHandle(ref, () => ({ paint }))

  // On the thumb, before the primitive, which would also take Alt+← from the browser.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return event.stopPropagation()
    const steps = STEPS[event.key]
    let next: bigint
    if (event.key === 'Home') next = 0n
    else if (event.key === 'End') next = reach
    else if (steps !== undefined) next = atMost(value + steps * step, reach)
    else return
    event.preventDefault()
    if (next < 0n) next = 0n
    if (next !== value) onValueChange(next)
  }

  // The pointer that is down: the scale, read once, the thumb it was put on, and what it means.
  const hand = React.useRef<{
    pointer: number
    left: number
    width: number
    travel: number
    grid: bigint
    grip: { x: number; moved: boolean } | null
    at: { value: bigint; exact: bigint } | null
  } | null>(null)
  const point = (x: number) => {
    const { current } = hand
    if (current === null) return
    const { left, width, travel, grid, grip } = current
    if (grip !== null && !grip.moved && Math.abs(x - grip.x) < SLACK) return
    if (grip !== null) grip.moved = true
    // Past an end of the track the pointer means that end, wherever it holds the thumb, but
    // only on its way out: taken there by its touch area, a thumb can also be pulled inwards.
    const past = grip !== null && ((x <= left && x < grip.x) || (x >= left + width && x > grip.x))
    const along = (pixels: number) =>
      travel > 0 ? BigInt(Math.round((pixels / travel) * Number(max))) : 0n
    const held = grip !== null && !past
    const from = held ? value : 0n
    const by = along(held ? x - grip.x : x - left - (width - travel) / 2)
    const exact = from + by <= 0n ? 0n : atMost(from + by, reach)
    if (exact === current.at?.exact) return
    const whole = from + ((by + (by < 0n ? -grid : grid) / 2n) / grid) * grid
    // At an end the amount is that end to the minor unit, not the last whole step before it.
    const stepped = exact === 0n || exact === reach ? exact : atMost(whole < 0n ? 0n : whole, reach)
    current.at = { value: stepped, exact }
    paint({ value: exact, reach })
    onDrag?.(stepped, exact)
  }
  const take = (event: React.PointerEvent<HTMLElement>) => {
    const thumb = part('thumb')
    if (disabled || max === 0n || root.current === null || thumb === null) return
    root.current.setPointerCapture(event.pointerId)
    const { left, width } = root.current.getBoundingClientRect()
    const travel = width - thumb.offsetWidth
    hand.current = {
      pointer: event.pointerId,
      left,
      width,
      travel,
      grid: (travel > 0 && pointerStep?.(travel)) || step,
      grip: thumb.contains(event.target as Node) ? { x: event.clientX, moved: false } : null,
      at: null,
    }
    if (hand.current.grip === null) point(event.clientX)
  }
  const latestTake = React.useRef(take)
  React.useLayoutEffect(() => {
    latestTake.current = take
  })
  // `preventDefault` keeps the primitive out of it: it would render every position.
  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault()
    if (disabled || event.button > 0 || hand.current !== null) return
    // The field that loses the focus may change the value, the reach and the scale. They are
    // rendered here, and the press is counted by that render, not by the one it began in.
    flushSync(() => part('thumb')?.focus({ preventScroll: true }))
    latestTake.current(event)
  }
  const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    event.preventDefault()
    if (hand.current !== null && event.pointerId === hand.current.pointer) point(event.clientX)
  }
  const onPointerEnd = (event: React.PointerEvent<HTMLElement>, made: boolean) => {
    event.preventDefault()
    if (hand.current === null || event.pointerId !== hand.current.pointer) return
    const { at } = hand.current
    hand.current = null
    if (at === null) return
    paint(null)
    if (made && at.value !== value) onValueChange(at.value)
    else onDragCancel?.()
  }

  return (
    <SliderPrimitive.Root
      ref={root}
      data-slot="slider"
      data-size={size}
      value={[Number(value)]}
      min={0}
      max={max === 0n ? 1 : Number(max)}
      step={1}
      disabled={disabled || max === 0n}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => onPointerEnd(event, true)}
      onPointerCancel={(event) => onPointerEnd(event, false)}
      onLostPointerCapture={(event) => onPointerEnd(event, true)}
      className={cn(
        'group/slider relative flex contain-layout h-7 w-full min-w-0 cursor-pointer touch-none items-center select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=lg]:h-9',
        className,
      )}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className={cn(
          TRACK,
          'mx-[9px] grow group-data-[size=lg]/slider:mx-3 group-data-[size=lg]/slider:h-2.5',
        )}
      >
        {/* Under the range, which covers its first part. */}
        <span
          data-slot="slider-reach"
          className="absolute inset-y-0 left-0 rounded-full bg-(--slider-fill,var(--series-1)) opacity-35"
          style={{ width: `${share(reach)}%` }}
        />
        <SliderPrimitive.Range data-slot="slider-range" className={RANGE} />
        {mark !== undefined && (
          <span
            data-slot="slider-mark"
            title={mark.title}
            className="absolute -inset-y-[5px] -ml-px w-0.5 bg-ink-2"
            style={{ left: `${share(mark.value)}%` }}
          />
        )}
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        aria-label={label}
        aria-valuetext={valueText}
        onKeyDown={onKeyDown}
        className="block size-[18px] shrink-0 rounded-full border-2 border-brand bg-panel ring-ring/50 transition-[color,box-shadow] outline-none select-none after:absolute after:-inset-2 hover:ring-3 focus-visible:ring-3 active:ring-3 group-data-[size=lg]/slider:size-6"
      />
    </SliderPrimitive.Root>
  )
}

/**
 * The slider for a reader who may not set it: the same track on the same scale, without
 * a thumb. It is hidden from assistive technology, so the amount must stand beside it as text.
 */
function SliderReadout({ value, max }: Pick<SliderProps, 'value' | 'max'>) {
  return (
    <div aria-hidden data-slot="slider-readout" className={TRACK}>
      <span
        data-slot="slider-range"
        className={cn(RANGE, 'left-0')}
        style={{ width: `${shareOf(value, max)}%` }}
      />
    </div>
  )
}

/**
 * The exact field beside a slider. What is typed is handed over on Enter or on leaving
 * the field. If it is not taken, the owner of the value keeps the text and passes it back as
 * `refused`: the field shows it as an error until the owner drops it (EARS-1009). The field
 * itself remembers only what is being typed now, so a refusal has one home.
 */
function SliderInput({
  label,
  value,
  refused,
  suffix,
  inputRef,
  onCommit,
  onGiveUp,
  describedBy,
  disabled,
  className,
}: {
  label: string
  /** The value as shown while nobody is typing. */
  value: string
  /** The text that was not taken, as it was typed. */
  refused?: string
  suffix?: string
  inputRef?: React.Ref<HTMLInputElement>
  onCommit: (typed: string) => void
  /** The refused text of this row is being corrected or given up: drop it. */
  onGiveUp?: () => void
  /** The id of the refusal shown for this row. */
  describedBy?: string
  disabled?: boolean
  className?: string
}) {
  const [typed, setTyped] = React.useState<string | null>(null)
  const text = typed ?? refused
  const commit = () => {
    if (text === undefined) return
    setTyped(null)
    onCommit(text)
  }
  return (
    <InputGroup className={className}>
      <InputGroupInput
        ref={inputRef}
        aria-label={label}
        aria-invalid={(typed === null && refused !== undefined) || undefined}
        aria-describedby={describedBy}
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        className="text-right tabular-nums"
        value={text ?? value}
        onChange={(event) => {
          setTyped(event.target.value)
          onGiveUp?.()
        }}
        onBlur={() => {
          if (typed !== null) commit()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          } else if (event.key === 'Escape' && text !== undefined) {
            event.stopPropagation()
            setTyped(null)
            onGiveUp?.()
          }
        }}
      />
      {suffix !== undefined && (
        <InputGroupAddon align="inline-end">
          <InputGroupText className="text-ink-2">{suffix}</InputGroupText>
        </InputGroupAddon>
      )}
    </InputGroup>
  )
}

export { Slider, SliderInput, SliderReadout }
