// Specifies the «Курс против рынка» screen (spec 339 §J, EARS-564…566; issue
// #559): src/app/(platform)/p/(workspace)/finance/reports/market-rate/MarketRateReport.tsx
// and its words in market-rate-view.ts. The report itself is built for real by
// `buildMarketReport` (#559's model); the Refine table hook is mocked at its
// boundary the way finance-requests-queue-ui.spec.ts mocks it, and the List
// block and TanStack render for real.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}
Element.prototype.scrollIntoView ??= () => {}

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))

vi.mock('@refinedev/react-table', async () => {
  const { getCoreRowModel, useReactTable } = await import('@tanstack/react-table')
  return {
    useTable: <TData>(props: { columns: never[]; data?: TData[] }) => {
      const reactTable = useReactTable<TData>({
        data: props.data ?? [],
        columns: props.columns,
        getCoreRowModel: getCoreRowModel(),
      })
      return {
        reactTable,
        refineCore: {
          tableQuery: { isLoading: false, error: null, data: undefined, refetch: vi.fn() },
          currentPage: 1,
          setCurrentPage: () => {},
          pageCount: 1,
          pageSize: 10,
          setPageSize: () => {},
        },
      }
    },
  }
})

import { MarketRateReport } from '@/app/(platform)/p/(workspace)/finance/reports/market-rate/MarketRateReport'
import {
  formatOverpayment,
  leftOutNotes,
  measuredLabel,
  monthLabel,
  requestHref,
  splitMeasuredRows,
  unmeasuredReason,
} from '@/app/(platform)/p/(workspace)/finance/reports/market-rate/market-rate-view'
import { DISPLAY_CURRENCY_STORAGE_KEY } from '@/app/(platform)/p/(workspace)/finance/requests/request-queue-model'
import { measureChain, measureIntakeItem, type MarketContext } from '@/lib/finance/fx/market'
import {
  buildMarketReport,
  MARKET_REPORT_PERIODS,
  type MarketReport,
} from '@/lib/finance/fx/market-report'
import type { MarketIntakeFact } from '@/lib/finance/market-facts'

const CONTEXT: MarketContext = {
  series: [
    { currency: 'USD', rateDate: '2026-11-13', nominal: 1, valueRub: '92.0000' },
    { currency: 'EUR', rateDate: '2026-11-13', nominal: 1, valueRub: '100.0000' },
  ],
  precisions: new Map([
    ['RUB', 2],
    ['USD', 2],
    ['EUR', 2],
  ]),
}

function fact(overrides: Partial<MarketIntakeFact>): MarketIntakeFact {
  return {
    itemId: 1,
    kind: 'expense',
    status: 'posted',
    alreadyPaid: true,
    personalFunds: false,
    occurredOn: '2026-11-13',
    submittedOn: '2026-11-10',
    amount: 10_000n,
    currency: 'USD',
    paidAmount: 938_400n,
    paidCurrency: 'RUB',
    feeAmount: null,
    feeCurrency: null,
    accountName: 'Карта RUB',
    accountCurrency: 'RUB',
    operationId: 10,
    operationReversed: false,
    counterpartyName: 'Anthropic',
    memberName: 'Антон',
    ...overrides,
  }
}

function report(): MarketReport {
  const entries = [
    measureIntakeItem(fact({ itemId: 1 }), CONTEXT)!,
    measureIntakeItem(
      fact({
        itemId: 2,
        personalFunds: true,
        accountName: null,
        accountCurrency: null,
        memberName: 'Мария',
        paidAmount: 901_600n,
      }),
      CONTEXT,
    )!,
    measureChain(
      {
        operationId: 77,
        occurredOn: '2026-11-13',
        steps: [
          { fromCurrency: 'RUB', toCurrency: 'USDT' },
          { fromCurrency: 'USDT', toCurrency: 'USD' },
        ],
        moneyLegs: [
          {
            accountId: 1,
            accountName: 'Карта RUB',
            amount: -10_000_000n,
            currency: 'RUB',
            onStep: false,
          },
          {
            accountId: 2,
            accountName: 'Счёт USD',
            amount: 105_000n,
            currency: 'USD',
            onStep: false,
          },
        ],
      },
      CONTEXT,
    ),
    measureIntakeItem(
      fact({
        itemId: 4,
        status: 'submitted',
        paidAmount: null,
        paidCurrency: null,
        accountName: null,
        accountCurrency: null,
      }),
      CONTEXT,
    )!,
    measureIntakeItem(fact({ itemId: 5, occurredOn: '2026-10-01' }), CONTEXT)!,
  ]
  return buildMarketReport(entries, CONTEXT, ['RUB', 'USD', 'EUR'], {
    from: '2025-12-01',
    to: '2026-11-18',
  })
}

