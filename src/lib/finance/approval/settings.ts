/**
 * The numbers of the vote (spec 746 EARS-1047): their names, defaults and ranges, and what
 * a set of them has to agree on, each said ONCE. The form, the server check, the rules text
 * and the tests take them from here; the CHECKs of `core.finance_approval_settings` repeat
 * them in SQL, and `tests/int/platform/finance-approval-schema.int.spec.ts` compares the two.
 *
 * Pure: a client component imports this file. Days are whole days of 24 hours (EARS-1027).
 */

/** In the order of the form. */
export const APPROVAL_SETTINGS = {
  votingDays: { label: 'Срок голосования по умолчанию, дней', default: 7, min: 2, max: 180 },
  minVotingDays: { label: 'Самый короткий срок голосования, дней', default: 2, min: 2, max: 30 },
  /** The longest term an author may choose, for every kind of proposal (EARS-1017). */
  maxVotingDays: { label: 'Самый длинный срок голосования, дней', default: 60, min: 2, max: 180 },
  reactionDays: { label: 'Время подумать над ответом, дней', default: 2, min: 1, max: 30 },
  /** A single voter would approve alone. */
  minVoters: { label: 'Наименьшее число голосующих', default: 2, min: 2, max: 20 },
} as const satisfies Record<string, { label: string; default: number; min: number; max: number }>

export type ApprovalSettingName = keyof typeof APPROVAL_SETTINGS
export type ApprovalSettings = Record<ApprovalSettingName, number>

export const APPROVAL_SETTING_NAMES = Object.keys(APPROVAL_SETTINGS) as ApprovalSettingName[]

export const DEFAULT_APPROVAL_SETTINGS: ApprovalSettings = {
  votingDays: APPROVAL_SETTINGS.votingDays.default,
  minVotingDays: APPROVAL_SETTINGS.minVotingDays.default,
  maxVotingDays: APPROVAL_SETTINGS.maxVotingDays.default,
  reactionDays: APPROVAL_SETTINGS.reactionDays.default,
  minVoters: APPROVAL_SETTINGS.minVoters.default,
}

/** Why a set of values is refused, and every field it is about. */
export type SettingsProblem = { fields: ApprovalSettingName[]; text: string }

const quoted = (name: ApprovalSettingName) => `«${APPROVAL_SETTINGS[name].label}»`

/** The three terms keep their order: each pair is «at most». */
const ORDER = [
  ['minVotingDays', 'votingDays'],
  ['votingDays', 'maxVotingDays'],
  // Follows from the two above, and is told by itself only when the usual term is unusable.
  ['minVotingDays', 'maxVotingDays'],
] as const satisfies readonly (readonly [ApprovalSettingName, ApprovalSettingName])[]

/**
 * Everything wrong with the values (EARS-1047 item 2); empty when they may be saved. A field
 * outside its range is told about its range alone, not compared with the others.
 */
export function settingsProblems(
  values: Readonly<Partial<Record<ApprovalSettingName, unknown>>>,
): SettingsProblem[] {
  const usable: Partial<ApprovalSettings> = {}
  const problems: SettingsProblem[] = []
  for (const name of APPROVAL_SETTING_NAMES) {
    const value = values[name]
    const { min, max } = APPROVAL_SETTINGS[name]
    if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max) {
      usable[name] = value
    } else {
      problems.push({ fields: [name], text: `${quoted(name)} — целое число от ${min} до ${max}.` })
    }
  }
  const disagreeing = ORDER.filter(([less, more]) => {
    const [a, b] = [usable[less], usable[more]]
    return a !== undefined && b !== undefined && a > b
  })
  const told =
    usable.votingDays === undefined
      ? disagreeing
      : disagreeing.filter(([less, more]) => less === 'votingDays' || more === 'votingDays')
  for (const [less, more] of told) {
    problems.push({
      fields: [less, more],
      text:
        `${quoted(less)} (${usable[less]}) не может быть больше, чем ` +
        `${quoted(more)} (${usable[more]}).`,
    })
  }
  return problems
}

/** Where votes are opened, and how many may vote there today. */
export type VotingPlace = { name: string; voters: number }

/** The places where no new vote could open with this smallest number (EARS-1047 item 3). */
export const placesShortOfVoters = (
  places: readonly VotingPlace[],
  minVoters: number,
): VotingPlace[] => places.filter(({ voters }) => voters < minVoters)
