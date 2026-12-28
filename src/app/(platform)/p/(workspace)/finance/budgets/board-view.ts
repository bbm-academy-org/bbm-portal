import type {
  BudgetBoardBody,
  BudgetListBody,
} from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import {
  amountAt,
  amountOfPercentage,
  changeTotal,
  moveMoney,
  edgeMove,
  setLineAmount,
  undistributedOf,
  undoLastMove,
  withLine,
  withoutLine,
  type DraftBoard,
  type LineId,
  type Move,
  type Place,
} from '@/lib/finance/approval/moves'
import { moscowDayOf } from '@/lib/finance/approval/result'
import type { SpendingFigure } from '@/lib/finance/approval/warnings'

import { formatMoney, groupLimitText, limitText, longDate } from '../reports/budget/budget-view'

/**
 * The budget board without its markup — spec 746 §A (issue #767): the words, the geometry
 * of the treemap, and what each act does to the screen's state. The moves themselves are
 * `@/lib/finance/approval/moves`.
 */
export type BudgetWire = BudgetBoardBody['budget']
export type SpendingWire = BudgetBoardBody['spending']
export type BudgetRow = BudgetListBody['budgets'][number]

export const UNDISTRIBUTED = 'Не распределено'
export const RESERVE = 'Резерв'

/** How many `--article-<n>` colours `src/ui/theme.css` has; then they begin again. */
export const ARTICLE_COLOURS = 16

/**
 * The colours of the articles of one budget (EARS-1014). They never hang on amounts, the
 * reader or the visit; up to `ARTICLE_COLOURS` articles they hang on the set of articles alone.
 * An article has the colour of its id; where two want the same one, the lower id has it and the
 * higher takes the next that no article of the budget has. Past that number a colour comes
 * back, always the one that stands the farthest away in the order of the lines: at least eight
 * lines. So there the order counts too, and the treemap, ordered by amount, can have two of one
 * colour side by side.
 */
export function articleColours(lines: readonly LineId[]): Map<LineId, string> {
  const ids = lines.filter((line) => line !== 'reserve').sort((a, b) => a - b)
  const taken = new Map<LineId, number>()
  const isTaken = (colour: number) => [...taken.values()].includes(colour)
  const homeOf = (id: number) => id % ARTICLE_COLOURS
  for (const id of ids) if (!isTaken(homeOf(id))) taken.set(id, homeOf(id))

  /** How many lines away the nearest article of this colour stands; nowhere is the farthest. */
  const distance = (colour: number, from: LineId) =>
    Math.min(
      ...[...taken].flatMap(([line, its]) =>
        its === colour ? [Math.abs(lines.indexOf(line) - lines.indexOf(from))] : [],
      ),
    )
  for (const id of ids) {
    if (taken.has(id)) continue
    const inTurn = Array.from(
      { length: ARTICLE_COLOURS },
      (_, step) => (homeOf(id) + step) % ARTICLE_COLOURS,
    )
    taken.set(
      id,
      inTurn.reduce((best, next) => (distance(next, id) > distance(best, id) ? next : best)),
    )
  }
  return new Map<LineId, string>([
    ...[...taken].map(([id, colour]) => [id, `--article-${colour + 1}`] as const),
    ['reserve', '--article-reserve'],
  ])
}

export const STATE_WORDS: Record<BudgetRow['state'], string> = {
  draft: 'Черновик',
  in_approval: 'На согласовании',
  approved: 'Утверждён',
  partly_approved: 'Утверждён частично',
  closed: 'Закрыт',
}

export const STATE_TONES: Record<BudgetRow['state'], 'neutral' | 'warn' | 'good'> = {
  draft: 'neutral',
  in_approval: 'warn',
  approved: 'good',
  partly_approved: 'warn',
  closed: 'neutral',
}

/** What stands beside the state of a budget whose vote was cancelled (EARS-1021). */
export const cancelledWord = (withdrawnAt: string | null) =>
  withdrawnAt === null ? undefined : 'Голосование отменено'

export function periodText(startsOn: string, endsOn: string): string {
  const from = longDate(startsOn)
  const sameYear = startsOn.slice(0, 4) === endsOn.slice(0, 4)
  return `${sameYear ? from.slice(0, -5) : from} – ${longDate(endsOn)}`
}

