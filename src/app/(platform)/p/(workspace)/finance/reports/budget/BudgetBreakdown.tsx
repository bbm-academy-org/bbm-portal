'use client'

import { Refine, type DataProvider, type HttpError } from '@refinedev/core'
import routerProvider from '@refinedev/nextjs-router'
import { useTable } from '@refinedev/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import Link from 'next/link'
import React from 'react'

import { useIsMobile } from '@/ui/hooks/use-mobile'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { KpiChip } from '@/ui/kpi-tile'
import { RankedBars } from '@/ui/ranked-bars'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/ui/sheet'
import { Tabs, TabsList, TabsTrigger } from '@/ui/tabs'
import { cn } from '@/ui/utils'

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
  const grouping = groupings[tab]
  const tabLabel = TABS.find((t) => t.value === tab)!.label.toLowerCase()
  return (
    <div>
      <Tabs value={tab} onValueChange={(value) => setTab(value as typeof tab)}>
        {/* The language's segmented control (`.seg` of the vendored ds.css), the same
            filled accent the currency and period switches use — on the kit's Tabs, so
            the roving focus and arrow keys stay. */}
        <TabsList
          aria-label="Разрез"
          className="h-auto gap-px overflow-hidden rounded-md border border-line bg-line p-0"
        >
          {TABS.map((t) => (
            <TabsTrigger
              key={t.value}
              value={t.value}
              className="h-auto rounded-none border-0 bg-panel px-2.5 py-1 text-13 font-normal text-ink-2 hover:bg-raised hover:text-ink-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset data-active:bg-primary data-active:text-primary-foreground data-active:shadow-none dark:data-active:border-0 dark:data-active:bg-primary dark:data-active:text-primary-foreground"
            >
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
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
      <Sheet open={open !== null} onOpenChange={(value) => !value && setOpen(null)}>
        {/* #702: the kit's `data-[side=right]:sm:max-w-sm` outranks a bare `sm:max-w-2xl`, so
            the sheet stayed 384 px and clipped the table; the width is set on the same variant. */}
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          {open !== null && (
            <>
              <SheetHeader className="pr-12">
                <SheetDescription>
                  Операции · {tabLabel} · {periodCaption}
                </SheetDescription>
                <SheetTitle>{open.name}</SheetTitle>
                <SheetDescription>
                  {open.value}
                  {open.share !== null && ` · ${open.share}% потраченного`}
                  {open.provisional && <ProvisionalMark />}
                </SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-4">
                <OperationsTable rows={open.rows} exchange={open.exchange} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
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
 * the layout: they must add up to no more than the sheet's table — ~620 px inside
 * the `sm:max-w-2xl` sheet, ~270 px inside the narrowest (320-px) phone — or the
 * table runs out of the sheet and is clipped. A wider sheet spreads the spare room
 * over the columns. Project and counterparty ride under the purpose as one muted
 * line rather than as two more columns; on a phone the date and the own amount
 * join them, leaving the purpose and the amount in `B`. Amounts wrap rather than
 * truncate: an ellipsis would hide digits, not a label.
 */
export function operationColumns(
  exchange: boolean,
  narrow: boolean,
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
              className="block truncate underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.purpose}
            </Link>
          )}
          {line !== '' && <div className="truncate text-xs text-muted-foreground">{line}</div>}
        </div>
      )
    },
  }
  const value: ColumnDef<BreakdownRowView> = {
    id: 'value',
    header: () => <Right>{exchange ? 'Результат' : 'В валюте бюджета'}</Right>,
    size: 140,
    cell: ({ row: { original: row } }) => (
      <Right>
        <div className="font-medium break-words">{row.value}</div>
        {narrow && !exchange && row.own !== '' && row.own !== row.value && (
          <div className="text-xs break-words text-muted-foreground">{row.own}</div>
        )}
        {row.provisional && (
          <div>
            <ProvisionalMark />
          </div>
        )}
      </Right>
    ),
  }
  if (narrow) return [operation, value]
  const date: ColumnDef<BreakdownRowView> = {
    id: 'date',
    header: 'Дата',
    size: 90,
    accessorKey: 'date',
  }
  if (exchange) return [date, operation, value]
  const own: ColumnDef<BreakdownRowView> = {
    id: 'own',
    header: () => <Right>Сумма</Right>,
    size: 130,
    cell: ({ row: { original: row } }) => (
      <Right>
        <div className="break-words">{row.own}</div>
      </Right>
    ),
  }
  return [date, operation, own, value]
}

function OperationsTable({ rows, exchange }: { rows: BreakdownRowView[]; exchange: boolean }) {
  const narrow = useIsMobile()
  const columns = React.useMemo(() => operationColumns(exchange, narrow), [exchange, narrow])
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
    <DataTable
      table={table}
      paginated={false}
      emptyTitle="Операций нет"
      emptyDescription="За период у строки нет операций."
    />
  )
}
