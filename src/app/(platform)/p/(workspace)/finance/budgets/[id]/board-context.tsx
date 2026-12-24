'use client'

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type CSSProperties,
} from 'react'

import {
  pointerStep,
  sliderStep,
  type DraftBoard,
  type LineId,
  type Place,
} from '@/lib/finance/approval/moves'

import {
  act,
  articleColours,
  figureOf,
  moneyOf,
  RESERVE,
  UNDISTRIBUTED,
  type ArticleMoneyView,
  type BoardAct,
  type BoardState,
  type Money,
  type SpendingWire,
} from '../board-view'
import type { Standing, Tone } from '../vote-view'

/**
 * What a view shows: the state, or while a pointer is down what it would become if the pointer
 * were let go now. `exact` has the amounts before their rounding to a step. Only the geometry
 * reads it, so an edge and a thumb stand exactly under the pointer.
 */
export type Live = { state: BoardState; exact: DraftBoard; inHand: boolean }

/** Writes what a drag changes into the page; null puts back what React has drawn. */
type Painter = (live: Live | null) => void

/**
 * The state of the board outside React. A drag is no state: its positions are painted by the
 * views themselves (`useLive`), at most one in a frame, and React draws once, when the pointer
 * is let go and `send` makes the one move. React then finds the page as it left it.
 */
export type BoardStore = {
  get: () => BoardState
  /** Ends a drag, if there is one, and does the act. */
  send: (action: BoardAct) => void
  /** Shows a position of a pointer: the act it means, and the same act before rounding. */
  drag: (action: BoardAct, exact: BoardAct) => void
  /** Ends a drag and changes nothing. */
  drop: () => void
  subscribe: (listener: () => void) => () => void
  paintWith: (painter: Painter) => () => void
}

export function createBoardStore(first: BoardState): BoardStore {
  let state = first
  let waiting: { action: BoardAct; exact: BoardAct } | null = null
  let frame: number | null = null
  let painted = false
  const listeners = new Set<() => void>()
  const painters = new Set<Painter>()
  const paint = () => {
    frame = null
    if (waiting === null) return
    painted = true
    const live = {
      state: act(state, waiting.action),
      exact: act(state, waiting.exact).board,
      inHand: true,
    }
    for (const painter of painters) painter(live)
  }
  const drop = () => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    // A slider paints itself before the frame, so there is something to put back already.
    const begun = painted || waiting !== null
    waiting = null
    if (begun) for (const painter of painters) painter(null)
    painted = false
  }
  return {
    get: () => state,
    send: (action) => {
      drop()
      const next = act(state, action)
      if (next === state) return
      state = next
      for (const listener of [...listeners]) listener()
    },
    drag: (action, exact) => {
      waiting = { action, exact }
      frame ??= requestAnimationFrame(paint)
    },
    drop,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    paintWith: (painter) => {
      painters.add(painter)
      return () => painters.delete(painter)
    },
  }
}

/** `select` returns a primitive or a part of the state itself, never a new object. */
export function useStoreState<T>(store: BoardStore, select: (state: BoardState) => T): T {
  const slice = () => select(store.get())
  return useSyncExternalStore(store.subscribe, slice, slice)
}

/** What the three views and the form share and no amount changes (EARS-1014). */
export type Board = Pick<BoardStore, 'send' | 'drag' | 'drop'> & {
  store: BoardStore
  /** The lines in their order. */
  lines: readonly LineId[]
  total: bigint
  mayEdit: boolean
  money: Money
  step: bigint
  /** The step of a pointer on a scale `pixels` long (EARS-1009). */
  pointerStep: (pixels: number) => bigint
  nameOf: (place: Place) => string
  /** The article's number, the same in every view; null for «Не распределено». */
  numberOf: (place: Place) => number | null
  /** Gives everything inside an element the colours of its article, as `--article…`. */
  colourOf: (line: LineId) => CSSProperties
  /** The article went to the archive after the line was added. */
  archived: (line: LineId) => boolean
  spendingOf: (line: LineId) => ArticleMoneyView | null
  /** In a vote and its result: the state of the article, which is then its colour in the ribbon. */
  standingOf?: (line: LineId) => Standing
}

/** The quiet fill of a state, in the variables of an article's own colour (EARS-1014). Money in
 *  force has the fill of a good month in the budget report, `bg-pos/35`; `--ink-1` is read on it. */
const STATE_FILL = Object.fromEntries(
  (['inForce', 'pos', 'warn', 'neg', 'quiet'] as const).map((tone) => {
    const ink = tone === 'quiet' ? 'var(--ink-3)' : `var(--${tone === 'inForce' ? 'pos' : tone})`
    const mix = (share: number) => `color-mix(in srgb, ${ink} ${share}%, var(--bg-panel))`
    const [fill, on, line] =
      tone === 'quiet' ? [6, 13, 26] : tone === 'inForce' ? [35, 40, 46] : [12, 20, 34]
    return [
      tone,
      {
        '--article': mix(fill!),
        '--article-on': mix(on!),
        '--article-line': mix(line!),
        '--article-mark': ink,
      } as CSSProperties,
    ]
  }),
) as Record<Tone | 'inForce', CSSProperties>

