/**
 * The budget glass and the «Динамика» grid at every width (#703, fix rounds 4–6).
 *
 * Round 4 stretched the glass to whatever its card was; at a 2560 px viewport
 * the 4-of-12 card was ~770 × 500 px with the figure floating mid-height on the
 * left and ~60 % of the card empty (the owner's rejection). The rules pinned
 * here: the «Динамика» side track is capped, so the glass card is never wider
 * than 26rem; the headline opens the card at its top-left; the vessel keeps a
 * beaker's proportion; the legend's plan / fact / rest sit at the vessel's own
 * levels with a leader tick each; and the charts take the width the side track
 * gives up, drawn at their card's own size so a label is 11 px at every width
 * (round 6).
 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import {
  BudgetGlass,
  glassZones,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetGlass'
import {
  barWidth,
  CHART_MIN_HEIGHT,
  labelStep,
  MonthlyBurnChart,
  MonthlyBurnSvg,
  WaterlineSvg,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'
import {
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

const months = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    key: `2026-${String(i + 1).padStart(2, '0')}`,
    label: `м${i + 1}`,
    gross: 100 * (i + 1),
    net: 50 * (i + 1),
    partial: i === n - 1,
    provisional: false,
  }))

function svgDoc(html: string) {
  return new DOMParser().parseFromString(html, 'image/svg+xml')
}

describe('charts drawn at the size of their card (fix round 6)', () => {
  it('lays the geometry out one viewBox unit per pixel, at any card size', () => {
    for (const [width, height] of [
      [318, 270],
      [596, 270],
      [1108, 412],
    ] as const) {
      for (const html of [
        renderToStaticMarkup(
          createElement(MonthlyBurnSvg, { columns: months(12), averages: null, width, height }),
        ),
        renderToStaticMarkup(
          createElement(WaterlineSvg, {
            points: months(12).map((m) => ({ ...m, contributed: m.gross })),
            limit: 1000,
            labels: { net: '1', contributed: '2', limit: '3' },
            width,
            height,
          }),
        ),
      ]) {
        const svg = svgDoc(html).documentElement
        expect(svg.getAttribute('viewBox')).toBe(`0 0 ${width} ${height}`)
        expect(svg.getAttribute('width')).toBe(String(width))
        expect(svg.getAttribute('height')).toBe(String(height))
      }
    }
  })

  it('sets every chart text at 11 px or more', () => {
    const html = renderToStaticMarkup(
      createElement(MonthlyBurnSvg, {
        columns: months(6),
        averages: {
          gross: 300,
          net: 150,
          grossText: '300 ₽',
          netText: '150 ₽',
          from: 0,
          to: 4,
          caption: 'за 5 мес.: янв–май',
        },
        width: 760,
      }),
    )
    const texts = [...svgDoc(html).querySelectorAll('text')]
    expect(texts.length).toBeGreaterThan(0)
    for (const text of texts) expect(text.getAttribute('class')).toMatch(/(^|\s)text-1[12](\s|$)/)
    expect(html).not.toMatch(/text-\[(\d|10)px\]/)
  })

  it('thins the month labels to the room a band has, always naming the latest month', () => {
    expect(labelStep(100)).toBe(1)
    expect(labelStep(34)).toBe(1)
    expect(labelStep(13)).toBe(3)
    // a phone card: 318 px less the 64 + 96 px axes = 158 px for twelve months
    const doc = svgDoc(
      renderToStaticMarkup(
        createElement(MonthlyBurnSvg, { columns: months(12), averages: null, width: 318 }),
      ),
    )
    const labels = [...doc.querySelectorAll('g[data-month] text')].map((t) => t.textContent)
    // the partial last month keeps its «неполный» under its own name
    expect(labels).toEqual(['м3', 'м6', 'м9', 'м12', 'неполный'])
    // a partial month thinned out of the axis writes no orphan «неполный»
    const first = months(12).map((m, i) => ({ ...m, partial: i === 1 }))
    const thinned = svgDoc(
      renderToStaticMarkup(
        createElement(MonthlyBurnSvg, { columns: first, averages: null, width: 318 }),
      ),
    )
    expect(thinned.querySelector('g[data-month="2026-02"] text')).toBeNull()
  })

  it('keeps a bar a third of the band at most, a fifth of it from 12 to 48 px', () => {
    expect(barWidth(13)).toBeCloseTo(13 / 3)
    expect(barWidth(50)).toBe(12)
    expect(barWidth(110)).toBe(22)
    // full-width page (#703 round 7): eight months across a 2560 px screen's
    // chart (~206 px bands) keep the pair at ~40 % of its band, not 28 px slivers
    expect(barWidth(206)).toBeCloseTo(41.2)
    expect(barWidth(400)).toBe(48)
  })

  it('renders on the server into a box of at least the minimum height, hidden until measured', () => {
    const html = renderToStaticMarkup(
      createElement(MonthlyBurnChart, { columns: months(3), averages: null }),
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const box = doc.querySelector('[data-testid="budget-monthly"]') as HTMLElement
    expect(box.style.minHeight).toBe(`${CHART_MIN_HEIGHT}px`)
    expect(box.className).toMatch(/(^|\s)flex-1(\s|$)/)
    const svg = box.querySelector('svg')!
    expect(svg.getAttribute('class')).toContain('absolute inset-0')
    expect((svg as unknown as HTMLElement).style.visibility).toBe('hidden')
  })

  it('redraws at the measured size of its box once mounted', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const observers: ResizeObserverCallback[] = []
    const original = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(callback)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
    const rect = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ width: 596.4, height: 318 } as DOMRect)
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () =>
        root.render(createElement(MonthlyBurnChart, { columns: months(3), averages: null })),
      )
      const svg = host.querySelector('svg')!
      expect(svg.getAttribute('viewBox')).toBe('0 0 596 318')
      expect(svg.style.visibility).toBe('')
      await act(async () =>
        observers[0]!(
          [{ contentRect: { width: 1108, height: 412 } } as ResizeObserverEntry],
          {} as ResizeObserver,
        ),
      )
      expect(host.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 1108 412')
    } finally {
      await act(async () => root.unmount())
      host.remove()
      rect.mockRestore()
      globalThis.ResizeObserver = original
    }
  })
})
