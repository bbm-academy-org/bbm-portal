/**
 * The reasons and the history of a vote in words — spec 746 EARS-1031 (issue #769). Pure.
 *
 * The board prints these sentences and composes none of its own. What they say is
 * decided in `./result`; a moment is told in Moscow time.
 */
import type { ItemResult, RoundResult, StandingObjection } from './result'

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

type Objection = Pick<StandingObjection, 'status' | 'rejectUntil' | 'replyUntil'> & {
  /** The name of whoever objects. */
  objector: string
}
type Item = Pick<
  ItemResult,
  | 'voters'
  | 'needed'
  | 'yes'
  | 'objections'
  | 'unanswered'
  | 'abstentions'
  | 'silent'
  | 'state'
  | 'accepted'
  | 'reasons'
> & { standing: readonly Objection[] }

/** Why an article was or was not accepted or, while the round runs, what it waits for. */
export function itemReason(item: Item, stage: RoundResult['stage']): string {
  if (stage === 'withdrawn') return 'Голосование отозвано, итога нет.'
  if (item.accepted !== null) return decidedReason(item)
  const missing = item.needed - item.yes
  if (stage === 'answering' && missing > 0) {
    return `Не хватило голосов: ${missing}. Срок голосования прошёл, ответы больше не меняются.`
  }
  const of = (status: Objection['status']) => item.standing.filter((one) => one.status === status)
  const names = (objections: Objection[]) => objections.map(({ objector }) => objector).join(', ')
  const [unreplied] = of('no_reply')
  if (unreplied !== undefined) {
    return unreplied.replyUntil === null
      ? 'Автор не ответил на возражение.'
      : `Автору нужно ответить ${untilWords(unreplied.replyUntil)}.`
  }
  const rejected = of('rejected')
  if (rejected.length > 0) return `Ответ автора не снял возражение: ${names(rejected)}.`
  // Each reply has its own time to react; the first to run out is the one to hurry for.
  const [replied] = of('replied').sort(
    (a, b) => (a.rejectUntil?.getTime() ?? 0) - (b.rejectUntil?.getTime() ?? 0),
  )
  if (replied !== undefined) {
    return replied.rejectUntil === null
      ? 'Автор ответил на возражение.'
      : `${capital(untilWords(replied.rejectUntil))} можно сказать, что ответ ` +
          `не снимает возражение: ${replied.objector}.`
  }
  if (missing > 0) return `Не хватает голосов: ${missing}.`
  return item.objections === 0 ? 'Возражений нет.' : `${capital(answeredWords(item))}.`
}

function decidedReason(item: Item): string {
  const count = `${item.yes} за из ${item.voters}`
  const objections = objectionWords(item)
  if (item.reasons.includes('no_majority')) {
    const why = item.yes * 2 === item.voters ? 'ровно половина — не большинство' : 'большинства нет'
    const also = item.reasons.includes('objection_unanswered') ? ` ${capital(objections)}.` : ''
    return `${count}, а нужно ${item.needed}: ${why}.${also}`
  }
  if (item.reasons.includes('objection_unanswered')) return `${count}, но ${objections}.`
  return `${count}, ${item.objections === 0 ? 'возражений нет' : answeredWords(item)}.`
}

/** What became of the objections. A reply counts as given also where nobody waits for it. */
function objectionWords(item: Item): string {
  const { standing } = item
  const count = (status: Objection['status']) =>
    standing.filter((objection) => objection.status === status).length
  const [silent, rejected] = [count('no_reply'), count('rejected')]
  if (silent > 0 && silent === standing.length) {
    return `автор не ответил на ${silent === 1 ? 'возражение' : 'возражения'}`
  }
  if (silent > 0) {
    const also = rejected > 0 ? ', и не каждый ответ снял возражение' : ''
    return `автор ответил не на все возражения${also}`
  }
  if (rejected === 0) return answeredWords(item)
  if (rejected < standing.length) return 'не каждый ответ автора снял возражение'
  return rejected === 1 ? 'ответ автора не снял возражение' : 'ответы автора не сняли возражения'
}

const answeredWords = ({ objections }: Item) =>
  objections === 1 ? 'на возражение автор ответил' : 'на все возражения автор ответил'

