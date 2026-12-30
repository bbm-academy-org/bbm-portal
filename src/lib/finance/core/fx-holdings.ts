/**
 * What is held of one currency against another, and what a disposal of it earns —
 * the arithmetic of spec 338 EARS-328, pure.
 *
 * Two callers: the writer of a new exchange (`../conversions.ts`) and the check that a
 * correction leaves the later results as they are (`../correction/check.ts`, spec 736
 * EARS-948). They have to agree to the last kopeck, so there is one of it.
 *
 * A moving average over the REMAINING holding: a disposal takes its quantity out with
 * the share of the cost it carried. A reversed step comes in as zero on both sides and
 * changes nothing.
 */
import { costBasisAtAverage } from './money'

export type FxExchange = {
  fromCurrency: string
  toCurrency: string
  fromAmount: bigint
  toAmount: bigint
}

type Holding = { quantity: bigint; cost: bigint }

export class FxHoldings {
  /** Of the first currency, bought for the second. */
  private readonly held = new Map<string, Holding>()

  private of(currency: string, against: string): Holding {
    const key = `${currency}/${against}`
    let holding = this.held.get(key)
    if (holding === undefined) {
      holding = { quantity: 0n, cost: 0n }
      this.held.set(key, holding)
    }
    return holding
  }

  /** The realized difference in the currency received: a gain is positive, zero posts nothing. */
  resultOf(step: FxExchange): bigint {
    const { quantity, cost } = this.of(step.fromCurrency, step.toCurrency)
    if (quantity <= 0n || cost <= 0n) return 0n
    const basis =
      step.fromAmount >= quantity ? cost : costBasisAtAverage(step.fromAmount, cost, quantity)
    return step.toAmount - basis
  }

  apply(step: FxExchange): void {
    const bought = this.of(step.toCurrency, step.fromCurrency)
    bought.quantity += step.toAmount
    bought.cost += step.fromAmount

    const sold = this.of(step.fromCurrency, step.toCurrency)
    if (step.fromAmount <= 0n || sold.quantity <= 0n) return
    if (step.fromAmount >= sold.quantity) {
      sold.quantity = 0n
      sold.cost = 0n
      return
    }
    sold.cost -= costBasisAtAverage(step.fromAmount, sold.cost, sold.quantity)
    sold.quantity -= step.fromAmount
  }
}
