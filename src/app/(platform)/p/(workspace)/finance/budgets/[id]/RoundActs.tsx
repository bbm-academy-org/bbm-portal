'use client'

import React from 'react'

import { Button } from '@/ui/button'

import { ConfirmDialog } from './ConfirmDialog'
import { useRound } from './round-context'

/** «Отменить голосование» (EARS-1021): while something is open. What has passed is not touched by it. */
export function Withdraw() {
  const { board, round, act } = useRound()
  const [open, setOpen] = React.useState(false)
  const asAdministrator = board.rights.memberId !== board.budget.author.id
  const inForce = round.items.some(({ status }) => status === 'accepted')
  return (
    <>
      {board.rights.withdraw && (
        <Button
          variant="ghost"
          size="sm"
          className="text-ink-2 hover:text-neg max-md:h-11"
          onClick={() => setOpen(true)}
        >
          Отменить голосование
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Отменить голосование?"
        description={
          inForce
            ? 'Статьи, которые уже прошли, останутся в силе. Остальные не будут согласованы, а ответы по ним сохранятся для чтения. Вынести их на голосование снова пока нельзя.'
            : 'Ни одна статья не вступит в силу, а суммы и ответы сохранятся для чтения. Открыть по этому бюджету новое голосование пока нельзя.'
        }
        cancel="Оставить"
        confirm="Отменить голосование"
        busyText="Отменяем…"
        destructive
        onConfirm={async () =>
          (await act(`rounds/${round.id}/withdraw`, 'Голосование отменено')) ?? null
        }
      >
        {asAdministrator && (
          <p className="mt-2 text-13 text-ink-1">
            Вы отменяете голосование как администратор: обычный срок уже прошёл. В истории останется
            ваше имя.
          </p>
        )}
      </ConfirmDialog>
    </>
  )
}
