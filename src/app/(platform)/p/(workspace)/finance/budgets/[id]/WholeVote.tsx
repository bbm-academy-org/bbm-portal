'use client'

import React from 'react'

import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'

import { askedAgain, openItems, unansweredBy } from '../vote-view'

import { focusHeading } from './BudgetHead'
import { ExceptSheet } from './ExceptSheet'
import { useRound } from './round-context'
import { WordsForm } from './WordsForm'

const FIELD = 'whole-objection'
/** An act that waits keeps the focus, so it is dimmed and never `disabled`. */
export const WAITING = 'aria-disabled:cursor-default aria-disabled:opacity-60'

/** The voter's word on the whole budget (EARS-1019), or one line about why there is none. */
export function WholeVote({ line }: { line: string | null }) {
  const { board, round, busy, vote, typed, keepTyped } = useRound()
  const { rights } = board
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const [writing, setWriting] = React.useState(false)
  const [choosing, setChoosing] = React.useState(false)
  const objectButton = React.useRef<HTMLButtonElement>(null)

  // A form in hand stays, with its text and its refusal, also when the right has just gone.
  if (!rights.vote && !writing && !choosing && refusal === null) {
    return line === null ? null : (
      <p className="border-t border-line pt-3.5 text-13 text-ink-2">{line}</p>
    )
  }
  const left = unansweredBy(round, rights.memberId)
  // What has passed is not touched by an answer to the whole budget (EARS-1019).
  const some = openItems(round).length < round.items.length
  const again = round.items.filter((item) => askedAgain(item, rights.memberId) !== null)
  const agree = async () => {
    setRefusal(null)
    setRefusal(
      (await vote({ whole: { answer: 'yes' } }, 'Вы согласились со всем бюджетом')) ?? null,
    )
  }
  const closeForm = () => {
    setWriting(false)
    if (objectButton.current === null) focusHeading()
    else objectButton.current.focus()
  }
  return (
    <section
      aria-labelledby="budget-whole-vote"
      className="flex flex-col gap-3 border-t border-line pt-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id="budget-whole-vote" className="text-14 font-semibold text-ink-1">
            Ваш голос по всему бюджету
          </h2>
          <p className="text-12 text-ink-2">
            {!rights.vote
              ? (line ?? 'Ответы больше не принимаются')
              : left === 0
                ? 'Вы ответили по всем открытым статьям. Ответ можно изменить, пока статья не прошла'
                : again.length > 0
                  ? `${again.length === 1 ? 'Сумма изменилась' : 'Суммы изменились'}, ответьте заново: ${again.map(({ articleName }) => `«${articleName}»`).join(', ')}`
                  : some
                    ? 'Ответ на весь бюджет относится к статьям, голосование по которым ещё идёт'
                    : 'Можно согласиться сразу со всем, а можно ответить по каждой статье'}
          </p>
        </div>
        {rights.vote && (
          <div className="flex flex-wrap gap-2 max-md:w-full max-md:flex-col max-md:*:h-11">
            <Button
              variant={left === 0 ? 'outline' : 'default'}
              aria-disabled={busy || undefined}
              className={WAITING}
              onClick={() => {
                if (!busy) void agree()
              }}
            >
              Согласен со всем бюджетом
            </Button>
            <Button variant="outline" onClick={() => setChoosing(true)}>
              Согласен, кроме…
            </Button>
            <Button
              ref={objectButton}
              variant="outline"
              aria-expanded={writing}
              onClick={() => setWriting(true)}
            >
              Возражаю против бюджета целиком
            </Button>
          </div>
        )}
      </div>
      {refusal !== null && (
        <Alert variant="destructive">
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      )}
      {writing && (
        <div className="max-w-[45rem]">
          <WordsForm
            label="Почему вы против всего бюджета?"
            missing="Напишите причину."
            submit="Возразить"
            busyText="Отправляем…"
            first={typed.get(FIELD)}
            keep={(text) => {
              keepTyped(FIELD, text)
              if (text === null) closeForm()
            }}
            onSubmit={(comment) =>
              vote(
                { whole: { answer: 'objection', comment } },
                'Возражение против всего бюджета записано',
              )
            }
            onCancel={closeForm}
          />
        </div>
      )}
      <ExceptSheet open={choosing} onOpenChange={setChoosing} />
    </section>
  )
}
