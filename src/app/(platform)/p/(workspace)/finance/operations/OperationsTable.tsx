'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { ArrowDownIcon, ArrowUpIcon, PaperclipIcon } from 'lucide-react'
import { createContext, useContext, useMemo } from 'react'

import type { RegisterSort } from '@/lib/finance/register/address'
import { Amount } from '@/ui/amount'
import { Button } from '@/ui/button'
import { KpiChip } from '@/ui/kpi-tile'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import { KindMark } from './KindMark'
import type { GroupView, MarkView, RowView, SumView } from './operations-view'

const TONE = { quiet: 'neutral', warn: 'warn', bad: 'bad' } as const

export function Marks({ marks }: { marks: readonly MarkView[] }) {
  return marks.map((mark) => (
    <KpiChip key={mark.text} tone={TONE[mark.tone]}>
      {mark.text}
    </KpiChip>
  ))
}

/**
 * «—» and why in a few words; where there is more to say (a date, a currency), they open
 * the whole reason. A popover and not a tooltip: it answers a tap as well as a key.
 */
function Withheld({ sum }: { sum: SumView }) {
  if (sum.short === null || sum.short === sum.reason) {
    return <span className="text-ink-2">— {sum.reason}</span>
  }
  return (
    <span className="text-ink-2">
      —{' '}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="link"
            className="h-auto rounded-sm p-0 align-baseline text-13 font-normal text-ink-2 underline decoration-dotted underline-offset-4"
          >
            {sum.short}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-3 text-13 text-ink-1">
          <p>
            Рублёвая сумма «{sum.label}» не посчитана: {sum.reason}.
          </p>
        </PopoverContent>
      </Popover>
    </span>
  )
}

/** The sums of a set, each judged alone: a figure, or «—» with its reason (EARS-907, 920). */
export function Sums({ sums, strong = false }: { sums: readonly SumView[]; strong?: boolean }) {
  return sums.map((sum) => (
    <span key={sum.key} data-sum={sum.key} className="text-13 text-ink-3">
      {sum.label}{' '}
      {sum.text === null ? (
        <Withheld sum={sum} />
      ) : (
        <Amount
          text={sum.text}
          size="s"
          tone={sum.positive ? 'pos' : undefined}
          className={cn(strong ? 'font-semibold' : 'font-medium', !sum.positive && 'text-ink-1')}
        />
      )}
      {sum.marks.map((mark) => (
        <span key={mark} className="ml-1.5 inline-flex align-middle">
          <KpiChip tone="warn">{mark}</KpiChip>
        </span>
      ))}
      {sum.own !== null && ' '}
      {sum.own !== null && (
        <span
          className={cn(
            // A bracket that has no room goes to the next line whole, and breaks between sums only.
            'inline-block text-12 tabular-nums',
            strong && '@max-[639px]/ops:group-data-[brief=true]/totals:hidden',
          )}
        >
          {sum.text === null ? sum.own : `(${sum.own})`}
        </span>
      )}
    </span>
  ))
}

/**
 * Where a cell's part stands. The table answers the width of its own column, not of the
 * window: an open card takes 480 px from it. WIDE is one line a row, MID two lines,
 * below that who and how much.
 */
const WIDE_ONLY = 'hidden @min-[1240px]/ops:block'
const BELOW_WIDE = '@min-[1240px]/ops:hidden'
const PHONE_ONLY = '@min-[640px]/ops:hidden'
const FROM_MID = 'hidden @min-[640px]/ops:block'
const WIDE_COLUMN = 'hidden @min-[1240px]/ops:table-cell'
const MID_COLUMN = 'hidden @min-[640px]/ops:table-cell'

const Dash = () => <span className="text-ink-3">—</span>

/** `figure`: under the amount, with no column head of its own, a figure's part is named. */
function Value({ row, figure = null }: { row: RowView; figure?: string | null }) {
  const { value } = row
  if (value.text === null && value.reason === null && value.fee === null) return null
  return (
    <span className="block whitespace-normal">
      {value.text !== null && (
        <>
          {figure !== null && (
            <span className="text-11 text-ink-3">
              {figure[0]!.toLowerCase()}
              {figure.slice(1)}{' '}
            </span>
          )}
          <Amount text={value.text} size="s" className="text-ink-2" />
        </>
      )}
      {value.reason !== null && (
        <span className="block text-11 text-pretty text-ink-3">— {value.reason}</span>
      )}
      {value.marks.map((mark) => (
        <span key={mark} className="block text-11 text-warn">
          {mark}
        </span>
      ))}
      {value.fee !== null && <span className="block text-11 text-ink-3">{value.fee}</span>}
    </span>
  )
}

