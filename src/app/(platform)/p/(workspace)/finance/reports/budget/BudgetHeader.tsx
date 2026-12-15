import { ArrowDownToLine, ArrowUpFromLine, Clock, Landmark, Minus, Wallet } from 'lucide-react'
import type React from 'react'

import type { BudgetFigure } from '@/lib/finance'
import { Amount } from '@/ui/amount'
import { KpiChip, KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'

import { WaterlineChart } from './BudgetCharts'
import { BudgetGlass } from './BudgetGlass'
import { BudgetVerdict, ResultBadge, VerdictIcon } from './BudgetVerdict'
import { Legend, Provisional } from './budget-parts'
import {
  type BudgetScreen,
  compactNumber,
  figureValue,
  monthName,
  MONEY_SPACE,
  monthShort,
  monthsText,
} from './budget-view'
import { PAIR_GRID } from './dynamics-layout'
import { resultInState, type VerdictView, verdictView } from './verdict-view'

/**
 * The budget dashboard's header — spec 584 EARS-733/734 and §J (issue #704), the
 * frame the owner approved on 2026-12-15 (`design-source/finance/budget-header.dc.html`):
 * the verdict band, five figures in one row, then the dominant pair — the net
 * result over the waterline and its projection, and the runway with the figures it
 * is computed from. The verdict's state colours the band and the pair (EARS-747).
 * Everything here is cumulative since the budget started: the period switch
 * stands below and moves none of it (EARS-715).
 */
export function BudgetHeader({ screen }: { screen: BudgetScreen }) {
  const view = verdictView(screen)
  return (
    <>
      <BudgetVerdict view={view} />
      <FirstRow screen={screen} />
      <div className={PAIR_GRID}>
        <NetResult screen={screen} view={view} />
        <Runway screen={screen} view={view} />
      </div>
    </>
  )
}

const isNegative = (figure: BudgetFigure) => figure.status === 'known' && figure.amount < 0n

function FirstRow({ screen }: { screen: BudgetScreen }) {
  const { dashboard, money, fig, since } = screen
  const { glass, runway, verdict, money: m } = dashboard
  const noIncome = m.income.status === 'known' && m.income.amount === 0n
  return (
    <div className="grid grid-cols-2 items-stretch gap-3 xl:grid-cols-5" data-testid="budget-money">
      <KpiTile
        className="col-span-2 xl:col-span-1"
        tone="brand"
        icon={<Landmark />}
        label="Инвестиции"
        value={<Amount {...fig(glass.limit, true)} size="xl" />}
        notes={['фиксированный лимит', `внесено ${money(m.contributed)}`]}
      />
      <KpiTile
        tone={noIncome ? 'empty' : 'pos'}
        icon={noIncome ? <Minus /> : <ArrowDownToLine />}
        label="Доход"
        chip={noIncome ? <KpiChip tone="notice">дохода нет</KpiChip> : undefined}
        value={<Amount {...fig(m.income)} size="xl" />}
        notes={[
          since,
          noIncome
            ? 'поступлений не было'
            : verdict.status === 'known'
              ? `за ${monthsText(verdict.averagedMonths.length)} в среднем ${money(verdict.income)}`
              : 'доход не пополняет лимит',
        ]}
      />
      <KpiTile
        tone="neg"
        icon={<ArrowUpFromLine />}
        label="Потрачено"
        chip={glass.spentProvisional ? <Provisional /> : undefined}
        value={<Amount {...fig(m.spent)} size="xl" />}
        notes={[
          ...(glass.shareUsed === null ? [] : [`${glass.shareUsed}% лимита`]),
          ...(m.paidOut === null ? [] : [`выплачено ${money(m.paidOut, true)}`]),
        ]}
        href="#budget-monthly-title"
      />
      <KpiTile
        tone="warn"
        icon={<Clock />}
        label="Долги участникам"
        chip={m.owedProvisional ? <Provisional tone="notice" /> : undefined}
        value={<Amount {...fig(m.owed, true)} size="xl" />}
        notes={[
          'и ещё одобрено к оплате',
          <Amount
            key="committed"
            {...fig(runway.committed, true)}
            size="m"
            className="text-ink-1"
          />,
        ]}
      />
      <KpiTile
        tone="cash"
        icon={<Wallet />}
        label="Деньги на счетах"
        value={<Amount {...fig(m.cashAtCost, true)} size="xl" />}
        notes={['по себестоимости']}
        href="/p/finance#finance-accounts"
      />
    </div>
  )
}

/** The figure with its sign: a result above zero says «+», as one below says «−» (EARS-733). */
function signed(text: string, figure: BudgetFigure): string {
  return figure.status === 'known' && figure.amount > 0n && !/^0\D/.test(text) ? `+${text}` : text
}

/** The waterline (EARS-713) and the line it goes on along at the present pace (EARS-745). */
export function waterlineProps(screen: BudgetScreen): React.ComponentProps<typeof WaterlineChart> {
  const { dashboard, money, fig, precision } = screen
  const { netResult, glass, verdict, money: m } = dashboard
  const view = verdictView(screen)
  const last = dashboard.waterline.at(-1)
  const projected = verdict.status === 'known' ? verdict.projection : null
  const value = projected === null ? null : figureValue(projected.value, precision)
  const projection =
    projected === null || value === null || last === undefined
      ? null
      : {
          monthsAhead: projected.monthsAhead,
          value,
          inState: resultInState(view.tone, projected.value),
          valueText: `≈${MONEY_SPACE}${value > 0 ? '+' : ''}${compactNumber(value)}`,
          endMark: projected.reachesLimitEnd ? (view.endMark ?? '') : null,
          monthLabels: [1, 2, 3].map((ahead) => monthShort(monthAfter(last.month, ahead))),
        }
  const ahead =
    projection === null
      ? ''
      : projection.endMark === null
        ? `; при текущем темпе через 3 мес. ${projection.valueText}, лимит за это время не закончится`
        : `; при текущем темпе лимит закончится ${view.end}`
  return {
    points: dashboard.waterline.map((point, index) => ({
      key: point.month,
      label: monthShort(point.month),
      net: figureValue(point.net, precision),
      contributed: figureValue(point.contributed, precision),
      partial: dashboard.months[index]?.partial != null,
    })),
    limit: figureValue(glass.limit, precision) ?? 0,
    cased: view.tone === 'amber',
    projection,
    netInState: last === undefined || resultInState(view.tone, last.net),
    label: `Накопленный результат ${signed(fig(netResult).text, netResult)} и накопленные взносы ${money(m.contributed)}${ahead}`,
    labels: {
      net: last === undefined ? '—' : signed(money(last.net), last.net),
      contributed: last === undefined ? '—' : money(last.contributed),
      limit: money(negated(glass.limit)),
    },
  }
}

/** The net result since the budget started, with the waterline as its picture (EARS-733). */
function NetResult({ screen, view }: { screen: BudgetScreen; view: VerdictView }) {
  const { dashboard, money, fig } = screen
  const { netResult, glass, money: m } = dashboard
  const net = fig(netResult)
  const chart = waterlineProps(screen)
  return (
    <Panel
      data-testid="budget-net-result"
      data-verdict={view.tone}
      title="Результат с начала бюджета"
      titleId="budget-net-result-title"
      sub={view.resultBadge === null ? undefined : <ResultBadge view={view} />}
      actions={glass.spentProvisional ? <Provisional /> : undefined}
      bodyClassName="flex flex-col"
    >
      <div>
        <Amount
          text={signed(net.text, netResult)}
          withheld={net.withheld}
          size="xl"
          tone={resultInState(view.tone, netResult) ? 'state' : undefined}
        />
      </div>
      <p className="mb-3 text-12 text-ink-3">
        доход {money(m.income)} − потрачено {money(m.spent)}
      </p>
      <Legend
        items={[
          { line: 'border-state-line', label: 'накопленный результат (доход − расход)' },
          ...(chart.projection === null
            ? []
            : [{ line: 'border-state-line border-dashed', label: 'если темп не изменится' }]),
          { line: 'border-chart-1', label: 'накопленные взносы' },
          { line: 'border-ink-2 border-dashed', label: '−лимит' },
        ]}
      />
      <WaterlineChart {...chart} />
    </Panel>
  )
}

/** `2026-12` and 1 → `2027-01`. */
function monthAfter(month: string, ahead: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + ahead
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

function negated(figure: BudgetFigure): BudgetFigure {
  return figure.status === 'known' ? { status: 'known', amount: -figure.amount } : figure
}

/**
 * «Лимит закончится через» — the number of EARS-734, or the words of the case
 * that has none, over the glass (EARS-706) and the figures the number comes from.
 */
function Runway({ screen, view }: { screen: BudgetScreen; view: VerdictView }) {
  const { dashboard, money, fig } = screen
  const { glass, runway, verdict } = dashboard
  // Half a year and more is no warning, so it does not take a losing state's colour.
  const enough = verdict.status === 'known' && verdict.runwayBand === 'enough'
  const blocked = runway.case === 'exhausted' || runway.case === 'committed'
  const remainPct = glass.fill === null ? null : Math.max(0, 1 - glass.fill) * 100
  const over = glass.state === 'overflow'
  const hasNumber = runway.case === 'value' && runway.months !== null
  const rows: { label: string; figure: BudgetFigure; cents?: boolean }[] = [
    { label: 'Уже одобрено к оплате', figure: negated(runway.committed), cents: true },
    { label: 'Свободно', figure: runway.free, cents: true },
  ]
  // The burn the number was divided by, so the rows give the headline by hand.
  if (runway.divisor === 'average' && runway.avgGross !== null)
    rows.push({ label: `Средний расход за ${monthsText(runway.n)}`, figure: runway.avgGross })
  else if (runway.last !== null)
    rows.push({ label: `Расход за ${monthName(runway.last.month)}`, figure: runway.last.gross })
  return (
    <Panel
      data-testid="budget-runway"
      data-verdict={view.tone}
      title={hasNumber ? 'Лимит закончится через' : 'Запас хода'}
      titleId="budget-runway-title"
      actions={runway.provisional ? <Provisional /> : undefined}
      bodyClassName="flex flex-col"
    >
      <BudgetGlass
        remainPct={remainPct}
        over={over}
        calm={view.tone === 'calm'}
        meterValueText={`план ${money(glass.limit)}, факт ${money(glass.spent)}`}
        headline={
          hasNumber ? (
            <>
              <div>
                <Amount
                  text={`≈ ${monthsText(runway.months!)}`}
                  size="xl"
                  tone={enough ? undefined : 'state'}
                />
              </div>
              {view.runwayBand !== null &&
                (enough && view.tone !== 'calm' ? (
                  <div className="text-13 text-ink-2">{view.runwayBand}</div>
                ) : (
                  <div className="flex items-center gap-1.5 text-13 font-semibold text-state-ink">
                    <VerdictIcon view={view} className="size-3 text-state-line" />
                    {view.runwayBand}
                  </div>
                ))}
              <div className="text-12 text-ink-3">
                {view.end === null ? '' : `${view.end}, `}при текущем темпе
              </div>
            </>
          ) : (
            <p className={blocked ? 'text-16 font-medium text-state-ink' : 'text-14 text-ink-2'}>
              {runwayWords(runway.case, runway.n)}
            </p>
          )
        }
        plan={
          <>
            <dt>План · лимит</dt>
            <dd>
              <Amount {...fig(glass.limit, true)} size="m" className="text-ink-1" />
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
                {...fig(glass.remaining, true)}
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
                      {...fig(row.figure, row.cents)}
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

/** Both burns the rule chooses between, the higher first (EARS-707, EARS-734). */
function burnSentence({ dashboard, money }: BudgetScreen): string {
  const { runway } = dashboard
  const last =
    runway.last === null ? '' : `${monthName(runway.last.month)} ${money(runway.last.gross)}`
  const average = `среднее за ${monthsText(runway.n)} ${money(runway.avgGross)}`
  if (runway.divisor === null) return `Расход: ${last}, ${average}. Доход лимит не пополняет.`
  const pair = runway.divisor === 'last' ? [last, average] : [average, last]
  return `Свободный остаток делим на больший расход: ${pair.join(' или ')}. Доход лимит не пополняет.`
}
