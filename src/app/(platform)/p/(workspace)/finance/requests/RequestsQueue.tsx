'use client'

import type { HttpError } from '@refinedev/core'
import { useTable } from '@refinedev/react-table'
import type { Column, ColumnDef, SortingState, Updater } from '@tanstack/react-table'
import { ChevronDown, ChevronRight } from 'lucide-react'
import React from 'react'

import { Amount } from '@/ui/amount'
import { Badge } from '@/ui/badge'
import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { KpiChip, KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { DataTableSorter } from '@/ui/refine-ui/data-table/data-table-sorter'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/ui/utils'

import { LEDGER_TABLE } from '../FinanceSheet'
import { SegmentedTabs } from '../SegmentedTabs'
import { formatDate, REQUESTS_RESOURCE } from './constants'
import type {
  DisplayCurrencyCode,
  RequestBoardItem,
  RequestBoardReferences,
  RequestsSnapshot,
} from './request-board-contract'
import { currencyPrecision } from './request-board-model'
import {
  DEFAULT_QUEUE_SCOPE,
  DEFAULT_QUEUE_SORT,
  DISPLAY_CURRENCIES,
  EMPTY_QUEUE_FILTERS,
  filterQueueRows,
  formatDisplayMoney,
  formatOriginalMoney,
  isNewInQueue,
  isOverdue,
  latestRequest,
  latestRequestAge,
  missingRateNote,
  newCountLabel,
  parseStoredDisplayCurrency,
  QUEUE_GROUPS,
  QUEUE_PERIODS,
  QUEUE_SCOPES,
  queueAuthors,
  queueGroupRows,
  queueGroupStages,
  queueKpis,
  queueOutcome,
  queuePayee,
  queueRowAct,
  queueRowTitle,
  rateStaleness,
  requestAge,
  requestCountLabel,
  sumInDisplay,
  type QueueAct,
  type QueueFilters,
  type QueuePeriod,
  type QueueScope,
  type QueueSort,
  type QueueSortKey,
  type QueueStage,
  type QueueSum,
  type QueueTier,
} from './request-queue-model'
import { RequestSourceLink } from './RequestSourceLink'
import { useDisplayCurrency, writeDisplayCurrency } from './display-currency-store'
import { bulkGroupOf, bulkLabel, lacksReceipt, type BulkGroup } from './request-sheet-model'

/**
 * THE OWNER'S PAYMENT QUEUE — the default view of `/p/finance/requests`
 * (spec 339 §I, EARS-536…541/549/551/552; issue #550).
 *
 * LAYOUT follows the owner-approved prototype `design-source/finance/RequestPaymentQueue.html`
 * (owner «Го» on BBMP-281, Антон, 2026-11-17) set in the language of
 * `design-source/finance/visual-language/` (#726): the three sums that filter on
 * click and the latest request as one row of tiles; the toolbar that narrows the
 * groups right above them (never above the sums, which it does not touch,
 * EARS-540); then one panel per group, in the order a decision moves a request.
 *
 * Composition decisions kept from the review of PR #562:
 *  - the AMOUNT is always the LAST column and the group's sum stands over it on
 *    the same right edge; the row act (or what closed the request) sits before it;
 *  - a group shows the act column only when it has an act, and a closed group
 *    shows what the archive is read for instead: the payment date, the reason;
 *  - where the panel is too narrow for the columns a row is ONE stacked cell
 *    (when · who → payee · what) beside the amount and its act.
 *
 * ONE MOMENT, ONE ORDER. The rows are the screen's ONE snapshot read (the same
 * object the chrome, the board and the sheet read), handed to each group's
 * block as its data; one sort state drives every group (EARS-539), one display
 * currency every amount and every sum (EARS-549). The conversion itself was
 * done on the server (`queue-display.ts`) — this file adds exact values up and
 * formats them, nothing more.
 *
 * NOTHING HERE IS A BOUNDARY: a row act is offered to `finance-approve` only,
 * and the module refuses it to anyone else however it is reached (EARS-541).
 */
export type RequestsQueueProps = {
  requests: readonly RequestBoardItem[]
  references: RequestBoardReferences
  canApprove: boolean
  fx: RequestsSnapshot['fx']
  onOpen: (request: RequestBoardItem) => void
  onAct: (request: RequestBoardItem, act: QueueAct) => void
  /** «Отметить все N как оплаченные…» / «…как возвращённые…» on a group header (EARS-547) — the rows it shows. */
  onBulk?: (group: BulkGroup, rows: RequestBoardItem[]) => void
}

// ── the phone layout switch ─────────────────────────────────────────────────

/**
 * Below 1200 px a row is drawn as one stacked cell: beside the sidebar that leaves
 * under ~940 px of panel, where the columns' fixed ones squeeze «На что» to a word.
 * From 2200 px two panels of full columns stand side by side. External stores,
 * because the screen also renders where `matchMedia` does not exist (the unit
 * stand) — there it is simply the wide, one-column layout.
 */
function useMedia(query: string): boolean {
  const subscribe = React.useCallback(
    (listener: () => void) => {
      if (typeof window.matchMedia !== 'function') return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', listener)
      return () => list.removeEventListener('change', listener)
    },
    [query],
  )
  return React.useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  )
}

