import { cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import type { BudgetRow } from '@/app/(platform)/p/(workspace)/finance/budgets/board-view'
import { BudgetsList } from '@/app/(platform)/p/(workspace)/finance/budgets/BudgetsList'

/** The state a budget has in the list (spec 746 «States», issue #789). Every name is invented. */
afterEach(cleanup)

const stateOf = (state: BudgetRow['state'], draft: BudgetRow['draft'] = null) => {
  const row: BudgetRow = {
    id: 7,
    name: 'Зимний цикл',
    project: { id: 3, name: 'Учебный проект', isFund: false },
    startsOn: '2027-01-01',
    endsOn: '2027-03-31',
    currency: 'RUB',
    author: { id: 5, name: 'Игорь Набросков' },
    state,
    limit: null,
    draft,
  }
  render(createElement(BudgetsList, { budgets: [row], precisions: { RUB: 2 }, mayCreate: false }))
  return screen.getAllByRole('row')[1]!.textContent
}

describe('the list of the budgets', () => {
  it('EARS-1021: a cancelled vote with nothing in force is not told as a draft', () => {
    expect(stateOf('draft')).toContain('Голосование отменено')
    cleanup()
    const drafted = stateOf('draft', { state: 'draft', total: '100', undistributed: '0' })
    expect(drafted).toContain('Черновик')
    expect(drafted).not.toContain('Голосование отменено')
  })

  it('EARS-1035: a budget in force in part keeps its word', () => {
    expect(stateOf('partly_approved')).toContain('Утверждён частично')
  })
})
