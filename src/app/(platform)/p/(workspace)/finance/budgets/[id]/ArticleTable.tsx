'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import React from 'react'

import { shareText, type LineId, type Place } from '@/lib/finance/approval/moves'
import { Label } from '@/ui/label'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/ui/utils'

import { RESERVE, undistributedOf, UNDISTRIBUTED } from '../board-view'

import { ArticleCell, FieldCell, SliderCell, SpendingCell } from './article-cells'
import { LiveText, useBoard, useBoardState, type Live } from './board-context'
import { PlaceSelect } from './MoveForm'
import { MoveLine } from './MoveLine'

type Row = { id: LineId }

const FIGURE = 'text-right [&>div]:justify-end'

// The cells read the board from its context, so the columns never change: TanStack mounts a
// cell function as a component, and a new one would take the focus out of its field.
const COLUMNS: ColumnDef<Row>[] = [
  {
    id: 'article',
    header: 'Статья',
    size: 400,
    meta: { className: 'max-md:col-span-full' },
    cell: ({ row }) => <ArticleCell line={row.original.id} />,
    footer: () => UNDISTRIBUTED,
  },
  {
    id: 'slider',
    header: () => <SliderHead />,
    size: 560,
    meta: { className: 'max-md:col-span-full' },
    cell: ({ row }) => <SliderCell line={row.original.id} />,
    footer: () => <FooterText kind="distributed" />,
  },
  {
    id: 'amount',
    header: 'Сумма',
    size: 230,
    meta: { className: FIGURE },
    cell: ({ row }) => <FieldCell line={row.original.id} kind="amount" />,
    footer: () => <FooterText kind="amount" />,
  },
  {
    id: 'share',
    header: 'Процент',
    size: 150,
    meta: { className: FIGURE },
    cell: ({ row }) => <FieldCell line={row.original.id} kind="share" />,
    footer: () => <FooterText kind="share" />,
  },
  {
    id: 'spending',
    header: 'Потрачено и обещано',
    size: 260,
    meta: { className: cn(FIGURE, 'max-md:col-span-full max-md:text-left') },
    cell: ({ row }) => <SpendingCell line={row.original.id} />,
  },
]

const TABLE = cn(
  '[&>div>div]:rounded-none [&>div>div]:border-0 [&_table]:text-13',
  '[&_th]:h-8 [&_th]:text-12 [&_th]:font-normal [&_th]:text-ink-3',
  '[&_td]:px-2 [&_td]:py-2 [&_tbody_td]:align-top [&_tbody_td>div]:overflow-visible [&_tbody_td>div]:whitespace-normal',
  '[&_:is(th,td):first-child]:pl-4 [&_:is(th,td):last-child]:pr-4',
  '[&_tfoot]:border-line-strong [&_tfoot]:bg-transparent [&_tfoot_tr]:hover:bg-transparent',
  '[&_tfoot_td:nth-child(3)]:text-right [&_tfoot_td:nth-child(4)]:text-right',
  // The kit's widths add up to more than a laptop has, and the fields would scroll away.
  'md:[&_table]:min-w-[46rem]!',
  'md:[&_:is(th,td):nth-child(1)]:w-[31%]! md:[&_:is(th,td):nth-child(2)]:w-[21%]! md:[&_:is(th,td):nth-child(3)]:w-[17%]! md:[&_:is(th,td):nth-child(4)]:w-[12%]! md:[&_:is(th,td):nth-child(5)]:w-[19%]!',
  'min-[106.25rem]:[&_:is(th,td):nth-child(1)]:w-[25%]! min-[106.25rem]:[&_:is(th,td):nth-child(2)]:w-[35%]! min-[106.25rem]:[&_:is(th,td):nth-child(3)]:w-[14%]! min-[106.25rem]:[&_:is(th,td):nth-child(4)]:w-[10%]! min-[106.25rem]:[&_:is(th,td):nth-child(5)]:w-[16%]!',
  // On a phone every row is a card: the name, the slider, then both fields.
  'max-md:[&_:is(table,tbody,tfoot)]:block max-md:[&_thead]:hidden',
  'max-md:[&_:is(tbody,tfoot)_tr]:grid max-md:[&_:is(tbody,tfoot)_tr]:grid-cols-[minmax(0,1fr)_112px] max-md:[&_:is(tbody,tfoot)_tr]:gap-x-2 max-md:[&_:is(tbody,tfoot)_tr]:gap-y-1.5 max-md:[&_:is(tbody,tfoot)_tr]:px-3.5 max-md:[&_:is(tbody,tfoot)_tr]:py-3',
  'max-md:[&_td]:block max-md:[&_td]:w-auto! max-md:[&_td]:p-0! max-md:[&_tbody_td[colspan]]:col-span-full',
  // Its total: what is left in one line, what is distributed in the next.
  'max-md:[&_tfoot_tr]:grid-cols-[minmax(0,1fr)_auto_auto]! max-md:[&_tfoot_tr]:gap-x-3! max-md:[&_tfoot_td:nth-child(2)]:order-last max-md:[&_tfoot_td:nth-child(2)]:col-span-full max-md:[&_tfoot_td:nth-child(2)]:font-normal max-md:[&_tfoot_td:nth-child(5)]:hidden',
  'max-md:[&_[data-slot=input-group]]:h-11',
)

