import { describe, expect, it } from 'vitest'

import { DEFAULT_APPROVAL_SETTINGS } from '@/lib/finance/approval/settings'
import {
  lateTermText,
  lateTermWarning,
  newAmountTerm,
  termBounds,
} from '@/lib/finance/approval/term'

/** The days a term may end on (spec 746 EARS-1017, 1023, issue #788). */
const TODAY = '2027-03-01'
const bounds = (lastDay: string | null, more: object = {}) =>
  termBounds(TODAY, lastDay, { ...DEFAULT_APPROVAL_SETTINGS, ...more })

describe('the term of a vote (spec 746 §B)', () => {
  it('EARS-1017: from the shortest term to 60 days ahead, seven offered', () => {
    expect(bounds('2027-12-31')).toEqual({
      earliest: '2027-03-03',
      offered: '2027-03-08',
      latest: '2027-04-30',
    })
  })

  it('EARS-1017: the longest term is the setting, not a fixed number', () => {
    expect(bounds('2027-12-31', { maxVotingDays: 21 })?.latest).toBe('2027-03-22')
    expect(bounds(null, { maxVotingDays: 180 })?.latest).toBe('2027-08-28')
  })

  it('EARS-1017: the 60 days hold for a proposal without a period too', () => {
    expect(bounds(null)).toEqual(bounds('2027-12-31'))
  })

  it('EARS-1017: never after the last day of the period, which is offered where seven days pass it', () => {
    expect(bounds('2027-03-20')).toMatchObject({ offered: '2027-03-08', latest: '2027-03-20' })
    expect(bounds('2027-03-05')).toMatchObject({ offered: '2027-03-05', latest: '2027-03-05' })
    expect(bounds('2027-03-02')).toBeNull()
  })

  it('EARS-1023: a term that leaves less than the time to reconsider is warned about', () => {
    const late = (lastDay: string | null, reactionDays = 2) => {
      const days = bounds(lastDay, { reactionDays })
      return lateTermWarning(days!, lastDay, reactionDays)
    }
    // Two days have to be left after the term: the 18th is the last day without a warning.
    expect(late('2027-03-20')).toEqual({
      after: '2027-03-18',
      text: expect.stringMatching(/2027-03-20.*EARS-1023/),
    })
    expect(late('2027-03-04', 3)?.after).toBe('2027-03-01')
    // The longest term ends early enough, or there is no period to end.
    expect(late('2027-05-02')).toBeNull()
    expect(late('2027-05-01')?.after).toBe('2027-04-29')
    expect(late(null)).toBeNull()
  })
})

describe('the term of a changed amount (spec 746 §B)', () => {
  /** Opened on 1 March; asked on the 10th. */
  const term = (deadlineOn: string, lastDay: string, more: object = {}) =>
    newAmountTerm('2027-03-10', {
      openedOn: TODAY,
      deadlineOn,
      lastDay,
      settings: { ...DEFAULT_APPROVAL_SETTINGS, ...more },
    })

  it('EARS-1022: as many days as were chosen on opening, over a month end too', () => {
    expect(term('2027-03-08', '2027-12-31')).toEqual({ endsOn: '2027-03-17', days: 7 })
    expect(term('2027-04-30', '2027-12-31')).toEqual({ endsOn: '2027-05-09', days: 60 })
  })

  it('EARS-1022: not shorter than the time to reconsider', () => {
    expect(term('2027-03-03', '2027-12-31', { reactionDays: 5 })).toEqual({
      endsOn: '2027-03-15',
      days: 5,
    })
  })

  it('EARS-1022: the last day of the period at the latest, while enough days are left', () => {
    expect(term('2027-03-08', '2027-03-13')).toEqual({ endsOn: '2027-03-13', days: 3 })
    expect(term('2027-03-08', '2027-03-12')).toEqual({ endsOn: '2027-03-12', days: 2 })
    expect(term('2027-03-08', '2027-03-11')).toBeNull()
    expect(term('2027-03-08', '2027-03-13', { reactionDays: 4 })).toBeNull()
    expect(term('2027-03-08', '2027-03-13', { minVotingDays: 4 })).toBeNull()
  })

  it('EARS-1022/1023: the term of a new amount that leaves less than the time to reconsider is warned about', () => {
    expect(lateTermText('2027-03-18', '2027-03-20', 2)).toBeNull()
    expect(lateTermText('2027-03-19', '2027-03-20', 2)).toMatch(/2027-03-20.*EARS-1023/)
  })
})
