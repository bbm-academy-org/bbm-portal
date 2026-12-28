import type {
  BudgetBoardBody,
  BudgetRoundBody,
} from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import type { LineId } from '@/lib/finance/approval/moves'
import { moscowDayEnd } from '@/lib/finance/approval/result'
import { markedName, untilWords } from '@/lib/finance/approval/words'
import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'

import { plural } from '../operations/operations-view'
import { longDate } from '../reports/budget/budget-view'
import { openBoard, UNDISTRIBUTED, type BoardState } from './board-view'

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
export type Standing = {
  word: string
  tone: Tone
  legend: string
  /** Money in force is painted deeper than an open article with a majority: both are green. */
  inForce?: true
}

const RUNNING: Record<NonNullable<ItemWire['state']>, Standing> = {
  majority: { word: 'Большинство есть', tone: 'pos', legend: 'Большинство есть' },
  replied: { word: 'Автор ответил', tone: 'warn', legend: 'Автор ответил на возражение' },
  objection: { word: 'Есть возражение', tone: 'neg', legend: 'Есть возражение' },
  no_majority: { word: 'Нет большинства', tone: 'quiet', legend: 'Нет большинства' },
}
const ACCEPTED: Standing = {
  word: 'Согласована',
  tone: 'pos',
  legend: 'В силе',
  inForce: true,
}
export const REFUSED: Standing = { word: 'Не согласована', tone: 'neg', legend: 'Не согласовано' }
const REMOVED: Standing = {
  word: 'Снята с голосования',
  tone: 'quiet',
  legend: 'Снято с голосования',
}
/** The order of the sums under the ribbon. */
const STANDINGS = [
  ACCEPTED,
  REFUSED,
  RUNNING.majority,
  RUNNING.replied,
  RUNNING.objection,
  RUNNING.no_majority,
]

/** Every article is at its own point: one is in force while the next still takes answers. */
export function standingOf({ status, state }: Pick<ItemWire, 'status' | 'state'>): Standing {
  switch (status) {
    case 'open':
      return RUNNING[state!]
    case 'accepted':
      return ACCEPTED
    case 'not_accepted':
      return REFUSED
    case 'removed':
      return REMOVED
  }
}

/** Over with something decided; a vote cancelled before that reads as it stood. */
export const hasResult = ({ open, state }: RoundWire) => !open && state !== 'withdrawn'

/** The articles that still take answers: every act of the vote is about these alone. */
export const openItems = ({ items }: Pick<RoundWire, 'items'>): ItemWire[] =>
  items.filter(({ status }) => status === 'open')

/** How much money is in each state (EARS-1014); a state nobody is in is left out. */
export function sumsByStanding({ items }: RoundWire): (Standing & { amount: bigint })[] {
  return STANDINGS.map((standing) => ({
    ...standing,
    amount: items
      .filter((item) => standingOf(item) === standing)
      .reduce((sum, { amount }) => sum + BigInt(amount), 0n),
  })).filter(({ amount }) => amount > 0n)
}

/**
 * «Не распределено» as the ribbon draws it, in a vote and in its result: the money of no article
 * at all. That of the articles left out is undistributed too, and they have their own segments.
 */
export const freeOf = ({ money }: Pick<RoundWire, 'money'>): bigint =>
  money === null ? 0n : BigInt(money.undistributed) - BigInt(money.leftOut)

/**
 * The result has the figure «Не распределено», which is all of that money (EARS-1035). Where it
 * has both parts, the free one goes by a name of its own, so that two sums never carry one name.
 */
export const freeName = (round: Pick<RoundWire, 'money' | 'open' | 'state'>): string =>
  !round.open &&
  round.state !== 'withdrawn' &&
  round.money !== null &&
  BigInt(round.money.leftOut) > 0n &&
  freeOf(round) > 0n
    ? 'Без статьи'
    : UNDISTRIBUTED

/**
 * The money a vote is about, or was when it ended: that of the articles still voted on, and after
 * the end that of the articles left out. `whole` is the total to name beside it, where that is
 * another sum and nothing of it is in force. Every place that tells what a vote is or was on
 * takes it from here (EARS-1014, 1035).
 */
