/**
 * The budget glass and the «Динамика» grid at every width (#703, fix round 4).
 *
 * The owner's defect: at intermediate widths the «Остаток лимита» card was
 * either a full-width row or stretched to the monthly chart's height, while the
 * vessel stayed a fixed 88 × 220 px in its top-left corner — most of the card
 * empty. The rules pinned here: the vessel fills its card's height (220 px is a
 * floor, not the size), the legend's plan / fact / rest sit at the vessel's own
 * levels, the card switches to a three-column composition while it is a full
 * row, and from `lg` up the glass never spans the row alone.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  BudgetGlass,
  glassZones,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetGlass'
import { MonthlyBurnChart } from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'
import {
  CHART_GEOMETRIES,
  DYNAMICS_SLOTS,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/dynamics-layout'

function render(remainPct: number | null, over = false) {
  const html = renderToStaticMarkup(
    createElement(BudgetGlass, {
      headline: createElement('span', null, 'headline'),
      remainPct,
      over,
      meterValueText: 'план 5, факт 4',
      plan: createElement('span', null, 'P'),
      fact: createElement('span', null, 'F'),
      rest: createElement('span', null, 'R'),
    }),
  )
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('BudgetGlass sizing', () => {
  it('lets the vessel fill its card: no fixed height, a 220 px floor on the row', () => {
    const doc = render(19.8)
    const meter = doc.querySelector('[role="meter"]')!
    expect(meter.className).not.toMatch(/(^|\s)h-\[/)
    const grid = meter.parentElement!
    expect(grid.className).toContain('flex-1')
    expect(grid.className).toMatch(/minmax\(220px,1fr\)/)
    const legend = doc.querySelector('[data-testid="budget-glass-legend"]')!
    expect(legend.className).not.toMatch(/(^|\s)h-\[/)
  })

  it('composes headline | vessel | legend in three columns once the card itself is wide', () => {
    const doc = render(19.8)
    const root = doc.querySelector('[data-testid="budget-glass"]')!
    expect(root.className).toContain('@container')
    const grid = doc.querySelector('[role="meter"]')!.parentElement!
    expect(grid.className).toContain('@md:grid-cols-[minmax(0,1fr)_88px_minmax(0,1fr)]')
    // keyed to the card's width, not the viewport: a 4-column card at 1920 px is as wide as a full row at 768 px
    expect(grid.className).not.toMatch(/(max-)?(sm|md|lg|xl):@md:/)
  })

  it('fills the vessel to the remaining share and flags an overflow', () => {
    const doc = render(19.8)
    const fill = doc.querySelector(
      '[role="meter"] [data-testid="budget-glass-fill"]',
    ) as HTMLElement
    expect(fill.style.height).toBe('19.8%')
    expect(render(0, true).querySelector('[role="meter"]')!.textContent).toContain('перерасход')
  })
})

describe('BudgetGlass legend levels', () => {
  it('splits the legend at the fill line: plan and fact share the spent part, rest starts at the fill', () => {
    expect(glassZones(19.8)).toEqual({ plan: 40.1, fact: 40.1, rest: 19.8 })
    expect(glassZones(0)).toEqual({ plan: 50, fact: 50, rest: 0 })
    expect(glassZones(120)).toEqual({ plan: 0, fact: 0, rest: 100 })
    expect(glassZones(null)).toEqual({ plan: 1, fact: 1, rest: 1 })
  })

  it('renders the three legend groups in plan → fact → rest order with those grow factors', () => {
    const doc = render(19.8)
    const groups = [...doc.querySelectorAll('[data-testid="budget-glass-legend"] > div')]
    expect(groups.map((g) => g.textContent)).toEqual(['P', 'F', 'R'])
    expect(groups.map((g) => (g as HTMLElement).style.flexGrow)).toEqual(['40.1', '40.1', '19.8'])
  })
})

type Tier = 'base' | 'lg' | 'xl'
function span(classes: string, tier: Tier): number {
  const order: Tier[] = ['base', 'lg', 'xl']
  let value = 12
  for (const t of order.slice(0, order.indexOf(tier) + 1)) {
    const prefix = t === 'base' ? '' : `${t}:`
    const m = classes
      .split(/\s+/)
      .find((c) => c.startsWith(`${prefix}col-span-`) && !c.slice(prefix.length).includes(':'))
    if (m) value = Number(m.slice(`${prefix}col-span-`.length))
  }
  return value
}
function order(classes: string, tier: 'lg' | 'xl'): number {
  const lg = classes.split(/\s+/).find((c) => c.startsWith('lg:order-'))
  const xl = classes.split(/\s+/).find((c) => c.startsWith('xl:order-'))
  const pick = tier === 'xl' ? (xl ?? lg) : lg
  if (!pick || pick.endsWith('order-none')) return 0
  return Number(pick.split('order-')[1])
}
/** Lay the four slots into 12-column rows in visual order. */
function rows(tier: 'lg' | 'xl'): string[][] {
  const slots = Object.entries(DYNAMICS_SLOTS)
    .map(([name, classes], dom) => ({ name, dom, o: order(classes, tier), s: span(classes, tier) }))
    .sort((a, b) => a.o - b.o || a.dom - b.dom)
  const out: string[][] = []
  let used = 12
  for (const slot of slots) {
    if (used + slot.s > 12) {
      out.push([])
      used = 0
    }
    out.at(-1)!.push(slot.name)
    used += slot.s
  }
  return out
}

