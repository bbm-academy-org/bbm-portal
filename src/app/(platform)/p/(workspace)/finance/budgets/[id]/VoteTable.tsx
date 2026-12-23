'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import React from 'react'

import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import { isLifted, lineOf, MARKS, type ItemWire, type MarkKind, type RoundWire } from '../vote-view'

import { ROW } from './ArticleTable'
import { useBoard } from './board-context'
import { useRound } from './round-context'
import {
  AmountCell,
  CountCell,
  InForceCell,
  OwnAnswerCell,
  RunningTotals,
  StateCell,
  TONE_TEXT,
  TotalCell,
  VoteArticleCell,
  WhoCell,
} from './vote-cells'

const RIGHT = 'text-right [&>div]:justify-end'

// Constant like those of the draft: a new cell function would remount the field in it. The
// answers are the same column in both tables, so a text typed there outlives the result.
const ARTICLE: ColumnDef<ItemWire> = {
  id: 'article',
  header: 'Статья',
  size: 194,
  cell: ({ row }) => <VoteArticleCell item={row.original} />,
}
const WHO: ColumnDef<ItemWire> = {
  id: 'who',
  header: 'Кто как ответил',
  size: 236,
  cell: ({ row }) => <WhoCell item={row.original} />,
}
const OWN: ColumnDef<ItemWire> = {
  id: 'own',
  header: 'Ваш ответ',
  size: 286,
  cell: ({ row }) => <OwnAnswerCell item={row.original} />,
}
const RUNNING: ColumnDef<ItemWire>[] = [
  ARTICLE,
  {
    id: 'amount',
    header: 'Сумма',
    size: 132,
    meta: { className: RIGHT },
    cell: ({ row }) => <AmountCell item={row.original} />,
  },
  WHO,
  {
    id: 'count',
    header: 'Голоса',
    size: 108,
    cell: ({ row }) => <CountCell item={row.original} />,
  },
  {
    id: 'state',
    header: 'Состояние',
    size: 182,
    cell: ({ row }) => <StateCell item={row.original} />,
  },
]
/** Something is in force already, so there are two sums to tell apart. */
const PARTLY: ColumnDef<ItemWire>[] = RUNNING.map((column) =>
  column.id === 'article'
    ? { ...column, footer: () => <RunningTotals of="names" /> }
    : column.id === 'amount'
      ? { ...column, footer: () => <RunningTotals of="sums" /> }
      : column,
)
const RESULT: ColumnDef<ItemWire>[] = [
  { ...ARTICLE, footer: 'Итого' },
  {
    id: 'project',
    header: 'Было в проекте',
    size: 130,
    meta: { className: RIGHT },
    cell: ({ row }) => <AmountCell item={row.original} project />,
    footer: () => <TotalCell of="total" />,
  },
  {
    id: 'in-force',
    header: 'В силе',
    size: 120,
    meta: { className: RIGHT },
    cell: ({ row }) => <InForceCell item={row.original} />,
    footer: () => <TotalCell of="inForce" />,
  },
  WHO,
  {
    id: 'state',
    header: 'Итог и почему',
    size: 280,
    cell: ({ row }) => <StateCell item={row.original} />,
  },
]
const TABLES = {
  running: RUNNING,
  runningOwn: [...RUNNING, OWN],
  partly: PARTLY,
  partlyOwn: [...PARTLY, OWN],
  result: RESULT,
  resultOwn: [...RESULT, OWN],
}