const NARROW_QUERY = '(max-width: 1199px)'
const PAIRED_QUERY = '(min-width: 2200px)'

/** The group the reader decides on first, beside everything that follows from it. */
const LEADING_STAGES: readonly QueueStage[] = ['decide', 'paid']

// ── formatting ──────────────────────────────────────────────────────────────

const FILED_DAY = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: 'numeric',
  month: 'short',
})
const FILED_YEAR = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', year: 'numeric' })

/** «16 нояб.», with the year only when it is not this year — the prototype's date. */
function filedDay(iso: string, now: Date): string {
  const instant = new Date(iso)
  const year = FILED_YEAR.format(instant)
  return year === FILED_YEAR.format(now)
    ? FILED_DAY.format(instant)
    : `${FILED_DAY.format(instant)} ${year}`
}

/** A calendar date («2026-10-29») read as that Moscow day. */
function calendarDay(date: string, now: Date): string {
  return filedDay(`${date}T12:00:00+03:00`, now)
}

function SumText({
  sum,
  currency,
  className,
}: {
  sum: QueueSum
  currency: DisplayCurrencyCode
  className?: string
}) {
  const note = missingRateNote(sum.missing)
  return (
    <span className="inline-flex flex-wrap items-baseline justify-end gap-x-2">
      {note === null ? null : (
        <span className="text-12 font-normal whitespace-nowrap text-ink-3">{note}</span>
      )}
      <Amount
        text={sum.amount === null ? '—' : formatDisplayMoney(sum.amount, currency)}
        className={className}
      />
    </span>
  )
}

const ACT_LABEL: Record<QueueAct, string> = {
  approve: 'Одобрить',
  'mark-paid': 'Отметить оплату',
  'mark-reimbursed': 'Отметить возврат',
}

/** The row act names its row — ten «Одобрить» buttons tell a screen reader nothing. */
function actAccessibleName(act: QueueAct, id: number): string {
  if (act === 'approve') return `Одобрить заявку №${id}`
  if (act === 'mark-paid') return `Отметить оплату заявки №${id}`
  return `Отметить возврат по заявке №${id}`
}

const SORTER_LABEL: Record<QueueSortKey, string> = {
  filed: 'Сортировать по дате подачи',
  author: 'Сортировать по заявителю',
  payee: 'Сортировать по получателю',
  purpose: 'Сортировать по назначению',
  amount: 'Сортировать по сумме',
}

function Sorter({ column, sortKey }: { column: Column<RequestBoardItem>; sortKey: QueueSortKey }) {
  return (
    <DataTableSorter
      column={column}
      title={SORTER_LABEL[sortKey]}
      aria-label={SORTER_LABEL[sortKey]}
    />
  )
}

// ── the cells ───────────────────────────────────────────────────────────────

/**
 * What every cell reads, handed down through React context and not through the column
 * definitions: TanStack mounts a column's `cell` as a component, so columns rebuilt on
 * each render would remount every row, and the sheet would have no control to give the
 * focus back to when it closes.
 */
type QueueCells = {
  currency: DisplayCurrencyCode
  now: Date
  references: RequestBoardReferences
  onOpen: (request: RequestBoardItem) => void
  onAct: (request: RequestBoardItem, act: QueueAct) => void
}

const QueueCellsContext = React.createContext<QueueCells | null>(null)

