'use client'

import { Refine, type DataProvider, type HttpError } from '@refinedev/core'
import routerProvider from '@refinedev/nextjs-router'
import { useTable } from '@refinedev/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import Link from 'next/link'
import React from 'react'

import { Amount } from '@/ui/amount'
import { useIsMobile } from '@/ui/hooks/use-mobile'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { KpiChip } from '@/ui/kpi-tile'
import { RankedBars } from '@/ui/ranked-bars'
import { cn } from '@/ui/utils'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetHead,
  LEDGER_TABLE,
  useLastShown,
} from '../../FinanceSheet'
import { SegmentedTabs } from '../../SegmentedTabs'

/**
 * F5 «Куда ушли деньги» (spec 584 EARS-716…718) as the kit's ranked bar list
 * (#703: the owner's pick replaces #585's treemap with the ranked bars of
 * `design-source/finance/visual-language/`). A row opens the line's operations
 * in a Sheet, as the whitelist's
 * List row (the Refine `data-table` block) — the same read-only Refine context
 * «Курс против рынка» runs its tables in.
 */

export type BreakdownRowView = {
  key: string
  date: string
  purpose: string
  project: string
  counterparty: string
  own: string
  value: string
  provisional: boolean
  href: string | null
}

export type BreakdownLineView = {
  key: string
  name: string
  value: string
  /** `value` with its kopecks — what the drill-down's rows add up to (EARS-718). */
  total: string
  amount: number | null
  share: string | null
  provisional: boolean
  exchange: boolean
  /** The entity's lifetime hue slot (0–2), or null for a neutral line. */
  slot: number | null
  rows: BreakdownRowView[]
}

export type BreakdownGroupingView = {
  lines: BreakdownLineView[]
  total: string
  addsUp: boolean
}

export type BreakdownProps = {
  groupings: Record<'project' | 'category' | 'counterparty', BreakdownGroupingView>
  periodCaption: string
}

const TABS = [
  { value: 'project', label: 'Проекты' },
  { value: 'category', label: 'Категории' },
  { value: 'counterparty', label: 'Контрагенты' },
] as const

const BUDGET_RESOURCE = 'finance-budget-dashboard'

async function readOnly(): Promise<never> {
  const error: HttpError = {
    statusCode: 405,
    message: 'Бюджет BBM только читается: его строки считает сервер.',
  }
  throw error
}

const dataProvider: DataProvider = {
  getApiUrl: () => '/p/finance/reports/budget',
  getList: readOnly,
  getOne: readOnly,
  create: readOnly,
  update: readOnly,
  deleteOne: readOnly,
}

export function BudgetBreakdown(props: BreakdownProps) {
  return (
    <Refine
      dataProvider={dataProvider}
      routerProvider={routerProvider}
      options={{ disableTelemetry: true }}
    >
      <Breakdown {...props} />
    </Refine>
  )
}

/** Identity colours of the three largest lines over the budget's lifetime; others neutral. */
const SLOTS = ['var(--chart-7)', 'var(--chart-8)', 'var(--chart-9)']
const REST = 'var(--chart-10)'
const HATCH = 'repeating-linear-gradient(45deg, var(--chart-11) 0 2px, transparent 2px 5px)'

function Breakdown({ groupings, periodCaption }: BreakdownProps) {
  const [tab, setTab] = React.useState<(typeof TABS)[number]['value']>('category')
  const [open, setOpen] = React.useState<BreakdownLineView | null>(null)
  const shown = useLastShown(open)
  const grouping = groupings[tab]
  const tabLabel = TABS.find((t) => t.value === tab)!.label
  return (
    <div>
      <SegmentedTabs label="Разрез" value={tab} options={TABS} onChange={setTab} />
      {grouping.lines.length === 0 ? (
        <p className="mt-4 text-13 text-ink-3">За период расходов нет.</p>
      ) : (
        <>
          <RankedBars
            className="mt-3"
            label="Куда ушли деньги"
            data-testid="budget-breakdown-rows"
            onSelect={(key) => setOpen(grouping.lines.find((line) => line.key === key) ?? null)}
            rows={grouping.lines.map((line) => ({
              key: line.key,
              name: line.name,
              value: line.value,
              withheld: line.amount === null,
              share: line.share,
              magnitude: line.amount ?? 0,
              color: line.slot === null ? REST : (SLOTS[line.slot] ?? REST),
              fill: line.exchange ? HATCH : undefined,
              minor: line.exchange,
              mark: line.provisional ? <ProvisionalMark /> : undefined,
            }))}
          />
          <p className="mt-3 text-12 text-ink-3">
            {grouping.addsUp ? (
              <>
                Строки, включая курсовой результат, складываются в потрачено за период:{' '}
                <b className="font-medium whitespace-nowrap text-ink-1">{grouping.total}</b>.
              </>
            ) : (
              'Часть строк не посчитана, поэтому итог разреза не показан.'
            )}
          </p>
        </>
      )}
      <FinanceSheet
        open={open !== null}
        onOpenChange={(value) => !value && setOpen(null)}
        width="records"
      >
        {shown !== null && (
          <>
            <FinanceSheetHead title={shown.name} description={`${tabLabel} · ${periodCaption}`}>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-13 text-ink-2">
                <Amount
                  text={shown.value}
                  withheld={shown.amount === null}
                  size="xl"
                  className={shown.amount === null ? undefined : 'text-ink-1'}
                />
                {shown.share !== null && <span>{shown.share}% потраченного</span>}
                {shown.provisional && <ProvisionalMark />}
              </div>
            </FinanceSheetHead>
            <FinanceSheetBody className="pt-2">
              <OperationsTable line={shown} />
            </FinanceSheetBody>
          </>
        )}
      </FinanceSheet>
    </div>
  )
}

