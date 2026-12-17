import type { BudgetSpending, VotedBudgetSummary, VotedBudgetView } from '@/lib/finance'

/** The same shape in JSON: an amount is a decimal string of minor units, never a number. */
export type Wire<T> = T extends bigint
  ? string
  : T extends readonly (infer Item)[]
    ? Wire<Item>[]
    : T extends object
      ? { [Key in keyof T]: Wire<T[Key]> }
      : T

/** `GET /p/finance/api/budgets`. */
export type BudgetListBody = Wire<{ budgets: VotedBudgetSummary[] }>
/** What creating, saving and appointing an author answer. */
export type BudgetBody = Wire<{ budget: VotedBudgetView }>
/** `GET /p/finance/api/budgets/<id>`: the budget with what its articles already took. */
export type BudgetBoardBody = Wire<{ budget: VotedBudgetView; spending: BudgetSpending }>

export function toWire<T>(value: T): Wire<T> {
  const text = JSON.stringify(value, (_key, part: unknown) =>
    typeof part === 'bigint' ? part.toString() : part,
  )
  return JSON.parse(text) as Wire<T>
}
