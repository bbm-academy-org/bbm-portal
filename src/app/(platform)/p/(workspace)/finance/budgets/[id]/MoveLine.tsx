'use client'

import React from 'react'

import {
  shortageText,
  undoLastMove,
  type DraftBoard,
  type MoveSide,
} from '@/lib/finance/approval/moves'
import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

import { useBoard } from './board-context'

/**
 * The last move, whichever control made it: both sides before and after (EARS-1007), and
 * its undo. It stands under the ribbon and, once there is a move, stays at the edge of the
 * window; before that it covers nothing below the fold. It has its place before the first move too, and one line for each side, so a
 * move never pushes the rows from under the pointer.
 */
export function MoveLine() {
  const { state, send, money, nameOf } = useBoard()
  const { board, still, undone } = state
  const { lastMove } = board
  const [refusal, setRefusal] = React.useState<{ board: DraftBoard; message: string } | null>(null)
  const refused = refusal?.board === board ? refusal.message : null

  const undo = () => {
    const back = undoLastMove(board)
    if (back === null) return
    if (back.ok) return send({ type: 'undo' })
    const { message } = shortageText(back.shortage, { name: nameOf, money: money.text })
    setRefusal({ board, message })
  }

  // Heard once, when the move has settled: a drag in progress says nothing.
  let heard = ''
  if (still === null && lastMove !== null) {
    const said = ({ place, before, after }: MoveSide) =>
      `${nameOf(place)}: было ${money.text(before)}, стало ${money.text(after)}.`
    const { from, to } = lastMove.sides
    heard = `Перемещено ${money.text(lastMove.amount)}. ${said(from)} ${said(to)}`
  } else if (undone) heard = 'Перемещение отменено.'

  return (
    <div
      role="group"
      aria-label="Последнее перемещение"
      className={cn(
        lastMove !== null && 'bottom-2',
        'sticky top-14 z-5 grid min-h-[78px] grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 rounded-lg border border-line bg-panel px-3.5 py-2 text-13 text-ink-1 tabular-nums shadow-sm md:top-2 md:gap-x-5 md:px-5 lg:min-h-12 lg:grid-cols-[17rem_minmax(0,24rem)_minmax(0,24rem)_auto] lg:justify-start',
      )}
    >
      <p role="status" className="sr-only">
        {heard}
      </p>
      <span aria-hidden className="truncate text-ink-2 max-lg:col-start-1">
        Последнее перемещение
        {lastMove !== null && (
          <>
            : <span className="font-medium text-ink-1">{money.text(lastMove.amount)}</span>
          </>
        )}
      </span>
      {refused !== null ? (
        <span role="alert" className="text-neg max-lg:col-start-1 lg:col-span-2">
          Отменить нельзя. {refused}
        </span>
      ) : lastMove === null ? (
        <span aria-hidden className="text-ink-3 max-lg:col-start-1 max-lg:text-12 lg:col-span-2">
          {undone ? 'Отменено' : 'Здесь будет видно, сколько было и сколько стало у обеих сторон'}
        </span>
      ) : (
        [lastMove.sides.from, lastMove.sides.to].map(({ place, before, after }, index) => (
          <span key={index} aria-hidden className="flex min-w-0 max-lg:col-start-1 max-md:text-12">
            <span className="truncate" title={nameOf(place)}>
              {nameOf(place)}
            </span>
            <span className="shrink-0 whitespace-pre">
              : {money.field(before)} → <span className="font-medium">{money.text(after)}</span>
            </span>
          </span>
        ))
      )}
      {/* Not `disabled`: the focus of the keyboard stays on it after the undo. */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-disabled={lastMove === null || undefined}
        className="aria-disabled:cursor-default aria-disabled:opacity-50 max-lg:col-start-2 max-lg:row-span-3 max-lg:row-start-1 max-md:h-11"
        onClick={undo}
      >
        Отменить
      </Button>
    </div>
  )
}
