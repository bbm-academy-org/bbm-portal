// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getBudgetDashboard,
  getLiveBudget,
  recordOperation,
  systemAccount,
  updateBudget,
  type BudgetFigure,
  reverseOperation,
} from '@/lib/finance'
import {
  DEFAULT_REGISTER_ADDRESS,
  EMPTY_REGISTER_FILTERS,
  REGISTER_GROUPS,
  type RegisterAddress,
  type RegisterFilters,
} from '@/lib/finance/register/address'
import { getOperationsRegister, type OperationsRegister } from '@/lib/finance/register/register'
import type { RegisterSum } from '@/lib/finance/register/values'
import { closePlatformDb } from '@/lib/platform/db/client'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { ADMIN, APPROVER, fixtureWrite, MEMBER, MISTAKE } from './finance-helpers'
import {
  cloneOperations,
  direct,
  NEXT_WEEK,
  paidRequest,
  pinMoscowDay,
  reimburse,
  repayPart,
  resetRegisterLedger,
  seedRegisterRefs,
  seedRichLedger,
  storeRates,
  TODAY,
  type RegisterRefs,
} from './finance-register-fixture'

/**
 * When the register knows a rouble value and when it must not show one — spec 736
 * EARS-912, 913 and 920 (issue #737): each withheld sum beside the dashboard's
 * own, what a kept value may outlive, and how much a page reads.
 */
const spy = vi.hoisted(() => ({
  replays: 0,
  fail: false,
  /** Runs once, after the replay has read the ledger and before the page does. */
  meanwhile: null as null | (() => Promise<unknown>),
  /** Rows every statement of the register's own snapshot answered. */
  fetched: [] as number[],
}))

vi.mock('@/lib/finance/budget/reading', async (original) => {
  const real = await original<typeof import('@/lib/finance/budget/reading')>()
  return {
    ...real,
    budgetDisplayReadingOf: async (...args: Parameters<typeof real.budgetDisplayReadingOf>) => {
      spy.replays += 1
      if (spy.fail) throw new Error('replay failed (fixture)')
      const reading = await real.budgetDisplayReadingOf(...args)
      const write = spy.meanwhile
      spy.meanwhile = null
      await write?.()
      return reading
    },
  }
})

vi.mock('@/lib/platform/db/transaction', async (original) => {
  const real = await original<typeof import('@/lib/platform/db/transaction')>()
  const platformReadTransaction: typeof real.platformReadTransaction = (fn, options) =>
    real.platformReadTransaction((tx) => {
      const execute = tx.execute.bind(tx)
      tx.execute = (async (query: Parameters<typeof execute>[0]) => {
        const result = await execute(query)
        spy.fetched.push(result.rows.length)
        return result
      }) as unknown as typeof tx.execute
      return fn(tx)
    }, options)
  return { ...real, platformReadTransaction }
})

const at = (
  filters: Partial<RegisterFilters> = {},
  view: Partial<Omit<RegisterAddress, 'filters'>> = {},
): RegisterAddress => ({
  ...DEFAULT_REGISTER_ADDRESS,
  ...view,
  filters: { ...EMPTY_REGISTER_FILTERS, ...filters },
})
const read = (address: RegisterAddress = at()) => getOperationsRegister(MEMBER, address)

const shown = (sum: RegisterSum | null) =>
  sum === null
    ? null
    : sum.status === 'known'
      ? { amount: sum.amount }
      : { withheld: sum.reason === 'unknown' ? [sum.currencies, sum.noRateOn] : sum.reason }
const dashed = (figure: BudgetFigure) =>
  figure.status === 'known'
    ? { amount: figure.amount }
    : { withheld: [figure.currencies, figure.noRateOn ?? []] }
const known = (amount: bigint) => ({ amount })
const unknown = (...currencies: string[]) => ({ withheld: [currencies, []] })

async function dashboard(currency = 'RUB') {
  const view = await getBudgetDashboard(MEMBER, { period: 'all', currency })
  if (view === null) throw new Error('no live budget')
  return view
}

