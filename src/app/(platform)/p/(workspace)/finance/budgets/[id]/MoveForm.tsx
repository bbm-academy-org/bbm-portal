'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { moveMoney, shortageText, type Place } from '@/lib/finance/approval/moves'
import { Button } from '@/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel } from '@/ui/form'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from '@/ui/input-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/ui/utils'

import { amountAt, parseAmount } from '../board-view'

import { LiveText, useBoard, useBoardState } from './board-context'

const placeKey = (place: Place) => String(place)

/** The name gives way, the amount never: in the trigger and in the list on a phone. */
function PlaceText({ place }: { place: Place }) {
  const { money, nameOf } = useBoard()
  return (
    <span className="flex min-w-0" title={nameOf(place)}>
      <span className="truncate">{nameOf(place)}</span>
      <LiveText
        className="shrink-0 whitespace-pre tabular-nums"
        read={({ state }) => ` · ${money.text(amountAt(state.board, place))}`}
      />
    </span>
  )
}

/** A select of the places money can be in, each with what it holds. */
export function PlaceSelect({
  id,
  value,
  places,
  onChange,
  className,
  ...control
}: {
  /** These three are given by the `FormControl` around it, where there is one. */
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: React.AriaAttributes['aria-invalid']
  value: Place
  places: Place[]
  onChange: (place: Place) => void
  className?: string
}) {
  return (
    <Select
      value={placeKey(value)}
      onValueChange={(key) => {
        const place = places.find((candidate) => placeKey(candidate) === key)
        if (place !== undefined) onChange(place)
      }}
    >
      <SelectTrigger
        id={id}
        {...control}
        className={cn(
          'w-full min-w-0 *:data-[slot=select-value]:flex! *:data-[slot=select-value]:min-w-0',
          className,
        )}
      >
        <SelectValue>
          <PlaceText place={value} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" className="max-w-[calc(100vw-1.5rem)]">
        {places.map((place) => (
          <SelectItem
            key={placeKey(place)}
            value={placeKey(place)}
            className="*:[span]:last:min-w-0"
          >
            <PlaceText place={place} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const ITEM = 'flex min-w-0 flex-col gap-[5px]'
/**
 * One line where both places have the room for a name and its amount, the places side by side
 * under the amount where only they have it, one under another in anything narrower.
 */
const FORM = cn(
  'grid items-end gap-x-3 gap-y-2',
  '@min-[36rem]/move:@max-[56rem]/move:grid-cols-2',
  '@min-[56rem]/move:max-[106.24rem]:grid-cols-[190px_minmax(0,1fr)_minmax(0,1fr)_auto] min-[106.25rem]:grid-cols-[230px_minmax(0,300px)_minmax(0,300px)_auto_minmax(0,1fr)]',
  '@max-[56rem]/move:[&_[data-slot=button]:not([data-size=xs])]:h-11 @max-[56rem]/move:[&_[data-slot=input-group]]:h-11 @max-[56rem]/move:[&_[role=combobox]]:h-11!',
  '@min-[56rem]/move:[&_[data-slot=input-group]]:h-9 @min-[56rem]/move:[&_[role=combobox]]:h-9!',
)
const LABEL = 'text-12 font-normal text-ink-2 data-[error=true]:text-ink-2'

const schemaOf = (precision: number) =>
  z.object({
    amount: z
      .string()
      .refine((typed) => typed.trim() === '' || parseAmount(typed, precision) !== null, {
        error: 'Введите сумму числом, например 20 000.',
      }),
    from: z.custom<Place>(),
    to: z.custom<Place | null>(),
  })
type Values = z.infer<ReturnType<typeof schemaOf>>

/**
 * «Переместить / Откуда / Куда»: any move without dragging. `onRefused` hears whether the
 * amount in it is one that cannot be moved.
 */
export const MoveForm = React.memo(function MoveForm({
  onRefused,
}: {
  onRefused: (refused: boolean) => void
}) {
  const { store, send, lines, money, nameOf } = useBoard()
  const schema = React.useMemo(() => schemaOf(money.precision), [money.precision])
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { amount: '', from: 'undistributed', to: null },
  })
  const { amount: typed, from, to } = useWatch({ control: form.control }) as Values
  const unreadable = form.formState.errors.amount?.message
  const setTyped = (text: string) => form.setValue('amount', text, { shouldValidate: true })

  const all: Place[] = ['undistributed', ...lines]
  const source = all.includes(from) ? from : 'undistributed'
  const others = all.filter((place) => place !== source)
  const usual = others[source === 'undistributed' ? 0 : 1] ?? others[0]
  const destination = to !== null && others.includes(to) ? to : usual
  const amount = parseAmount(typed, money.precision)
  // Without an amount in it the form shows nothing that a move changes.
  const board = useBoardState((state) => (amount === null || amount === 0n ? null : state.board))
  const empty = useBoardState((state) => amountAt(state.board, source) === 0n)
  const result =
    board === null || amount === null || destination === undefined
      ? null
      : moveMoney(board, { from: source, to: destination, amount })
  const refused =
    destination !== undefined && (unreadable !== undefined || (result !== null && !result.ok))
  React.useEffect(() => {
    if (!refused) return
    onRefused(true)
    return () => onRefused(false)
  }, [refused, onRefused])
  if (destination === undefined) return null

  const words = { name: nameOf, money: money.text }
  const shortage = result !== null && !result.ok ? shortageText(result.shortage, words) : null

  const submit = () => {
    if (!result?.ok || amount === null) return
    send({ type: 'move', move: { from: source, to: destination, amount } })
    setTyped('')
    form.setFocus('amount')
  }

  return (
    <div className="@container/move border-t border-line pt-3.5">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(submit)} aria-label="Переместить деньги" className={FORM}>
          <FormField
            control={form.control}
            name="amount"
            render={({ field }) => (
              <FormItem className={ITEM}>
                <FormLabel className={LABEL}>Переместить</FormLabel>
                <InputGroup>
                  <FormControl>
                    <InputGroupInput
                      {...field}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0"
                      aria-invalid={shortage !== null || unreadable !== undefined || undefined}
                      aria-describedby="move-says"
                      className="font-medium tabular-nums"
                    />
                  </FormControl>
                  <InputGroupAddon align="inline-end">
                    <InputGroupText className="text-ink-2">{money.symbol}</InputGroupText>
                    {/* Not a disabled button: the kit greys the whole field for one. */}
                    {!empty && (
                      <InputGroupButton
                        className="text-brand"
                        onClick={() => setTyped(money.field(amountAt(store.get().board, source)))}
                      >
                        всё
                      </InputGroupButton>
                    )}
                  </InputGroupAddon>
                </InputGroup>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="from"
            render={({ field }) => (
              <FormItem className={cn(ITEM, '@min-[36rem]/move:@max-[56rem]/move:col-start-1')}>
                <FormLabel className={LABEL}>Откуда</FormLabel>
                <FormControl>
                  <PlaceSelect value={source} places={all} onChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="to"
            render={({ field }) => (
              <FormItem className={ITEM}>
                <FormLabel className={LABEL}>Куда</FormLabel>
                <FormControl>
                  <PlaceSelect value={destination} places={others} onChange={field.onChange} />
                </FormControl>
              </FormItem>
            )}
          />
          <Button
            type="submit"
            disabled={!result?.ok}
            className="h-9 px-4 @min-[36rem]/move:@max-[56rem]/move:col-start-1 @min-[36rem]/move:@max-[56rem]/move:justify-self-start"
          >
            Переместить
          </Button>
          <div
            id="move-says"
            role="status"
            className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-13 text-ink-2 tabular-nums max-[106.24rem]:col-span-full min-[106.25rem]:min-h-9 min-[106.25rem]:pl-2"
          >
            {shortage !== null && result !== null && !result.ok ? (
              <>
                <span className="text-neg">{shortage.message}</span>
                {shortage.offer !== null && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setTyped(money.field(result.shortage.available))}
                  >
                    {shortage.offer}
                  </Button>
                )}
              </>
            ) : result?.ok ? (
              <span>
                {[result.sides.from, result.sides.to]
                  .map(
                    (side) =>
                      `${nameOf(side.place)}: ${money.field(side.before)} → ${money.text(side.after)}`,
                  )
                  .join('; ')}
              </span>
            ) : unreadable !== undefined ? (
              <span className="text-neg">{unreadable}</span>
            ) : (
              <span className="text-ink-3">
                {empty
                  ? `«${nameOf(source)}»: пусто, выберите другой источник.`
                  : 'Введите сумму, и здесь будет видно, что станет с обеими сторонами.'}
              </span>
            )}
          </div>
        </form>
      </Form>
    </div>
  )
})
