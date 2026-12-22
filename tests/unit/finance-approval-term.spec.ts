import { describe, expect, it } from 'vitest'

import { DEFAULT_APPROVAL_SETTINGS, LONGEST_TERM_DAYS } from '@/lib/finance/approval/settings'
import { lateTermWarning, termBounds } from '@/lib/finance/approval/term'

/** The days a term may end on (spec 746 EARS-1017, 1023, issue #788). */
const TODAY = '2027-03-01'
const bounds = (lastDay: string | null, more: object = {}) =>
  termBounds(TODAY, lastDay, { ...DEFAULT_APPROVAL_SETTINGS, ...more })

describe('the term of a vote (spec 746 §B)', () => {
  it('EARS-1017: from the shortest term to 60 days ahead, seven offered', () => {
    expect(LONGEST_TERM_DAYS).toBe(60)
    expect(bounds('2027-12-31')).toEqual({
      earliest: '2027-03-03',
      offered: '2027-03-08',
      latest: '2027-04-30',
    })
  })

  it('EARS-1017: the 60 days hold for a proposal without a period too', () => {
    expect(bounds(null)).toEqual(bounds('2027-12-31'))
  })

  it('EARS-1017: never after the last day of the period, which is offered where seven days pass it', () => {
    expect(bounds('2027-03-20')).toMatchObject({ offered: '2027-03-08', latest: '2027-03-20' })
    expect(bounds('2027-03-05')).toMatchObject({ offered: '2027-03-05', latest: '2027-03-05' })
    expect(bounds('2027-03-02')).toBeNull()
  })

  it('a term that leaves less than the time to reconsider is warned about', () => {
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
