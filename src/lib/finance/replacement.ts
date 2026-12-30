/**
 * How an operation that corrects another differs from a new one (spec 736 EARS-942,
 * 946, 947; issue #389). The writers of `./operations.ts`, `./conversions.ts` and
 * `./intake/posting.ts` take it beside their input, so a replacement is built by the
 * same code as the operation would have been, had it been entered right.
 */
export type Replacement = {
  /** The operation it corrects. */
  replaces: number
  /** The first operation of the chain of corrections: its place in the day. */
  dayOrderOf: number
  reason: string
  /** The accounts it stood on already: one archived since does not stop it (EARS-946). */
  keptAccountIds: ReadonlySet<number>
  /**
   * The purpose was not changed. The article is then the one the operation was posted
   * to, even where the purpose has been pointed at another since. Null: a new purpose.
   */
  keptPurpose: { categoryId: number | null; sameProduct: boolean } | null
  /** The recorded rate, where the amounts of the exchange are unchanged. */
  keptRate: string | null
  /**
   * The recorded exchange result, where the date is unchanged as well: taken over, not
   * computed again (EARS-946). Null: computed from what stands before its place.
   */
  keptResult: bigint | null
}