function useQueueCells(): QueueCells {
  const cells = React.useContext(QueueCellsContext)
  if (cells === null) throw new Error('A queue cell renders inside RequestsQueue.')
  return cells
}

/** «новая» — the newest submissions are found at a glance (review of #562, UX «последняя заявка»). */
function NewMark({ request }: { request: RequestBoardItem }) {
  const { now } = useQueueCells()
  if (!isNewInQueue(request, now)) return null
  // Filled: a tint sat on the muted date line and read as part of it.
  return <Badge className="h-4 px-1.5 text-11">новая</Badge>
}

function AgeText({ request }: { request: RequestBoardItem }) {
  const { now } = useQueueCells()
  const age = requestAge(request.createdAt, now)
  const overdue = isOverdue(request.stage, age.days)
  return (
    <span
      data-overdue={overdue ? 'true' : undefined}
      className={overdue ? 'font-medium text-neg' : 'text-ink-3'}
    >
      {age.label}
    </span>
  )
}

/**
 * «На что» — what the AUTHOR wrote in bold, the number and the purpose muted
 * under it (`queueRowTitle`). The bold line is the row's named control: the
 * block owns its `TableRow`, so a whole-row click is outside its API (and is
 * what `lint:interaction-states` exists for).
 */
function TitleCell({ request, wrap }: { request: RequestBoardItem; wrap: boolean }) {
  const { onOpen } = useQueueCells()
  const { title, subtitle } = queueRowTitle(request)
  return (
    <div className="min-w-0">
      <Button
        variant="link"
        className={cn(
          'block h-auto max-w-full border-0 p-0 text-left text-13 font-medium text-ink-1',
          wrap ? 'line-clamp-2 whitespace-normal' : 'truncate',
        )}
        aria-label={`Заявка №${request.id}: ${title}`}
        title={title}
        onClick={() => onOpen(request)}
      >
        {title}
      </Button>
      <span className="flex min-w-0 items-center gap-1.5 text-12 text-ink-3">
        <span className="truncate" title={subtitle}>
          {subtitle}
        </span>
        {/* EARS-546: a posted request with no attached document. */}
        {lacksReceipt(request) ? (
          <span className="shrink-0">
            <KpiChip tone="warn">без чека</KpiChip>
          </span>
        ) : null}
      </span>
    </div>
  )
}

function AmountCell({ request }: { request: RequestBoardItem }) {
  const { currency, references } = useQueueCells()
  const shown = request.display[currency]
  const original = formatOriginalMoney(
    request.amount,
    request.currency,
    currencyPrecision(references.currencies, request.currency),
  )
  if (shown.kind === 'no_rate') {
    return (
      <>
        <Amount text={original} size="s" className="font-medium" />
        <span className="block text-12 text-ink-3">нет курса</span>
      </>
    )
  }
  return (
    <>
      <Amount
        text={formatDisplayMoney(BigInt(shown.amount), currency)}
        size="s"
        className="font-medium"
      />
      {request.currency === currency ? null : (
        <span className="block text-12 text-ink-3">{original}</span>
      )}
    </>
  )
}

function ActButton({ request, act }: { request: RequestBoardItem; act: QueueAct }) {
  const { onAct } = useQueueCells()
  return (
    <Button
      variant="outline"
      size="sm"
      className="border-line-strong bg-transparent"
      aria-label={actAccessibleName(act, request.id)}
      onClick={() => onAct(request, act)}
    >
      {ACT_LABEL[act]}
    </Button>
  )
}

/** What closed the request, as the phone's last line: «оплачено 29 окт.», «отказ: …». */
function OutcomeLine({ request }: { request: RequestBoardItem }) {
  const { now } = useQueueCells()
  const outcome = queueOutcome(request)
  if (outcome === null) return null
  const text =
    outcome.kind === 'paid'
      ? `оплачено ${calendarDay(outcome.date, now)}`
      : `отказ: ${outcome.reason}`
  return (
    <span className="block truncate text-12 text-ink-3" title={text}>
      {text}
    </span>
  )
}

/** «Подана»: the day, with the year once it is not the current one. */
function FiledDay({ request }: { request: RequestBoardItem }) {
  const { now } = useQueueCells()
  return <span>{filedDay(request.createdAt, now)}</span>
}

