'use client'

import { createContext, useContext } from 'react'

import type { LineId, Place } from '@/lib/finance/approval/moves'

import type { ArticleMoneyView, BoardAct, BoardState, Money } from '../board-view'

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

export const BoardContext = createContext<Board | null>(null)

export function useBoard(): Board {
  const board = useContext(BoardContext)
  if (board === null) throw new Error('The views of the board need its context.')
  return board
}
