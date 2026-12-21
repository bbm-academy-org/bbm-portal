'use client'

import React from 'react'

import { Button } from '@/ui/button'

import { useLastShown } from '../../FinanceSheet'
import { dayText } from '../vote-view'

import { ConfirmDialog } from './ConfirmDialog'
import { DaySheet } from './DaySheet'
import { useRound } from './round-context'

/** «Отозвать» (EARS-1021): the author's, until there is a result. */
export function Withdraw() {
  const { board, round, act } = useRound()
  const [open, setOpen] = React.useState(false)
  return (
    <>
      {board.rights.withdraw && (
        <Button
          variant="ghost"
          size="sm"
          className="text-ink-2 hover:text-neg max-md:h-11"
          onClick={() => setOpen(true)}
        >
          Отозвать
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Отозвать голосование?"
        description="Ни одна статья не вступит в силу, а суммы и ответы сохранятся для чтения. Открыть по этому бюджету новое голосование пока нельзя."
        cancel="Оставить"
        confirm="Отозвать"
        busyText="Отзываем…"
        destructive
        onConfirm={async () =>
          (await act('POST', `rounds/${round.id}/withdraw`, undefined, 'Голосование отозвано')) ??
          null
        }
      />
    </>
  )
}

/** «Перенести срок» (EARS-1017), within the days the read gives. */
export function MoveDeadline() {
  const { board, round, act } = useRound()
  const [open, setOpen] = React.useState(false)
  // The sheet keeps its refusal also when the right to move the day has gone with the time.
  const bounds = useLastShown(board.rights.moveDeadline)
  if (bounds === null) return null
  return (
    <>
      {board.rights.moveDeadline !== null && (
        <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => setOpen(true)}>
          Перенести срок
        </Button>
      )}
      <DaySheet
        open={open}
        onOpenChange={setOpen}
        title="Перенести срок"
        description={`Сейчас голосование идёт до ${dayText(round.deadlineOn)}`}
        submit="Перенести"
        busyText="Переносим…"
        bounds={bounds}
        first={bounds.earliest}
        onSubmit={async (day) =>
          (await act(
            'PUT',
            `rounds/${round.id}/deadline`,
            { deadlineOn: day },
            `Срок перенесён на ${dayText(day)}`,
          )) ?? null
        }
      >
        <p className="text-13 text-ink-2">Ответы, которые уже есть, останутся.</p>
      </DaySheet>
    </>
  )
}
