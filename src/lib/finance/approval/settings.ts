/**
 * The numbers of the vote (spec 746 EARS-1047): their defaults and ranges, named
 * ONCE. The form, the server check, the rules text and the tests take them from
 * here; the CHECKs of `core.finance_approval_settings` repeat them in SQL, and
 * `tests/int/platform/finance-approval-schema.int.spec.ts` compares the two.
 *
 * Days are whole days of 24 hours (EARS-1027).
 */
export const APPROVAL_SETTINGS = {
  /** «Срок голосования по умолчанию, дней»; never below `minVotingDays`. */
  votingDays: { default: 7, min: 1, max: 60 },
  /** «Самый короткий срок голосования, дней» */
  minVotingDays: { default: 1, min: 1, max: 30 },
  /** «Время автора на ответ, дней» */
  replyDays: { default: 3, min: 1, max: 30 },
  /** «Время возражавшего на реакцию, дней» */
  reactionDays: { default: 2, min: 1, max: 30 },
  /** «Наименьшее число голосующих»: a single voter would approve alone. */
  minVoters: { default: 2, min: 2, max: 20 },
} as const satisfies Record<string, { default: number; min: number; max: number }>

export type ApprovalSettingName = keyof typeof APPROVAL_SETTINGS
export type ApprovalSettings = Record<ApprovalSettingName, number>

export const DEFAULT_APPROVAL_SETTINGS: ApprovalSettings = {
  votingDays: APPROVAL_SETTINGS.votingDays.default,
  minVotingDays: APPROVAL_SETTINGS.minVotingDays.default,
  replyDays: APPROVAL_SETTINGS.replyDays.default,
  reactionDays: APPROVAL_SETTINGS.reactionDays.default,
  minVoters: APPROVAL_SETTINGS.minVoters.default,
}