/** «A → B», whole: the second name goes to the next line where both have no room on one. */
function BothAccounts({ from, to }: { from: string; to: string }) {
  return (
    <>
      {from}{' '}
      <span className="inline-block max-w-full">
        <span className="text-ink-3">→&nbsp;</span>
        {to}
      </span>
    </>
  )
}

/** Two accounts are both the point of the row: they wrap, where one is cut to its line. */
function Accounts({ row }: { row: RowView }) {
  return row.to === null ? (
    <span className="block truncate" title={row.from}>
      {row.from}
    </span>
  ) : (
    <span className="block break-words whitespace-normal">
      <BothAccounts from={row.from} to={row.to} />
    </span>
  )
}

function Article({ row }: { row: RowView }) {
  return row.article === null ? (
    <Dash />
  ) : (
    <span className={row.article === 'без статьи' ? 'text-ink-3' : undefined} title={row.article}>
      {row.article}
    </span>
  )
}

type SortState = {
  value: RegisterSort
  /** Why the rows cannot be sorted by amount, or null where they can (EARS-913). */
  amountBlocked: string | null
  onChange: (sort: RegisterSort) => void
}

/**
 * The sorting reaches the heads past the column definitions: a new definition is a new
 * component to TanStack, and remounting the cells would drop the focus of the open row.
 * Null in the tables after the first: their heads are heard, not seen, and sort nothing.
 */
const SortContext = createContext<SortState | null>(null)

function SortHead({ by, children }: { by: 'date' | 'amount'; children: React.ReactNode }) {
  const sort = useContext(SortContext)
  if (sort === null) return children
  const active = sort.value.startsWith(by)
  const ascending = sort.value.endsWith('asc')
  const blocked = by === 'amount' ? sort.amountBlocked : null
  const Arrow = active && ascending ? ArrowUpIcon : ArrowDownIcon
  const next: RegisterSort = active && !ascending ? `${by}-asc` : `${by}-desc`
  return (
    <Button
      variant="ghost"
      disabled={blocked !== null}
      title={blocked ?? undefined}
      aria-label={`${by === 'date' ? 'Дата' : 'Сумма'}: ${
        active ? (ascending ? 'по возрастанию' : 'по убыванию') : 'сортировать'
      }`}
      className={cn(
        '-mx-1.5 h-6 gap-1 px-1.5 text-12 font-normal text-ink-3',
        active && 'text-ink-1',
      )}
      onClick={() => sort.onChange(next)}
    >
      {/* On the side away from the digits, so the head stands over their right edge. */}
      {by === 'amount' && active && <Arrow aria-hidden className="size-3" />}
      {children}
      {by === 'date' && active && <Arrow aria-hidden className="size-3" />}
    </Button>
  )
}

const RIGHT = 'text-right [&>div]:justify-end'

/**
 * The sizes add up to 1364 px. The date has room for its year, which only another year than
 * this one shows. The wide layout starts at 1240, so between the two the text
 * columns are narrower by the 124 px missing; else the last column would be cut off.
 */
