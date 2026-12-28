'use client'

import React from 'react'

import { cn } from '@/ui/utils'

import type { BudgetBoardBody } from '../../api/budgets/budget-contract'
import { PageBody } from '../../PageHead'
import { cancelledWord, refusalText } from '../board-view'
import {
  answeredIn,
  lineOf,
  openRound,
  freeName,
  ownDays,
  settingLines,
  standingOf,
  sumsByStanding,
  unansweredBy,
  type RoundWire,
} from '../vote-view'

import {
  BoardContext,
  boardOf,
  createBoardStore,
  FILL,
  stateFill,
  useBoard,
  type Board,
} from './board-context'
import { AppointAuthor } from './BudgetActs'
import { BudgetHead } from './BudgetHead'
import { Objections } from './Objections'
import { Ribbon } from './Ribbon'
import { RoundActsProvider, useRound } from './round-context'
import { StartOver, Withdraw } from './RoundActs'
import { RoundFigures } from './RoundFigures'
import { EarlierVotes } from './EarlierVotes'
import { HistoryPanel, TimesPanel, VotersPanel } from './RoundPanels'
import { Treemap } from './Treemap'
import { VoteTable } from './VoteTable'
import { WholeVote } from './WholeVote'
import { AuthorLeft, TooFew, YourTurn } from './YourTurn'

/** The vote on a budget and its result (spec 746 §B, §C), as the read gives them. */
export function RoundScreen({
  board,
  round,
  precision,
  appointees,
  onFresh,
}: {
  board: BudgetBoardBody
  round: RoundWire
  precision: number
  appointees: { id: number; name: string }[] | null
  onFresh: (board: BudgetBoardBody) => void
}) {
  // The amounts of one version are frozen, so the store holds the selection alone and outlives
  // every new read; a new amount makes a new version, and the selection goes over to it.
  const [held, setHeld] = React.useState(() => ({
    version: round.version,
    store: createBoardStore(openRound(round)),
  }))
  if (held.version !== round.version) {
    const { selected } = held.store.get()
    setHeld({
      version: round.version,
      store: createBoardStore({ ...openRound(round), selected }),
    })
  }
  const { store } = held
  const { budget, spending } = board
  const votesFirst = board.rights.vote && unansweredBy(round, board.rights.memberId) > 0
  const shared = React.useMemo<Board>(() => {
    const standings = new Map(round.items.map((item) => [lineOf(item), standingOf(item)]))
    return boardOf({
      store,
      lines: round.items.map(lineOf),
      total: store.get().board.total,
      mayEdit: false,
      currency: round.currency,
      precision,
      named: round.items.flatMap(({ categoryId, articleName }) =>
        categoryId === null ? [] : [{ id: categoryId, name: articleName }],
      ),
      spending,
      standingOf: (line) => standings.get(line)!,
      freeName: freeName(round),
    })
  }, [store, round, spending, precision])
  return (
    <BoardContext.Provider value={shared}>
      <RoundActsProvider board={board} round={round} onFresh={onFresh}>
        <section aria-labelledby="budget-heading">
          <BudgetHead
            budget={budget}
            version={round.version}
            vote={cancelledWord(round.withdrawnAt)}
            actions={
              <>
                {appointees !== null && (
                  <AppointAuthor budget={budget} round={round} members={appointees} />
                )}
                <Withdraw />
              </>
            }
          />
          <PageBody>
            <section
              aria-labelledby="budget-ribbon"
              className="flex flex-col gap-3.5 rounded-lg border border-line bg-panel px-3.5 pt-3.5 pb-4 md:px-5 md:pt-4 md:pb-5"
            >
              <RoundFigures />
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h2 id="budget-ribbon" className="text-14 font-semibold text-ink-1">
                  {ribbonTitle(round)}
                </h2>
                <span className="text-13 text-ink-2">
                  Ширина показывает сумму, цвет показывает состояние
                </span>
              </div>
              <div>
                <Ribbon />
                <StandingSums />
              </div>
              <TooFew />
              <AuthorLeft />
              {!votesFirst && <YourTurn appointees={appointees} />}
              {board.rights.startOver ? <StartOver /> : <WholeVote line={lineInstead(board)} />}
              {votesFirst && <YourTurn appointees={appointees} />}
            </section>
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 min-[106.25rem]:grid-cols-[minmax(0,1fr)_560px] min-[106.25rem]:grid-rows-[auto_1fr]">
              <VoteTable />
              <div className="grid min-w-0 items-start gap-3 md:max-[106.2rem]:grid-cols-2 min-[106.25rem]:col-start-2 min-[106.25rem]:row-span-2 min-[106.25rem]:row-start-1">
                <Treemap />
                <Objections />
              </div>
              <RoundInfo />
            </div>
          </PageBody>
        </section>
      </RoundActsProvider>
    </BoardContext.Provider>
  )
}