/** What the ribbon paints an article with: its state once there is a vote, else its own colour. */
export const ribbonFill = ({ colourOf, standingOf }: Board, line: LineId): CSSProperties =>
  standingOf === undefined ? colourOf(line) : stateFill(standingOf(line))

export const stateFill = ({ tone, inForce }: Pick<Standing, 'tone' | 'inForce'>): CSSProperties =>
  STATE_FILL[inForce ? 'inForce' : tone]

/** The names, colours and money of the articles, the same for a draft and for a vote. */
export function boardOf({
  store,
  lines,
  total,
  mayEdit,
  currency,
  precision,
  named,
  archived = [],
  spending,
  standingOf,
  freeName = UNDISTRIBUTED,
}: Pick<Board, 'store' | 'lines' | 'total' | 'mayEdit' | 'standingOf'> & {
  currency: string
  precision: number
  /** The names by the id of the article; of two for one id the later stands. */
  named: readonly { id: number; name: string }[]
  archived?: readonly number[]
  spending: SpendingWire
  /** What the ribbon and the treemap call the money of no article. */
  freeName?: string
}): Board {
  const names = new Map<LineId, string>([
    ...named.map(({ id, name }) => [id, name] as const),
    ['reserve', RESERVE],
  ])
  const spent = new Map<LineId, ArticleMoneyView>(
    spending.articles.map((row) => [
      row.categoryId,
      { spent: figureOf(row.spent), promised: figureOf(row.promised) },
    ]),
  )
  const unit = 10n ** BigInt(precision)
  const colours = articleColours(lines)
  return {
    store,
    send: store.send,
    drag: store.drag,
    drop: store.drop,
    lines,
    total,
    mayEdit,
    money: moneyOf(currency, precision),
    step: sliderStep(total, unit),
    pointerStep: (pixels) => pointerStep(total, pixels, unit),
    nameOf: (place) =>
      place === 'undistributed' ? freeName : (names.get(place) ?? `Статья ${place}`),
    numberOf: (place) => lines.indexOf(place as LineId) + 1 || null,
    colourOf: (line) => {
      const its = colours.get(line)
      return {
        '--article': `var(${its})`,
        '--article-on': `var(${its}-on)`,
        '--article-line': `var(${its}-line)`,
        '--article-mark': `var(${its}-mark)`,
      } as CSSProperties
    },
    archived: (line) => line !== 'reserve' && archived.includes(line),
    spendingOf: (line) => spent.get(line) ?? null,
    standingOf,
  }
}

/** A fill of the article's colour with a line around it. */
export const FILL = 'bg-(--article) shadow-[inset_0_0_0_1px_var(--article-line)]'

/** The selected place: its own colour stays, in a frame of the colour of every selection here. */
export const CHOSEN =
  'after:pointer-events-none after:absolute after:inset-0 after:shadow-[inset_0_0_0_2px_var(--brand)] focus-visible:after:inset-[5px]'

/** The focus on a fill of any colour: the ring, and a line of the panel between the two. */
export const FOCUS_ON_FILL =
  'focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:shadow-[inset_0_0_0_5px_var(--bg-panel)]'

export const BoardContext = createContext<Board | null>(null)

export function useBoard(): Board {
  const board = useContext(BoardContext)
  if (board === null) throw new Error('The views of the board need its context.')
  return board
}

export function useBoardState<T>(select: (state: BoardState) => T): T {
  return useStoreState(useBoard().store, select)
}

/**
 * A slice of the board that follows a drag: the render draws the value returned here, and
 * during a drag `write` puts each new one into the page in the same way.
 */
export function useLive<T extends string | number | bigint | boolean>(
  read: (live: Live) => T,
  write: (value: T) => void,
): T {
  const { store } = useBoard()
  const value = useBoardState((state) => read({ state, exact: state.board, inHand: false }))
  useEffect(() => {
    let shown: T | undefined
    return store.paintWith((live) => {
      const next = live === null ? value : read(live)
      if (live !== null && next === shown) return
      shown = live === null ? undefined : next
      write(next)
    })
  })
  return value
}

/** The same for what is not one value: `paint` gets null when the drag is over. */
export function usePainter(paint: Painter): void {
  const { store } = useBoard()
  useEffect(() => store.paintWith(paint))
}

/** A text of the board that follows a drag. */
export function LiveText({
  read,
  ...span
}: { read: (live: Live) => string } & Omit<ComponentProps<'span'>, 'children'>) {
  const ref = useRef<HTMLSpanElement>(null)
  const text = useLive(read, (next) => {
    if (ref.current !== null) ref.current.textContent = next
  })
  return (
    <span {...span} ref={ref}>
      {text}
    </span>
  )
}