/** The selected article is known by its pressed name, so no selection draws the table (an answer is a pressed button too). */
export const ROW = cn(
  'group/line border-line hover:bg-raised',
  'has-[button[data-article][aria-pressed=true]]:bg-brand-soft has-[button[data-article][aria-pressed=true]]:[&_.text-ink-3]:text-ink-2',
  'max-md:has-[button[data-article][aria-pressed=true]]:shadow-[inset_3px_0_0_var(--brand)] md:has-[button[data-article][aria-pressed=true]]:[&>td]:first:shadow-[inset_3px_0_0_var(--brand)]',
)

/** The table of all articles with the three controls of each (EARS-1006, 1009, 1013). */
export const ArticleTable = React.memo(function ArticleTable({
  articles,
}: {
  articles: { id: number; name: string }[]
}) {
  const { send, lines, total, mayEdit, colourOf } = useBoard()
  const source = useBoardState((state) => state.source)
  // A row is its id: an amount never rebuilds the table, its cells read it themselves.
  const rows = React.useMemo<Row[]>(() => lines.map((id) => ({ id })), [lines])
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack's table is not memoizable, as in every register here
  const reactTable = useReactTable({
    data: rows,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.id),
  })
  const places: Place[] = ['undistributed', ...lines]

  return (
    <section
      aria-labelledby="budget-articles"
      // The last move is a child of the section itself, so that it sticks along all the rows.
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] rounded-lg border border-line bg-panel *:col-span-full md:grid-cols-[auto_minmax(0,1fr)] min-[150rem]:grid-cols-[auto_minmax(0,1fr)_auto]"
    >
      <h2
        id="budget-articles"
        className="self-center px-4 pt-3 pb-2 text-13 font-semibold text-ink-1 md:col-span-1!"
      >
        Статьи
      </h2>
      {mayEdit && lines.length > 0 && (
        <>
          <div className="flex min-w-0 flex-col gap-x-2.5 gap-y-[5px] px-4 pb-2 md:col-span-1! md:flex-row md:items-center md:justify-self-end md:pt-3 min-[150rem]:col-start-3! min-[150rem]:row-start-1">
            <Label htmlFor="table-source" className="text-12 font-normal text-ink-2">
              Разницу в строке брать из и возвращать в
            </Label>
            <PlaceSelect
              id="table-source"
              value={source}
              places={places}
              onChange={(place) => send({ type: 'source', place })}
              className="text-13 max-md:h-11! md:w-[270px]"
            />
          </div>
          {total > 0n && <MoveLine />}
        </>
      )}
      <div className={TABLE}>
        <DataTable
          paginated={false}
          emptyTitle="В бюджете пока нет статей"
          emptyDescription={
            mayEdit
              ? 'Добавьте первую статью и дайте ей сумму.'
              : 'Автор ещё не начал распределять деньги.'
          }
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
          rowProps={({ original: { id } }) => ({
            style: colourOf(id),
            className: ROW,
            onClick: ({ target }) => {
              if (!(target as HTMLElement).closest('button, input')) {
                send({ type: 'select', place: id })
              }
            },
          })}
        />
      </div>
      {mayEdit && <AddLine articles={articles} />}
    </section>
  )
})

function AddLine({ articles }: { articles: { id: number; name: string }[] }) {
  const { lines, send } = useBoard()
  const taken = (line: LineId) => lines.includes(line)
  const free = articles.filter(({ id }) => !taken(id))
  const full = free.length === 0 && taken('reserve')
  const was = React.useRef(full)
  // The select and the sentence replace each other under the focus: it passes on.
  React.useEffect(() => {
    if (was.current === full) return
    was.current = full
    if (document.activeElement === document.body) document.getElementById('add-line')?.focus()
  }, [full])
  return (
    <div className="border-t border-line px-4 py-3">
      {full ? (
        <p id="add-line" tabIndex={-1} className="text-12 text-ink-3 outline-none">
          Все статьи справочника уже в бюджете.
        </p>
      ) : (
        <Select
          value=""
          onValueChange={(key) => {
            if (key !== '') {
              send({ type: 'add', line: key === 'reserve' ? 'reserve' : Number(key) })
            }
          }}
        >
          <SelectTrigger
            id="add-line"
            aria-label="Добавить статью"
            className="w-full data-placeholder:text-ink-2 max-md:h-11! md:w-[270px]"
          >
            <SelectValue placeholder="Добавить статью" />
          </SelectTrigger>
          <SelectContent position="popper">
            {!taken('reserve') && (
              <SelectItem value="reserve">{RESERVE}, на непредвиденное</SelectItem>
            )}
            {free.map(({ id, name }) => (
              <SelectItem key={id} value={String(id)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}

function SliderHead() {
  return useBoard().mayEdit ? 'Ползунок, шкала у всех одна' : 'Доля, шкала у всех одна'
}

function FooterText({ kind }: { kind: 'distributed' | 'amount' | 'share' }) {
  const { total, money } = useBoard()
  const read = ({ state }: Live) => {
    const rest = undistributedOf(state.board)
    return {
      distributed: `Распределено ${money.text(total - rest)}`,
      amount: money.text(rest),
      share: `${shareText(rest, total)} %`,
    }[kind]
  }
  return <LiveText className="tabular-nums" read={read} />
}