function ribbonTitle({ open, state }: RoundWire): string {
  if (open) return 'Что согласовано сейчас'
  return state === 'withdrawn' ? 'Что было на голосовании' : 'Что согласовано'
}

/** Stands where the voter's word would, for whoever cannot give one. */
function lineInstead({ budget, rights, round }: BudgetBoardBody): string | null {
  if (round?.state === 'withdrawn') {
    const next =
      budget.state === 'closed'
        ? ''
        : ` Исправить бюджет и предложить его снова может его автор, ${budget.author.name}.`
    return (
      'Голосование отменено. Ни одна статья не вступила в силу, суммы и ответы сохранены для ' +
      `чтения.${next}`
    )
  }
  if (round != null && round.withdrawnAt !== null) {
    return (
      'Голосование отменено. Статьи, которые прошли раньше, остаются в силе. Вынести остальные ' +
      'на голосование снова пока нельзя.'
    )
  }
  if (round != null && round.items.some(({ status }) => status === 'not_accepted')) {
    return (
      'Период бюджета закончился, и голосование вместе с ним. ' +
      (round.state === 'not_accepted'
        ? 'Ни одна статья не вступила в силу.'
        : 'Статьи, которые прошли раньше, остаются в силе.')
    )
  }
  return rights.noVote === null ? null : refusalText(rights.noVote)
}

/** The money in each state: the swatch goes with a word and a sum (EARS-1014). */
function StandingSums() {
  const { money } = useBoard()
  const { round } = useRound()
  const sums = sumsByStanding(round)
  // Beside money in force the rest is told apart as money still on the vote (EARS-1035).
  const firstOnVote =
    round.open && sums[0]?.inForce ? sums.find(({ inForce }) => !inForce)?.legend : undefined
  return (
    <ul aria-label="Суммы по состояниям" className="mt-1 flex flex-wrap gap-x-6 gap-y-1.5 text-13">
      {sums.map(({ legend, amount, ...standing }) => (
        <li
          key={legend}
          style={stateFill(standing)}
          className="flex items-center gap-x-2 gap-y-1.5 max-md:flex-wrap"
        >
          {legend === firstOnVote && (
            <span className="text-ink-2 max-md:basis-full">На голосовании:</span>
          )}
          <span
            aria-hidden
            className={cn(
              FILL,
              'size-3.5 rounded-sm shadow-[inset_0_0_0_1px_var(--article-mark)]',
              // So small a square of the pale grey fill reads as an empty checkbox.
              standing.tone === 'quiet' && 'bg-(--article-line)',
            )}
          />
          <span className="text-ink-2">{legend}</span>{' '}
          <span className="font-semibold text-ink-1 tabular-nums">{money.text(amount)}</span>
        </li>
      ))}
    </ul>
  )
}

function RoundInfo() {
  const { board, round } = useRound()
  const { settings, earlierSettings, history } = board
  const over = !round.open
  return (
    <div className="grid min-w-0 items-start gap-3 md:grid-cols-2 min-[90rem]:grid-cols-3">
      <VotersPanel
        voters={round.voters}
        ofOneProject={!round.project.isFund}
        sub="список закреплён при открытии"
        answered={over ? answeredIn(round) : null}
      >
        <p>
          Чтобы статья прошла, нужно {over && 'было '}
          {round.needed} из {round.voters.length} и ответ на каждое возражение.
        </p>
      </VotersPanel>
      <TimesPanel
        own={ownDays(round, board.asOf)}
        lines={settingLines(round.settings, settings, earlierSettings)}
        over={over}
      />
      <HistoryPanel history={history} />
      <EarlierVotes rounds={board.earlierRounds} reader={board.rights.memberId} />
    </div>
  )
}
