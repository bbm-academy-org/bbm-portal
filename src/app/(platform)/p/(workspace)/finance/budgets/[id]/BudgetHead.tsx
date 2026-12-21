import type React from 'react'

import { KpiChip } from '@/ui/kpi-tile'

import { PageHead } from '../../PageHead'
import { periodText, STATE_WORDS, type BudgetWire } from '../board-view'

const HEADING = 'budget-heading'

/** Where the focus goes when the control it was on is gone with the act it made. */
export function focusHeading() {
  const heading = document.getElementById(HEADING)
  heading?.setAttribute('tabindex', '-1')
  heading?.focus({ preventScroll: true })
}

const TONE: Record<BudgetWire['state'], React.ComponentProps<typeof KpiChip>['tone']> = {
  draft: 'neutral',
  in_approval: 'warn',
  approved: 'good',
  partly_approved: 'warn',
  not_approved: 'bad',
  closed: 'neutral',
}

export function BudgetHead({
  budget,
  version,
  vote,
  actions,
}: {
  budget: BudgetWire
  /** The number of the version that is voted on; a draft has none yet. */
  version?: number
  /** What became of the vote, where the state of the budget does not say it. */
  vote?: string
  actions?: React.ReactNode
}) {
  return (
    <PageHead
      title={budget.name}
      titleId={HEADING}
      back={{ href: '/p/finance/budgets', label: 'Бюджеты' }}
      sub={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <KpiChip tone={TONE[budget.state]}>{STATE_WORDS[budget.state]}</KpiChip>
          {vote !== undefined && <KpiChip tone="neutral">{vote}</KpiChip>}
          <span>
            {budget.project.isFund ? 'BBM в целом' : budget.project.name},{' '}
            {periodText(budget.startsOn, budget.endsOn)}, автор бюджета {budget.author.name}
            {version !== undefined && `, версия ${version}`}
          </span>
        </span>
      }
      actions={actions}
    />
  )
}
