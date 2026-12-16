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
 *    along the whole root, so a press on a thumb standing at an end would move it.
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

const atMost = (value: bigint, limit: bigint) => (value < limit ? value : limit)

/** How much of the scale an amount takes, in percent. */
const shareOf = (amount: bigint, max: bigint) =>
  max === 0n ? 0 : Number((atMost(amount, max) * 1_000_000n) / max) / 10_000

const TRACK = 'relative h-1.5 rounded-full bg-sunken ring-1 ring-line ring-inset'
const RANGE = 'absolute h-full rounded-full bg-series-1'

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
  const onPointer = ([position]: number[]) => {
    const width = root.current?.offsetWidth ?? 0
    const thumb = root.current?.querySelector<HTMLElement>('[data-slot=slider-thumb]')?.offsetWidth
    const travel = width - (thumb ?? 0)
    const end = Number(max)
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
          className="absolute inset-y-0 rounded-r-full bg-brand-soft"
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
 * the field; `onCommit` answers whether it was taken. If it was not, the text stays as it
 * was typed until it is corrected or Escape brings the value back (EARS-1009),
 * or until the value changes by another way, as when the offered rest is taken.
 */
function SliderInput({
  label,
  value,
  suffix,
  onCommit,
  onTyping,
  describedBy,
  disabled,
  className,
}: {
  label: string
  /** The value as shown while nobody is typing. */
  value: string
  suffix?: string
  onCommit: (typed: string) => boolean
  /** The text is being corrected or given up: what was said about it no longer holds. */
  onTyping?: () => void
  /** The id of the refusal shown for this row. */
  describedBy?: string
  disabled?: boolean
  className?: string
}) {
  const [typed, setTyped] = React.useState<string | null>(null)
  const [refused, setRefused] = React.useState(false)
  const [shown, setShown] = React.useState(value)
  const reset = () => {
    setTyped(null)
    setRefused(false)
  }
  if (shown !== value) {
    setShown(value)
    if (refused) reset()
  }
  const commit = () => {
    if (typed === null) return
    if (onCommit(typed)) reset()
    else setRefused(true)
  }
  return (
    <InputGroup className={className}>
      <InputGroupInput
        aria-label={label}
        aria-invalid={refused || undefined}
        aria-describedby={describedBy}
        inputMode="decimal"
        autoComplete="off"
        disabled={disabled}
        className="text-right tabular-nums"
        value={typed ?? value}
        onChange={(event) => {
          setTyped(event.target.value)
          setRefused(false)
          onTyping?.()
        }}
        onBlur={() => {
          if (!refused) commit()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          } else if (event.key === 'Escape' && typed !== null) {
            event.stopPropagation()
            reset()
            onTyping?.()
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
