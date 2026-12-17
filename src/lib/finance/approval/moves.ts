/**
 * Distributing a budget by moves — spec 746 §A, EARS-1005…1009, 1013 (issue #767).
 *
 * Pure and free of server imports: the board imports this file directly. The total
 * is fixed; an amount changes only by a move from one named place to another, so no
 * function here takes money from a place the caller did not name.
 */

/** An article of the directory, or «Резерв», which names none (EARS-1008). */
export type LineId = number | 'reserve'
/** Where money can be: a line or «Не распределено». */
export type Place = LineId | 'undistributed'

export type Move = { from: Place; to: Place; amount: bigint }
export type MoveSide = { place: Place; before: bigint; after: bigint }
export type MoveSides = { from: MoveSide; to: MoveSide }

/** All amounts are minor units. «Не распределено» is derived, never kept. */
export type DraftBoard = {
  total: bigint
  lines: readonly { id: LineId; amount: bigint }[]
  /** What the undo takes back, with both sides as they were and became (EARS-1007). */
  lastMove: (Move & { sides: MoveSides }) | null
}

export type Shortage = {
  from: Place
  to: Place
  asked: bigint
  available: bigint
  missing: bigint
  /** The same move with what is there; null when the source is empty. */
  offer: Move | null
}

export type MoveResult =
  { ok: true; board: DraftBoard; sides: MoveSides } | { ok: false; shortage: Shortage }

export function undistributedOf(board: DraftBoard): bigint {
  return board.lines.reduce((rest, line) => rest - line.amount, board.total)
}

export function amountAt(board: DraftBoard, place: Place): bigint {
  if (place === 'undistributed') return undistributedOf(board)
  const line = board.lines.find(({ id }) => id === place)
  if (line === undefined) throw new Error(`The budget has no line ${place}.`)
  return line.amount
}

// ── moves ────────────────────────────────────────────────────────────────────

export function moveMoney(board: DraftBoard, move: Move): MoveResult {
  const { from, to, amount } = move
  if (from === to) throw new Error('A move needs two different places.')
  if (amount < 0n) throw new Error('A move takes an amount of zero or more.')
  const available = amountAt(board, from)
  const received = amountAt(board, to)
  if (amount > available) {
    const offer = available > 0n ? { from, to, amount: available } : null
    return {
      ok: false,
      shortage: { from, to, asked: amount, available, missing: amount - available, offer },
    }
  }
  const sides = {
    from: { place: from, before: available, after: available - amount },
    to: { place: to, before: received, after: received + amount },
  }
  if (amount === 0n) return { ok: true, board, sides }
  const lines = board.lines.map((line) => {
    if (line.id === from) return { ...line, amount: sides.from.after }
    if (line.id === to) return { ...line, amount: sides.to.after }
    return line
  })
  return { ok: true, board: { ...board, lines, lastMove: { ...move, sides } }, sides }
}

/**
 * The last move made backwards; null when there is none. It may be refused like any
 * other move, if the money has left since through a lower total.
 */
export function undoLastMove(board: DraftBoard): MoveResult | null {
  if (board.lastMove === null) return null
  const { from, to, amount } = board.lastMove
  const result = moveMoney(board, { from: to, to: from, amount })
  return result.ok ? { ...result, board: { ...result.board, lastMove: null } } : result
}

/** For the row that is itself the table's source «Не распределено» stands in (EARS-1013). */
function sourceFor(line: LineId, source: Place): Place {
  return source === line ? 'undistributed' : source
}

/** What each of the three controls of a row does (EARS-1006, 1013). */
export function setLineAmount(
  board: DraftBoard,
  line: LineId,
  amount: bigint,
  source: Place,
): MoveResult {
  const change = amount - amountAt(board, line)
  const other = sourceFor(line, source)
  return moveMoney(
    board,
    change >= 0n
      ? { from: other, to: line, amount: change }
      : { from: line, to: other, amount: -change },
  )
}

/**
 * The move an edge of the ribbon makes when it goes right by `by`, or left when `by`
 * is negative: the neighbour it moves into pays, and it stops where that one is empty.
 */
export function edgeMove(board: DraftBoard, left: Place, right: Place, by: bigint): Move {
  const [from, to, wanted] = by >= 0n ? [right, left, by] : [left, right, -by]
  const available = amountAt(board, from)
  return { from, to, amount: wanted < available ? wanted : available }
}

