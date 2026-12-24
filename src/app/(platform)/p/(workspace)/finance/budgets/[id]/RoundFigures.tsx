'use client'

import type React from 'react'

import { plural } from '../../operations/operations-view'
import {
  awaitedOf,
  dayText,
  onVote,
  onVoteNote,
  termOf,
  turnsOf,
  unansweredBy,
  type ItemWire,
} from '../vote-view'

import { useBoard } from './board-context'
import { Figure } from './KeyFigures'
import { useRound } from './round-context'

/** One line where all of them fit in it, else a grid of even columns. */
const FIGURES =
  'grid grid-cols-2 items-start gap-3 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4 min-[90rem]:flex min-[90rem]:flex-wrap min-[90rem]:items-end min-[90rem]:gap-x-7 min-[106.25rem]:gap-x-12 md:[&>*:first-child]:col-span-3 lg:[&>*:first-child]:col-span-2'

/** The figures above the ribbon: what is asked while it runs, what came of it afterwards. */
export function RoundFigures() {
  const { open, state } = useRound().round
  return (
    <div className={FIGURES}>
      {open ? <RunningFigures /> : state === 'withdrawn' ? <WithdrawnFigures /> : <ResultFigures />}
    </div>
  )
}

function ResultFigures(): React.ReactNode {
  const { money } = useBoard()
  const { board, round } = useRound()
  const inForce = BigInt(board.money?.inForce ?? '0')
  const left = round.items.filter(({ status }) => status === 'not_accepted')
  const refused = BigInt(board.money?.leftOut ?? '0')
  const removed = round.items.filter(({ status }) => status === 'removed').length
  const undistributed = BigInt(board.money?.undistributed ?? '0')
  const accepted = round.items.filter(({ status }) => status === 'accepted').length
  return (
    <>
      <Figure
        big
        label="Вступило в силу"
        text={money.text(inForce)}
        tone={inForce === 0n ? undefined : 'pos'}
        note={inForce === 0n ? 'Лимита у бюджета нет' : 'Это лимит бюджета'}
      />
      {undistributed > 0n && (
        <Figure
          label="Не распределено"
          text={money.text(undistributed)}
          note={
            refused === 0n
              ? 'Не относится ни к одной статье'
              : refused < undistributed
                ? `Из них ${money.text(refused)} — несогласованные статьи, ${money.text(undistributed - refused)} — без статьи`
                : left.length === 1
                  ? 'Это сумма несогласованной статьи'
                  : 'Это суммы несогласованных статей'
          }
        />
      )}
      <Figure
        words
        label="Статей согласовано"
        text={`${accepted} из ${accepted + left.length}`}
        note={[
          left.length > 0 ? `Не прошли: ${left.length}` : removed === 0 ? 'Прошли все' : null,
          removed > 0 ? `Снято автором: ${removed}` : null,
        ]
          .filter(Boolean)
          .join(', ')}
      />
    </>
  )
}

function WithdrawnFigures(): React.ReactNode {
  const { money } = useBoard()
  const asked = onVote(useRound().round)
  return (
    <>
      <Figure
        big
        label="Было на согласовании"
        text={money.text(asked.sum)}
        note={onVoteNote(asked, money.text)}
      />
      <Figure
        words
        label="Итог"
        text="Голосование отменено"
        note="Ничего не вступило в силу, ответы сохранены"
      />
    </>
  )
}

function RunningFigures(): React.ReactNode {
  const { money } = useBoard()
  const { board, round } = useRound()
  const asked = onVote(round)
  const { count } = asked
  const answered = count - unansweredBy(round, board.rights.memberId)
  const inForce = BigInt(board.money?.inForce ?? '0')
  const undistributed = BigInt(board.money?.undistributed ?? '0')
  const term = termOf(round, board.asOf)
  return (
    <>
      {inForce > 0n && (
        <Figure
          big
          label="Уже в силе"
          text={money.text(inForce)}
          tone="pos"
          note="Это лимит бюджета сейчас"
        />
      )}
      <Figure
        big={inForce === 0n}
        label={inForce === 0n && asked.whole === null ? 'Бюджет на согласовании' : 'На голосовании'}
        text={money.text(asked.sum)}
        note={onVoteNote(asked, money.text)}
      />
      {undistributed > 0n && (
        <Figure
          label="Не распределено"
          text={money.text(undistributed)}
          note="Не относится ни к одной статье"
        />
      )}
      <Figure
        words
        label={term.runs ? 'Срок до' : 'Срок был до'}
        text={dayText(term.day)}
        note={<span className="block max-w-64 text-balance">{term.note}</span>}
      />
      <AwaitedFigures />
      {board.rights.vote && (
        <Figure
          words
          label="Вы ответили"
          text={`${answered} из ${count}`}
          note={answered === count ? 'Ответ можно изменить' : `Без ответа: ${count - answered}`}
        />
      )}
      <Figure
        words
        label="Чтобы статья прошла"
        text={`${round.needed} из ${round.voters.length}`}
        note="и ответы на возражения"
      />
    </>
  )
}

/** The first by name: the table says the state of every one. */
const names = ([first, ...others]: ItemWire[]) => (
  <span className="flex max-w-40 gap-1">
    <span className="truncate">{first!.articleName}</span>
    {others.length > 0 && <span className="flex-none"> и ещё {others.length}</span>}
  </span>
)
const articles = ({ length }: ItemWire[]) =>
  `${length} ${plural(length, 'статья', 'статьи', 'статей')}`

/** Whose word the articles with an objection wait for. */
function AwaitedFigures(): React.ReactNode {
  const { board, round } = useRound()
  const owed = turnsOf(round).reply.length > 0
  const { author, objector } = awaitedOf(round)
  return (
    <>
      {author.length > 0 && (
        <Figure
          words
          label={
            owed
              ? 'Ждём вашего ответа'
              : board.budget.author.left
                ? 'Ждём нового автора'
                : 'Ждём ответа автора'
          }
          text={articles(author)}
          note={names(author)}
        />
      )}
      {objector.length > 0 && (
        <Figure words label="Возразившие думают" text={articles(objector)} note={names(objector)} />
      )}
    </>
  )
}
