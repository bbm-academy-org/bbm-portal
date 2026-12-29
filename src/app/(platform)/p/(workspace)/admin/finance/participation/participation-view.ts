/** «Роли в проектах» in words and states — spec 748 §F (issue #760). Pure. */
import {
  EARLIEST_DAY,
  FINANCE_PARTICIPATION_LABELS,
  FINANCE_VOTING_KINDS,
  LATEST_DAY,
} from '@/lib/finance/participation/kinds'
import type {
  ParticipationPage,
  ParticipationRecord,
} from '@/lib/finance/participation/page-contract'

export type ParticipationKind = ParticipationRecord['kind']

export const votes = (kind: ParticipationKind) =>
  (FINANCE_VOTING_KINDS as readonly ParticipationKind[]).includes(kind)

export const DEFAULT_BASIS = 'Решение администратора портала'

const DAY = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
/** A calendar day, whatever the time zone of the browser. */
export const dayText = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`))
/** The same at the end of a sentence: «г.» brings its own full stop. */
const dayAtEnd = (day: string) => `${dayText(day).replace(/\.$/, '')}.`

const MOMENT = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
})
const signed = ({ by, at }: { by: string | null; at: string }) =>
  `${by ?? 'автор не записан'}, ${MOMENT.format(new Date(at))}`

export type RecordState = 'current' | 'upcoming' | 'ended' | 'cancelled'

export function stateOf(record: ParticipationRecord, day: string): RecordState {
  if (record.cancelled !== null) return 'cancelled'
  if (record.endsOn !== null && record.endsOn < day) return 'ended'
  return record.startsOn > day ? 'upcoming' : 'current'
}

const byName = (a: ParticipationRecord, b: ParticipationRecord) =>
  a.member.name.localeCompare(b.member.name, 'ru') ||
  a.startsOn.localeCompare(b.startsOn) ||
  a.id - b.id
const touchedAt = ({ entered, changed }: ParticipationRecord) => (changed ?? entered).at

/** What counts now or later, by name; and the rest, the last one touched first. */
export function splitRecords(records: readonly ParticipationRecord[], day: string) {
  const isPast = (record: ParticipationRecord) =>
    ['ended', 'cancelled'].includes(stateOf(record, day))
  return {
    live: records.filter((record) => !isPast(record)).sort(byName),
    past: records
      .filter(isPast)
      .sort((a, b) => touchedAt(b).localeCompare(touchedAt(a)) || b.id - a.id),
  }
}

/** What this one record does to the vote; the person may hold another that gives it. */
export function voteText(record: ParticipationRecord, day: string): string {
  if (!votes(record.kind)) return 'голоса не даёт'
  if (!record.member.active) return 'голоса не даёт: больше не участник BBM'
  const state = stateOf(record, day)
  if (state === 'upcoming') return 'даст голос с первого дня'
  return state === 'current' ? 'даёт голос' : 'голоса не даёт'
}

export const periodText = ({ startsOn, endsOn }: ParticipationRecord) => ({
  from: `с ${dayText(startsOn)}`,
  to: endsOn === null ? 'без последнего дня' : `по ${dayText(endsOn)} включительно`,
})

/** Who did what to the record and when, the first act first (EARS-1143). */
export function historyLines(record: ParticipationRecord): string[] {
  const lines = [`Внесена: ${signed(record.entered)}`]
  if (record.changed !== null) {
    const act = record.cancelled === null ? 'Последний день указан' : 'Отменена'
    lines.push(`${act}: ${signed(record.changed)}`)
  }
  return lines
}

const PLURAL = new Intl.PluralRules('ru')
function mayVote(count: number): string {
  const form = PLURAL.select(count)
  return `${form === 'one' ? 'может' : 'могут'} голосовать ${count} ${form === 'few' ? 'человека' : 'человек'}`
}

/** Who may vote today, and what is wrong when they are too few (EARS-1142). */
export function votersText(
  voters: readonly string[],
  minVoters: number,
): { today: string; shortage: string | null } {
  return {
    today:
      voters.length === 0
        ? 'Сегодня голосовать некому.'
        : `Сегодня ${mayVote(voters.length)}: ${voters.join(', ')}.`,
    shortage:
      voters.length >= minVoters
        ? null
        : `Голосование не откроется: нужно не меньше ${minVoters} с правом голоса.`,
  }
}

export const addedText = (name: string, kind: ParticipationKind, from: string) =>
  `${name} — ${FINANCE_PARTICIPATION_LABELS[kind].toLowerCase()} с ${dayText(from)}`

export type SharedNames = ReadonlySet<string>

/** The names that belong to more than one person among those the page knows of. */
export function sharedNames({ members, projects }: ParticipationPage): SharedNames {
  const people = [
    ...members,
    ...projects.flatMap(({ records }) => records.map(({ member }) => member)),
  ]
  const first = new Map<string, string>()
  const shared = new Set<string>()
  for (const { name, email } of people) {
    if ((first.get(name) ?? email) !== email) shared.add(name)
    first.set(name, email)
  }
  return shared
}

/** The name, with the sign-in address only where the name alone does not say who it is. */
export const personText = (
  { name, email }: { name: string; email: string },
  shared: SharedNames,
) => (shared.has(name) ? `${name}, ${email}` : name)

// ── what a field says before anything is sent (EARS-1146) ────────────────────

/** A rule of a field in its own words, for the schema of the form. */
export const whenProblem =
  (problemOf: (value: string) => string | null) =>
  (value: string, { addIssue }: { addIssue: (message: string) => void }) => {
    const problem = problemOf(value)
    if (problem !== null) addIssue(problem)
  }

export function dayProblem(day: string): string | null {
  if (day === '') return 'Укажите день.'
  return day < EARLIEST_DAY || day > LATEST_DAY
    ? `Проверьте год: день — с ${dayText(EARLIEST_DAY)} по ${dayAtEnd(LATEST_DAY)}`
    : null
}

export function lastDayProblem(day: string, startsOn: string): string | null {
  return (
    dayProblem(day) ??
    (day < startsOn ? `Последний день не может быть раньше первого, ${dayAtEnd(startsOn)}` : null)
  )
}
