'use client'

import type { HttpError } from '@refinedev/core'
import { useTable } from '@refinedev/react-table'
import type { Column, ColumnDef } from '@tanstack/react-table'
import React from 'react'

import { Amount } from '@/ui/amount'
import { KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { DataTableSorter } from '@/ui/refine-ui/data-table/data-table-sorter'

import { LEDGER_TABLE } from '../FinanceSheet'
import { LIABILITIES_RESOURCE } from './constants'
import type { RequestBoardReferences, RequestsSnapshot } from './request-board-contract'
import { currencyPrecision } from './request-board-model'
import { formatOriginalMoney } from './request-queue-model'
import { requestAmountTotals } from './request-table-model'

const PAGE_SIZE = 25

type LiabilityRow = RequestsSnapshot['liabilities'][number] & { id: string }

/**
 * «Обязательства» (EARS-527) — what BBM currently owes its members.
 *
 * IT IS A VIEW BESIDE THE BOARD, NOT A FIFTH COLUMN, and the wireframe says why
 * in one line: this is a state of the accounts, not a stage of a request. A
 * member is owed money because of requests that are already `posted` — putting
 * the debt on the board would mix a balance into a queue.
 *
 * REUSE (#388 wave 3). A register of records is the whitelist's List block
 * (`docs/design/ui-whitelist.md` → «List»), so this panel no longer hand-builds
 * a `<Table>` out of `@/ui` primitives either: it declares two columns and the
 * block does the rest — head, rows, pager, and the
 * totals row that answers the one question a debt register exists for, «сколько
 * всего мы должны».
 */
export function LiabilityPanel({
  liabilities,
  references,
}: {
  liabilities: RequestsSnapshot['liabilities']
  references: RequestBoardReferences
}) {
  const totals = React.useMemo(
    () =>
      requestAmountTotals(
        liabilities.map((liability) => ({
          amount: liability.balance,
          currency: liability.currency,
        })),
      ),
    [liabilities],
  )

  const totalTexts = React.useMemo(
    () =>
      totals.map((total) =>
        formatOriginalMoney(
          total.amount,
          total.currency,
          currencyPrecision(references.currencies, total.currency),
        ),
      ),
    [references.currencies, totals],
  )
  const members = new Set(liabilities.map((liability) => liability.memberId)).size

  const columns = React.useMemo<ColumnDef<LiabilityRow>[]>(
    () => [
      {
        id: 'memberName',
        accessorKey: 'memberName',
        // Both widths fit a phone's panel: a wider pair scrolls, and the debt leaves the screen.
        size: 130,
        header: ({ column }: { column: Column<LiabilityRow> }) => (
          <>
            Участник
            <DataTableSorter
              column={column}
              title="Сортировать по участнику"
              aria-label="Сортировать по участнику"
            />
          </>
        ),
        footer: () => <span className="font-medium">Итого</span>,
        cell: ({ row }) => <span className="font-medium">{row.original.memberName}</span>,
      },
      {
        id: 'balance',
        accessorKey: 'balance',
        size: 130,
        header: () => <div className="w-full text-right">Долг</div>,
        footer: () => (
          <div className="text-right">
            {totalTexts.length === 0
              ? '—'
              : totalTexts.map((text) => (
                  <div key={text}>
                    <Amount text={text} size="s" className="font-semibold" />
                  </div>
                ))}
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-right">
            <Amount
              size="s"
              text={formatOriginalMoney(
                row.original.balance,
                row.original.currency,
                currencyPrecision(references.currencies, row.original.currency),
              )}
            />
          </div>
        ),
      },
    ],
    [references.currencies, totalTexts],
  )

  const table = useTable<LiabilityRow, HttpError>({
    columns,
    refineCoreProps: { resource: LIABILITIES_RESOURCE, pagination: { pageSize: PAGE_SIZE } },
  })

  if (liabilities.length === 0) {
    return (
      <section aria-label="Обязательства">
        <p className="rounded-md border border-dashed border-line-strong px-3.5 py-2.5 text-13 text-ink-3">
          <span className="font-medium text-ink-1">Долгов перед участниками нет</span> — все траты
          со своих средств уже возмещены.
        </p>
      </section>
    )
  }

  return (
    <section aria-label="Обязательства" className="grid grid-cols-12 items-start gap-3">
      <KpiTile
        className="col-span-12 md:col-span-5 lg:col-span-4 xl:col-span-3"
        label="Всего обязательств"
        value={
          totalTexts.length === 0 ? (
            <Amount text="—" size="xl" tone="none" />
          ) : (
            totalTexts.map((text) => (
              <div key={text}>
                <Amount text={text} size="xl" className="text-ink-1" />
              </div>
            ))
          )
        }
        notes={[`участников с долгом: ${members}`]}
      />
      <Panel
        // The card is as narrow as its two short columns; a wider one is mostly empty.
        className="col-span-12 md:col-span-7 lg:col-span-5 2xl:col-span-4 min-[137.5rem]:col-span-3"
        title="Кому BBM должен"
        titleId="liabilities-heading"
        sub="по участникам и валютам"
        bodyClassName="pt-1.5"
      >
        <div className={LEDGER_TABLE}>
          <DataTable
            table={table}
            // A register that fits one page has nothing to page through.
            paginated={liabilities.length > PAGE_SIZE}
          />
        </div>
      </Panel>
    </section>
  )
}
