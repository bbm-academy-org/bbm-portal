import type {
  BudgetBoard,
  BudgetPassCheck,
  BudgetRoundView,
  BudgetVotesCheck,
  OpenAmountCheck,
  VotedBudgetSummary,
  VotedBudgetView,
} from '@/lib/finance'

/**
 * The same shape in JSON: an amount is a decimal string of minor units, never a number,
 * and a moment is an ISO string in UTC.
 */
export type Wire<T> = T extends bigint | Date
  ? string
  : T extends readonly (infer Item)[]
    ? Wire<Item>[]
    : T extends object
      ? { [Key in keyof T]: Wire<T[Key]> }
      : T

/** `GET /p/finance/api/budgets`. */
export type BudgetListBody = Wire<{ budgets: VotedBudgetSummary[] }>
/** What every act on a budget or its draft answers. */
export type BudgetBody = Wire<{ budget: VotedBudgetView }>
/** `GET /p/finance/api/budgets/<id>`: everything the page shows, of one moment. */
export type BudgetBoardBody = Wire<BudgetBoard>
/** What every act on a vote answers; the page then reads the board again. */
export type BudgetRoundBody = Wire<{ round: BudgetRoundView }>
/** `POST /p/finance/api/budgets/rounds/<roundId>/votes/check`. */
export type BudgetVotesCheckBody = Wire<BudgetVotesCheck>
/** `POST …/budgets/objections/<voteId>/lift/check` and `…/replies/check`. */
export type BudgetPassCheckBody = Wire<BudgetPassCheck>
/** `POST …/budgets/rounds/<roundId>/amounts/check`. */
export type OpenAmountCheckBody = Wire<OpenAmountCheck>

export function toWire<T>(value: T): Wire<T> {
  const text = JSON.stringify(value, (_key, part: unknown) =>
    typeof part === 'bigint' ? part.toString() : part,
  )
  return JSON.parse(text) as Wire<T>
}
