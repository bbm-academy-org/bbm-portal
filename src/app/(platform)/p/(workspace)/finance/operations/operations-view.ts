/**
 * What the operations register says on screen — spec 736 §A (issue #737), PURE.
 *
 * The finance module decides every fact and every sum; this file only puts them in
 * words: a sign, a currency, a reason for «—». Nothing here adds two amounts. The
 * result is plain text, so the server builds it once and the screen draws it.
 */
import type {
  FinanceProductBinding,
  OperationActs,
  OperationCard,
  OperationsRegister,
  OperationToCorrect,
  RegisterCell,
  RegisterGroupHeader,
  RegisterRow,
  RegisterSum,
  RegisterTotals,
  RegisterWithheld,
  WaitingActs,
  WaitingOperation,
} from '@/lib/finance'
import type {
  RegisterFigure,
  RegisterGroup,
  RegisterInvalidParam,
  RegisterKind,
  RegisterSource,
} from '@/lib/finance/register/address'

import type { RefusalBody, SimilarBody } from '../api/operations/operation-contract'
import { formatMoney, longDate, MONEY_SPACE } from '../reports/budget/budget-view'
import {
  DOCUMENT_KIND_LABELS,
  documentHref,
  isInlineReadable,
  formatDateTime,
  ownerFacingText,
} from '../requests/constants'

import { currencySign, type CorrectionView, type EntryOptions } from './entry-form-model'

export const KIND_LABELS: Record<RegisterKind, string> = {
  expense: 'Расход',
  income: 'Доход',
  transfer: 'Перевод',
  conversion: 'Обмен валюты',
  contribution: 'Взнос',
  reimbursement: 'Возврат участнику',
}

export const KIND_FILTERS: readonly { value: RegisterKind; label: string }[] = [
  { value: 'expense', label: 'Расходы' },
  { value: 'income', label: 'Доходы' },
  { value: 'transfer', label: 'Переводы' },
  { value: 'conversion', label: 'Обмены' },
  { value: 'contribution', label: 'Взносы' },
  { value: 'reimbursement', label: 'Возвраты' },
]

export const SOURCE_LABELS: Record<RegisterSource, string> = {
  request: 'заявка',
  bank_import: 'выписка банка',
  hours: 'часы',
  manual: 'вручную',
  backfill: 'перенос истории',
  reversal: 'сторно',
}

export const ARTICLE_LINE_LABELS = {
  none: 'Без статьи',
  income: 'Доходы',
  internal: 'Переводы и взносы',
} as const

export const FIGURE_LABELS: Record<RegisterFigure, string> = {
  spent: 'Потрачено',
  expenses: 'Расходы по строке',
  'fx-result': 'Курсовой результат',
  provisional: 'Предварительная часть «Потрачено»',
  income: 'Доходы',
  contributed: 'Внесено',
}

const PARAM_LABELS: Record<RegisterInvalidParam['param'], string> = {
  from: 'Начало периода',
  to: 'Конец периода',
  kind: 'Вид операции',
  article: 'Статья',
  project: 'Проект',
  product: 'Продукт',
  counterparty: 'Контрагент',
  account: 'Счёт',
  currency: 'Валюта',
  source: 'Источник',
  q: 'Поиск',
  figure: 'Цифра бюджета',
  cur: 'Валюта цифры',
}

// ── dates and counts ─────────────────────────────────────────────────────────

const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
]
const SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

/** «14 дек», with the year where it is not the reader's own. */
export function shortDate(iso: string, today: string): string {
  const [year, month, day] = iso.split('-')
  const text = `${Number(day)}${MONEY_SPACE}${SHORT[Number(month) - 1]}`
  return year === today.slice(0, 4) ? text : `${text}${MONEY_SPACE}${year}`
}

function monthTitle(key: string): string {
  const [year, month] = key.split('-')
  return `${MONTHS[Number(month) - 1]} ${year}`
}

export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100
  const ones = n % 10
  if (tens >= 11 && tens <= 14) return many
  return ones === 1 ? one : ones >= 2 && ones <= 4 ? few : many
}

export const operationsText = (n: number): string =>
  `${n}${MONEY_SPACE}${plural(n, 'операция', 'операции', 'операций')}`

/** The period as the filter button says it. */
export function periodText(from: string | null, to: string | null): string {
  if (from === null && to === null) return 'всё время'
  if (from !== null && to !== null) {
    const [year, month] = from.split('-').map(Number)
    const last = (m: number) => new Date(Date.UTC(year!, m, 0)).toISOString().slice(0, 10)
    if (from.endsWith('-01') && to === last(month!)) return monthTitle(from).toLowerCase()
    if (from === `${year}-01-01` && to === `${year}-12-31`) return `${year} год`
    if (from.endsWith('-01') && month! % 3 === 1 && to === last(month! + 2)) {
      return `${(month! + 2) / 3} квартал ${year}`
    }
    if (from === to) return dotted(from)
    return `${dotted(from)} – ${dotted(to)}`
  }
  return from !== null ? `с ${dotted(from)}` : `по ${dotted(to as string)}`
}

