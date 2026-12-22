/**
 * The reasons, the warnings and the history of a vote in words — spec 746 EARS-1029, 1031
 * (issues #769 and #788). Pure.
 *
 * The board prints these sentences and composes none of its own. What they say is
 * decided in `./result`; a moment is told in Moscow time.
 */
import type { ItemResult, ResultCause, StandingObjection } from './result'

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

const quoted = (names: readonly string[]) => names.map((name) => `«${name}»`).join(', ')

// ── an article ───────────────────────────────────────────────────────────────

type Objection = Pick<StandingObjection, 'status' | 'reconsiderUntil'> & {
  /** The name of whoever objects. */
  objector: string
  /** It is the reader's own. */
  byReader: boolean
  /** The last reply to it is: the budget may have another author by now. */
  repliedByReader: boolean
}
type Item = Pick<
  ItemResult,
  'status' | 'state' | 'voters' | 'needed' | 'yes' | 'termEndsAt' | 'passedBy'
> & {
  standing: readonly Objection[]
  /** The reader is the author of the budget. */
  authorReads: boolean
  /** The vote was cancelled; an article left out otherwise was so by the end of the period. */
  withdrawn: boolean
}

/** Why an article was accepted or left out or, while it is open, what it waits for. */
export function itemReason(item: Item): string {
  switch (item.status) {
    case 'open':
      return waitingReason(item)
    case 'accepted':
      return `${passTitle(item.passedBy!)}: ${item.yes} за из ${item.voters}, ${objectionWords(item)}.`
    case 'not_accepted': {
      const what = item.withdrawn ? 'Голосование отозвано' : 'Период бюджета закончился'
      return `${what} раньше, чем статья прошла: ${missingWords(item)}.`
    }
    case 'removed':
      return 'Автор снял статью с голосования.'
  }
}

/** The votes, and what an article that was left out had still been waiting for (EARS-1025). */
function missingWords({ yes, voters, needed, standing }: Item): string {
  const told = [`${yes} за из ${voters}`]
  if (yes < needed) told.push(`нужно ${needed}`)
  const unanswered = standing.filter(({ status }) => status === 'no_reply').length
  if (unanswered > 0) {
    told.push(
      `${unanswered === 1 ? 'возражение осталось' : 'возражения остались'} без ответа автора`,
    )
  } else if (standing.some(({ status }) => status === 'replied')) {
    told.push('время подумать над ответом ещё не закончилось')
  } else if (yes >= needed) {
    told.push('срок голосования ещё не закончился')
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
    const last = Math.max(...replied.map(({ reconsiderUntil }) => reconsiderUntil!.getTime()))
    const until = untilWords(new Date(last))
    told.push(
      onlyReaders(replied)
        ? `${replyWords(replied)}. Вы можете подумать над ответом ${until}.`
        : `${replyWords(replied)}. Время подумать над ответом — ${until}: ${namesOf(replied)}.`,
    )
  }
  if (yes < needed) {
    told.push(`Не хватает голосов: ${needed - yes}.`)
    if (yes * 2 === voters) told.push('Ровно половина — не большинство.')
  } else if (state === 'majority' && termEndsAt !== null) {
    const against = standing.length === 0 ? '' : `, ${answeredWords(standing)}`
    const sooner = standing.length === 0 ? ', или раньше, если ответят все' : ''
    told.push(`Большинство есть${against}.`)
    told.push(`Статья пройдёт в конце срока, ${untilWords(termEndsAt)}${sooner}.`)
  }
  return told.join(' ')
}

/** Then the reader is spoken to: a list of names with «вы» alone in it reads as a mistake. */
const onlyReaders = (objections: readonly Objection[]) =>
  objections.every(({ byReader }) => byReader)

const namesOf = (objections: readonly Objection[]) =>
  objections.map(({ objector, byReader }) => (byReader ? 'вы' : objector)).join(', ')

const replyWords = (replied: readonly Objection[]) =>
  replied.every(({ repliedByReader }) => repliedByReader) ? 'Вы ответили' : 'Автор ответил'

const answeredWords = ({ length }: readonly Objection[]) =>
  `на ${length === 1 ? 'возражение' : 'возражения'} автор ответил`

const objectionWords = ({ standing }: Item) =>
  standing.length === 0 ? 'возражений нет' : `${answeredWords(standing)}, решило большинство`

/** What one standing objection waits for, without the full stop (EARS-1027). */
export function objectionStep(objection: Objection, authorReads: boolean): string {
  const { status, reconsiderUntil, byReader, objector } = objection
  switch (status) {
    case 'no_reply':
      return authorReads ? 'Ждёт вашего ответа' : 'Ждёт ответа автора'
    case 'replied':
      return `${byReader ? 'Вы можете' : `${objector} может`} подумать над ответом ${untilWords(reconsiderUntil!)}`
    case 'answered':
      return 'Время подумать над ответом закончилось, решает большинство'
  }
}

// ── the history ──────────────────────────────────────────────────────────────

type Told = { title: string; detail: string }
type PassingAct = Extract<ResultCause, { cause: 'act' }>['act']

const PASSED_BY: Record<PassingAct, { title: string; person: string }> = {
  vote: { title: 'Принято с ответом голосующего', person: 'Ответ' },
  reply: { title: 'Принято с ответом автора', person: 'Ответ на возражение' },
  lifting: { title: 'Принято со снятым возражением', person: 'Возражение снято' },
}

const passTitle = (by: ResultCause) =>
  by.cause === 'time' ? 'Принято по сроку' : PASSED_BY[by.act].title

/** Articles that passed at one moment. What passed by time names no person (EARS-1031). */
export function passedWords(
  articles: readonly string[],
  by: ResultCause,
  person: string | null,
): Told {
  const how =
    by.cause === 'act'
      ? `${PASSED_BY[by.act].person}: ${person}.`
      : by.ended === 'term'
        ? 'Закончился срок голосования.'
        : 'Закончилось время подумать над ответом автора.'
  return { title: passTitle(by), detail: `${quoted(articles)}. ${how}` }
}

export const openedWords = (deadlineOn: string): Told => ({
  title: 'Голосование открыто',
  detail: `Срок — до конца ${calendarDay(deadlineOn)}.`,
})

/** `left`: the articles the vote ended without; `inForce`: something had passed by then. */
export const cancelledWords = (left: readonly string[], inForce: boolean): Told => ({
  title: 'Голосование отозвано',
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
