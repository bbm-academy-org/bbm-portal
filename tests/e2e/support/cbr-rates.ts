import { inArray } from 'drizzle-orm'

import { getFirstOperationOn, latestRateDate, moscowToday, syncCbrRates } from '@/lib/finance'
import { financeFxRate } from '@/lib/platform/db/schema/finance/finance-fx-rate'
import { platformTransaction } from '@/lib/platform/db/transaction'

/** Invented, and told apart from a real quote by the value alone: `removeRates` finds them by it. */
const RATES = [
  { currency: 'USD', nominal: 1, valueRub: '80.080808' },
  { currency: 'EUR', nominal: 1, valueRub: '90.090909' },
]
const READER = { email: 'seed-01@dev.bbm.invalid', roles: ['platform-user'] }

/**
 * Bank of Russia rates for a stand that has none (a cloud machine cannot reach cbr.ru): one
 * quote a week from BBM's first operation to today, inside the 14 days a rate stays usable
 * (spec 339 EARS-558), stored by the module's own sync. A stand with a series of its own is
 * left alone, so an invented rate never stands among real ones.
 *
 * Returns what takes them away again.
 */
export async function bringRatesIfNone(): Promise<() => Promise<void>> {
  if ((await latestRateDate()) !== null) return async () => {}
  const from = await getFirstOperationOn(READER)
  if (from === null) throw new Error('The ledger is empty: run pnpm dev:seed against this stand')
  let day = 0
  await syncCbrRates({
    from,
    to: moscowToday(),
    fetchDaily: async (date) => ({ effectiveDate: date, rates: day++ % 7 === 0 ? RATES : [] }),
  })
  return removeRates
}

async function removeRates(): Promise<void> {
  await platformTransaction({ actorEmail: null, source: 'cli:e2e-cbr-rates' }, (tx) =>
    tx.delete(financeFxRate).where(
      inArray(
        financeFxRate.valueRub,
        RATES.map(({ valueRub }) => valueRub),
      ),
    ),
  )
}
