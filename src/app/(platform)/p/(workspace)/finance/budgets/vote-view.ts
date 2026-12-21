import type {
  BudgetBoardBody,
  BudgetRoundBody,
} from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import type { LineId } from '@/lib/finance/approval/moves'
import { untilWords } from '@/lib/finance/approval/words'
import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'

import { plural } from '../operations/operations-view'
import { longDate } from '../reports/budget/budget-view'
import { openBoard, type BoardState } from './board-view'

/**
 * The vote and its result without their markup — spec 746 §B, §C (issue #769): the words and
 * the colours of what the read says. What is accepted, why, until when and who may do what
 * comes from the server; nothing here decides it again.
 */
export type RoundWire = BudgetRoundBody['round']
export type ItemWire = RoundWire['items'][number]
export type VoteWire = ItemWire['votes'][number]
export type VoterWire = RoundWire['voters'][number]
export type RightsWire = BudgetBoardBody['rights']
export type PreviewWire = NonNullable<BudgetBoardBody['preview']>
export type SettingsWire = BudgetBoardBody['settings']
export type SettingName = keyof SettingsWire
export type Answer = VoteWire['answer']

export const lineOf = ({ categoryId }: Pick<ItemWire, 'categoryId'>): LineId =>
  categoryId ?? 'reserve'

// ── the state of an article ──────────────────────────────────────────────────

/** A colour that goes with a word, never without one. */
export type Tone = 'pos' | 'warn' | 'neg' | 'quiet'
export type Standing = { word: string; tone: Tone; legend: string }

const RUNNING: Record<ItemWire['state'], Standing> = {
  majority: { word: 'Большинство есть', tone: 'pos', legend: 'Большинство есть' },
  replied: { word: 'Автор ответил', tone: 'warn', legend: 'Автор ответил на возражение' },
  objection: { word: 'Есть возражение', tone: 'neg', legend: 'Есть возражение' },
  no_majority: { word: 'Нет большинства', tone: 'quiet', legend: 'Не хватает голосов' },
}
const ACCEPTED: Standing = { word: 'Согласована', tone: 'pos', legend: 'Согласовано, в силе' }
export const REFUSED: Standing = { word: 'Не согласована', tone: 'neg', legend: 'Не согласовано' }
const NO_RESULT: Standing = { word: 'Без итога', tone: 'quiet', legend: 'Без итога' }
/** The order of the sums under the ribbon. */
const STANDINGS = [
  ACCEPTED,
  REFUSED,
  RUNNING.majority,
  RUNNING.replied,
  RUNNING.objection,
  RUNNING.no_majority,
  NO_RESULT,
]

export function standingOf(item: ItemWire, stage: RoundWire['stage']): Standing {
  if (stage === 'withdrawn') return NO_RESULT
  if (item.accepted !== null) return item.accepted ? ACCEPTED : REFUSED
  return RUNNING[item.state]
}

/** How much money is in each state (EARS-1014); a state nobody is in is left out. */
export function sumsByStanding({ items, stage }: RoundWire): (Standing & { amount: bigint })[] {
  return STANDINGS.map((standing) => ({
    ...standing,
    amount: items
      .filter((item) => standingOf(item, stage) === standing)
      .reduce((sum, { amount }) => sum + BigInt(amount), 0n),
  })).filter(({ amount }) => amount > 0n)
}

/**
 * The frozen version as the ribbon and the treemap read it: fixed amounts, one selection. It
 * is the article this reader has something to do about, else the first one in trouble.
 */
export function openRound(round: RoundWire, rights: RightsWire): BoardState {
  const { items, stage } = round
  const total = items.reduce((sum, { amount }) => sum + BigInt(amount), 0n)
  const board = openBoard({
    state: 'draft',
    version: '',
    total: total.toString(),
    undistributed: '0',
    lines: items.map(({ categoryId, articleName, amount, note }) => ({
      categoryId,
      articleName,
      amount,
      note,
      archived: false,
    })),
  })
  const { reply, judge, lift } = turnsOf(round, rights)
  const [turn] = [...reply, ...judge, ...lift]
  const shown = turn?.item ?? items.find((item) => standingOf(item, stage).tone === 'neg')
  return shown === undefined ? board : { ...board, selected: lineOf(shown) }
}

// ── the answers ──────────────────────────────────────────────────────────────

export const ANSWERS: readonly Answer[] = ['yes', 'yes_with_wish', 'objection', 'abstention']
export const ANSWER_WORDS: Record<Answer, string> = {
  yes: 'Согласен',
  yes_with_wish: 'Согласен, есть пожелание',
  objection: 'Возражаю',
  abstention: 'Воздерживаюсь',
}

