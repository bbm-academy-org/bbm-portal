/**
 * The numbers of the vote (spec 746 EARS-1047): their defaults and ranges, named
 * ONCE. The form, the server check, the rules text and the tests take them from
 * here; the CHECKs of `core.finance_approval_settings` repeat them in SQL, and
 * `tests/int/platform/finance-approval-schema.int.spec.ts` compares the two.
 *
 * Days are whole days of 24 hours (EARS-1027).
 */

/**
 * The longest term an author may choose, for every kind of proposal (EARS-1017).
 * A fixed number and not a setting; the top of the range of the default term.
 */
export const LONGEST_TERM_DAYS = 60

export const APPROVAL_SETTINGS = {
  /** «Срок голосования по умолчанию, дней»; never below `minVotingDays`. */
  votingDays: { default: 7, min: 2, max: LONGEST_TERM_DAYS },
  /** «Самый короткий срок голосования, дней» */
  minVotingDays: { default: 2, min: 2, max: 30 },
  /** «Время подумать над ответом, дней» */
  reactionDays: { default: 2, min: 1, max: 30 },
  /** «Наименьшее число голосующих»: a single voter would approve alone. */
  minVoters: { default: 2, min: 2, max: 20 },
} as const satisfies Record<string, { default: number; min: number; max: number }>

export type ApprovalSettingName = keyof typeof APPROVAL_SETTINGS
export type ApprovalSettings = Record<ApprovalSettingName, number>

export const DEFAULT_APPROVAL_SETTINGS: ApprovalSettings = {
  votingDays: APPROVAL_SETTINGS.votingDays.default,
  minVotingDays: APPROVAL_SETTINGS.minVotingDays.default,
  reactionDays: APPROVAL_SETTINGS.reactionDays.default,
  minVoters: APPROVAL_SETTINGS.minVoters.default,
}
