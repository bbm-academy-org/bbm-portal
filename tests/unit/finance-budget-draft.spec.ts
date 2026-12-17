// @vitest-environment node
import { relative, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import * as finance from '@/lib/finance'
import { UNRELEASED_PATH_PREFIXES } from '@/lib/platform/hostAllowlist'

import { webMentions } from '../helpers/web-mentions'

/**
 * Budgets approved by vote stay hidden until their release (#775): only the addresses
 * on the unreleased list may name the functions of a draft (#766, #767).
 */
const DRAFT_FUNCTIONS = [
  'createVotedBudget',
  'saveBudgetDraft',
  'deleteBudgetDraft',
  'appointBudgetAuthor',
  'getVotedBudget',
  'listVotedBudgets',
  'getBudgetSpending',
] as const

/** The address a file of the app directory serves, without its route groups. */
const addressOf = (path: string) =>
  '/' +
  relative(resolve(__dirname, '../../src/app'), path)
    .split(/[\\/]/)
    .filter((segment) => !segment.startsWith('('))
    .join('/')

const isUnreleased = (path: string) =>
  UNRELEASED_PATH_PREFIXES.some((prefix) => addressOf(path).startsWith(`${prefix}/`))

describe('a budget draft is reached only at unreleased addresses (spec 746, #767)', () => {
  it.each(DRAFT_FUNCTIONS)('%s is named by unreleased web sources only', (name) => {
    expect(finance[name]).toBeTypeOf('function')
    const mentions = webMentions(new RegExp(`\\b${name}\\b`))
    expect(mentions).not.toEqual([])
    expect(mentions.filter((path) => !isUnreleased(path))).toEqual([])
  })

  it('no web source imports the draft files around the public API', () => {
    expect(webMentions(/finance\/approval\/(drafts|views|spending)/)).toEqual([])
  })
})
