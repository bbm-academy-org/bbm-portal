/**
 * The reasons, the warnings and the history of a vote in words — spec 746 EARS-1029, 1031
 * (issues #769 and #788). Pure.
 *
 * The board prints these sentences and composes none of its own. What they say is
 * decided in `./result`; a moment is told in Moscow time.
 */
import type { ItemResult, ResultCause, StandingObjection, VoteFacts } from './result'
import type { ItemWait, Waiter } from './waiting'

const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000
const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

const dayWords = (moment: Date) => `${moment.getUTCDate()} ${MONTHS[moment.getUTCMonth()]}`

/** A calendar day as it is read: «8 марта». */
const calendarDay = (day: string) => dayWords(new Date(`${day}T00:00:00Z`))

/** «до конца 8 марта» for a midnight, which ends the day before it; else with the time. */
export function untilWords(moment: Date): string {
  const moscow = new Date(moment.getTime() + MOSCOW_OFFSET_MS)
  const time = moscow.toISOString().slice(11, 16)
  if (moscow.getTime() % (24 * 60 * 60 * 1000) !== 0) return `до ${time} ${dayWords(moscow)}`
  return `до конца ${dayWords(new Date(moscow.getTime() - 1))}`
}

const earlier = (a: Date, b: Date) => a.getTime() - b.getTime()
/** These moments as they are told, each once, the first one first. */
const distinct = (moments: readonly Date[]): string[] => [
  ...new Set([...moments].sort(earlier).map(untilWords)),
]

const quoted = (names: readonly string[]) => names.map((name) => `«${name}»`).join(', ')

// ── an article ───────────────────────────────────────────────────────────────

type Objection = Pick<StandingObjection, 'status' | 'reconsiderUntil'> & {
  /** The name of whoever objects. */
  objector: string
  /** It is the reader's own. */
  byReader: boolean
}
/** What tells why an article passed at its moment. */
type Passed = Pick<ItemResult, 'passedBy' | 'closedAt' | 'termEndsAt' | 'yes' | 'needed'> & {
  /** Every answer given to its amount, in order, the replaced ones too. */
  votes: readonly Pick<VoteFacts, 'id' | 'voterId' | 'answer'>[]
}
type Item = Passed &
  Pick<ItemResult, 'status' | 'state' | 'voters'> & {
    standing: readonly Objection[]
    /** The reader is the author of the budget. */
    authorReads: boolean
    /** The vote was cancelled; an article left out otherwise was so by the end of the period. */
    withdrawn: boolean
    /** Its term is not over yet. */
    termRuns: boolean
  }

/**
 * Why an article was accepted or left out or, while it is open, what it waits for. It stands under
 * the word of the state, so it never repeats it. Who has not answered is told beside it, from
 * `ItemWait`: that list may be long.
 */
export function itemReason(item: Item): string {
  switch (item.status) {
    case 'open':
      return waitingReason(item)
    case 'accepted':
      return `${passTitle(item)}. ${item.yes} из ${item.voters} за, ${objectionWords(item)}.`
    case 'not_accepted': {
      const what = item.withdrawn ? 'Голосование отменено' : 'Период бюджета закончился'
      return `${what} раньше, чем статья прошла: ${missingWords(item)}.`
    }
    case 'removed':
      return 'Автор снял статью с голосования.'
  }
}

/** The votes, and what an article that was left out had still been waiting for (EARS-1025). */
function missingWords({ yes, voters, needed, standing }: Item): string {
  const told = [`${yes} из ${voters} за`]
  if (yes < needed) told.push(`нужно ${needed}`)
  const unanswered = standing.filter(({ status }) => status === 'no_reply').length
  if (unanswered > 0) {
    told.push(
      `${unanswered === 1 ? 'возражение осталось' : 'возражения остались'} без ответа автора`,
    )
  } else if (standing.some(({ status }) => status === 'replied')) {
    told.push('время подумать над ответом тогда ещё не закончилось')
  } else if (yes >= needed) {
    told.push('срок голосования тогда ещё не закончился')
  }
  return told.join(', ')
}

