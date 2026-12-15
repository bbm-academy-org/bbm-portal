/**
 * The verdict band in words — spec 584 EARS-742…746 (issue #704): turns the
 * module's verdict into the texts the band, the chart badge and the runway panel
 * show. It computes no figure (EARS-702).
 */
import type { BudgetFigure, KnownVerdict, LimitEnd, VerdictState } from '@/lib/finance'

import {
  type BudgetScreen,
  formatMoney,
  monthGenitive,
  monthName,
  monthShort,
  monthsText,
} from './budget-view'

export type VerdictRun = { text: string; strong?: true }

export type VerdictView = {
  tone: VerdictState | 'none'
  /** The state's name beside its icon; the colour never stands alone. */
  word: string
  /** `easing` is a loss that shrinks: still down, and bending. */
  trend: 'down' | 'up' | 'flat' | 'easing'
  /** The word beside the net result; null without a verdict or where it would contradict the sign. */
  resultBadge: string | null
  headline: string
  /** The sentence under the headline, in runs so that the end date can be bold. */
  sentence: VerdictRun[]
  /** How the pace is counted; null without a verdict. */
  basis: string | null
  provisional: boolean
  fixTitle: string | null
  fixes: { label: string; value: string; note: string }[]
  /** «в середине февраля 2027» and its equivalents, for the runway panel. */
  end: string | null
  /** «середина фев.» — the same end, short enough for the chart's mark. */
  endMark: string | null
  /** «меньше 3 месяцев» — the runway panel's line beside its icon. */
  runwayBand: string | null
}

const PART = { start: 'начало', middle: 'середина', end: 'конец' } as const
const PART_IN = { start: 'в начале', middle: 'в середине', end: 'в конце' } as const
const PART_UNTIL = { start: 'до начала', middle: 'до середины', end: 'до конца' } as const
const BAND = {
  under3: 'меньше 3 месяцев',
  under6: 'меньше полугода',
  enough: 'запас не меньше полугода',
} as const
const BLOCK = {
  exhausted: 'Лимит исчерпан',
  committed: 'Лимит занят одобренными заявками',
} as const
const MISSING = {
  remaining: 'остаток лимита',
  committed: 'одобрено к оплате',
  spend: 'расход за полные месяцы',
  income: 'доход за полные месяцы',
} as const

/**
 * EARS-747 — whether a cumulative result may wear the state's colour and word: the
 * state judges the pace, so losses after one large income are red over a result
 * above zero, and a budget that earns again may still be below it.
 */
