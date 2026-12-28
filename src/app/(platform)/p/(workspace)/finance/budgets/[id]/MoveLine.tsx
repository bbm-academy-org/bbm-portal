'use client'

import React from 'react'

import {
  amountAt,
  shortageText,
  undoLastMove,
  type DraftBoard,
  type MoveSide,
} from '@/lib/finance/approval/moves'
import { Button } from '@/ui/button'

import { LiveText, useBoard, useBoardState, useLive, type Live } from './board-context'

/** One side of the last move: its place, how much there was and how much there is. */
export function MoveSideText({
  side,
  onlyInHand = false,
}: {
  side: 'from' | 'to'
  onlyInHand?: boolean
}) {
  const { money, nameOf } = useBoard()
  const text = (say: (side: MoveSide) => string) => (live: Live) => {
    const { board } = live.state
    const shown = board.lastMove !== null && !isOutdated(board) && (live.inHand || !onlyInHand)
    return shown ? say(board.lastMove!.sides[side]) : ''
  }
  return (
    <span className="flex min-w-0">
      <LiveText className="truncate" read={text(({ place }) => nameOf(place))} />
      <LiveText
        className="shrink-0 whitespace-pre"
        read={text(({ before }) => `: ${money.field(before)} → `)}
      />
      <LiveText
        className="shrink-0 font-medium whitespace-pre"
        read={text(({ after }) => money.text(after))}
      />
    </span>
  )
}

/**
 * A new total or a removed line changes «Не распределено» with no move: the amounts of the
 * move are history then, and only what its undo would do is still true.
 */
function isOutdated(board: DraftBoard): boolean {
  return (
    board.lastMove !== null &&
    [board.lastMove.sides.from, board.lastMove.sides.to].some(
      ({ place, after }) => amountAt(board, place) !== after,
    )
  )
}

/** Whether both sides are still true and the undo can still be made: then they are shown. */
const isShown = (board: DraftBoard) =>
  board.lastMove !== null && !isOutdated(board) && undoLastMove(board)?.ok === true

/**
 * The last move, whichever control made it: both sides before and after (EARS-1007), and
 * its undo. It belongs to the toolbar of the table. Where the toolbar has no room for it, it
 * is a line above the rows and stays in sight along them. Its height is the same before and
 * after a move, so a drag never pushes the rows from under the pointer.
 */
export function MoveLine() {
  const { send, money, nameOf } = useBoard()
  const board = useBoardState((state) => state.board)
  const undone = useBoardState((state) => state.undone)
  const { lastMove } = board
  const other = React.useRef<HTMLDivElement>(null)
  const sides = React.useRef<HTMLDivElement>(null)
  const shown = useLive(
    ({ state }) => isShown(state.board),
    (next) => {
      other.current?.toggleAttribute('hidden', next)
      sides.current?.toggleAttribute('hidden', !next)
    },
  )
  // The side that received the money may hold less of it by now.
  const back = undoLastMove(board)
  const lost =
    back === null || back.ok
      ? null
      : shortageText(back.shortage, { name: nameOf, money: money.text }).message

  // Heard once, when the move is made: a drag in progress says nothing.
  let heard = ''
  if (lastMove !== null && !isOutdated(board)) {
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
      className="sticky top-12 z-5 flex min-h-[68px] items-center gap-x-4 border-b border-line bg-panel px-4 py-1.5 text-12 text-ink-1 tabular-nums md:top-0 @min-[46rem]/articles:max-[149.99rem]:min-h-14 @min-[46rem]/articles:text-13 min-[150rem]:static min-[150rem]:col-span-1! min-[150rem]:col-start-2! min-[150rem]:row-start-1 min-[150rem]:min-h-0 min-[150rem]:border-b-0 min-[150rem]:pt-3 min-[150rem]:pb-2"
    >
      <p role="status" className="sr-only">
        {heard}
      </p>
      <div ref={other} hidden={shown} className="min-w-0">
        {lastMove === null ? (
          <p aria-hidden={undone || undefined} className="text-ink-2">
            {undone
              ? 'Перемещение отменено'
              : 'Двигайте ползунок, вводите сумму или процент: здесь будет видно, сколько было и сколько стало'}
          </p>
        ) : lost !== null ? (
          <p id={lostId}>
            Вернуть {money.text(lastMove.amount)} в «{nameOf(lastMove.from)}» уже нельзя. {lost}
          </p>
        ) : shown ? null : (
          <p>
            Можно вернуть <span className="font-medium">{money.text(lastMove.amount)}</span>: из «
            {nameOf(lastMove.to)}» в «{nameOf(lastMove.from)}»
          </p>
        )}
      </div>
      <div
        ref={sides}
        hidden={!shown}
        aria-hidden
        className="flex min-w-0 flex-col gap-x-4 [&[hidden]]:hidden min-[150rem]:flex-row min-[150rem]:items-baseline"
      >
        <span className="shrink-0 truncate text-ink-2">
          Последнее перемещение:{' '}
          <LiveText
            className="font-medium text-ink-1"
            read={({ state }) =>
              isShown(state.board) ? money.text(state.board.lastMove!.amount) : ''
            }
          />
        </span>
        <div className="flex min-w-0 flex-col gap-x-4 @min-[46rem]/articles:flex-row">
          <MoveSideText side="from" />
          <MoveSideText side="to" />
        </div>
      </div>
      {/* Not `disabled`: the focus of the keyboard stays on it after the undo. */}
      {(lastMove !== null || undone) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-disabled={!back?.ok || undefined}
          aria-describedby={lost === null ? undefined : lostId}
          className="shrink-0 aria-disabled:cursor-default aria-disabled:opacity-50 @max-[46rem]/articles:h-11"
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