export function onVote({ items, money }: Pick<RoundWire, 'items' | 'money'>): {
  sum: bigint
  count: number
  whole: bigint | null
} {
  const count = items.filter(({ status }) => status === 'open' || status === 'not_accepted').length
  if (money === null) return { sum: 0n, count, whole: null }
  const sum = BigInt(money.inVote) + BigInt(money.leftOut)
  const total = BigInt(money.total)
  return { sum, count, whole: sum === total || BigInt(money.inForce) > 0n ? null : total }
}

/** «Статей: 7, весь бюджет 1 200 000 ₽»: what stands under that sum. */
export const onVoteNote = (
  { count, whole }: Pick<ReturnType<typeof onVote>, 'count' | 'whole'>,
  text: (amount: bigint) => string,
): string => `Статей: ${count}${whole === null ? '' : `, весь бюджет ${text(whole)}`}`

/**
 * One version of the vote as the ribbon and the treemap read it: fixed amounts, one selection.
 * It is the article this reader has something to do about, else the first one in trouble. The
 * whole is always the total, also when an amount was lowered or taken out (EARS-1014, 1022).
 */
export function openRound(round: RoundWire): BoardState {
  const { items } = round
  const free = freeOf(round)
  const total = items.reduce((sum, { amount }) => sum + BigInt(amount), free)
  const board = openBoard({
    state: 'draft',
    version: '',
    total: total.toString(),
    undistributed: free.toString(),
    lines: items.map(({ categoryId, articleName, amount, note }) => ({
      categoryId,
      articleName,
      amount,
      note,
      archived: false,
    })),
  })
  const { reply, read } = turnsOf(round)
  const [turn] = [...reply, ...read]
  const shown = turn?.item ?? items.find((item) => standingOf(item).tone === 'neg')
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

export const isLifted = ({ lifting }: VoteWire): boolean => lifting !== null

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

export type VoterMark = {
  memberId: number
  /** With the mark of whoever is no active member any more (EARS-1023). */
  name: string
  left: boolean
  initials: string
  kind: MarkKind
}

export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  return (words.length > 1 ? words[0]![0]! + words[1]![0]! : name.slice(0, 2)).toUpperCase()
}

/** Who answered what, in the order of the voter list: the votes are named (EARS-1020). */
export function voterMarks(item: ItemWire, voters: readonly VoterWire[]): VoterMark[] {
  return voters.map(({ memberId, name, left }) => {
    const vote = currentVote(item, memberId)
    const kind = vote === null ? 'silent' : isLifted(vote) ? 'lifted' : vote.answer
    return { memberId, name: markedName({ name, left }), left, initials: initialsOf(name), kind }
  })
}

/**
 * Who has not answered an open article that lacks votes (EARS-1045): the reader first and as
 * «вы», and apart from them whoever left (EARS-1023).
 */
export const silentNames = ({ waiting }: Pick<ItemWire, 'waiting'>, reader: number | null) => {
  const silent = waiting?.silent ?? []
  const others = silent.filter(({ memberId }) => memberId !== reader)
  const names = (left: boolean) =>
    others.filter((voter) => voter.left === left).map(({ name }) => name)
  return {
    active: others.length < silent.length ? ['вы', ...names(false)] : names(false),
    gone: names(true),
  }
}

/** So many names fit where there is little room; one more is shown rather than counted. */
const NAMED = 3
export const namedAtOnce = (names: readonly string[]): number =>
  names.length > NAMED + 1 ? NAMED : names.length

// ── objections, replies and wishes ───────────────────────────────────────────

export type Thread = { item: ItemWire; vote: VoteWire }
/** One thing said after an objection: a reply to it, or «Снимаю возражение». */
export type Said =
  | { kind: 'reply'; id: number; at: string; memberId: number; name: string; body: string }
  | { kind: 'lift'; id: number; at: string; memberId: number; name: string }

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
 * The open articles an objection holds, by whose word it is now (EARS-1027). One with several
 * objections may wait for both.
 */
