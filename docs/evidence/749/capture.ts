/**
 * The #749 live check: every finance reference list over the seeded branch
 * database, then one create, edit and retire through the cabinet.
 *
 * It ACTS on the stand (adds one archived expense category), so run it against
 * your own branch database. Credentials come from the environment:
 *   E2E_ADMIN_USERNAME / E2E_PASSWORD / E2E_IDP_HOST.
 *
 * Usage: pnpm exec tsx docs/evidence/749/capture.ts <baseURL> <outDir>
 */
import { chromium, expect, type Page } from '@playwright/test'

import { signInThroughZitadel } from '../../../tests/e2e/support/zitadel-sign-in'

const baseURL = process.argv[2] ?? 'http://localhost:3001'
const outDir = process.argv[3] ?? 'docs/evidence/749'
const username = process.env.E2E_ADMIN_USERNAME ?? ''
const password = process.env.E2E_PASSWORD ?? ''
if (username === '' || password === '') throw new Error('set E2E_ADMIN_USERNAME / E2E_PASSWORD')

const API = '/api/p/finance/admin'
const RESOURCES = [
  'currencies',
  'accounts',
  'projects',
  'products',
  'purposes',
  'categories',
] as const

async function act(page: Page, method: string, run: () => Promise<void>) {
  const answered = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname.startsWith(`${API}/categories`) &&
      response.request().method() === method,
  )
  await run()
  const response = await answered
  expect(response.status()).toBe(200)
  const { data } = (await response.json()) as { data: Record<string, unknown> }
  console.log(`${method} categories: 200 ${JSON.stringify(data)}`)
}

async function main() {
  const browser = await chromium.launch({ channel: 'chromium' })
  try {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    page.on('dialog', (dialog) => void dialog.accept())
    await signInThroughZitadel(
      page,
      '/p/admin/finance/currencies',
      { username, password },
      { idpHost: process.env.E2E_IDP_HOST },
    )

    for (const resource of RESOURCES) {
      await page.goto(`/p/admin/finance/${resource}`)
      const rows = page.locator('tbody tr')
      await expect(rows.first()).toBeVisible({ timeout: 60_000 })
      const answer = await context.request.get(`${API}/${resource}?page=1&pageSize=100`)
      expect(answer.status()).toBe(200)
      const { data, total } = (await answer.json()) as {
        data: Record<string, unknown>[]
        total: number
      }
      const kinds = resource === 'accounts' ? [...new Set(data.map((row) => row.kind))] : []
      console.log(
        `${resource}: 200, ${total} rows, ${await rows.count()} on screen; ` +
          `fields ${Object.keys(data[0]!).join(',')} ${kinds.join(',')}`,
      )
      await page.screenshot({ path: `${outDir}/${resource}.png`, fullPage: true })
    }

    const name = `Проверка 749 ${Date.now()}`
    const renamed = `${name} изменена`
    await page.getByRole('button', { name: 'Добавить статью расходов' }).click()
    await page.getByLabel('Название').fill(name)
    await act(page, 'POST', () =>
      page.getByRole('button', { name: 'Сохранить', exact: true }).click(),
    )

    await page.goto('/p/admin/finance/categories')
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByLabel('Название')).toHaveValue(name)
    await page.getByLabel('Название').fill(renamed)
    await act(page, 'PATCH', () =>
      page.getByRole('button', { name: 'Сохранить изменения' }).click(),
    )

    await page.goto('/p/admin/finance/categories')
    await act(page, 'PATCH', () =>
      page.getByRole('button', { name: `Архивировать ${renamed}` }).click(),
    )
    const row = page.getByRole('row').filter({ hasText: renamed })
    await expect(row).toContainText('В архиве')
    await page.screenshot({ path: `${outDir}/categories-after-retire.png`, fullPage: true })
  } finally {
    await browser.close()
  }
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
