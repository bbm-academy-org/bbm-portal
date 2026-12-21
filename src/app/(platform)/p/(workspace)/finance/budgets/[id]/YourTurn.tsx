'use client'

import { Button } from '@/ui/button'

import { currentVote, turnsOf, untilText, type Thread } from '../vote-view'

import { useRound } from './round-context'

const articles = (threads: Thread[]) =>
  [...new Set(threads.map(({ item }) => `«${item.articleName}»`))].join(', ')

/**
 * What the round waits for from this reader (EARS-1027, 1028): the author's reply, the
 * objector's word about one, or the objection lifted after a rejection and a further reply.
 * Its button is the primary one, except beside a vote not given yet. While votes come in only
 * the author is told: an objector still has the vote itself.
 */
export function YourTurn() {
  const { board, round, goTo } = useRound()
  const { rights } = board
  const turns = turnsOf(round, rights)
  const voting = round.stage === 'voting'
  const [owed] = turns.reply
  const [read] = voting ? [] : turns.judge
  const [doubted] = voting ? [] : turns.lift
  const votesFirst =
    voting && rights.vote && round.items.some((item) => currentVote(item, rights.memberId) === null)
  const refused = turns.reply.every(
    ({ vote }) => vote.objection!.status === 'rejected' && vote.replies.length > 0,
  )
  return (
    <>
      {owed !== undefined && (
        <Turn
          title={`${refused ? 'Ваш ответ не снял возражение' : 'От вас ждут ответа на возражение'}: ${articles(turns.reply)}`}
          detail={
            refused
              ? `Дополнить его можно ${untilText(owed.vote.objection!.replyUntil!)}. Статья пройдёт, только если возражение снимут.`
              : `Ответить можно ${untilText(owed.vote.objection!.replyUntil!)}. Пока возражение без ответа, статья не пройдёт.`
          }
          action={owed.vote.replies.length === 0 ? 'Ответить на возражение' : 'Дополнить ответ'}
          secondary={votesFirst}
          onClick={() => goTo(owed.vote.id, true)}
        />
      )}
      {read !== undefined && (
        <Turn
          title={`Автор ответил на ваше возражение: ${articles(turns.judge)}`}
          detail={`Если ответ не снимает возражение, скажите об этом ${untilText(read.vote.objection!.rejectUntil!)}. Если промолчите, возражение не помешает статье пройти.`}
          action="Прочитать ответ"
          secondary={owed !== undefined}
          onClick={() => goTo(read.vote.id, false)}
        />
      )}
      {doubted !== undefined && (
        <Turn
          title={`Автор ещё раз ответил на ваше возражение: ${articles(turns.lift)}`}
          detail={`Если ответ вас убедил, снимите возражение ${untilText(doubted.vote.objection!.replyUntil!)}. Если промолчите, возражение останется, и статья не пройдёт.`}
          action="Прочитать ответ"
          secondary={owed !== undefined || read !== undefined}
          onClick={() => goTo(doubted.vote.id, false)}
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
