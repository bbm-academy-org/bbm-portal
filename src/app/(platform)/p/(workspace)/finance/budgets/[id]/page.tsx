import { forbidden, notFound, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  getBudgetSpending,
  getVotedBudget,
  listCategories,
  listCurrencies,
  type FinanceActor,
} from '@/lib/finance'
import { findMemberByEmail, listMembers } from '@/lib/member'
import { PLATFORM_ADMIN_ROLE, PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import { toWire } from '../../api/budgets/budget-contract'
import { budgetIdOf } from '../../api/budgets/budget-utils'

import { BudgetBoard } from './BudgetBoard'

/** `/p/finance/budgets/<id>` — the draft board of one budget (spec 746 §A, issue #767). */
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Бюджет на согласование' }

export default async function BudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const segment = (await params).id
  const session = await auth()
  const gate = resolveClaimGate(
    session,
    `/p/finance/budgets/${encodeURIComponent(segment)}`,
    PLATFORM_USER_ROLE,
  )
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  const id = budgetIdOf(segment)
  if (id === null) notFound()
  const actor: FinanceActor = {
    email: session?.user?.email?.trim().toLowerCase() ?? '',
    roles: (session?.user as { roles?: string[] } | undefined)?.roles ?? [],
  }
  const [budget, spending, categories, currencies, reader] = await Promise.all([
    getVotedBudget(actor, id),
    getBudgetSpending(actor, id),
    listCategories(),
    listCurrencies({ includeRetired: true }),
    findMemberByEmail(actor.email),
  ])
  if (budget === null || spending === null) notFound()
  // The server refuses everyone else on its own (EARS-1042); this only hides the control.
  const appointees = actor.roles.includes(PLATFORM_ADMIN_ROLE)
    ? (await listMembers())
        .filter((member) => member.status === 'active')
        .map(({ id: memberId, name }) => ({ id: memberId, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    : null
  return (
    <BudgetBoard
      budget={toWire(budget)}
      spending={toWire(spending)}
      articles={categories
        .map((category) => ({ id: category.id, name: category.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))}
      precision={currencies.find((row) => row.code === budget.currency)?.precision ?? 2}
      mayEdit={reader !== null && reader.id === budget.author.id}
      appointees={appointees}
    />
  )
}
