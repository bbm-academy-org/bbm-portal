/** The verdict band's words (spec 584 §J, issue #704). Synthetic amounts only. */
import { describe, expect, it } from 'vitest'

import { budgetScreen } from '@/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'
import { verdictView } from '@/app/(platform)/p/(workspace)/finance/reports/budget/verdict-view'
import type { BudgetDashboardView, BudgetFigure, BudgetVerdict, KnownVerdict } from '@/lib/finance'

const rub = (roubles: number): BudgetFigure => ({
  status: 'known',
  amount: BigInt(Math.round(roubles * 100)),
})

const LOSS: KnownVerdict = {
  status: 'known',
  state: 'red',
  direction: 'loses',
  causes: ['runwayUnder3', 'lossNotShrinking'],
  provisional: false,
  pace: rub(-900_000),
  spend: rub(900_000),
  spendBasis: 'last',
  income: rub(0),
  averagedMonths: ['2026-09', '2026-10', '2026-11'],
  monthOnMonth: {
    month: '2026-11',
    previous: '2026-10',
    direction: 'worse',
    amount: rub(-300_000),
  },
  coveredSince: null,
  runwayBand: 'under3',
  limitEnd: { kind: 'date', date: '2027-02-14', part: 'middle' },
  fix: {
    income: { from: rub(900_000), now: rub(0) },
    spend: { upTo: rub(300_000), now: rub(900_000) },
    limit: null,
    margin: null,
  },
  projection: null,
}
const NO_FIX: KnownVerdict['fix'] = { income: null, spend: null, limit: null, margin: null }
const PLUS: KnownVerdict = {
  ...LOSS,
  state: 'calm',
  direction: 'earns',
  causes: [],
  pace: rub(500_000),
  income: rub(800_000),
  monthOnMonth: { ...LOSS.monthOnMonth!, direction: 'better', amount: rub(100_000) },
  coveredSince: '2026-11',
  runwayBand: 'enough',
  limitEnd: { kind: 'date', date: '2027-09-14', part: 'middle' },
  fix: { ...NO_FIX, margin: rub(500_000) },
}

function words(
  verdict: BudgetVerdict,
  netResult: BudgetFigure = rub(0),
  incomeSinceStart: BudgetFigure = rub(0),
) {
  const view = verdictView(
    budgetScreen({
      currency: 'RUB',
      startsOn: '2026-05-01',
      display: { currency: 'RUB', converted: false },
      precisions: new Map([['RUB', 2]]),
      verdict,
      netResult,
      money: { income: incomeSinceStart },
    } as unknown as BudgetDashboardView),
  )
  const plain = (text: string) => text.replace(/\u00a0/g, ' ')
  return {
    ...view,
    headline: plain(view.headline),
    text: plain(view.sentence.map((run) => run.text).join('')),
    basis: view.basis === null ? null : plain(view.basis),
    fixes: view.fixes.map((fix) => [fix.label, plain(fix.value), plain(fix.note)]),
  }
}

describe('EARS-742: the verdict in words', () => {
  it('EARS-742: a loss names its size, the end of the limit, the change and what fixes it', () => {
    const view = words(LOSS)
    expect(view).toMatchObject({
      tone: 'red',
      word: 'убыток',
      headline: 'Бюджет теряет 900 000 ₽ в месяц',
      text: 'Если ничего не менять, лимит закончится в середине февраля 2027. Дохода нет. Ноябрь хуже октября на 300 000 ₽.',
      basis:
        'Темп — средний доход за 3 мес. минус больший из расходов: ноябрь или среднее за 3 мес.',
      fixTitle: 'Что это исправит',
      fixes: [
        ['Доход', 'от 900 000 ₽ в месяц', 'сейчас 0 ₽ · убыток перестанет расти'],
        ['Расход', 'до 300 000 ₽ в месяц', 'сейчас 900 000 ₽ · лимита хватит на полгода'],
      ],
      end: 'в середине февраля 2027',
      runwayBand: 'меньше 3 месяцев',
    })
    expect(view.sentence.filter((run) => run.strong)).toHaveLength(1)
  })

  it('EARS-742: income before the averaged months is not denied', () => {
    const { text } = words(LOSS, rub(-3_000_000), rub(100_000))
    expect(text).toContain('Дохода за 3 мес. не было.')
    expect(text).not.toContain('Дохода нет.')
    // and a loss with income in the averaged months says neither
    expect(words({ ...LOSS, income: rub(100_000) }).text).not.toContain('Дохода')
  })

  it('EARS-742: a budget in the black names its margin and asks for nothing', () => {
    expect(words(PLUS)).toMatchObject({
      tone: 'calm',
      word: 'плюс',
      headline: 'Бюджет зарабатывает 500 000 ₽ в месяц',
      text: 'С ноября доход покрывает все расходы с начала бюджета. Ноябрь лучше октября на 100 000 ₽. Лимита хватит до середины сентября 2027.',
      fixTitle: 'Менять ничего не нужно',
      fixes: [['Запас', '500 000 ₽ в месяц', 'на столько может упасть доход, и убытка не будет']],
    })
  })

  it('EARS-742: an amount that is absent or reads «0 ₽» leaves the words alone', () => {
    expect(words({ ...LOSS, pace: null }).headline).toBe('Бюджет теряет деньги')
    expect(words({ ...LOSS, pace: rub(-0.4) }).headline).toBe('Бюджет теряет деньги')
    expect(
      words({ ...LOSS, monthOnMonth: { ...LOSS.monthOnMonth!, amount: null } }).text,
    ).toContain('Ноябрь хуже октября.')
  })
})