function waitingReason(item: Item): string {
  const { standing, state, needed, yes, voters, authorReads, termEndsAt } = item
  const told: string[] = []
  const unanswered = standing.filter(({ status }) => status === 'no_reply')
  const replied = standing.filter(({ status }) => status === 'replied')
  if (unanswered.length > 0) {
    const whose = authorReads ? 'вашего ответа' : 'ответа автора'
    const what = unanswered.length === 1 ? 'возражение' : 'возражения'
    told.push(
      onlyReaders(unanswered)
        ? `Ждёт ${whose} на ваше возражение.`
        : `Ждёт ${whose} на ${what}: ${namesOf(unanswered)}.`,
    )
  } else if (replied.length > 0) {
    const until = distinct(replied.map(({ reconsiderUntil }) => reconsiderUntil!))
    if (onlyReaders(replied)) told.push(`Вы можете подумать над ответом ${until[0]}.`)
    else if (until.length === 1) {
      told.push(`Время подумать над ответом — ${until[0]}: ${namesOf(replied)}.`)
    } else {
      const each = [...replied]
        .sort((a, b) => earlier(a.reconsiderUntil!, b.reconsiderUntil!))
        .map((one) => `${namesOf([one])} ${untilWords(one.reconsiderUntil!)}`)
      told.push(`Время подумать над ответом: ${each.join(', ')}.`)
    }
  }
  if (yes < needed) {
    told.push(`Не хватает голосов: ${needed - yes}.`)
    if (yes * 2 === voters) told.push('Ровно половина — не большинство.')
  } else if (state === 'majority' && termEndsAt !== null) {
    const sooner = standing.length === 0 ? ', или раньше, если ответят все' : ''
    if (standing.length === 1) told.push('На возражение автор ответил.')
    if (standing.length > 1) told.push('На возражения автор ответил.')
    told.push(`Статья пройдёт в конце срока, ${untilWords(termEndsAt)}${sooner}.`)
    return told.join(' ')
  }
  // An item that passes when its term ends has just named it.
  if (item.termRuns && termEndsAt !== null) told.push(`Срок — ${untilWords(termEndsAt)}.`)
  return told.join(' ')
}

// ── whose word the vote waits for ────────────────────────────────────────────

/** The one mark of somebody who is not an active member any more (EARS-1023). */
export const LEFT = 'больше не участник'
export const LEFT_MANY = 'больше не участники'
export const markedName = ({ name, left }: Pick<Waiter, 'name' | 'left'>): string =>
  left ? `${name} (${LEFT})` : name

const TOO_FEW = 'Голосов действующих участников не хватит'

/**
 * Said once for all the items it holds for (EARS-1023); null when it holds for none. Whoever left
 * may have said yes to one of them and not to another, so then each names its own people.
 */
export function tooFewWords(
  items: readonly { articleName: string; wait: ItemWait }[],
): Told | null {
  const short = items.filter(({ wait }) => wait.tooFew)
  if (short.length === 0) return null
  const title = `${TOO_FEW}: ${quoted(short.map((item) => item.articleName))}`
  const anew = 'отменить голосование и открыть новое: список голосующих составят заново.'
  if (short.some(({ wait }) => wait.goneMayAgree.length === 0)) {
    return {
      title,
      detail: `Все, кто больше не участник, уже проголосовали «за». Выход один — ${anew}`,
    }
  }
  const articlesOf = new Map<string, string[]>()
  for (const { articleName, wait } of short) {
    const names = wait.goneMayAgree.map(({ name }) => name).join(', ')
    articlesOf.set(names, [...(articlesOf.get(names) ?? []), articleName])
  }
  const [[names], ...others] = [...articlesOf]
  const who =
    others.length === 0
      ? `: ${names}.`
      : `. ${[...articlesOf].map(([own, articles]) => `${quoted(articles)}: ${own}.`).join(' ')}`
  return {
    title,
    detail:
      `${short.length === 1 ? 'Статья пройдёт' : 'Эти статьи пройдут'}, только если «за» ` +
      `проголосует кто-то из тех, кто больше не участник${who} Другой выход — ${anew}`,
  }
}