/** Each total of the register is withheld exactly when the dashboard's is, for the same reason. */
async function likeTheDashboard(currency = 'RUB'): Promise<OperationsRegister['totals']> {
  const view = await dashboard(currency)
  const period = { from: view.startsOn, to: view.today }
  const figure = async (
    name: NonNullable<RegisterAddress['figure']>,
    filters: Partial<RegisterFilters>,
    expected: BudgetFigure,
  ) => {
    const register = await read(at(filters, { figure: name, cur: currency }))
    expect(shown(register.totals.figure), `${name} ${JSON.stringify(filters)}`).toEqual(
      dashed(expected),
    )
  }
  await figure('spent', {}, view.glass.spent)
  await figure('income', {}, view.money.income)
  await figure('contributed', {}, view.money.contributed)
  if (view.glass.provisional !== null) {
    await figure('provisional', {}, view.glass.provisional.amount)
  }
  for (const line of view.breakdown.category.lines) {
    if (line.exchange) await figure('fx-result', {}, line.value)
    else {
      const id = Number(line.key.slice(1))
      await figure('expenses', { article: id === 0 ? 'none' : id }, line.value)
    }
  }
  const { totals, panel } = await read(at(period))
  if (currency === 'RUB') {
    expect(shown(totals.income)).toEqual(dashed(view.money.income))
    expect(shown(totals.contributions)).toEqual(dashed(view.money.contributed))
    // «Потрачено» is withheld when either of its two parts is.
    expect(view.glass.spent.status).toBe(
      totals.expenses.status === 'known' && totals.exchangeResult.status === 'known'
        ? 'known'
        : 'withheld',
    )
    const fx = view.breakdown.category.lines.find((line) => line.exchange)
    expect(shown(totals.exchangeResult)).toEqual(
      fx === undefined ? { amount: 0n } : dashed(fx.value),
    )
    for (const article of panel.articles) {
      const line = view.breakdown.category.lines.find(({ key }) => key === `c${article.id}`)
      if (line !== undefined) expect(shown(article.expenses)).toEqual(dashed(line.value))
    }
  }
  return totals
}

