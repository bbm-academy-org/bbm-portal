'use client'

import { createContext, useContext, type CSSProperties } from 'react'

import type { LineId, Place } from '@/lib/finance/approval/moves'

import {
  articleColour,
  type ArticleMoneyView,
  type BoardAct,
  type BoardState,
  type Money,
} from '../board-view'

/** What the three views and the form share: one set of amounts and one selection (EARS-1014). */
export type Board = {
  state: BoardState
  send: (action: BoardAct) => void
  mayEdit: boolean
  money: Money
  step: bigint
  nameOf: (place: Place) => string
  /** The article's number, the same in every view; null for «Не распределено». */
  numberOf: (place: Place) => number | null
  /** The article went to the archive after the line was added. */
  archived: (line: LineId) => boolean
  spendingOf: (line: LineId) => ArticleMoneyView | null
}

/** Gives everything inside an element the colour of its article, as `--article`. */
export const articleStyle = (line: LineId) =>
  ({ '--article': articleColour(line) }) as CSSProperties

/** The selected place, over its own colour: a frame in ink, which no article has. */
export const CHOSEN =
  'after:pointer-events-none after:absolute after:inset-0 after:shadow-[inset_0_0_0_3px_var(--ink-1)] focus-visible:after:inset-[5px]'

/** The focus on a fill of any colour: the ring, and a line of the panel between the two. */
export const FOCUS_ON_FILL =
  'focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:shadow-[inset_0_0_0_5px_var(--bg-panel)]'

export const BoardContext = createContext<Board | null>(null)

export function useBoard(): Board {
  const board = useContext(BoardContext)
  if (board === null) throw new Error('The views of the board need its context.')
  return board
}
