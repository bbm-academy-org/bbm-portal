import { forbidden, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  FINANCE_APPROVE_ROLE,
  getLiveBudget,
  listCurrencies,
  listProjects,
  listVotedBudgets,
  type FinanceActor,
} from '@/lib/finance'
import { findMemberByEmail, listMembers } from '@/lib/member'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import { toWire } from '../api/budgets/budget-contract'
import { PageBody, PageHead } from '../PageHead'

import { BudgetsList } from './BudgetsList'
import { CreateBudget } from './CreateBudget'

/**
 * `/p/finance/budgets` «Бюджеты» — spec 746 EARS-1042, 1044 (issue #767): every budget
 * approved by a vote. Hidden in production until the vote is released (#775): the prefix is
 * on the unreleased list of `@/lib/platform/hostAllowlist`, and nothing released links here.
 */
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Бюджеты' }

const ROUTE = '/p/finance/budgets'
const PLATFORM_ADMIN_ROLE = 'platform-admin'

export default async function BudgetsPage() {
  const session = await auth()
  const gate = resolveClaimGate(session, ROUTE, PLATFORM_USER_ROLE)
  if (gate.type === 'redirect') redirect(gate.to)
  if (gate.type === 'forbidden') forbidden()
  const actor: FinanceActor = {
    email: session?.user?.email?.trim().toLowerCase() ?? '',
    roles: (session?.user as { roles?: string[] } | undefined)?.roles ?? [],
  }
  // The server refuses everyone else on its own (EARS-1042); this only hides the button.
  const mayCreate =
    actor.roles.includes(FINANCE_APPROVE_ROLE) || actor.roles.includes(PLATFORM_ADMIN_ROLE)
  const [budgets, currencies] = await Promise.all([
    listVotedBudgets(actor),
    listCurrencies({ includeRetired: true }),
  ])
  const create = mayCreate ? await createOptions(actor) : null

  return (
    <section aria-labelledby="budgets-heading">
      <PageHead
        title="Бюджеты"
        titleId="budgets-heading"
        sub="бюджеты проектов и BBM в целом, которые согласует команда"
        actions={create === null ? undefined : <CreateBudget {...create} />}
      />
      <PageBody>
        <BudgetsList
          budgets={toWire(budgets)}
          precisions={Object.fromEntries(currencies.map((row) => [row.code, row.precision]))}
          mayCreate={mayCreate}
        />
      </PageBody>
    </section>
  )
}

async function createOptions(actor: FinanceActor) {
  const [projects, members, own, limit] = await Promise.all([
    listProjects(),
    listMembers(),
    findMemberByEmail(actor.email),
    getLiveBudget(actor),
  ])
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'ru')
  return {
    projects: projects
      .filter((project) => !project.isFund)
      .map(({ id, name }) => ({ id, name }))
      .sort(byName),
    wholeId: projects.find((project) => project.isFund)?.id ?? null,
    members: members
      .filter((member) => member.status === 'active')
      .map((member) => ({ id: member.id, name: member.name }))
      .sort(byName),
    ownId: own?.id ?? null,
    currency: limit?.currency ?? null,
  }
}
