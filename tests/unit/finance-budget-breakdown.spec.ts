// Specifies the drill-down table of
// src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown.tsx.
//
// #702 defect 2: the List block lays its table out fixed at each column's
// `size` (TanStack's default 150 px), and six default columns (900 px) ran out of
// the sheet and were clipped — amounts never on screen. The sizes are the
// layout, so they are pinned here against the room the sheet gives the table.
import { describe, expect, it } from 'vitest'

import { operationColumns } from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown'

/** `sm:max-w-2xl` (672) less the sheet's px-4, the block's border and a classic scrollbar. */
const DESKTOP_TABLE = 672 - 32 - 2 - 17
/** A 390-px phone, the sheet full width, less the same. */
const PHONE_TABLE = 390 - 32 - 2 - 17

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
