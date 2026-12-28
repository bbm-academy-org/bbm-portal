import Link from 'next/link'
import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  BUDGET_PERIODS,
  FINANCE_APPROVE_ROLE,
  getApprovalSettingsInForce,
  getBudgetDashboard,
  getFirstOperationOn,
  getLiveBudget,
  listCurrencies,
  parseBudgetPeriod,
  type BudgetDashboardView as BudgetDashboard,
  type FinanceActor,
} from '@/lib/finance'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'
import { Button } from '@/ui/button'
import { Panel } from '@/ui/panel'
import { cn } from '@/ui/utils'

import { PageBody, PageHead } from '../../PageHead'
import { RulesLink } from '../../RulesLink'

import { ApprovalRules } from './ApprovalRules'
import { BudgetBreakdown } from './BudgetBreakdown'
import { MonthlyBurnChart } from './BudgetCharts'
import { BudgetHeader } from './BudgetHeader'
import { BudgetLimitActions } from './BudgetLimitActions'
import { Legend } from './budget-parts'
import { PAIR_GRID } from './dynamics-layout'
import { groupingView } from './grouping-view'
import { SegmentedNav } from './SegmentedNav'
import {
  budgetHref,
  budgetScreen,
  type BudgetScreen,
  differenceText,
  figureValue,
  longDate,
  monthName,
  monthRange,
  monthShort,
  monthsText,
  PER_MONTH,
  segmentLabel,
} from './budget-view'

/**
 * `/p/finance/reports/budget` «Бюджет BBM» — spec 584 (issue #586), in the `/p`
 * visual language of #703: option A of `design-source/finance/visual-language/`
 * recomposed by #704 (`design-source/finance/budget-header.dc.html`):
 * the header (`BudgetHeader`), then the period switch over the monthly burn and
 * the ranked «Куда ушли деньги». Every number is the finance module's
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
  const [budget, currencies, approvalSettings] = await Promise.all([
    getLiveBudget(actor),
    listCurrencies(),
    getApprovalSettingsInForce(actor),
  ])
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
            <>
              <ApprovalLinks />
              {canApprove && (
                <BudgetLimitActions
                  current={null}
                  currencies={currencyOptions}
                  defaultStartsOn={firstOn}
                />
              )}
            </>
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
          <ApprovalRules settings={approvalSettings} />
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
  const screen = budgetScreen(dashboard)
  const { money, precision, since } = screen
  const diff = (amount: bigint | null) =>
    amount === null ? null : differenceText(amount, D, precision)
  const { display } = dashboard
  const view: View = { dashboard, money, diff, B, D }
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
            <ApprovalLinks />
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

        <BudgetHeader screen={screen} />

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
        <div className={PAIR_GRID}>
          <MonthlyBurn screen={screen} />
          <Panel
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
        </div>
        <Method view={view} />
        <ApprovalRules settings={approvalSettings} />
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

type View = {
  dashboard: BudgetDashboard
  money: BudgetScreen['money']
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
              лимит, остаток, долги участникам, одобрено к оплате и деньги на счетах —{' '}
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
            «Лимит закончится через» = (остаток лимита − одобрено к оплате{' '}
            {view.money(dashboard.runway.committed, true)}) ÷ больший из двух расходов: последний
            полный месяц
            {dashboard.runway.last !== null &&
              ` (${monthName(dashboard.runway.last.month)}, ${view.money(dashboard.runway.last.gross)})`}{' '}
            или среднее за {monthsText(dashboard.runway.n)} (
            {monthRange(dashboard.runway.averagedMonths)}, {view.money(dashboard.runway.avgGross)}).
            Чистый расход — {view.money(dashboard.runway.avgNet)}
            {PER_MONTH} Доход в расчёт не входит. Одобрено к оплате — одобренные заявки на расход,
            которые ещё не проведены.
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

/** The budgets the team approves by vote, and the rules at the end of this page (spec 746). */
function ApprovalLinks() {
  return (
    <>
      <Button asChild variant="outline" size="sm">
        <Link href="/p/finance/budgets">Все бюджеты</Link>
      </Button>
      <RulesLink here />
    </>
  )
}

const BACK = { href: '/p/finance', label: 'Финансы', testId: 'budget-back' }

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
 * Monthly burn under the period switch (EARS-710…712): gross beside net, net in
 * the loss colour with the word in the legend (EARS-733), and the averages over
 * the months they average.
 */
function MonthlyBurn({ screen }: { screen: BudgetScreen }) {
  const { dashboard, money, precision } = screen
  const { runway } = dashboard
  const columns = dashboard.months
    .filter((month) => month.inPeriod)
    .map((month) => ({
      key: month.month,
      label: monthShort(month.month),
      gross: figureValue(month.gross, precision),
      net: figureValue(month.net, precision),
      partial: month.partial !== null,
      provisional: month.provisional,
    }))
  const averagedIdx = runway.averagedMonths
    .map((key) => columns.findIndex((column) => column.key === key))
    .filter((index) => index >= 0)
  const gross = runway.avgGross === null ? null : figureValue(runway.avgGross, precision)
  const net = runway.avgNet === null ? null : figureValue(runway.avgNet, precision)
  const averages =
    gross !== null && net !== null && averagedIdx.length > 0
      ? {
          gross,
          net,
          grossText: money(runway.avgGross),
          netText: money(runway.avgNet),
          from: averagedIdx[0]!,
          to: averagedIdx.at(-1)!,
          caption: monthRange(runway.averagedMonths),
        }
      : null
  const covered = columns.some((column) => column.net !== null && column.net < 0)
  return (
    <Panel
      title="Расход по месяцам"
      titleId="budget-monthly-title"
      bodyClassName="flex flex-col"
      sub="валовый и чистый"
    >
      <Legend
        items={[
          { swatch: 'bg-chart-4', label: 'валовый расход' },
          {
            swatch: 'border-2 border-neg bg-neg/35',
            label: 'чистый расход — убыток (после дохода)',
          },
          ...(covered
            ? [{ swatch: 'border-2 border-pos bg-pos/35', label: 'месяц без убытка' }]
            : []),
          ...(averages === null
            ? []
            : [
                { line: 'border-ink-2', label: `среднее валового за ${monthsText(runway.n)}` },
                {
                  line: cn('border-dashed', averages.net > 0 ? 'border-neg' : 'border-pos'),
                  label: 'среднее чистого',
                },
              ]),
          { hatch: true, label: `неполный месяц, по ${longDate(dashboard.today)}` },
        ]}
      />
      <MonthlyBurnChart columns={columns} averages={averages} />
    </Panel>
  )
}
