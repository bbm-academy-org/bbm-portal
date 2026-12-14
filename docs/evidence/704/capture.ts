/**
 * The #704 acceptance capture: signs in as the stand's plain member, checks that
 * nothing on «Бюджет BBM» runs off the page at any width, and writes the frames.
 *
 * Credentials come from the environment (`E2E_MEMBER_USERNAME`,
 * `E2E_MEMBER_PASSWORD`, `E2E_IDP_HOST`) and are never written here.
 *
 * Usage: pnpm exec tsx docs/evidence/704/capture.ts <baseURL> <outDir>
 */
import { mkdirSync } from 'node:fs'

import { chromium } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? 'docs/evidence/704'
mkdirSync(outDir, { recursive: true })

const ROUTE = '/p/finance/reports/budget'
const WIDTHS = [390, 768, 1280, 1440, 1920, 2560]
const CAPTURED = new Set([390, 1440, 2560])
const heightOf = (width: number) => (width === 390 ? 844 : width === 2560 ? 1440 : 900)

async function main() {
  const browser = await chromium.launch()
  const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await signInThroughZitadel(
    page,
    ROUTE,
    {
      username: process.env.E2E_MEMBER_USERNAME ?? '',
      password: process.env.E2E_MEMBER_PASSWORD ?? '',
    },
    { idpHost: process.env.E2E_IDP_HOST },
  )
  await page.getByTestId('budget-runway').waitFor({ timeout: 90_000 })
  for (const id of ['budget-money', 'budget-net-result', 'budget-runway', 'budget-equation'])
    console.log(id, (await page.getByTestId(id).innerText()).replace(/\s+/g, ' '))

  // The dev server's own badge is not part of the page.
  const hideBadge = () => page.addStyleTag({ content: 'nextjs-portal { display: none }' })
  let overflowing = 0
  for (const query of ['', '?currency=USD']) {
    await page.goto(`${ROUTE}${query}`)
    await hideBadge()
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: heightOf(width) })
      await page.getByTestId('budget-waterline').locator('svg:visible').waitFor()
      const bad = await page.evaluate(() => {
        const out: string[] = []
        const root = document.documentElement
        if (root.scrollWidth > root.clientWidth) out.push(`page ${root.scrollWidth}`)
        // Every text of the header and the charts stays inside its own card.
        for (const card of document.querySelectorAll(
          '[data-testid="budget-money"] > *, main section section',
        )) {
          const edge = card.getBoundingClientRect().right + 0.5
          for (const node of card.querySelectorAll('span, dd, dt, p, text')) {
            const box = node.getBoundingClientRect()
            if (box.width > 0 && box.right > edge) out.push(node.textContent?.slice(0, 40) ?? '')
          }
        }
        return out
      })
      overflowing += bad.length
      console.log(`${query || 'RUB'} ${width}: ${bad.length === 0 ? 'fits' : bad.join(' | ')}`)
      if (query !== '' || !CAPTURED.has(width)) continue
      for (const theme of ['light', 'dark']) {
        await page.evaluate(
          (dark) => document.documentElement.classList.toggle('dark', dark),
          theme === 'dark',
        )
        await page.waitForTimeout(300)
        await page.screenshot({ path: `${outDir}/budget-${width}-${theme}.png`, fullPage: true })
      }
      await page.evaluate(() => document.documentElement.classList.remove('dark'))
    }
  }
  await browser.close()
  if (overflowing > 0) process.exitCode = 1
}

void main()