/** The refusal of EARS-1007 in words, with the label of the button that takes what is there. */
export function shortageText(
  { from, asked, available, missing, offer }: Shortage,
  { name, money }: { name: (place: Place) => string; money: (amount: bigint) => string },
): { message: string; offer: string | null } {
  return {
    message:
      `${name(from)}: есть ${money(available)}, а нужно ${money(asked)}. ` +
      `Не хватает ${money(missing)}.`,
    offer: offer === null ? null : `Взять ${money(offer.amount)}`,
  }
}

// ── the author's own acts on the draft ───────────────────────────────────────

export type TotalResult =
  | { ok: true; board: DraftBoard }
  /** `toReturn` has to go back to «Не распределено» first. */
  | { ok: false; distributed: bigint; toReturn: bigint }

/** Every amount stays; the difference goes to or comes from «Не распределено» (EARS-1005). */
export function changeTotal(board: DraftBoard, total: bigint): TotalResult {
  const distributed = board.total - undistributedOf(board)
  if (total < distributed) return { ok: false, distributed, toReturn: distributed - total }
  return { ok: true, board: { ...board, total } }
}

export function withLine(board: DraftBoard, id: LineId): DraftBoard {
  if (board.lines.some((line) => line.id === id)) return board
  return { ...board, lines: [...board.lines, { id, amount: 0n }] }
}

/** Its money returns to «Не распределено», and a move that named it can no longer be undone. */
export function withoutLine(board: DraftBoard, id: LineId): DraftBoard {
  const { lastMove } = board
  const named = lastMove !== null && (lastMove.from === id || lastMove.to === id)
  return {
    ...board,
    lines: board.lines.filter((line) => line.id !== id),
    lastMove: named ? null : lastMove,
  }
}

// ── percentages ──────────────────────────────────────────────────────────────

/** `total × percentage ÷ 100`, rounded half up; null when the text is no percentage (EARS-1006). */
export function amountOfPercentage(total: bigint, typed: string): bigint | null {
  const match = /^(\d+)(?:[.,](\d+))?\s*%?$/.exec(typed.trim())
  if (match === null) return null
  const [, whole, fraction = ''] = match
  const denominator = 100n * 10n ** BigInt(fraction.length)
  return (2n * total * BigInt(whole + fraction) + denominator) / (2n * denominator)
}

/** The share of the total to one decimal, for display only: «35», «33,3». */
export function shareText(amount: bigint, total: bigint): string {
  if (total === 0n) return '0'
  const tenths = (2_000n * amount + total) / (2n * total)
  return tenths % 10n === 0n ? `${tenths / 10n}` : `${tenths / 10n},${tenths % 10n}`
}

// ── the slider ───────────────────────────────────────────────────────────────

/**
 * The largest of 1, 2 or 5 times a power of ten, in whole currency units, within one
 * hundredth of the total, and at least one unit (EARS-1009). `unit` is its minor units.
 */
export function sliderStep(total: bigint, unit = 100n): bigint {
  const most = total / (100n * unit)
  let step = 1n
  for (let power = 1n; power <= most; power *= 10n) {
    for (const digit of [1n, 2n, 5n]) if (digit * power <= most) step = digit * power
  }
  return step * unit
}

/**
 * The step of a pointer on a scale of the total `pixels` long (EARS-1009): the smallest of
 * 1, 2 or 5 times a power of ten that is at least one pixel wide, never coarser than
 * `sliderStep`. A finer one could not be aimed at.
 */
export function pointerStep(total: bigint, pixels: number, unit = 100n): bigint {
  const most = sliderStep(total, unit)
  const wide = BigInt(Math.max(1, Math.floor(pixels)))
  for (let power = unit; power < most; power *= 10n) {
    for (const digit of [1n, 2n, 5n]) {
      const step = digit * power
      if (step >= most) return most
      if (step * wide >= total) return step
    }
  }
  return most
}

/**
 * What a pointer that has gone by `exact` means: whole steps from where the amount was, and
 * at either end of its way, between `least` and `most`, that end to the minor unit.
 */
export function pointedAt(exact: bigint, step: bigint, least: bigint, most: bigint): bigint {
  if (exact <= least) return least
  if (exact >= most) return most
  const half = exact < 0n ? -step / 2n : step / 2n
  const rounded = ((exact + half) / step) * step
  return rounded < least ? least : rounded > most ? most : rounded
}

/** Where the slider of a line stops: its amount plus what the chosen source holds. */
export function reachOf(board: DraftBoard, line: LineId, source: Place): bigint {
  return amountAt(board, line) + amountAt(board, sourceFor(line, source))
}
