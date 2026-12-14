import type { BudgetFigure } from '@/lib/finance'
import { Amount } from '@/ui/amount'
import { KpiChip, KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'

import { WaterlineChart } from './BudgetCharts'
import { BudgetGlass } from './BudgetGlass'
import { Legend, Provisional } from './budget-parts'
import {
  type BudgetScreen,
  figureValue,
  monthName,
  monthShort,
  monthsText,
  PER_MONTH,
} from './budget-view'
import { PAIR_GRID } from './dynamics-layout'

/**
 * The budget dashboard's header — spec 584 §I EARS-733/734 (issue #704), the
 * owner's pick of variant «Б» in `design-source/finance/budget-header.dc.html`:
 * five figures in one row, then the dominant pair — the net result as a loss
 * over the waterline, and the runway with the figures it is computed from.
 * Everything here is cumulative since the budget started: the period switch
 * stands below and moves none of it (EARS-715).
 */
export function BudgetHeader({ screen }: { screen: BudgetScreen }) {
  return (
    <>
      <FirstRow screen={screen} />
      <div className={PAIR_GRID}>
        <NetResult screen={screen} />
        <Runway screen={screen} />
      </div>
    </>
  )
}

const isNegative = (figure: BudgetFigure) => figure.status === 'known' && figure.amount < 0n

function FirstRow({ screen }: { screen: BudgetScreen }) {
  const { dashboard, money, fig, since } = screen
  const { glass, runway, money: m } = dashboard
  const noIncome = m.income.status === 'known' && m.income.amount === 0n
  return (
    <div className="grid grid-cols-2 items-stretch gap-3 xl:grid-cols-5" data-testid="budget-money">
      <KpiTile
        className="col-span-2 xl:col-span-1"
        label="Инвестиции"
        value={<Amount {...fig(glass.limit)} size="xl" />}
        notes={['фиксированный лимит', `внесено ${money(m.contributed)}`]}
      />
      <KpiTile
        label="Доход"
        chip={noIncome ? <KpiChip tone="warn">дохода нет</KpiChip> : undefined}
        value={<Amount {...fig(m.income)} size="xl" />}
        notes={noIncome ? [since] : [since, 'доход не пополняет лимит']}
      />
      <KpiTile
        label="Потрачено"
        chip={glass.spentProvisional ? <Provisional /> : undefined}
        value={<Amount {...fig(m.spent)} size="xl" />}
        notes={[
          ...(glass.shareUsed === null ? [] : [`${glass.shareUsed}% лимита`]),
          ...(m.paidOut === null ? [] : [`выплачено ${money(m.paidOut)}`]),
        ]}
        href="#budget-monthly-title"
      />
      <KpiTile
        label="Долги участникам"
        chip={m.owedProvisional ? <Provisional /> : undefined}
        value={<Amount {...fig(m.owed)} size="xl" />}
        notes={[
          'и ещё одобрено к оплате',
          <Amount key="committed" {...fig(runway.committed)} size="m" className="text-ink-1" />,
        ]}
      />
      <KpiTile
        label="Деньги на счетах"
        value={<Amount {...fig(m.cashAtCost)} size="xl" />}
        notes={['по себестоимости']}
        href="/p/finance#finance-accounts"
      />
    </div>
  )
}

/** The net result since the budget started and the waterline as its picture (EARS-713, EARS-733). */
function NetResult({ screen }: { screen: BudgetScreen }) {
  const { dashboard, money, fig, precision } = screen
  const { netResult, glass, money: m } = dashboard
  const loss = isNegative(netResult)
  const points = dashboard.waterline.map((point, index) => ({
    key: point.month,
    label: monthShort(point.month),
    net: figureValue(point.net, precision),
    contributed: figureValue(point.contributed, precision),
    partial: dashboard.months[index]?.partial != null,
  }))
  const last = dashboard.waterline.at(-1)
  return (
    <Panel
      data-testid="budget-net-result"
      alarm={loss}
      title="Результат с начала бюджета"
      titleId="budget-net-result-title"
      sub={loss ? <KpiChip tone="bad">убыток</KpiChip> : undefined}
      actions={glass.spentProvisional ? <Provisional /> : undefined}
      bodyClassName="flex flex-col"
    >
      <div>
        <Amount {...fig(netResult)} size="xl" tone={loss ? 'neg' : undefined} />
      </div>
      <p className="mb-4 text-12 text-ink-3">
        доход {money(m.income)} − потрачено {money(m.spent)}
      </p>
      <Legend
        items={[
          { line: 'border-chart-1', label: 'накопленный результат (доход − расход)' },
          { line: 'border-chart-3', label: 'накопленные взносы' },
          { line: 'border-destructive border-dashed', label: '−лимит, справочный уровень' },
        ]}
      />
      <WaterlineChart
        points={points}
        limit={figureValue(glass.limit, precision) ?? 0}
        labels={{
          net: last === undefined ? '—' : money(last.net),
          contributed: last === undefined ? '—' : money(last.contributed),
          limit: money(negated(glass.limit)),
        }}
      />
    </Panel>
  )
}

function negated(figure: BudgetFigure): BudgetFigure {
  return figure.status === 'known' ? { status: 'known', amount: -figure.amount } : figure
}

/**
 * «Лимит закончится через» — the number of EARS-734, or the words of the case
 * that has none, over the glass (EARS-706) and the figures the number comes from.
 */
function Runway({ screen }: { screen: BudgetScreen }) {
  const { dashboard, money, fig } = screen
  const { glass, runway } = dashboard
  const remainPct = glass.fill === null ? null : Math.max(0, 1 - glass.fill) * 100
  const over = glass.state === 'overflow'
  const hasNumber = runway.case === 'value' && runway.months !== null
  const rows: { label: string; figure: BudgetFigure }[] = [
    { label: 'Уже одобрено к оплате', figure: negated(runway.committed) },
    { label: 'Свободно', figure: runway.free },
  ]
  // The burn the number was divided by, so the rows give the headline by hand.
  if (runway.divisor === 'average' && runway.avgGross !== null)
    rows.push({ label: `Средний расход за ${monthsText(runway.n)}`, figure: runway.avgGross })
  else if (runway.last !== null)
    rows.push({ label: `Расход за ${monthName(runway.last.month)}`, figure: runway.last.gross })
  return (
    <Panel
      data-testid="budget-runway"
      alarm={runway.case === 'exhausted' || runway.case === 'committed'}
      title={hasNumber ? 'Лимит закончится через' : 'Запас хода'}
      titleId="budget-runway-title"
      actions={runway.provisional ? <Provisional /> : undefined}
      bodyClassName="flex flex-col"
    >
      <BudgetGlass
        remainPct={remainPct}
        over={over}
        meterValueText={`план ${money(glass.limit)}, факт ${money(glass.spent)}`}
        headline={
          hasNumber ? (
            <>
              <div>
                <Amount text={`≈ ${monthsText(runway.months!)}`} size="xl" />
              </div>
              <div className="text-12 text-ink-3">при текущем темпе</div>
            </>
          ) : (
            <p
              className={
                runway.case === 'exhausted' || runway.case === 'committed'
                  ? 'text-16 font-medium text-neg'
                  : 'text-14 text-ink-2'
              }
            >
              {runwayWords(runway.case, runway.n)}
            </p>
          )
        }
        plan={
          <>
            <dt>План · лимит</dt>
            <dd>
              <Amount {...fig(glass.limit)} size="m" className="text-ink-1" />
            </dd>
          </>
        }
        fact={
          <>
            <dt>Факт · потрачено</dt>
            <dd data-testid="budget-spent">
              <Amount {...fig(glass.spent)} size="m" className="text-ink-1" />
            </dd>
            <dd>{glass.shareUsed === null ? '' : `использовано ${glass.shareUsed}%`}</dd>
          </>
        }
        rest={
          <>
            <dt>Осталось</dt>
            <dd data-testid="budget-remaining">
              <Amount
                {...fig(glass.remaining)}
                size="m"
                tone={over ? 'neg' : undefined}
                className={over ? undefined : 'text-ink-1'}
              />
            </dd>
          </>
        }
        footnote={
          <div className="mt-4">
            <dl className="text-12 text-ink-2">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-baseline justify-between gap-3 border-t border-line py-2"
                >
                  <dt>{row.label}</dt>
                  <dd>
                    <Amount
                      {...fig(row.figure)}
                      size="s"
                      tone={
                        row.figure === runway.free && isNegative(row.figure) ? 'neg' : undefined
                      }
                      className="text-right"
                    />
                  </dd>
                </div>
              ))}
            </dl>
            {runway.n > 0 && <p className="mt-2 text-12 text-ink-3">{burnSentence(screen)}</p>}
            {glass.provisional !== null && (
              <p className="mt-2 text-12 text-ink-3">
                В потраченном предварительно {money(glass.provisional.amount)} · открытых долгов в
                валюте: {glass.provisional.count}
              </p>
            )}
          </div>
        }
      />
    </Panel>
  )
}

function runwayWords(runwayCase: BudgetScreen['dashboard']['runway']['case'], n: number): string {
  switch (runwayCase) {
    case 'exhausted':
      return 'лимит исчерпан'
    case 'committed':
      return 'лимит занят одобренными заявками'
    case 'needMonth':
      return 'нужен хотя бы один полный месяц'
    case 'noSpend':
      return `за последние ${monthsText(n)} расходов по бюджету не было`
    default:
      return 'не посчитан'
  }
}

/** Both burns the rule chooses between, and the net burn it leaves out (EARS-707, EARS-734). */
function burnSentence({ dashboard, money }: BudgetScreen): string {
  const { runway } = dashboard
  const last =
    runway.last === null ? '' : `${monthName(runway.last.month)}, ${money(runway.last.gross)}`
  const average = `среднее за ${monthsText(runway.n)}, ${money(runway.avgGross)}`
  const net = `Чистый расход, после дохода, в среднем ${money(runway.avgNet)}${PER_MONTH}; в расчёт он не входит.`
  if (runway.divisor === null) return `Расход: ${last}; ${average}. ${net}`
  const other = runway.divisor === 'last' ? average : last
  return `Делим на больший из двух расходов; второй — ${other}. ${net}`
}
