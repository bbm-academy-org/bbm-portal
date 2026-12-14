/**
 * The frame of a composed finance page (#703): a full-width fluid page head and
 * body beside the sidebar, the overview's payments panel taking the accounts
 * panel's height, and money that never wraps away from its unit.
 *
 * Fix round 6 capped the content at 1536 px, centred; on the owner's 2560 px
 * screen that left wide empty bands on both sides and crammed the content into
 * the middle. Owner decision 2026-12-11: finance pages have no content
 * max-width — a wide screen is filled, and anything that gets too sparse is
 * capped inside its own panel, never at the page.
 * A KPI note once wrapped as «выплачено 4 002 250 / ₽».
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  AHEAD_BODY,
  AHEAD_LIST,
  AHEAD_PANEL,
} from '@/app/(platform)/p/(workspace)/finance/overview-layout'
import { PageBody, PageHead } from '@/app/(platform)/p/(workspace)/finance/PageHead'
import {
  formatMoney,
  MONEY_SPACE,
  monthsText,
  PER_MONTH,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/budget-view'

const classes = (s: string) => s.split(/\s+/)

describe('the page frame', () => {
  const render = () =>
    new DOMParser().parseFromString(
      renderToStaticMarkup(
        createElement(
          'div',
          null,
          createElement(PageHead, { title: 'Финансы', titleId: 't', actions: 'a' }),
          createElement(PageBody, null, 'body'),
        ),
      ),
      'text/html',
    )
  const capOrCentre = /(^|\s)(max-w-\S+|mx-auto|container)(\s|$)/

  it('fills the width beside the sidebar: no max-width, no centring in head or body', () => {
    const doc = render()
    const header = doc.querySelector('header')!
    const body = header.nextElementSibling!
    for (const el of [header, ...header.querySelectorAll('*'), body]) {
      expect(el.className).not.toMatch(capOrCentre)
    }
  })

  it('keeps the 20 px page padding on the head and the body', () => {
    const doc = render()
    const header = doc.querySelector('header')!
    expect(classes(header.className)).toEqual(
      expect.arrayContaining(['border-b', 'px-5', 'flex', 'flex-wrap']),
    )
    expect(classes(header.nextElementSibling!.className)).toEqual(
      expect.arrayContaining(['px-5', 'flex', 'flex-col']),
    )
  })
})

describe('«Платежи впереди» beside «Деньги сейчас»', () => {
  it('takes the row height from the accounts from xl, and keeps its own below', () => {
    expect(classes(AHEAD_PANEL)).toEqual(
      expect.arrayContaining(['col-span-12', 'xl:col-span-4', 'xl:[contain:size]']),
    )
    expect(AHEAD_PANEL).not.toMatch(/(^|\s)\[contain:size\]/)
  })

  it('measures its own height from xl, so the rows can drop out where there is no whole room', () => {
    expect(classes(AHEAD_BODY)).toEqual(expect.arrayContaining(['flex', 'flex-col', 'min-h-0']))
    expect(classes(AHEAD_LIST)).toEqual(
      expect.arrayContaining(['xl:flex-1', 'xl:min-h-0', 'xl:[container-type:size]']),
    )
    expect(classes(AHEAD_LIST)).not.toContain('flex-wrap')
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