/** The overall limit of BBM. The one set last counts, and its first day may be ahead. */
export type OverallLimit = {
  amount: string
  currency: string
  startsOn: string
  /** Its first day has come, in Moscow. */
  inForce: boolean
}

export const overallLimitOf = (
  limit: { limitAmount: bigint; currency: string; startsOn: string } | null,
  now: Date,
): OverallLimit | null =>
  limit === null
    ? null
    : {
        amount: limit.limitAmount.toString(),
        currency: limit.currency,
        startsOn: limit.startsOn,
        inForce: limit.startsOn <= moscowDayOf(now),
      }

export type Money = {
  precision: number
  /** «420 000 ₽» */
  text: (amount: bigint) => string
  /** «420 000», for a field whose symbol stands beside it. */
  field: (amount: bigint) => string
  symbol: string
}

export function moneyOf(currency: string, precision: number): Money {
  const text = (amount: bigint) => formatMoney(amount, currency, precision, { cents: true })
  return {
    precision,
    text,
    field: (amount) => groupLimitText(limitText(amount, precision)),
    symbol: text(0n).replace(/^0\s*/, ''),
  }
}

/** An amount as a person types it, in minor units; zero is one, half a kopeck is none. */
export function parseAmount(typed: string, precision: number): bigint | null {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(typed.replace(/[\s₽]/g, ''))
  if (match === null) return null
  const [, whole, fraction = ''] = match
  if (fraction.length > precision) return null
  return BigInt(whole! + fraction.padEnd(precision, '0'))
}

// ── the state of the screen ──────────────────────────────────────────────────

/**
 * An entry that was refused, kept here and nowhere else: the text as it was typed, so that
 * what it asks for is always counted of the total and the source of now.
 */
export type Refused = { field: 'amount' | 'share'; typed: string }

/** The amount an entry asks for; null when it is no number. */
export function askedOf({ field, typed }: Refused, total: bigint, precision: number) {
  return field === 'amount' ? parseAmount(typed, precision) : amountOfPercentage(total, typed)
}

/**
 * A refusal of the server as the reader gets it: without the ids of the clauses, which are
 * for the log, and with its days and money written as everywhere on these screens.
 */
export function refusalText(message: string): string {
  return message
    .replace(/\s*\(EARS-[^)]*\)/g, '')
    .replace(/\b\d{4}-(?:0[1-9]|1[0-2])-\d{2}\b/g, longDate)
    .replace(
      /(\d[\d\u00a0]*),(\d\d) ([A-Z]{3})\b/g,
      (_, whole: string, cents: string, currency: string) =>
        formatMoney(BigInt(whole.replaceAll('\u00a0', '') + cents), currency, 2, { cents: true }),
    )
}

export type BoardState = {
  board: DraftBoard
  notes: Partial<Record<LineId, string>>
  /** One selection for the ribbon, the table and the treemap (EARS-1014). */
  selected: Place | null
  /** Whom the table takes the difference from and gives it back to (EARS-1013). */
  source: Place
  /** The refused entries of the rows, one for each, and of the total (EARS-1009). */
  refused: Partial<Record<LineId, Refused>>
  refusedTotal: string | null
  /** The last act was the undo. */
  undone: boolean
}

export type BoardAct =
  | { type: 'set'; line: LineId; amount: bigint }
  | { type: 'edge'; left: Place; right: Place; by: bigint }
  | { type: 'move'; move: Move }
  | { type: 'undo' }
  | { type: 'total'; amount: bigint }
  | { type: 'refuse'; line: LineId; refused: Refused | null }
  | { type: 'refuse-total'; typed: string | null }
  | { type: 'add'; line: LineId }
  | { type: 'remove'; line: LineId }
  | { type: 'note'; line: LineId; note: string }
  | { type: 'select'; place: Place }
  | { type: 'source'; place: Place }
  | { type: 'open'; state: BoardState }