function renderReport(value: MarketReport = report()) {
  return render(
    React.createElement(MarketRateReport, {
      report: value,
      period: '12m',
      periods: MARKET_REPORT_PERIODS,
      precisions: { RUB: 2, USD: 2, EUR: 2 },
    }),
  )
}

/**
 * The elements reading exactly `text`. `Amount` sets the currency sign in its own
 * element, a margin apart, so a figure is matched without its spaces.
 */
function figures(root: HTMLElement, text: string): Element[] {
  const plain = (value: string | null) => (value ?? '').replace(/\s/g, '')
  return [...root.querySelectorAll('span.tabular-nums')].filter(
    (node) => plain(node.textContent) === plain(text),
  )
}

/** A KPI tile's text: label, figure, notes. */
function tile(total: HTMLElement, label: string): string {
  const found = [...total.children].find((node) => node.textContent?.startsWith(label))
  expect(found, `no tile «${label}»`).toBeDefined()
  return found!.textContent!.replace(/\s/g, '')
}

beforeEach(() => {
  window.localStorage.clear()
  router.push.mockReset()
})

afterEach(() => cleanup())

describe('the words (EARS-559/564)', () => {
  it('EARS-564: Переплата carries its sign, months read as words, counts as Russian plurals', () => {
    expect(formatOverpayment('18400', 'RUB')).toBe('+184,00\u00a0₽')
    expect(formatOverpayment('-18400', 'RUB')).toBe('−184,00\u00a0₽')
    expect(formatOverpayment('0', 'USD')).toBe('0,00\u00a0$')
    expect(monthLabel('2026-11')).toBe('Ноябрь 2026')
    expect(measuredLabel({ payments: 2, chains: 1 })).toBe('2 платежа · 1 конвертация')
    expect(measuredLabel({ payments: 5, chains: 0 })).toBe('5 платежей')
    expect(requestHref(12)).toBe('/p/finance/requests?request=12')
    expect(
      leftOutNotes(
        {
          percentTenths: null,
          wording: '—',
          measured: { payments: 0, chains: 0 },
          noRate: { payments: 1, chains: 1 },
          notPosted: 1,
        },
        2,
        'EUR',
        1,
      ),
    ).toEqual([
      'без курса: 2',
      'факт не внесён: 1',
      'без курса в EUR: 2',
      'не учтено конвертаций: 1',
    ])
  })
})

describe('the period total (EARS-564)', () => {
  it('EARS-564: shows Σ Переплата in ₽ with the weighted wording, Σ Факт, Σ Рынок, what was measured and the «без курса» / «факт не внесён» counts', () => {
    renderReport()
    const total = screen.getByRole('group', { name: 'Итого за период' })
    // Факт 9 384 + 9 016 + 100 000 = 118 400 ₽; Рынок 9 200 + 9 200 + 96 600 = 115 000 ₽.
    expect(figures(total, '+3 400,00 ₽')).toHaveLength(1)
    expect(within(total).getByText('хуже рынка на 3,0%')).toBeTruthy()
    expect(tile(total, 'Факт')).toContain('118400,00₽')
    expect(tile(total, 'Рынок')).toContain('115000,00₽')
    expect(tile(total, 'Измерено')).toContain('3операции')
    expect(total.textContent).toContain('2 платежа · 1 конвертация')
    // The counted-not-summed figures are marked in the row of tiles (pre-acceptance
    // UX pass, item 9) — not left to the fine print.
    const counters = within(total).getByRole('list', { name: 'Не учтено в сумме' })
    expect(
      within(counters)
        .getAllByRole('listitem')
        .map((node) => node.textContent),
    ).toEqual(['без курса: 1', 'факт не внесён: 1'])
    for (const item of within(counters).getAllByRole('listitem'))
      expect(item.querySelector('.text-warn')).not.toBeNull()
  })

  it('EARS-564: the period selector offers the five periods and navigates to the chosen one', () => {
    renderReport()
    fireEvent.click(screen.getByRole('combobox', { name: 'Период' }))
    for (const option of MARKET_REPORT_PERIODS)
      expect(screen.getByRole('option', { name: option.label })).toBeTruthy()
    fireEvent.click(screen.getByRole('option', { name: 'Этот квартал' }))
    expect(router.push).toHaveBeenCalledWith('/p/finance/reports/market-rate?period=quarter')
  })

  it('EARS-564: an empty period is ONE compact empty state — no dash headline, no empty tables, never a 0 that reads as a result', () => {
    renderReport(buildMarketReport([], CONTEXT, ['RUB', 'USD', 'EUR'], {}))
    expect(screen.getAllByText('За период нет валютных платежей')).toHaveLength(1)
    expect(screen.queryByRole('group', { name: 'Итого за период' })).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(/0,00/)).toBeNull()
    // The period choice stays, so the reader can pick another one.
    expect(screen.getByRole('combobox', { name: 'Период' })).toBeTruthy()
  })

  it('EARS-564: a period that only «факт не внесён» fills shows «—» in the headline and in every «Итого»', () => {
    const pending = measureIntakeItem(
      fact({
        itemId: 4,
        status: 'submitted',
        paidAmount: null,
        paidCurrency: null,
        accountName: null,
        accountCurrency: null,
      }),
      CONTEXT,
    )!
    renderReport(buildMarketReport([pending], CONTEXT, ['RUB', 'USD', 'EUR'], {}))
    expect(screen.queryByText(/0,00/)).toBe(null)
    const total = screen.getByRole('group', { name: 'Итого за период' })
    expect(tile(total, 'Факт')).toContain('Факт—')
    expect(tile(total, 'Рынок')).toContain('Рынок—')
    // Nothing measured: no table of dashes, the row is the muted «не измерено» line.
    for (const name of ['По месяцам', 'По получателям и маршрутам']) {
      const region = screen.getByRole('region', { name })
      expect(within(region).queryByRole('table')).toBeNull()
      expect(region.textContent).toContain('не измерено: факт не внесён')
    }
  })

  it('EARS-564: a negative total reads «Экономия» with the amount unsigned, the badge «лучше рынка»', () => {
    const maria = measureIntakeItem(
      fact({
        itemId: 2,
        personalFunds: true,
        accountName: null,
        accountCurrency: null,
        memberName: 'Мария',
        paidAmount: 901_600n,
      }),
      CONTEXT,
    )!
    renderReport(buildMarketReport([maria], CONTEXT, ['RUB', 'USD', 'EUR'], {}))
    const total = screen.getByRole('group', { name: 'Итого за период' })
    expect(within(total).getByText('Экономия · последние 12 месяцев')).toBeTruthy()
    expect(figures(total, '184,00 ₽')).toHaveLength(1)
    expect(within(total).getByText('лучше рынка на 2,0%')).toBeTruthy()
    expect(total.textContent).not.toContain('Переплата')
  })
})