/** A table where it has the room for its columns, a list of cards in anything narrower. */
const TABLE = cn(
  '[&>div>div]:rounded-none [&>div>div]:border-0 [&_table]:text-13',
  '[&_th]:h-8 [&_th]:text-12 [&_th]:font-normal [&_th]:text-ink-3',
  '[&_td]:px-2 [&_td]:py-2.5 [&_tbody_td]:align-top [&_tbody_td>div]:overflow-visible [&_tbody_td>div]:whitespace-normal',
  '[&_:is(th,td):first-child]:pl-4 [&_:is(th,td):last-child]:pr-4',
  '[&_tfoot]:border-line-strong [&_tfoot]:bg-transparent [&_tfoot_tr]:hover:bg-transparent [&_tfoot_:is(td:nth-child(2),td:nth-child(3))]:text-right',
  '@max-[71.875rem]/votes:[&_:is(table,tbody,tfoot)]:block @max-[71.875rem]/votes:[&_thead]:hidden',
  '@max-[71.875rem]/votes:[&_:is(tbody,tfoot)_tr]:grid @max-[71.875rem]/votes:[&_:is(tbody,tfoot)_tr]:grid-cols-[minmax(0,1fr)_auto] @max-[71.875rem]/votes:[&_:is(tbody,tfoot)_tr]:gap-x-4 @max-[71.875rem]/votes:[&_:is(tbody,tfoot)_tr]:gap-y-3 @max-[71.875rem]/votes:[&_:is(tbody,tfoot)_tr]:px-3.5 @max-[71.875rem]/votes:[&_:is(tbody,tfoot)_tr]:py-3.5',
  '@max-[71.875rem]/votes:[&_td]:block @max-[71.875rem]/votes:[&_td]:w-auto! @max-[71.875rem]/votes:[&_td]:min-w-0 @max-[71.875rem]/votes:[&_td]:p-0!',
  // The name and the amount share the first line, the rest of the card takes a line each,
  // or two abreast where a tablet has the room.
  '@max-[71.875rem]/votes:[&_tbody_td:nth-child(n+3)]:col-span-full',
  '@min-[42rem]/votes:@max-[71.875rem]/votes:[&_tbody_tr]:grid-cols-2! @min-[42rem]/votes:@max-[71.875rem]/votes:[&_tbody_td:nth-child(n+3)]:col-span-1!',
  '@max-[71.875rem]/votes:[&_tfoot_td:nth-child(3)]:col-span-full @max-[71.875rem]/votes:[&_tfoot_td:nth-child(3)]:empty:hidden @max-[71.875rem]/votes:[&_tfoot_td:nth-child(n+4)]:hidden',
)

/** The bar of the selected article runs along the whole card, where `ROW` marks a first cell. */
const CARD_ROW = cn(
  ROW,
  '@max-[71.875rem]/votes:has-[button[data-article][aria-pressed=true]]:shadow-[inset_3px_0_0_var(--brand)] @max-[71.875rem]/votes:has-[button[data-article][aria-pressed=true]]:[&>td]:first:shadow-none',
)

/** Over with something decided; a vote cancelled before that reads as it stood. */
const hasResult = ({ open, state }: RoundWire) => !open && state !== 'withdrawn'

/** Every article with the named answers, the count, the state and its reason (EARS-1020, 1025). */
export function VoteTable() {
  const { send, colourOf } = useBoard()
  const { board, round, writing } = useRound()
  const own = board.rights.vote || writing.length > 0
  const over = hasResult(round)
  const rows = round.items
  const partly = round.open && rows.some(({ status }) => status === 'accepted')
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack's table is not memoizable, as in every register here
  const reactTable = useReactTable({
    data: rows,
    columns: TABLES[`${over ? 'result' : partly ? 'partly' : 'running'}${own ? 'Own' : ''}`],
    getCoreRowModel: getCoreRowModel(),
    // A new amount is a new line of the vote and the same article: what is typed in it stays.
    getRowId: (item) => String(lineOf(item)),
  })
  return (
    <section
      aria-labelledby="budget-votes"
      className="@container/votes min-w-0 overflow-hidden rounded-lg border border-line bg-panel"
    >
      <h2 id="budget-votes" className="sr-only">
        Статьи и ответы
      </h2>
      <div className={TABLE}>
        <DataTable
          paginated={false}
          table={{
            reactTable,
            refineCore: {
              tableQuery: { isLoading: false, data: { data: rows, total: rows.length } },
              currentPage: 1,
              setCurrentPage: () => undefined,
              pageCount: 1,
              pageSize: rows.length,
              setPageSize: () => undefined,
            },
          }}
          rowProps={({ original }) => ({
            style: colourOf(lineOf(original)),
            className: CARD_ROW,
            onClick: ({ target }) => {
              if (!(target as HTMLElement).closest('button, form, [role=group]')) {
                send({ type: 'select', place: lineOf(original) })
              }
            },
          })}
        />
      </div>
      <Legend />
    </section>
  )
}

function Legend() {
  const { round } = useRound()
  const lifted = round.items.some(({ votes }) =>
    votes.some((vote) => vote.current && isLifted(vote)),
  )
  const kinds = (Object.keys(MARKS) as MarkKind[]).filter((kind) => kind !== 'lifted' || lifted)
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-12 text-ink-2">
      {kinds.map((kind) => (
        <span key={kind} className="whitespace-nowrap">
          <span aria-hidden className={cn('font-medium', TONE_TEXT[MARKS[kind].tone])}>
            {MARKS[kind].sign}
          </span>{' '}
          {MARKS[kind].word}
        </span>
      ))}
      {!hasResult(round) && (
        <span>
          Метка на полоске: нужно {round.needed} из {round.voters.length}
        </span>
      )}
    </div>
  )
}
