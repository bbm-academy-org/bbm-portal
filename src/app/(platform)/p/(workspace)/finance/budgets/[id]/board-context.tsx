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

import type { DraftBoard, LineId, Place } from '@/lib/finance/approval/moves'

import {
  act,
  type ArticleMoneyView,
  type BoardAct,
  type BoardState,
  type Money,
} from '../board-view'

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
