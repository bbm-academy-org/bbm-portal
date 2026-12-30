import { sql, type SQL } from 'drizzle-orm'

import type { FinanceSystemAccountKind } from '@/lib/platform/db/schema/finance/finance-account'
import type { PlatformTx } from '@/lib/platform/db/transaction'

import { FinanceRefusal } from './core/errors'
import { dayPlaceSql } from './day-order'

export type FxPoolPairInput = {
  fromCurrency: string
  toCurrency: string
}

export type RealizedFxPoolLocks = {
  readonly pairs: ReadonlySet<string>
}

export type FxSystemAccountResource = {
  kind: FinanceSystemAccountKind
  currency: string
}

type FxPair = {
  key: string
  leftCurrency: string
  rightCurrency: string
}

type PairEvent = {
  id: number
  occurredOn: string
}

type ReversalChain = {
  root: PairEvent
  tipDepth: number
}

export function realizedFxPair(step: FxPoolPairInput): string {
  return [step.fromCurrency, step.toCurrency].sort().join('/')
}

/** Lock every affected pair in stable order before any realized-FX pool read or write. */
export async function lockRealizedFxPools(
  tx: PlatformTx,
  steps: readonly FxPoolPairInput[],
): Promise<RealizedFxPoolLocks> {
  const pairs = [...new Set(steps.map(realizedFxPair))].sort()
  for (const pair of pairs) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`finance:fx-pool:${pair}`}, 0))`,
    )
  }
  return { pairs: new Set(pairs) }
}

/**
 * Pair locks always come first; every possibly-needed system account then locks
 * by one global kind/currency order. Distinct pairs may share these unique rows,
 * so ordering only inside each writer can otherwise deadlock on first creation.
 */
export async function lockFxSystemAccounts(
  tx: PlatformTx,
  resources: readonly FxSystemAccountResource[],
): Promise<void> {
  const keys = [...new Set(resources.map(({ kind, currency }) => `${kind}/${currency}`))].sort()
  for (const key of keys) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`finance:fx-system-account:${key}`}, 0))`,
    )
  }
}

function affectedPairs(steps: readonly FxPoolPairInput[]): FxPair[] {
  const pairs = new Map<string, FxPair>()
  for (const step of steps) {
    const [leftCurrency, rightCurrency] = [step.fromCurrency, step.toCurrency].sort() as [
      string,
      string,
    ]
    const key = `${leftCurrency}/${rightCurrency}`
    pairs.set(key, { key, leftCurrency, rightCurrency })
  }
  return [...pairs.values()].sort((left, right) => left.key.localeCompare(right.key))
}

function requirePairLock(locks: RealizedFxPoolLocks, pair: FxPair): void {
  if (!locks.pairs.has(pair.key)) {
    throw new Error('The realized-FX pool must be locked before its chronology is read.')
  }
}

/** The currency pair's operations that a chain of reversals starts from, and how long each chain is. */
function pairStates(pair: FxPair): SQL {
  return sql`
    pair_roots as (
      select distinct o.id, o.occurred_on, ${dayPlaceSql('o')} as place
        from core.finance_operation o
        join core.finance_conversion_step cs on cs.operation_id = o.id
       where (cs.from_currency = ${pair.leftCurrency} and cs.to_currency = ${pair.rightCurrency})
          or (cs.from_currency = ${pair.rightCurrency} and cs.to_currency = ${pair.leftCurrency})
    ), chains as (
      select root.id as root_id, root.occurred_on, root.place, root.id as event_id, 0 as depth
        from pair_roots root
      union all
      select chain.root_id, chain.occurred_on, chain.place, child.id, chain.depth + 1
        from chains chain
        join core.finance_operation child on child.reverses = chain.event_id
    ), states as (
      select root_id as id, occurred_on, place, mod(max(depth), 2) = 0 as in_force
        from chains
       group by root_id, occurred_on, place
    )`
}

/**
 * The latest operation of the pair that is in force. A fully reversed one does not
 * count, neither by its own date nor by its reversal's (spec 736 EARS-930).
 */
