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

export function turnTitle({ kind, newAmount, voteIds }: TurnWire): string {
  switch (kind) {
    case 'reply':
      return 'Ответьте на возражение'
    case 'reconsider':
      return 'Автор ответил на ваше возражение'
    case 'vote':
      return newAmount ? 'Проголосуйте: сумма изменилась' : 'Проголосуйте'
    case 'no_majority':
      return 'Срок закончился, большинства нет: решите, что дальше'
    case 'author_left':
      return 'Назначьте автора: прежний больше не участник'
    case 'objection_since':
      return sinceTitle(voteIds.length)
  }
}

/** Until when, and whether it presses; null where nothing runs out. */
export function turnTime({ kind, until }: TurnWire): { text: string; presses: boolean } | null {
  if (until !== null) {
    return kind === 'reconsider'
      ? { text: `Подумать можно ${untilText(until)}`, presses: true }
      : { text: `Срок ${untilText(until)}`, presses: false }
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
