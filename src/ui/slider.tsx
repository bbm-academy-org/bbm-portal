'use client'

import * as React from 'react'
import { Slider as SliderPrimitive } from 'radix-ui'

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
 *  - the pointer is counted along the track the thumb travels: the primitive counts it
 *    along the whole root, so a press on a thumb standing at an end would move it;
 *  - a thumb goes by as much as the pointer that holds it, and only once that has really
 *    moved: a finger put on it off its centre changes no amount.
 */
type SliderProps = {
  /** What is being set, for a screen reader. */
  label: string
  /** The value in words: the amount and the share. */
  valueText: string
  value: bigint
  /** The end of the scale. */
  max: bigint
  step: bigint
  /** The largest value that can be set now. */
  reach: bigint
  mark?: { value: bigint; title: string }
  size?: 'default' | 'lg'
  disabled?: boolean
  className?: string
  /** Each new value, while dragging too; pass it back as `value`. */
  onValueChange: (value: bigint) => void
  /** The end of one change: a key, a click or a whole drag. */
  onValueCommit?: (value: bigint) => void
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
  reach,
  mark,
  size = 'default',
  disabled = false,
  className,
  onValueChange,
  onValueCommit,
}: SliderProps) {
  const latest = React.useRef(value)
  const root = React.useRef<HTMLSpanElement>(null)
  const grip = React.useRef<{ x: number; now: number; from: bigint; moved: boolean } | null>(null)
  React.useEffect(() => {
    latest.current = value
  }, [value])

  const change = (next: bigint): boolean => {
    if (next === latest.current) return false
    latest.current = next
    onValueChange(next)
    return true
  }
  // On the thumb, before the primitive, which would also take Alt+← from the browser.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return event.stopPropagation()
    const steps = STEPS[event.key]
    let next: bigint
    if (event.key === 'Home') next = 0n
    else if (event.key === 'End') next = reach
    else if (steps !== undefined) next = atMost(latest.current + steps * step, reach)
    else return
    event.preventDefault()
    if (next < 0n) next = 0n
    if (change(next)) onValueCommit?.(next)
  }
  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    const onThumb = (event.target as Element).closest('[data-slot=slider-thumb]') !== null
    const x = event.clientX
    grip.current = onThumb ? { x, now: x, from: latest.current, moved: false } : null
  }
  const onPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    if (grip.current !== null) grip.current.now = event.clientX
  }
  const onPointer = ([position]: number[]) => {
    const width = root.current?.offsetWidth ?? 0
    const thumb = root.current?.querySelector<HTMLElement>('[data-slot=slider-thumb]')?.offsetWidth
    const travel = width - (thumb ?? 0)
    const end = Number(max)
    const held = grip.current
    // Asked of the pointer itself: the primitive's position stops at the ends of the root,
    // and the touch area of a thumb standing there goes past them.
    if (held !== null) {
      if (!held.moved && Math.abs(held.now - held.x) < SLACK) return
      held.moved = true
    }
    // Past an end of the track the pointer means that end, wherever it holds the thumb, but
    // only on its way out: taken there by its touch area, a thumb can also be pulled inwards.
    const past =
      held !== null &&
      ((position <= 0 && held.now < held.x) || (position >= end && held.now > held.x))
    if (held !== null && travel > 0 && !past) {
      const steps = BigInt(Math.round((((held.now - held.x) / travel) * end) / Number(step)))
      const next = atMost(held.from + steps * step, reach)
      change(next < 0n ? 0n : next)
      return
    }
    const along = travel > 0 ? (position * width - (end * (thumb ?? 0)) / 2) / travel : position
    const pointed = BigInt(Math.round(Math.min(Math.max(along, 0), end)))
    change(pointed >= reach ? reach : atMost(((pointed + step / 2n) / step) * step, reach))
  }
  const share = (amount: bigint) => shareOf(amount, max)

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
      onPointerDownCapture={onPointerDown}
      onPointerMoveCapture={onPointerMove}
      onValueChange={onPointer}
      onValueCommit={() => onValueCommit?.(latest.current)}
      className={cn(
        'group/slider relative flex h-7 w-full min-w-0 cursor-pointer touch-none items-center select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 data-[size=lg]:h-9',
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
        <span
          data-slot="slider-reach"
          className="absolute inset-y-0 rounded-r-full bg-(--slider-fill,var(--series-1)) opacity-40"
          style={{ left: `${share(value)}%`, width: `${share(reach) - share(value)}%` }}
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
