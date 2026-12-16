'use client'

import React from 'react'

import { amountAt, shortageText, undoLastMove, type MoveSide } from '@/lib/finance/approval/moves'
import { Button } from '@/ui/button'

import { useBoard, useBoardState } from './board-context'

/**
 * The last move, whichever control made it: both sides before and after (EARS-1007), and
 * its undo. It belongs to the toolbar of the table. Where the toolbar has no room for it, it
 * is a line above the rows and stays in sight along them. Its height is the same before and
 * after a move, so a drag never pushes the rows from under the pointer.
 */
export function MoveLine() {
  const { send, money, nameOf } = useBoard()
  const board = useBoardState((state) => state.board)
  const still = useBoardState((state) => state.still)
  const undone = useBoardState((state) => state.undone)
  const { lastMove } = board
  // A new total or a removed line changes «Не распределено» with no move: the amounts of the
  // move are history then, and only what its undo would do is still true.
  const outdated =
    lastMove !== null &&
    [lastMove.sides.from, lastMove.sides.to].some(
      ({ place, after }) => amountAt(board, place) !== after,
    )
  // The side that received the money may hold less of it by now.
  const back = undoLastMove(board)
  const lost =
    back === null || back.ok
      ? null
      : shortageText(back.shortage, { name: nameOf, money: money.text }).message

  // Heard once, when the move has settled: a drag in progress says nothing.
  let heard = ''
  if (still === null && lastMove !== null && !outdated) {
    const said = ({ place, before, after }: MoveSide) =>
      `${nameOf(place)}: было ${money.text(before)}, стало ${money.text(after)}.`
    const { from, to } = lastMove.sides
    heard = `Перемещено ${money.text(lastMove.amount)}. ${said(from)} ${said(to)}`
  } else if (undone) heard = 'Перемещение отменено.'

  const lostId = React.useId()
  return (
    <div
      role="group"
      aria-label="Последнее перемещение"
      className="sticky top-12 z-5 flex min-h-[68px] items-center gap-x-4 border-b border-line bg-panel px-4 py-1.5 text-12 text-ink-1 tabular-nums md:top-0 md:min-h-14 md:text-13 min-[150rem]:static min-[150rem]:col-span-1! min-[150rem]:col-start-2! min-[150rem]:row-start-1 min-[150rem]:min-h-0 min-[150rem]:border-b-0 min-[150rem]:pt-3 min-[150rem]:pb-2"
    >
      <p role="status" className="sr-only">
        {heard}
      </p>
      {lastMove === null ? (
        <p aria-hidden={undone || undefined} className="min-w-0 text-ink-2">
          {undone
            ? 'Перемещение отменено'
            : 'Двигайте ползунок, вводите сумму или процент: здесь будет видно, сколько было и сколько стало'}
        </p>
      ) : lost !== null ? (
        <p id={lostId} className="min-w-0">
          Вернуть {money.text(lastMove.amount)} в «{nameOf(lastMove.from)}» уже нельзя. {lost}
        </p>
      ) : outdated ? (
        <p className="min-w-0">
          Можно вернуть <span className="font-medium">{money.text(lastMove.amount)}</span>: из «
          {nameOf(lastMove.to)}» в «{nameOf(lastMove.from)}»
        </p>
      ) : (
        <div
          aria-hidden
          className="flex min-w-0 flex-col gap-x-4 min-[150rem]:flex-row min-[150rem]:items-baseline"
        >
          <span className="shrink-0 truncate text-ink-2">
            Последнее перемещение:{' '}
            <span className="font-medium text-ink-1">{money.text(lastMove.amount)}</span>
          </span>
          <div className="flex min-w-0 flex-col gap-x-4 md:flex-row">
            {[lastMove.sides.from, lastMove.sides.to].map(({ place, before, after }, index) => (
              <span key={index} className="flex min-w-0">
                <span className="truncate" title={nameOf(place)}>
                  {nameOf(place)}
                </span>
                <span className="shrink-0 whitespace-pre">
                  : {money.field(before)} → <span className="font-medium">{money.text(after)}</span>
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
      {/* Not `disabled`: the focus of the keyboard stays on it after the undo. */}
      {(lastMove !== null || undone) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-disabled={!back?.ok || undefined}
          aria-describedby={lost === null ? undefined : lostId}
          className="shrink-0 aria-disabled:cursor-default aria-disabled:opacity-50 max-md:h-11"
          onClick={() => {
            if (back?.ok) send({ type: 'undo' })
          }}
        >
          Отменить
        </Button>
      )}
    </div>
  )
}
