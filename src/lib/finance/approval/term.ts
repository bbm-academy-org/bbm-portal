/**
 * The days the term of a vote may end on — spec 746 EARS-1017, 1023 (issue #788). Pure, and
 * the same for every kind of proposal: a limit proposal has no last day.
 */
import { daysAfter } from './result'
import { LONGEST_TERM_DAYS, type ApprovalSettings } from './settings'

/** The first and the last day a term may be set to, and the one offered. */
export type TermBounds = { earliest: string; offered: string; latest: string }

/** The term chosen is later than `after`: allowed, and to be told before the vote opens. */
export type LateTermWarning = { after: string; text: string }

/** Null when fewer days are left in the period than the shortest term. */
export function termBounds(
  today: string,
  lastDay: string | null,
  { votingDays, minVotingDays }: Pick<ApprovalSettings, 'votingDays' | 'minVotingDays'>,
): TermBounds | null {
  const inPeriod = (day: string) => (lastDay !== null && lastDay < day ? lastDay : day)
  const earliest = daysAfter(today, minVotingDays)
  if (inPeriod(earliest) !== earliest) return null
  return {
    earliest,
    offered: inPeriod(daysAfter(today, votingDays)),
    latest: inPeriod(daysAfter(today, LONGEST_TERM_DAYS)),
  }
}

/**
 * An objection made at the end of a term later than `after` could leave its item without a
 * result: the period would end before the time to reconsider. Null when no term offered is.
 */
export function lateTermWarning(
  { latest }: TermBounds,
  lastDay: string | null,
  reactionDays: number,
): LateTermWarning | null {
  if (lastDay === null) return null
  const after = daysAfter(lastDay, -reactionDays)
  if (latest <= after) return null
  return {
    after,
    text:
      `Срок заканчивается слишком близко к последнему дню бюджета, ${lastDay}. Если в конце ` +
      'срока кто-то возразит, времени подумать над ответом может не хватить, и статья ' +
      'останется без согласия (EARS-1023).',
  }
}