export function awaitedOf(round: RoundWire): { author: ItemWire[]; objector: ItemWire[] } {
  const heldBy = (whose: 'reply' | 'reconsider') =>
    round.items.filter(({ waiting }) => waiting !== null && waiting[whose].length > 0)
  return { author: heldBy('reply'), objector: heldBy('reconsider') }
}

/** How many of the articles that still take answers this reader has not answered. */
export const unansweredBy = (round: RoundWire, memberId: number | null): number =>
  openItems(round).filter((item) => currentVote(item, memberId) === null).length

export type TurnWire = RoundWire['turns'][number]
export type Turns = Record<'reply' | 'read' | 'since', Thread[]>

/**
 * The objections the vote waits for this very reader about (EARS-1027, 1045): a reply, which has
 * no deadline, a second look at their own, the first to run out first, and one raised after
 * their yes. Whose turn it is comes with the read.
 */
export function turnsOf(round: RoundWire): Turns {
  const threads = new Map(threadsOf(round).map((thread) => [thread.vote.id, thread]))
  const of = (kind: TurnWire['kind']) =>
    round.turns
      .filter((turn) => turn.kind === kind)
      .flatMap(({ voteIds }) => voteIds.flatMap((id) => threads.get(id) ?? []))
  return { reply: of('reply'), read: of('reconsider'), since: of('objection_since') }
}

/**
 * The state of one objection, never of its article: another one may hold the article while this
 * one has been answered (EARS-1027). `line` is what the word does not say.
 */
export function objectionState(
  { item, vote }: Thread,
  reader: number | null,
): { word: string; tone: Tone; line: string | null } {
  const { objection, replies } = vote
  if (isLifted(vote)) return { word: 'Снято', tone: 'quiet', line: null }
  const open = item.status === 'open'
  if (objection === null) return { word: 'Не учитывается', tone: 'quiet', line: null }
  if (objection.status === 'no_reply') {
    return { word: open ? objection.next : 'Осталось без ответа', tone: 'neg', line: null }
  }
  if (objection.status === 'replied' || item.status === 'not_accepted') {
    const own = replies.at(-1)?.author.id === reader
    return {
      word: own ? 'Вы ответили' : 'Автор ответил',
      tone: open ? 'warn' : 'quiet',
      line: open ? objection.next : null,
    }
  }
  return open
    ? { word: 'Ответ дан', tone: 'quiet', line: objection.next }
    : { word: 'Решило большинство', tone: 'quiet', line: null }
}

/** An objection to a former amount: it is told by name and counts no more (EARS-1022). */
export type FormerObjection = { item: ItemWire; objection: ItemWire['earlierObjections'][number] }

export const formerObjectionsOf = ({ items }: RoundWire): FormerObjection[] =>
  items.flatMap((item) => item.earlierObjections.map((objection) => ({ item, objection })))

/** The last answer this reader gave to a former amount, while the present one has none. */
export function askedAgain(item: ItemWire, memberId: number | null): VoteWire | null {
  if (item.status !== 'open' || currentVote(item, memberId) !== null) return null
  for (const { votes } of [...item.earlier].reverse()) {
    const vote = votes.find((one) => one.current && one.memberId === memberId)
    if (vote !== undefined) return vote
  }
  return null
}

/**
 * Whoever answered in the vote at all: `now` where an answer to an amount of today counted, else
 * `former`, for answers given only to amounts changed since (EARS-1022).
 */
export function answeredIn({ items }: Pick<RoundWire, 'items'>): Map<number, 'now' | 'former'> {
  const answered = new Map<number, 'now' | 'former'>()
  for (const { memberId } of items.flatMap(({ earlier }) => earlier.flatMap(({ votes }) => votes)))
    answered.set(memberId, 'former')
  for (const { memberId } of items.flatMap(({ votes }) => votes)) answered.set(memberId, 'now')
  return answered
}

export const wishesOf = ({ items }: RoundWire) =>
  items.flatMap((item) =>
    withWords(
      item,
      item.votes.filter(({ current, answer }) => current && answer === 'yes_with_wish'),
    ),
  )