const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** «Повторный раунд» is the word of the spec; people take part in a vote. */
const ROUND = { 1: 'Первое голосование', 2: 'Повторный раунд' } as const

/** The act a result arrived with. */
export type EndingAct = 'vote' | 'reply' | 'objection_withdrawn' | 'reply_rejected'

const ENDINGS: Record<EndingAct, [title: string, person: string]> = {
  vote: ['Итог после последнего голоса', 'Последний ответ'],
  reply: ['Итог после ответа автора', 'Ответ автора'],
  objection_withdrawn: ['Итог после снятого возражения', 'Возражение снято'],
  reply_rejected: ['Итог после отклонённого ответа', 'Ответ не снял возражение'],
}

/** A result in the history. One that arrived by time names no person (EARS-1031). */
export function resultWords(result: {
  number: 1 | 2
  deadlineOn: string
  /** The end of the answering stage; null when the round had none. */
  answeringEndedAt: Date | null
  /** Null: it arrived by time. */
  by: { cause: EndingAct; person: string } | null
}): { title: string; detail: string } {
  const { number, deadlineOn, answeringEndedAt, by } = result
  if (by !== null) {
    const [title, person] = ENDINGS[by.cause]
    return { title, detail: `${ROUND[number]}. ${person}: ${by.person}.` }
  }
  const stage =
    answeringEndedAt === null ? '' : `, ответы на возражения ${untilWords(answeringEndedAt)}`
  return {
    title: 'Итог по сроку',
    detail: `${ROUND[number]}, до конца ${calendarDay(deadlineOn)}${stage}.`,
  }
}

/** What the author did with a round, in the history. */
export function roundActWords(
  number: 1 | 2,
  act:
    | { kind: 'opened'; deadlineOn: string }
    | { kind: 'deadline_moved'; from: string; to: string }
    | { kind: 'withdrawn' },
): { title: string; detail: string } {
  const round = ROUND[number]
  switch (act.kind) {
    case 'opened':
      return {
        title: 'Голосование открыто',
        detail: `${round}, до конца ${calendarDay(act.deadlineOn)}.`,
      }
    case 'deadline_moved':
      return {
        title: 'Срок перенесён',
        detail: `${round}: с ${calendarDay(act.from)} на ${calendarDay(act.to)}.`,
      }
    case 'withdrawn':
      return {
        title: 'Голосование отозвано',
        detail: `${round}, отозвано до итога. ${number === 1 ? 'Ни одна статья' : 'Ни одна статья из него'} не вступила в силу.`,
      }
  }
}

/** What a voter reads before the answer that ends the round (EARS-1029). */
export const ENDS_ROUND =
  'С вашим ответом голосование закончится: итог будет подведён сразу, и изменить ответы уже ' +
  'будет нельзя (EARS-1029).'

/** What an objector reads before lifting the objection that ends the round. */
export const LIFT_ENDS_ROUND =
  'Если снять возражение, голосование закончится: итог будет подведён сразу, и вернуть ' +
  'возражение уже будет нельзя (EARS-1029).'

/** What an objector reads before rejecting the reply in the last moment the round waits for. */
export const REJECT_ENDS_ROUND =
  'Если ответ не снимает возражение, голосование закончится: время автора на новый ответ ' +
  'прошло. Итог будет подведён сразу, статья не пройдёт, и снять возражение уже будет нельзя ' +
  '(EARS-1029).'

/** Why whoever is signed in has no vote in the running round (EARS-1043). */
export const NOT_ON_THE_LIST =
  'Список взят из ролей в проектах в день открытия и не меняется: роль, полученная ' +
  'позже, даст голос в следующем голосовании.'

/** Why whoever is signed in cannot answer the running round. */
export const NO_VOTE = {
  stranger:
    'Голосовать может участник из списка, а вас нет в реестре участников. Завести запись ' +
    'может администратор платформы (EARS-1043).',
  notListed: `Вас нет в списке голосующих (EARS-1043). ${NOT_ON_THE_LIST}`,
  votingOver:
    'Срок голосования прошёл, ответы больше не меняются. Идут ответы на возражения ' +
    '(EARS-1028).',
}
