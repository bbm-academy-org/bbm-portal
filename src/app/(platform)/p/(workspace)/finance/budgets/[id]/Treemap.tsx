'use client'

import React from 'react'

import { shareText } from '@/lib/finance/approval/moves'
import { Panel } from '@/ui/panel'
import { cn } from '@/ui/utils'

import { amountAt, treemapCells } from '../board-view'

import { useBoard } from './board-context'

const ASPECT = 1.25

/** What fits the cell: number, share, name; a tall narrow one turns the name on its side. */
const CELL_TEXT = cn(
  'flex h-full flex-col items-start overflow-hidden px-[3px] py-1 whitespace-nowrap *:max-w-full *:flex-none *:truncate',
  '[@container(min-width:60px)_and_(min-height:50px)]:pt-1.5 [@container(min-width:60px)_and_(min-height:50px)]:pl-2',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:flex-row [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:items-center [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:gap-1.5 [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:px-2 [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:py-0',
)
const CELL_NAME = cn(
  'hidden font-medium',
  '[@container(min-width:60px)_and_(min-height:50px)]:block',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:block [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:shrink!',
  '[@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:block [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:min-h-0 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:shrink [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:text-12 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:[writing-mode:vertical-rl]',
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
                }}
                className={cn(
                  'absolute [container-type:size] overflow-hidden border-r-2 border-b-2 border-panel text-left text-13 leading-[17px] text-ink-1 transition-[left,top,width,height] duration-200 hover:brightness-[1.08] focus-visible:z-2 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring active:brightness-95 motion-reduce:transition-none',
                  free
                    ? 'bg-[repeating-linear-gradient(135deg,color-mix(in_srgb,var(--p-none)_34%,var(--bg-panel))_0_6px,var(--bg-panel)_6px_12px)]'
                    : place === 'reserve'
                      ? 'bg-[color-mix(in_srgb,var(--p-none)_34%,var(--bg-panel))]'
                      : 'bg-[color-mix(in_srgb,var(--p-1)_34%,var(--bg-panel))]',
                  on && 'z-1 outline-3 -outline-offset-4 outline-brand',
                )}
              >
                <span className={CELL_TEXT}>
                  {!free && (
                    <span className="hidden text-11 leading-[14px] [@container(min-width:14px)]:block">
                      {numberOf(place)}
                    </span>
                  )}
                  <span className={cn(CELL_NAME, plate)}>{nameOf(place)}</span>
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
