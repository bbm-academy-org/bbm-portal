import { cleanup, render, screen, within } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import type { BudgetRow } from '@/app/(platform)/p/(workspace)/finance/budgets/board-view'
import { BudgetsList } from '@/app/(platform)/p/(workspace)/finance/budgets/BudgetsList'

/** The state a budget has in the list (spec 746 «States», issue #789). Every name is invented. */
afterEach(cleanup)

const CANCELLED = '2027-01-04T09:00:00.000Z'

type More = Partial<Pick<BudgetRow, 'draft' | 'limit' | 'undistributed' | 'voteWithdrawnAt'>>
const rowOf = (state: BudgetRow['state'], more: More = {}) => {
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
    undistributed: null,
    voteWithdrawnAt: null,
    draft: null,
    ...more,
  }
  render(createElement(BudgetsList, { budgets: [row], precisions: { RUB: 2 }, mayCreate: false }))
  return screen.getAllByRole('row')[1]!
}

const plain = (element: HTMLElement) => element.textContent!.replace(/\s/g, ' ')
const stateOf = (row: HTMLElement) => plain(within(row).getAllByRole('cell')[1]!)

describe('the list of the budgets', () => {
  it('EARS-1021: after a vote cancelled with nothing in force it is a draft again, and says why', () => {
    const cancelled = stateOf(rowOf('draft', { voteWithdrawnAt: CANCELLED }))
    expect(cancelled).toBe('ЧерновикГолосование отменено')
    cleanup()
    const draft = { state: 'draft', total: '100', undistributed: '0' } as const
    expect(stateOf(rowOf('draft', { draft }))).toBe('Черновик')
  })

  it('EARS-1021: a vote cancelled with a part in force is told beside the state, as on the board', () => {
    expect(stateOf(rowOf('partly_approved', { voteWithdrawnAt: CANCELLED }))).toBe(
      'Утверждён частичноГолосование отменено',
    )
  })

  it('EARS-1021: a vote that is open, or that the period ended, has no such word', () => {
    expect(stateOf(rowOf('in_approval'))).toBe('На согласовании')
    cleanup()
    expect(stateOf(rowOf('partly_approved'))).toBe('Утверждён частично')
    cleanup()
    expect(stateOf(rowOf('closed'))).toBe('Закрыт')
  })

  it('EARS-1035: money left out by a vote is «Не распределено» here as on the board', () => {
    const last = (row: HTMLElement) => plain(within(row).getAllByRole('cell').at(-1)!)
    expect(last(rowOf('partly_approved', { limit: '61000000', undistributed: '39000000' }))).toBe(
      '390 000₽',
    )
    cleanup()
    // Cancelled with nothing in force: the board has no such figure either.
    expect(last(rowOf('draft', { voteWithdrawnAt: CANCELLED }))).toBe('—')
  })
})