const RUSSIAN = new Intl.PluralRules('ru')
/** «одна статья из 3», «2 статьи из 3»: what is said of some of the open articles alone. */
function someOf(count: number, open: number): string {
  const forms = { one: 'статья', few: 'статьи' } as Partial<Record<Intl.LDMLPluralRule, string>>
  const counted =
    count === 1 ? 'одна статья' : `${count} ${forms[RUSSIAN.select(count)] ?? 'статей'}`
  return `${counted} из ${open}`
}
/** «у одной статьи из 3», «у 2 статей из 3» */
function atSomeOf(count: number, open: number): string {
  const word = RUSSIAN.select(count) === 'one' ? 'статьи' : 'статей'
  return `у ${count === 1 ? 'одной' : count} ${word} из ${open}`
}
/** Added to a text that holds for `count` of the open articles; nothing where it is all of them. */
const ofArticles = (count: number, open: number) =>
  count === open ? '' : `: ${someOf(count, open)}`

/** The same in short, for the list of the budgets. */
export function tooFewLine(waits: readonly ItemWait[]): string | null {
  const { length } = waits.filter(({ tooFew }) => tooFew)
  return length === 0 ? null : `${TOO_FEW}${ofArticles(length, waits.length)}`
}

/** One line of the list: who, and what is waited for from them; null is about nobody. */
export type WaitLine = { who: string | null; what: string }

const NAMED = 3
const someNames = (waiters: readonly Waiter[], nameOf = markedName) => {
  const shown = waiters.slice(0, waiters.length > NAMED + 1 ? NAMED : waiters.length)
  const rest = waiters.length - shown.length
  return shown.map(nameOf).join(', ') + (rest > 0 ? ` и ещё ${rest}` : '')
}

/** Everybody once, in the order of their first item. */
const once = <T extends Waiter>(waiters: readonly T[]): T[] =>
  [...new Map([...waiters].reverse().map((waiter) => [waiter.memberId, waiter])).values()].reverse()

/**
 * The number may differ by article; which lacks how many is on the board. Where some of the `open`
 * articles have their majority, it says how many have not.
 */
function lackingWords(lacking: readonly ItemWait[], open: number): string {
  const counts = lacking.map(({ missing }) => missing)
  const least = Math.min(...counts)
  const most = Math.max(...counts)
  const { length } = lacking
  if (length === open) {
    if (open === 1) return `${most}`
    return least === most ? `${most} на каждую статью` : `от ${least} до ${most} на статью`
  }
  if (length === 1) return `${most} в одной статье из ${open}`
  const each = least === most ? `по ${most}` : `от ${least} до ${most}`
  const ofOne = length % 10 === 1 && length % 100 !== 11
  return `${each} в ${length} ${ofOne ? 'статье' : 'статьях'} из ${open}`
}

/** The same for all the open articles in short, as the list of the budgets says it (EARS-1045). */
export function waitLines(
  waits: readonly ItemWait[],
  author: Pick<Waiter, 'name' | 'left'>,
): WaitLine[] {
  const lines: WaitLine[] = []
  const unanswered = waits.flatMap(({ reply }) => reply).length
  if (unanswered > 0) {
    lines.push({
      who: markedName(author),
      what: unanswered === 1 ? 'ответ на возражение' : `ответ на возражения: ${unanswered}`,
    })
  }
  lines.push(...thinkingLines(waits.flatMap(({ reconsider }) => reconsider)))
  const lacking = waits.filter(({ missing }) => missing > 0)
  if (lacking.length > 0) {
    const silent = once(lacking.flatMap((wait) => wait.silent))
    const onAll = ({ memberId }: Waiter) =>
      waits.every((wait) => wait.silent.some((one) => one.memberId === memberId))
    for (const left of [false, true]) {
      for (const all of [true, false]) {
        const some = silent.filter((one) => one.left === left && onAll(one) === all)
        if (some.length === 0) continue
        const what = all ? 'нет ответа' : 'нет ответа по части статей'
        lines.push({
          who: someNames(some, ({ name }) => name),
          what: left ? `${what}, ${some.length === 1 ? LEFT : LEFT_MANY}` : what,
        })
      }
    }
    lines.push({ who: null, what: `Не хватает голосов: ${lackingWords(lacking, waits.length)}` })
  }
  const stuck = lacking.filter(({ term }) => term === null).length
  if (stuck > 0) {
    const what = `Срок закончился, большинства нет${ofArticles(stuck, waits.length)}`
    lines.push({ who: null, what })
  }
  const terms = waits.flatMap(({ term }) => term ?? [])
  if (terms.length > 0) lines.push({ who: null, what: termsWords(terms, waits.length) })
  return lines
}

