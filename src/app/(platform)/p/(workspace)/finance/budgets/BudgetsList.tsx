'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import Link from 'next/link'
import React from 'react'

import { Amount } from '@/ui/amount'
import { KpiChip } from '@/ui/kpi-tile'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import { LEDGER_TABLE } from '../FinanceSheet'

import { moneyOf, periodText, STATE_WORDS, type BudgetRow } from './board-view'

/** The plain list of #767; what waits for the member comes with #770. */
export function BudgetsList({
  budgets,
  precisions,
  mayCreate,
}: {
  budgets: BudgetRow[]
  precisions: Record<string, number>
  mayCreate: boolean
}) {
  const columns = React.useMemo<ColumnDef<BudgetRow>[]>(() => {
    const money = (row: BudgetRow) => moneyOf(row.currency, precisions[row.currency] ?? 2)
    const wide = { className: 'max-md:hidden' }
    const figure = 'text-right max-sm:hidden [&>div]:justify-end'
    return [
      {
        id: 'name',
        header: 'Бюджет',
        size: 320,
        cell: ({ row: { original: row } }) => (
          <div className="flex flex-col gap-0.5">
            <Link
              href={`/p/finance/budgets/${row.id}`}
              className="truncate rounded-sm font-medium text-ink-1 underline-offset-2 group-hover/row:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:text-brand"
            >
              {row.name}
            </Link>
            <span className="truncate text-12 text-ink-3">
              {row.project.isFund ? 'BBM в целом' : row.project.name}
            </span>
            <span className="truncate text-12 text-ink-3 md:hidden">
              {periodText(row.startsOn, row.endsOn)}
            </span>
          </div>
        ),
      },
      {
        id: 'state',
        header: 'Состояние',
        size: 130,
        cell: ({ row: { original: row } }) => (
          <KpiChip tone={row.state === 'in_approval' ? 'warn' : 'neutral'}>
            {STATE_WORDS[row.state]}
          </KpiChip>
        ),
      },
      {
        id: 'period',
        header: 'Период',
        size: 230,
        meta: wide,
        cell: ({ row: { original: row } }) => periodText(row.startsOn, row.endsOn),
      },
      {
        id: 'author',
        header: 'Автор бюджета',
        size: 180,
        meta: wide,
        cell: ({ row: { original: row } }) => row.author.name,
      },
      {
        id: 'total',
        header: 'Сумма',
        size: 150,
        meta: { className: figure },
        cell: ({ row: { original: row } }) => {
          const total = row.draft?.total ?? row.limit
          return total === null ? '—' : <Amount size="s" text={money(row).text(BigInt(total))} />
        },
      },
      {
        id: 'undistributed',
        header: 'Не распределено',
        size: 150,
        meta: { className: figure },
        cell: ({ row: { original: row } }) =>
          row.draft === null ? (
            '—'
          ) : (
            <Amount size="s" text={money(row).text(BigInt(row.draft.undistributed))} />
          ),
      },
    ]
  }, [precisions])
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack's table is not memoizable, as in every register here
  const reactTable = useReactTable({
    data: budgets,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.id),
  })
  return (
    <section
      aria-label="Список бюджетов"
      className={cn(
        'rounded-lg border border-line bg-panel px-4 py-2',
        LEDGER_TABLE,
        '[&_td>div]:overflow-visible',
      )}
    >
      <DataTable
        paginated={false}
        emptyTitle="Бюджетов пока нет"
        emptyDescription={
          mayCreate
            ? 'Нажмите «Создать»: назовите бюджет, выберите проект и период.'
            : 'Бюджет создаёт финансовая роль или администратор.'
        }
        table={{
          reactTable,
          refineCore: {
            tableQuery: { isLoading: false, data: { data: budgets, total: budgets.length } },
            currentPage: 1,
            setCurrentPage: () => undefined,
            pageCount: 1,
            pageSize: budgets.length,
            setPageSize: () => undefined,
          },
        }}
        rowProps={() => ({ className: 'group/row border-line hover:bg-raised' })}
      />
    </section>
  )
}
