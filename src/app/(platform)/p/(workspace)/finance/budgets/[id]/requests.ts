import type { BudgetBoardBody } from '../../api/budgets/budget-contract'
import { refusalText } from '../board-view'

const NO_ANSWER = 'Портал не ответил. Проверьте связь и повторите попытку.'

export type Answered<T> =
  | { ok: true; body: T }
  /** `status` is null when there was no answer at all. */
  | { ok: false; status: number | null; message: string }

/** One request of the board, with a refusal in the server's own words. */
export async function ask<T = undefined>(
  url: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<Answered<T>> {
  try {
    const response = await fetch(url, {
      method,
      ...(method === 'GET' && { cache: 'no-store' as const }),
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    })
    const text = await response.text()
    return response.ok
      ? { ok: true, body: (text === '' ? undefined : JSON.parse(text)) as T }
      : {
          ok: false,
          status: response.status,
          message: refusalText(text) || 'Не получилось. Повторите попытку.',
        }
  } catch {
    return { ok: false, status: null, message: NO_ANSWER }
  }
}

export const BUDGETS_API = '/p/finance/api/budgets'

export const readBoard = (budgetId: number) =>
  ask<BudgetBoardBody>(`${BUDGETS_API}/${budgetId}`, 'GET')
