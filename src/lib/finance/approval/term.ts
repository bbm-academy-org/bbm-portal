/**
 * The days the term of a vote may end on — spec 746 EARS-1017, 1022, 1023 (issues #788 and
 * #770). Pure, and the same for every kind of proposal: a limit proposal has no last day.
 */
import { daysAfter, daysBetween, moscowDayOf } from './result'
import type { ApprovalSettings } from './settings'

/** The first and the last day a term may be set to, and the one offered. */
export type TermBounds = { earliest: string; offered: string; latest: string }

/** The term chosen is later than `after`: allowed, and to be told before the vote opens. */
export type LateTermWarning = { after: string; text: string }

/** Null when fewer days are left in the period than the shortest term. */
export function termBounds(
  today: string,
  lastDay: string | null,
  {
    votingDays,
    minVotingDays,
    maxVotingDays,
  }: Pick<ApprovalSettings, 'votingDays' | 'minVotingDays' | 'maxVotingDays'>,
): TermBounds | null {
  const inPeriod = (day: string) => (lastDay !== null && lastDay < day ? lastDay : day)
  const earliest = daysAfter(today, minVotingDays)
  if (inPeriod(earliest) !== earliest) return null
  return {
    earliest,
    offered: inPeriod(daysAfter(today, votingDays)),
    latest: inPeriod(daysAfter(today, maxVotingDays)),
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
  const text = lateTermText(latest, lastDay, reactionDays)
  return text === null ? null : { after: daysAfter(lastDay, -reactionDays), text }
}

/** The same about one term; null when it leaves enough time. */
export function lateTermText(endsOn: string, lastDay: string, reactionDays: number): string | null {
  if (endsOn <= daysAfter(lastDay, -reactionDays)) return null
  return (
    `Срок заканчивается слишком близко к последнему дню бюджета, ${lastDay}. Если в конце ` +
    'срока кто-то возразит, времени подумать над ответом может не хватить, и статья ' +
    'останется без согласия (EARS-1023).'
  )
}

/** The fewest days a new amount needs, so that whoever objected can object again (EARS-1022). */
export const leastNewTermDays = ({
  minVotingDays,
  reactionDays,
}: Pick<ApprovalSettings, 'minVotingDays' | 'reactionDays'>): number =>
  Math.max(minVotingDays, reactionDays)

/** The term of an amount changed inside a vote. */
export type NewAmountTerm = { endsOn: string; days: number }

/**
 * As many days as were chosen on opening, no fewer than the time to reconsider, and the last day
 * of the period at the latest (EARS-1022). Null when too few days are left for it.
 */
export function newAmountTerm(
  today: string,
  vote: {
    /** The day the vote opened, and the last day of the term chosen then. */
    openedOn: string
    deadlineOn: string
    lastDay: string
    /** The proposal's own (EARS-1048). */
    settings: Pick<ApprovalSettings, 'minVotingDays' | 'reactionDays'>
  },
): NewAmountTerm | null {
  const { openedOn, deadlineOn, lastDay, settings } = vote
  if (daysAfter(today, leastNewTermDays(settings)) > lastDay) return null
  const full = daysAfter(today, Math.max(daysBetween(openedOn, deadlineOn), settings.reactionDays))
  const endsOn = full > lastDay ? lastDay : full
  return { endsOn, days: daysBetween(today, endsOn) }
}

/** The same at a moment, for a vote as it is read: what an act takes and what the screen offers. */
export const newAmountTermAt = (
  now: Date,
  vote: { openedAt: Date; deadlineOn: string; endsOn: string } & Pick<
    Parameters<typeof newAmountTerm>[1],
    'settings'
  >,
): NewAmountTerm | null =>
  newAmountTerm(moscowDayOf(now), {
    openedOn: moscowDayOf(vote.openedAt),
    deadlineOn: vote.deadlineOn,
    lastDay: vote.endsOn,
    settings: vote.settings,
  })