const dotted = (iso: string): string => iso.split('-').reverse().join('.')

export type PeriodPreset = { label: string; from: string | null; to: string | null }

/** The periods a reader asks for most, counted from the register's own day. */
export function periodPresets(today: string): PeriodPreset[] {
  const [year, month] = today.split('-').map(Number) as [number, number]
  const day = (y: number, m: number, d: number) =>
    new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)
  const quarter = Math.floor((month - 1) / 3) * 3
  return [
    { label: 'Всё время', from: null, to: null },
    { label: 'Этот месяц', from: day(year, month - 1, 1), to: day(year, month, 0) },
    { label: 'Прошлый месяц', from: day(year, month - 2, 1), to: day(year, month - 1, 0) },
    { label: 'Этот квартал', from: day(year, quarter, 1), to: day(year, quarter + 3, 0) },
    { label: 'Прошлый квартал', from: day(year, quarter - 3, 1), to: day(year, quarter, 0) },
    { label: 'Этот год', from: `${year}-01-01`, to: `${year}-12-31` },
  ]
}

// ── money ────────────────────────────────────────────────────────────────────

type Precisions = ReadonlyMap<string, number>

const money = (amount: bigint, currency: string, precisions: Precisions): string =>
  formatMoney(amount, currency, precisions.get(currency) ?? 2, { cents: true })

