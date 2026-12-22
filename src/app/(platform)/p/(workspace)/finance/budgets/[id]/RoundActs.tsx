'use client'

import React from 'react'

import { Button } from '@/ui/button'

import { ConfirmDialog } from './ConfirmDialog'
import { useRound } from './round-context'

/** «Отозвать» (EARS-1021): while something is open. What has passed is not touched by it. */
export function Withdraw() {
  const { board, round, act } = useRound()
  const [open, setOpen] = React.useState(false)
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
          Отозвать
        </Button>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Отозвать голосование?"
        description={
          inForce
            ? 'Статьи, которые уже прошли, останутся в силе. Остальные не будут согласованы, а ответы по ним сохранятся для чтения. Вынести их на голосование снова пока нельзя.'
            : 'Ни одна статья не вступит в силу, а суммы и ответы сохранятся для чтения. Открыть по этому бюджету новое голосование пока нельзя.'
        }
        cancel="Оставить"
        confirm="Отозвать"
        busyText="Отзываем…"
        destructive
        onConfirm={async () =>
          (await act(`rounds/${round.id}/withdraw`, 'Голосование отозвано')) ?? null
        }
      />
    </>
  )
}
