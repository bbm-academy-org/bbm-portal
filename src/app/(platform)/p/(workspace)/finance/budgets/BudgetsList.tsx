'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import Link from 'next/link'
import React from 'react'

import { Amount } from '@/ui/amount'
import { KpiChip } from '@/ui/kpi-tile'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import { LEDGER_TABLE } from '../FinanceSheet'

import { moneyOf, periodText, STATE_TONES, STATE_WORDS, type BudgetRow } from './board-view'

/** The state of the budget; a draft whose vote was cancelled with nothing in force says that too. */
function StateChips({ row: { state, draft } }: { row: BudgetRow }) {
  // Only a vote cancelled with nothing in force leaves a budget in this state without its draft.
  const cancelled = state === 'draft' && draft === null
  return (
    <span className="flex flex-wrap gap-1">
      <KpiChip tone={STATE_TONES[state]}>{STATE_WORDS[state]}</KpiChip>
      {cancelled && <KpiChip tone="neutral">Голосование отменено</KpiChip>}
    </span>
  )
}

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
    const totalOf = (row: BudgetRow) => {
      const total = row.draft?.total ?? row.limit
      return total === null ? '—' : <Amount size="s" text={money(row).text(BigInt(total))} />
    }
    const restOf = (row: BudgetRow) => {
      const rest = row.draft?.undistributed ?? row.undistributed
      return rest === null ? '—' : <Amount size="s" text={money(row).text(BigInt(rest))} />
    }
    const wide = { className: 'max-lg:hidden' }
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
              className="rounded-sm sm:line-clamp-2 font-medium break-words whitespace-normal text-ink-1 underline-offset-2 group-hover/row:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:text-brand"
            >
              {row.name}
            </Link>
            <span className="truncate text-12 text-ink-3">
              {row.project.isFund ? 'BBM в целом' : row.project.name}
            </span>
            <span className="truncate text-12 text-ink-3 lg:hidden">
              {periodText(row.startsOn, row.endsOn)}
            </span>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 text-13 sm:hidden">
              <dt className="text-ink-2">Сумма</dt>
              <dd className="text-right">{totalOf(row)}</dd>
              <dt className="text-ink-2">Не распределено</dt>
              <dd className="text-right">{restOf(row)}</dd>
            </dl>
            <span className="mt-1 sm:hidden">
              <StateChips row={row} />
            </span>
          </div>
        ),
      },
      {
        id: 'state',
        header: 'Состояние',
        size: 130,
        meta: { className: 'max-sm:hidden' },
        cell: ({ row: { original: row } }) => <StateChips row={row} />,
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
        cell: ({ row: { original: row } }) => totalOf(row),
      },
      {
        id: 'undistributed',
        header: 'Не распределено',
        size: 150,
        meta: { className: figure },
        cell: ({ row: { original: row } }) => restOf(row),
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
        // The kit's widths add up to more than a laptop has: the money would scroll away.
        '[&_table]:min-w-0! [&_:is(th,td)]:w-auto! lg:[&_table]:min-w-[44rem]!',
        'sm:[&_:is(th,td):nth-child(1)]:w-[34%]! lg:[&_:is(th,td):nth-child(1)]:w-[26%]!',
        'lg:[&_:is(th,td):nth-child(3)]:w-[21%]!',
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
