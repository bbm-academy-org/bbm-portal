'use client'

import { getCoreRowModel, useReactTable, type ColumnDef, type Table } from '@tanstack/react-table'
import React from 'react'

import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'
import type { ParticipationRecord } from '@/lib/finance/participation/page-contract'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import {
  historyLines,
  periodText,
  personText,
  votes,
  voteText,
  type SharedNames,
} from './participation-view'

type OnOpen = (act: 'end' | 'cancel', record: ParticipationRecord) => void

/** What the cells need of the page. The columns are constant: new ones would remount the buttons. */
type Shared = { day: string; shared: SharedNames; onOpen: OnOpen }
const sharedOf = (table: Table<ParticipationRecord>) => table.options.meta as Shared

const COLUMNS: ColumnDef<ParticipationRecord>[] = [
  {
    id: 'member',
    header: 'Участник',
    size: 208,
    cell: ({ row: { original: record }, table }) => (
      <span className="font-medium">
        {record.member.name}
        {sharedOf(table).shared.has(record.member.name) && (
          <span className="block text-xs font-normal text-muted-foreground">
            {record.member.email}
          </span>
        )}
        {!record.member.active && (
          <span className="block text-xs font-normal text-muted-foreground">
            больше не участник BBM
          </span>
        )}
      </span>
    ),
  },
  {
    id: 'role',
    header: 'Роль',
    size: 176,
    cell: ({ row: { original: record }, table }) => (
      <>
        <Badge variant={votes(record.kind) ? 'secondary' : 'outline'}>
          {FINANCE_PARTICIPATION_LABELS[record.kind]}
        </Badge>
        <span className="mt-1 block text-xs text-muted-foreground">
          {voteText(record, sharedOf(table).day)}
        </span>
      </>
    ),
  },
  {
    id: 'period',
    header: 'Период',
    size: 208,
    cell: ({ row: { original: record } }) => {
      const { from, to } = periodText(record)
      return (
        <>
          <span className="block">{from}</span>
          <span className="block text-muted-foreground">{to}</span>
        </>
      )
    },
  },
  {
    id: 'basis',
    header: 'Основание и запись',
    size: 316,
    cell: ({ row: { original: record } }) => (
      <>
        {record.cancelled !== null && (
          <span className="mb-1 block">
            <Badge variant="destructive">Отменена</Badge> Причина: {record.cancelled}
          </span>
        )}
        <span className="block">{record.basis}</span>
        {historyLines(record).map((line) => (
          <span key={line} className="block text-xs text-muted-foreground">
            {line}
          </span>
        ))}
      </>
    ),
  },
  {
    id: 'acts',
    header: () => <span className="sr-only">Действия</span>,
    size: 192,
    cell: ({ row, table }) => <Acts record={row.original} {...sharedOf(table)} />,
  },
]

function Acts({ record, shared, onOpen }: Shared & { record: ParticipationRecord }) {
  if (record.cancelled !== null) return null
  const whose = `${personText(record.member, shared)}, ${FINANCE_PARTICIPATION_LABELS[record.kind].toLowerCase()}`
  return (
    <span className="flex flex-wrap gap-1 @3xl/project:justify-end">
      {record.endsOn === null && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Завершить роль: ${whose}`}
          onClick={() => onOpen('end', record)}
        >
          Завершить
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Отменить запись: ${whose}`}
        onClick={() => onOpen('cancel', record)}
      >
        Отменить
      </Button>
    </span>
  )
}

/** A table where its card is wide enough; below that each record is a block of its own. */
const TABLE = cn(
  '[&>div>div]:rounded-none [&>div>div]:border-0',
  '[&_tbody_td]:align-top [&_tbody_td>div]:overflow-visible [&_tbody_td>div]:break-words [&_tbody_td>div]:whitespace-normal',
  '@max-3xl/project:[&_:is(table,tbody,td)]:block @max-3xl/project:[&_thead]:hidden',
  '@max-3xl/project:[&_tr]:grid @max-3xl/project:[&_tr]:gap-2 @max-3xl/project:[&_tr]:py-3',
  '@max-3xl/project:[&_td]:w-auto! @max-3xl/project:[&_td]:p-0',
)

export function Records({
  label,
  records,
  day,
  shared,
  onOpen,
}: Shared & {
  label: string
  records: ParticipationRecord[]
}) {
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack's table is not memoizable, as in every register here
  const reactTable = useReactTable({
    data: records,
    columns: COLUMNS,
    meta: { day, shared, onOpen } satisfies Shared,
    getCoreRowModel: getCoreRowModel(),
    getRowId: ({ id }) => String(id),
  })
  return (
    <div role="group" aria-label={label} className={TABLE}>
      <DataTable
        paginated={false}
        table={{
          reactTable,
          refineCore: {
            tableQuery: { isLoading: false, data: { data: records, total: records.length } },
            currentPage: 1,
            setCurrentPage: () => undefined,
            pageCount: 1,
            pageSize: records.length,
            setPageSize: () => undefined,
          },
        }}
      />
    </div>
  )
}
