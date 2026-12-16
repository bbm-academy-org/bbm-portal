/**
 * The #751 frames: «Платежи впереди» on /p/finance, read only. Prints every
 * rendered row of the panel and whether its label wraps or meets the amount,
 * at each width, the panel's narrowest one included.
 *
 * Credentials come from the environment: E2E_USERNAME / E2E_PASSWORD / E2E_IDP_HOST.
 *
 * Usage: pnpm exec tsx docs/evidence/751/capture.ts <baseURL> <outDir>
 */
import { chromium } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3001'
const outDir = process.argv[3] ?? 'docs/evidence/751'
const username = process.env.E2E_USERNAME ?? ''
const password = process.env.E2E_PASSWORD ?? ''
if (username === '' || password === '') throw new Error('set E2E_USERNAME / E2E_PASSWORD')

const FRAMES = [
  { width: 2560, height: 1440, theme: 'light', keep: true },
  { width: 2560, height: 1440, theme: 'dark', keep: true },
  { width: 390, height: 844, theme: 'light', keep: true },
  // Measured only: the panel's narrowest column beside the accounts is at `xl`.
  { width: 1280, height: 900, theme: 'light', keep: false },
  { width: 1440, height: 900, theme: 'light', keep: false },
  { width: 360, height: 800, theme: 'light', keep: false },
] as const

async function main() {
  const browser = await chromium.launch({ channel: 'chromium' })
  try {
    const context = await browser.newContext({ baseURL })
    const page = await context.newPage()
    await signInThroughZitadel(
      page,
      '/p/finance',
      { username, password },
      { idpHost: process.env.E2E_IDP_HOST },
    )
    for (const { width, height, theme, keep } of FRAMES) {
      await page.setViewportSize({ width, height })
      await page.goto('/p/finance', { waitUntil: 'networkidle' })
      // No transition: the theme switch below would otherwise be caught half way.
      await page.addStyleTag({
        content:
          'nextjs-portal { display: none } *, ::before, ::after { transition: none !important }',
      })
      await page.evaluate(
        (dark) => document.documentElement.classList.toggle('dark', dark),
        theme === 'dark',
      )
      const panel = page.getByTestId('overview-ahead')
      const rows = await panel.locator('li:visible').evaluateAll((items) =>
        items.map((item) => {
          const [text, amount] = [...item.children].map((child) => child as HTMLElement)
          const label = text!.lastElementChild as HTMLElement
          const range = document.createRange()
          range.selectNodeContents(label)
          const drawn = range.getBoundingClientRect()
          const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.bottom))).size
          return {
            request: new URL(item.querySelector('a')!.href).searchParams.get('request'),
            label: label.textContent,
            amount: amount!.textContent,
            lines,
            gap: Math.round(amount!.getBoundingClientRect().left - drawn.right),
            overflow: item.scrollWidth > item.clientWidth || item.scrollHeight > item.clientHeight,
          }
        }),
      )
      const box = await panel.boundingBox()
      const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      console.log(`${width} ${theme}: panel ${Math.round(box!.width)} px, page +${pageOverflow} px`)
      for (const row of rows) console.log(`  ${JSON.stringify(row)}`)
      const dir = keep ? outDir : '.playwright-mcp'
      await page.screenshot({ path: `${dir}/overview-${width}-${theme}.png`, fullPage: true })
      await panel.screenshot({ path: `${dir}/panel-${width}-${theme}.png` })
    }
  } finally {
    await browser.close()
  }
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
