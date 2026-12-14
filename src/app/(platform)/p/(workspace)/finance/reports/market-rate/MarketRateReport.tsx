'use client'

import type { HttpError } from '@refinedev/core'
import { useTable } from '@refinedev/react-table'
import type { ColumnDef } from '@tanstack/react-table'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React from 'react'

import type {
  MarketReport,
  MarketReportItem,
  MarketReportPeriodKey,
  MarketReportRow,
} from '@/lib/finance/fx/market-report'
import { Amount, type AmountSize } from '@/ui/amount'
import { Button } from '@/ui/button'
import { useIsMobile } from '@/ui/hooks/use-mobile'
import { KpiChip, KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { cn } from '@/ui/utils'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetHead,
  LEDGER_TABLE,
  useLastShown,
} from '../../FinanceSheet'
import { PageBody, PageHead } from '../../PageHead'
import { SegmentedTabs } from '../../SegmentedTabs'
import { formatDate } from '../../requests/constants'
import type { DisplayCurrencyCode } from '../../requests/request-board-contract'
import {
  DISPLAY_CURRENCIES,
  DISPLAY_CURRENCY_STORAGE_KEY,
  formatOriginalMoney,
  parseStoredDisplayCurrency,
} from '../../requests/request-queue-model'
import {
  formatMoney,
  formatOverpayment,
  hasSum,
  headline,
  keepInitialsTogether,
  leftOutNotes,
  measuredCount,
  measuredLabel,
  monthLabel,
  periodHref,
  requestHref,
  splitMeasuredRows,
  unmeasuredReason,
  wordingTone,
} from './market-rate-view'

/**
 * `/p/finance/reports/market-rate` «Курс против рынка» (spec 339 §J,
 * EARS-564…566; issue #559). The server built the whole report, in each
 * display currency; this screen only chooses which one to show and formats it.
 *
 * The display currency is the requests queue's remembered choice (EARS-549,
 * #550) — the same storage key, so switching here switches there.
 */
export type MarketRateReportProps = {
  report: MarketReport
  period: MarketReportPeriodKey
  periods: readonly { value: MarketReportPeriodKey; label: string }[]
  /** `core.finance_currency.precision` by code, for the original amounts. */
  precisions: Record<string, number>
}

/** The resource name the List block's Refine hook is keyed on; it reads nothing. */
export const MARKET_RATE_RESOURCE = 'finance-market-rate'

// ── the remembered display currency (EARS-549/566) ──────────────────────────

const currencyListeners = new Set<() => void>()

