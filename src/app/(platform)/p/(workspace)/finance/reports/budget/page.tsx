import Link from 'next/link'
import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  BUDGET_PERIODS,
  FINANCE_APPROVE_ROLE,
  getBudgetDashboard,
  getFirstOperationOn,
  getLiveBudget,
  listCurrencies,
  parseBudgetPeriod,
  type BudgetDashboardView as BudgetDashboard,
  type BudgetFigure,
  type FinanceActor,
} from '@/lib/finance'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'
import { Amount } from '@/ui/amount'
import { KpiChip, KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'
import { Sparkline } from '@/ui/sparkline'
import { cn } from '@/ui/utils'

import { PageBody, PageHead } from '../../PageHead'

import { BudgetBreakdown } from './BudgetBreakdown'
import { CHART_WIDTH, MonthlyBurnChart, WaterlineChart } from './BudgetCharts'
import { BudgetLimitActions } from './BudgetLimitActions'
import { groupingView } from './grouping-view'
import { SegmentedNav } from './SegmentedNav'
import {
  budgetHref,
  differenceText,
  figureText,
  type FigureText,
  longDate,
  monthShort,
  segmentLabel,
} from './budget-view'

/**
 * `/p/finance/reports/budget` «Бюджет BBM» — spec 584 (issue #586), in the `/p`
 * visual language of #703: option A of `design-source/finance/visual-language/`
 * (KPI tile row, 8 + 4 panel pairs on the 12-column grid, the vertical glass,
 * the ranked bar list in place of the treemap). Every number is the finance module's
 * (`getBudgetDashboard`, one §D replay per read, EARS-702); this route only
 * formats and places it. Reading is open to every member (EARS-701); the
 * (platform) layout is the sign-in gate and the limit writes are refused by
 * the module without `finance-approve` (EARS-723).
 *
 * The ₽/$/€ switch (spec 584 §G) travels as `?currency=`, the period as
 * `?period=`; the module converts, this route only says how: one pointer line
 * under the header while the view is converted, and the «Как посчитано» block
 * at the bottom (the conversion rules, EARS-729's marked months, the relation
 * lines of EARS-722 item 4, the waterline notes). No figure carries a rate mark.
 */
export const dynamic = 'force-dynamic'

const ROUTE = '/p/finance/reports/budget'

export default async function BudgetDashboardPage({
  searchParams = Promise.resolve({}),
}: {
  searchParams?: Promise<{ period?: string | string[]; currency?: string | string[] }>
}) {
  const query = await searchParams
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)
  const period = parseBudgetPeriod(first(query.period))
  const session = await auth()
  // The /p layout's gate, answered again HERE: «Выйти» re-renders this route in
  // the sign-out action's own response with the session already gone, and Next
  // renders a page in parallel with its layouts — so the layout's redirect does
  // not keep this body from handing an empty actor to the finance module.
  const gate = resolveClaimGate(session, ROUTE, PLATFORM_USER_ROLE)
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  const actor: FinanceActor = {
    email: session?.user?.email?.trim().toLowerCase() ?? '',
    roles: (session?.user as { roles?: string[] } | undefined)?.roles ?? [],
  }
  const canApprove = actor.roles.includes(FINANCE_APPROVE_ROLE)
  const [budget, currencies] = await Promise.all([getLiveBudget(actor), listCurrencies()])
  const currencyOptions = currencies.map((c) => ({
    code: c.code,
    name: c.name,
    precision: c.precision,
  }))
  const computedAt = new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'Europe/Moscow',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date())

  if (budget === null) {
    const firstOn = (await getFirstOperationOn(actor)) ?? moscowDate()
    return (
      <section aria-labelledby="budget-heading">
        <PageHead
          title="Бюджет BBM"
          titleId="budget-heading"
          back={BACK}
          sub={`рассчитано ${computedAt}`}
          actions={
            canApprove ? (
              <BudgetLimitActions
                current={null}
                currencies={currencyOptions}
                defaultStartsOn={firstOn}
              />
            ) : null
          }
        />
        <PageBody>
          <Panel title="Бюджет не задан" titleId="budget-none" className="max-w-[720px]">
            <p className="text-13 text-ink-2">
              {canApprove
                ? 'Задайте лимит — дашборд покажет, сколько потрачено, сколько осталось и на сколько месяцев хватит.'
                : 'Лимит задаёт участник с ролью finance-approve. Пока бюджета нет, цифр на этой странице нет.'}
            </p>
          </Panel>
        </PageBody>
      </section>
    )
  }

  const dashboard = (await getBudgetDashboard(actor, {
    period,
    currency: first(query.currency),
  }))!
  const B = dashboard.currency
  const D = dashboard.display.currency
  const precision = dashboard.precisions.get(D) ?? 2
  const fig = (figure: BudgetFigure | null, cents = false) =>
    figureText(figure, D, precision, { cents })
  const money = (figure: BudgetFigure | null, cents = false) => fig(figure, cents).text
  const diff = (amount: bigint | null) =>
    amount === null ? null : differenceText(amount, D, precision)
  const since = `с ${longDate(dashboard.startsOn)}`
  const { display } = dashboard
  const view: View = { dashboard, money, fig, diff, B, D }
  const nameOf = (code: string) => currencies.find((c) => c.code === code)?.name ?? code

  return (
    <section aria-labelledby="budget-heading">
      <PageHead
        title="Бюджет BBM"
        titleId="budget-heading"
        back={BACK}
        sub={`${budget.name} · валюта бюджета ${B} · ${since} · рассчитано ${computedAt}`}
        actions={
          <>
            {dashboard.candidates.length > 1 && (
              <SegmentedNav
                label="Валюта итога"
                testId="budget-currencies"
                segments={dashboard.candidates.map((candidate) => ({
                  key: candidate.code,
                  label: segmentLabel(candidate.code),
                  href: budgetHref(period, candidate.code),
                  current: candidate.code === D,
                  disabledReason: candidate.disabled
                    ? `${nameOf(candidate.code)}: нет курса ЦБ для ${candidate.code}`
                    : null,
                }))}
              />
            )}
            {canApprove ? (
              <BudgetLimitActions
                current={{
                  id: budget.id,
                  name: budget.name,
                  limitAmount: budget.limitAmount.toString(),
                  currency: budget.currency,
                  startsOn: budget.startsOn,
                }}
                currencies={currencyOptions}
                defaultStartsOn={budget.startsOn}
              />
            ) : null}
          </>
        }
      />
      <PageBody>
        {display.staleSince !== null && (
          <p
            className="rounded-md bg-warn-bg px-3 py-1.5 text-12 text-warn"
            data-testid="budget-stale-rates"
          >
            Курсы ЦБ устарели: последние — на {longDate(display.staleSince)}.
          </p>
        )}
        {display.converted && (
          <p className="text-12 text-ink-3" data-testid="budget-rate-line">
            Суммы пересчитаны в {D} ·{' '}
            <a
              href="#budget-method"
              className="text-brand underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              как пересчитано
            </a>
          </p>
        )}
        {dashboard.empty && (
          <p className="rounded-md border border-dashed border-line-strong px-3.5 py-2.5 text-13 text-ink-3">
            С {longDate(dashboard.startsOn)} операций нет.
          </p>
        )}

        <MoneyTiles view={view} since={since} precision={precision} />

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <h2 className="text-16 font-semibold">Динамика</h2>
          <span className="text-12 text-ink-3">{periodCaption(dashboard)}</span>
          <span className="ml-auto">
            <SegmentedNav
              label="Период"
              testId="budget-periods"
              segments={BUDGET_PERIODS.map((option) => ({
                key: option.value,
                label: option.label,
                href: budgetHref(option.value, D),
                current: option.value === period,
              }))}
            />
          </span>
        </div>
        <Dynamics view={view} precision={precision} since={since}>
          <Panel
            className="col-span-12 xl:col-span-4"
            title="Куда ушли деньги"
            titleId="budget-breakdown"
            sub="доля потраченного за период · строка открывает операции"
          >
            <BudgetBreakdown
              periodCaption={periodCaption(dashboard)}
              groupings={{
                project: groupingView(
                  dashboard.breakdown.project,
                  money,
                  precision,
                  dashboard.precisions,
                ),
                category: groupingView(
                  dashboard.breakdown.category,
                  money,
                  precision,
                  dashboard.precisions,
                ),
                counterparty: groupingView(
                  dashboard.breakdown.counterparty,
                  money,
                  precision,
                  dashboard.precisions,
                ),
              }}
            />
          </Panel>
        </Dynamics>
        <Method view={view} />
      </PageBody>
    </section>
  )
}

