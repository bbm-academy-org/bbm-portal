'use client'

import React from 'react'

import { Button } from '@/ui/button'
import { KpiChip } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'

import { refusalText, RESERVE, undistributedOf } from '../board-view'
import { dayText, settingLines, type PreviewWire } from '../vote-view'

import { useBoard, useBoardState } from './board-context'
import { TimesPanel, VotersPanel } from './RoundPanels'

/**
 * What opening the vote would mean today — spec 746 EARS-1015, 1017, 1041, 1043, 1048. The
 * list of what is left to do is the server's and is about the saved draft.
 */
export function BeforeVote({
  preview,
  ofOneProject,
  unsaved,
}: {
  preview: PreviewWire
  ofOneProject: boolean
  unsaved: boolean
}) {
  const { mayEdit } = useBoard()
  const { voters, needed, settings, deadline } = preview
  const obstacles = preview.obstacles.map(({ text }) => refusalText(text))
  return (
    <div className="grid gap-3 md:grid-cols-2 min-[90rem]:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_minmax(0,1fr)]">
      <Panel
        id="before-vote"
        tabIndex={-1}
        title="Перед голосованием"
        titleId="budget-before-vote"
        className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ul className="flex flex-col gap-2.5 text-13 text-ink-1">
          {unsaved && (
            <Step>Сохраните черновик: голосуют за сохранённые суммы, и список ниже о них.</Step>
          )}
          {obstacles.map((text) => (
            <Step key={text}>{text}</Step>
          ))}
          {obstacles.length === 0 && !unsaved && (
            <Step done>Деньги разложены, голосующие есть. Голосование можно открыть.</Step>
          )}
          {deadline !== null && (
            <Step done>
              Срок голосования до {dayText(deadline.offered)}. День можно изменить при открытии.
            </Step>
          )}
        </ul>
        {mayEdit ? (
          <WaysOut />
        ) : (
          <p className="mt-3 text-12 text-ink-3">Голосование открывает автор бюджета.</p>
        )}
      </Panel>
      <VotersPanel voters={voters} ofOneProject={ofOneProject} sub="список на сегодня">
        {voters.length === 0 ? (
          <p>Сегодня голоса нет ни у кого: ни у одного участника нет подходящей роли.</p>
        ) : (
          <p>
            Чтобы статья прошла, нужно {needed} из {voters.length} и ответ на каждое возражение.
          </p>
        )}
        <p>
          При открытии список закрепится: роль, полученная или снятая позже, его уже не изменит.
        </p>
      </VotersPanel>
      <TimesPanel lines={settingLines(settings)} sub="как настроено сейчас" />
    </div>
  )
}

function Step({ done = false, children }: { done?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className="mt-px shrink-0">
        <KpiChip tone={done ? 'good' : 'warn'}>{done ? 'Готово' : 'Нужно'}</KpiChip>
      </span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  )
}

/** The two ways out for money that no article has (EARS-1015). Both change the draft only. */
function WaysOut() {
  const { lines, total, money, send } = useBoard()
  const rest = useBoardState(({ board }) => undistributedOf(board))
  if (rest <= 0n) return null
  // The buttons go away with the money they are about: the next step is the save.
  const next = () => document.getElementById('save-draft')?.focus()
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        className="h-auto min-h-8 max-w-full whitespace-normal max-md:min-h-11"
        onClick={() => {
          next()
          if (!lines.includes('reserve')) send({ type: 'add', line: 'reserve' })
          send({ type: 'move', move: { from: 'undistributed', to: 'reserve', amount: rest } })
        }}
      >
        Перенести {money.text(rest)} в «{RESERVE}»
      </Button>
      {rest < total && (
        <Button
          variant="outline"
          size="sm"
          className="h-auto min-h-8 max-w-full whitespace-normal max-md:min-h-11"
          onClick={() => {
            next()
            send({ type: 'total', amount: total - rest })
          }}
        >
          Уменьшить сумму бюджета до {money.text(total - rest)}
        </Button>
      )}
    </div>
  )
}
