'use client'

import React from 'react'

import { shareText } from '@/lib/finance/approval/moves'
import { Panel } from '@/ui/panel'
import { cn } from '@/ui/utils'

import { amountAt, drawnBoard, treemapArrangement, treemapCells, type Cell } from '../board-view'

import { CHOSEN, FILL, FOCUS_ON_FILL, useBoard, useBoardState } from './board-context'
import { HATCH } from './Ribbon'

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
export const Treemap = React.memo(function Treemap({ className }: { className?: string }) {
  const { lines, nameOf } = useBoard()
  // The arrangement is that of the last settled amounts: while a drag goes on the areas follow
  // it in their places, and they are put in order anew when it ends.
  const settled = useBoardState(({ still, board }) => still ?? board)
  const arrangement = React.useMemo(() => treemapArrangement(settled, ASPECT), [settled])
  const cells = treemapCells(useBoardState(drawnBoard), ASPECT, arrangement)
  const dragging = useBoardState(({ still }) => still !== null)
  const empty = useBoardState(({ board }) =>
    lines
      .filter((line) => amountAt(board, line) === 0n)
      .map(nameOf)
      .join(', '),
  )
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
        <div
          className={cn(
            'relative aspect-[1.25] max-w-[560px] overflow-hidden',
            // After a drag and after a typed amount the areas go to their new places; under a
            // pointer an animation would only lag behind it.
            !dragging &&
              '*:transition-[left,top,width,height] *:duration-200 motion-reduce:*:transition-none',
          )}
          data-treemap
        >
          {cells.map((cell) => (
            <Area key={cell.place} {...cell} />
          ))}
        </div>
      )}
      {empty !== '' && <p className="mt-3 text-12 text-ink-3">Без суммы: {empty}</p>}
    </Panel>
  )
})

const Area = React.memo(function Area({ place, left, top, width, height }: Cell) {
  const { send, total, money, nameOf, numberOf, colourOf } = useBoard()
  const amount = useBoardState(({ board }) => amountAt(board, place))
  const on = useBoardState(({ selected }) => selected === place)
  const free = place === 'undistributed'
  const share = `${shareText(amount, total)} %`
  const label = `${nameOf(place)}: ${money.text(amount)}, ${share}`
  const plate = free && 'rounded-sm bg-panel px-1'
  return (
    // primitives-first-ok: an area of the treemap, placed and sized by its amount
    <button
      type="button"
      data-cell={place}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => send({ type: 'select', place })}
      style={{
        left: `${left}%`,
        top: `${top}%`,
        width: `${width}%`,
        height: `${height}%`,
        ...(!free && colourOf(place)),
      }}
      className={cn(
        'absolute [container-type:size] overflow-hidden border-r-2 border-b-2 border-panel text-left text-13 leading-[17px] text-ink-1 focus-visible:z-2',
        free
          ? cn(HATCH, 'shadow-[inset_0_0_0_1px_var(--line-strong)]')
          : cn(FILL, 'hover:bg-(--article-on) active:bg-(--article-line)'),
        FOCUS_ON_FILL,
        on &&
          cn(
            'z-1',
            CHOSEN,
            !free && 'bg-(--article-on)',
            // In a flat or a narrow area the frame would cover the number: a bar at one side.
            '[@container(max-height:21.9px)]:after:shadow-[inset_3px_0_0_var(--brand)] [@container(max-width:21.9px)]:after:shadow-[inset_0_3px_0_var(--brand)]',
          ),
      )}
    >
      <span className={CELL_TEXT}>
        {!free && (
          <span className="hidden text-11 leading-[14px] text-ink-2 [@container(max-height:17px)]:leading-[10px] [@container(min-width:14px)]:block">
            {numberOf(place)}
          </span>
        )}
        <span className={cn(free ? FREE_NAME : CELL_NAME, plate)}>{nameOf(place)}</span>
        <span className={cn(CELL_SHARE, plate)}>{share}</span>
      </span>
    </button>
  )
})