const CURRENCY_WORDS: Record<string, string> = {
  RUB: 'рубли',
  USD: 'доллары',
  EUR: 'евро',
  THB: 'баты',
}
const currencyWords = (codes: readonly string[]): string => {
  const words = codes.map((code) => CURRENCY_WORDS[code] ?? code)
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} и ${words.at(-1)}`
}

/** With its direction written out: «+» for money in, «−» for money out. */
const signed = (amount: bigint, currency: string, precisions: Precisions): string =>
  `${amount > 0n ? '+' : ''}${money(amount, currency, precisions)}`

/** The short name of one reason, the same in a row, a group and the totals. */
const UNKNOWN_COST = 'неизвестна стоимость валюты'

/** Why a value or a sum is «—», in the reader's words (EARS-920). */
export function withheldText(why: RegisterWithheld): string {
  switch (why.reason) {
    case 'ahead':
      return 'дата впереди'
    case 'no-own-value':
      return 'своей цены в рублях нет'
    case 'reversed':
      return 'сторно, в итог не входит'
    case 'unavailable':
      return 'расчёт не удался'
    case 'unknown': {
      const [first, ...rest] = why.noRateOn
      if (first !== undefined) {
        const more =
          rest.length === 0
            ? ''
            : ` и ещё ${rest.length} ${plural(rest.length, 'дату', 'даты', 'дат')}`
        return `нет курса ЦБ на ${longDate(first)}${more}`
      }
      return why.currencies.length === 0
        ? UNKNOWN_COST
        : `неизвестно, сколько рублей стоили ${currencyWords(why.currencies)}`
    }
  }
}

/** The same in two or three words, for a line of sums; the whole reason opens from it. */
function shortWithheldText(why: RegisterWithheld): string {
  if (why.reason !== 'unknown') return withheldText(why)
  return why.noRateOn.length > 0 ? 'нет курса ЦБ' : UNKNOWN_COST
}

const marksOf = (sum: RegisterSum): string[] => [
  ...(sum.provisional ? ['предварительно'] : []),
  ...(sum.status === 'known' && sum.cbr ? ['по курсу ЦБ'] : []),
]

export type SumView = {
  key: string
  label: string
  /** Null where the sum is withheld; `reason` then says why, `short` in a few words. */
  text: string | null
  reason: string | null
  short: string | null
  /** Money earned. A contribution is not: it adds money and earns none. */
  positive: boolean
  marks: string[]
  /** The same sum in the currencies the money moved in. */
  own: string | null
}

/**
 * The sums of a set. `brief` is a group's header: it names only what the group
 * holds, while the line over the table always names the expenses.
 */
export function sumsView(
  totals: RegisterTotals,
  precisions: Precisions,
  options: { brief: boolean; byArticle: boolean; figure: OperationsRegister['figure'] },
): SumView[] {
  const { figure } = options
  if (figure?.status === 'open' && totals.figure !== null) {
    const sum = totals.figure
    return [
      {
        key: 'figure',
        label: FIGURE_LABELS[figure.figure].toLowerCase(),
        text: sum.status === 'known' ? money(sum.amount, figure.currency, precisions) : null,
        reason: sum.status === 'known' ? null : withheldText(sum),
        short: sum.status === 'known' ? null : shortWithheldText(sum),
        positive: false,
        marks: marksOf(sum),
        own: null,
      },
    ]
  }
  const out: SumView[] = []
  const add = (
    key: string,
    label: string,
    sum: RegisterSum,
    own: RegisterTotals['own']['expenses'],
    direction: 1n | -1n,
    { always = false, earned = false } = {},
  ) => {
    const moved = own.filter(({ amount }) => amount !== 0n)
    if (!always && moved.length === 0 && !(sum.status === 'known' && sum.amount !== 0n)) return
    const roublesOnly = moved.every(({ currency }) => currency === 'RUB')
    out.push({
      key,
      label,
      text: sum.status === 'known' ? signed(direction * sum.amount, 'RUB', precisions) : null,
      reason: sum.status === 'known' ? null : withheldText(sum),
      short: sum.status === 'known' ? null : shortWithheldText(sum),
      positive: earned && sum.status === 'known' && sum.amount > 0n,
      marks: marksOf(sum),
      own:
        moved.length === 0 || (sum.status === 'known' && roublesOnly)
          ? null
          : moved
              .map(({ currency, amount }) => signed(direction * amount, currency, precisions))
              .join(' · '),
    })
  }
  if (options.byArticle) {
    add('expenses', 'расход', totals.articleExpenses, totals.own.articleExpenses, -1n)
    add('fees', 'комиссии', totals.fees, totals.own.fees, -1n)
  } else {
    add('expenses', 'расход', totals.expenses, totals.own.expenses, -1n, {
      always: !options.brief,
    })
  }
  add('contributions', 'взносы', totals.contributions, totals.own.contributions, 1n)
  add('income', 'доход', totals.income, totals.own.income, 1n, { earned: true })
  const fx = totals.exchangeResult
  if (fx.status === 'known' ? fx.amount !== 0n : fx.reason !== 'unavailable') {
    out.push({
      key: 'fx',
      label: 'курсовой результат',
      text: fx.status === 'known' ? signed(-fx.amount, 'RUB', precisions) : null,
      reason: fx.status === 'known' ? null : withheldText(fx),
      short: fx.status === 'known' ? null : shortWithheldText(fx),
      positive: false,
      marks: marksOf(fx),
      own: null,
    })
  }
  return out
}

// ── rows ─────────────────────────────────────────────────────────────────────

export type MarkView = { text: string; tone: 'quiet' | 'warn' | 'bad' }
export type ValueView = {
  text: string | null
  /** What stands beside «—». */
  reason: string | null
  marks: string[]
  /** The rouble fee of an operation that is no expense itself. */
  fee: string | null
}

export type RowView = {
  id: number
  date: string
  kind: RegisterKind
  who: string
  /** `who` names the kind, for want of a counterparty or a contributor. */
  unnamed: boolean
  marks: MarkView[]
  purpose: string | null
  article: string | null
  project: string | null
  from: string
  to: string | null
  amount: string
  amountTo: string | null
  /** What the document says, where that is not what was paid. */
  document: string | null
  value: ValueView
  source: string
  documented: boolean
  positive: boolean
  struck: boolean
  ahead: boolean
}

type Facts = Pick<
  RegisterRow,
  Exclude<keyof RegisterRow, 'groupKey' | 'value' | 'feeValue' | 'reversed' | 'ahead'>
>

function movement(facts: Facts, precisions: Precisions) {
  const { kind, turned } = facts
  // As the money really moved, so a reversal of «A → B» reads «B → A».
  const sides = [...facts.accounts].sort((a, b) =>
    a.amount < b.amount ? -1 : a.amount > b.amount ? 1 : 0,
  )
  const size = (amount: bigint) => (amount < 0n ? -amount : amount)
  if ((kind === 'transfer' || kind === 'conversion') && sides.length === 2) {
    const [from, to] = sides as [(typeof sides)[0], (typeof sides)[0]]
    return {
      from: from.account,
      to: to.account,
      amount: money(size(from.amount), from.currency, precisions),
      // One sum in one currency is said once; two where they differ (a fee, an exchange).
      amountTo:
        from.currency === to.currency && size(from.amount) === size(to.amount)
          ? null
          : money(size(to.amount), to.currency, precisions),
      positive: false,
    }
  }
  const member = facts.debt?.member?.name ?? 'участник'
  const account = sides[0]?.account
  if (kind === 'reimbursement') {
    const ends = [account ?? '—', member]
    const [from, to] = turned ? ends.reverse() : ends
    return {
      from: from!,
      to: to!,
      amount: facts.amounts
        .map((entry) => signed(turned ? entry.amount : -entry.amount, entry.currency, precisions))
        .join(' · '),
      amountTo: null,
      positive: false,
    }
  }
  const out = (kind === 'expense') !== turned
  return {
    from: account ?? (facts.debt === null ? '—' : `из своих: ${member}`),
    to: null,
    amount: facts.amounts
      .map((entry) => signed(out ? -entry.amount : entry.amount, entry.currency, precisions))
      .join(' · '),
    amountTo: null,
    positive: !out && kind !== 'expense',
  }
}

function marksOfRow(
  row: Facts & { reversed: boolean; ahead: boolean },
  unnamed: boolean,
): MarkView[] {
  return [
    ...(row.kind === 'contribution' && !unnamed ? [{ text: 'взнос', tone: 'quiet' } as const] : []),
    ...(row.kind === 'reimbursement' && !unnamed
      ? [{ text: 'возврат', tone: 'quiet' } as const]
      : []),
    ...(row.ahead ? [{ text: 'впереди', tone: 'warn' } as const] : []),
    ...(row.reverses !== null ? [{ text: 'сторно', tone: 'quiet' } as const] : []),
    // A reversal dated ahead, or reversed itself, leaves the operation in force.
    ...(row.reversedBy === null
      ? []
      : row.reversed
        ? [{ text: 'сторнирована', tone: 'bad' } as const]
        : [{ text: 'есть сторно', tone: 'quiet' } as const]),
    ...(row.noReceipt ? [{ text: 'без чека', tone: 'warn' } as const] : []),
  ]
}

const sourceText = (facts: Pick<Facts, 'source' | 'itemId'>): string =>
  facts.source === 'request' && facts.itemId !== null
    ? `заявка ${facts.itemId}`
    : SOURCE_LABELS[facts.source]

const SHORT_REASON: Partial<Record<RegisterWithheld['reason'], string>> = {
  'no-own-value': 'не оценивается',
  reversed: 'сторно',
  unavailable: 'не посчитано',
}

function valueView(
  cell: RegisterCell,
  fee: RegisterSum | null,
  currency: string,
  precisions: Precisions,
  full = false,
): ValueView {
  const reason = (sum: RegisterSum & { status: 'withheld' }) =>
    full
      ? withheldText(sum)
      : sum.reason === 'unknown' && sum.noRateOn.length === 0
        ? UNKNOWN_COST
        : (SHORT_REASON[sum.reason] ?? withheldText(sum))
  const feeText =
    fee === null
      ? null
      : fee.status === 'known'
        ? `комиссия ${money(fee.amount, 'RUB', precisions)}${full ? ' в рублях' : ''}`
        : `комиссия: ${reason(fee)}`
  if (cell.status === 'own') return { text: null, reason: null, marks: [], fee: feeText }
  return cell.status === 'known'
    ? {
        text: money(cell.amount, currency, precisions),
        reason: null,
        marks: marksOf(cell),
        fee: feeText,
      }
    : { text: null, reason: reason(cell), marks: marksOf(cell), fee: feeText }
}

function factsView(facts: Facts & { reversed: boolean; ahead: boolean }, precisions: Precisions) {
  const named = facts.counterparty ?? facts.contributor
  const unnamed = named === null
  return {
    id: facts.operationId,
    kind: facts.kind,
    who: named?.name ?? KIND_LABELS[facts.kind],
    unnamed,
    marks: marksOfRow(facts, unnamed),
    purpose: facts.purpose?.name ?? null,
    article: facts.article?.name ?? (facts.kind === 'expense' ? 'без статьи' : null),
    project:
      facts.project === null
        ? null
        : facts.product === null
          ? facts.project.name
          : `${facts.project.name} · ${facts.product.name}`,
    ...movement(facts, precisions),
    document:
      facts.document === null
        ? null
        : money(facts.document.amount, facts.document.currency, precisions),
    source: sourceText(facts),
    documented: facts.documented,
    struck: facts.reversedBy !== null && facts.reversed,
    ahead: facts.ahead,
  }
}

// ── the screen ───────────────────────────────────────────────────────────────

export type GroupView = {
  key: string
  /** Null where the list is not grouped. */
  title: string | null
  count: string
  ahead: string | null
  /** What part of the group is on this page, and where the rest is; null where it is whole. */
  split: string | null
  sums: SumView[]
  rows: RowView[]
}

export type PanelLineView = {
  value: string
  name: string
  sum: string | null
  reason: string | null
  marks: string[]
}

export type RegisterView = {
  today: string
  todayText: string
  state: 'empty-ledger' | 'not-found' | 'no-matches' | 'rows'
  notFound: { param: string; label: string; value: string }[]
  figure:
    | { status: 'open'; name: string; currency: string; text: string | null; reason: string | null }
    | { status: 'unavailable'; name: string }
    | null
  valuesAvailable: boolean
  count: string
  ahead: string | null
  sums: SumView[]
  account: { name: string; in: string; out: string; net: string } | null
  groups: GroupView[]
  panel: { articles: PanelLineView[]; none: PanelLineView; fees: PanelLineView }
  page: number
  pages: number
  operations: number
}

const aheadText = (n: number): string | null =>
  n === 0
    ? null
    : `${operationsText(n)} впереди, в итог не ${plural(n, 'входит', 'входят', 'входят')}`

/** The header counts and sums the whole group, so a part of it has to say it is one. */
function splitText(
  { before, operations }: RegisterGroupHeader,
  shown: number,
  size: number,
): string | null {
  const after = operations - before - shown
  const pages = (n: number, one: string, many: string) =>
    `${n}${MONEY_SPACE}на ${n > size ? `${many} страницах` : `${one} странице`}`
  const rest = [
    ...(before > 0 ? [pages(before, 'предыдущей', 'предыдущих')] : []),
    ...(after > 0 ? [pages(after, 'следующей', 'следующих')] : []),
  ]
  if (rest.length === 0) return null
  const here = plural(shown, 'показана', 'показаны', 'показано')
  return `${here}${MONEY_SPACE}${shown}, ещё ${rest.join(' и ')}`
}

function groupTitle(group: RegisterGroupHeader, by: RegisterGroup): string {
  if (by === 'month') return monthTitle(group.key)
  return (
    group.name ??
    ARTICLE_LINE_LABELS[group.key as keyof typeof ARTICLE_LINE_LABELS] ??
    `Статья № ${group.key}`
  )
}

export function registerView(
  register: OperationsRegister,
  by: RegisterGroup,
  size: number,
): RegisterView {
  const { precisions, figure, totals } = register
  const currency = figure?.status === 'open' ? figure.currency : 'RUB'
  const rowOf = (row: RegisterRow): RowView => ({
    ...factsView(row, precisions),
    date: shortDate(row.occurredOn, register.today),
    value: valueView(
      row.value,
      figure?.status === 'open' ? null : row.feeValue,
      currency,
      precisions,
    ),
  })
  const line = (value: string, name: string, sum: RegisterSum): PanelLineView =>
    // A filter that names nothing selects nothing to sum: a zero would read as «no spending».
    register.notFound.length > 0
      ? { value, name, sum: null, reason: null, marks: [] }
      : {
          value,
          name,
          // The panel is for comparing articles; the exact sum stands over the table.
          sum:
            sum.status === 'known'
              ? formatMoney(sum.amount, 'RUB', precisions.get('RUB') ?? 2).replace(/\D+$/, '')
              : null,
          reason: sum.status === 'known' ? null : withheldText(sum),
          marks: marksOf(sum),
        }
  const notFound = register.notFound.map(({ param, value }) => ({
    param,
    label: PARAM_LABELS[param],
    value,
  }))
  return {
    today: register.today,
    todayText: longDate(register.today),
    state: register.ledgerEmpty
      ? 'empty-ledger'
      : notFound.length > 0
        ? 'not-found'
        : totals.operations === 0
          ? 'no-matches'
          : 'rows',
    notFound,
    figure:
      figure === null
        ? null
        : figure.status === 'unavailable'
          ? { status: 'unavailable', name: FIGURE_LABELS[figure.figure] }
          : {
              status: 'open',
              name: FIGURE_LABELS[figure.figure],
              currency: currencySign(figure.currency),
              text:
                totals.figure?.status === 'known'
                  ? money(totals.figure.amount, figure.currency, precisions)
                  : null,
              reason: totals.figure?.status === 'withheld' ? withheldText(totals.figure) : null,
            },
    valuesAvailable: register.valuesAvailable,
    count: operationsText(totals.operations),
    ahead: aheadText(totals.ahead),
    sums: sumsView(totals, precisions, { brief: false, byArticle: false, figure }),
    account:
      register.account === null
        ? null
        : {
            name: register.account.name,
            in: signed(register.account.in, register.account.currency, precisions),
            out: signed(-register.account.out, register.account.currency, precisions),
            net: signed(register.account.net, register.account.currency, precisions),
          },
    groups:
      by === 'none'
        ? [
            {
              key: '',
              title: null,
              count: '',
              ahead: null,
              split: null,
              sums: [],
              rows: register.rows.map(rowOf),
            },
          ]
        : register.groups.map((group) => {
            const rows = register.rows.filter((row) => row.groupKey === group.key).map(rowOf)
            return {
              key: group.key,
              title: groupTitle(group, by),
              count: operationsText(group.operations),
              ahead: group.ahead === 0 ? null : `${group.ahead}${MONEY_SPACE}впереди`,
              split: splitText(group, rows.length, size),
              sums: sumsView(group, precisions, {
                brief: true,
                byArticle: by === 'article',
                figure,
              }),
              rows,
            }
          }),
    panel: {
      articles: register.panel.articles.map((article) =>
        line(
          String(article.id),
          article.retired ? `${article.name} (в архиве)` : article.name,
          article.expenses,
        ),
      ),
      none: line('none', ARTICLE_LINE_LABELS.none, register.panel.none.expenses),
      fees: line('', 'Комиссии к операциям', register.panel.fees),
    },
    page: register.page,
    pages: register.pages,
    operations: totals.operations,
  }
}

// ── the card ─────────────────────────────────────────────────────────────────

export type CardView = Omit<RowView, 'date'> & {
  /** «Расход, 12 декабря 2026». */
  lead: string
  facts: { label: string; value: string }[]
  steps: string[]
  counterparty: { id: number; name: string } | null
  request: { id: number; paymentReversed: boolean } | null
  note: string | null
  noteHidden: boolean
  documents: { count: number; files: { name: string; kind: string; href: string }[] | null }
  /** Every operation the corrections of one record have left, the first one first (EARS-949). */
  history: {
    id: number
    date: string
    text: string
    reason: string | null
    /** Who made the correction and when: its date says only which day it corrects. */
    by: string | null
    current: boolean
  }[]
  /** The record behind it was closed by a reversal (EARS-944). */
  closed: { reason: string; by: string } | null
  acts: OperationActs
}

export function cardView(card: OperationCard, precisions: Precisions): CardView {
  const base = factsView(card, precisions)
  const facts: CardView['facts'] = []
  const fact = (label: string, value: string | null) => {
    if (value !== null) facts.push({ label, value })
  }
  fact('Номер', `№ ${card.operationId}`)
  fact('Дата денег', longDate(card.occurredOn))
  if (base.to === null) fact('Счёт', base.from)
  fact(
    card.kind === 'income' || card.kind === 'contribution' ? 'От кого' : 'Кому',
    base.unnamed ? null : base.who,
  )
  fact('Назначение', base.purpose)
  fact('Статья', base.article)
  fact('Проект', card.project?.name ?? null)
  fact('Продукт', card.product?.name ?? null)
  fact('По документу', base.document)
  fact('Комиссия', card.fee === null ? null : money(card.fee.amount, card.fee.currency, precisions))
  fact('Источник', base.source)
  fact(
    'Провёл',
    `${card.postedBy?.name ?? 'не записано'}, ${formatDateTime(card.postedAt.toISOString())}`,
  )
  return {
    ...base,
    lead: `${KIND_LABELS[base.kind]}, ${longDate(card.occurredOn)}`,
    value: valueView(card.value, card.feeValue, 'RUB', precisions, true),
    facts,
    steps: card.steps.map(
      (step) =>
        `${money(step.from.amount, step.from.currency, precisions)} → ${money(step.to.amount, step.to.currency, precisions)}, курс ${rateText(step.rate)} ${currencySign(step.to.currency)} за 1 ${currencySign(step.from.currency)}`,
    ),
    counterparty: card.counterparty,
    request:
      card.requestId === null
        ? null
        : { id: card.requestId, paymentReversed: card.requestPaymentReversed },
    note: card.note,
    noteHidden: card.noteHidden,
    documents: {
      count: card.documents.count,
      files:
        card.documents.files?.map((file) => ({
          name: file.filename,
          kind: DOCUMENT_KIND_LABELS[file.kind] ?? file.kind,
          href: documentHref(file.id, false),
        })) ?? null,
    },
    history: historyView(card),
    closed:
      card.closed === null
        ? null
        : { reason: card.closed.reason, by: byText(card.closed.by, card.closed.at) },
    acts: card.acts,
  }
}

const byText = (author: { name: string } | null, at: Date): string =>
  `${author?.name ?? 'автор не записан'}, ${formatDateTime(at.toISOString())}`

function historyView({ history, operationId }: OperationCard): CardView['history'] {
  if (history.length < 2) return []
  const reversed = new Set(history.map(({ reverses }) => reverses))
  return history.map((one) => {
    const fate =
      one.replacedBy !== null
        ? `, исправлена операцией № ${one.replacedBy}`
        : reversed.has(one.operationId)
          ? ', сторнирована'
          : ''
    const text =
      one.reverses !== null
        ? `№ ${one.operationId}, сторно операции № ${one.reverses}${fate}`
        : one.replaces !== null
          ? `№ ${one.operationId}, введена вместо № ${one.replaces}${fate}`
          : `№ ${one.operationId}, первая запись${fate}`
    const corrects = one.reverses !== null || one.replaces !== null
    // A correction leaves its reversal and its replacement with one reason: it is said once.
    const said = history.some(
      ({ reverses, reason }) =>
        one.replaces !== null && reverses === one.replaces && reason === one.reason,
    )
    return {
      id: one.operationId,
      date: longDate(one.occurredOn),
      text,
      reason: said ? null : one.reason,
      by: corrects ? byText(one.author, one.recordedAt) : null,
      current: one.operationId === operationId,
    }
  })
}

/** A recorded rate without the zeros the column stores it with. */
function rateText(rate: string): string {
  return (rate.includes('.') ? rate.replace(/\.?0+$/, '') : rate).replace('.', ',')
}

// ── entry and correction (#389) ──────────────────────────────────────────────

export { longDate as spokenDate }

/** A sentence of the module as the screen says it: no clause numbers, «№» for «#», currencies by
 * their sign, as beside the sums. A name in quotes stays as it was given. */
export function moduleWords(message: string): string {
  let quoted = 0
  return ownerFacingText(message).replace(/[«»]|#(?=\d)|\b(?:RUB|USD|EUR)\b/g, (found) => {
    if (found === '«') quoted += 1
    else if (found === '»') quoted = Math.max(0, quoted - 1)
    else if (quoted === 0) return found === '#' ? '№ ' : currencySign(found)
    return found
  })
}

export type RefusalTarget =
  | { kind: 'operation'; id: number }
  | { kind: 'waiting' }
  | { kind: 'account'; id: number; name: string }

/** The way out stands apart from what is wrong, and leads to what it names (EARS-948). */
const WAY_OUT =
  /(?<=\.\s)(?=(?:Сначала|Сторнируйте|Верните|Проверьте|Чтобы|Это оплата|Сторнировать её)(?=\s))/
/** What cannot be undone stands on its own, before anybody starts. */
const CAUTION = /(?<=\.\s)(?=Сторно не отменить)/
export function refusalView({ message, breach }: Pick<RefusalBody, 'message' | 'breach'>): {
  paragraphs: string[]
  target: RefusalTarget | null
} {
  const [wrong, ...wayOut] = moduleWords(message)
    .replace(/^Отказано: (.)/, (_, first: string) => first.toUpperCase())
    .split(WAY_OUT)
  const paragraphs = [wrong!, ...wayOut.join('').split(CAUTION)]
    .map((text) => text.trim())
    .filter(Boolean)
  return { paragraphs, target: targetOf(breach) }
}

function targetOf(breach: RefusalBody['breach']): RefusalTarget | null {
  switch (breach?.line) {
    case 'cost':
      // `own` names the replacement, which was never recorded.
      return breach.cause === 'later' ? { kind: 'operation', id: breach.operationId } : null
    case 'debts':
      return breach.operationId === null
        ? { kind: 'waiting' }
        : { kind: 'operation', id: breach.operationId }
    case 'exchange-results':
      return { kind: 'operation', id: breach.operationId }
    case 'archived-accounts':
      return { kind: 'account', id: breach.accountId, name: breach.name }
    default:
      return null
  }
}

/** One operation that may be the one being entered (EARS-928). */
export function similarView(
  similar: SimilarBody,
  precisions: Precisions,
): { title: string; facts: string } {
  const paid =
    similar.paidAmount === null || similar.paidCurrency === null
      ? []
      : [`списано ${money(BigInt(similar.paidAmount), similar.paidCurrency, precisions)}`]
  const source = SOURCE_LABELS[similar.source as RegisterSource]
  return {
    title:
      similar.operationId === null
        ? `Ждёт проведения, ${longDate(similar.occurredOn)}`
        : `Операция № ${similar.operationId}, ${longDate(similar.occurredOn)}`,
    facts: [
      money(BigInt(similar.amount), similar.currency, precisions),
      ...paid,
      ...(similar.counterparty === null ? [] : [similar.counterparty]),
      ...(source === undefined
        ? []
        : [
            similar.source === 'request' && similar.itemId !== null
              ? `заявка ${similar.itemId}`
              : source,
          ]),
      ...(similar.note === null ? [] : [`«${similar.note}»`]),
    ].join(' · '),
  }
}

export type WaitingView = {
  itemId: number
  kind: RegisterKind
  who: string
  /** Under the name: what it is for, or what the kind is. */
  purpose: string | null
  date: string
  project: string
  from: string
  to: string | null
  amount: string
  amountTo: string | null
  fee: string | null
  filed: { by: string; at: string }
  note: string | null
  documents: { id: number; name: string; kind: string; href: string }[]
  waits: string[]
  acts: WaitingActs
}

const WAITS = {
  document: 'документа',
  approval: 'согласования',
  posting: 'проведения',
} as const

export function waitingView(
  item: WaitingOperation,
  precisions: Precisions,
  today: string,
): WaitingView {
  const named = item.counterparty ?? item.member
  const exchange = item.kind === 'conversion'
  // «Согласования» says nothing to a person whose one act approves and posts (EARS-924).
  const inOneAct = item.acts.refuse && item.acts.attach && !item.acts.approve
  const sum = ({ amount, currency }: { amount: bigint; currency: string }) =>
    money(amount, currency, precisions)
  return {
    itemId: item.itemId,
    kind: item.kind,
    who: named?.name ?? KIND_LABELS[item.kind],
    purpose: item.purpose?.name ?? (named === null ? null : KIND_LABELS[item.kind]),
    date: shortDate(item.occurredOn, today),
    project:
      item.product === null ? item.project.name : `${item.project.name} · ${item.product.name}`,
    from: item.account?.name ?? (item.member === null ? '—' : `из своих: ${item.member.name}`),
    to: item.counterAccount?.name ?? null,
    amount: sum(item.amount),
    amountTo: exchange && item.paid !== null ? sum(item.paid) : null,
    fee:
      [
        ...(!exchange && item.paid !== null ? [`списано ${sum(item.paid)}`] : []),
        ...(item.fee === null ? [] : [`комиссия ${sum(item.fee)}`]),
      ].join(', ') || null,
    filed: { by: item.filedBy.name, at: formatDateTime(item.filedAt.toISOString()) },
    note: item.note,
    documents: item.documents.map(({ id, filename, mime, kind }) => ({
      id,
      name: filename,
      kind: DOCUMENT_KIND_LABELS[kind] ?? kind,
      href: documentHref(id, isInlineReadable(mime)),
    })),
    waits: item.waitsFor.flatMap((wait) => {
      if (wait !== 'approval' || !inOneAct) return [WAITS[wait]]
      return item.waitsFor.includes('document') ? [] : [WAITS.posting]
    }),
    acts: item.acts,
  }
}

type Named = { id: number; name: string }
type Directories = {
  today: string
  currencies: { code: string; precision: number; retiredAt: Date | null }[]
  accounts: (Named & { currency: string; isSystem: boolean; retiredAt: Date | null })[]
  balances: { accountId: number; balance: bigint }[]
  purposes: (Named & {
    categoryId: number | null
    productBinding: FinanceProductBinding
    retiredAt: Date | null
  })[]
  categories: Named[]
  projects: (Named & { retiredAt: Date | null })[]
  products: (Named & { projectId: number; retiredAt: Date | null })[]
  counterparties: Named[]
  members: Named[]
}

/** What the forms choose from: names and ids, and nothing else of a member. */
export function entryOptions(from: Directories, precisions: Precisions): EntryOptions {
  const sorted = <T extends Named>(rows: readonly T[]): T[] =>
    [...rows].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  const base = ({ id, name, retiredAt }: Named & { retiredAt: Date | null }) => ({
    id,
    name,
    archived: retiredAt !== null,
  })
  const balances = new Map(from.balances.map(({ accountId, balance }) => [accountId, balance]))
  const articles = new Map(from.categories.map(({ id, name }) => [id, name]))
  return {
    today: from.today,
    currencies: from.currencies.map(({ code, precision, retiredAt }) => ({
      code,
      precision,
      archived: retiredAt !== null,
    })),
    accounts: sorted(from.accounts.filter(({ isSystem }) => !isSystem)).map((one) => ({
      ...base(one),
      currency: one.currency,
      balance: money(balances.get(one.id) ?? 0n, one.currency, precisions),
    })),
    purposes: sorted(from.purposes).map((one) => ({
      ...base(one),
      article: one.categoryId === null ? null : (articles.get(one.categoryId) ?? null),
      binding: one.productBinding,
    })),
    projects: sorted(from.projects).map(base),
    products: sorted(from.products).map((one) => ({ ...base(one), projectId: one.projectId })),
    counterparties: sorted(from.counterparties).map(({ id, name }) => ({ id, name })),
    members: sorted(from.members).map(({ id, name }) => ({ id, name })),
  }
}

/** What «Исправить» opens with, and what it shows without offering to change (EARS-945). */
export function correctionView(
  operationId: number,
  { values, item }: OperationToCorrect,
  options: EntryOptions,
): CorrectionView {
  const memberName = (id: number | null) =>
    options.members.find((one) => one.id === id)?.name ?? null
  const kind = item.kind as CorrectionView['kind']
  const fixed = [
    { label: 'Оплатил', value: item.personalFunds ? memberName(item.memberId) : null },
    { label: 'Подал', value: memberName(item.createdBy) },
    { label: 'Источник', value: SOURCE_LABELS[item.source as RegisterSource] ?? null },
    { label: 'Ссылка', value: item.sourceRef },
  ].flatMap(({ label, value }) => (value === null ? [] : [{ label, value }]))
  return {
    operationId,
    kind,
    lead: `${KIND_LABELS[kind]}, ${longDate(values.occurredOn)}`,
    values,
    personalFunds: item.personalFunds,
    fixed,
  }
}