beforeEach(async () => {
  pinMoscowDay(TODAY)
  spy.fail = false
  spy.meanwhile = null
  await resetRegisterLedger()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
afterAll(async () => {
  await closePlatformDb()
})

const income = (refs: RegisterRefs, amount: bigint, on = '2026-03-01') =>
  direct(refs, {
    kind: 'income',
    amount,
    currency: 'USD',
    accountId: refs.usd,
    occurredOn: on,
    projectId: refs.school,
  })
const spend = (refs: RegisterRefs, amount: bigint, on: string, more: object = {}) =>
  direct(refs, {
    kind: 'expense',
    amount,
    occurredOn: on,
    purposeId: refs.hosting,
    projectId: refs.school,
    ...more,
  })
const sell = (refs: RegisterRefs, usd: bigint, rub: bigint, on = '2026-03-10') =>
  direct(refs, {
    kind: 'conversion',
    amount: usd,
    currency: 'USD',
    accountId: refs.usd,
    paidAmount: rub,
    paidCurrency: 'RUB',
    counterAccountId: refs.rub,
    occurredOn: on,
  })

describe('a sum with an unknown part is withheld, and only that sum', () => {
  it('EARS-920: an unknown income or contribution does not withhold the expenses', async () => {
    const refs = await seedRegisterRefs()
    const earned = await income(refs, 5_000n)
    await direct(refs, {
      kind: 'contribution',
      amount: 7_000n,
      currency: 'USD',
      accountId: refs.usd,
      occurredOn: '2026-03-01',
      memberId: refs.memberId,
    })
    const moved = await direct(refs, {
      kind: 'transfer',
      amount: 1_000n,
      currency: 'USD',
      accountId: refs.usd,
      counterAccountId: refs.usdReserve,
      occurredOn: '2026-03-02',
    })
    await spend(refs, 10_000n, '2026-03-03')
    const totals = await likeTheDashboard()
    expect(shown(totals.income)).toEqual(unknown('USD'))
    expect(shown(totals.contributions)).toEqual(unknown('USD'))
    expect(shown(totals.expenses)).toEqual(known(10_000n))
    expect(totals.own).toMatchObject({
      income: [{ currency: 'USD', amount: 5_000n }],
      contributions: [{ currency: 'USD', amount: 7_000n }],
      expenses: [{ currency: 'RUB', amount: 10_000n }],
    })
    const { rows } = await read()
    const value = (id: number) => rows.find((row) => row.operationId === id)!.value
    expect(value(earned)).toMatchObject({ reason: 'unknown', currencies: ['USD'] })
    expect(value(moved)).toMatchObject({ reason: 'no-own-value' })
  })

  it('EARS-920: a spend of unknown cost withholds the expenses alone', async () => {
    const refs = await seedRegisterRefs()
    await income(refs, 5_000n)
    await spend(refs, 1_000n, '2026-03-03', { currency: 'USD', accountId: refs.usd })
    await direct(refs, { kind: 'income', amount: 9_000n, projectId: refs.school })
    const totals = await likeTheDashboard()
    expect(shown(totals.expenses)).toEqual(unknown('USD'))
    expect(shown(totals.contributions)).toEqual(known(0n))
    expect(shown(totals.exchangeResult)).toEqual(known(0n))
    expect((await read(at({ kind: 'expense' }))).totals.own.expenses).toEqual([
      { currency: 'USD', amount: 1_000n },
    ])
  })

  it('EARS-920: money of unknown cost sold for roubles withholds the exchange result, naming it', async () => {
    const refs = await seedRegisterRefs()
    await income(refs, 5_000n)
    await sell(refs, 5_000n, 400_000n)
    await spend(refs, 10_000n, '2026-03-20')
    const totals = await likeTheDashboard()
    expect(shown(totals.expenses)).toEqual(known(10_000n))
    expect(shown(totals.exchangeResult)).toEqual(unknown('USD'))
    expect(dashed((await dashboard()).glass.spent)).toEqual(unknown('USD'))
    // Filtered to what knows its result, the line stands.
    expect(shown((await read(at({ kind: 'expense' }))).totals.exchangeResult)).toEqual(known(0n))
  })

  it('EARS-920: the same when those dollars pay a rouble bill', async () => {
    const refs = await seedRegisterRefs()
    await income(refs, 5_000n)
    await paidRequest(
      refs,
      { amount: 90_000n },
      {
        occurredOn: '2026-03-10',
        accountId: refs.usd,
        paidAmount: 1_000n,
        paidCurrency: 'USD',
      },
    )
    const totals = await likeTheDashboard()
    expect(shown(totals.expenses)).toEqual(known(90_000n))
    expect(shown(totals.exchangeResult)).toEqual(unknown('USD'))
  })

  it('EARS-920: the same when those dollars repay a member’s rouble debt', async () => {
    const refs = await seedRegisterRefs()
    await income(refs, 5_000n)
    const own = await paidRequest(
      refs,
      { amount: 90_000n, occurredOn: '2026-03-05', alreadyPaid: true, personalFunds: true },
      { occurredOn: '2026-03-05' },
    )
    await reimburse(own.item, { occurredOn: '2026-03-10', accountId: refs.usd, amount: 1_000n })
    const totals = await likeTheDashboard()
    expect(shown(totals.expenses)).toEqual(known(90_000n))
    expect(shown(totals.exchangeResult)).toEqual(unknown('USD'))
  })

  it('EARS-920: the same when a dollar debt without a Bank of Russia rate is repaid', async () => {
    const refs = await seedRegisterRefs()
    const own = await paidRequest(
      refs,
      {
        amount: 1_000n,
        currency: 'USD',
        occurredOn: '2026-03-05',
        alreadyPaid: true,
        personalFunds: true,
      },
      { occurredOn: '2026-03-05' },
    )
    expect(shown((await likeTheDashboard()).expenses)).toEqual(unknown('USD'))
    await reimburse(own.item, { occurredOn: '2026-03-10', accountId: refs.rub, amount: 91_000n })
    expect(shown((await likeTheDashboard()).exchangeResult)).toEqual(unknown('USD'))
  })

  it('EARS-920: a rouble debt repaid in roubles withholds nothing', async () => {
    const refs = await seedRegisterRefs()
    const own = await paidRequest(
      refs,
      { amount: 9_000n, occurredOn: '2026-03-05', alreadyPaid: true, personalFunds: true },
      { occurredOn: '2026-03-05' },
    )
    await reimburse(own.item, { occurredOn: '2026-03-10', accountId: refs.rub, amount: 9_000n })
    const totals = await likeTheDashboard()
    expect(shown(totals.expenses)).toEqual(known(9_000n))
    expect(shown(totals.exchangeResult)).toEqual(known(0n))
  })

  it('EARS-920: an unknown fee of a transfer withholds the expenses it is part of', async () => {
    const refs = await seedRegisterRefs()
    await income(refs, 5_000n)
    const moved = await direct(refs, {
      kind: 'transfer',
      amount: 1_000n,
      currency: 'USD',
      accountId: refs.usd,
      counterAccountId: refs.usdReserve,
      occurredOn: '2026-03-02',
      feeAmount: 100n,
      feeCurrency: 'USD',
    })
    const totals = await likeTheDashboard()
    expect(shown(totals.expenses)).toEqual(unknown('USD'))
    expect(shown(totals.fees)).toEqual(unknown('USD'))
    expect(shown(totals.articleExpenses)).toEqual(known(0n))
    const { rows } = await read()
    expect(rows.find((row) => row.operationId === moved)!.feeValue).toMatchObject({
      reason: 'unknown',
    })
  })

  it('EARS-920: a posting the dashboard does not know at all withholds every rouble sum', async () => {
    const refs = await seedRegisterRefs()
    await spend(refs, 10_000n, '2026-03-03')
    await direct(refs, { kind: 'income', amount: 9_000n, projectId: refs.school })
    const expense = await systemAccount(ADMIN, 'expense', 'RUB')
    // A refund written straight onto the expense account.
    await recordOperation(APPROVER, {
      occurredOn: '2026-03-04',
      source: 'manual',
      purposeId: refs.hosting,
      postings: [
        { accountId: refs.rub, amount: 500n, currency: 'RUB' },
        { accountId: expense.id, amount: -500n, currency: 'RUB', projectId: refs.school },
      ],
    })
    const totals = await likeTheDashboard()
    for (const part of ['expenses', 'income', 'contributions', 'exchangeResult'] as const) {
      expect(shown(totals[part]), part).toEqual(unknown('RUB'))
    }
    expect(totals.own.income).toEqual([{ currency: 'RUB', amount: 9_000n }])
  })

  it('EARS-912: with a budget in dollars the values carry the dashboard’s «по курсу ЦБ»', async () => {
    const refs = await seedRegisterRefs({ currency: 'USD' })
    for (const day of ['2026-03-01', '2026-03-03', '2026-12-10']) await storeRates(day)
    await direct(refs, {
      kind: 'conversion',
      amount: 900_000n,
      accountId: refs.rub,
      paidAmount: 10_000n,
      paidCurrency: 'USD',
      counterAccountId: refs.usd,
      occurredOn: '2026-03-01',
    })
    const paid = await spend(refs, 1_000n, '2026-03-03', { currency: 'USD', accountId: refs.usd })
    const without = await spend(refs, 2_000n, '2026-06-03', {
      currency: 'USD',
      accountId: refs.usd,
    })
    await likeTheDashboard('USD')
    await likeTheDashboard('RUB')
    const { rows } = await read()
    const value = (id: number) => rows.find((row) => row.operationId === id)!.value
    expect(value(paid)).toMatchObject({ status: 'known', amount: 90_000n, cbr: true })
    expect(value(without)).toMatchObject({ status: 'withheld', noRateOn: ['2026-06-03'] })
  })

  it('EARS-912: without a live budget the operations still have their rouble values', async () => {
    const refs = await seedRegisterRefs(null)
    await storeRates('2026-03-05')
    const own = await paidRequest(
      refs,
      {
        amount: 1_000n,
        currency: 'USD',
        occurredOn: '2026-03-05',
        alreadyPaid: true,
        personalFunds: true,
      },
      { occurredOn: '2026-03-05' },
    )
    const register = await read()
    expect(register.rows.find((row) => row.operationId === own.operation)!.value).toMatchObject({
      status: 'known',
      amount: 90_000n,
      provisional: true,
    })
    expect(shown(register.totals.expenses)).toEqual(known(90_000n))
    // There is no dashboard, so there is no figure to open.
    const figure = await read(at({}, { figure: 'spent', cur: 'RUB' }))
    expect(figure.notFound).toEqual([{ param: 'figure', value: 'spent' }])
    expect(figure.rows).toEqual([])
  })

  it('EARS-912: a repayment dated ahead leaves the debt provisional on both screens until its day', async () => {
    const refs = await seedRegisterRefs()
    await storeRates('2026-12-01')
    await direct(refs, {
      kind: 'conversion',
      amount: 95_000n,
      accountId: refs.rub,
      paidAmount: 1_000n,
      paidCurrency: 'USD',
      counterAccountId: refs.usd,
      occurredOn: '2026-12-01',
    })
    const own = await paidRequest(
      refs,
      {
        amount: 1_000n,
        currency: 'USD',
        occurredOn: '2026-12-01',
        alreadyPaid: true,
        personalFunds: true,
      },
      { occurredOn: '2026-12-01' },
    )
    const repaid = await repayPart(refs, NEXT_WEEK, refs.usd, 'USD', 1_000n)
    const before = await likeTheDashboard()
    expect(before.expenses).toMatchObject({ amount: 90_000n, provisional: true })
    const { rows, totals } = await read()
    const row = (id: number) => rows.find((one) => one.operationId === id)!
    expect(row(own.operation).value).toMatchObject({ amount: 90_000n, provisional: true })
    expect(row(repaid)).toMatchObject({ ahead: true, value: { reason: 'no-own-value' } })
    expect(totals.ahead).toBe(1)

    pinMoscowDay(NEXT_WEEK)
    const after = await likeTheDashboard()
    expect(after.expenses).toMatchObject({ amount: 90_000n, provisional: false })
    expect(shown(after.exchangeResult)).toEqual(known(5_000n))
  })
})

describe('a kept rouble value', () => {
  const spent = async () =>
    shown((await read(at({}, { figure: 'spent', cur: 'RUB' }))).totals.figure)
  const agrees = async () => expect(await spent()).toEqual(dashed((await dashboard()).glass.spent))

  it('EARS-913: one replay serves every view until something it read changes', async () => {
    await seedRichLedger()
    spy.replays = 0
    await Promise.all([read(), read(at({}, { group: 'article' })), read(at({ q: 'Хостинг' }))])
    expect(spy.replays).toBe(1)
    const { candidates } = await dashboard()
    spy.replays = 0
    for (const { code, disabled } of candidates) {
      if (!disabled) await read(at({}, { figure: 'spent', cur: code }))
    }
    for (const group of REGISTER_GROUPS) await read(at({}, { group, page: 2 }))
    expect(spy.replays).toBe(0)
  })

  it('EARS-913: no value outlives a posting, a reversal, a rate, the budget or the day', async () => {
    const refs = await seedRegisterRefs()
    await storeRates('2026-12-01')
    await paidRequest(
      refs,
      {
        amount: 1_000n,
        currency: 'USD',
        occurredOn: '2026-12-05',
        alreadyPaid: true,
        personalFunds: true,
      },
      { occurredOn: '2026-12-05' },
    )
    expect(await spent()).toEqual(known(90_000n))
    const id = await spend(refs, 10_000n, '2026-12-06')
    expect(await spent()).toEqual(known(100_000n))
    await reverseOperation(APPROVER, id, MISTAKE)
    expect(await spent()).toEqual(known(90_000n))
    await storeRates('2026-12-04', { USD: '91' })
    expect(await spent()).toEqual(known(91_000n))
    await spend(refs, 3_000n, '2026-12-15')
    expect(await spent()).toEqual(known(91_000n))
    // 21:30 UTC is already the next day in Moscow.
    vi.setSystemTime(new Date(`${TODAY}T20:59:00Z`))
    expect(await spent()).toEqual(known(91_000n))
    vi.setSystemTime(new Date(`${TODAY}T21:00:00Z`))
    expect(await spent()).toEqual(known(94_000n))
    await agrees()
    const budget = (await getLiveBudget(MEMBER))!
    await updateBudget(APPROVER, budget.id, { startsOn: '2026-12-10' })
    expect(await spent()).toEqual(known(3_000n))
    await agrees()
  })

  it('EARS-913: a change this process is not told of is seen at once, in whatever order it commits', async () => {
    const refs = await seedRegisterRefs()
    const id = await spend(refs, 10_000n, '2026-12-06')
    expect(await spent()).toEqual(known(10_000n))
    // Straight into the tables, on a connection of its own: nothing in this process is told.
    const write = async (tx: PlatformTx) => {
      const { rows } = await tx.execute(sql`
        insert into core.finance_operation (occurred_on, purpose_id, source)
        select occurred_on, purpose_id, source from core.finance_operation where id = ${id}
        returning id`)
      await tx.execute(sql`
        insert into core.finance_posting (operation_id, account_id, amount, currency, project_id, category_id)
        select ${(rows[0] as { id: number }).id}::int, account_id, amount, currency, project_id, category_id
          from core.finance_posting where operation_id = ${id} order by id`)
    }
    await fixtureWrite(async (slow) => {
      await write(slow)
      await fixtureWrite(write)
      // The later number is in, the earlier one is not yet.
      expect(await spent()).toEqual(known(20_000n))
    })
    expect(await spent()).toEqual(known(30_000n))
    await agrees()
  })

  it('EARS-913: a posting that lands between the replay and the page is never listed as worth nothing', async () => {
    const refs = await seedRegisterRefs()
    await income(refs, 5_000n, '2026-03-01')
    await spend(refs, 1_000n, '2026-03-03')
    spy.meanwhile = () => spend(refs, 2_000n, '2026-03-04')
    expect(await spent()).toEqual(known(3_000n))
    const { totals } = await read()
    expect(shown(totals.expenses)).toEqual(known(3_000n))
  })

  it('EARS-913: when the replay fails the rows and own totals stand, and the values are withheld', async () => {
    const { told } = await seedRichLedger()
    const before = await read()
    await storeRates('2026-12-11', { USD: '99' })
    spy.fail = true
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const register = await read(at({}, { sort: 'amount-desc' }))
    expect(log).toHaveBeenCalled()
    expect(register.valuesAvailable).toBe(false)
    expect(register.totals.operations).toBe(told.length)
    expect(register.totals.own).toEqual(before.totals.own)
    expect(shown(register.totals.expenses)).toEqual({ withheld: 'unavailable' })
    expect(register.rows.map((row) => row.operationId)).toEqual(
      before.rows.map((row) => row.operationId),
    )
    expect(register.rows.every((row) => row.value.status !== 'known')).toBe(true)
    // A figure that cannot be opened says so: these rows are the filters', not the figure's.
    for (const [cur, currency] of [
      ['USD', 'USD'],
      [null, null],
    ] as const) {
      const unopened = await read(at({ article: 'none' }, { figure: 'expenses', cur }))
      expect(unopened.figure).toEqual({ status: 'unavailable', figure: 'expenses', currency })
      expect(shown(unopened.totals.figure)).toEqual({ withheld: 'unavailable' })
      expect(unopened.rows.length).toBeGreaterThan(0)
      for (const row of unopened.rows) {
        expect(row.value).toMatchObject({ status: 'withheld', reason: 'unavailable' })
      }
    }
    expect(register.figure).toBeNull()
    // The failure is not kept.
    spy.fail = false
    const opened = await read(at({ article: 'none' }, { figure: 'expenses', cur: 'USD' }))
    expect(opened.figure).toEqual({ status: 'open', figure: 'expenses', currency: 'USD' })
    expect((await read()).valuesAvailable).toBe(true)
  })
})

describe('a ledger far larger than the acceptance seed', () => {
  it('EARS-913: a page fetches a number of rows bounded by its size, in every grouping', async () => {
    const { ops } = await seedRichLedger()
    const recurring = [ops.banner, ops.misc, ops.income, ops.transfer, ops.bought, ops.early]
    const fetchedBy = async (address: RegisterAddress) => {
      spy.fetched = []
      const register = await read(address)
      return { register, fetched: spy.fetched.reduce((sum, rows) => sum + rows, 0) }
    }
    const views = [
      ...REGISTER_GROUPS.map((group) => at({}, { group })),
      ...REGISTER_GROUPS.map((group) => at({}, { group, figure: 'spent', cur: 'RUB' })),
      at({ kind: 'expense', q: 'реклама' }, { sort: 'amount-desc', page: 3 }),
    ]
    await cloneOperations(recurring, 50, 1)
    // On the same days, so that most of them are inside the budget.
    await cloneOperations(recurring, 400, 0)
    await read()
    spy.replays = 0
    for (const address of views) {
      const { register, fetched } = await fetchedBy(address)
      expect(register.rows).toHaveLength(50)
      expect(register.totals.operations).toBeGreaterThan(400)
      // A row, its facts and at most five postings; a few lines per group and for the panel.
      expect(fetched).toBeLessThan(50 * 12)
    }
    // …and none of them ran the replay of the whole ledger.
    expect(spy.replays).toBe(0)
    const { totals } = await read(at({ from: (await dashboard()).startsOn, to: TODAY }))
    const spentNow = (await dashboard()).glass.spent
    if (totals.expenses.status !== 'known' || totals.exchangeResult.status !== 'known') {
      throw new Error('withheld')
    }
    expect({ amount: totals.expenses.amount + totals.exchangeResult.amount }).toEqual(
      dashed(spentNow),
    )
  }, 120_000)
})