/** EARS-729 item 2 — the month columns that sum an item at a dated rate. */
function markedMonths(dashboard: BudgetDashboard): string[] {
  return dashboard.months
    .filter((month) => month.inPeriod)
    .filter((month) => month.gross.status === 'known' && (month.gross.cbr?.items ?? 0) > 0)
    .map((month) => monthShort(month.month))
}

const MOSCOW_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The create form's `starts_on` prefill when the ledger has no operation yet. */
function moscowDate(): string {
  return MOSCOW_DATE.format(new Date())
}

function periodCaption(dashboard: BudgetDashboard): string {
  if (dashboard.period.key === 'all')
    return `С начала бюджета, ${longDate(dashboard.startsOn)} — по ${longDate(dashboard.period.to)}`
  return `${longDate(dashboard.period.from)} — ${longDate(dashboard.period.to)}`
}

type Money = (figure: BudgetFigure | null, cents?: boolean) => string
/** A figure for `Amount`: its text AND whether it is withheld (EARS-720). */
type Fig = (figure: BudgetFigure | null, cents?: boolean) => FigureText

type View = {
  dashboard: BudgetDashboard
  money: Money
  fig: Fig
  diff: (amount: bigint | null) => string | null
  B: string
  D: string
}

/** One line of the «Как посчитано» block. */
function MethodLine({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p className="mt-1.5 text-12 text-ink-3 first:mt-0" data-testid={testId}>
      {children}
    </p>
  )
}