/**
 * What no longer counts and stays in view: what was said before the voter answered anew, and
 * every other answer to a former amount, which `amount` names (EARS-1020, 1022).
 */
export const replacedOf = ({ items }: RoundWire): (Thread & { amount: string | null })[] =>
  items.flatMap((item) => {
    const shown = new Set(item.earlierObjections.map(({ voteId }) => voteId))
    return [
      ...item.earlier.flatMap(({ amount, votes }) =>
        votes
          .filter(({ id, current, comment }) => !shown.has(id) && (current || comment !== null))
          .map((vote) => ({ item, vote, amount })),
      ),
      ...item.votes
        .filter(({ current, comment }) => !current && comment !== null)
        .map((vote) => ({ item, vote, amount: null })),
    ]
  })

export function saidAfter({
  memberId,
  name,
  replies,
  lifting,
}: Pick<VoteWire, 'memberId' | 'name' | 'replies' | 'lifting'>): Said[] {
  return [
    ...replies.map(({ id, author, body, repliedAt }) => ({
      kind: 'reply' as const,
      id,
      at: repliedAt,
      memberId: author.id,
      name: author.name,
      body,
    })),
    ...(lifting === null
      ? []
      : [{ kind: 'lift' as const, id: lifting.id, at: lifting.liftedAt, memberId, name }]),
  ].sort((a, b) => a.at.localeCompare(b.at))
}

// ── days and moments ─────────────────────────────────────────────────────────

/** «до 18:00 24 декабря» or «до конца 24 декабря», Moscow. */
export const untilText = (moment: string): string => untilWords(new Date(moment))

const MOSCOW_MS = 3 * 60 * 60 * 1000
const moscow = (moment: string) => new Date(new Date(moment).getTime() + MOSCOW_MS).toISOString()

/** The last day of the term of one article, null where it is that of the vote (EARS-1022). */
export function ownTerm(
  { status, termEndsAt }: Pick<ItemWire, 'status' | 'termEndsAt'>,
  { deadlineOn }: Pick<RoundWire, 'deadlineOn'>,
): string | null {
  if (status !== 'open' || termEndsAt === null) return null
  const day = moscow(new Date(Date.parse(termEndsAt) - 1).toISOString()).slice(0, 10)
  return day === deadlineOn ? null : day
}

/** Who changed the amount inside the vote, when and why (EARS-1022). */
export function changeText({
  putAt,
  changeReason,
  changedBy,
  status,
}: Pick<ItemWire, 'putAt' | 'changeReason' | 'changedBy' | 'status'>): string | null {
  if (changeReason === null) return null
  const day = dayText(moscow(putAt).slice(0, 10))
  const what = status === 'removed' ? 'Снята с голосования' : 'Новая сумма с'
  const who = changedBy === null ? '' : `, ${changedBy}`
  return `${what} ${day}${who}. Причина: ${changeReason}`
}

/** «21 декабря» */
export const dayText = (day: string): string => longDate(day).slice(0, -5)

export const momentText = (moment: string): string =>
  `${longDate(moscow(moment).slice(0, 10))}, ${moscow(moment).slice(11, 16)}`

export const daysText = (days: number): string => `${days} ${plural(days, 'день', 'дня', 'дней')}`

/** How long the term still runs, in Moscow days: the last one is a whole day. Null once over. */
export function daysLeftText(asOf: string, deadlineOn: string): string | null {
  const days = Math.round(
    (Date.parse(deadlineOn) - Date.parse(moscow(asOf).slice(0, 10))) / 86_400_000,
  )
  if (days < 0) return null
  return days === 0
    ? 'Сегодня последний день'
    : `${plural(days, 'Остался', 'Осталось', 'Осталось')} ${daysText(days)}`
}

/** The days the open articles with a new amount have as their own terms, each once, in order. */
const ownTermDays = (round: Pick<RoundWire, 'items' | 'deadlineOn'>): string[] =>
  [...new Set(round.items.flatMap((item) => ownTerm(item, round) ?? []))].sort()