/** The last column of a closed group: the payment date, or the reason in full on hover. */
function OutcomeCell({ request }: { request: RequestBoardItem }) {
  const { now } = useQueueCells()
  const outcome = queueOutcome(request)
  if (outcome === null) return <span className="text-ink-3">—</span>
  if (outcome.kind === 'paid') {
    return <span className="tabular-nums">{calendarDay(outcome.date, now)}</span>
  }
  return (
    <span className="line-clamp-2 whitespace-normal break-words" title={outcome.reason}>
      {outcome.reason}
    </span>
  )
}

// ── the columns of one group ────────────────────────────────────────────────

/**
 * What the column before the amount carries in a group: the row act, the
 * payment date, the refusal reason — or nothing, and then there is no column.
 */
type GroupSlot = 'act' | 'paid' | 'refused' | null

function groupSlot(stage: QueueStage, canApprove: boolean): GroupSlot {
  if (queueRowAct(stage, canApprove) !== null) return 'act'
  if (stage === 'paid') return 'paid'
  if (stage === 'refused') return 'refused'
  return null
}

function sortableHeader(label: string, sortKey: QueueSortKey, alignEnd = false) {
  const Header = ({ column }: { column: Column<RequestBoardItem> }) => (
    <div className={cn('flex items-center gap-1', alignEnd && 'ml-auto')}>
      {label}
      <Sorter column={column} sortKey={sortKey} />
    </div>
  )
  Header.displayName = `QueueHeader(${sortKey})`
  return Header
}

function amountColumn(size: number, withAct: boolean, stage: QueueStage) {
  const column: ColumnDef<RequestBoardItem> = {
    id: 'amount',
    size,
    header: sortableHeader('Сумма', 'amount', true),
    cell: ({ row }) => {
      const act = withAct ? queueRowAct(stage, true) : null
      return (
        <div className="space-y-1.5 text-right tabular-nums">
          <div>
            <AmountCell request={row.original} />
          </div>
          {act === null ? null : <ActButton request={row.original} act={act} />}
        </div>
      )
    },
  }
  return column
}

/** The phone row: one stacked cell, then the amount with its act under it. */
function narrowColumns(stage: QueueStage, slot: GroupSlot): ColumnDef<RequestBoardItem>[] {
  return [
    {
      id: 'filed',
      // The stacked cell takes what the amount leaves (`STACKED_TABLE`).
      size: 170,
      header: sortableHeader('Заявка', 'filed'),
      cell: ({ row }) => {
        const request = row.original
        const payee = queuePayee(request)
        return (
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-12 text-ink-3 tabular-nums">
              <FiledDay request={request} />
              <span aria-hidden>·</span>
              <AgeText request={request} />
              <RequestSourceLink request={request} compact />
              <NewMark request={request} />
            </div>
            <span className="block truncate text-12 text-ink-2">
              {request.createdByName ?? '—'} → {payee.name}
              {payee.paidSelf ? <span className="text-ink-3"> · заплатил(а) сам(а)</span> : null}
            </span>
            <TitleCell request={request} wrap />
            <OutcomeLine request={request} />
          </div>
        )
      },
    },
    amountColumn(140, slot === 'act', stage),
  ]
}

function wideColumns(stage: QueueStage, slot: GroupSlot): ColumnDef<RequestBoardItem>[] {
  const columns: ColumnDef<RequestBoardItem>[] = [
    {
      id: 'filed',
      size: 110,
      header: sortableHeader('Подана', 'filed'),
      cell: ({ row }) => {
        const request = row.original
        return (
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-ink-2 tabular-nums">
              <FiledDay request={request} />
              <RequestSourceLink request={request} compact />
              <NewMark request={request} />
            </div>
            <span className="block text-12">
              <AgeText request={request} />
            </span>
          </div>
        )
      },
    },
    {
      id: 'author',
      size: 130,
      header: sortableHeader('От кого', 'author'),
      cell: ({ row }) => (
        <span
          className="line-clamp-2 whitespace-normal break-words"
          title={row.original.createdByName}
        >
          {row.original.createdByName ?? '—'}
        </span>
      ),
    },
    {
      id: 'payee',
      size: 170,
      header: sortableHeader('Кому платим', 'payee'),
      cell: ({ row }) => {
        const payee = queuePayee(row.original)
        return (
          <div className="min-w-0">
            <span className="line-clamp-2 whitespace-normal break-words" title={payee.name}>
              {payee.name}
            </span>
            {payee.paidSelf ? (
              <span className="block text-12 text-ink-3">заплатил(а) сам(а)</span>
            ) : null}
          </div>
        )
      },
    },
    {
      id: 'purpose',
      size: 200,
      header: sortableHeader('На что', 'purpose'),
      cell: ({ row }) => <TitleCell request={row.original} wrap={false} />,
    },
  ]
  if (slot === 'act') {
    columns.push({
      id: 'act',
      size: 150,
      enableSorting: false,
      header: () => <span className="sr-only">Действие</span>,
      cell: ({ row }) => {
        const act = queueRowAct(stage, true)
        return act === null ? null : (
          <div className="flex justify-end">
            <ActButton request={row.original} act={act} />
          </div>
        )
      },
    })
  } else if (slot === 'paid' || slot === 'refused') {
    columns.push({
      id: 'outcome',
      size: slot === 'paid' ? 120 : 170,
      enableSorting: false,
      header: () => <span>{slot === 'paid' ? 'Оплачено' : 'Причина отказа'}</span>,
      cell: ({ row }) => <OutcomeCell request={row.original} />,
    })
  }
  columns.push(amountColumn(130, false, stage))
  return columns
}