describe('«Динамика» grid', () => {
  it('stacks every panel below lg', () => {
    for (const classes of Object.values(DYNAMICS_SLOTS)) expect(span(classes, 'base')).toBe(12)
  })

  it('from lg up never leaves the glass alone on a row', () => {
    expect(rows('lg')).toEqual([['monthly'], ['waterline'], ['glass', 'breakdown']])
    expect(span(DYNAMICS_SLOTS.glass, 'lg')).toBeLessThanOrEqual(6)
    expect(rows('xl')).toEqual([
      ['monthly', 'glass'],
      ['waterline', 'breakdown'],
    ])
  })
})

const SCREENS = ['base', 'sm', 'md', 'lg', 'xl', '2xl'] as const
/** Whether a `hidden x:block y:hidden` class list is displayed at a screen tier. */
function shownAt(classes: string, tier: (typeof SCREENS)[number]): boolean {
  let shown = true
  for (const t of SCREENS.slice(0, SCREENS.indexOf(tier) + 1)) {
    const prefix = t === 'base' ? '' : `${t}:`
    for (const c of classes.split(/\s+/)) {
      if (c === `${prefix}hidden`) shown = false
      if (c === `${prefix}block`) shown = true
    }
  }
  return shown
}

describe('chart geometries', () => {
  it('shows exactly one geometry at every screen tier', () => {
    for (const tier of SCREENS) {
      expect(CHART_GEOMETRIES.filter((g) => shownAt(g.className, tier))).toHaveLength(1)
    }
  })

  it('keeps the labels between ~0.8x and ~1.6x of their size in every card width the tier allows', () => {
    // [tier, narrowest and widest chart card body in px] — sidebar 216 px from md, page padding 20 px a side, panel padding 16 px a side
    const ranges: [(typeof SCREENS)[number], number, number][] = [
      ['base', 290, 567],
      ['sm', 568, 695],
      ['md', 480, 735],
      ['lg', 736, 991],
      ['xl', 647, 817],
      ['2xl', 817, 1073],
    ]
    for (const [tier, min, max] of ranges) {
      const { width } = CHART_GEOMETRIES.find((g) => shownAt(g.className, tier))!
      expect(min / width, `${tier} min`).toBeGreaterThanOrEqual(0.8)
      expect(max / width, `${tier} max`).toBeLessThanOrEqual(1.6)
    }
  })

  it('gives each geometry its own hatch pattern id, so a hidden copy never owns the pattern', () => {
    const ids = CHART_GEOMETRIES.map(({ width }) => {
      const html = renderToStaticMarkup(
        createElement(MonthlyBurnChart, {
          columns: [{ key: 'm', label: 'м', gross: 1, net: 1, partial: true, provisional: false }],
          averages: null,
          width,
        }),
      )
      const doc = new DOMParser().parseFromString(html, 'image/svg+xml')
      const id = doc.querySelector('pattern')!.getAttribute('id')!
      expect(html).toContain(`url(#${id})`)
      return id
    })
    expect(new Set(ids).size).toBe(CHART_GEOMETRIES.length)
  })
})