/**
 * The term to name above the vote: the one that still runs for an article people answer now.
 * That of the vote comes first; it is not moved (EARS-1017), so the term of an article with a
 * new amount (EARS-1022) is said to be that article's.
 */
export function termOf(
  round: Pick<RoundWire, 'items' | 'deadlineOn'>,
  asOf: string,
): { runs: boolean; day: string; note: string } {
  const { deadlineOn } = round
  const own = ownTermDays(round)
  const ofVote = openItems(round).some((item) => ownTerm(item, round) === null)
  const left = daysLeftText(asOf, deadlineOn)
  if (own.length === 0 || (ofVote && left !== null)) {
    return { runs: left !== null, day: deadlineOn, note: left ?? 'Голосование идёт дальше' }
  }
  const whose = (days: readonly string[]) => {
    const { length } = round.items.filter((item) => days.includes(ownTerm(item, round) ?? ''))
    return length === 1 ? 'статье' : 'статьям'
  }
  const running = own.filter((day) => daysLeftText(asOf, day) !== null)
  const [day] = running
  if (day !== undefined) {
    const words = running.length === 1 ? 'По' : 'Ближайший по'
    const rest = daysLeftText(asOf, day)!.toLowerCase()
    return { runs: true, day, note: `${words} ${whose(running)} с новой суммой, ${rest}` }
  }
  if (ofVote) return { runs: false, day: deadlineOn, note: 'Голосование идёт дальше' }
  return {
    runs: false,
    day: own.at(-1)!,
    note: `По ${whose(own)} с новой суммой, голосование идёт дальше`,
  }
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
  minVotingDays: { label: 'Самый короткий срок голосования', text: daysText },
  maxVotingDays: { label: 'Самый длинный срок голосования', text: daysText },
  reactionDays: { label: 'Время подумать над ответом', text: daysText },
  minVoters: {
    label: 'Голосующих не меньше',
    text: (value) => `${value} ${plural(value, 'человек', 'человека', 'человек')}`,
  },
}

export type SettingLine = { name: SettingName; label: string; value: string; today: string | null }

/**
 * The first day an administrator may cancel an open vote too (EARS-1021). Null where there is
 * none: with the budget's last day the vote is over (EARS-1023), so from then on nobody cancels it.
 */
function administratorCancelsFrom({ open, usualTermEndsAt, endsOn }: RoundWire): string | null {
  const cancellable = open && Date.parse(usualTermEndsAt) < moscowDayEnd(endsOn).getTime()
  return cancellable ? dayText(moscow(usualTermEndsAt).slice(0, 10)) : null
}

/** Who may cancel an open vote, for a reader who may not (EARS-1021). */
export function whoCancels(round: RoundWire, asOf: string): string {
  const from = administratorCancelsFrom(round)
  const may = 'Отменить голосование может автор бюджета'
  if (from === null) return `${may}.`
  return Date.parse(asOf) < Date.parse(round.usualTermEndsAt)
    ? `${may}, а с ${from} и администратор.`
    : `${may} или администратор.`
}

/** The days of this very vote: they come before the settings it keeps. */
export function ownDays(round: RoundWire, asOf: string) {
  const { openedAt, deadlineOn, open, overAt } = round
  const termEnd = moscowDayEnd(deadlineOn).getTime()
  const wentOn = open
    ? Date.parse(asOf) >= termEnd
    : overAt !== null && Date.parse(overAt) > termEnd
  const cancelsFrom = administratorCancelsFrom(round)
  const own = ownTermDays(round)
  return [
    { label: 'Первый день голосования', value: dayText(moscow(openedAt).slice(0, 10)) },
    {
      label: 'Срок голосования до',
      value: `${dayText(deadlineOn)}${wentOn ? `, голосование ${open ? 'идёт' : 'шло'} и после срока` : ''}`,
    },
    ...(own.length > 0
      ? [{ label: 'По статьям с новой суммой до', value: own.map(dayText).join(', ') }]
      : []),
    ...(cancelsFrom === null
      ? []
      : [{ label: 'Администратор может отменить с', value: cancelsFrom }]),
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
