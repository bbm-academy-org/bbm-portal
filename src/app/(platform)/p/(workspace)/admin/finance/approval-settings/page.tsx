import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import { PLATFORM_ADMIN_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import { ApprovalSettingsScreen } from './ApprovalSettingsScreen'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Финансы · Настройки согласования · Админка BBM',
}

/** Narrower than its section, which `finance-entry` enters too (spec 746 EARS-1047). */
export default async function ApprovalSettingsPage() {
  const gate = resolveClaimGate(await auth(), '/p/admin/finance/approval-settings', [
    PLATFORM_ADMIN_ROLE,
  ])
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  return <ApprovalSettingsScreen />
}