/** An answer that needs words (EARS-1018). */
export const needsWords = (answer: Answer): answer is 'yes_with_wish' | 'objection' =>
  answer === 'yes_with_wish' || answer === 'objection'

export const isLifted = ({ reactions }: VoteWire): boolean =>
  reactions.some(({ kind }) => kind === 'objection_withdrawn')

export const currentVote = (item: ItemWire, memberId: number | null): VoteWire | null =>
  item.votes.find((vote) => vote.current && vote.memberId === memberId) ?? null

export type MarkKind = Answer | 'lifted' | 'silent'
export const MARKS: Record<MarkKind, { sign: string; word: string; tone: Tone }> = {
  yes: { sign: '✓', word: 'согласен', tone: 'pos' },
  yes_with_wish: { sign: '✓+', word: 'согласен, есть пожелание', tone: 'pos' },
  objection: { sign: '✕', word: 'возражает', tone: 'neg' },
  lifted: { sign: '↺', word: 'возражение снято', tone: 'quiet' },
  abstention: { sign: '–', word: 'воздерживается', tone: 'quiet' },
  silent: { sign: '·', word: 'нет ответа', tone: 'quiet' },
}

export type VoterMark = { memberId: number; name: string; initials: string; kind: MarkKind }

export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : name.slice(0, 2)).toUpperCase()
}

/** Who answered what, in the order of the voter list: the votes are named (EARS-1020). */
export function voterMarks(item: ItemWire, voters: readonly VoterWire[]): VoterMark[] {
  return voters.map(({ memberId, name }) => {
    const vote = currentVote(item, memberId)
    const kind = vote === null ? 'silent' : isLifted(vote) ? 'lifted' : vote.answer
    return { memberId, name, initials: initialsOf(name), kind }
  })
}

// ── objections, replies and wishes ───────────────────────────────────────────

export type Thread = { item: ItemWire; vote: VoteWire }
/** One thing said after an objection; `reject` is «Ответ не снимает возражение». */
export type Said =
  | { kind: 'reply'; id: number; at: string; memberId: number; name: string; body: string }
  | { kind: 'reject' | 'lift'; id: number; at: string; memberId: number; name: string }

const withWords = (item: ItemWire, votes: VoteWire[]): Thread[] =>
  votes.map((vote) => ({ item, vote }))

/** The objections that count, a lifted one too, in the order of the articles. */
export function threadsOf({ items }: RoundWire): Thread[] {
  return items.flatMap((item) =>
    withWords(
      item,
      item.votes.filter(({ current, answer }) => current && answer === 'objection'),
    ),
  )
}

/**
 * The articles the answering stage waits for, by whose word it is now (EARS-1028). One with
 * several objections may wait for both.
 */
export function awaitedOf({ items }: RoundWire): { author: ItemWire[]; objector: ItemWire[] } {
  const waitingFor = (side: 'author' | 'objector') =>
    items.filter(({ votes }) => votes.some(({ objection }) => objection?.awaits === side))
  return { author: waitingFor('author'), objector: waitingFor('objector') }
}

export type Turns = Record<'reply' | 'judge' | 'lift', Thread[]>

/**
 * What the round waits for from this very reader, the first to run out first: a reply, a word
 * about one, or, after a rejection and a further reply, the objection lifted (EARS-1027).
 */
export function turnsOf(round: RoundWire, rights: RightsWire): Turns {
  const waiting = (
    side: 'author' | 'objector',
    allowed: readonly number[],
    until: 'replyUntil' | 'rejectUntil',
  ) =>
    threadsOf(round)
      .filter(({ vote: { id, objection } }) => objection?.awaits === side && allowed.includes(id))
      .sort((a, b) =>
        (a.vote.objection![until] ?? '').localeCompare(b.vote.objection![until] ?? ''),
      )
  const rejected = ({ vote }: Thread) => vote.objection!.status === 'rejected'
  return {
    reply: waiting('author', rights.reply, 'replyUntil'),
    judge: waiting('objector', rights.lift, 'rejectUntil').filter((own) => !rejected(own)),
    lift: waiting('objector', rights.lift, 'replyUntil').filter(rejected),
  }
}

export const wishesOf = ({ items }: RoundWire) =>
  items.flatMap((item) =>
    withWords(
      item,
      item.votes.filter(({ current, answer }) => current && answer === 'yes_with_wish'),
    ),
  )

