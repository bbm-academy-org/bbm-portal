import { render } from '@testing-library/react'
import { createElement as h } from 'react'
import { vi } from 'vitest'

import type { BudgetBoardBody } from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import { BudgetBoard } from '@/app/(platform)/p/(workspace)/finance/budgets/[id]/BudgetBoard'

/** What the page of a budget is rendered with in the unit specs of the vote (#769). */
export const show = (
  board: BudgetBoardBody,
  props: Partial<Omit<Parameters<typeof BudgetBoard>[0], 'board'>> = {},
) =>
  render(
    h(BudgetBoard, {
      board,
      articles: [],
      precision: 2,
      places: { projects: [], wholeId: null },
      appointees: null,
      ...props,
    }),
  )

export const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

export type Sent = { method: string; path: string; body: unknown }

/**
 * The server of a spec: `answers` are given to the acts in turn, a string is a refusal with
 * its status, and every reading of the board gets `fresh`.
 */
export function serve(
  fresh: BudgetBoardBody,
  ...answers: ({ status: number; text: string } | object)[]
): Sent[] {
  const sent: Sent[] = []
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const method = init?.method ?? 'GET'
    if (method === 'GET') return Response.json(fresh)
    sent.push({
      method,
      path: String(url).replace('/p/finance/api/budgets', ''),
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
    })
    const answer = answers.shift() ?? {}
    return 'status' in answer && 'text' in answer
      ? new Response(String(answer.text), { status: Number(answer.status) })
      : Response.json(answer)
  })
  return sent
}

/**
 * The same by address, for a sheet that asks its check any number of times: whatever has no
 * answer here is done. `fresh` is read at the moment of each reading.
 */
export function serveAt(
  fresh: () => BudgetBoardBody,
  answers: Record<string, (body: never) => { status: number; text: string } | object>,
): Sent[] {
  const sent: Sent[] = []
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    const method = init?.method ?? 'GET'
    if (method === 'GET') return Response.json(fresh())
    const path = String(url).replace('/p/finance/api/budgets', '')
    const body = init?.body === undefined ? undefined : JSON.parse(String(init.body))
    sent.push({ method, path, body })
    const answer = answers[path]?.(body as never) ?? {}
    return 'status' in answer && 'text' in answer
      ? new Response(String(answer.text), { status: Number(answer.status) })
      : Response.json(answer)
  })
  return sent
}

/** What the browser has and jsdom does not. */
export function browserParts() {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView ??= () => {}
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.releasePointerCapture ??= () => {}
}

/** The answer of a check: the act makes no article pass and replaces nothing. */
export const GOES_ON = { passes: [], message: null, replaces: [] }
