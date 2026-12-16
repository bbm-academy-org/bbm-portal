'use client'

import React from 'react'

import { moveMoney, shortageText, undoLastMove, type Place } from '@/lib/finance/approval/moves'
import { Button } from '@/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from '@/ui/input-group'
import { Label } from '@/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/ui/utils'

import { amountAt, parseAmount } from '../board-view'

import { useBoard } from './board-context'

const placeKey = (place: Place) => String(place)

/** A select of the places money can be in, each with what it holds. */
export function PlaceSelect({
  id,
  value,
  places,
  onChange,
  className,
}: {
  id: string
  value: Place
  places: Place[]
  onChange: (place: Place) => void
  className?: string
}) {
  const { state, money, nameOf } = useBoard()
  return (
    <Select
      value={placeKey(value)}
      onValueChange={(key) => {
        const place = places.find((candidate) => placeKey(candidate) === key)
        if (place !== undefined) onChange(place)
      }}
    >
      <SelectTrigger id={id} className={cn('w-full min-w-0', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        {places.map((place) => (
          <SelectItem key={placeKey(place)} value={placeKey(place)}>
            {nameOf(place)} · {money.text(amountAt(state.board, place))}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** «Переместить / Откуда / Куда»: any move without dragging, and the last one undone. */
export function MoveForm() {
  const { state, send, money, nameOf } = useBoard()
  const { board } = state
  const [typed, setTyped] = React.useState('')
  const [from, setFrom] = React.useState<Place>('undistributed')
  const [to, setTo] = React.useState<Place | null>(null)
  const [undoRefusal, setUndoRefusal] = React.useState<string | null>(null)
  const field = React.useRef<HTMLInputElement>(null)

  const all: Place[] = ['undistributed', ...board.lines.map(({ id }) => id)]
  const source = all.includes(from) ? from : 'undistributed'
  const others = all.filter((place) => place !== source)
  const usual = others[source === 'undistributed' ? 0 : 1] ?? others[0]
  const destination = to !== null && others.includes(to) ? to : usual
  if (destination === undefined) return null

  const held = amountAt(board, source)
  const amount = parseAmount(typed, money.precision)
  const result =
    amount === null || amount === 0n
      ? null
      : moveMoney(board, { from: source, to: destination, amount })
  const words = { name: nameOf, money: money.text }
  const shortage = result !== null && !result.ok ? shortageText(result.shortage, words) : null

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setUndoRefusal(null)
    if (!result?.ok || amount === null) return
    send({ type: 'move', move: { from: source, to: destination, amount } })
    setTyped('')
    field.current?.focus()
  }
  const undo = () => {
    const back = undoLastMove(board)
    if (back === null) return
    if (back.ok) {
      send({ type: 'undo' })
      setUndoRefusal(null)
    } else {
      setUndoRefusal(shortageText(back.shortage, words).message)
    }
    field.current?.focus()
  }

  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3.5">
      <form
        onSubmit={submit}
        aria-label="Переместить деньги"
        className="grid items-end gap-x-3 gap-y-2 md:grid-cols-[190px_minmax(0,1fr)_minmax(0,1fr)_auto] min-[106.25rem]:grid-cols-[230px_minmax(0,300px)_minmax(0,300px)_auto_minmax(0,1fr)] max-md:[&_[data-slot=button]:not([data-size=xs])]:h-11 max-md:[&_[data-slot=input-group]]:h-11 max-md:[&_[data-slot=select-trigger]]:h-11! md:[&_[data-slot=input-group]]:h-9 md:[&_[data-slot=select-trigger]]:h-9!"
      >
        <div className="flex min-w-0 flex-col gap-[5px]">
          <Label htmlFor="move-amount" className="text-12 font-normal text-ink-2">
            Переместить
          </Label>
          <InputGroup>
            <InputGroupInput
              ref={field}
              id="move-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              aria-invalid={
                shortage !== null || (typed.trim() !== '' && amount === null) || undefined
              }
              aria-describedby="move-says"
              className="font-medium tabular-nums"
            />
            <InputGroupAddon align="inline-end">
              <InputGroupText className="text-ink-2">{money.symbol}</InputGroupText>
              {/* Not a disabled button: the kit greys the whole field for one. */}
              {held > 0n && (
                <InputGroupButton
                  className="text-brand"
                  onClick={() => setTyped(money.field(held))}
                >
                  всё
                </InputGroupButton>
              )}
            </InputGroupAddon>
          </InputGroup>
        </div>
        <div className="flex min-w-0 flex-col gap-[5px]">
          <Label htmlFor="move-from" className="text-12 font-normal text-ink-2">
            Откуда
          </Label>
          <PlaceSelect id="move-from" value={source} places={all} onChange={setFrom} />
        </div>
        <div className="flex min-w-0 flex-col gap-[5px]">
          <Label htmlFor="move-to" className="text-12 font-normal text-ink-2">
            Куда
          </Label>
          <PlaceSelect id="move-to" value={destination} places={others} onChange={setTo} />
        </div>
        <Button type="submit" disabled={!result?.ok} className="h-9 px-4">
          Переместить
        </Button>
        <div
          id="move-says"
          role="status"
          className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-1 text-13 text-ink-2 tabular-nums md:max-[106.24rem]:col-span-full min-[106.25rem]:min-h-9 min-[106.25rem]:pl-2"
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
          ) : typed.trim() !== '' && amount === null ? (
            <span className="text-neg">Введите сумму числом, например 20 000.</span>
          ) : (
            <span className="text-ink-3">
              {held === 0n
                ? `«${nameOf(source)}»: пусто, выберите другой источник.`
                : 'Введите сумму, и здесь будет видно, что станет с обеими сторонами.'}
            </span>
          )}
        </div>
      </form>
      {board.lastMove !== null && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-13 text-ink-1">
          <span role="status">
            Последнее перемещение: {money.text(board.lastMove.amount)} из «
            {nameOf(board.lastMove.from)}» в «{nameOf(board.lastMove.to)}»
          </span>
          <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={undo}>
            Отменить
          </Button>
          {undoRefusal !== null && (
            <span role="alert" className="text-neg">
              Отменить нельзя. {undoRefusal}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
