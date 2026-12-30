// @vitest-environment node
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { syncCbrRates } from '@/lib/finance/fx/store'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'

import { bringRatesIfNone, INVENTED_RATES, removeInventedRates } from '../../e2e/support/cbr-rates'

import { truncateFinanceTables } from './finance-helpers'
import { truncateAsFixture } from './privilege-helpers'

/**
 * The invented rates of `tests/e2e/finance-budget-dashboard.e2e.spec.ts` (#808) never outlive a
 * run: left in a database, they would be taken for its own Bank of Russia series.
 */
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
/** Relative on purpose: the helper stores up to today, so a fixed start would slow down every day. */
const FROM = daysAgo(7)
const NEXT = daysAgo(6)
const invented = async (date: string) => ({ effectiveDate: date, rates: INVENTED_RATES })

/** What a run killed before its cleanup leaves. */
const leaveOver = () => syncCbrRates({ from: FROM, to: FROM, today: FROM, fetchDaily: invented })

async function storedValues(): Promise<string[]> {
  const { rows } = await getPlatformDb().execute<{ value: string }>(
    sql`select value_rub as value from core.finance_fx_rate order by id`,
  )
  return rows.map(({ value }) => value)
}

beforeEach(async () => {
  await truncateAsFixture('truncate table core.finance_fx_rate restart identity')
  await truncateFinanceTables()
})

afterAll(async () => {
  await closePlatformDb()
})

describe('the rates a browser run brings (#808)', () => {
  it('leftovers of an interrupted run are replaced, not taken for a series of the stand', async () => {
    await leaveOver()
    let asked = 0
    await bringRatesIfNone({
      from: FROM,
      fetchDaily: (date) => {
        asked += 1
        return invented(date)
      },
    })
    expect(asked).toBeGreaterThan(0)
    await removeInventedRates()
    expect(await storedValues()).toEqual([])
  })

  it('a fetch that throws on the second quote leaves nothing behind', async () => {
    let asked = 0
    const bringing = bringRatesIfNone({
      from: FROM,
      fetchDaily: async (date) => {
        asked += 1
        if (asked === 2) throw new Error('interrupted')
        return invented(date)
      },
    })
    await expect(bringing).rejects.toThrow('interrupted')
    expect(await storedValues()).toEqual([])
  })

  it('a series of the stand is neither added to nor removed, leftovers beside it are', async () => {
    const own = { currency: 'USD', nominal: 1, valueRub: '92.0000' }
    await leaveOver()
    await syncCbrRates({
      from: NEXT,
      to: NEXT,
      today: NEXT,
      fetchDaily: async (date) => ({ effectiveDate: date, rates: [own] }),
    })
    await bringRatesIfNone({ from: FROM })
    expect(await storedValues()).toEqual([own.valueRub])
    await removeInventedRates()
    expect(await storedValues()).toEqual([own.valueRub])
  })
})
