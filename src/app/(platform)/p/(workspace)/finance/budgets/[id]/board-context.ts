'use client'

import { createContext, useContext, useSyncExternalStore, type CSSProperties } from 'react'

import type { LineId, Place } from '@/lib/finance/approval/moves'

import {
  act,
  type ArticleMoneyView,
  type BoardAct,
  type BoardState,
  type Money,
} from '../board-view'

/**
 * The state of the board outside React, so that a drag draws only what it changes: a view
 * reads the slice it shows with `useBoardState` and renders when that slice is another one.
 */
export type BoardStore = {
  get: () => BoardState
  send: (action: BoardAct) => void
  /** A position of a pointer: the last one of each frame is taken, the others are dropped. */
  drag: (action: BoardAct) => void
  subscribe: (listener: () => void) => () => void
}

export function createBoardStore(first: BoardState): BoardStore {
  let state = first
  let waiting: BoardAct | null = null
  let frame: number | null = null
  const listeners = new Set<() => void>()
  const take = (action: BoardAct) => {
    const next = act(state, action)
    if (next === state) return
    state = next
    for (const listener of [...listeners]) listener()
  }
  const flush = () => {
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    const last = waiting
    waiting = null
    if (last !== null) take(last)
  }
  return {
    get: () => state,
    send: (action) => {
      flush()
      take(action)
    },
    drag: (action) => {
      waiting = action
      frame ??= requestAnimationFrame(flush)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** `select` returns a primitive or a part of the state itself, never a new object. */
export function useStoreState<T>(store: BoardStore, select: (state: BoardState) => T): T {
  const slice = () => select(store.get())
  return useSyncExternalStore(store.subscribe, slice, slice)
}

/** What the three views and the form share and no amount changes (EARS-1014). */
export type Board = Pick<BoardStore, 'send' | 'drag'> & {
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

/** A fill of the article's colour with a line around it, deeper where the article is selected. */
export const FILL = 'bg-(--article) shadow-[inset_0_0_0_1px_var(--article-line)]'

/** The selected place, over its own colour: a frame in the colour of every selection here. */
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