/** One moment, or of several the nearest and the last. */
function spanWords(moments: readonly Date[], nearest: string, last: string): string {
  const [first, ...later] = distinct(moments)
  return later.length === 0 ? first : `${nearest} ${first}, ${last} ${later.at(-1)}`
}

/** The terms that still run, of so many `open` articles: one with a new amount has its own. */
function termsWords(terms: readonly Date[], open: number): string {
  const [first, second, ...more] = distinct(terms)
  if (terms.length === open && second !== undefined && more.length === 0) {
    const later = terms.filter((term) => untilWords(term) === second).length
    return `Срок: ${first}, ${atSomeOf(later, open)} ${second}`
  }
  const span = spanWords(terms, 'ближайший', 'последний')
  return terms.length === open
    ? `Срок: ${span}`
    : `Срок ещё идёт ${atSomeOf(terms.length, open)}: ${span}`
}

/** The objectors who may still reconsider, with the time of each while a row has room for it. */
function thinkingLines(thinking: ItemWait['reconsider']): WaitLine[] {
  if (thinking.length === 0) return []
  const line = (waiters: ItemWait['reconsider'], until: string): WaitLine => ({
    who: someNames(waiters),
    what: `время подумать над ответом, ${until}`,
  })
  const span = (moments: Date[]) => spanWords(moments, 'ближайшее', 'последнее')
  const people = once([...thinking].sort((a, b) => earlier(a.until, b.until)))
  const byTime = new Map<string, ItemWait['reconsider']>()
  for (const person of people) {
    const own = thinking.filter(({ memberId }) => memberId === person.memberId)
    const until = span(own.map((one) => one.until))
    byTime.set(until, [...(byTime.get(until) ?? []), person])
  }
  return byTime.size <= 2
    ? [...byTime].map(([until, waiters]) => line(waiters, until))
    : [line(people, span(thinking.map(({ until }) => until)))]
}

/** Then the reader is spoken to: a list of names with «вы» alone in it reads as a mistake. */
const onlyReaders = (objections: readonly Objection[]) =>
  objections.every(({ byReader }) => byReader)

const namesOf = (objections: readonly Objection[]) =>
  objections.map(({ objector, byReader }) => (byReader ? 'вы' : objector)).join(', ')

const answeredWords = ({ length }: readonly Objection[]) =>
  `на ${length === 1 ? 'возражение' : 'возражения'} автор ответил`

function objectionWords({ standing, passedBy }: Item): string {
  if (standing.length === 0) return 'возражений нет'
  // The title has just said that the author answered.
  const told = passedBy?.cause === 'act' && passedBy.act === 'reply'
  return told ? 'решило большинство' : `${answeredWords(standing)}, решило большинство`
}

/** What one standing objection waits for, without the full stop (EARS-1027); its state is beside it. */
export function objectionStep(objection: Objection, authorReads: boolean): string {
  const { status, reconsiderUntil, byReader, objector } = objection
  switch (status) {
    case 'no_reply':
      return authorReads ? 'Ждёт вашего ответа' : 'Ждёт ответа автора'
    case 'replied':
      return `${byReader ? 'Вы можете' : `${objector} может`} подумать над ответом ${untilWords(reconsiderUntil!)}`
    case 'answered':
      return 'Время подумать над ответом закончилось'
  }
}

// ── the history ──────────────────────────────────────────────────────────────

type Told = { title: string; detail: string }
type PassingAct = Extract<ResultCause, { cause: 'act' }>['act']

const PASSED_BY: Record<PassingAct, string> = {
  vote: 'Последний ответ',
  reply: 'Ответ на возражение',
  lifting: 'Возражение снято',
}

/**
 * Why an article passed when it did (EARS-1025, 1031). Before the end of its term an act passes
 * it only WHEN everybody has answered and no objection stands; where all had answered already, it
 * also brought what was still missing. After the term that alone is the reason: the majority, or
 * the end of what held the article.
 */