export function operationColumns(valueHead: string, figure: string | null): ColumnDef<RowView>[] {
  return [
    {
      id: 'date',
      size: 112,
      meta: { className: cn(MID_COLUMN, 'w-[112px]! min-w-[112px]') },
      header: () => <SortHead by="date">Дата</SortHead>,
      cell: ({ row: { original: row } }) => (
        <>
          <span className="block whitespace-nowrap text-ink-2">{row.date}</span>
          <span className={cn('truncate text-12 text-ink-3', BELOW_WIDE)}>{row.source}</span>
        </>
      ),
    },
    {
      id: 'who',
      size: 214,
      meta: {
        className:
          'w-[60%]! @min-[640px]/ops:w-[180px]! @min-[1240px]/ops:w-[184px]! @min-[1364px]/ops:w-[214px]!',
      },
      header: () => (
        <>
          <span className={PHONE_ONLY}>
            <SortHead by="date">Дата</SortHead>
          </span>
          <span className={FROM_MID}>Кому / от кого</span>
        </>
      ),
      cell: ({ row: { original: row } }) => (
        <span className="flex items-start gap-2">
          <span className="mt-0.5 flex">
            <KindMark kind={row.kind} named={row.unnamed} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <Button
                variant="link"
                data-op={row.id}
                aria-label={`Операция № ${row.id}: ${row.who}`}
                title={row.who}
                className={cn(
                  'block h-auto min-w-0 max-w-full justify-start truncate rounded-sm border-0 p-0 text-left text-13 font-normal text-ink-1 focus-visible:ring-0',
                  row.unnamed && 'text-ink-2',
                  row.struck && 'text-ink-3 line-through',
                )}
              >
                {row.who}
              </Button>
              <Marks marks={row.marks} />
            </span>
            <span
              className={cn(
                'block text-12 text-ink-3',
                PHONE_ONLY,
                row.purpose === null && row.to !== null
                  ? 'break-words whitespace-normal'
                  : 'truncate',
              )}
            >
              {row.date} ·{' '}
              {row.purpose ??
                (row.to === null ? row.from : <BothAccounts from={row.from} to={row.to} />)}
            </span>
          </span>
        </span>
      ),
    },
    {
      id: 'purpose',
      size: 158,
      meta: {
        className: cn(
          MID_COLUMN,
          'w-[146px]! @min-[1240px]/ops:w-[128px]! @min-[1364px]/ops:w-[158px]!',
        ),
      },
      header: () => (
        <>
          <span className={WIDE_ONLY}>Назначение</span>
          <span className={BELOW_WIDE}>Статья, назначение</span>
        </>
      ),
      cell: ({ row: { original: row } }) => (
        <>
          <span className={cn('truncate text-ink-2', WIDE_ONLY)} title={row.purpose ?? undefined}>
            {row.purpose ?? <Dash />}
          </span>
          <span className={cn('block truncate', BELOW_WIDE)}>
            <Article row={row} />
          </span>
          <span className={cn('block truncate text-12 text-ink-3', BELOW_WIDE)}>{row.purpose}</span>
        </>
      ),
    },
    {
      id: 'article',
      size: 144,
      meta: { className: cn(WIDE_COLUMN, 'w-[130px]! @min-[1364px]/ops:w-[144px]!') },
      header: () => 'Статья',
      cell: ({ row: { original: row } }) => <Article row={row} />,
    },
    {
      id: 'project',
      size: 130,
      meta: { className: cn(WIDE_COLUMN, 'w-[110px]! @min-[1364px]/ops:w-[130px]!') },
      header: () => 'Проект',
      cell: ({ row: { original: row } }) =>
        row.project === null ? (
          <Dash />
        ) : (
          <span className="block truncate text-ink-2" title={row.project}>
            {row.project}
          </span>
        ),
    },
    {
      id: 'account',
      size: 184,
      meta: {
        className: cn(
          MID_COLUMN,
          'w-[150px]! @min-[1240px]/ops:w-[154px]! @min-[1364px]/ops:w-[184px]!',
        ),
      },
      header: () => (
        <>
          <span className={WIDE_ONLY}>Счёт</span>
          <span className={BELOW_WIDE}>Счёт, проект</span>
        </>
      ),
      cell: ({ row: { original: row } }) => (
        <>
          <Accounts row={row} />
          <span className={cn('block truncate text-12 text-ink-3', BELOW_WIDE)}>{row.project}</span>
        </>
      ),
    },
    {
      id: 'amount',
      size: 160,
      meta: {
        className: cn(
          RIGHT,
          'w-[40%]! @min-[1240px]/ops:w-[160px]!',
          figure === null ? '@min-[640px]/ops:w-[132px]!' : '@min-[640px]/ops:w-[196px]!',
        ),
      },
      header: () => <SortHead by="amount">Сумма</SortHead>,
      cell: ({ row: { original: row } }) => (
        <span className="block whitespace-normal">
          <Amount
            text={row.amount}
            size="s"
            tone={row.positive && !row.struck ? 'pos' : undefined}
            className={cn(
              'font-medium',
              !row.positive && 'text-ink-1',
              row.struck && 'text-ink-3 line-through',
            )}
          />
          {row.amountTo !== null && (
            <span className="inline-block whitespace-nowrap">
              <span className="text-ink-3">&nbsp;→ </span>
              <Amount text={row.amountTo} size="s" className="font-medium text-ink-1" />
            </span>
          )}
          {row.document !== null && (
            <span className="block text-11 text-ink-3">по документу {row.document}</span>
          )}
          <span className={BELOW_WIDE}>
            <Value row={row} figure={figure} />
          </span>
        </span>
      ),
    },
    {
      id: 'value',
      size: 130,
      meta: { className: cn(RIGHT, WIDE_COLUMN) },
      header: () => valueHead,
      cell: ({ row: { original: row } }) => <Value row={row} />,
    },
    {
      id: 'source',
      size: 100,
      meta: { className: WIDE_COLUMN },
      header: () => 'Источник',
      cell: ({ row: { original: row } }) => <span className="text-ink-2">{row.source}</span>,
    },
    {
      id: 'document',
      size: 32,
      meta: { className: WIDE_COLUMN },
      header: () => <span className="sr-only">Документ</span>,
      cell: ({ row: { original: row } }) =>
        row.documented ? (
          <PaperclipIcon role="img" aria-label="Есть документ" className="size-3.5 text-ink-3" />
        ) : null,
    },
  ]
}