/**
 * «На что» (the stacked cell when narrow) takes every pixel the other columns do not
 * need: the table is laid out `fixed`, which would otherwise share the width out evenly
 * and cut the one text a reader decides by.
 */
const WIDE_TABLE = '[&_th:nth-child(4)]:w-auto!'
const STACKED_TABLE = '[&_th:first-child]:w-auto!'

// ── one group's table ───────────────────────────────────────────────────────

/**
 * One group through the whitelist's List block. The block is driven by
 * `useTable` as the whitelist settles; what this screen gives it is the rows of
 * the ONE snapshot it already holds (`data`) and the page's shared order, so
 * the hook's own list read is switched off — a group is a slice of a moment
 * the screen has, never a second read of it — and the pager is not drawn: a
 * group is the whole set of requests at one stage.
 */
function QueueGroupTable({
  rows,
  columns,
  narrow,
  sort,
  onSort,
}: {
  rows: RequestBoardItem[]
  columns: ColumnDef<RequestBoardItem>[]
  narrow: boolean
  sort: QueueSort
  onSort: (next: QueueSort) => void
}) {
  const sorting = React.useMemo<SortingState>(() => [{ id: sort.key, desc: sort.desc }], [sort])
  const onSortingChange = React.useCallback(
    (updater: Updater<SortingState>) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      // The sorter toggles in multi mode; the column it touched is the one that
      // is not the current key, or the current key itself flipped.
      const touched = next.find((entry) => entry.id !== sort.key) ?? next[0]
      onSort(
        touched === undefined
          ? DEFAULT_QUEUE_SORT
          : { key: touched.id as QueueSortKey, desc: touched.desc },
      )
    },
    [onSort, sort.key, sorting],
  )

  const table = useTable<RequestBoardItem, HttpError>({
    columns,
    data: rows,
    state: { sorting },
    onSortingChange,
    manualSorting: true,
    enableSortingRemoval: false,
    refineCoreProps: {
      resource: REQUESTS_RESOURCE,
      pagination: { mode: 'off' },
      filters: { mode: 'off' },
      sorters: { mode: 'off' },
      queryOptions: { enabled: false },
    },
  })

  return (
    <div className={cn(LEDGER_TABLE, narrow ? STACKED_TABLE : WIDE_TABLE)}>
      <DataTable table={table} paginated={false} />
    </div>
  )
}

/**
 * The group heading carries the tier in size and ink: the decisions and the
 * payments are the page's work, a debt to a colleague the next thing, the drafts
 * and the closed groups the archive.
 */
const TIER_HEADING: Record<QueueTier, string> = {
  primary: 'text-16 font-semibold text-ink-1',
  secondary: 'text-14 font-semibold text-ink-1',
  archived: 'text-13 font-medium text-ink-2',
}

