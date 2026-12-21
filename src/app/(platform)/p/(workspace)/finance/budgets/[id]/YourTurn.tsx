'use client'

import { Button } from '@/ui/button'

import { turnsOf, untilText, type Thread } from '../vote-view'

import { useRound } from './round-context'

const articles = (threads: Thread[]) =>
  [...new Set(threads.map(({ item }) => `«${item.articleName}»`))].join(', ')

/**
 * What the answering stage waits for from this reader (EARS-1028): the author's reply, or the
 * objector's word about one. The one thing to do now, so its button is the primary one.
 */
export function YourTurn() {
  const { board, round, goTo } = useRound()
  const { reply, judge } = turnsOf(round, board.rights)
  const [owed] = reply
  const [read] = judge
  return (
    <>
      {owed !== undefined && (
        <Turn
          title={`От вас ждут ответа на возражение: ${articles(reply)}`}
          detail={
            (owed.vote.objection!.replyUntil === null
              ? ''
              : `Ответить можно ${untilText(owed.vote.objection!.replyUntil)}. `) +
            'Пока возражение без ответа, статья не пройдёт.'
          }
          action={owed.vote.replies.length === 0 ? 'Ответить на возражение' : 'Дополнить ответ'}
          onClick={() => goTo(owed.vote.id, true)}
        />
      )}
      {read !== undefined && (
        <Turn
          title={`Автор ответил на ваше возражение: ${articles(judge)}`}
          detail={`Если ответ не снимает возражение, скажите об этом ${untilText(read.vote.objection!.rejectUntil!)}. Если промолчите, возражение не помешает статье пройти.`}
          action="Прочитать ответ"
          secondary={owed !== undefined}
          onClick={() => goTo(read.vote.id, false)}
        />
      )}
    </>
  )
}

function Turn({
  title,
  detail,
  action,
  secondary = false,
  onClick,
}: {
  title: string
  detail: string
  action: string
  secondary?: boolean
  onClick: () => void
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-3.5">
      <div className="min-w-0 md:flex-1">
        <h2 className="text-14 font-semibold break-words text-ink-1">{title}</h2>
        <p className="text-13 text-ink-2">{detail}</p>
      </div>
      <Button
        variant={secondary ? 'outline' : 'default'}
        className="max-md:h-11 max-md:w-full"
        onClick={onClick}
      >
        {action}
      </Button>
    </section>
  )
}