/** The List block inside the register's panel: no frame, 13 px cells, the mockup's 34 px row. */
const REGISTER_TABLE = cn(
  '[&>section>div>div]:rounded-none [&>section>div>div]:border-0 [&_table]:text-13',
  '[&_th]:h-8 [&_th]:text-12 [&_th]:font-normal [&_th]:text-ink-3 [&_td]:py-[7px] [&_td]:align-top',
  '[&_:is(th,td):first-child]:pl-4 [&_:is(th,td):last-child]:pr-4',
  // Below the wide layout the last columns are away: the amount ends the row.
  '@max-[1239px]/ops:[&_:is(th,td):nth-child(7)]:pr-4 @max-[639px]/ops:[&_:is(th,td):nth-child(2)]:pl-4',
)

/**
 * The heads of the tables after the first, for a screen reader only. The row stays in the
 * table with no height: in a fixed layout it is what sets the widths of the columns.
 */
const UNSEEN_HEADS =
  '[&_thead_tr]:border-b-0 [&_thead_th]:h-0 [&_thead_th]:py-0 [&_thead_th]:leading-0 [&_thead_th>div]:sr-only'

function GroupTable({
  group,
  columns,
  open,
  onOpen,
}: {
  group: GroupView
  columns: ColumnDef<RowView>[]
  open: number | null
  onOpen: (id: number) => void
}) {
  // The page, the sorting and the filters are the server's: the table only lays rows out.
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack's table is not memoizable, as in every register here
  const reactTable = useReactTable({
    data: group.rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.id),
  })
  return (
    <DataTable
      paginated={false}
      table={{
        reactTable,
        refineCore: {
          tableQuery: {
            isLoading: false,
            data: { data: group.rows, total: group.rows.length },
          },
          currentPage: 1,
          setCurrentPage: () => undefined,
          pageCount: 1,
          pageSize: group.rows.length,
          setPageSize: () => undefined,
        },
      }}
      rowProps={({ original: row }) => ({
        'aria-current': row.id === open ? 'true' : undefined,
        className: cn(
          'cursor-pointer border-line hover:bg-raised',
          // The cell would cut the ring of its button: the row it opens wears it.
          'has-[[data-op]:focus-visible]:outline-2 has-[[data-op]:focus-visible]:-outline-offset-2 has-[[data-op]:focus-visible]:outline-ring',
          row.id === open &&
            'bg-brand-soft hover:bg-brand-soft [&>td]:first:shadow-[inset_3px_0_0_var(--brand)]!',
        ),
        // The name is the row's button; a click anywhere on the row does the same,
        // unless the reader is selecting text of this row to copy.
        onClick: ({ currentTarget, target }) => {
          const button = currentTarget.querySelector<HTMLElement>('[data-op]')
          if (!button?.contains(target as Node)) {
            const selection = window.getSelection()
            if (selection?.toString() && selection.getRangeAt(0).intersectsNode(currentTarget))
              return
            // Where the card opens over the list, it gives the focus back to what had it.
            button?.focus({ preventScroll: true })
          }
          onOpen(row.id)
        },
      })}
    />
  )
}

/**
 * The rows of the page, each group under its header with the sums of the WHOLE group
 * (spec 736 EARS-916, 917): a group that runs over the page repeats it on the next.
 */
export function OperationsTable({
  groups,
  valueHead,
  figure,
  sort,
  open,
  onOpen,
}: {
  groups: readonly GroupView[]
  valueHead: string
  /** Figure mode: the figure whose parts the value column holds (EARS-909). */
  figure: string | null
  sort: SortState
  open: number | null
  onOpen: (id: number) => void
}) {
  const columns = useMemo(() => operationColumns(valueHead, figure), [valueHead, figure])
  return (
    <div className={REGISTER_TABLE}>
      {groups.map((group, index) => (
        <section
          key={group.key}
          aria-label={group.title ?? 'Операции'}
          className={cn(index > 0 && UNSEEN_HEADS)}
        >
          {group.title !== null && (
            <div className="sticky top-12 z-10 flex flex-wrap items-baseline gap-x-5 gap-y-0.5 border-y border-line bg-raised px-4 py-2 md:top-0">
              <h3 className="text-13 font-semibold text-ink-1">{group.title}</h3>
              <span className="text-13 text-ink-3">
                {group.count}
                {group.ahead !== null && `, ${group.ahead}`}
                {group.split !== null && `, ${group.split}`}
              </span>
              <span className="flex flex-wrap items-baseline gap-x-5 gap-y-0.5 sm:ml-auto sm:justify-end">
                <Sums sums={group.sums} />
              </span>
            </div>
          )}
          <SortContext value={index === 0 ? sort : null}>
            <GroupTable group={group} columns={columns} open={open} onOpen={onOpen} />
          </SortContext>
        </section>
      ))}
    </div>
  )
}
