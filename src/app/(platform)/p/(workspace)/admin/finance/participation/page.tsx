import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import { PLATFORM_ADMIN_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import { ParticipationScreen } from './ParticipationScreen'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Финансы · Роли в проектах · Админка BBM',
}

/** Narrower than its section, which `finance-entry` enters too (spec 748 EARS-1140). */
export default async function ParticipationPage() {
  const gate = resolveClaimGate(await auth(), '/p/admin/finance/participation', [
    PLATFORM_ADMIN_ROLE,
  ])
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  return <ParticipationScreen />
}