export function passTitle({ passedBy, closedAt, termEndsAt, yes, needed, votes }: Passed): string {
  if (passedBy!.cause === 'time') return 'Принято по сроку'
  const { act, id } = passedBy!
  const early = closedAt! < termEndsAt!
  const title = early ? 'Принято досрочно: ответили все' : 'Принято после срока'
  const bringing = (brought: string) => `${title}${early ? ',' : ':'} ${brought}`
  switch (act) {
    case 'reply':
      return bringing('автор ответил на возражение')
    case 'lifting':
      return bringing('возражение снято')
    case 'vote': {
      const { voterId, answer } = votes.find((vote) => vote.id === id)!
      const changed = votes.some((vote) => vote.voterId === voterId && vote.id < id)
      if (early && !changed) return title
      // Without this yes there was one too few; else the votes sufficed, and the voter's own
      // objection was all that held the article.
      const completed = yes === needed && (answer === 'yes' || answer === 'yes_with_wish')
      return bringing(completed ? 'набралось большинство' : 'возражение заменили другим ответом')
    }
  }
}

/** Articles that passed at one moment. What passed by time names no person (EARS-1031). */
export function passedWords(
  articles: readonly string[],
  passed: Passed,
  person: string | null,
): Told {
  const by = passed.passedBy!
  const how =
    by.cause === 'act'
      ? `${PASSED_BY[by.act]}: ${person}.`
      : by.ended === 'term'
        ? 'Закончился срок голосования.'
        : 'Закончилось время подумать над ответом автора.'
  return { title: passTitle(passed), detail: `${quoted(articles)}. ${how}` }
}

/** `again`: an earlier vote on this budget was cancelled (EARS-1004). */
export const openedWords = (deadlineOn: string, again = false): Told => ({
  title: again ? 'Открыто новое голосование' : 'Голосование открыто',
  detail: `Срок — до конца ${calendarDay(deadlineOn)}.`,
})

/** An amount changed inside the vote (EARS-1022); the amounts come as they are printed. */
export type ChangedAmount = { article: string; before: string; after: string; reason: string }

export const amountChangedWords = (
  { article, before, after, reason }: ChangedAmount,
  termEndsAt: Date,
): Told => ({
  title: 'Сумма статьи изменена',
  detail:
    `«${article}»: было ${before}, стало ${after}. По этой статье голосуют заново ` +
    `${untilWords(termEndsAt)}. Причина: ${reason}`,
})

export const takenOutWords = ({ article, before, reason }: Omit<ChangedAmount, 'after'>): Told => ({
  title: 'Статья снята с голосования',
  detail: `«${article}»: было ${before}. Причина: ${reason}`,
})

/** `left`: the articles the vote ended without; `inForce`: something had passed by then. */
export const cancelledWords = (left: readonly string[], inForce: boolean): Told => ({
  title: 'Голосование отменено',
  detail: leftWords(left, inForce),
})

export const periodEndedWords = (left: readonly string[], inForce: boolean): Told => ({
  title: 'Период бюджета закончился',
  detail: leftWords(left, inForce),
})

const leftWords = (left: readonly string[], inForce: boolean) =>
  `Не согласованы: ${quoted(left)}. ` +
  (inForce ? 'Принятое остаётся в силе.' : 'Ни одна статья не вступила в силу.')

// ── before an act ────────────────────────────────────────────────────────────

const PASSES_WITH = {
  vote: 'С вашим ответом',
  lift: 'Если снять возражение,',
  reply: 'С вашим ответом на возражение',
}
export type ActToConfirm = keyof typeof PASSES_WITH

/** What is read before an act that makes these articles pass at once (EARS-1029). */
export function passWarning(act: ActToConfirm, articles: readonly string[]): string {
  const one = articles.length === 1
  return (
    `${PASSES_WITH[act]} ${one ? 'пройдёт статья' : 'пройдут статьи'} ${quoted(articles)}. ` +
    `${one ? 'Она сразу вступит' : 'Они сразу вступят'} в силу, и изменить по ` +
    `${one ? 'ней' : 'ним'} уже ничего будет нельзя (EARS-1029).`
  )
}

/** Why whoever is signed in has no vote in the open vote (EARS-1043). */
export const NOT_ON_THE_LIST =
  'Список взят из ролей в проектах в день открытия и не меняется: роль, полученная ' +
  'позже, даст голос в следующем голосовании.'

/** Why whoever is signed in cannot answer. */
export const NO_VOTE = {
  stranger:
    'Голосовать может участник из списка, а вас нет в реестре участников. Завести запись ' +
    'может администратор платформы (EARS-1043).',
  notListed: `Вас нет в списке голосующих (EARS-1043). ${NOT_ON_THE_LIST}`,
}
