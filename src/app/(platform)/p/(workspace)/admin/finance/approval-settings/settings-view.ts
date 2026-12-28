/**
 * The form of the settings of the vote in words and values — spec 746 EARS-1047 (#771). Pure.
 * What is refused is decided in `@/lib/finance/approval/settings`, for the form and the server.
 */
import {
  APPROVAL_SETTING_NAMES,
  APPROVAL_SETTINGS,
  DEFAULT_APPROVAL_SETTINGS,
  placesShortOfVoters,
  settingsProblems,
  type ApprovalSettingName,
  type ApprovalSettings,
  type VotingPlace,
} from '@/lib/finance/approval/settings'
import type { ApprovalSettingsRecord } from '@/lib/finance/approval/settings-contract'

/** As typed. */
export type SettingsEntry = Record<ApprovalSettingName, string>

export const entryOf = (values: ApprovalSettings): SettingsEntry => ({
  votingDays: String(values.votingDays),
  minVotingDays: String(values.minVotingDays),
  maxVotingDays: String(values.maxVotingDays),
  reactionDays: String(values.reactionDays),
  minVoters: String(values.minVoters),
})

/** Null for anything but digits: an empty field, a fraction, a sign. */
const whole = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed) : null)

export type ReadEntry =
  { values: ApprovalSettings } | { errors: Partial<Record<ApprovalSettingName, string>> }

/** The values, or what to say under each field; fields that disagree both say it. */
export function readEntry(entry: SettingsEntry): ReadEntry {
  const values = Object.fromEntries(
    APPROVAL_SETTING_NAMES.map((name) => [name, whole(entry[name])]),
  ) as Record<ApprovalSettingName, number | null>
  const errors: Partial<Record<ApprovalSettingName, string>> = {}
  for (const { fields, text } of settingsProblems(values)) {
    for (const name of fields) errors[name] = errors[name] ? `${errors[name]} ${text}` : text
  }
  return Object.keys(errors).length > 0 ? { errors } : { values: values as ApprovalSettings }
}

export function rangeText(name: ApprovalSettingName): string {
  const { default: usual, min, max } = APPROVAL_SETTINGS[name]
  return `По умолчанию ${usual}, можно от ${min} до ${max}.`
}

/** Where no new vote could open with the number typed; null when there is nothing to say. */
export function shortageText(
  places: readonly VotingPlace[],
  typed: string,
): { title: string; detail: string } | null {
  const minVoters = whole(typed)
  const { min, max } = APPROVAL_SETTINGS.minVoters
  if (minVoters === null || minVoters < min || minVoters > max) return null
  const short = placesShortOfVoters(places, minVoters)
  if (short.length === 0) return null
  return {
    title: `Новое голосование не откроется: ${short.map(({ name }) => name).join(', ')}`,
    detail:
      `Сегодня голосовать могут: ${short.map(({ name, voters }) => `${name} — ${voters}`).join(', ')}. ` +
      `Нужно не меньше ${minVoters}. Это предупреждение, а не запрет: открытые голосования и принятые ` +
      'суммы не изменятся, а новое голосование откроется, когда голосующих станет достаточно.',
  }
}

const MOMENT = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
})

export function lastChangeText({ changed, values }: ApprovalSettingsRecord): string {
  if (changed !== null) {
    return `Последнее изменение: ${changed.by}, ${MOMENT.format(new Date(changed.at))} по Москве.`
  }
  const asGiven = APPROVAL_SETTING_NAMES.every(
    (name) => values[name] === DEFAULT_APPROVAL_SETTINGS[name],
  )
  return asGiven
    ? 'Сейчас действуют значения по умолчанию.'
    : 'Кто менял настройки последним, не записано.'
}
