'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import Link from 'next/link'
import React from 'react'

import { markedName } from '@/lib/finance/approval/words'
import { Amount } from '@/ui/amount'
import { KpiChip } from '@/ui/kpi-tile'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import { LEDGER_TABLE } from '../FinanceSheet'
import { longDate } from '../reports/budget/budget-view'

import {
  cancelledWord,
  moneyOf,
  periodText,
  STATE_TONES,
  STATE_WORDS,
  type BudgetRow,
  type Money,
} from './board-view'
import { daysText } from './vote-view'

/** The state, that a vote was cancelled, and how long an open one has been open (EARS-1045). */
function StateCell({ row: { state, voteWithdrawnAt, vote } }: { row: BudgetRow }) {
  const cancelled = cancelledWord(voteWithdrawnAt)
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex flex-wrap gap-1">
        <KpiChip tone={STATE_TONES[state]}>{STATE_WORDS[state]}</KpiChip>
        {cancelled !== undefined && <KpiChip tone="neutral">{cancelled}</KpiChip>}
      </span>
      {vote !== null && (
        <span className="text-12 whitespace-normal text-ink-2">
          {vote.openDays === 0
            ? 'Голосование открыто сегодня'
            : `Голосование открыто ${daysText(vote.openDays)}`}
        </span>
      )}
    </div>
  )
}

/** Whose word an open vote waits for, in short; the board has it by article (EARS-1045). */
function Waits({ vote }: { vote: BudgetRow['vote'] }) {
  if (vote === null) return null
  return (
    <ul
      aria-label="Чего ждёт голосование"
      className="flex flex-col gap-0.5 text-13 whitespace-normal"
    >
      {vote.tooFew && (
        <li className="font-medium break-words text-warn">
          Голосов действующих участников не хватит
        </li>
      )}
      {vote.waits.map(({ who, what }) => (
        <li key={`${who}${what}`} className="break-words text-ink-2">
          {who !== null && (
            <>
              <span className="font-medium text-ink-1">{who}</span>:{' '}
            </>
          )}
          {what}
        </li>
      ))}
    </ul>
  )
}

/** The full sum leads, the same in every state; what has become of it stands under it, muted. */
function Sum({ row, money }: { row: BudgetRow; money: Money }) {
  const { total, inForce, inVote, undistributed, voteWithdrawnAt } = row
  const parts = [
    { label: 'в силе', whole: 'вся в силе', amount: inForce, tone: 'text-pos' },
    { label: 'на голосовании', whole: 'вся на голосовании', amount: inVote, tone: 'text-ink-1' },
    {
      label: 'не распределено',
      whole: null,
      amount: undistributed ?? '0',
      tone: 'text-ink-2',
    },
  ].filter(({ amount }) => BigInt(amount) > 0n)
  return (
    // Its line is taller than the name's: raised, both stand on one line.
    <div className="-mt-1 flex flex-col items-end gap-0.5 text-right">
      <Amount
        size="l"
        text={money.text(BigInt(total))}
        className={row.state === 'closed' ? 'text-ink-2' : 'text-ink-1'}
      />
      {parts.map(({ label, whole, amount, tone }) => (
        <span key={label} className="text-12 whitespace-nowrap text-ink-2 tabular-nums">
          {amount === total && whole !== null ? (
            whole
          ) : (
            <>
              {label} <span className={cn('font-medium', tone)}>{money.text(BigInt(amount))}</span>
            </>
          )}
        </span>
      ))}
      {voteWithdrawnAt !== null && inForce === '0' && (
        <span className="text-12 text-ink-2">ничего не в силе</span>
      )}
    </div>
  )
}

/** The overall limit of BBM, read only: a vote on it comes with #774. */
export type OverallLimit = { amount: string; currency: string; startsOn: string }

function LimitLine({
  limit,
  precisions,
}: {
  limit: OverallLimit | null
  precisions: Record<string, number>
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5">
      <h2 className="text-13 font-semibold text-ink-1">Общий лимит BBM</h2>
      {limit === null ? (
        <span className="text-13 text-ink-2">не задан</span>
      ) : (
        <>
          <KpiChip tone="good">Действует</KpiChip>
          <span className="text-12 text-ink-2">с {longDate(limit.startsOn)}</span>
          <Amount
            size="l"
            text={moneyOf(limit.currency, precisions[limit.currency] ?? 2).text(
              BigInt(limit.amount),
            )}
            className="ml-auto text-ink-1"
          />
        </>
      )}
    </div>
  )
}

/** Every budget with its state, its money and what its open vote waits for (EARS-1045). */
export function BudgetsList({
  budgets,
  limit,
  precisions,
  mayCreate,
}: {
  budgets: BudgetRow[]
  limit: OverallLimit | null
  precisions: Record<string, number>
  mayCreate: boolean
}) {
  const columns = React.useMemo<ColumnDef<BudgetRow>[]>(() => {
    const sumOf = (row: BudgetRow) => (
      <Sum row={row} money={moneyOf(row.currency, precisions[row.currency] ?? 2)} />
    )
    return [
      {
        id: 'name',
        header: 'Бюджет',
        size: 320,
        cell: ({ row: { original: row } }) => (
          <div className="flex flex-col gap-0.5">
            <Link
              href={`/p/finance/budgets/${row.id}`}
              className={cn(
                'rounded-sm sm:line-clamp-2 text-14 font-medium break-words whitespace-normal underline-offset-2 group-hover/row:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:text-brand',
                row.state === 'closed' ? 'text-ink-2' : 'text-ink-1',
              )}
            >
              {row.name}
            </Link>
            <span className="text-12 break-words whitespace-normal text-ink-3">
              {row.project.isFund ? 'BBM в целом' : row.project.name},{' '}
              {periodText(row.startsOn, row.endsOn)}
            </span>
            <span className="text-12 break-words whitespace-normal text-ink-3">
              Автор бюджета: {markedName(row.author)}
            </span>
            <div className="mt-2 flex flex-col gap-2 sm:hidden">
              <div className="flex items-start justify-between gap-3">
                <StateCell row={row} />
                {sumOf(row)}
              </div>
            </div>
            <div className="mt-1 lg:hidden">
              <Waits vote={row.vote} />
            </div>
          </div>
        ),
      },
      {
        id: 'state',
        header: 'Состояние',
        size: 180,
        meta: { className: 'max-sm:hidden' },
        cell: ({ row: { original: row } }) => <StateCell row={row} />,
      },
      {
        id: 'waits',
        header: 'Чего ждёт',
        size: 420,
        meta: { className: 'max-lg:hidden' },
        cell: ({ row: { original: row } }) => <Waits vote={row.vote} />,
      },
      {
        id: 'total',
        header: 'Сумма',
        size: 200,
        meta: { className: 'text-right max-sm:hidden [&>div]:justify-end' },
        cell: ({ row: { original: row } }) => sumOf(row),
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
        '[&_td>div]:overflow-visible [&_td]:align-top',
        // Below sm a row is a card: no heads over it, and its sum ends where the limit does.
        'max-sm:[&_thead]:hidden max-sm:[&_td:first-child]:pr-0!',
        // The kit's widths add up to more than a laptop has: the money would scroll away.
        '[&_table]:min-w-0! [&_:is(th,td)]:w-auto!',
        'sm:[&_:is(th,td):nth-child(1)]:w-[44%]! lg:[&_:is(th,td):nth-child(1)]:w-[30%]!',
        'lg:[&_:is(th,td):nth-child(2)]:w-[18%]! lg:[&_:is(th,td):nth-child(3)]:w-[34%]!',
      )}
    >
      <LimitLine limit={limit} precisions={precisions} />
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
