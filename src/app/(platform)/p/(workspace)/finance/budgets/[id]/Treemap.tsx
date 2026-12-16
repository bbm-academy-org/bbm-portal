'use client'

import React from 'react'

import { shareText } from '@/lib/finance/approval/moves'
import { Panel } from '@/ui/panel'
import { cn } from '@/ui/utils'

import { amountAt, treemapCells } from '../board-view'

import { articleStyle, CHOSEN, FOCUS_ON_FILL, useBoard } from './board-context'

const ASPECT = 1.25

/** What fits the cell: number, share, name; a tall narrow one turns the name on its side. */
const CELL_TEXT = cn(
  'flex h-full flex-col items-start overflow-hidden px-[3px] py-1 whitespace-nowrap *:max-w-full *:flex-none *:truncate [@container(max-height:21.9px)]:justify-center [@container(max-height:21.9px)]:py-0',
  '[@container(min-width:60px)_and_(min-height:50px)]:pt-1.5 [@container(min-width:60px)_and_(min-height:50px)]:pl-2',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:flex-row [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:items-center [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:gap-1.5 [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:px-2 [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:py-0',
)
const CELL_NAME = cn(
  'hidden font-medium',
  '[@container(min-width:60px)_and_(min-height:50px)]:block',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:block [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:shrink!',
  '[@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:block [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:min-h-0 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:shrink [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:text-12 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:[writing-mode:vertical-rl]',
)
/** «Не распределено» is never cut: on its side, in two lines or in one, or not at all. */
const FREE_NAME = cn(
  'hidden font-medium',
  '[@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:block [@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:-my-[3px] [@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:max-h-[calc(100%+6px)] [@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:text-11 [@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:leading-[15px] [@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:whitespace-normal [@container(min-width:44px)_and_(max-width:107.9px)_and_(min-height:86px)_and_(max-height:115.9px)]:[writing-mode:vertical-rl]',
  '[@container(min-width:34px)_and_(max-width:107.9px)_and_(min-height:116px)]:block [@container(min-width:34px)_and_(max-width:107.9px)_and_(min-height:116px)]:text-12 [@container(min-width:34px)_and_(max-width:107.9px)_and_(min-height:116px)]:[writing-mode:vertical-rl]',
  '[@container(min-width:108px)_and_(min-height:62px)]:block [@container(min-width:108px)_and_(min-height:62px)]:whitespace-normal',
  '[@container(min-width:190px)_and_(min-height:20px)_and_(max-height:61.9px)]:block',
)
const CELL_SHARE = cn(
  'hidden text-12 tabular-nums',
  '[@container(min-width:60px)_and_(min-height:50px)]:block',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:block',
  '[@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:hidden!',
)

/** Where most of the money goes: read and selected, never changed here (EARS-1014). */
export function Treemap({ className }: { className?: string }) {
  const { state, send, money, nameOf, numberOf } = useBoard()
  // During a drag it keeps showing the amounts from before it.
  const board = state.still ?? state.board
  const cells = React.useMemo(() => treemapCells(board, ASPECT), [board])
  const empty = board.lines.filter(({ amount }) => amount === 0n).map(({ id }) => nameOf(id))
  return (
    <Panel
      title="На что уходят деньги"
      titleId="budget-treemap"
      sub="площадь показывает сумму"
      className={className}
    >
      {cells.length === 0 ? (
        <p className="text-13 text-ink-2">Пока показывать нечего: общая сумма не задана.</p>
      ) : (
        <div className="relative aspect-[1.25] max-w-[560px] overflow-hidden" data-treemap>
          {cells.map(({ place, left, top, width, height }) => {
            const amount = amountAt(board, place)
            const free = place === 'undistributed'
            const on = state.selected === place
            const share = `${shareText(amount, board.total)} %`
            const plate = free && 'rounded-sm bg-panel px-1'
            return (
              // primitives-first-ok: an area of the treemap, placed and sized by its amount
              <button
                key={place}
                type="button"
                data-cell={place}
                aria-pressed={on}
                aria-label={`${nameOf(place)}: ${money.text(amount)}, ${share}`}
                title={`${nameOf(place)}: ${money.text(amount)}, ${share}`}
                onClick={() => send({ type: 'select', place })}
                style={{
                  left: `${left}%`,
                  top: `${top}%`,
                  width: `${width}%`,
                  height: `${height}%`,
                  ...(!free && articleStyle(place)),
                }}
                className={cn(
                  'absolute [container-type:size] overflow-hidden border-r-2 border-b-2 border-panel text-left text-13 leading-[17px] text-ink-1 transition-[left,top,width,height] duration-200 hover:brightness-[1.08] focus-visible:z-2 active:brightness-95 motion-reduce:transition-none',
                  FOCUS_ON_FILL,
                  free
                    ? 'bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--p-none)_34%,var(--bg-panel))_0_6px,var(--bg-panel)_6px_12px)]'
                    : 'bg-(--article)',
                  on && cn('z-1', CHOSEN),
                )}
              >
                <span className={CELL_TEXT}>
                  {!free && (
                    <span className="hidden text-11 leading-[14px] [@container(max-height:17px)]:leading-[10px] [@container(min-width:14px)]:block">
                      {numberOf(place)}
                    </span>
                  )}
                  <span className={cn(free ? FREE_NAME : CELL_NAME, plate)}>{nameOf(place)}</span>
                  <span className={cn(CELL_SHARE, plate)}>{share}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
      {empty.length > 0 && <p className="mt-3 text-12 text-ink-3">Без суммы: {empty.join(', ')}</p>}
    </Panel>
  )
}