export function resultInState(tone: VerdictView['tone'], result: BudgetFigure): boolean {
  if (tone === 'none' || result.status !== 'known') return true
  return tone === 'calm' ? result.amount >= 0n : result.amount < 0n
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const monthYear = (date: string) => `${monthGenitive(date)} ${date.slice(0, 4)}`

export function verdictView(screen: BudgetScreen): VerdictView {
  const { verdict, currency } = screen.dashboard
  if (verdict.status === 'known') return knownView(screen, verdict)
  const { reason, limitBlock } = verdict
  const sentence: VerdictRun[] =
    reason.kind === 'withheld'
      ? [
          {
            text: `Неизвестно: ${reason.missing.map((name) => MISSING[name]).join(', ')} (${screen.money(reason.figure)}).`,
          },
        ]
      : []
  if (limitBlock !== null) sentence.push({ text: `${BLOCK[limitBlock]}.`, strong: true })
  return {
    tone: 'none',
    word: 'нет вывода',
    trend: 'flat',
    resultBadge: null,
    headline: {
      empty: 'Вывода пока нет: операций ещё не было',
      needMonth: 'Вывода пока нет: нужен хотя бы один полный месяц',
      withheld: `Вывода нет: не все суммы посчитаны в ${currency}`,
    }[reason.kind],
    sentence: spaced(sentence),
    basis: null,
    provisional: false,
    fixTitle: null,
    fixes: [],
    end: null,
    endMark: null,
    runwayBand: null,
  }
}

function knownView(screen: BudgetScreen, verdict: KnownVerdict): VerdictView {
  const { state, direction } = verdict
  const pace = shownAmount(screen, verdict.pace)
  const loses = direction === 'loses'
  const word = loses
    ? state === 'red'
      ? 'убыток'
      : 'выравниваемся'
    : state === 'amber'
      ? 'лимит на исходе'
      : direction === 'earns'
        ? 'плюс'
        : 'без убытка'
  return {
    tone: state,
    word,
    resultBadge: resultInState(state, screen.dashboard.netResult) ? word : null,
    trend: loses ? (state === 'red' ? 'down' : 'easing') : direction === 'even' ? 'flat' : 'up',
    headline: headlineOf(verdict, pace),
    sentence: spaced(sentenceOf(screen, verdict)),
    basis: basisOf(verdict),
    provisional: verdict.provisional,
    ...fixesOf(screen, verdict),
    end: endIn(verdict.limitEnd),
    endMark: endMark(verdict.limitEnd),
    runwayBand: BAND[verdict.runwayBand],
  }
}

function headlineOf({ state, direction }: KnownVerdict, pace: string | null): string {
  if (direction === 'even') return 'Бюджет в нуле: доход равен расходу'
  if (direction === 'earns')
    return pace === null ? 'Бюджет зарабатывает' : `Бюджет зарабатывает ${pace} в месяц`
  if (state === 'amber')
    return pace === null ? 'Убыток сокращается' : `Убыток сокращается: теперь ${pace} в месяц`
  return pace === null ? 'Бюджет теряет деньги' : `Бюджет теряет ${pace} в месяц`
}

function sentenceOf(screen: BudgetScreen, verdict: KnownVerdict): VerdictRun[] {
  const { limitEnd, direction, state, causes } = verdict
  const change = changeText(screen, verdict)
  const runs: VerdictRun[] = []
  if (direction === 'loses') {
    const noIncome = verdict.income.status === 'known' && verdict.income.amount === 0n
    if (state === 'amber') runs.push({ text: change }, { text: 'Но бюджет ещё в минусе.' })
    runs.push(...endSentence(limitEnd, state === 'red' ? 'Если ничего не менять, лимит' : 'Лимит'))
    if (state === 'red')
      runs.push(...(noIncome ? [{ text: noIncomeText(screen, verdict) }] : []), { text: change })
    if (causes.includes('lossTrendUnknown'))
      runs.push({ text: 'Сокращается ли убыток, будет видно после трёх полных месяцев.' })
    return runs
  }
  const { coveredSince } = verdict
  if (direction === 'earns')
    runs.push({
      text:
        coveredSince === null
          ? 'Расходы с начала бюджета доход ещё не покрыл.'
          : `С ${monthGenitive(coveredSince)} доход покрывает все расходы с начала бюджета.`,
    })
  runs.push({ text: change })
  if (state === 'amber')
    runs.push(...endSentence(limitEnd, 'Лимит'), { text: 'Доход его не пополняет.' })
  else if (limitEnd.kind === 'date')
    runs.push({
      text: `Лимита хватит ${PART_UNTIL[limitEnd.part]} ${monthYear(limitEnd.date)}.`,
    })
  else runs.push(...endSentence(limitEnd, 'Лимит'))
  return runs
}

/** The pace sees only the averaged months: earlier income does not make «нет» true. */
function noIncomeText({ dashboard }: BudgetScreen, { averagedMonths }: KnownVerdict): string {
  const { income } = dashboard.money
  return income.status === 'known' && income.amount === 0n
    ? 'Дохода нет.'
    : `Дохода за ${monthsText(averagedMonths.length)} не было.`
}

function changeText(screen: BudgetScreen, { monthOnMonth }: KnownVerdict): string {
  if (monthOnMonth === null) return 'Сравнить не с чем: полный месяц пока один.'
  const { month, previous, direction } = monthOnMonth
  const name = capital(monthName(month))
  if (direction === 'same') return `${name} такой же, как ${monthName(previous)}.`
  const amount = shownAmount(screen, monthOnMonth.amount)
  const word = direction === 'better' ? 'лучше' : 'хуже'
  return `${name} ${word} ${monthGenitive(previous)}${amount === null ? '' : ` на ${amount}`}.`
}

function endIn(end: LimitEnd): string | null {
  switch (end.kind) {
    case 'date':
      return `${PART_IN[end.part]} ${monthYear(end.date)}`
    case 'now':
      return null
    case 'beyond':
      return 'больше чем через 10 лет'
    case 'never':
      return null
  }
}

function endMark(end: LimitEnd): string | null {
  if (end.kind !== 'date') return null
  const month = monthShort(end.date)
  return `${PART[end.part]} ${month}${month === monthName(end.date) ? '' : '.'}`
}

function endSentence(end: LimitEnd, subject: string): VerdictRun[] {
  switch (end.kind) {
    case 'date':
      return [
        { text: `${subject} закончится` },
        { text: `${PART_IN[end.part]} ${monthYear(end.date)}.`, strong: true },
      ]
    case 'now':
      return [{ text: `${BLOCK[end.reason]}.`, strong: true }]
    case 'beyond':
      return [{ text: 'Лимита хватит больше чем на 10 лет.' }]
    case 'never':
      return [{ text: 'Расхода нет, лимит не тратится.' }]
  }
}

function basisOf({ averagedMonths }: KnownVerdict): string {
  const last = averagedMonths.at(-1)!
  const n = averagedMonths.length
  return n === 1
    ? `Темп — доход минус расход за ${monthName(last)}, единственный полный месяц.`
    : `Темп — средний доход за ${monthsText(n)} минус больший из расходов: ${monthName(last)} или среднее за ${monthsText(n)}`
}

function fixesOf(
  screen: BudgetScreen,
  { fix, state, direction }: KnownVerdict,
): Pick<VerdictView, 'fixTitle' | 'fixes'> {
  const { money } = screen
  const fixes: VerdictView['fixes'] = []
  const nowText = (now: BudgetFigure | null, effect: string) =>
    now === null ? effect : `сейчас ${money(now)} · ${effect}`
  if (fix.income !== null)
    fixes.push({
      label: 'Доход',
      value: valueText(screen, 'от', fix.income.from),
      note: nowText(fix.income.now, 'убыток перестанет расти'),
    })
  if (fix.spend !== null)
    fixes.push({
      label: 'Расход',
      value: valueText(screen, 'до', fix.spend.upTo),
      note: nowText(fix.spend.now, 'лимита хватит на полгода'),
    })
  if (fix.limit !== null) {
    const short = shownAmount(screen, fix.limit.shortfall)
    fixes.push({
      label: 'Лимит',
      value: short === null ? 'увеличить' : `увеличить больше чем на ${short}`,
      note:
        fix.limit.reason === 'exhausted'
          ? 'всё, что в нём было, потрачено'
          : 'или отменить часть одобренных заявок',
    })
  }
  if (state !== 'calm')
    return {
      fixTitle: direction === 'loses' && state === 'amber' ? 'Чего не хватает' : 'Что это исправит',
      fixes,
    }
  const margin = shownAmount(screen, fix.margin)
  if (margin !== null)
    fixes.push({
      label: 'Запас',
      value: `${margin} в месяц`,
      note: 'на столько может упасть доход, и убытка не будет',
    })
  return { fixTitle: 'Менять ничего не нужно', fixes }
}

function valueText(screen: BudgetScreen, word: string, figure: BudgetFigure): string {
  const { text, withheld } = screen.fig(figure)
  return withheld ? text : `${word} ${text} в месяц`
}

/** The unsigned amount, or null where there is none to say: withheld, dropped, or «0 ₽» as shown. */
function shownAmount(screen: BudgetScreen, figure: BudgetFigure | null): string | null {
  if (figure === null || figure.status !== 'known') return null
  const write = (amount: bigint) =>
    formatMoney(amount, screen.dashboard.display.currency, screen.precision)
  const text = write(figure.amount < 0n ? -figure.amount : figure.amount)
  return text === write(0n) ? null : text
}

/** Puts one ordinary space between the runs. */
function spaced(runs: VerdictRun[]): VerdictRun[] {
  return runs.map((run, index) =>
    index === runs.length - 1 ? run : { ...run, text: `${run.text} ` },
  )
}
