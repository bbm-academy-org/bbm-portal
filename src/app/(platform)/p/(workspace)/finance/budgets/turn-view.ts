import type { BudgetRow } from './board-view'
import { untilText, type TurnWire } from './vote-view'

/** What waits for whoever reads, in the words of the list of the budgets (spec 746 EARS-1045). */
export type WaitingTurn = { budget: Pick<BudgetRow, 'id' | 'name'>; turn: TurnWire }

/** The most urgent kinds first, and of one kind what runs out first. */
const ORDER: TurnWire['kind'][] = [
  'reply',
  'reconsider',
  'vote',
  'no_majority',
  'author_left',
  'objection_since',
]

export function waitingTurns(budgets: readonly BudgetRow[]): WaitingTurn[] {
  const runsOut = ({ turn }: WaitingTurn) =>
    turn.until === null ? Number.MAX_SAFE_INTEGER : Date.parse(turn.until)
  return budgets
    .flatMap(({ id, name, vote }) =>
      (vote?.turns ?? []).map((turn) => ({ budget: { id, name }, turn })),
    )
    .sort(
      (a, b) => ORDER.indexOf(a.turn.kind) - ORDER.indexOf(b.turn.kind) || runsOut(a) - runsOut(b),
    )
}

/** Objections raised after the reader said yes; the board says the same. */
export const sinceTitle = (objections: number): string =>
  `После вашего «за» ${objections === 1 ? 'появилось возражение' : 'появились возражения'}`

/** A new amount on some of the articles alone is not said of them all. */
function voteTitle({ newAmounts, lineIds }: TurnWire): string {
  if (newAmounts === 0) return 'Проголосуйте'
  if (newAmounts < lineIds.length) return 'Проголосуйте: у части статей новая сумма'
  return `Проголосуйте: ${newAmounts === 1 ? 'сумма изменилась' : 'суммы изменились'}`
}

/** Replies of the author to the reader's own objections; the board says the same. */
export const repliedTitle = (objections: number): string =>
  `Автор ответил на ${objections > 1 ? 'ваши возражения' : 'ваше возражение'}`

export function turnTitle(turn: TurnWire): string {
  const { kind, voteIds } = turn
  switch (kind) {
    case 'reply':
      return `Ответьте на ${voteIds.length > 1 ? 'возражения' : 'возражение'}`
    case 'reconsider':
      return repliedTitle(voteIds.length)
    case 'vote':
      return voteTitle(turn)
    case 'no_majority':
      return 'Срок закончился, большинства нет: решите, что дальше'
    case 'author_left':
      return 'Назначьте автора: прежний больше не участник'
    case 'objection_since':
      return sinceTitle(voteIds.length)
  }
}

/**
 * Until when, and whether it presses; null where nothing runs out. Its articles may have
 * different times: then it is the first one, and that the others have another.
 */
export function turnTime({
  kind,
  until,
  untilLast,
  over,
}: TurnWire): { text: string; presses: boolean } | null {
  if (until !== null) {
    const first = untilText(until)
    const later = untilLast !== until
    if (kind === 'reconsider') {
      const text = `Подумать можно ${first}${later ? ', у части статей дольше' : ''}`
      return { text, presses: true }
    }
    if (over > 0) {
      const text = `У части статей срок закончился, у других ${first}${later ? ' или позже' : ''}`
      return { text, presses: true }
    }
    return { text: `Срок ${first}${later ? ', у части статей позже' : ''}`, presses: false }
  }
  return kind === 'vote' ? { text: 'Срок закончился, но ответ ещё нужен', presses: true } : null
}

/** What happened since, with nothing asked of the reader: quieter than the acts above it. */
export const isNews = ({ kind }: TurnWire): boolean => kind === 'objection_since'

const NAMED = 2
export function articlesText(articles: readonly string[]): string {
  const rest = articles.length - NAMED
  const shown = articles.slice(0, rest > 1 ? NAMED : articles.length)
  return shown.map((name) => `«${name}»`).join(', ') + (rest > 1 ? ` и\u00a0ещё\u00a0${rest}` : '')
}
