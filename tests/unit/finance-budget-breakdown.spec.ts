// Specifies the drill-down table of
// src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown.tsx.
//
// #702 defect 2: the List block lays its table out fixed at each column's
// `size` (TanStack's default 150 px), and six default columns (900 px) ran out of
// the sheet and were clipped — amounts never on screen. The sizes are the
// layout, so they are pinned here against the room the sheet gives the table.
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'

import {
  BudgetBreakdown,
  operationColumns,
  type BreakdownLineView,
  type BreakdownRowView,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetBreakdown'

// The list needs Refine's context, not a router.
vi.mock('@refinedev/nextjs-router', () => ({ default: {} }))

/** The 45rem records sheet less its px-5 and a classic scrollbar. */
const DESKTOP_TABLE = 720 - 40 - 17
/** The narrowest phone (320 px), the sheet full width, less the same. */
const PHONE_TABLE = 320 - 40 - 17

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

  it('drop the own-amount column when every operation is in the reporting currency', () => {
    expect(operationColumns(false, false, { own: false }).map((column) => column.id)).toEqual([
      'date',
      'purpose',
      'value',
    ])
  })

  it('close the amount column with the total the rows add up to, and only when given one', () => {
    for (const narrow of [false, true]) {
      const columns = operationColumns(false, narrow, { total: '4 010 050,50 ₽' })
      const footer = columns.at(-1)!.footer as () => ReactNode
      expect(renderToStaticMarkup(footer())).toContain('4 010 050,50 ₽')
      expect((columns[0]!.footer as () => ReactNode)()).toBe('Итого')
      expect(operationColumns(false, narrow).every((column) => !column.footer)).toBe(true)
    }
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

  it('on a phone every row carries its own amount too, once any operation is in another currency', () => {
    const rouble = { ...ROW, own: '1\u00a0000,00\u00a0₽', value: '1\u00a0000,00\u00a0₽' }
    const printed = (own: boolean) => {
      const column = operationColumns(false, true, { own }).find((c) => c.id === 'value')
      const cell = column!.cell as (context: { row: { original: BreakdownRowView } }) => ReactNode
      return (
        renderToStaticMarkup(cell({ row: { original: rouble } })).split(rouble.value).length - 1
      )
    }
    expect(printed(true)).toBe(2)
    expect(printed(false)).toBe(1)
  })
})

describe('a withheld line of «Куда ушли деньги» (EARS-720)', () => {
  it('hands the list its reason as a wrapping sentence, not as an amount on one line', () => {
    const line = (key: string, value: string, amount: number | null): BreakdownLineView => ({
      key,
      name: key,
      value,
      total: value,
      amount,
      share: amount === null ? null : '100',
      provisional: false,
      exchange: false,
      slot: null,
      rows: [],
    })
    const reason = 'нет курса ЦБ на 15 ноября 2026 и ещё 19 дат'
    const grouping = {
      lines: [line('Команда', '1 000 $', 1000), line('Боты', reason, null)],
      total: reason,
      addsUp: false,
    }
    const markup = renderToStaticMarkup(
      createElement(BudgetBreakdown, {
        groupings: { project: grouping, category: grouping, counterparty: grouping },
        periodCaption: '',
      }),
    )
    const classOf = (text: string) =>
      new RegExp(`<span data-bar-value="[^"]*" class="([^"]*)">${text.replace('$', '\\$')}`).exec(
        markup,
      )?.[1]
    expect(classOf('1 000 $')).toContain('whitespace-nowrap')
    expect(classOf(reason)).toBeDefined()
    expect(classOf(reason)).not.toContain('whitespace-nowrap')
  })
})