function QueueGroup({
  stage,
  rows,
  isCollapsed,
  onToggle,
  canApprove,
  narrow,
  sort,
  onSort,
  onBulk,
}: {
  stage: QueueStage
  rows: RequestBoardItem[]
  isCollapsed: boolean
  onToggle: () => void
  canApprove: boolean
  narrow: boolean
  sort: QueueSort
  onSort: (next: QueueSort) => void
  onBulk?: (group: BulkGroup, rows: RequestBoardItem[]) => void
}) {
  const group = QUEUE_GROUPS[stage]
  const bulk = isCollapsed || onBulk === undefined ? null : bulkGroupOf(stage, rows, canApprove)
  const { currency, now } = useQueueCells()
  const sum = sumInDisplay(rows, currency)
  const slot = groupSlot(stage, canApprove)
  const columns = React.useMemo(
    () => (narrow ? narrowColumns(stage, slot) : wideColumns(stage, slot)),
    [narrow, slot, stage],
  )
  const fresh = rows.filter((request) => isNewInQueue(request, now)).length
  return (
    <Panel aria-label={group.title} bodyClassName={cn('py-2.5', !isCollapsed && 'pb-1.5')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5">
          <h2 data-tier={group.tier}>
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={!isCollapsed}
              onClick={onToggle}
              className={cn(
                '-ml-2 gap-1 px-2 hover:bg-raised aria-expanded:bg-transparent aria-expanded:hover:bg-raised',
                TIER_HEADING[group.tier],
              )}
            >
              {isCollapsed ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
              {group.title}
            </Button>
          </h2>
          <span className="text-13 text-ink-2 tabular-nums">{rows.length}</span>
          {fresh === 0 ? null : (
            <Badge className="h-4 px-1.5 text-11">{newCountLabel(fresh)}</Badge>
          )}
          {group.hint === '' ? null : (
            <span className="hidden min-w-0 flex-1 truncate text-12 text-ink-3 md:inline">
              {group.hint}
            </span>
          )}
        </div>
        {bulk === null ? null : (
          // On a phone under the heading, whose line the sum keeps.
          <Button
            variant="outline"
            size="sm"
            className="border-line-strong bg-transparent max-sm:order-last max-sm:w-full"
            onClick={() => onBulk?.(bulk, rows)}
          >
            {bulkLabel(rows.length, bulk)}
          </Button>
        )}
        {rows.length === 0 ? null : (
          // The rows' amounts end on this same edge.
          <span className="min-w-[130px] text-right">
            <SumText
              sum={sum}
              currency={currency}
              className={group.tier === 'archived' ? 'text-13 text-ink-2' : 'font-semibold'}
            />
          </span>
        )}
      </div>
      {isCollapsed ? null : rows.length === 0 ? (
        <p className="pt-1 pb-1.5 text-13 text-ink-3">Ничего нет</p>
      ) : (
        <div className="pt-1">
          <QueueGroupTable
            rows={rows}
            columns={columns}
            narrow={narrow}
            sort={sort}
            onSort={onSort}
          />
        </div>
      )}
    </Panel>
  )
}

// ── the latest request ─────────────────────────────────────────────────────

/**
 * «Последняя заявка» — the newest submission, whatever the scope and the filters
 * show (pre-acceptance UX pass, item 1 — the owner's «не вижу последнюю заявку»):
 * its number and what it is open the request's sheet; a chip counts what the last
 * 24 hours brought.
 */
function LatestRequestTile({ requests }: { requests: readonly RequestBoardItem[] }) {
  const { currency, now, references, onOpen } = useQueueCells()
  const latest = latestRequest(requests, now)
  if (latest === null) return null
  const { request, fresh } = latest
  const shown = request.display[currency]
  const amount =
    shown.kind === 'no_rate'
      ? formatOriginalMoney(
          request.amount,
          request.currency,
          currencyPrecision(references.currencies, request.currency),
        )
      : formatDisplayMoney(BigInt(shown.amount), currency)
  const payee = queuePayee(request).name
  const age = latestRequestAge(request.createdAt, now)
  return (
    <KpiTile
      role="status"
      aria-label="Последняя заявка"
      className={TILE}
      label="Последняя заявка"
      chip={fresh === 0 ? undefined : <KpiChip tone="warn">{`новых за сутки: ${fresh}`}</KpiChip>}
      value={
        <Button
          variant="link"
          aria-label={`Открыть последнюю заявку №${request.id}`}
          title={queueRowTitle(request).title}
          className="my-1 block h-auto max-w-full truncate border-0 p-0 text-left text-14 font-medium text-ink-1"
          onClick={() => onOpen(request)}
        >
          {`№${request.id} · ${queueRowTitle(request).title}`}
        </Button>
      }
      notes={[
        // The payee gives way; the amount and the age stay whole.
        <span key="rest" className="flex min-w-0">
          <span className="truncate">{payee}</span>
          <span className="whitespace-nowrap tabular-nums">{` · ${amount} · ${age}`}</span>
        </span>,
      ]}
    />
  )
}

// ── the screen ──────────────────────────────────────────────────────────────

const ALL = 'all'
const TILE = 'col-span-12 sm:col-span-6 xl:col-span-3'

const CURRENCY_OPTIONS = DISPLAY_CURRENCIES.map((option) => ({
  value: option.code,
  label: option.symbol,
}))

/** ₽ / $ / € for every amount and sum of the queue (EARS-549), in the page head. */
export function DisplayCurrencySwitch() {
  return (
    <SegmentedTabs
      label="Валюта отображения"
      value={useDisplayCurrency()}
      options={CURRENCY_OPTIONS}
      onChange={(next) => writeDisplayCurrency(parseStoredDisplayCurrency(next))}
    />
  )
}

/**
 * One of the three sums (EARS-537): a tile that is a toggle, so it takes a button's
 * states. On a phone it is one line — label and count, then the sum — and the first
 * request stays on the first screen.
 */
function SumTile({
  label,
  sum,
  currency,
  on,
  onToggle,
}: {
  label: string
  sum: QueueSum
  currency: DisplayCurrencyCode
  on: boolean
  onToggle: () => void
}) {
  const note = missingRateNote(sum.missing)
  return (
    <Button
      variant="outline"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        'h-full min-w-0 flex-row items-center justify-between gap-x-3 rounded-lg border-line bg-panel px-4 py-2 text-left font-normal whitespace-normal sm:flex-col sm:items-start sm:justify-start sm:gap-0.5 sm:py-3',
        'hover:bg-raised active:bg-hover dark:border-line dark:bg-panel dark:hover:bg-raised',
        TILE,
        on && 'border-primary bg-brand-soft dark:border-primary dark:bg-brand-soft',
      )}
    >
      <span className={cn('text-12', on ? 'font-medium text-ink-1' : 'text-ink-2')}>{label}</span>
      <Amount
        text={sum.amount === null ? '—' : formatDisplayMoney(sum.amount, currency)}
        size="xl"
        tone={sum.amount === null ? 'none' : undefined}
        className={cn(
          'max-sm:order-last max-sm:text-16 max-sm:[&>span]:text-12',
          sum.amount !== null && 'text-ink-1',
        )}
      />
      <span className="text-12 text-ink-3 max-sm:mr-auto">
        {requestCountLabel(sum.count)}
        {note === null ? null : ` · ${note}`}
      </span>
    </Button>
  )
}