export function openBoard(draft: NonNullable<BudgetWire['draft']>): BoardState {
  const lines = draft.lines.map((line) => ({
    id: line.categoryId ?? ('reserve' as const),
    amount: BigInt(line.amount),
  }))
  return {
    board: { total: BigInt(draft.total), lines, lastMove: null },
    notes: Object.fromEntries(
      draft.lines.map((line) => [line.categoryId ?? 'reserve', line.note ?? '']),
    ),
    selected: lines[0]?.id ?? null,
    source: 'undistributed',
    refused: {},
    refusedTotal: null,
    undone: false,
  }
}

/** A refused entry stays until its own line changes: its field still holds what was typed. */
function changed(state: BoardState, board: DraftBoard): BoardState {
  const refused = { ...state.refused }
  for (const { id, amount } of board.lines) {
    if (state.board.lines.find((line) => line.id === id)?.amount !== amount) delete refused[id]
  }
  return { ...state, board, refused, undone: false }
}

export function act(state: BoardState, action: BoardAct): BoardState {
  switch (action.type) {
    case 'set': {
      const result = setLineAmount(state.board, action.line, action.amount, state.source)
      return result.ok ? { ...changed(state, result.board), selected: action.line } : state
    }
    case 'edge': {
      const move = edgeMove(state.board, action.left, action.right, action.by)
      const result = moveMoney(state.board, move)
      return result.ok ? changed(state, result.board) : state
    }
    case 'move': {
      const result = moveMoney(state.board, action.move)
      return result.ok ? { ...changed(state, result.board), selected: action.move.to } : state
    }
    case 'undo': {
      const result = undoLastMove(state.board)
      return result?.ok ? { ...changed(state, result.board), undone: true } : state
    }
    case 'total': {
      const result = changeTotal(state.board, action.amount)
      if (!result.ok) return state
      return { ...state, board: result.board, refusedTotal: null, undone: false }
    }
    case 'refuse': {
      const refused = { ...state.refused }
      if (action.refused === null) delete refused[action.line]
      else refused[action.line] = action.refused
      return { ...state, refused }
    }
    case 'refuse-total':
      return { ...state, refusedTotal: action.typed }
    case 'add':
      return { ...state, board: withLine(state.board, action.line), selected: action.line }
    case 'remove': {
      const { [action.line]: _note, ...notes } = state.notes
      const { [action.line]: _refused, ...refused } = state.refused
      return {
        ...state,
        board: withoutLine(state.board, action.line),
        notes,
        refused,
        undone: false,
        selected: state.selected === action.line ? null : state.selected,
        source: state.source === action.line ? 'undistributed' : state.source,
      }
    }
    case 'note':
      return { ...state, notes: { ...state.notes, [action.line]: action.note } }
    case 'select':
      return { ...state, selected: action.place }
    case 'source':
      return { ...state, source: action.place }
    case 'open':
      return action.state
  }
}

/** What a save sends; two states with the same body are the same draft. */
export function draftBody({ board, notes }: BoardState) {
  return {
    total: board.total.toString(),
    lines: board.lines.map(({ id, amount }) => ({
      categoryId: id === 'reserve' ? null : id,
      amount: amount.toString(),
      note: notes[id]?.trim() || null,
    })),
  }
}

// ── spent and promised ───────────────────────────────────────────────────────

export type ArticleMoneyView = { spent: SpendingFigure; promised: SpendingFigure }

export function figureOf(wire: SpendingWire['withoutArticle']['spent']): SpendingFigure {
  return wire.status === 'known'
    ? { status: 'known', amount: BigInt(wire.amount) }
    : { status: 'withheld', currencies: wire.currencies }
}

/** The counted part of both together: where the mark stands on the slider. */
export function countedOf({ spent, promised }: ArticleMoneyView): bigint {
  return [spent, promised].reduce(
    (sum, figure) => (figure.status === 'known' ? sum + figure.amount : sum),
    0n,
  )
}

export function spendingText(figure: SpendingFigure, money: Money): string {
  return figure.status === 'known'
    ? money.text(figure.amount)
    : `не посчитано: ${figure.currencies.join(', ')}`
}

// ── the ribbon ───────────────────────────────────────────────────────────────

/** A segment narrower than this shows nothing of its own, in pixels. */
const SLIVER = 13
/** How far a number may stand past the end of the ribbon, inside the padding of its card. */
const PAST_END = 8

