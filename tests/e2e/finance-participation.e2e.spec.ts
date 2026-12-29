import { randomUUID } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'
import { eq, inArray } from 'drizzle-orm'

import { upsertMemberWithAliases } from '@/lib/member'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import { financeParticipation } from '@/lib/platform/db/schema/finance/finance-participation'
import { financeProject } from '@/lib/platform/db/schema/finance/finance-project'
import { member } from '@/lib/platform/db/schema/member/member'
import { platformTransaction } from '@/lib/platform/db/transaction'

import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 748 §F (issue #760): in a browser an administrator adds two people in a row, ends a role
 * and cancels a wrong one; `finance-entry` gets neither the menu item nor the page. Everything
 * is on a project of its own, removed afterwards.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-participation.e2e.spec.ts --workers=1
 */
const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)
const PAGE = '/p/admin/finance/participation'
const run = randomUUID().slice(0, 6)
const person = (slug: string, name: string) => ({
  email: `roles-${slug}-${run}@dev.bbm.invalid`,
  name: `${name} ${run}`,
})
const ADMIN = person('admin', 'Антонина Ролева')
const VERA = person('vera', 'Вера Примерова')
const GLEB = person('gleb', 'Глеб Образцов')
const PROJECT = `Проект ролей ${run}`
const CONTEXT = { actorEmail: null, source: 'cli:e2e-participation' } as const

const card = (page: Page) => page.getByRole('region', { name: PROJECT })
const dialog = (page: Page) => page.getByRole('dialog')

test.describe('roles in projects (spec 748 §F, #760)', () => {
  test.skip(!ready, 'AUTH_SECRET or PLATFORM_DATABASE_URL is not set for this stand')

  test.beforeAll(async () => {
    await platformTransaction(CONTEXT, async (tx) => {
      for (const one of [ADMIN, VERA, GLEB]) {
        await upsertMemberWithAliases({ ...one, status: 'active' }, { db: tx })
      }
      await tx.insert(financeProject).values({ name: PROJECT })
    })
  })
  test.afterAll(async () => {
    try {
      const [project] = await getPlatformDb()
        .select({ id: financeProject.id })
        .from(financeProject)
        .where(eq(financeProject.name, PROJECT))
      await platformTransaction(CONTEXT, async (tx) => {
        await tx.delete(financeParticipation).where(eq(financeParticipation.projectId, project.id))
        await tx.delete(financeProject).where(eq(financeProject.id, project.id))
        await tx.delete(member).where(
          inArray(
            member.email,
            [ADMIN, VERA, GLEB].map(({ email }) => email),
          ),
        )
      })
    } finally {
      await closePlatformDb()
    }
  })

  test('EARS-1144/1145: adds two people in a row, ends one role and cancels the other', async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(180_000)
    await signInAsPlatformMember(context, baseURL as string, {
      ...ADMIN,
      roles: ['platform-user', 'platform-admin'],
    })
    await page.goto(PAGE)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Роли в проектах')
    await expect(card(page)).toContainText('Сегодня голосовать некому.', { timeout: 60_000 })

    await card(page)
      .getByRole('button', { name: /^Добавить роль/ })
      .click()
    await dialog(page).getByLabel('Роль', { exact: true }).click()
    await page.getByRole('option', { name: 'Автор, голосует', exact: true }).click()
    for (const { name } of [VERA, GLEB]) {
      await dialog(page).getByLabel('Участник', { exact: true }).click()
      await page.getByRole('option', { name, exact: true }).click()
      await dialog(page).getByRole('button', { name: 'Добавить роль' }).click()
      await expect(dialog(page).getByText(`Добавлено: ${name} — автор`)).toBeVisible()
      await expect(dialog(page).getByLabel('Участник', { exact: true })).toHaveText(
        'Выберите участника',
      )
    }
    await dialog(page).getByRole('button', { name: 'Готово' }).click()
    await expect(card(page).getByRole('button', { name: /^Добавить роль/ })).toBeFocused()
    await expect(card(page)).toContainText('Сегодня могут голосовать 2 человека')
    await expect(card(page)).not.toContainText('Голосование не откроется')
    await expect(card(page).getByText(`Внесена: ${ADMIN.name}`)).toHaveCount(2)

    // The role still counts on its last day.
    await card(page)
      .getByRole('button', { name: `Завершить роль: ${VERA.name}` })
      .click()
    await dialog(page).getByRole('button', { name: 'Завершить роль' }).click()
    await expect(dialog(page)).toHaveCount(0)
    // Its own button is gone, so the focus stays with the project.
    await expect(card(page).getByRole('button', { name: /^Добавить роль/ })).toBeFocused()
    await expect(card(page)).toContainText('включительно')
    await expect(card(page)).toContainText('Сегодня могут голосовать 2 человека')

    await card(page)
      .getByRole('button', { name: `Отменить запись: ${GLEB.name}` })
      .click()
    await dialog(page).getByLabel('Причина').fill('не тот человек')
    await dialog(page).getByRole('button', { name: 'Отменить запись' }).click()
    await expect(card(page)).toContainText('Сегодня может голосовать 1 человек')
    await expect(card(page)).toContainText('Голосование не откроется')

    await page.reload()
    await card(page).getByRole('button', { name: 'Завершённые и отменённые: 1' }).click()
    await expect(card(page)).toContainText('Причина: не тот человек')
    await expect(card(page)).toContainText(`Отменена: ${ADMIN.name}`)
  })

  test('EARS-1140: whoever enters operations gets neither the menu item nor the page', async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(120_000)
    await signInAsPlatformMember(context, baseURL as string, {
      ...ADMIN,
      roles: ['platform-user', 'finance-entry'],
    })
    expect((await page.goto(PAGE))?.status()).toBe(403)
    await page.goto('/p/admin')
    await expect(page.getByRole('link', { name: 'Проекты' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Роли в проектах' })).toHaveCount(0)
  })
})
