// @vitest-environment node
import { relative, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import * as finance from '@/lib/finance'
import { UNRELEASED_PATH_PREFIXES } from '@/lib/platform/hostAllowlist'

import { webMentions } from '../helpers/web-mentions'

/**
 * Budgets approved by vote stay hidden until their release (#775): only the addresses
 * on the unreleased list may name the functions of a draft and of a vote (#766…#769).
 */
const FUNCTIONS = [
  'createVotedBudget',
  'saveBudgetDraft',
  'deleteBudgetDraft',
  'appointBudgetAuthor',
  'listVotedBudgets',
  'openBudgetRound',
  'withdrawBudgetRound',
  'castBudgetVotes',
  'replyToObjection',
  'liftObjection',
  'checkBudgetVotes',
  'checkObjectionLift',
  'checkObjectionReply',
  'getBudgetBoard',
  'changeOpenAmount',
  'checkOpenAmount',
  'startBudgetOver',
  'changeBudgetDetails',
] as const

/** Parts of the board that no page may read on their own, at another moment than the rest. */
const PARTS = ['getVotedBudget', 'getBudgetSpending', 'getRoundPreview', 'getBudgetRound'] as const

/** The address a file of the app directory serves, without its route groups. */
const addressOf = (path: string) =>
  '/' +
  relative(resolve(__dirname, '../../src/app'), path)
    .split(/[\\/]/)
    .filter((segment) => !segment.startsWith('('))
    .join('/')

const isUnreleased = (path: string) =>
  UNRELEASED_PATH_PREFIXES.some((prefix) => addressOf(path).startsWith(`${prefix}/`))

describe('a budget and its vote are reached only at unreleased addresses (spec 746, #769)', () => {
  it.each(FUNCTIONS)('%s is named by unreleased web sources only', (name) => {
    expect(finance[name]).toBeTypeOf('function')
    const mentions = webMentions(new RegExp(`\\b${name}\\b`))
    expect(mentions).not.toEqual([])
    expect(mentions.filter((path) => !isUnreleased(path))).toEqual([])
  })

  it('no web source imports the files of a draft or a vote around the public API', () => {
    expect(
      webMentions(
        /finance\/approval\/(board|drafts|facts|views|spending|locks|rounds|round-view|votes)/,
      ),
    ).toEqual([])
  })
})

describe('the board is read in one piece (spec 746, #769)', () => {
  it.each(PARTS)('%s is named by no web source', (name) => {
    expect(finance[name]).toBeTypeOf('function')
    expect(webMentions(new RegExp(`\\b${name}\\b`))).toEqual([])
  })
})
