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
 * The colours of the articles of one budget (EARS-1014). They hang on the set of articles
 * alone, never on amounts, the reader or the visit. An article has the colour of its id; where
 * two want the same one, the lower id has it and the higher takes the next that no article of
 * the budget has. Past `ARTICLE_COLOURS` articles a colour comes back, always the one that
 * stands the farthest away in the order of the lines: at least eight lines, so never beside
 * itself.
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
 * for the log, and with its days written as everywhere on these screens.
 */
export function refusalText(message: string): string {
  return message
    .replace(/\s*\(EARS-[^)]*\)/g, '')
    .replace(/\b\d{4}-(?:0[1-9]|1[0-2])-\d{2}\b/g, longDate)
}

export type BoardState = {
  board: DraftBoard
  notes: Partial<Record<LineId, string>>
  /** One selection for the ribbon, the table and the treemap (EARS-1014). */
  selected: Place | null
  /** Whom the table takes the difference from and gives it back to (EARS-1013). */
  source: Place
  /**
   * The board as it was when the drag began. Every position of a drag is counted from it,
   * so the whole drag is one move, and the treemap keeps its arrangement until the drag ends.
   */
  still: DraftBoard | null
  /**
   * The same drag without the rounding to a step: the amounts as the pointer has them. Only
   * the geometry reads it, so an edge and a thumb stand exactly under the pointer.
   */
  drawn: DraftBoard | null
  /** The refused entries of the rows, one for each, and of the total (EARS-1009). */
  refused: Partial<Record<LineId, Refused>>
  refusedTotal: string | null
  /** The last act was the undo. */
  undone: boolean
}

export type BoardAct =
  | { type: 'set'; line: LineId; amount: bigint; drawn?: bigint }
  | { type: 'edge'; left: Place; right: Place; by: bigint; drawn?: bigint }
  | { type: 'settle' }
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
    still: null,
    drawn: null,
    refused: {},
    refusedTotal: null,
    undone: false,
  }
}

/** The amounts as every width, position and area shows them. */
export const drawnBoard = ({ drawn, board }: BoardState): DraftBoard => drawn ?? board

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
      const from = state.still ?? state.board
      const result = setLineAmount(from, action.line, action.amount, state.source)
      if (!result.ok) return state
      const exact =
        action.drawn === undefined
          ? null
          : setLineAmount(from, action.line, action.drawn, state.source)
      return {
        ...changed(state, result.board),
        still: from,
        drawn: exact?.ok ? exact.board : null,
        selected: action.line,
      }
    }
    case 'edge': {
      const from = state.still ?? state.board
      const result = moveMoney(from, edgeMove(from, action.left, action.right, action.by))
      if (!result.ok) return state
      const exact =
        action.drawn === undefined
          ? null
          : moveMoney(from, edgeMove(from, action.left, action.right, action.drawn))
      return {
        ...changed(state, result.board),
        still: from,
        drawn: exact?.ok ? exact.board : null,
      }
    }
    case 'settle':
      return state.still === null ? state : { ...state, still: null, drawn: null }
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

/** Which places stand together, strip by strip: a strip fills the shorter side of what is left. */
export type Arrangement = readonly { places: readonly Place[]; upright: boolean }[]

const areasOf = (board: DraftBoard, aspect: number) => {
  const places: Place[] = [...board.lines.map(({ id }) => id), 'undistributed']
  const total = Number(board.total) || 1
  return places.map((place) => ({
    place,
    area: (Number(amountAt(board, place)) / total) * aspect,
  }))
}

/**
 * A squarified treemap (Bruls, Huizing, van Wijk) as the accepted board draws it, in a box
 * `aspect` wide and 1 high, the largest first. A place without money is not in it.
 */
export function treemapArrangement(board: DraftBoard, aspect: number): Arrangement {
  let rest = areasOf(board, aspect)
    .filter(({ area }) => area > 0)
    .sort((a, b) => b.area - a.area)
  const strips: { places: Place[]; upright: boolean }[] = []
  let [w, h] = [aspect, 1]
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
    const upright = w >= h
    strips.push({ places: row.map(({ place }) => place), upright })
    if (upright) w -= sumOf(row) / side
    else h -= sumOf(row) / side
    rest = rest.slice(count)
  }
  return strips
}

/**
 * The areas of the treemap in percent of its box. With the arrangement of another moment the
 * areas follow their amounts and keep their neighbours, so a drag never makes them jump; a
 * place that had no money then joins the last strip.
 */
export function treemapCells(
  board: DraftBoard,
  aspect: number,
  arrangement: Arrangement = treemapArrangement(board, aspect),
): Cell[] {
  const areas = new Map(areasOf(board, aspect).map(({ place, area }) => [place, area]))
  const known = new Set(arrangement.flatMap(({ places }) => places))
  const late = [...areas.keys()].filter((place) => !known.has(place))
  const strips = arrangement.map((strip, index) =>
    index === arrangement.length - 1 ? { ...strip, places: [...strip.places, ...late] } : strip,
  )
  const cells: Cell[] = []
  let [x, y, w, h] = [0, 0, aspect, 1]
  for (const { places, upright } of strips) {
    const sum = places.reduce<number>((all, place) => all + (areas.get(place) ?? 0), 0)
    const depth = sum / (upright ? h : w)
    if (!(sum > 0)) continue
    let offset = 0
    for (const place of places) {
      const length = (areas.get(place) ?? 0) / depth
      if (length <= 0) continue
      const [left, top, width, height] = upright
        ? [x, y + offset, depth, length]
        : [x + offset, y, length, depth]
      cells.push({
        place,
        left: (left / aspect) * 100,
        top: top * 100,
        width: (width / aspect) * 100,
        height: height * 100,
      })
      offset += length
    }
    if (upright) [x, w] = [x + depth, w - depth]
    else [y, h] = [y + depth, h - depth]
  }
  return cells
}

/** A share of the total for geometry only, in percent. */
export function widthOf(amount: bigint, total: bigint): number {
  return total === 0n ? 0 : Number((amount * 1_000_000n) / total) / 10_000
}

export { amountAt, undistributedOf }