/**
 * «Как посчитано» — the page's one methodology block, at the very bottom (owner,
 * 2026-11-26, live-stand acceptance: no per-figure rate captions, one place that
 * says how the figures were converted). Spec 584 §G; a withheld figure still
 * renders as unknown in place (EARS-720) — that is data, not methodology.
 */
function Method({ view }: { view: View }) {
  const { dashboard, diff, B, D } = view
  const { display } = dashboard
  const stockDate = display.stockRate === null ? null : longDate(display.stockRate)
  const months = markedMonths(dashboard)
  const relation = (testId: string, amount: bigint | null, text: (d: string) => string) => {
    const d = diff(amount)
    return d === null ? null : <MethodLine testId={testId}>{text(d)}</MethodLine>
  }
  return (
    <Panel title="Как посчитано" titleId="budget-method">
      <Equation view={view} />
      <div data-testid="budget-method" className="mt-3">
        {display.converted ? (
          <>
            <MethodLine>
              Операции, выплаты и предварительная часть — по фактическому курсу каждой операции;
              лимит, остаток, долги участникам и деньги на счетах —{' '}
              {stockDate === null
                ? `нет курса ЦБ на ${longDate(dashboard.today)}`
                : `по курсу ЦБ на ${stockDate}`}
              . Графики совпадают по форме с видом в {B} с точностью до разницы курсов операций.
            </MethodLine>
            <MethodLine testId="budget-method-fallback">
              {display.fallback === null || display.fallback.operations === 0
                ? 'По курсу ЦБ операций периода нет.'
                : `По курсу ЦБ, у операции нет своего курса: ${display.fallback.operations} из ${display.fallback.of} операций периода.`}
              {months.length > 0 && ` Месяцы с такими операциями: ${months.join(', ')}.`}
            </MethodLine>
            {relation(
              'budget-limit-difference',
              display.differences.limit,
              (d) =>
                `В ${D} лимит ≠ потрачено + остаток на ${d}: лимит и остаток — по курсу ЦБ, расходы — по курсу операций; точно — в ${B}.`,
            )}
            {relation(
              'budget-provisional-difference',
              display.differences.provisional,
              (d) =>
                `В ${D} предварительная часть ≠ её доле в долгах участникам на ${d}: долги — по курсу ЦБ, предварительная часть — по курсу операций; точно — в ${B}.`,
            )}
            {relation(
              'budget-equation-difference',
              display.differences.equation,
              (d) =>
                `В ${D} взносы + доход ≠ потрачено + на счетах − долги на ${d}: на счетах и долги — по курсу ЦБ, взносы, доход и расходы — по курсу операций; точно — в ${B}.`,
            )}
            {dashboard.money.paidOut !== null &&
              relation(
                'budget-paid-out-difference',
                display.differences.paidOut,
                (d) =>
                  `В ${D} потрачено ≠ выплачено + долги участникам на ${d}: долги — по курсу ЦБ, расходы и выплаты — по курсу операций; точно — в ${B}.`,
              )}
            {dashboard.waterlineNote === 'rate' && (
              <MethodLine testId="budget-waterline-note">
                В {D} уровень −лимит пересчитан по последнему курсу ЦБ, а ватерлиния — по курсу
                каждой операции, поэтому их пересечение может не совпасть с «лимит исчерпан»: это
                решается в {B}.
              </MethodLine>
            )}
            <MethodLine>
              <Link
                href="/p/finance/reports/market-rate"
                className="text-brand underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                Курс против рынка
              </Link>
            </MethodLine>
          </>
        ) : (
          <MethodLine>Все суммы в {B}, точно, без пересчёта.</MethodLine>
        )}
        {dashboard.runway.n > 0 && (
          <MethodLine testId="budget-method-runway">
            Запас хода = остаток лимита ÷ средний валовый расход{' '}
            {view.money(dashboard.runway.avgGross)} за {dashboard.runway.n} мес. (
            {monthRange(dashboard.runway.averagedMonths)}); чистый расход —{' '}
            {view.money(dashboard.runway.avgNet)} в мес. Доход в запас хода не входит.
          </MethodLine>
        )}
        <MethodLine>Деньги на счетах — по себестоимости.</MethodLine>
        <MethodLine>
          Сторно убирает операцию из её собственного месяца: возврат от поставщика уменьшает месяц
          расхода, а не месяц возврата, поэтому прошлый месяц может измениться.
        </MethodLine>
        {dashboard.waterlineNote === 'income' && (
          <MethodLine testId="budget-waterline-note">
            Ватерлиния пересекает −лимит не в тот момент, когда стакан пустеет: доход не пополняет
            лимит, поэтому они совпадают, только пока дохода нет.
          </MethodLine>
        )}
      </div>
    </Panel>
  )
}

