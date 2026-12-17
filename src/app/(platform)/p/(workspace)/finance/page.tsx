import Link from 'next/link'
import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  currentMoneyOverview,
  getBudgetDashboard,
  getLiveBudget,
  listCurrencies,
  listExpenseRequests,
  listProjects,
  listPurposes,
  listRegister,
  type BudgetDashboardView,
  type BudgetFigure,
  type FinanceActor,
  type FinanceExpenseRequestView,
} from '@/lib/finance'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'
import { Amount } from '@/ui/amount'
import { KpiChip, KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'
import { Sparkline } from '@/ui/sparkline'
import { cn } from '@/ui/utils'

import { AHEAD_BODY, AHEAD_LIST, AHEAD_PANEL, AHEAD_ROWS } from './overview-layout'
import {
  accountRows,
  aheadLabel,
  monthSpend,
  paymentsAhead,
  recentOperations,
} from './overview-view'
import { PageBody, PageHead } from './PageHead'
import { BudgetBreakdown } from './reports/budget/BudgetBreakdown'
import { figureText, formatMoney, monthsText } from './reports/budget/budget-view'
import { groupingView } from './reports/budget/grouping-view'
import { ReportingCurrencySelect } from './reporting-currency-select'
import { formatDate } from './requests/constants'

/**
 * `/p/finance` «Финансы» — the overview in option A of the `/p` visual language
 * (#703, `design-source/finance/visual-language/option-a.html?page=overview`):
 * a row of four KPI tiles, then «Деньги сейчас» beside «Платежи впереди», then
 * «Последние операции» beside «Куда ушли деньги». Every figure is the finance
 * module's — the recorded-cost valuation (spec 338 EARS-325), the budget
 * dashboard (spec 584), the request queue and the register; this route only
 * places them. Where the ledger holds no fact the mockup draws (a request's due
 * date, a balance history) the block says less rather than invent it.
 */
export const dynamic = 'force-dynamic'

const ROUTE = '/p/finance'
const OPERATION_ROWS = 8

export default async function FinancePage({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<{ currency?: string | string[] }>
}) {
  const session = await auth()
  // The (platform) layout's gate, answered again here: a page renders in
  // parallel with its layouts, so the layout's redirect does not keep this body
  // from handing an empty actor to the finance module (as the budget report).
  const gate = resolveClaimGate(session, ROUTE, PLATFORM_USER_ROLE)
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  const actor: FinanceActor = {
    email: session?.user?.email?.trim().toLowerCase() ?? '',
    roles: (session?.user as { roles?: string[] } | undefined)?.roles ?? [],
  }

  const currencies = await listCurrencies()
  const query = await searchParams
  const requestedCurrency = Array.isArray(query.currency) ? query.currency[0] : query.currency
  const overview = await currentMoneyOverview(
    currencies.some((currency) => currency.code === requestedCurrency) ? requestedCurrency : 'RUB',
  )
  const rc = overview.reportingCurrency
  const [budget, requests, register, projects, purposes] = await Promise.all([
    getLiveBudget(actor),
    listExpenseRequests(actor),
    listRegister({ limit: 60 }),
    listProjects({ includeRetired: true }),
    listPurposes({ includeRetired: true }),
  ])
  const dashboard =
    budget === null ? null : await getBudgetDashboard(actor, { period: 'all', currency: rc })

  const precisionOf = (code: string) =>
    currencies.find((currency) => currency.code === code)?.precision ?? 2
  const money = (amount: bigint, code: string) => formatMoney(amount, code, precisionOf(code))
  const availableCurrencies = overview.availableReportingCurrencies.map((code) => ({
    code,
    name: currencies.find((currency) => currency.code === code)?.name ?? code,
  }))
  const active = overview.accounts.filter((account) => account.retired !== true).length
  const complete = overview.status === 'complete' && overview.total !== null
  const accounts = accountRows(overview)
  const purposeName = (id: number | null) =>
    id === null ? null : (purposes.find((purpose) => purpose.id === id)?.name ?? null)
  const projectName = (id: number) => projects.find((project) => project.id === id)?.name ?? null
  const ahead = paymentsAhead(requests, purposeName)
  const due = dueTotal(
    requests.filter((request) => request.stage === 'pay'),
    rc,
  )
  const operations = recentOperations(
    // The register comes in recording order; a backdated entry belongs at its own date.
    [...register].sort(
      (a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.operationId - a.operationId,
    ),
    new Set(overview.accounts.map((account) => account.accountId)),
    projectName,
    OPERATION_ROWS,
  )

  return (
    <section aria-labelledby="finance-heading">
      <PageHead
        title="Финансы"
        titleId="finance-heading"
        sub={`деньги BBM сейчас · ${active} ${accountsWord(active)}`}
        actions={<ReportingCurrencySelect value={rc} currencies={availableCurrencies} />}
      />
      <PageBody>
        <div className="grid grid-cols-12 items-stretch gap-3">
          <KpiTile
            className={TILE}
            data-testid="overview-money"
            label="На счетах сейчас"
            chip={complete ? undefined : <KpiChip tone="warn">не рассчитано</KpiChip>}
            value={
              complete ? (
                <Amount text={money(overview.total!, rc)} size="xl" />
              ) : (
                <Amount
                  text={`нет записанной стоимости: ${overview.missingCurrencies.join(', ')}`}
                  withheld
                />
              )
            }
            notes={[`${active} ${accountsWord(active)} · по курсам операций`]}
            href="#finance-accounts"
          />
          <LimitTile dashboard={dashboard} />
          <MonthTile dashboard={dashboard} />
          <KpiTile
            className={TILE}
            data-testid="overview-due"
            label="К оплате"
            value={<Amount text={money(due.amount, rc)} size="xl" />}
            notes={[
              `${ahead.toPay} ${requestsWord(ahead.toPay)} · ${ahead.pending} на согласовании`,
              ...(due.other === 0
                ? []
                : [`без ${due.other} ${requestsGenitive(due.other)} в другой валюте`]),
            ]}
            href="/p/finance/requests"
          />
        </div>

        <div className="grid grid-cols-12 items-stretch gap-3">
          <Panel
            className="col-span-12 xl:col-span-8"
            title="Деньги сейчас"
            titleId="finance-accounts"
            sub={
              complete
                ? 'По фактическим курсам операций · текущий рыночный курс не используется'
                : `Итого пока не рассчитано: нет записанной стоимости для ${overview.missingCurrencies.join(', ')}`
            }
            role="region"
            aria-label="Деньги сейчас"
            data-testid="overview-accounts"
          >
            {accounts.length === 0 ? (
              <p className="text-13 text-ink-3">
                Денежных счетов пока нет. Их можно добавить в финансовых справочниках.
              </p>
            ) : (
              <div role="table" aria-label="Счета" className={ACCOUNT_TABLE}>
                <div role="row" className={cn(ACCOUNT_ROW, 'pb-1.5 text-12 text-ink-3')}>
                  <span role="columnheader">Счёт</span>
                  <span role="columnheader" className="text-right">
                    В валюте счёта
                  </span>
                  <span role="columnheader" className="text-right">
                    В {rc}
                  </span>
                  <span role="columnheader" className="hidden text-right sm:block">
                    Доля
                  </span>
                </div>
                {accounts.map((account) => (
                  <div
                    key={account.accountId}
                    role="row"
                    aria-label={account.name}
                    className={cn(
                      ACCOUNT_ROW,
                      'border-t border-line py-2',
                      account.retired === true && 'text-ink-3',
                    )}
                  >
                    <span role="cell" className="flex min-w-0 items-center gap-2">
                      <span className="truncate">{account.name}</span>
                      {account.retired === true ? <KpiChip tone="neutral">архивный</KpiChip> : null}
                    </span>
                    <span role="cell" className="text-right">
                      <Amount
                        text={money(account.balance, account.currency)}
                        size="s"
                        tone={account.retired === true ? 'none' : undefined}
                      />
                    </span>
                    <span role="cell" className="text-right">
                      {account.reported === null ? (
                        <span className="text-ink-3">—</span>
                      ) : (
                        <Amount text={money(account.reported, rc)} size="s" />
                      )}
                    </span>
                    <span
                      role="cell"
                      className="hidden text-right text-ink-2 tabular-nums sm:block"
                    >
                      {account.share === null ? '—' : `${account.share}%`}
                    </span>
                  </div>
                ))}
                <div role="row" className={cn(ACCOUNT_ROW, 'border-t border-line-strong pt-2')}>
                  <span role="cell" className="font-semibold">
                    Итого
                  </span>
                  <span role="cell" />
                  <span role="cell" className="text-right">
                    {complete ? (
                      <Amount text={money(overview.total!, rc)} size="m" />
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </span>
                  <span role="cell" className="hidden text-right text-ink-2 tabular-nums sm:block">
                    {complete ? '100%' : '—'}
                  </span>
                </div>
              </div>
            )}
          </Panel>
          <Panel
            className={AHEAD_PANEL}
            bodyClassName={AHEAD_BODY}
            title="Платежи впереди"
            titleId="finance-ahead"
            sub="сначала к оплате, затем на согласовании"
            actions={<AllLink href="/p/finance/requests" label="все заявки" />}
            data-testid="overview-ahead"
          >
            {ahead.rows.length === 0 ? (
              <p className="text-13 text-ink-3">Заявок к оплате и на согласовании нет.</p>
            ) : (
              <ul className={AHEAD_LIST}>
                {ahead.rows.slice(0, AHEAD_ROWS.length).map((row, index) => (
                  <li
                    key={row.id}
                    className={cn(
                      'flex h-13 items-baseline gap-3 border-b border-line py-1.5 text-13 last:border-b-0',
                      AHEAD_ROWS[index],
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <Link
                        href={`/p/finance/requests?request=${row.id}`}
                        className="block truncate text-ink-1 underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        {row.title}
                      </Link>
                      <span className="flex items-center gap-2 text-12 text-ink-3">
                        {row.state === 'pending' ? (
                          <KpiChip tone="warn">{aheadLabel(row)}</KpiChip>
                        ) : (
                          aheadLabel(row)
                        )}
                      </span>
                    </span>
                    <Amount text={money(row.amount, row.currency)} size="s" />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid grid-cols-12 items-stretch gap-3">
          <Panel
            className="col-span-12 xl:col-span-8"
            title="Последние операции"
            titleId="finance-operations"
            sub="по денежным счетам · новые по дате сверху"
            data-testid="overview-operations"
          >
            {operations.length === 0 ? (
              <p className="text-13 text-ink-3">Операций по денежным счетам пока нет.</p>
            ) : (
              <div role="table" aria-label="Последние операции" className={OPERATION_TABLE}>
                <div role="row" className={cn(OPERATION_ROW, 'pb-1.5 text-12 text-ink-3')}>
                  <span role="columnheader">Дата</span>
                  <span role="columnheader">Операция</span>
                  <span role="columnheader" className="hidden sm:block">
                    Проект
                  </span>
                  <span role="columnheader" className="text-right">
                    Сумма
                  </span>
                </div>
                {operations.map((operation) => (
                  <div
                    key={operation.id}
                    role="row"
                    className={cn(OPERATION_ROW, 'border-t border-line py-2')}
                  >
                    <span role="cell" className="text-ink-2 tabular-nums">
                      {formatDate(operation.date)}
                    </span>
                    <span role="cell" className="truncate">
                      {operation.title}
                    </span>
                    <span role="cell" className="hidden truncate text-ink-2 sm:block">
                      {operation.project ?? '—'}
                    </span>
                    <span role="cell" className="text-right">
                      {operation.transfer ? (
                        <span className="text-ink-3">перевод</span>
                      ) : (
                        operation.amounts.map((amount) => (
                          <Amount
                            key={amount.currency}
                            className="block"
                            text={money(amount.amount, amount.currency)}
                            size="s"
                            tone={amount.amount < 0n ? undefined : 'pos'}
                          />
                        ))
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Куда ушли деньги"
            titleId="finance-breakdown"
            sub="с начала бюджета"
            actions={<AllLink href="/p/finance/reports/budget" label="бюджет" />}
            data-testid="overview-breakdown"
          >
            <Breakdown dashboard={dashboard} />
          </Panel>
        </div>
      </PageBody>
    </section>
  )
}

const TILE = 'col-span-12 sm:col-span-6 xl:col-span-3'
// Below `sm` the share and the project columns step aside (their cells carry
// `hidden sm:block`), so the account and the operation keep a readable width.
// The table owns the column template and every row lays its cells on it
// (`subgrid`), so an `auto` column is as wide as its widest cell in ANY row: a
// grid per row sized each row's amounts on their own, and a column's edge
// moved from row to row (#703, fix round 6).
const ACCOUNT_TABLE =
  'grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 text-13 sm:grid-cols-[minmax(0,1fr)_auto_auto_3.5rem] sm:gap-x-6'
const ACCOUNT_ROW = 'col-span-full grid grid-cols-subgrid items-center'
const OPERATION_TABLE =
  'grid grid-cols-[4.75rem_minmax(0,1fr)_auto] gap-x-3 text-13 sm:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,10rem)_auto] sm:gap-x-4'
const OPERATION_ROW = 'col-span-full grid grid-cols-subgrid items-baseline'
const NO_BUDGET = 'бюджет не задан'

function AllLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="text-12 text-brand underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {label} →
    </Link>
  )
}

/** The figure helpers in the dashboard's display currency. */
function budgetFigures(dashboard: BudgetDashboardView) {
  const D = dashboard.display.currency
  const precision = dashboard.precisions.get(D) ?? 2
  const fig = (figure: BudgetFigure | null, cents = false) =>
    figureText(figure, D, precision, { cents })
  return { D, precision, fig, money: (figure: BudgetFigure | null) => fig(figure).text }
}

function LimitTile({ dashboard }: { dashboard: BudgetDashboardView | null }) {
  if (dashboard === null)
    return (
      <KpiTile
        className={TILE}
        data-testid="overview-remaining"
        label="Остаток лимита"
        value={<Amount text={NO_BUDGET} withheld />}
        href="/p/finance/reports/budget"
      />
    )
  const { fig, money } = budgetFigures(dashboard)
  const { glass, runway } = dashboard
  const notes: string[] = []
  if (glass.remainingShare !== null) notes.push(`${glass.remainingShare}% из ${money(glass.limit)}`)
  if (runway.case === 'value' && runway.months !== null)
    notes.push(`запас хода ${monthsText(runway.months)}`)
  else if (runway.case === 'committed') notes.push('лимит занят одобренными заявками')
  return (
    <KpiTile
      className={TILE}
      data-testid="overview-remaining"
      label="Остаток лимита"
      alarm={glass.state === 'overflow' || glass.state === 'exhausted'}
      value={<Amount {...fig(glass.remaining)} size="xl" />}
      notes={notes}
      href="/p/finance/reports/budget"
    />
  )
}

const MONTH_LOCATIVE = [
  'январе',
  'феврале',
  'марте',
  'апреле',
  'мае',
  'июне',
  'июле',
  'августе',
  'сентябре',
  'октябре',
  'ноябре',
  'декабре',
]

/** `2026-12` → «декабре». */
function inMonth(month: string): string {
  return MONTH_LOCATIVE[Number(month.slice(5, 7)) - 1] ?? month
}

function MonthTile({ dashboard }: { dashboard: BudgetDashboardView | null }) {
  const spend = dashboard === null ? null : monthSpend(dashboard.months)
  if (dashboard === null || spend?.current == null)
    return (
      <KpiTile
        className={TILE}
        data-testid="overview-month"
        label="Потрачено за месяц"
        value={<Amount text={dashboard === null ? NO_BUDGET : 'расходов пока нет'} withheld />}
      />
    )
  const { fig, money, precision } = budgetFigures(dashboard)
  const unit = 10 ** precision
  const gross = dashboard.months.map((month) => month.gross)
  const bars = gross.every((figure) => figure.status === 'known')
    ? gross.map((figure) => (figure.status === 'known' ? Number(figure.amount) / unit : 0))
    : null
  return (
    <KpiTile
      className={TILE}
      data-testid="overview-month"
      label={`Потрачено в ${inMonth(spend.current.month)}`}
      value={<Amount {...fig(spend.current.gross)} size="xl" />}
      notes={
        spend.previous === null
          ? []
          : [`в ${inMonth(spend.previous.month)} ${money(spend.previous.gross)}`]
      }
      href="/p/finance/reports/budget#budget-monthly-title"
      spark={
        bars !== null && bars.length > 1 ? (
          <Sparkline
            values={bars}
            variant="bars"
            dim={dashboard.months.map((month) => month.partial !== null)}
          />
        ) : undefined
      }
    />
  )
}

function Breakdown({ dashboard }: { dashboard: BudgetDashboardView | null }) {
  if (dashboard === null)
    return (
      <p className="text-13 text-ink-3">
        Бюджет не задан — разбивка расходов появится, когда лимит будет задан на странице бюджета.
      </p>
    )
  const { precision, fig } = budgetFigures(dashboard)
  const format = (figure: BudgetFigure | null, cents = false) => fig(figure, cents).text
  const view = (key: 'project' | 'category' | 'counterparty') =>
    groupingView(dashboard.breakdown[key], format, precision, dashboard.precisions)
  return (
    <BudgetBreakdown
      periodCaption="С начала бюджета"
      groupings={{
        project: view('project'),
        category: view('category'),
        counterparty: view('counterparty'),
      }}
    />
  )
}

type Due = { amount: bigint; other: number }

/**
 * «К оплате» — the requests in stage `pay` in the reporting currency, those
 * already paid from a company account and not posted included (EARS-371). A
 * request in another currency is counted apart and named, never converted: the
 * Bank of Russia rates are display code of the requests queue and the §J
 * report only (spec 339 EARS-553), and the queue shows the converted sum.
 */
function dueTotal(requests: FinanceExpenseRequestView[], currency: string): Due {
  const own = requests.filter((request) => request.currency === currency)
  return {
    amount: own.reduce((sum, request) => sum + request.amount, 0n),
    other: requests.length - own.length,
  }
}

function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100
  const ones = n % 10
  if (tens >= 11 && tens <= 14) return many
  if (ones === 1) return one
  if (ones >= 2 && ones <= 4) return few
  return many
}

function accountsWord(n: number): string {
  return plural(n, 'счёт', 'счёта', 'счетов')
}

function requestsGenitive(n: number): string {
  return plural(n, 'заявки', 'заявок', 'заявок')
}

function requestsWord(n: number): string {
  return plural(n, 'заявка', 'заявки', 'заявок')
}
