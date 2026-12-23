'use client'

import React from 'react'

import { shareText } from '@/lib/finance/approval/moves'
import { Panel } from '@/ui/panel'
import { cn } from '@/ui/utils'

import { amountAt, treemapCells, type Cell } from '../board-view'
import { REFUSED } from '../vote-view'

import { CHOSEN, FILL, FOCUS_ON_FILL, useBoard, useBoardState } from './board-context'
import { HATCH, WHOLE } from './Ribbon'

const ASPECT = 1.25
const HATCH_ARTICLE =
  'bg-[repeating-linear-gradient(135deg,var(--article)_0_6px,var(--bg-panel)_6px_12px)] shadow-[inset_0_0_0_1px_var(--article-line)]'

/** What fits the cell: number, share, name; a tall narrow one turns it on its side. */
const CELL_TEXT = cn(
  'flex h-full flex-col items-start overflow-hidden px-[3px] py-1 whitespace-nowrap *:max-w-full *:flex-none *:truncate [@container(max-height:21.9px)]:justify-center [@container(max-height:21.9px)]:py-0',
  '[@container(min-width:60px)_and_(min-height:50px)]:pt-1.5 [@container(min-width:60px)_and_(min-height:50px)]:pl-2',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:flex-row [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:items-center [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:gap-1.5 [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:px-2 [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:py-0',
)
/**
 * Under its number a name that is too long ends in «…», and has a second line where the cell is
 * high enough. In a flat cell or on its side it leaves no gap, so it is shown whole or not at all.
 */
const CELL_NAME = cn(
  WHOLE,
  'hidden font-medium',
  '[@container(min-width:60px)_and_(max-width:99.9px)_and_(min-height:50px)_and_(max-height:83.9px)]:block',
  '[@container(min-width:100px)_and_(min-height:50px)_and_(max-height:83.9px)]:block',
  '[@container(min-width:100px)_and_(min-height:84px)]:line-clamp-2 [@container(min-width:100px)_and_(min-height:84px)]:[block-size:auto] [@container(min-width:100px)_and_(min-height:84px)]:break-words [@container(min-width:100px)_and_(min-height:84px)]:whitespace-normal [@container(min-width:100px)_and_(min-height:84px)]:before:content-none',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:flex [@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:shrink!',
  '[@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:flex [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:min-h-0 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:shrink [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:text-12 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:order-1 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:mt-[3px] [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:-ml-1 [@container(min-width:34px)_and_(max-width:99.9px)_and_(min-height:84px)]:[writing-mode:vertical-rl]',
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
  // The last of three lines: from the height that holds them all.
  '[@container(min-width:60px)_and_(min-height:58px)]:block',
  '[@container(min-width:100px)_and_(min-height:20px)_and_(max-height:49.9px)]:block',
  // Under its number and before the name on its side: a name that does not fit leaves it alone.
  '[@container(min-width:50px)_and_(max-width:99.9px)_and_(min-height:84px)]:block',
)

/**
 * Where most of the money goes: read and selected, never changed here (EARS-1014). It stands
 * still during a drag, and the areas go to their new places once, when the pointer is let go.
 */
export const Treemap = React.memo(function Treemap({ className }: { className?: string }) {
  const { lines, nameOf } = useBoard()
  const board = useBoardState((state) => state.board)
  const cells = React.useMemo(() => treemapCells(board, ASPECT), [board])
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
        <div className="relative aspect-[1.25] max-w-[560px] overflow-hidden" data-treemap>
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
  const { send, total, money, nameOf, numberOf, colourOf, standingOf } = useBoard()
  const amount = useBoardState(({ board }) => amountAt(board, place))
  const on = useBoardState(({ selected }) => selected === place)
  const free = place === 'undistributed'
  const share = `${shareText(amount, total)} %`
  // Money a vote did not agree to goes nowhere yet: its area is hatched, as the accepted result has it.
  const outside = !free && standingOf?.(place).legend === REFUSED.legend
  const label = `${nameOf(place)}: ${money.text(amount)}, ${share}${outside ? ', не согласовано' : ''}`
  const plate = (free || outside) && 'rounded-sm bg-panel px-1'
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
        'absolute [container-type:size] overflow-hidden border-r-2 border-b-2 border-panel text-left text-13 leading-[17px] text-ink-1 transition-[left,top,width,height] duration-200 focus-visible:z-2 motion-reduce:transition-none',
        free
          ? cn(HATCH, 'shadow-[inset_0_0_0_1px_var(--line-strong)]')
          : outside
            ? cn(HATCH_ARTICLE, 'hover:brightness-95 active:brightness-90')
            : cn(FILL, 'hover:bg-(--article-on) active:bg-(--article-line)'),
        FOCUS_ON_FILL,
        on &&
          cn(
            'z-1',
            CHOSEN,
            // In a flat or a narrow area the frame would cover the number: a bar at one side.
            '[@container(max-height:21.9px)]:after:shadow-[inset_3px_0_0_var(--brand)] [@container(max-width:21.9px)]:after:shadow-[inset_0_3px_0_var(--brand)]',
          ),
      )}
    >
      <span className={CELL_TEXT}>
        {!free && (
          <span
            className={cn(
              'hidden text-11 leading-[14px] text-ink-2 [@container(max-height:17px)]:leading-[10px] [@container(min-width:14px)]:block [button:hover_&]:text-ink-1',
              plate,
            )}
          >
            {numberOf(place)}
          </span>
        )}
        {free ? (
          <span className={cn(FREE_NAME, plate)}>{nameOf(place)}</span>
        ) : (
          <span className={CELL_NAME}>
            <span className={cn(plate, 'box-decoration-clone')}>{nameOf(place)}</span>
          </span>
        )}
        <span className={cn(CELL_SHARE, plate)}>{share}</span>
      </span>
    </button>
  )
})
