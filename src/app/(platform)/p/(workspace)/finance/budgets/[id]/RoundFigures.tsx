'use client'

import type React from 'react'

import { currentVote, dayText, daysLeftText } from '../vote-view'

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
  const notAgreed = BigInt(board.money?.notAgreed ?? '0')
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
        text={money.text(notAgreed)}
        tone={notAgreed === 0n ? undefined : 'neg'}
        note={
          notAgreed === 0n ? 'Решать больше нечего' : 'Вне бюджета, ждут решения о повторном раунде'
        }
      />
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
      {!voting && (
        <Figure
          words
          label="Ждут ответа на возражения"
          text={`${items.filter(({ open }) => open).length} из ${items.length}`}
          note="Итог будет, когда закончится время на ответы"
        />
      )}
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
