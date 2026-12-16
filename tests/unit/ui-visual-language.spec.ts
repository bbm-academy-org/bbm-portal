// Specifies the `/p` visual language of #703 (owner's pick 2026-12-09, vendored at
// design-source/finance/visual-language/): the scoped tokens of src/ui/theme.css,
// the kit units it adds (src/ui/amount.tsx, kpi-tile.tsx, ranked-bars.tsx,
// sparkline.tsx, panel.tsx) and the finance shell that opts the finance subtree in
// (src/app/(platform)/p/(workspace)/finance/layout.tsx + FinanceNav.tsx).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { cleanup, fireEvent, render } from '@testing-library/react'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Amount } from '@/ui/amount'
import { KpiTile } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'
import { RankedBars } from '@/ui/ranked-bars'
import { Sparkline } from '@/ui/sparkline'
import { cn } from '@/ui/utils'

vi.mock('@/ui/fonts/plex', () => ({ PLEX_FONT_VARS: 'plex-latin plex-cyrillic plex-ext' }))
vi.mock('@/auth', () => ({
  auth: async () => ({ user: { email: 'member@bbm.test', roles: ['platform-user'] } }),
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/p/finance/reports/budget' }))

afterEach(cleanup)

const readRepo = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8')

describe('cn and the type scale', () => {
  it('keeps a scale size beside an ink colour, and lets it replace a stock size', () => {
    expect(cn('text-12 text-ink-3')).toBe('text-12 text-ink-3')
    expect(cn('text-sm text-muted-foreground', 'text-20 text-ink-1')).toBe('text-20 text-ink-1')
  })
})

describe('the language tokens (src/ui/theme.css)', () => {
  const code = readRepo('src/ui/theme.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const block = (selector: RegExp) => {
    const at = code.search(selector)
    expect(at, `${selector} block`).toBeGreaterThan(-1)
    return code.slice(at, code.indexOf('}', at))
  }
  const roles = (body: string) => [...body.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]).sort()

  it('declares every dark role in light too, both scoped to an opted-in subtree', () => {
    const light = block(/^\[data-bbm-language\] \{/m)
    const dark = block(/^\.dark \[data-bbm-language\],\s*\[data-bbm-language\]\.dark \{/m)
    expect(roles(light)).toEqual(expect.arrayContaining(roles(dark)))
    // 40 roles, and 17 colours of the articles of a budget with 4 steps each (EARS-1014)
    expect(roles(dark)).toHaveLength(108)
    for (const role of ['--bg-page', '--bg-panel', '--bg-raised', '--bg-hover', '--ink-1']) {
      expect(roles(light)).toContain(role)
    }
    // the owner's own system, verbatim (dark)
    expect(dark).toContain('--bg-page: #0e1115')
    expect(dark).toContain('--brand: #4d8fe8')
  })

  // WCAG 2.x AA for normal text (4.5:1), measured from the tokens themselves: the
  // filled accent (the current currency / period segment, a default button) and
  // the warning chip. PR #730 review: white on the dark #4d8fe8 was 3.28:1.
  it('keeps the text set on a filled accent and on the warn tint at AA in both themes', () => {
    const value = (body: string, role: string) => {
      const found = new RegExp(`${role}:\\s*(#[0-9a-f]{6})`).exec(body)
      expect(found, role).not.toBeNull()
      return found![1]!
    }
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi! + 0.05) / (lo! + 0.05)
    }
    const light = block(/^\[data-bbm-language\] \{/m)
    const dark = block(/^\.dark \[data-bbm-language\],\s*\[data-bbm-language\]\.dark \{/m)
    for (const [name, body] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      const onAccent = contrast(value(body, '--ink-on-accent'), value(body, '--brand'))
      expect(onAccent, `${name} ink-on-accent on brand`).toBeGreaterThanOrEqual(4.5)
      const warn = contrast(value(body, '--warn'), value(body, '--warn-bg'))
      expect(warn, `${name} warn on warn-bg`).toBeGreaterThanOrEqual(4.5)
    }
  })

  // Spec 584 EARS-747 (#704): the verdict band, the toned tiles and the chart's
  // state colours, tints mixed exactly as the kit mixes them.
  it('EARS-747: keeps every text of the verdict colours at 4.5:1 and every mark at 3:1', () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    const light = block(/^\[data-bbm-language\] \{/m)
    const dark = block(/^\.dark \[data-bbm-language\],\s*\[data-bbm-language\]\.dark \{/m)
    for (const [name, body, redTint] of [
      ['light', light, 0.14],
      ['dark', dark, 0.17],
    ] as const) {
      const v = (role: string) => {
        const found = new RegExp(`\\s${role}:\\s*(#[0-9a-f]{6})`).exec(body)
        expect(found, `${name} ${role}`).not.toBeNull()
        return rgb(found![1]!)
      }
      const panel = v('--bg-panel')
      const mix = (role: string, share: number) =>
        v(role).map((c, i) => c * share + panel[i]! * (1 - share))
      const luminance = (color: number[]) => {
        const [r, g, b] = color.map((c) => {
          const x = c / 255
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
      }
      const contrast = (a: number[], b: number[]) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
        return (hi! + 0.05) / (lo! + 0.05)
      }
      const bands = [mix('--neg', redTint), v('--warn-tint'), v('--pos-tint'), panel]
      // A result's figure stands on the panel, on the chart's area so far or on the
      // projection's, the part after today being dimmed (`WaterlineSvg`).
      const state = (tone: string, role: string) => {
        const rules = [
          ...(name === 'dark'
            ? [`\\.dark \\[data-bbm-language\\] \\[data-verdict='${tone}'\\],[^{]*\\{`]
            : []),
          `^\\[data-bbm-language\\] \\[data-verdict='${tone}'\\] \\{`,
          '^\\[data-bbm-language\\] \\[data-verdict\\] \\{',
        ]
        for (const rule of rules) {
          const selector = new RegExp(rule, 'm')
          if (!selector.test(code)) continue
          const found = new RegExp(`\\s${role}:\\s*([^;]+);`).exec(block(selector))
          if (found !== null) return found[1]!
        }
        throw new Error(`${name} ${tone} ${role}`)
      }
      const colour = (value: string) => {
        const plain = /^var\((--[a-z0-9-]+)\)$/.exec(value)
        if (plain !== null) return v(plain[1]!)
        const mixed = /^color-mix\(in srgb, var\((--[a-z0-9-]+)\) (\d+)%, var\((--[a-z0-9-]+)\)\)$/
        const [, a, share, b] = mixed.exec(value)!
        return over(v(a!), Number(share) / 100, v(b!))
      }
      const over = (top: number[], share: number, under: number[]) =>
        top.map((c, i) => c * share + under[i]! * (1 - share))
      const ahead = over(v('--ink-1'), 0.03, panel)
      const chartFigures = ['red', 'amber', 'calm'].flatMap(
        (tone): [string, number[], number[]][] => {
          const ink = colour(state(tone, '--state-ink'))
          const fill = colour(state(tone, '--state-solid'))
          const tint = (role: string, under: number[]) =>
            over(fill, Number(state(tone, role)), under)
          const rows: [string, number[], number[]][] = [
            [`${tone} figure`, ink, panel],
            [`${tone} chart figure ahead`, ink, tint('--state-ahead', ahead)],
          ]
          // Only a line that reaches the limit's end puts the figure left of today,
          // and a calm budget's never does (EARS-744, EARS-745).
          if (tone !== 'calm')
            rows.push([`${tone} chart figure so far`, ink, tint('--state-area', panel)])
          return rows
        },
      )
      const texts: [string, number[], number[]][] = [
        ...bands.flatMap((band, i): [string, number[], number[]][] => [
          [`ink-1 on band ${i}`, v('--ink-1'), band],
          [`ink-2 on band ${i}`, v('--ink-2'), band],
        ]),
        ['brand tile', v('--brand'), mix('--brand', 0.05)],
        ['income tile', v('--pos'), mix('--pos-solid', 0.09)],
        ['spent tile', v('--neg'), mix('--neg', 0.05)],
        ['cash tile', v('--cash'), mix('--cash', 0.05)],
        ['debt tile note', v('--ink-2'), mix('--warn-solid', 0.13)],
        ['calm figure', v('--pos'), panel],
        ...chartFigures,
      ]
      for (const [what, text, surface] of texts)
        expect(contrast(text, surface), `${name}: ${what}`).toBeGreaterThanOrEqual(4.5)
      const marks: [string, number[], number[]][] = [
        ['icon on red', panel, v('--neg')],
        ['icon on amber', v('--on-warn-solid'), v('--warn-solid')],
        ['icon on green', v('--on-pos-solid'), v('--pos-solid')],
        ['amber line', v('--warn-line'), panel],
        ['green line', v('--pos-solid'), panel],
      ]
      for (const [what, mark, surface] of marks)
        expect(contrast(mark, surface), `${name}: ${what}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('fixes the type scale to 11/12/13/14/16/20/26, the verdict headline to 22/28/32, the radius to 8', () => {
    const sizes = [...code.matchAll(/--text-(\d+):\s*(\d+)px/g)].map((m) => [m[1], m[2]])
    expect(sizes).toEqual(
      ['11', '12', '13', '14', '16', '20', '22', '26', '28', '32'].map((n) => [n, n]),
    )
    expect(code).toMatch(/\[data-bbm-language\] \{[^}]*--radius: 0\.5rem/)
  })

  it('sets Plex with tabular figures on the opted-in subtree, through the base layer scope', () => {
    expect(code).toMatch(
      /^\[data-bbm-language\] \{[^}]*--font-sans:\s*var\(--font-plex-latin\), var\(--font-plex-cyrillic\)/m,
    )
    // the root itself and a kit root nested in it (a portalled overlay, #728)
    expect(code).toMatch(
      /\[data-bbm-ui\]:is\(\[data-bbm-language\], \[data-bbm-language\] \*\) \{[^}]*'tnum' 1/,
    )
  })
})

describe('Amount — one money format, the currency symbol muted', () => {
  it('splits the trailing symbol off the figure and keeps the real minus', () => {
    const html = renderToStaticMarkup(h(Amount, { text: '−1 234 567 ₽', size: 'xl' }))
    expect(html).toContain('−1 234 567')
    expect(html).toMatch(/<span class="[^"]*text-ink-2[^"]*">₽<\/span>/)
    expect(html).toContain('text-26')
  })

  it('renders a withheld figure as quiet text, not as a number', () => {
    const html = renderToStaticMarkup(
      h(Amount, { text: 'не посчитано: USD', size: 'xl', withheld: true }),
    )
    expect(html).toContain('не посчитано: USD')
    expect(html).toContain('text-ink-3')
    expect(html).not.toContain('text-26')
  })

  // Spec 584 EARS-720: a withheld figure shows no number. The multi-date sentence
  // ends in «ещё 3 даты» — a digit then a word, the very shape of «1 234 ₽» — so
  // the state comes from figureText's `withheld` flag, never from the text.
  it('sets the multi-date withheld sentence as wrapping quiet text, never at a hero size', () => {
    const text = 'нет курса ЦБ на 5 марта 2026 и ещё 3 даты'
    const html = renderToStaticMarkup(h(Amount, { text, size: 'xl', withheld: true }))
    expect(html).toContain(text)
    expect(html).toContain('text-ink-3')
    expect(html).not.toContain('text-26')
    expect(html).not.toContain('whitespace-nowrap')
    expect(html).not.toContain('tabular-nums')
  })

  it('is handed figureText’s withheld flag by the budget report, never a bare formatted text', () => {
    const header = readRepo(
      'src/app/(platform)/p/(workspace)/finance/reports/budget/BudgetHeader.tsx',
    )
    expect(header).not.toMatch(/<Amount text=\{money\(/)
    expect(header).toMatch(/<Amount\s+\{\.\.\.fig\(glass\.remaining, true\)\}/)
  })

  it('takes a known figure at its size even when it carries no trailing symbol', () => {
    const html = renderToStaticMarkup(h(Amount, { text: '12', size: 'xl' }))
    expect(html).toContain('text-26')
    expect(html).toContain('>12<')
  })
})

/** The width, in px, the fitted size asks for at 26 px: 26 × the figure's em estimate. */
const estimatedWidth = (text: string) => {
  const html = renderToStaticMarkup(h(Amount, { text, size: 'xl' }))
  return 26 * Number(/--figure-em:([\d.]+)/.exec(html)?.[1])
}

describe('a headline figure fits its tile', () => {
  // Widths measured in Plex Sans at 26 px on the live pages (#730).
  it.each([
    ['7\u00a0800\u00a0₽', 80.3],
    ['988\u00a0715,50\u00a0₽', 148.2],
    ['5\u00a0000\u00a0000\u00a0₽', 131.6],
    ['2\u00a0996\u00a0515,50\u00a0₽', 169.2],
    ['36\u00a0191,51\u00a0$', 132.6],
  ])('estimates %s at no less than its drawn width, and within a pixel of it', (text, drawn) => {
    expect(estimatedWidth(text)).toBeGreaterThanOrEqual(drawn - 0.1)
    expect(estimatedWidth(text)).toBeLessThan(drawn + 1)
  })

  it('opens the tile as the room the figure is measured against, linked or not', () => {
    for (const href of [undefined, '#x']) {
      const { container } = render(
        h(KpiTile, {
          label: 'Деньги на счетах',
          value: h(Amount, { text: '99\u00a0999\u00a0999,99\u00a0₽', size: 'xl' }),
          href,
        }),
      )
      const room = container.querySelector('[data-headline]')!.parentElement!
      expect(room.className).toMatch(/(^|\s)@container(\s|$)/)
      expect(room.className).toContain('[--figure-room:100cqi]')
      expect(room.className).toContain('calc(var(--figure-room)/var(--figure-em))')
      cleanup()
    }
  })

  it('leaves the fixed sizes alone', () => {
    for (const size of ['s', 'm', 'l'] as const) {
      expect(renderToStaticMarkup(h(Amount, { text: '1 ₽', size }))).not.toContain('data-headline')
    }
  })
})

describe('KpiTile — label → value → one-fact notes → sparkline', () => {
  it('is ONE link when it has a destination, with the notes in order', () => {
    const { container } = render(
      h(KpiTile, {
        label: 'Потрачено',
        value: h(Amount, { text: '3 412 600 ₽', size: 'xl' }),
        notes: ['57% лимита', 'доход 0'],
        spark: h(Sparkline, { values: [1, 3, 2], variant: 'bars' }),
        href: '#budget-monthly',
      }),
    )
    const links = container.querySelectorAll('a')
    expect(links).toHaveLength(1)
    expect(links[0]!.getAttribute('href')).toBe('#budget-monthly')
    expect(links[0]!.textContent).toMatch(/Потрачено.*3 412 600.*57% лимита.*доход 0/)
    expect(links[0]!.querySelector('svg')).not.toBeNull()
  })

  it('is a plain panel without a destination', () => {
    const { container } = render(h(KpiTile, { label: 'Доход', value: '0 ₽' }))
    expect(container.querySelector('a')).toBeNull()
    expect(container.textContent).toContain('Доход')
  })

  it('puts the layout class on the grid item itself, link or not', () => {
    for (const href of [undefined, '#x']) {
      const { container } = render(
        h(KpiTile, { label: 'Взносы', value: '1 ₽', href, className: 'col-span-2' }),
      )
      const item = container.firstElementChild as HTMLElement
      expect(item.className).toContain('col-span-2')
      expect(item.querySelectorAll('.col-span-2')).toHaveLength(0)
      cleanup()
    }
  })
})

describe('RankedBars — name · amount · share, thin track, identity colour', () => {
  const rows = [
    {
      key: 'a',
      name: 'Команда',
      value: '1 534 000 ₽',
      share: '45',
      magnitude: 1534000,
      color: 'var(--p-1)',
    },
    {
      key: 'b',
      name: 'Реклама',
      value: '584 100 ₽',
      share: '17',
      magnitude: 584100,
      color: 'var(--p-3)',
    },
    {
      key: 'fx',
      name: 'курсовой результат',
      value: '10 000 ₽',
      share: '0,3',
      magnitude: 10000,
      minor: true,
    },
  ]

  it('draws each track relative to the largest line and names the share', () => {
    const { container } = render(h(RankedBars, { rows, label: 'Куда ушли деньги' }))
    const tracks = [...container.querySelectorAll<HTMLElement>('[data-bar-fill]')]
    expect(tracks.map((t) => t.style.width)).toEqual([
      '100%',
      `${(584100 / 1534000) * 100}%`,
      `${(10000 / 1534000) * 100}%`,
    ])
    expect(tracks[0]!.style.background).toBe('var(--p-1)')
    expect(container.textContent).toContain('45%')
    expect(container.querySelector('button')).toBeNull()
  })

  it('makes every row a button when a row opens something', () => {
    const onSelect = vi.fn()
    const { container } = render(h(RankedBars, { rows, label: 'Куда ушли деньги', onSelect }))
    const buttons = container.querySelectorAll('button')
    expect(buttons).toHaveLength(3)
    fireEvent.click(buttons[1]!)
    expect(onSelect).toHaveBeenCalledWith('b')
  })

  it('wraps a withheld value inside its row, and keeps an amount on one line', () => {
    const sentence = 'нет курса ЦБ на 15 ноября 2026 и ещё 19 дат'
    const withheld = { key: 'w', name: 'Боты', value: sentence, share: null, magnitude: 0 }
    const { getAllByRole } = render(
      h(RankedBars, { rows: [rows[0]!, { ...withheld, withheld: true }], label: 'Расходы' }),
    )
    const [amount, reason] = getAllByRole('listitem').map((item) =>
      item.querySelector<HTMLElement>('[data-bar-value]')!,
    )
    expect(amount!.className).toContain('whitespace-nowrap')
    expect(reason!.className).not.toContain('whitespace-nowrap')
    // The value's column may shrink, so the sentence cannot push past the panel.
    expect(reason!.parentElement!.className).toContain('grid-cols-2')
    expect(amount!.parentElement!.className).not.toContain('grid-cols-2')
    expect(reason!.textContent).toBe(sentence)
  })
})

describe('Panel', () => {
  it('heads with a title, a quiet sub line and actions', () => {
    const html = renderToStaticMarkup(
      h(Panel, {
        title: 'Ватерлиния',
        sub: 'накопленный результат',
        actions: 'act',
        children: 'body',
      }),
    )
    expect(html).toMatch(/<h2[^>]*>Ватерлиния<\/h2>/)
    expect(html).toContain('накопленный результат')
    expect(html).toContain('act')
    expect(html).toContain('bg-panel')
  })
})

describe('the finance shell — option A, sidebar navigation', () => {
  it('opts the subtree into the kit AND the language, with Plex, and lists the sections', async () => {
    const layout = await import('@/app/(platform)/p/(workspace)/finance/layout')
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(
      await layout.default({ children: h('div', { id: 'finance-child' }) }),
    )
    const root = host.querySelector('[data-bbm-ui][data-bbm-language]')
    expect(root).not.toBeNull()
    expect(root!.className).toContain('plex-latin')
    expect(root!.querySelector('main #finance-child')).not.toBeNull()

    const nav = root!.querySelector('nav[aria-label="Разделы"]')
    expect(nav).not.toBeNull()
    const hrefs = [...nav!.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/p/finance',
        '/p/finance/reports/budget',
        '/p/finance/requests',
        '/p/finance/reports/market-rate',
        '/p',
      ]),
    )
    expect(nav!.textContent).toContain('Финансы')
    expect(nav!.textContent).toContain('Платформа')
    const current = nav!.querySelector('[aria-current="page"]')
    expect(current?.getAttribute('href')).toBe('/p/finance/reports/budget')
  }, 60_000)

  it('pads the section-wide loading and error states off the sidebar', async () => {
    const loading = await import('@/app/(platform)/p/(workspace)/finance/loading')
    const error = await import('@/app/(platform)/p/(workspace)/finance/error')
    for (const html of [
      renderToStaticMarkup(h(loading.default)),
      renderToStaticMarkup(h(error.default, { error: new Error('x'), reset: () => {} })),
    ]) {
      const host = document.createElement('div')
      host.innerHTML = html
      const root = host.firstElementChild as HTMLElement
      // The loading state draws the page-head strip edge to edge, so each of its bands pads itself.
      const bands = /\bpx-5\b/.test(root.className) ? [root] : [...root.children]
      for (const band of bands) expect(band.className).toMatch(/\bpx-5\b/)
    }
  })
})