export function RequestsQueue({
  requests,
  references,
  canApprove,
  fx,
  onOpen,
  onAct,
  onBulk,
}: RequestsQueueProps) {
  const [scope, setScope] = React.useState<QueueScope>(DEFAULT_QUEUE_SCOPE)
  const [kpi, setKpi] = React.useState<QueueStage | null>(null)
  const [filters, setFilters] = React.useState<QueueFilters>(EMPTY_QUEUE_FILTERS)
  const [sort, setSort] = React.useState<QueueSort>(DEFAULT_QUEUE_SORT)
  const [collapsed, setCollapsed] = React.useState<Partial<Record<QueueStage, boolean>>>({})
  const currency = useDisplayCurrency()
  const narrow = useMedia(NARROW_QUERY)
  const wide = useMedia(PAIRED_QUERY)
  // One clock for the page: every age on it is measured from the same instant.
  const [now] = React.useState(() => new Date())

  const kpis = React.useMemo(() => queueKpis(requests, currency), [requests, currency])
  const visible = React.useMemo(
    () => filterQueueRows(requests, filters, { scope, now }),
    [requests, filters, scope, now],
  )
  const authors = React.useMemo(() => queueAuthors(requests), [requests])
  const stale = rateStaleness(fx.latestRateDate, fx.today)
  const cells = React.useMemo<QueueCells>(
    () => ({ currency, now, references, onOpen, onAct }),
    [currency, now, references, onOpen, onAct],
  )

  const groups = queueGroupStages(scope, kpi).map((stage) => ({
    stage,
    rows: queueGroupRows(visible, stage, sort, currency),
  }))
  const leading = groups.filter(({ stage }) => LEADING_STAGES.includes(stage))
  const following = groups.filter(({ stage }) => !LEADING_STAGES.includes(stage))
  // Side by side only while both sides hold rows: half a screen never stands empty.
  // «Мои» is one list through every stage and stays one column.
  const paired =
    wide &&
    scope !== 'mine' &&
    [leading, following].every((side) => side.some(({ rows }) => rows.length > 0))

  const renderGroup = ({ stage, rows }: (typeof groups)[number]) => (
    <QueueGroup
      key={stage}
      stage={stage}
      rows={rows}
      isCollapsed={kpi === null && (collapsed[stage] ?? QUEUE_GROUPS[stage].collapsedByDefault)}
      onToggle={() =>
        setCollapsed((current) => ({
          ...current,
          [stage]: !(current[stage] ?? QUEUE_GROUPS[stage].collapsedByDefault),
        }))
      }
      canApprove={canApprove}
      narrow={narrow}
      sort={sort}
      onSort={setSort}
      onBulk={onBulk}
    />
  )

  return (
    <QueueCellsContext.Provider value={cells}>
      <div className="grid grid-cols-12 items-stretch gap-3">
        <div role="group" aria-label="Итоги очереди" className="contents">
          {kpis.map((entry) => (
            <SumTile
              key={entry.stage}
              label={entry.label}
              sum={entry.sum}
              currency={currency}
              on={kpi === entry.stage}
              onToggle={() => setKpi(kpi === entry.stage ? null : entry.stage)}
            />
          ))}
        </div>
        <LatestRequestTile requests={requests} />
      </div>

      {/* What narrows the groups stands right over them: whose and which requests first,
          then the search and the three filters. */}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <SegmentedTabs
          label="Какие заявки"
          value={scope}
          options={QUEUE_SCOPES}
          onChange={(next) => {
            setScope(next)
            setKpi(null)
          }}
        />
        <Input
          type="search"
          aria-label="Поиск по заявкам"
          placeholder="Поиск: кто, кому, на что, №"
          value={filters.query}
          onChange={(event) => setFilters((current) => ({ ...current, query: event.target.value }))}
          className="h-7 w-full bg-panel text-13 sm:w-64 dark:bg-panel"
        />
        <FilterSelect
          label="Заявитель"
          value={filters.author === null ? ALL : String(filters.author)}
          options={[
            { value: ALL, label: 'Все заявители' },
            ...authors.map((author) => ({ value: String(author.id), label: author.name })),
          ]}
          onChange={(value) =>
            setFilters((current) => ({ ...current, author: value === ALL ? null : Number(value) }))
          }
        />
        <FilterSelect
          label="Проект"
          value={filters.project === null ? ALL : String(filters.project)}
          options={[
            { value: ALL, label: 'Все проекты' },
            ...references.projects.map((project) => ({
              value: String(project.id),
              label: project.name,
            })),
          ]}
          onChange={(value) =>
            setFilters((current) => ({ ...current, project: value === ALL ? null : Number(value) }))
          }
        />
        <FilterSelect
          label="Период"
          value={filters.period}
          options={QUEUE_PERIODS}
          onChange={(value) =>
            setFilters((current) => ({ ...current, period: value as QueuePeriod }))
          }
        />
        {stale === null ? null : (
          <p role="status" className="text-12 text-warn min-[90rem]:ml-auto">
            {stale.kind === 'none'
              ? 'Курсов ЦБ в базе нет — суммы в другой валюте не пересчитаны.'
              : `Курсы ЦБ устарели: последние от ${formatDate(stale.since)}.`}
          </p>
        )}
      </div>

      {paired ? (
        <div className="grid grid-cols-2 items-start gap-3">
          <div className="flex min-w-0 flex-col gap-3">{leading.map(renderGroup)}</div>
          <div className="flex min-w-0 flex-col gap-3">{following.map(renderGroup)}</div>
        </div>
      ) : (
        groups.map(renderGroup)
      )}
    </QueueCellsContext.Provider>
  )
}

/** One filter of the toolbar; on a phone the three share the line. */
function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: readonly { value: string; label: string }[]
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="min-w-36 flex-1 bg-panel text-13 sm:min-w-0 sm:flex-none dark:bg-panel"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
