import { forbidden, notFound, redirect } from 'next/navigation'

import { auth } from '@/auth'
import {
  getBudgetBoard,
  listCategories,
  listCurrencies,
  listProjects,
  type FinanceActor,
} from '@/lib/finance'
import { listMembers } from '@/lib/member'
import { PLATFORM_USER_ROLE, resolveClaimGate } from '@/lib/platform/authGate'

import { toWire } from '../../api/budgets/budget-contract'
import { budgetIdOf } from '../../api/budgets/budget-utils'

import { BudgetBoard } from './BudgetBoard'

/** `/p/finance/budgets/<id>` — the draft, the vote or the result of one budget (spec 746, #767, #769). */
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
  const [board, categories, currencies, projects] = await Promise.all([
    getBudgetBoard(actor, id),
    listCategories(),
    listCurrencies({ includeRetired: true }),
    listProjects(),
  ])
  if (board === null) notFound()
  const appointees = board.rights.appointAuthor
    ? (await listMembers())
        .filter((member) => member.status === 'active')
        .map(({ id: memberId, name }) => ({ id: memberId, name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
    : null
  return (
    <BudgetBoard
      board={toWire(board)}
      articles={categories
        .map((category) => ({ id: category.id, name: category.name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ru'))}
      precision={currencies.find((row) => row.code === board.budget.currency)?.precision ?? 2}
      places={{
        projects: projects
          .filter((project) => !project.isFund)
          .map(({ id: projectId, name }) => ({ id: projectId, name }))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        wholeId: projects.find((project) => project.isFund)?.id ?? null,
      }}
      appointees={appointees}
    />
  )
}
