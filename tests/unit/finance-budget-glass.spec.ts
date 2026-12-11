/**
 * The budget glass and the «Динамика» grid at every width (#703, fix rounds 4–5).
 *
 * Round 4 stretched the glass to whatever its card was; at a 2560 px viewport
 * the 4-of-12 card was ~770 × 500 px with the figure floating mid-height on the
 * left and ~60 % of the card empty (the owner's rejection). The rules pinned
 * here: the «Динамика» side track is capped, so the glass card is never wider
 * than 26rem; the headline opens the card at its top-left; the vessel keeps a
 * beaker's proportion; the legend's plan / fact / rest sit at the vessel's own
 * levels with a leader tick each; and the charts take the width the side track
 * gives up, with a geometry tier that keeps their labels legible.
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
  DYNAMICS_GRID,
  DYNAMICS_SLOTS,
  SIDE_TRACK,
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

describe('BudgetGlass composition', () => {
  it('opens the card with the headline at its top-left, the instrument under it', () => {
    const doc = render(19.8)
    const grid = doc.querySelector('[data-testid="budget-glass-headline"]')!.parentElement!
    const children = [...grid.children].map((c) => c.getAttribute('data-testid'))
    expect(children).toEqual(['budget-glass-headline', 'budget-glass-instrument'])
    expect(grid.className).toMatch(/(^|\s)grid-rows-\[auto_minmax\(220px,1fr\)\]/)
    // never centred on the vessel's height — the round-4 «floating figure»
    expect(grid.innerHTML).not.toMatch(/self-center|items-center|justify-center/)
  })

  it('puts the instrument beside the headline only in a card at least 28rem wide, keyed to the card', () => {
    const doc = render(19.8)
    const root = doc.querySelector('[data-testid="budget-glass"]')!
    expect(root.className).toContain('@container')
    const grid = doc.querySelector('[data-testid="budget-glass-headline"]')!.parentElement!
    expect(grid.className).toContain('@md:grid-cols-[auto_minmax(0,1fr)]')
    expect(grid.className).not.toMatch(/(^|\s)(sm|md|lg|xl|2xl):/)
  })

  it('gives the vessel a beaker proportion: a third of the card, 88–128 px, the row height with a 220 px floor', () => {
    const doc = render(19.8)
    const meter = doc.querySelector('[role="meter"]')!
    expect(meter.className).not.toMatch(/(^|\s)(h|w)-\[/)
    const instrument = doc.querySelector('[data-testid="budget-glass-instrument"]')!
    expect(meter.parentElement).toBe(instrument)
    expect(instrument.className).toContain('grid-cols-[clamp(88px,32cqw,128px)_minmax(0,1fr)]')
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

  it('centres each group first line on its level and runs a leader tick from it to the vessel', () => {
    const doc = render(19.8)
    const groups = [...doc.querySelectorAll('[data-testid="budget-glass-legend"] > div')]
    for (const group of groups) {
      expect(group.className).toMatch(/(^|\s)basis-0(\s|$)/)
      const lifted = group.firstElementChild!
      expect(lifted.className).toContain('-translate-y-[0.5lh]')
      const tick = lifted.querySelector('[data-testid="budget-glass-tick"]')!
      expect(tick.getAttribute('aria-hidden')).not.toBeNull()
      // half a line down inside the lifted box = the group's own top = the level
      expect(tick.className).toContain('top-[0.5lh]')
      expect(tick.className).toMatch(/(^|\s)-left-5(\s|$)/)
    }
    const tickOf = (i: number) => groups[i]!.querySelector('[data-testid="budget-glass-tick"]')!
    expect(tickOf(0).className).toContain('border-dashed') // the rim is dashed
    expect(tickOf(2).className).toContain('border-series-1') // the fill line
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
/** Lay the four slots into rows of `columns` tracks in visual order. */
function rows(tier: 'lg' | 'xl', columns: number): string[][] {
  const slots = Object.entries(DYNAMICS_SLOTS)
    .map(([name, classes], dom) => ({ name, dom, o: order(classes, tier), s: span(classes, tier) }))
    .sort((a, b) => a.o - b.o || a.dom - b.dom)
  const out: string[][] = []
  let used = columns
  for (const slot of slots) {
    if (used + slot.s > columns) {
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

  it('at lg pairs the glass with «Куда ушли деньги» under the two full-row charts', () => {
    expect(DYNAMICS_GRID).toMatch(/(^|\s)grid-cols-12(\s|$)/)
    expect(rows('lg', 12)).toEqual([['monthly'], ['waterline'], ['glass', 'breakdown']])
    expect(span(DYNAMICS_SLOTS.glass, 'lg')).toBeLessThanOrEqual(6)
  })

  it('from xl gives the charts a 1fr track beside a side track capped at 26rem', () => {
    expect(SIDE_TRACK).toBe('clamp(22rem,30%,26rem)')
    expect(DYNAMICS_GRID).toContain(`xl:grid-cols-[minmax(0,1fr)_${SIDE_TRACK}]`)
    expect(rows('xl', 2)).toEqual([
      ['monthly', 'glass'],
      ['waterline', 'breakdown'],
    ])
  })
})

const SCREENS = ['base', 'sm', 'md', 'lg', 'xl', '2xl', 'min-[137.5rem]'] as const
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
    // [tier, narrowest and widest chart card body in px] — sidebar 216 px from md, page padding
    // 20 px a side, panel padding 16 px a side; from xl the chart is the grid less the side track
    // (clamp(352, 30 %, 416) px) and a 12 px gap; the widest tier is checked up to a 2880 px viewport
    const ranges: [(typeof SCREENS)[number], number, number][] = [
      ['base', 290, 567],
      ['sm', 568, 695],
      ['md', 480, 735],
      ['lg', 736, 991],
      ['xl', 628, 851],
      ['2xl', 852, 1483],
      ['min-[137.5rem]', 1484, 2164],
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