const BACK = { href: '/p/finance', label: 'Финансы', testId: 'budget-back' }

const Prov = () => <KpiChip tone="warn">предварительно</KpiChip>

/**
 * The vertical glass (#703 amendment of the owner's pick: the budget «стакан»
 * brought back into option A, restyled in the language) — the remaining limit
 * as the level of a vessel, the plan / fact / remaining read out beside it.
 */
function Glass({ view, since }: { view: View; since: string }) {
  const { dashboard, money, fig } = view
  const { glass } = dashboard
  const remainPct = glass.fill === null ? null : Math.max(0, 1 - glass.fill) * 100
  const over = glass.state === 'overflow'
  return (
    <Panel
      className="col-span-12 xl:col-span-4"
      title="Остаток лимита"
      titleId="budget-glass-title"
      sub={`весь бюджет · ${since}`}
      actions={glass.spentProvisional ? <Prov /> : undefined}
    >
      <div aria-label="Стакан бюджета" data-testid="budget-glass">
        <div data-testid="budget-remaining">
          <Amount {...fig(glass.remaining, true)} size="xl" tone={over ? 'neg' : undefined} />
        </div>
        <div className="text-12 text-ink-3">
          {glass.state === 'overflow' || glass.state === 'exhausted'
            ? 'лимит исчерпан'
            : glass.remainingShare === null
              ? '—'
              : `в стакане ${glass.remainingShare}%`}
        </div>
        <div className="mt-3 grid grid-cols-[88px_minmax(0,1fr)] items-stretch gap-4">
          <div
            role="meter"
            aria-label="Остаток лимита"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={remainPct === null ? undefined : Number(remainPct.toFixed(1))}
            aria-valuetext={`план ${money(glass.limit)}, факт ${money(glass.spent)}`}
            className={cn(
              'relative h-[220px] overflow-hidden rounded-b-[14px] border-2 border-t-0 bg-sunken',
              over ? 'border-neg' : 'border-line-strong',
            )}
          >
            <div className="absolute -inset-x-0.5 top-0 border-t-2 border-dashed border-line-strong" />
            {remainPct !== null && (
              <div
                className="absolute inset-x-0 bottom-0 bg-series-1"
                style={{ height: `${remainPct}%` }}
              />
            )}
            {over && (
              <div className="absolute inset-x-0 top-0 bg-bad-bg px-1 py-0.5 text-center text-11 text-neg">
                перерасход
              </div>
            )}
          </div>
          <dl className="flex h-[220px] flex-col justify-between text-12 text-ink-3">
            <div>
              <dt>План · лимит</dt>
              <dd>
                <Amount {...fig(glass.limit, true)} size="m" className="text-ink-1" />
              </dd>
            </div>
            <div>
              <dt>Факт · потрачено</dt>
              <dd data-testid="budget-spent">
                <Amount {...fig(glass.spent)} size="m" className="text-ink-1" />
              </dd>
              <dd>{glass.shareUsed === null ? '' : `использовано ${glass.shareUsed}%`}</dd>
            </div>
            <div>
              <dt>Осталось</dt>
              <dd>
                <Amount {...fig(glass.remaining, true)} size="m" className="text-ink-1" />
              </dd>
            </div>
          </dl>
        </div>
        {glass.provisional !== null && (
          <p className="mt-3 text-12 text-ink-3">
            из них предварительно {money(glass.provisional.amount)} · открытых долгов в валюте:{' '}
            {glass.provisional.count}
          </p>
        )}
      </div>
    </Panel>
  )
}