describe('the breakdowns (EARS-565)', () => {
  it('EARS-565: the month and payee / route tables list their rows with an «Итого» footer, and the chain row is its route', () => {
    renderReport()
    const months = screen.getByRole('region', { name: 'По месяцам' })
    expect(within(months).getByRole('button', { name: 'Ноябрь 2026' })).toBeTruthy()
    expect(within(months).getByRole('button', { name: 'Октябрь 2026' })).toBeTruthy()
    expect(within(months).getByText('Итого')).toBeTruthy()
    const payees = screen.getByRole('region', { name: 'По получателям и маршрутам' })
    expect(within(payees).getByRole('button', { name: 'RUB → USDT → USD' })).toBeTruthy()
    expect(within(payees).getByRole('button', { name: 'Мария' })).toBeTruthy()
    expect(within(payees).getByText('свои средства · RUB → USD')).toBeTruthy()
  })

  it('EARS-565: opening a row lists its payments with date, document amount, Рынок, Факт and Переплата, a payment linking to its request', () => {
    renderReport()
    const months = screen.getByRole('region', { name: 'По месяцам' })
    fireEvent.click(within(months).getByRole('button', { name: 'Ноябрь 2026' }))
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByRole('heading', { name: 'Ноябрь 2026' })).toBeTruthy()
    const link = within(sheet).getByRole('link', { name: 'Заявка №1 · Anthropic' })
    expect(link.getAttribute('href')).toBe('/p/finance/requests?request=1')
    expect(within(sheet).getByText('Конвертация · RUB → USDT → USD')).toBeTruthy()
    expect(sheet.textContent).toContain('13.11.2026')
    expect(sheet.textContent).toMatch(/100\s000,00\s₽ → 1\s050,00\s\$/)
    expect(figures(sheet, '+184,00 ₽').length).toBeGreaterThan(0)
    for (const name of ['Факт', 'Рынок', 'Переплата'])
      expect(within(sheet).getByRole('columnheader', { name })).toBeTruthy()
    // The month's own sum closes the list it adds up from.
    expect(within(sheet).getByText('Итого')).toBeTruthy()
    expect(figures(sheet, '118 400,00 ₽')).toHaveLength(1)
    expect(within(sheet).getByText('факт не внесён')).toBeTruthy()
    // A conversion is in this list too, so the column is «Операция», not «Платёж».
    expect(within(sheet).getByRole('columnheader', { name: 'Операция' })).toBeTruthy()
  })

  it('gives the focus back to the row that opened the sheet', async () => {
    renderReport()
    const months = screen.getByRole('region', { name: 'По месяцам' })
    const opener = within(months).getByRole('button', { name: 'Ноябрь 2026' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // The very element: a cell remounted behind the sheet would drop the focus to the page.
    await waitFor(() => expect(document.activeElement).toBe(opener))
  })

  it('EARS-565: a row with nothing measured describes itself by its route alone — no «Переплата 0,00 ₽ · —»', () => {
    renderReport()
    const payees = screen.getByRole('region', { name: 'По получателям и маршрутам' })
    const rows = within(payees).getAllByRole('button', { name: 'Anthropic' })
    fireEvent.click(rows[rows.length - 1])
    const sheet = screen.getByRole('dialog', { description: 'счёт не указан → USD' })
    expect(sheet.textContent).not.toContain('Переплата 0,00')
    expect(sheet.textContent).not.toContain('· —')
  })
})

describe('rows with nothing measured (pre-acceptance UX pass, item 7)', () => {
  it('says why a row was not measured, in words', () => {
    const base = {
      percentTenths: null,
      wording: '—',
      measured: { payments: 0, chains: 0 },
      noRate: { payments: 0, chains: 0 },
      notPosted: 0,
    }
    expect(unmeasuredReason({ ...base, notPosted: 1 }, 0, 'RUB')).toBe('факт не внесён')
    expect(unmeasuredReason({ ...base, noRate: { payments: 1, chains: 0 } }, 0, 'RUB')).toBe(
      'нет курса ЦБ на дату',
    )
    expect(
      unmeasuredReason({ ...base, measured: { payments: 1, chains: 0 }, notPosted: 1 }, 1, 'EUR'),
    ).toBe('факт не внесён, нет курса в EUR')
  })

  it('puts the measured rows first and the rest after them, each side in the server order', () => {
    const rows = report().payees
    const { measured, unmeasured } = splitMeasuredRows(rows, 'RUB')
    expect(measured.length + unmeasured.length).toBe(rows.length)
    expect(unmeasured.map((row) => row.route)).toEqual(['счёт не указан → USD'])
    expect(measured.every((row) => row.measured.payments + row.measured.chains > 0)).toBe(true)
  })

  it('draws an unmeasured row under the table as one muted line, not a row of dashes', () => {
    renderReport()
    const months = screen.getByRole('region', { name: 'По месяцам' })
    const table = within(months).getByRole('table')
    expect(within(table).queryByRole('button', { name: 'Октябрь 2026' })).toBeNull()
    const line = within(months).getByRole('listitem')
    expect(line.textContent).toBe('Октябрь 2026 · не измерено: нет курса ЦБ на дату')
    expect(line.className).toContain('text-ink-3')
    // Still opens its sheet: the reader can see which payment it is.
    fireEvent.click(within(line).getByRole('button', { name: 'Октябрь 2026' }))
    expect(within(screen.getByRole('dialog')).getByText('без курса ЦБ на дату')).toBeTruthy()
  })
})

describe('the display currency (EARS-566)', () => {
  it('EARS-566: switching ₽ → $ re-presents every amount and leaves every percentage, and it is the requests queue’s remembered choice', () => {
    renderReport()
    const total = screen.getByRole('group', { name: 'Итого за период' })
    const wordingsBefore = screen
      .getAllByText(/рынка на|как на рынке/)
      .map((node) => node.textContent)
    fireEvent.mouseDown(screen.getByRole('tab', { name: '$' }), { button: 0 })
    fireEvent.click(screen.getByRole('tab', { name: '$' }))
    expect(window.localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY)).toBe('USD')
    // 3 400 ₽ / 92 = 36,96 $ — from 1 286,96 $ Факт less 1 250,00 $ Рынок.
    expect(figures(total, '+36,96 $')).toHaveLength(1)
    expect(tile(total, 'Факт')).toContain('1286,96$')
    expect(tile(total, 'Рынок')).toContain('1250,00$')
    expect(screen.getAllByText(/рынка на|как на рынке/).map((node) => node.textContent)).toEqual(
      wordingsBefore,
    )
    // The % is the rouble one, so in $ a sum's sign may not match it — the page says why.
    expect(within(total).getByText('% против рынка считается в рублях')).toBeTruthy()
  })

  it('EARS-566: in ₽ there is no hint about the % — the amount and the % are the same roubles', () => {
    renderReport()
    expect(screen.queryByText('% против рынка считается в рублях')).toBe(null)
  })

  it('EARS-566: a stored € choice from the requests queue opens the report in €', () => {
    window.localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, 'EUR')
    renderReport()
    expect(
      figures(screen.getByRole('group', { name: 'Итого за период' }), '+34,00 €'),
    ).toHaveLength(1)
  })
})
