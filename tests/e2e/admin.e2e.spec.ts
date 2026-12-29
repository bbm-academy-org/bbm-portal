import { test, expect, Page } from '@playwright/test'
import { COLD_START_HOOK_TIMEOUT_MS, login } from '../helpers/login'
import { seedTestUser, cleanupTestUser, testUser } from '../helpers/seedUser'

test.describe('Admin Panel', () => {
  let page: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    // Cold `next dev` compiles /admin inside this hook; see the constant's
    // docblock in tests/helpers/login.ts (DEBT 2026-08-15).
    test.setTimeout(COLD_START_HOOK_TIMEOUT_MS)

    await seedTestUser()

    const context = await browser.newContext()
    page = await context.newPage()

    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('can navigate to dashboard', async () => {
    await page.goto('/admin')
    await expect(page).toHaveURL('/admin')
    const dashboardArtifact = page.locator('span[title="Dashboard"]').first()
    await expect(dashboardArtifact).toBeVisible()
  })

  test('can navigate to list view', async () => {
    await page.goto('/admin/collections/users')
    // Once the list is live, Payload writes its query (`?depth=1&limit=10`) into the address,
    // so the bare address holds only until then: wait for the settled one.
    await expect(page).toHaveURL(
      ({ pathname, searchParams }) =>
        pathname === '/admin/collections/users' && searchParams.has('limit'),
    )
    const listViewArtifact = page.locator('h1', { hasText: 'Users' }).first()
    await expect(listViewArtifact).toBeVisible()
  })

  test('can navigate to edit view', async () => {
    await page.goto('/admin/collections/users/create')
    await expect(page).toHaveURL(/\/admin\/collections\/users\/[a-zA-Z0-9-_]+/)
    const editViewArtifact = page.locator('input[name="email"]')
    await expect(editViewArtifact).toBeVisible()
  })
})
