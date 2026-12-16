// @vitest-environment node
import { describe, expect, it } from 'vitest'

import * as finance from '@/lib/finance'

import { webMentions } from '../helpers/web-mentions'

/**
 * Budgets approved by vote stay hidden until their release (#775): the functions of
 * #766 exist, and no page, route or module view names them. The slice that adds the
 * first address (#767) changes this test.
 */
const DRAFT_FUNCTIONS = [
  'createVotedBudget',
  'saveBudgetDraft',
  'deleteBudgetDraft',
  'appointBudgetAuthor',
  'getVotedBudget',
  'listVotedBudgets',
] as const

describe('no web address for a budget draft yet (spec 746, #766)', () => {
  it.each(DRAFT_FUNCTIONS)('%s is in the module and named by no web source', (name) => {
    expect(finance[name]).toBeTypeOf('function')
    expect(webMentions(new RegExp(`\\b${name}\\b`))).toEqual([])
  })

  it('no web source imports the draft files around the public API', () => {
    expect(webMentions(/finance\/approval\/(drafts|views)/)).toEqual([])
  })
})
