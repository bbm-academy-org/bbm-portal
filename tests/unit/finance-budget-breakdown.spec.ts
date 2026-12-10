// Specifies the drill-down table of
// src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown.tsx.
//
// #702 defect 2: the List block lays its table out fixed at each column's
// `size` (TanStack's default 150 px), and six default columns (900 px) ran out of
// the sheet and were clipped — amounts never on screen. The sizes are the
// layout, so they are pinned here against the room the sheet gives the table.
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  operationColumns,
  type BreakdownRowView,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown'

/** `sm:max-w-2xl` (672) less the sheet's px-4, the block's border and a classic scrollbar. */
const DESKTOP_TABLE = 672 - 32 - 2 - 17
/** The narrowest phone (320 px), the sheet full width, less the same. */
const PHONE_TABLE = 320 - 32 - 2 - 17

const width = (exchange: boolean, narrow: boolean) =>
  operationColumns(exchange, narrow).reduce((sum, column) => {
    expect(column.size, `column ${column.id} has no size`).toBeTypeOf('number')
    return sum + (column.size ?? 0)
  }, 0)

describe('budget drill-down columns', () => {
  it('fit the sheet on a desktop and on a phone', () => {
    for (const exchange of [false, true]) {
      expect(width(exchange, false)).toBeLessThanOrEqual(DESKTOP_TABLE)
      expect(width(exchange, true)).toBeLessThanOrEqual(PHONE_TABLE)
    }
  })

  it('end with the amount in the budget currency, the own amount before it on a desktop', () => {
    expect(operationColumns(false, false).map((column) => column.id)).toEqual([
      'date',
      'purpose',
      'own',
      'value',
    ])
    expect(operationColumns(true, false).map((column) => column.id)).toEqual([
      'date',
      'purpose',
      'value',
    ])
    expect(operationColumns(false, true).map((column) => column.id)).toEqual(['purpose', 'value'])
  })
})

const ROW: BreakdownRowView = {
  key: '1',
  date: '01.02.2026',
  purpose: 'Сервис',
  project: 'P',
  counterparty: 'Vendor',
  own: '−12\u00a0345\u00a0678,90\u00a0$ + 1\u00a0000,00\u00a0₽',
  value: '−987\u00a0654\u00a0321,00\u00a0₽',
  provisional: false,
  href: null,
}

function cellMarkup(exchange: boolean, narrow: boolean, id: string): string {
  const column = operationColumns(exchange, narrow).find((c) => c.id === id)
  expect(column, `no column ${id}`).toBeDefined()
  const cell = column!.cell as (context: { row: { original: BreakdownRowView } }) => ReactNode
  return renderToStaticMarkup(cell({ row: { original: ROW } }))
}

describe('budget drill-down amounts', () => {
  it('never hide digits behind an ellipsis — a long amount wraps instead', () => {
    for (const [exchange, narrow, id] of [
      [false, false, 'own'],
      [false, false, 'value'],
      [true, false, 'value'],
      [false, true, 'value'],
    ] as const) {
      const markup = cellMarkup(exchange, narrow, id)
      expect(markup, `${id} (exchange ${exchange}, narrow ${narrow})`).not.toContain('truncate')
      expect(markup).toContain('break-words')
    }
    expect(cellMarkup(false, true, 'value')).toContain(ROW.own)
  })
})
