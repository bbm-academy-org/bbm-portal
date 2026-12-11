/**
 * The frame of a composed finance page (#703, fix round 6): one capped content
 * column for the head and the body, the overview's payments panel taking the
 * accounts panel's height, and money that never wraps away from its unit.
 *
 * At a 2560 px viewport (the owner's 1920 px screen at 75 % zoom) the uncapped
 * page stretched the overview's tables to ~1500 px and its KPI tiles to 560 px;
 * a KPI note wrapped as «выплачено 4 002 250 / ₽».
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  AHEAD_BODY,
  AHEAD_LIST,
  AHEAD_PANEL,
} from '@/app/(platform)/p/(workspace)/finance/overview-layout'
import { CONTENT_COLUMN, PageBody, PageHead } from '@/app/(platform)/p/(workspace)/finance/PageHead'
import {
  formatMoney,
  MONEY_SPACE,
  monthsText,
  PER_MONTH,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'

const classes = (s: string) => s.split(/\s+/)

describe('the content column', () => {
  it('caps the content at 1536 px inside the 20 px page padding, centred', () => {
    expect(classes(CONTENT_COLUMN)).toEqual(
      expect.arrayContaining(['mx-auto', 'w-full', 'max-w-[calc(96rem+2.5rem)]', 'px-5']),
    )
  })

  it('is the column of both the page head and the page body', () => {
    const doc = new DOMParser().parseFromString(
      renderToStaticMarkup(
        createElement(
          'div',
          null,
          createElement(PageHead, { title: 'Финансы', titleId: 't' }),
          createElement(PageBody, null, 'body'),
        ),
      ),
      'text/html',
    )
    const header = doc.querySelector('header')!
    // the strip and its rule span the width; its content keeps the column
    expect(header.className).toContain('border-b')
    expect(header.className).not.toContain('max-w-')
    expect(header.firstElementChild!.className).toContain(CONTENT_COLUMN)
    expect(header.nextElementSibling!.className).toContain(CONTENT_COLUMN)
  })
})

describe('«Платежи впереди» beside «Деньги сейчас»', () => {
  it('takes the row height from the accounts from xl, and keeps its own below', () => {
    expect(classes(AHEAD_PANEL)).toEqual(
      expect.arrayContaining(['col-span-12', 'xl:col-span-4', 'xl:[contain:size]']),
    )
    expect(AHEAD_PANEL).not.toMatch(/(^|\s)\[contain:size\]/)
  })

  it('shows only whole payments: the overflow wraps into a clipped column', () => {
    expect(classes(AHEAD_BODY)).toEqual(expect.arrayContaining(['flex', 'flex-col', 'min-h-0']))
    expect(classes(AHEAD_LIST)).toEqual(
      expect.arrayContaining(['flex', 'flex-col', 'flex-wrap', 'overflow-hidden', 'flex-1']),
    )
  })
})

describe('money keeps to its unit', () => {
  it('writes a figure with no-break spaces between its groups and before its sign', () => {
    expect(MONEY_SPACE).toBe(' ')
    expect(formatMoney(400225000n, 'RUB', 2)).toBe('4 002 250 ₽')
    expect(formatMoney(-123456789n, 'RUB', 2, { cents: true })).toBe('−1 234 567,89 ₽')
    expect(formatMoney(500n, 'THB', 2)).toBe('5 THB')
    expect(`выплачено ${formatMoney(400225000n, 'RUB', 2)}`).not.toMatch(/\d ₽|\d \d/)
  })

  it('glues a month count and «в мес.» the same way', () => {
    expect(monthsText(3)).toBe('3 мес.')
    expect(PER_MONTH).toBe(' в мес.')
  })
})