const RUNWAY_TEXT: Record<string, string> = {
  withheld: 'не посчитан',
  exhausted: 'лимит исчерпан',
  needMonth: 'нужен хотя бы один полный месяц',
}

function monthRange(months: string[]): string {
  if (months.length === 0) return ''
  const first = monthShort(months[0]!)
  const last = monthShort(months.at(-1)!)
  return first === last ? first : `${first}–${last}`
}

/** Geometry only: a figure's magnitude for a bar's width. */
function figureValueSafe(figure: BudgetFigure): number | null {
  return figure.status === 'known' ? Number(figure.amount) : null
}

/**
 * The KPI tile row (#703): what was put in, what came in, what left, what is
 * owed, what is on the accounts, and how long the rest lasts — each tile a
 * label, the figure, one-fact notes and, where the module has a series for it,
 * a sparkline. The tiles' tone (alarms, header figures) is #704's.
 */
function MoneyTiles({ view, since, precision }: { view: View; since: string; precision: number }) {
  const { dashboard, money, fig } = view
  const m = dashboard.money
  const { runway } = dashboard
  const unit = 10 ** precision
  const series = (figures: BudgetFigure[]) =>
    figures.every((f) => f.status === 'known')
      ? figures.map((f) => (f.status === 'known' ? Number(f.amount) / unit : 0))
      : null
  const months = dashboard.months.filter((month) => month.inPeriod)
  const gross = series(months.map((month) => month.gross))
  const contributed = series(dashboard.waterline.map((point) => point.contributed))
  const tile = 'col-span-6 md:col-span-4 xl:col-span-2'
  return (
    <div className="grid grid-cols-12 items-stretch gap-3" data-testid="budget-money">
      <KpiTile
        className={tile}
        label="Взносы"
        value={<Amount {...fig(m.contributed)} size="xl" />}
        notes={[since]}
        href="#budget-waterline-title"
        spark={
          contributed !== null && contributed.length > 1 ? (
            <Sparkline values={contributed} variant="step" tone="series-2" />
          ) : undefined
        }
      />
      <KpiTile
        className={tile}
        label="Доход"
        value={<Amount {...fig(m.income)} size="xl" />}
        notes={['доход не пополняет лимит']}
      />
      <KpiTile
        className={tile}
        label="Потрачено"
        chip={dashboard.glass.spentProvisional ? <Prov /> : undefined}
        value={<Amount {...fig(m.spent)} size="xl" />}
        notes={[
          dashboard.glass.shareUsed === null ? since : `${dashboard.glass.shareUsed}% лимита`,
        ]}
        href="#budget-monthly-title"
        spark={
          gross !== null && gross.length > 1 ? (
            <Sparkline
              values={gross}
              variant="bars"
              dim={months.map((month) => month.partial !== null)}
            />
          ) : undefined
        }
      />
      <KpiTile
        className={tile}
        label="Долги участникам"
        chip={m.owedProvisional ? <Prov /> : undefined}
        value={<Amount {...fig(m.owed, true)} size="xl" />}
        notes={m.paidOut === null ? [] : [`выплачено ${money(m.paidOut, true)}`]}
      />
      <KpiTile
        className={tile}
        label="Деньги на счетах"
        value={<Amount {...fig(m.cashAtCost, true)} size="xl" />}
        notes={['по себестоимости']}
      />
      <KpiTile
        className={tile}
        label="Запас хода"
        chip={runway.provisional ? <Prov /> : undefined}
        data-testid="budget-runway"
        value={
          runway.case === 'value' ? (
            <Amount text={`${runway.months} мес.`} size="xl" />
          ) : (
            <span className="text-14 text-ink-2">
              {runway.case === 'noSpend'
                ? `за последние ${runway.n} мес. расходов по бюджету не было`
                : RUNWAY_TEXT[runway.case]}
            </span>
          )
        }
        notes={runway.n > 0 ? [`при расходе ${money(runway.avgGross)} в мес.`] : []}
        href="#budget-method"
      />
    </div>
  )
}