function readStoredCurrency(): string | null {
  try {
    return window.localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStoredCurrency(next: DisplayCurrencyCode): void {
  try {
    window.localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, next)
  } catch {
    // The choice holds for this visit; only its memory is refused.
  }
  for (const listener of currencyListeners) listener()
}

function subscribeStoredCurrency(listener: () => void): () => void {
  currencyListeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    currencyListeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

const serverStoredCurrency = () => null

// ── the phone layout ────────────────────────────────────────────────────────

/**
 * Below 1024 px a page row is one stacked cell: beside the sidebar a 768 px screen
 * leaves ~440 px of panel, less than the five columns take.
 */
function subscribeNarrow(listener: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia('(max-width: 1023px)')
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

function readNarrow(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023px)').matches
}

// ── cells ────────────────────────────────────────────────────────────────────

function Wording({ percentTenths, wording }: { percentTenths: string | null; wording: string }) {
  if (percentTenths === null) return DASH
  return <KpiChip tone={wordingTone(percentTenths)}>{wording}</KpiChip>
}

/** An amount never breaks between its digits or before its currency sign. */
function Num({ children }: { children: React.ReactNode }) {
  return <span className="whitespace-nowrap tabular-nums">{children}</span>
}

const DASH = <span className="text-ink-3">—</span>

/** An amount of a table, in the language's figure (`Amount`), at the table's own size. */
function Figure({
  text,
  size = 's',
  className,
}: {
  text: string
  size?: AmountSize
  className?: string
}) {
  return <Amount text={text} size={size} className={className} />
}

function rowTitle(row: MarketReportRow): string {
  return row.kind === 'month' ? monthLabel(row.label) : row.label
}

/** A numeric column's header and cells sit on the right edge, digits under digits. */
function Right({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('w-full text-right', className)}>{children}</div>
}

/** «Факт X» / «Рынок Y» as two short lines — the phone's stand-in for the two columns. */
function FactMarketLines({
  fact,
  market,
  currency,
}: {
  fact: string
  market: string
  currency: DisplayCurrencyCode
}) {
  return (
    <>
      <p className="text-12 text-ink-3">
        Факт <Num>{formatMoney(fact, currency)}</Num>
      </p>
      <p className="text-12 text-ink-3">
        Рынок <Num>{formatMoney(market, currency)}</Num>
      </p>
    </>
  )
}

function rowColumns(
  currency: DisplayCurrencyCode,
  narrow: boolean,
  firstHeader: string,
  total: MarketReport['total'],
  onOpen: (row: MarketReportRow) => void,
): ColumnDef<MarketReportRow>[] {
  const totals = total.figures[currency]
  const label: ColumnDef<MarketReportRow> = {
    id: 'label',
    header: firstHeader,
    footer: () => 'Итого',
    size: narrow ? 160 : 200,
    cell: ({ row: { original: row } }) => {
      const notes = leftOutNotes(row, row.figures[currency].noDisplayRate, currency)
      return (
        <div className="min-w-0 space-y-0.5">
          <Button
            variant="link"
            className="h-auto max-w-full justify-start truncate border-0 p-0 text-left text-13 font-medium"
            onClick={() => onOpen(row)}
          >
            {rowTitle(row)}
          </Button>
          {row.route !== null ? (
            <p className="truncate text-12 text-ink-3">{row.route}</p>
          ) : row.kind === 'chain' ? (
            <p className="text-12 text-ink-3">Конвертация</p>
          ) : null}
          {narrow && hasSum(row, row.figures[currency]) ? (
            <FactMarketLines
              fact={row.figures[currency].fact}
              market={row.figures[currency].market}
              currency={currency}
            />
          ) : null}
          {notes.length > 0 ? <p className="text-12 text-ink-3">{notes.join(' · ')}</p> : null}
          {narrow && hasSum(row, row.figures[currency]) ? (
            <div className="pt-1">
              <Wording percentTenths={row.percentTenths} wording={row.wording} />
            </div>
          ) : null}
        </div>
      )
    },
  }
  const money = (
    id: 'fact' | 'market' | 'overpayment',
    header: string,
    size: number,
  ): ColumnDef<MarketReportRow> => {
    const format = id === 'overpayment' ? formatOverpayment : formatMoney
    return {
      id,
      header: () => <Right>{header}</Right>,
      size,
      footer: () => (
        <Right>
          {hasSum(total, totals) ? (
            <Figure text={format(totals[id], currency)} className="font-semibold" />
          ) : (
            DASH
          )}
        </Right>
      ),
      cell: ({ row: { original: row } }) => (
        <Right>
          {hasSum(row, row.figures[currency]) ? (
            <Figure text={format(row.figures[currency][id], currency)} />
          ) : (
            DASH
          )}
        </Right>
      ),
    }
  }
  if (narrow) return [label, money('overpayment', 'Переплата', 110)]
  return [
    label,
    money('fact', 'Факт', 120),
    money('market', 'Рынок', 120),
    money('overpayment', 'Переплата', 120),
    {
      id: 'percent',
      header: 'Против рынка',
      size: 150,
      footer: () => <Wording percentTenths={total.percentTenths} wording={total.wording} />,
      cell: ({ row: { original: row } }) => (
        <Wording percentTenths={row.percentTenths} wording={row.wording} />
      ),
    },
  ]
}

function itemTitle(item: MarketReportItem): React.ReactNode {
  if (item.subject === 'chain') {
    return <span className="font-medium">Конвертация · {item.route}</span>
  }
  return (
    <Link
      href={requestHref(item.id)}
      className="font-medium text-brand underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="whitespace-nowrap">{`Заявка №${item.id}`}</span>
      {item.payee === null ? '' : ` · ${keepInitialsTogether(item.payee)}`}
    </Link>
  )
}

/** The document amount — and, for a chain, what arrived — each amount unbroken. */
function ItemAmount({
  item,
  precisions,
}: {
  item: MarketReportItem
  precisions: Record<string, number>
}) {
  const original = (side: { amount: string; currency: string }) => (
    <Num>{formatOriginalMoney(side.amount, side.currency, precisions[side.currency] ?? 2)}</Num>
  )
  return item.arrived === null ? (
    original(item.amount)
  ) : (
    <>
      {original(item.amount)} → {original(item.arrived)}
    </>
  )
}

function itemState(item: MarketReportItem, currency: DisplayCurrencyCode): string | null {
  if (item.status === 'no_rate') return 'без курса ЦБ на дату'
  if (item.status === 'not_posted') return 'факт не внесён'
  if (item.figures[currency] === null) return `без курса в ${currency}`
  return null
}

/**
 * The rows behind a table row, in the details sheet (EARS-565): what and when,
 * then Факт, Рынок and Переплата on their own right edges, closed by the row's own
 * sum. On a phone the two sides ride under the operation as short lines.
 */
function itemColumns(
  currency: DisplayCurrencyCode,
  precisions: Record<string, number>,
  narrow: boolean,
  row: MarketReportRow | null,
): ColumnDef<MarketReportItem>[] {
  const totals =
    row !== null && row.items.length > 1 && hasSum(row, row.figures[currency])
      ? row.figures[currency]
      : null
  const what: ColumnDef<MarketReportItem> = {
    id: 'what',
    // Payments and conversions both: «Операция», not «Платёж» (review of #563).
    header: 'Операция',
    footer: totals === null ? undefined : () => 'Итого',
    size: narrow ? 160 : 260,
    cell: ({ row: { original: item } }) => {
      const figures = item.figures[currency]
      const measured = figures !== null && itemState(item, currency) === null
      return (
        <div className="min-w-0 space-y-0.5 whitespace-normal">
          <div>{itemTitle(item)}</div>
          <p className="text-12 text-ink-3">
            {formatDate(item.date)} · <ItemAmount item={item} precisions={precisions} />
          </p>
          {item.subject === 'payment' ? <p className="text-12 text-ink-3">{item.route}</p> : null}
          {narrow && measured ? (
            <>
              <FactMarketLines fact={figures.fact} market={figures.market} currency={currency} />
              <div className="pt-1">
                <Wording percentTenths={item.percentTenths} wording={item.wording} />
              </div>
            </>
          ) : null}
        </div>
      )
    },
  }
  const side = (id: 'fact' | 'market', header: string): ColumnDef<MarketReportItem> => ({
    id,
    header: () => <Right>{header}</Right>,
    footer:
      totals === null
        ? undefined
        : () => (
            <Right>
              <Figure text={formatMoney(totals[id], currency)} className="font-semibold" />
            </Right>
          ),
    size: 120,
    cell: ({ row: { original: item } }) => {
      const figures = itemState(item, currency) === null ? item.figures[currency] : null
      return (
        <Right>
          {figures === null ? DASH : <Figure text={formatMoney(figures[id], currency)} />}
        </Right>
      )
    },
  })
  const result: ColumnDef<MarketReportItem> = {
    id: 'result',
    header: () => <Right>Переплата</Right>,
    footer:
      totals === null
        ? undefined
        : () => (
            <Right>
              <Figure
                text={formatOverpayment(totals.overpayment, currency)}
                className="font-semibold"
              />
            </Right>
          ),
    size: narrow ? 100 : 150,
    cell: ({ row: { original: item } }) => {
      const state = itemState(item, currency)
      const figures = item.figures[currency]
      if (state !== null || figures === null) {
        return <Right className="text-12 whitespace-normal text-ink-3">{state}</Right>
      }
      return (
        <Right className="space-y-1">
          <div>
            <Figure
              text={formatOverpayment(figures.overpayment, currency)}
              className="font-medium"
            />
          </div>
          {narrow ? null : (
            <div>
              <Wording percentTenths={item.percentTenths} wording={item.wording} />
            </div>
          )}
        </Right>
      )
    },
  }
  return narrow ? [what, result] : [what, side('fact', 'Факт'), side('market', 'Рынок'), result]
}

// ── the List block, fed with rows the server already computed ──────────────

/**
 * The whitelist's List row (`docs/design/ui-whitelist.md`): the Refine
 * `data-table` block over `useTable`, the screen owning only its columns. The
 * rows are the server's snapshot, so the hook's own read is off and the pager
 * is not drawn — a month table is the whole period.
 */
function ReportTable<TRow extends { key: string }>({
  rows,
  columns,
  emptyTitle,
  emptyDescription,
}: {
  rows: TRow[]
  columns: ColumnDef<TRow>[]
  emptyTitle: string
  emptyDescription: string
}) {
  const table = useTable<TRow, HttpError>({
    columns,
    data: rows,
    getRowId: (row) => row.key,
    refineCoreProps: {
      resource: MARKET_RATE_RESOURCE,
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
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
      />
    </div>
  )
}

/**
 * One breakdown (pre-acceptance UX pass, item 7): the rows with a sum in the
 * List block, then the rows with nothing measured as one muted line each —
 * «Октябрь 2026 · не измерено: нет курса ЦБ на дату» — still opening their
 * sheet, never a row of dashes dressed like a result.
 */
function Breakdown({
  id,
  title,
  sub,
  rows,
  firstHeader,
  total,
  narrow,
  currency,
  onOpen,
}: {
  id: string
  title: string
  sub: string
  rows: MarketReportRow[]
  firstHeader: string
  total: MarketReport['total']
  narrow: boolean
  currency: DisplayCurrencyCode
  onOpen: (row: MarketReportRow) => void
}) {
  const { measured, unmeasured } = splitMeasuredRows(rows, currency)
  // A column's `cell` is rendered as a component, so a new column list on every render
  // remounts every cell — the row button that opened the sheet included, and with it
  // the focus the sheet has to give back.
  const columns = React.useMemo(
    () => rowColumns(currency, narrow, firstHeader, total, onOpen),
    [currency, narrow, firstHeader, total, onOpen],
  )
  return (
    <Panel title={title} titleId={id} sub={sub} bodyClassName="pt-1.5">
      {measured.length === 0 ? null : (
        <ReportTable
          rows={measured}
          columns={columns}
          emptyTitle="Ничего не измерено"
          emptyDescription=""
        />
      )}
      {unmeasured.length === 0 ? null : (
        <ul className={cn('space-y-1', measured.length > 0 && 'mt-1 border-t border-line pt-3')}>
          {unmeasured.map((row) => (
            <li key={row.key} className="text-12 text-ink-3">
              <Button
                variant="link"
                className="h-auto border-0 p-0 align-baseline text-12 font-normal text-ink-2"
                onClick={() => onOpen(row)}
              >
                {rowTitle(row)}
              </Button>
              {row.route === null ? '' : ` · ${row.route}`}
              {` · не измерено: ${unmeasuredReason(row, row.figures[currency].noDisplayRate, currency)}`}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

// ── the screen ──────────────────────────────────────────────────────────────

export function MarketRateReport({ report, period, periods, precisions }: MarketRateReportProps) {
  const router = useRouter()
  const stored = React.useSyncExternalStore(
    subscribeStoredCurrency,
    readStoredCurrency,
    serverStoredCurrency,
  )
  const currency = parseStoredDisplayCurrency(stored)
  const narrow = React.useSyncExternalStore(subscribeNarrow, readNarrow, () => false)
  // The sheet covers the sidebar, so it turns to the phone's form only on a phone.
  const mobile = useIsMobile()
  const [selected, setOpened] = React.useState<MarketReportRow | null>(null)
  const opened = useLastShown(selected)

  const total = report.total
  const totals = total.figures[currency]
  const notes = leftOutNotes(total, totals.noDisplayRate, currency, total.excludedChains)
  const periodLabel = periods.find((option) => option.value === period)?.label ?? ''
  const totalShown = hasSum(total, totals)
  const head = headline(totals.overpayment, currency)

  const openedColumns = itemColumns(currency, precisions, mobile, opened)

  // A row with nothing measured has no Переплата to name (review of #563).
  const openedHead =
    opened !== null && hasSum(opened, opened.figures[currency])
      ? headline(opened.figures[currency].overpayment, currency)
      : null

  // Nothing in the period at all: one quiet line instead of a dash headline
  // over two empty tables (pre-acceptance UX pass, item 8).
  const isEmpty = report.months.length === 0 && report.payees.length === 0

  return (
    <section aria-labelledby="market-rate-heading">
      <PageHead
        title="Курс против рынка"
        titleId="market-rate-heading"
        back={{ href: '/p/finance', label: 'Финансы' }}
        sub="платежи в валюте и конвертации против курса ЦБ на дату оплаты"
        actions={
          <>
            <Select
              value={period}
              onValueChange={(next) => {
                setOpened(null)
                router.push(periodHref(next))
              }}
            >
              <SelectTrigger size="sm" aria-label="Период" className="min-w-48 bg-panel">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="end">
                {periods.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <SegmentedTabs
              label="Валюта отображения"
              value={currency}
              options={CURRENCY_OPTIONS}
              onChange={(next) => writeStoredCurrency(parseStoredDisplayCurrency(next))}
            />
          </>
        }
      />
      <PageBody>
        {isEmpty ? (
          <p className="rounded-md border border-dashed border-line-strong px-3.5 py-2.5 text-13 text-ink-3">
            <span className="font-medium text-ink-1">За период нет валютных платежей</span> —
            выберите другой, например «Всё время».
          </p>
        ) : (
          <>
            <div
              role="group"
              aria-label="Итого за период"
              className="grid grid-cols-12 items-stretch gap-3"
            >
              <KpiTile
                className={TILE}
                label={`${totalShown ? head.label : 'Переплата'} · ${periodLabel.toLowerCase()}`}
                value={<TileAmount text={totalShown ? head.amount : null} />}
                notes={[
                  ...(total.percentTenths === null
                    ? []
                    : [
                        <Wording
                          key="wording"
                          percentTenths={total.percentTenths}
                          wording={total.wording}
                        />,
                      ]),
                  // EARS-566: the % is the rouble one, so a sum in $ / € may not share its sign.
                  ...(currency !== 'RUB' && totalShown
                    ? ['% против рынка считается в рублях']
                    : []),
                ]}
              />
              <KpiTile
                className={TILE}
                label="Факт"
                value={<TileAmount text={totalShown ? formatMoney(totals.fact, currency) : null} />}
                notes={['списано вместе с комиссиями']}
              />
              <KpiTile
                className={TILE}
                label="Рынок"
                value={
                  <TileAmount text={totalShown ? formatMoney(totals.market, currency) : null} />
                }
                notes={['то же по курсу ЦБ на дату оплаты']}
              />
              <KpiTile
                className={TILE}
                label="Измерено"
                value={
                  <>
                    <TileAmount text={measuredCount(total.measured)} />
                    <div className="text-12 text-ink-3">{measuredLabel(total.measured)}</div>
                    {notes.length === 0 ? null : (
                      // Counted, not summed (EARS-560/564): marked, so they are read with the sums.
                      <ul aria-label="Не учтено в сумме" className="mt-1 flex flex-wrap gap-1.5">
                        {notes.map((note) => (
                          <li key={note} className="flex">
                            <KpiChip tone="warn">{note}</KpiChip>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                }
              />
            </div>

            {/* From 110rem the two tables fit side by side with every column whole. Neither
                panel stretches to the other: a one-month period would be a mostly empty card. */}
            <div className="grid grid-cols-1 items-start gap-3 min-[110rem]:grid-cols-2">
              <div className="contents min-[110rem]:flex min-[110rem]:min-w-0 min-[110rem]:flex-col min-[110rem]:gap-3">
                <Breakdown
                  id="market-rate-months"
                  title="По месяцам"
                  sub="месяц открывает свои операции"
                  rows={report.months}
                  firstHeader="Месяц"
                  total={total}
                  narrow={narrow}
                  currency={currency}
                  onOpen={setOpened}
                />
                <Method />
              </div>
              <Breakdown
                id="market-rate-payees"
                title="По получателям и маршрутам"
                sub="строка открывает свои операции"
                rows={report.payees}
                firstHeader="Кому и каким маршрутом"
                total={total}
                narrow={narrow}
                currency={currency}
                onOpen={setOpened}
              />
            </div>
          </>
        )}
      </PageBody>

      <FinanceSheet
        open={selected !== null}
        onOpenChange={(open) => (open ? undefined : setOpened(null))}
        width="records"
      >
        {opened === null ? null : (
          <>
            <FinanceSheetHead
              title={rowTitle(opened)}
              description={
                opened.route ??
                (opened.kind === 'chain' ? 'Конвертация' : 'Платежи и конвертации месяца')
              }
            >
              {openedHead !== null ? (
                <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-13 text-ink-2">
                  <TileAmount text={openedHead.amount} />
                  <span>{openedHead.label.toLowerCase()}</span>
                  <Wording percentTenths={opened.percentTenths} wording={opened.wording} />
                </div>
              ) : null}
            </FinanceSheetHead>
            <FinanceSheetBody className="pt-2">
              <ReportTable
                rows={opened.items}
                columns={openedColumns}
                emptyTitle="Платежей нет"
                emptyDescription="В этой строке нечего показать."
              />
            </FinanceSheetBody>
          </>
        )}
      </FinanceSheet>
    </section>
  )
}

const TILE = 'col-span-12 sm:col-span-6 xl:col-span-3'

const CURRENCY_OPTIONS = DISPLAY_CURRENCIES.map((option) => ({
  value: option.code,
  label: option.symbol,
}))

/** A tile's figure; «—» when the period has nothing to sum, never a 0 (EARS-560). */
function TileAmount({ text }: { text: string | null }) {
  return (
    <Amount
      text={text ?? '—'}
      size="xl"
      tone={text === null ? 'none' : undefined}
      className={text === null ? undefined : 'text-ink-1'}
    />
  )
}

/** «Как посчитано» — how the figures are made, said once (the budget report's own device). */
function Method() {
  return (
    <Panel className="max-[110rem]:order-last" title="Как посчитано" titleId="market-rate-method">
      <div className="grid items-start gap-x-8 gap-y-2 text-12 text-pretty text-ink-3 lg:grid-cols-2">
        <p>Переплата = факт − рынок. Плюс — обмен вышел дороже курса ЦБ, минус — дешевле.</p>
        <p>
          Факт — сколько списано со счёта вместе с комиссией. Рынок — сумма документа, а у
          конвертации сумма, пришедшая на счёт, по курсу ЦБ на дату оплаты.
        </p>
        <p>Процент взвешен по суммам: крупный платёж весит больше мелкого.</p>
        <p>
          Операции без курса ЦБ или без внесённого факта посчитаны отдельно и в суммы не входят.
        </p>
      </div>
    </Panel>
  )
}
