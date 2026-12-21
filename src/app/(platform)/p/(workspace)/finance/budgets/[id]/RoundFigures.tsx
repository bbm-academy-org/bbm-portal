'use client'

import type React from 'react'

import { plural } from '../../operations/operations-view'
import {
  awaitedOf,
  currentVote,
  dayAndTime,
  dayText,
  daysLeftText,
  turnsOf,
  type ItemWire,
} from '../vote-view'

import { useBoard } from './board-context'
import { Figure, FIGURES } from './KeyFigures'
import { useRound } from './round-context'

/** The figures above the ribbon: what is asked while it runs, what came of it afterwards. */
export function RoundFigures() {
  const { stage } = useRound().round
  return (
    <div className={FIGURES}>
      {stage === 'finished' ? (
        <ResultFigures />
      ) : stage === 'withdrawn' ? (
        <WithdrawnFigures />
      ) : (
        <RunningFigures />
      )}
    </div>
  )
}

function ResultFigures(): React.ReactNode {
  const { money } = useBoard()
  const { board, round } = useRound()
  const inForce = BigInt(board.money?.inForce ?? '0')
  // The sum of the articles, as under the ribbon: once the proposal is over the server counts
  // the same money as undistributed, and there it is told again under that name (EARS-1035).
  const refused = round.items
    .filter((item) => item.accepted === false)
    .reduce((sum, { amount }) => sum + BigInt(amount), 0n)
  const waits = BigInt(board.money?.notAgreed ?? '0') > 0n
  const undistributed = BigInt(board.money?.undistributed ?? '0')
  const count = round.items.length
  const accepted = round.items.filter((item) => item.accepted).length
  return (
    <>
      <Figure
        big
        label="Вступило в силу"
        text={money.text(inForce)}
        tone={inForce === 0n ? undefined : 'pos'}
        note={inForce === 0n ? 'Лимита у бюджета нет' : 'Это лимит бюджета'}
      />
      <Figure
        label="Не согласовано"
        text={money.text(refused)}
        tone={refused === 0n ? undefined : 'neg'}
        note={
          refused === 0n
            ? 'Решать больше нечего'
            : waits
              ? 'Вне бюджета, ждут решения о повторном раунде'
              : 'Вне бюджета, согласование закончено'
        }
      />
      {undistributed > 0n && (
        <Figure
          label="Не распределено"
          text={money.text(undistributed)}
          note={
            refused > 0n ? 'Сюда вернулись несогласованные суммы' : 'Не относится ни к одной статье'
          }
        />
      )}
      <Figure
        words
        label="Статей согласовано"
        text={`${accepted} из ${count}`}
        note={accepted === count ? 'Прошли все' : `Не прошли: ${count - accepted}`}
      />
    </>
  )
}

function WithdrawnFigures(): React.ReactNode {
  const { money, total } = useBoard()
  return (
    <>
      <Figure
        big
        label="Было на согласовании"
        text={money.text(total)}
        note="Ничего не вступило в силу"
      />
      <Figure words label="Итог" text="Голосование отозвано" note="Ответы сохранены" />
    </>
  )
}

function RunningFigures(): React.ReactNode {
  const { money, total } = useBoard()
  const { board, round } = useRound()
  const { items, stage, deadlineOn, deadlineMoves } = round
  const voting = stage === 'voting'
  const answered = items.filter((item) => currentVote(item, board.rights.memberId) !== null).length
  return (
    <>
      <Figure
        big
        label="Бюджет на согласовании"
        text={money.text(total)}
        note={`Статей: ${items.length}`}
      />
      <Figure
        words
        label={voting ? 'Голосование до' : 'Голосование было до'}
        text={dayText(deadlineOn)}
        note={
          voting
            ? `${daysLeftText(board.asOf, deadlineOn)}${deadlineMoves.length > 0 ? ', срок переносили' : ''}`
            : 'Ответы больше не меняются'
        }
      />
      {!voting && <AnsweringFigures />}
      {board.rights.vote && (
        <Figure
          words
          label="Вы ответили"
          text={`${answered} из ${items.length}`}
          note={
            answered === items.length ? 'Ответ можно изменить' : 'Без ответа голос не засчитается'
          }
        />
      )}
      <Figure
        words
        label="Чтобы статья прошла"
        text={`${round.needed} из ${round.voters.length}`}
        note="и ответ на каждое возражение"
      />
    </>
  )
}

const names = (items: ItemWire[]) => items.map(({ articleName }) => articleName).join(', ')
const articles = ({ length }: ItemWire[]) =>
  `${length} ${plural(length, 'статья', 'статьи', 'статей')}`

/** Whose word the result waits for, and the moment it comes even if nobody says any. */
function AnsweringFigures(): React.ReactNode {
  const { board, round } = useRound()
  const owed = turnsOf(round, board.rights).reply.length > 0
  const { author, objector } = awaitedOf(round)
  const latest = round.latestResultAt === null ? null : dayAndTime(round.latestResultAt)
  return (
    <>
      {author.length > 0 && (
        <Figure
          words
          label={owed ? 'Ждём вашего ответа' : 'Ждём ответа автора'}
          text={articles(author)}
          note={names(author)}
        />
      )}
      {objector.length > 0 && (
        <Figure words label="Ждём возразивших" text={articles(objector)} note={names(objector)} />
      )}
      {latest !== null && (
        <Figure
          words
          label="Итог не позже"
          text={latest.day}
          note={`${latest.time === null ? 'К концу дня' : `К ${latest.time}`} или раньше`}
        />
      )}
    </>
  )
}
