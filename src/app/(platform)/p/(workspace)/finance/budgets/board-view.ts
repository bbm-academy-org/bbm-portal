import type {
  BudgetBoardBody,
  BudgetListBody,
} from '@/app/(platform)/p/(workspace)/finance/api/budgets/budget-contract'
import {
  amountAt,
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

export const STATE_WORDS: Record<BudgetRow['state'], string> = {
  draft: 'Черновик',
  in_approval: 'На согласовании',
  approved: 'Утверждён',
  partly_approved: 'Утверждён частично',
  not_approved: 'Не утверждён',
  closed: 'Закрыт',
}

export function periodText(startsOn: string, endsOn: string): string {
  const from = longDate(startsOn)
  const sameYear = startsOn.slice(0, 4) === endsOn.slice(0, 4)
  return `${sameYear ? from.slice(0, -5) : from} – ${longDate(endsOn)}`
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

/** What a field was asked for and could not do; `unreadable` is not a number at all. */
export type Asked = bigint | 'unreadable'

export type BoardState = {
  board: DraftBoard
  notes: Partial<Record<LineId, string>>
  /** One selection for the ribbon, the table and the treemap (EARS-1014). */
  selected: Place | null
  /** Whom the table takes the difference from and gives it back to (EARS-1013). */
  source: Place
  /**
   * The board as it was when the drag began. Every position of a drag is counted from it,
   * so the whole drag is one move, and the treemap shows it until the drag ends.
   */
  still: DraftBoard | null
  asked: Partial<Record<LineId, Asked>>
  askedTotal: Asked | null
}

export type BoardAct =
  | { type: 'set'; line: LineId; amount: bigint }
  | { type: 'edge'; left: Place; right: Place; by: bigint }
  | { type: 'settle' }
  | { type: 'move'; move: Move }
  | { type: 'undo' }
  | { type: 'total'; amount: bigint }
  | { type: 'ask'; line: LineId; asked: Asked | null }
  | { type: 'ask-total'; asked: Asked | null }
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
    still: null,
    asked: {},
    askedTotal: null,
  }
}

/** A refused ask stays until its own line changes: its field still holds what was typed. */
function changed(state: BoardState, board: DraftBoard): BoardState {
  const asked = { ...state.asked }
  for (const { id, amount } of board.lines) {
    if (state.board.lines.find((line) => line.id === id)?.amount !== amount) delete asked[id]
  }
  return { ...state, board, asked }
}

export function act(state: BoardState, action: BoardAct): BoardState {
  switch (action.type) {
    case 'set': {
      const from = state.still ?? state.board
      const result = setLineAmount(from, action.line, action.amount, state.source)
      if (!result.ok) return state
      return { ...changed(state, result.board), still: from, selected: action.line }
    }
    case 'edge': {
      const from = state.still ?? state.board
      const result = moveMoney(from, edgeMove(from, action.left, action.right, action.by))
      return result.ok ? { ...changed(state, result.board), still: from } : state
    }
    case 'settle':
      return state.still === null ? state : { ...state, still: null }
    case 'move': {
      const result = moveMoney(state.board, action.move)
      return result.ok ? { ...changed(state, result.board), selected: action.move.to } : state
    }
    case 'undo': {
      const result = undoLastMove(state.board)
      return result?.ok ? changed(state, result.board) : state
    }
    case 'total': {
      const result = changeTotal(state.board, action.amount)
      return result.ok ? { ...state, board: result.board, askedTotal: null } : state
    }
    case 'ask': {
      const asked = { ...state.asked }
      if (action.asked === null) delete asked[action.line]
      else asked[action.line] = action.asked
      return { ...state, asked }
    }
    case 'ask-total':
      return { ...state, askedTotal: action.asked }
    case 'add':
      return { ...state, board: withLine(state.board, action.line), selected: action.line }
    case 'remove': {
      const { [action.line]: _note, ...notes } = state.notes
      const { [action.line]: _asked, ...asked } = state.asked
      return {
        ...state,
        board: withoutLine(state.board, action.line),
        notes,
        asked,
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