/** What was said before the voter answered anew: it no longer counts, and it stays in view. */
export const replacedOf = ({ items }: RoundWire) =>
  items.flatMap((item) =>
    withWords(
      item,
      item.votes.filter(({ current, comment }) => !current && comment !== null),
    ),
  )

export function saidAfter({ memberId, name, replies, reactions }: VoteWire): Said[] {
  return [
    ...replies.map(({ id, author, body, repliedAt }) => ({
      kind: 'reply' as const,
      id,
      at: repliedAt,
      memberId: author.id,
      name: author.name,
      body,
    })),
    ...reactions.map(({ id, kind, reactedAt }) => ({
      kind: kind === 'reply_rejected' ? ('reject' as const) : ('lift' as const),
      id,
      at: reactedAt,
      memberId,
      name,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at))
}

// ── days and moments ─────────────────────────────────────────────────────────

/** «до 18:00 24 декабря» or «до конца 24 декабря», Moscow. */
export const untilText = (moment: string): string => untilWords(new Date(moment))

const MOSCOW_MS = 3 * 60 * 60 * 1000
const moscow = (moment: string) => new Date(new Date(moment).getTime() + MOSCOW_MS).toISOString()

/** «21 декабря» */
export const dayText = (day: string): string => longDate(day).slice(0, -5)
/** The Moscow day a moment closes or falls on, and its time; null at the end of that day. */
export function dayAndTime(moment: string): { day: string; time: string | null } {
  const ends = moscow(moment).slice(11, 19) === '00:00:00'
  const day = ends ? new Date(new Date(moment).getTime() - 1).toISOString() : moment
  return {
    day: dayText(moscow(day).slice(0, 10)),
    time: ends ? null : moscow(moment).slice(11, 16),
  }
}

export const momentText = (moment: string): string =>
  `${longDate(moscow(moment).slice(0, 10))}, ${moscow(moment).slice(11, 16)}`

export const daysText = (days: number): string => `${days} ${plural(days, 'день', 'дня', 'дней')}`

/** How long the vote still runs, in Moscow days: the last one is a whole day. */
export function daysLeftText(asOf: string, deadlineOn: string): string {
  const days = Math.round(
    (Date.parse(deadlineOn) - Date.parse(moscow(asOf).slice(0, 10))) / 86_400_000,
  )
  if (days < 0) return 'Срок прошёл'
  return days === 0
    ? 'Сегодня последний день'
    : `${plural(days, 'Остался', 'Осталось', 'Осталось')} ${daysText(days)}`
}

// ── who votes, and the times of the proposal ─────────────────────────────────

/** «инвестор, соавтор»; for BBM as a whole a role is told with its project. */
export function rolesText(roles: VoterWire['roles'], ofOneProject: boolean): string {
  const told = roles.map(({ kind, projectName }) => {
    const role = FINANCE_PARTICIPATION_LABELS[kind].toLowerCase()
    return ofOneProject ? role : `${role} в «${projectName}»`
  })
  return [...new Set(told)].join(', ')
}

const SETTINGS: Record<SettingName, { label: string; text: (value: number) => string }> = {
  votingDays: { label: 'Срок, который предлагается при открытии', text: daysText },
  minVotingDays: { label: 'Голосование не короче', text: daysText },
  replyDays: { label: 'Автору бюджета на ответ', text: daysText },
  reactionDays: { label: 'Возражавшему на реакцию', text: daysText },
  minVoters: {
    label: 'Голосующих не меньше',
    text: (value) => `${value} ${plural(value, 'человек', 'человека', 'человек')}`,
  },
}

export type SettingLine = { name: SettingName; label: string; value: string; today: string | null }

/** The first and the last day of this very vote: they come before the settings it keeps. */
export function ownDays({ openedAt, deadlineOn, deadlineMoves }: RoundWire) {
  const from = deadlineMoves[0]?.from
  return [
    { label: 'Первый день голосования', value: dayText(moscow(openedAt).slice(0, 10)), note: null },
    {
      label: 'Последний день голосования',
      value: dayText(deadlineOn),
      note: from === undefined ? null : `был ${dayText(from)}, срок перенесли`,
    },
  ]
}

/** The times a proposal keeps; `today` where the settings have changed since (EARS-1048). */
export function settingLines(
  kept: SettingsWire,
  today: SettingsWire = kept,
  earlier: readonly SettingName[] = [],
): SettingLine[] {
  return (Object.keys(SETTINGS) as SettingName[]).map((name) => ({
    name,
    label: SETTINGS[name].label,
    value: SETTINGS[name].text(kept[name]),
    today: earlier.includes(name) ? SETTINGS[name].text(today[name]) : null,
  }))
}