/** Contributed + income = spent + cash − owed — the reconciliation, at the top of «Как посчитано». */
function Equation({ view }: { view: View }) {
  const { dashboard, money } = view
  const m = dashboard.money
  return (
    <div className="text-13 text-ink-2 tabular-nums" data-testid="budget-equation">
      {m.equation !== null ? (
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span>
            Взносы + доход ={' '}
            <b className="font-semibold text-ink-1">
              {money({ status: 'known', amount: m.equation.left }, true)}
            </b>
          </span>
          <span className="font-semibold text-ink-1">
            {m.equation.left === m.equation.right ? '=' : '≠'}
          </span>
          <span>
            потрачено + на счетах − долги ={' '}
            <b className="font-semibold text-ink-1">
              {money({ status: 'known', amount: m.equation.right }, true)}
            </b>
          </span>
        </div>
      ) : m.reconciles ? (
        <p>Сверка не показана: часть цифр не посчитана.</p>
      ) : (
        <p>
          Операции до {longDate(dashboard.startsOn)} — вне стакана, поэтому цифры между собой не
          сходятся, и сверка не показана.
        </p>
      )}
    </div>
  )
}

/**
 * The two 8 + 4 rows under the period switch: the monthly burn beside the glass,
 * the waterline beside «Куда ушли деньги» (`children`).
 */
