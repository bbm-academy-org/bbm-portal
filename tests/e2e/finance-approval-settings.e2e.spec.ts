import { randomUUID } from 'node:crypto'

import { expect, test, type Page } from '@playwright/test'
import { eq } from 'drizzle-orm'

import { APPROVAL_SETTINGS, type ApprovalSettingName } from '@/lib/finance/approval/settings'
import { upsertMemberWithAliases } from '@/lib/member'
import { closePlatformDb, getPlatformDb } from '@/lib/platform/db/client'
import {
  financeApprovalSettings,
  type FinanceApprovalSettingsRow,
} from '@/lib/platform/db/schema/finance/finance-approval-settings'
import { member } from '@/lib/platform/db/schema/member/member'
import { platformTransaction } from '@/lib/platform/db/transaction'

import { signInAsPlatformMember } from './support/platform-session'

/**
 * Spec 746 EARS-1047 (issue #771): an administrator changes the settings of the vote in a browser
 * and finds them, with their own name, after a reload; `finance-entry` does not get the page.
 *
 * WRITES the one settings row of the stand and puts its values back afterwards, so no other case
 * that opens a vote may run beside it: `--workers=1`, as in CI.
 *
 *   E2E_PORT=<your stand> pnpm test:e2e tests/e2e/finance-approval-settings.e2e.spec.ts --workers=1
 */
const ready = Boolean(process.env.AUTH_SECRET) && Boolean(process.env.PLATFORM_DATABASE_URL)
const PAGE = '/p/admin/finance/approval-settings'
const run = randomUUID().slice(0, 6)
const ADMIN = { email: `settings-${run}@dev.bbm.invalid`, name: `Анна Настройкина ${run}` }
const CONTEXT = { actorEmail: null, source: 'cli:e2e-approval-settings' } as const
const NEW = { votingDays: 5, minVotingDays: 3, maxVotingDays: 21, reactionDays: 1, minVoters: 3 }

const field = (page: Page, name: ApprovalSettingName) =>
  page.getByLabel(APPROVAL_SETTINGS[name].label, { exact: true })

test.describe('the settings of the vote (spec 746 EARS-1047, #771)', () => {
  test.skip(!ready, 'AUTH_SECRET or PLATFORM_DATABASE_URL is not set for this stand')

  let before: FinanceApprovalSettingsRow | undefined

  test.beforeAll(async () => {
    before = (await getPlatformDb().select().from(financeApprovalSettings))[0]
    await platformTransaction(CONTEXT, (tx) =>
      upsertMemberWithAliases({ ...ADMIN, status: 'active' }, { db: tx }),
    )
  })
  test.afterAll(async () => {
    try {
      await platformTransaction(CONTEXT, async (tx) => {
        if (before !== undefined) {
          const { votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters } = before
          await tx
            .update(financeApprovalSettings)
            .set({ votingDays, minVotingDays, maxVotingDays, reactionDays, minVoters })
        }
        await tx.delete(member).where(eq(member.email, ADMIN.email))
      })
    } finally {
      await closePlatformDb()
    }
  })

  test('EARS-1047: an administrator saves all five, and the page names them as the last author', async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(120_000)
    await signInAsPlatformMember(context, baseURL as string, {
      ...ADMIN,
      roles: ['platform-user', 'platform-admin'],
    })
    await page.goto(PAGE)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Настройки согласования')
    await expect(field(page, 'votingDays')).toBeVisible({ timeout: 60_000 })

    for (const name of Object.keys(NEW) as ApprovalSettingName[]) {
      await field(page, name).fill(String(NEW[name]))
    }
    // The usual term above the longest one: both fields say it, and nothing is sent.
    await field(page, 'maxVotingDays').fill('4')
    await page.getByRole('button', { name: 'Сохранить' }).click()
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(2)
    await field(page, 'maxVotingDays').fill(String(NEW.maxVotingDays))
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(0)

    await page.getByRole('button', { name: 'Сохранить' }).click()
    await expect(page.getByText('Настройки согласования сохранены')).toBeVisible()
    await page.reload()
    await expect(page.getByText(`Последнее изменение: ${ADMIN.name}`)).toBeVisible()
    for (const name of Object.keys(NEW) as ApprovalSettingName[]) {
      await expect(field(page, name)).toHaveValue(String(NEW[name]))
    }
  })

  test('EARS-1047: whoever enters operations does not get the page', async ({
    page,
    context,
    baseURL,
  }) => {
    await signInAsPlatformMember(context, baseURL as string, {
      ...ADMIN,
      roles: ['platform-user', 'finance-entry'],
    })
    expect((await page.goto(PAGE))?.status()).toBe(403)
    await expect(page.getByRole('form')).toHaveCount(0)
  })
})
