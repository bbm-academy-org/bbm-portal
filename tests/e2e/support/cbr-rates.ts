import { inArray } from 'drizzle-orm'

import { getFirstOperationOn, latestRateDate, moscowToday, syncCbrRates } from '@/lib/finance'
import { FX_SYNC_AUDIT_CONTEXT, type FxSyncOptions } from '@/lib/finance/fx/store'
import { financeFxRate } from '@/lib/platform/db/schema/finance/finance-fx-rate'
import { platformTransaction } from '@/lib/platform/db/transaction'

/** Told apart from a real quote by the value alone: `removeInventedRates` finds them by it. */
export const INVENTED_RATES = [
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
 * What a killed run left is removed first, or it would pass for the stand's own series, and a
 * sync that throws part-way leaves nothing. After a whole run the caller removes them.
 */
export async function bringRatesIfNone(
  options: Pick<FxSyncOptions, 'from' | 'fetchDaily'> = {},
): Promise<void> {
  await removeInventedRates()
  if ((await latestRateDate()) !== null) return
  const from = options.from ?? (await getFirstOperationOn(READER))
  if (from === null) throw new Error('The ledger is empty: run pnpm dev:seed against this stand')
  let day = 0
  const weekly = async (date: string) => ({
    effectiveDate: date,
    rates: day++ % 7 === 0 ? INVENTED_RATES : [],
  })
  try {
    await syncCbrRates({ from, to: moscowToday(), fetchDaily: options.fetchDaily ?? weekly })
  } catch (error) {
    await removeInventedRates()
    throw error
  }
}

/** In the sync's own name: EARS-552 lets no other door into the audit trail of this table. */
export async function removeInventedRates(): Promise<void> {
  await platformTransaction(FX_SYNC_AUDIT_CONTEXT, (tx) =>
    tx.delete(financeFxRate).where(
      inArray(
        financeFxRate.valueRub,
        INVENTED_RATES.map(({ valueRub }) => valueRub),
      ),
    ),
  )
}