function Dynamics({
  view,
  precision,
  since,
  children,
}: {
  view: View
  precision: number
  since: string
  children: React.ReactNode
}) {
  const { dashboard, money } = view
  const unit = 10 ** precision
  const inPeriod = dashboard.months
    .map((month, index) => ({ month, index }))
    .filter(({ month }) => month.inPeriod)
  const toNumber = (figure: BudgetFigure) =>
    figure.status === 'known' ? Number(figure.amount) / unit : null
  const columns = inPeriod.map(({ month }) => ({
    key: month.month,
    label: monthShort(month.month),
    gross: toNumber(month.gross),
    net: toNumber(month.net),
    partial: month.partial !== null,
    provisional: month.provisional,
  }))
  const { runway } = dashboard
  const averagedIdx = runway.averagedMonths
    .map((key) => columns.findIndex((column) => column.key === key))
    .filter((index) => index >= 0)
  const averages =
    runway.avgGross?.status === 'known' &&
    runway.avgNet?.status === 'known' &&
    averagedIdx.length > 0
      ? {
          gross: Number(runway.avgGross.amount) / unit,
          net: Number(runway.avgNet.amount) / unit,
          grossText: money(runway.avgGross),
          netText: money(runway.avgNet),
          from: averagedIdx[0]!,
          to: averagedIdx.at(-1)!,
          caption: `за ${runway.n} мес.: ${monthRange(runway.averagedMonths)}`,
        }
      : null
  const points = inPeriod.map(({ month, index }) => {
    const point = dashboard.waterline[index]!
    return {
      key: month.month,
      label: monthShort(month.month),
      net: toNumber(point.net),
      contributed: toNumber(point.contributed),
      partial: month.partial !== null,
    }
  })
  const last = dashboard.waterline.at(-1)
  const water = {
    points,
    limit: (figureValueSafe(dashboard.glass.limit) ?? 0) / unit,
    labels: {
      net: last === undefined ? '—' : money(last.net),
      contributed: last === undefined ? '—' : money(last.contributed),
      limit:
        dashboard.glass.limit.status === 'known'
          ? money({ status: 'known' as const, amount: -dashboard.glass.limit.amount })
          : money(dashboard.glass.limit),
    },
  }
  return (
    <>
      <div className="grid grid-cols-12 items-stretch gap-3">
        <Panel
          className="col-span-12 xl:col-span-8"
          title="Расход по месяцам"
          titleId="budget-monthly-title"
          sub={`валовый и чистый · линии — среднее за ${runway.n || 3} полных месяца`}
        >
          <Legend
            items={[
              { swatch: 'bg-chart-1', label: 'валовый расход' },
              { swatch: 'bg-chart-2', label: 'чистый расход (после дохода)' },
              { line: 'border-chart-4', label: `среднее валового за ${runway.n} мес.` },
              { line: 'border-chart-5 border-dashed', label: 'среднее чистого' },
              { hatch: true, label: `неполный месяц, по ${longDate(dashboard.today)}` },
            ]}
          />
          <div data-testid="budget-monthly">
            <div className="hidden md:block">
              <MonthlyBurnChart columns={columns} averages={averages} />
            </div>
            <div className="md:hidden">
              <MonthlyBurnChart columns={columns} averages={averages} width={CHART_WIDTH.narrow} />
            </div>
          </div>
        </Panel>
        <Glass view={view} since={since} />
      </div>
      <div className="grid grid-cols-12 items-stretch gap-3">
        <Panel
          className="col-span-12 xl:col-span-8"
          title="Ватерлиния"
          titleId="budget-waterline-title"
          sub="накопленный результат против взносов и уровня −лимит"
        >
          <Legend
            items={[
              { line: 'border-chart-1', label: 'накопленный результат (доход − расход)' },
              { line: 'border-chart-3', label: 'накопленные взносы' },
              { line: 'border-destructive border-dashed', label: '−лимит, справочный уровень' },
            ]}
          />
          <div data-testid="budget-waterline">
            <div className="hidden md:block">
              <WaterlineChart {...water} />
            </div>
            <div className="md:hidden">
              <WaterlineChart {...water} width={CHART_WIDTH.narrow} />
            </div>
          </div>
        </Panel>
        {children}
      </div>
    </>
  )
}

function Legend({
  items,
}: {
  items: { label: string; swatch?: string; line?: string; hatch?: boolean }[]
}) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1.5 text-12 text-ink-2">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          {item.swatch && <i className={cn('inline-block size-2.5 rounded-[3px]', item.swatch)} />}
          {item.line && <i className={cn('inline-block w-4 border-t-2', item.line)} />}
          {item.hatch && (
            <i
              className="inline-block size-2.5 rounded-[3px] outline outline-1 -outline-offset-1 outline-chart-1"
              style={{
                background:
                  'repeating-linear-gradient(45deg, var(--chart-1) 0 2px, transparent 2px 5px)',
              }}
            />
          )}
          {item.label}
        </span>
      ))}
    </div>
  )
}