/** A sliver's number: the middle of its segment, and where the number itself stands. */
export type SliverMark = { place: LineId; under: number; at: number }

/**
 * Where the numbers of the slivers stand under a ribbon `width` pixels wide: each below its
 * segment. Where they would cover each other, the whole run is spread around the middle of
 * its segments, so none drifts off to one side.
 */
export function sliverMarks(board: DraftBoard, width: number): SliverMark[] {
  if (width === 0) return []
  // A number keeps its place in the order, so each is first moved back by the room of those
  // before it (`room`); what is left is only to keep them from going backwards.
  const marks: { place: LineId; under: number; room: number; half: number }[] = []
  let start = 0
  for (const [index, { id, amount }] of board.lines.entries()) {
    const size = (widthOf(amount, board.total) / 100) * width
    if (amount > 0n && size < SLIVER) {
      const half = index < 9 ? 5 : 8
      const last = marks.at(-1)
      const room = last === undefined ? 0 : last.room + last.half + half
      marks.push({ place: id, under: start + size / 2, room, half })
    }
    start += size
  }
  const first = marks[0]
  const last = marks.at(-1)
  if (first === undefined || last === undefined) return []
  const runs: { sum: number; count: number }[] = []
  for (const { under, room } of marks) {
    let run = { sum: under - room, count: 1 }
    for (let left = runs.at(-1); left && left.sum / left.count > run.sum / run.count;) {
      run = { sum: run.sum + left.sum, count: run.count + left.count }
      runs.pop()
      left = runs.at(-1)
    }
    runs.push(run)
  }
  const most = width + PAST_END - last.half - last.room
  const places = runs.flatMap(({ sum, count }) =>
    Array<number>(count).fill(Math.max(first.half - PAST_END, Math.min(sum / count, most))),
  )
  return marks.map(({ place, under, room }, index) => ({ place, under, at: places[index]! + room }))
}

// ── the treemap ──────────────────────────────────────────────────────────────

export type Cell = { place: Place; left: number; top: number; width: number; height: number }

/**
 * A squarified treemap (Bruls, Huizing, van Wijk) as the accepted board draws it: shares
 * in percent of a box `aspect` wide and 1 high, the largest first. Empty places have none.
 */
export function treemapCells(board: DraftBoard, aspect: number): Cell[] {
  const places: Place[] = [...board.lines.map(({ id }) => id), 'undistributed']
  const total = Number(board.total)
  let rest = places
    .map((place) => ({ place, area: (Number(amountAt(board, place)) / (total || 1)) * aspect }))
    .filter(({ area }) => area > 0)
    .sort((a, b) => b.area - a.area)
  const cells: Cell[] = []
  let [x, y, w, h] = [0, 0, aspect, 1]
  const sumOf = (row: typeof rest) => row.reduce((sum, { area }) => sum + area, 0)
  const worst = (row: typeof rest, side: number) => {
    const depth = sumOf(row) / side
    return Math.max(...row.map(({ area }) => Math.max(area / depth ** 2, depth ** 2 / area)))
  }
  while (rest.length > 0) {
    const side = Math.min(w, h)
    let count = 1
    while (
      count < rest.length &&
      worst(rest.slice(0, count + 1), side) <= worst(rest.slice(0, count), side)
    )
      count++
    const row = rest.slice(0, count)
    const depth = sumOf(row) / side
    let offset = 0
    for (const { place, area } of row) {
      const length = area / depth
      const [left, top, width, height] =
        w >= h ? [x, y + offset, depth, length] : [x + offset, y, length, depth]
      cells.push({
        place,
        left: (left / aspect) * 100,
        top: top * 100,
        width: (width / aspect) * 100,
        height: height * 100,
      })
      offset += length
    }
    if (w >= h) [x, w] = [x + depth, w - depth]
    else [y, h] = [y + depth, h - depth]
    rest = rest.slice(count)
  }
  return cells
}

/** A share of the total for geometry only, in percent. */
export function widthOf(amount: bigint, total: bigint): number {
  return total === 0n ? 0 : Number((amount * 1_000_000n) / total) / 10_000
}

export { amountAt, undistributedOf }
