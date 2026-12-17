/**
 * The warnings of a draft — spec 746 EARS-1012 (issue #767). Pure, for the board.
 * A warning refuses nothing.
 */
export type SpendingFigure =
  | { status: 'known'; amount: bigint }
  /** It cannot be counted: these currencies have no rate or no known cost. */
  | { status: 'withheld'; currencies: readonly string[] }

/**
 * By how much spent and promised together exceed the amount of an article. `atLeast`:
 * one of the two could not be counted, so the excess is known only from the other.
 */
export function articleWarning(
  amount: bigint,
  { spent, promised }: { spent: SpendingFigure; promised: SpendingFigure },
): { excess: bigint; atLeast: boolean } | null {
  let counted = 0n
  let atLeast = false
  for (const figure of [spent, promised]) {
    if (figure.status === 'known') counted += figure.amount
    else atLeast = true
  }
  return counted > amount ? { excess: counted - amount, atLeast } : null
}

/** By how much the total exceeds the rest of the overall limit; null while there is no limit. */
export function totalWarning(total: bigint, rest: bigint | null): bigint | null {
  return rest !== null && total > rest ? total - rest : null
}