async function latestPairOperation(tx: PlatformTx, pair: FxPair): Promise<PairEvent | null> {
  const latest = await tx.execute(sql`
    with recursive ${pairStates(pair)}
    select id, occurred_on::text as occurred_on
      from states
     where in_force
     order by states.occurred_on desc, place desc, id desc
     limit 1
  `)
  const row = latest.rows[0] as { id: number; occurred_on: string } | undefined
  return row === undefined ? null : { id: Number(row.id), occurredOn: row.occurred_on }
}

/** Refuse a live write that would make immutable realized-FX history arrive out of order. */
export async function assertRealizedFxWriteOrder(
  tx: PlatformTx,
  steps: readonly FxPoolPairInput[],
  locks: RealizedFxPoolLocks,
  occurredOn: string,
  source: string,
): Promise<void> {
  // The bulk backfill workflow owns chronological reconstruction in #387. This
  // guard keeps live/manual writes safe without inventing that rebuild here.
  if (source === 'backfill') return

  for (const pair of affectedPairs(steps)) {
    requirePairLock(locks, pair)
    const latest = await latestPairOperation(tx, pair)
    if (latest !== null && occurredOn < latest.occurredOn) {
      throw new FinanceRefusal(
        `Операция от ${occurredOn} не может быть записана после уже проведённой операции валютной пары ${pair.key} от ${latest.occurredOn}: ` +
          'неизменяемый ledger не пересчитывает уже признанный FX-результат (EARS-319/328, EARS-543) — ' +
          'отметьте более ранние валютные оплаты раньше более поздних.',
        { field: 'occurredOn' },
      )
    }
  }
}

/** The root of the chain this operation belongs to, and how far above it the operation sits. */
export async function reversalChain(tx: PlatformTx, operationId: number): Promise<ReversalChain> {
  const result = await tx.execute(sql`
    with recursive lineage as (
      select o.id, o.occurred_on, o.reverses, 0 as depth
        from core.finance_operation o
       where o.id = ${operationId}
      union all
      select parent.id, parent.occurred_on, parent.reverses, child.depth + 1
        from lineage child
        join core.finance_operation parent on parent.id = child.reverses
    )
    select id, occurred_on::text as occurred_on, depth
      from lineage
     order by depth desc
     limit 1
  `)
  const row = result.rows[0] as { id: number; occurred_on: string; depth: number } | undefined
  if (row === undefined) {
    throw new Error(`Reversal root for operation #${operationId} is absent.`)
  }
  return {
    root: { id: Number(row.id), occurredOn: row.occurred_on },
    tipDepth: Number(row.depth),
  }
}

/**
 * Undoing the reversal of an exchange (spec 338 EARS-315) brings its recorded result
 * back, and that result was computed over the operations before it. So they have to
 * stand again first. What stands AFTER it is the question of spec 736 EARS-948.
 */
export async function assertFxRestoreOrder(
  tx: PlatformTx,
  steps: readonly FxPoolPairInput[],
  locks: RealizedFxPoolLocks,
  targetOperationId: number,
): Promise<void> {
  const { root } = await reversalChain(tx, targetOperationId)
  for (const pair of affectedPairs(steps)) {
    requirePairLock(locks, pair)
    const result = await tx.execute(sql`
      with recursive ${pairStates(pair)}
      select earlier.id, earlier.occurred_on::text as occurred_on
        from states earlier
        join states mine on mine.id = ${root.id}
       where not earlier.in_force
         and (earlier.occurred_on, earlier.place, earlier.id) < (mine.occurred_on, mine.place, mine.id)
         -- One that was corrected stands again through its replacement.
         and not exists (select 1 from core.finance_operation r where r.replaces = earlier.id)
       order by earlier.occurred_on, earlier.place, earlier.id
       limit 1
    `)
    const inactive = result.rows[0] as { id: number; occurred_on: string } | undefined
    if (inactive === undefined) continue
    throw new FinanceRefusal(
      `Операцию #${targetOperationId} нельзя восстановить, пока отменена более ранняя операция #${inactive.id} от ${inactive.occurred_on} валютной пары ${pair.key}: ` +
        'сначала восстановите более ранние операции этой пары в прямом хронологическом порядке (EARS-314/328).',
    )
  }
}
