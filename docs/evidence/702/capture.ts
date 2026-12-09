/**
 * The #702 evidence capture — task-cycle stage 5 item 3.
 *
 * Drives the LIVE stand this session booted (`PORT=<n> pnpm dev` against the
 * branch database `platform_702`, migrated and seeded by `pnpm dev:db:branch`,
 * the Bank of Russia series synced by `pnpm platform:finance:fx:sync --from
 * 2026-05-01`) and writes the frames of the four budget-dashboard defects:
 * the header's way back, the drill-down table, the counterparty colours and
 * the € view. Read-only: it signs in and looks, it writes nothing.
 *
 * Credentials come from the environment and are never written here:
 *   E2E_MEMBER_USERNAME / E2E_PASSWORD / E2E_IDP_HOST.
 *
 * Usage: pnpm exec tsx docs/evidence/702/capture.ts <baseURL> <outDir>
 */
import { appendFileSync, mkdirSync } from 'node:fs'

import { chromium, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3000'
const outDir = process.argv[3] ?? '.playwright-mcp/702'
mkdirSync(outDir, { recursive: true })

const password = process.env.E2E_PASSWORD ?? ''
const member = process.env.E2E_MEMBER_USERNAME ?? ''
if (password === '' || member === '') throw new Error('set E2E_MEMBER_USERNAME / E2E_PASSWORD')

const ROUTE = '/p/finance/reports/budget'
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
] as const
const THEMES = ['light', 'dark'] as const

function finding(line: string) {
  appendFileSync(`${outDir}/findings.txt`, `${line}\n`)
  console.log(line)
}

async function setTheme(page: Page, theme: string) {
  await page.evaluate((value) => {
    document.documentElement.classList.toggle('dark', value === 'dark')
    document.documentElement.style.colorScheme = value
  }, theme)
}

/** A state in both widths and both themes; an open sheet is framed whole. */
async function matrix(page: Page, name: string, prepare?: () => Promise<void>) {
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(500)
    if (prepare) await prepare()
    const dialog = page.getByRole('dialog')
    const open = (await dialog.count()) > 0
    if (open) {
      const height = await dialog.evaluate((node) => node.scrollHeight)
      await page.setViewportSize({
        width: viewport.width,
        height: Math.max(viewport.height, height),
      })
      await page.waitForTimeout(300)
      const inner = await dialog.evaluate((node) => {
        const table = node.querySelector('table')
        const box = table?.parentElement
        return {
          sheet: node.scrollWidth - node.clientWidth,
          table:
            table && box
              ? table.getBoundingClientRect().right - box.getBoundingClientRect().right
              : 0,
          sheetRight: node.getBoundingClientRect().right,
          tableRight: table?.getBoundingClientRect().right ?? 0,
        }
      })
      finding(
        `${name} @ ${viewport.name}: sheet sideways ${inner.sheet}px; table right edge ${Math.round(inner.tableRight)} vs sheet ${Math.round(inner.sheetRight)}`,
      )
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    if (overflow > 0) finding(`${name} @ ${viewport.name}: page scrolls sideways by ${overflow}px`)
    for (const theme of THEMES) {
      await setTheme(page, theme)
      await page.waitForTimeout(150)
      await page.screenshot({
        path: `${outDir}/${name}--${viewport.name}--${theme}.png`,
        fullPage: !open,
      })
      console.log(`captured ${name}--${viewport.name}--${theme}`)
    }
    await setTheme(page, 'light')
    if (open) await page.keyboard.press('Escape')
  }
  await page.setViewportSize(VIEWPORTS[0])
}

async function main() {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: VIEWPORTS[0], baseURL })
  try {
    await signInThroughZitadel(
      page,
      ROUTE,
      { username: member, password },
      {
        idpHost: process.env.E2E_IDP_HOST,
      },
    )
    await page.getByRole('heading', { name: 'Бюджет BBM', level: 1 }).waitFor({ timeout: 120_000 })

    // 1 — the way back
    const back = page.getByRole('link', { name: /Финансы/ }).first()
    finding(`back link: ${await back.count()} · href ${await back.getAttribute('href')}`)
    await page.screenshot({
      path: `${outDir}/01-header--desktop--light.png`,
      clip: { x: 0, y: 0, width: 1440, height: 260 },
    })

    // 3 — the counterparty colours (tab switched, map + rows)
    const breakdown = page.getByTestId('budget-breakdown-rows').locator('..')
    const counterparties = async () => {
      await page.getByRole('tab', { name: 'По контрагентам' }).click()
      await breakdown.scrollIntoViewIfNeeded()
    }
    await counterparties()
    const fills = await page
      .getByTestId('budget-treemap')
      .locator('rect[fill]')
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute('fill')).filter((fill) => fill !== 'none'),
      )
    finding(`counterparty tiles: ${fills.length} · fills ${[...new Set(fills)].join(', ')}`)
    await matrix(page, '03-counterparties', counterparties)

    // 2 — the drill-down table of the largest line
    const openLine = async () => {
      await page.getByRole('tab', { name: 'По категориям' }).click()
      await page.getByTestId('budget-breakdown-rows').getByRole('button').first().click()
      await page.getByRole('dialog').waitFor()
      await page.waitForTimeout(300)
    }
    await matrix(page, '02-detail-table', openLine)

    // 4 — the € view
    await page.goto(`${ROUTE}?currency=EUR`)
    await page.getByTestId('budget-glass').waitFor()
    const eur = page.getByTestId('budget-currencies').getByRole('link', { name: /EUR/ })
    finding(
      `EUR segment: current=${await eur.getAttribute('aria-current')} disabled=${await eur.getAttribute('aria-disabled')}`,
    )
    const rateLine = page.getByTestId('budget-rate-line')
    finding(
      `EUR rate line: ${(await rateLine.count()) > 0 ? await rateLine.innerText() : '(none)'}`,
    )
    finding(
      `EUR glass: ${(await page.getByTestId('budget-glass').innerText()).replace(/\s+/g, ' ').slice(0, 200)}`,
    )
    await matrix(page, '04-eur')
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
