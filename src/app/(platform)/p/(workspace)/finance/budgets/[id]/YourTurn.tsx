'use client'

import type React from 'react'

import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

import { turnsOf, unansweredBy, untilText, type Thread } from '../vote-view'

import { useRound } from './round-context'
import { WAITING } from './WholeVote'

const articles = (threads: Thread[]) =>
  [...new Set(threads.map(({ item }) => `«${item.articleName}»`))].join(', ')

/**
 * What the vote waits for from this reader (EARS-1027): the author's reply, which has no
 * deadline, and the objector's second look once there is one. Its button is the primary one,
 * except beside a vote not given yet.
 */
export function YourTurn() {
  const { board, round, goTo } = useRound()
  const { rights } = board
  const { reply, read } = turnsOf(round, rights)
  const votesFirst = rights.vote && unansweredBy(round, rights.memberId) > 0
  const [owed] = reply
  const [answered] = read
  return (
    <>
      {owed !== undefined && (
        <Turn
          title={`От вас ждут ответа на возражение: ${articles(reply)}`}
          detail="Пока возражение без ответа, статья не пройдёт, даже когда срок голосования закончится."
          action="Ответить на возражение"
          secondary={votesFirst}
          onClick={() => goTo(owed.vote.id, true)}
        />
      )}
      {answered !== undefined && (
        <Turn
          title={`Автор ответил на ваше возражение: ${articles(read)}`}
          detail={`Если ответ вас убедил, снимите возражение или измените свой ответ. Время подумать — ${untilText(answered.vote.objection!.reconsiderUntil!)}, после этого возражение останется, но решать будет большинство.`}
          action="Прочитать ответ"
          secondary={votesFirst || owed !== undefined}
          onClick={() => goTo(answered.vote.id, false)}
        />
      )}
    </>
  )
}

/** One thing the budget waits for from this reader, with the button that does it. */
export function Turn({
  title,
  detail,
  action,
  secondary = false,
  busy = false,
  onClick,
  children,
}: {
  title: string
  detail: React.ReactNode
  action: string
  secondary?: boolean
  busy?: boolean
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-3.5">
      <div className="min-w-0 md:flex-1">
        <h2 className="text-14 font-semibold break-words text-ink-1">{title}</h2>
        <p className="text-13 text-ink-2">{detail}</p>
      </div>
      <Button
        variant={secondary ? 'outline' : 'default'}
        aria-disabled={busy || undefined}
        className={cn(WAITING, 'max-md:h-11 max-md:w-full')}
        onClick={() => {
          if (!busy) onClick()
        }}
      >
        {action}
      </Button>
      {children}
    </section>
  )
}
