import type React from 'react'

import { markedName } from '@/lib/finance/approval/words'
import { KpiChip } from '@/ui/kpi-tile'

import { PageHead } from '../../PageHead'
import { RulesLink } from '../../RulesLink'
import { periodText, STATE_TONES, STATE_WORDS, type BudgetWire } from '../board-view'

const HEADING = 'budget-heading'

/** Where the focus goes when the control it was on is gone with the act it made. */
export function focusHeading() {
  const heading = document.getElementById(HEADING)
  heading?.setAttribute('tabindex', '-1')
  heading?.focus({ preventScroll: true })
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
          <KpiChip tone={STATE_TONES[budget.state]}>{STATE_WORDS[budget.state]}</KpiChip>
          {vote !== undefined && <KpiChip tone="neutral">{vote}</KpiChip>}
          <span>
            {budget.project.isFund ? 'BBM в целом' : budget.project.name},{' '}
            {periodText(budget.startsOn, budget.endsOn)}, автор бюджета {markedName(budget.author)}
            {version !== undefined && `, версия ${version}`}
          </span>
          {/* Not among the actions: their notes change as a field is left, and a link that slides
              away between the press and the release loses the click. */}
          <span className="pl-1.5">
            <RulesLink underTitle />
          </span>
        </span>
      }
      actions={actions}
    />
  )
}