describe('EARS-744: the words of the amber and even states', () => {
  it('EARS-744: a shrinking loss is named as levelling, still a loss', () => {
    expect(
      words({
        ...LOSS,
        state: 'amber',
        causes: ['lossShrinking'],
        pace: rub(-250_000),
        monthOnMonth: PLUS.monthOnMonth,
      }),
    ).toMatchObject({
      tone: 'amber',
      word: 'выравниваемся',
      headline: 'Убыток сокращается: теперь 250 000 ₽ в месяц',
      text: 'Ноябрь лучше октября на 100 000 ₽. Но бюджет ещё в минусе. Лимит закончится в середине февраля 2027.',
      fixTitle: 'Чего не хватает',
    })
  })

  it('EARS-744: not losing with a short limit says that income does not refill it', () => {
    const view = words({
      ...PLUS,
      state: 'amber',
      causes: ['runwayUnder6'],
      coveredSince: null,
      limitEnd: LOSS.limitEnd,
      fix: { ...NO_FIX, spend: LOSS.fix.spend, margin: rub(500_000) },
    })
    expect(view.word).toBe('лимит на исходе')
    expect(view.text).toBe(
      'Расходы с начала бюджета доход ещё не покрыл. Ноябрь лучше октября на 100 000 ₽. Лимит закончится в середине февраля 2027. Доход его не пополняет.',
    )
    expect(view.fixes.map(([label]) => label)).toEqual(['Расход'])
  })

  it('EARS-744: an even budget has no margin to name', () => {
    expect(words({ ...PLUS, direction: 'even', pace: rub(0), fix: NO_FIX })).toMatchObject({
      word: 'без убытка',
      headline: 'Бюджет в нуле: доход равен расходу',
      fixTitle: 'Менять ничего не нужно',
      fixes: [],
    })
  })
})

describe('EARS-747: the badge beside the net result', () => {
  it('EARS-747: follows the state, and is left out where «плюс» would stand by a negative result', () => {
    expect(words(LOSS, rub(-4_000_000)).resultBadge).toBe('убыток')
    expect(words(PLUS, rub(400_000)).resultBadge).toBe('плюс')
    expect(words(PLUS, rub(-400_000)).resultBadge).toBeNull()
  })

  it('EARS-747: a losing or short state leaves it out at zero or above', () => {
    const short: KnownVerdict = { ...PLUS, state: 'amber', runwayBand: 'under6' }
    for (const verdict of [LOSS, { ...LOSS, state: 'amber' as const }, short]) {
      for (const result of [0, 1_500_000]) {
        expect(words(verdict, rub(result)).resultBadge).toBeNull()
        expect(words(verdict, rub(result)).word).not.toBe('')
      }
      expect(words(verdict, rub(-1)).resultBadge).not.toBeNull()
    }
  })
})

describe('EARS-746: the words without a verdict and at its edges', () => {
  it('EARS-746: names what is missing instead of a verdict', () => {
    const none = (reason: Extract<BudgetVerdict, { status: 'none' }>['reason']) =>
      words({ status: 'none', reason, limitBlock: null })
    expect(none({ kind: 'empty' }).headline).toBe('Вывода пока нет: операций ещё не было')
    expect(none({ kind: 'needMonth' })).toMatchObject({
      tone: 'none',
      headline: 'Вывода пока нет: нужен хотя бы один полный месяц',
      fixes: [],
    })
    expect(
      none({
        kind: 'withheld',
        missing: ['committed', 'income'],
        figure: { status: 'withheld', currencies: ['THB'] },
      }).text,
    ).toBe('Неизвестно: одобрено к оплате, доход за полные месяцы (не посчитано: THB).')
  })

  it('EARS-746: says a used-up limit even without a verdict', () => {
    expect(
      words({ status: 'none', reason: { kind: 'needMonth' }, limitBlock: 'exhausted' }).text,
    ).toBe('Лимит исчерпан.')
  })

  it('EARS-746: a blocked limit replaces the date and the spend target', () => {
    const view = words({
      ...LOSS,
      limitEnd: { kind: 'now', reason: 'committed' },
      fix: {
        ...LOSS.fix,
        spend: null,
        limit: { reason: 'committed', shortfall: rub(200_000) },
      },
    })
    expect(view.text).toContain('Лимит занят одобренными заявками.')
    expect(view.end).toBeNull()
    expect(view.fixes[1]).toEqual([
      'Лимит',
      'увеличить больше чем на 200 000 ₽',
      'или отменить часть одобренных заявок',
    ])
  })

  it('EARS-746: one full month is not compared, and the trend is said to be unknown', () => {
    const view = words({
      ...LOSS,
      causes: ['lossTrendUnknown'],
      averagedMonths: ['2026-11'],
      monthOnMonth: null,
    })
    expect(view.text).toContain('Сравнить не с чем: полный месяц пока один.')
    expect(view.text).toContain('будет видно после трёх полных месяцев')
    expect(view.basis).toBe('Темп — доход минус расход за ноябрь, единственный полный месяц.')
  })

  it('EARS-746: no spend and a very long runway name no date', () => {
    expect(words({ ...PLUS, limitEnd: { kind: 'never' } }).text).toContain('лимит не тратится')
    expect(words({ ...PLUS, limitEnd: { kind: 'beyond' } }).text).toContain('больше чем на 10 лет')
  })
})
