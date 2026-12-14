/** Side tags of «Расход по месяцам» (spec 584 F3, #629): mockup placement, never overlapping. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import {
  MonthlyBurnSvg,
  type AverageLevels,
  type MonthlyColumn,
} from '@/app/(platform)/p/(workspace)/finance/reports/budget/BudgetCharts'

const columns: MonthlyColumn[] = ['июн', 'июл', 'авг', 'сен'].map((label, i) => ({
  key: `2026-0${i + 6}`,
  label,
  gross: 400_000,
  net: 100_000,
  partial: false,
  provisional: false,
}))

function render(gross: number, net: number) {
  const averages: AverageLevels = {
    gross,
    net,
    grossText: `${gross} ₽`,
    netText: `${net} ₽`,
    from: 0,
    to: 3,
    caption: 'за 4 мес.: июн–сен',
  }
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(createElement(MonthlyBurnSvg, { columns, averages, width: 760 })),
    'image/svg+xml',
  )
  const textY = (content: string) =>
    Number(
      [...doc.querySelectorAll('text')].find((t) => t.textContent === content)!.getAttribute('y'),
    )
  const lineY = (selector: string) =>
    Number(doc.querySelector(`line${selector}`)!.getAttribute('y1'))
  return {
    textY,
    grossLine: lineY('[stroke="var(--chart-4)"]'),
    netLine: lineY('[data-level="net"]'),
  }
}

describe('MonthlyBurnChart average tags', () => {
  it('hangs the gross tag on its line and the net tag below its own, as the mockup does', () => {
    const { textY, grossLine, netLine } = render(400_000, 100_000)
    expect(textY('ср. валовый')).toBeCloseTo(grossLine - 2)
    expect(textY('400000 ₽')).toBeCloseTo(grossLine + 12)
    expect(textY('ср. чистый')).toBeCloseTo(netLine + 14)
    expect(textY('100000 ₽')).toBeCloseTo(netLine + 28)
  })

  it('stacks the net tag a full tag under the gross one when the averages are close', () => {
    const { textY, grossLine } = render(417_200, 408_600)
    expect(textY('ср. валовый')).toBeCloseTo(grossLine - 2)
    expect(textY('ср. чистый') - textY('ср. валовый')).toBeGreaterThanOrEqual(32)
    expect(textY('ср. чистый')).toBeGreaterThan(textY('417200 ₽') + 10)
  })
})