function ProvisionalMark() {
  return <KpiChip tone="warn">предварительно</KpiChip>
}

/** Amount columns sit on the right edge, digits under digits — as «Курс против рынка» does. */
function Right({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('w-full text-right tabular-nums', className)}>{children}</div>
}

/**
 * The drill-down's columns (#702 defect 2). The List block lays its table out
 * fixed at each column's `size` (TanStack's default is 150 px), so the sizes are
 * the layout: they must add up to no more than the sheet's table — ~660 px inside
 * the 45rem sheet, ~265 px inside the narrowest (320-px) phone — or the table runs
 * out of the sheet and is clipped. A wider sheet spreads the spare room over the
 * columns. Project and counterparty ride under the purpose as one quiet line rather
 * than as two more columns; on a phone the date joins them and the own amount goes
 * under the value, on every row as the column has it, leaving the purpose and the amount. Amounts wrap rather than truncate: an ellipsis
 * would hide digits, not a label. `total` closes the amount column (the rows add up
 * to it, EARS-718); null draws no footer. `own: false` drops the own-currency column:
 * operations all made in the reporting currency would print every amount twice.
 */
export function operationColumns(
  exchange: boolean,
  narrow: boolean,
  { total = null, own: withOwn = true }: { total?: string | null; own?: boolean } = {},
): ColumnDef<BreakdownRowView>[] {
  const details = (row: BreakdownRowView) =>
    [narrow ? row.date : null, ...(exchange ? [] : [row.project, row.counterparty])]
      .filter((part) => part !== null && part !== '—')
      .join(' · ')
  const operation: ColumnDef<BreakdownRowView> = {
    id: 'purpose',
    header: 'Назначение',
    size: narrow ? 120 : exchange ? 360 : 240,
    cell: ({ row: { original: row } }) => {
      const line = details(row)
      return (
        <div className="min-w-0">
          {row.href === null ? (
            <div className="truncate">{row.purpose}</div>
          ) : (
            <Link
              href={row.href}
              className="block truncate text-brand underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
            >
              {row.purpose}
            </Link>
          )}
          {line !== '' && <div className="truncate text-12 text-ink-3">{line}</div>}
        </div>
      )
    },
  }
  const value: ColumnDef<BreakdownRowView> = {
    id: 'value',
    header: () => <Right>{exchange ? 'Результат' : withOwn ? 'В валюте итога' : 'Сумма'}</Right>,
    size: 140,
    cell: ({ row: { original: row } }) => (
      <Right>
        <div className="font-medium break-words">{row.value}</div>
        {narrow && !exchange && withOwn && row.own !== '' && (
          <div className="text-12 break-words text-ink-3">{row.own}</div>
        )}
        {row.provisional && (
          <div>
            <ProvisionalMark />
          </div>
        )}
      </Right>
    ),
  }
  if (total !== null) {
    value.footer = () => <Right className="font-semibold break-words">{total}</Right>
    if (narrow) operation.footer = () => 'Итого'
  }
  if (narrow) return [operation, value]
  const date: ColumnDef<BreakdownRowView> = {
    id: 'date',
    header: 'Дата',
    size: 90,
    accessorKey: 'date',
    cell: ({ row: { original: row } }) => <span className="text-ink-2">{row.date}</span>,
    footer: total === null ? undefined : () => 'Итого',
  }
  if (exchange || !withOwn) return [date, operation, value]
  const own: ColumnDef<BreakdownRowView> = {
    id: 'own',
    header: () => <Right>В валюте операции</Right>,
    size: 140,
    cell: ({ row: { original: row } }) => (
      <Right>
        <div className="break-words text-ink-2">{row.own}</div>
      </Right>
    ),
  }
  return [date, operation, own, value]
}

/** Whether the operation's own amount says anything its value does not. */
function ownDiffers(row: BreakdownRowView): boolean {
  return row.own !== '' && row.own !== row.value
}

function OperationsTable({ line }: { line: BreakdownLineView }) {
  const { rows, exchange, total, amount } = line
  const narrow = useIsMobile()
  const columns = React.useMemo(
    () =>
      operationColumns(exchange, narrow, {
        total: amount === null || rows.length < 2 ? null : total,
        own: rows.some(ownDiffers),
      }),
    [rows, exchange, narrow, total, amount],
  )
  const table = useTable<BreakdownRowView, HttpError>({
    columns,
    data: rows,
    getRowId: (row) => row.key,
    refineCoreProps: {
      resource: BUDGET_RESOURCE,
      pagination: { mode: 'off' },
      filters: { mode: 'off' },
      sorters: { mode: 'off' },
      queryOptions: { enabled: false },
    },
  })
  return (
    <div className={LEDGER_TABLE}>
      <DataTable
        table={table}
        paginated={false}
        emptyTitle="Операций нет"
        emptyDescription="За период у строки нет операций."
      />
    </div>
  )
}
