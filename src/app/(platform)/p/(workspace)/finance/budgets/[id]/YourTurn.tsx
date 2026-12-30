'use client'

import type React from 'react'

import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

import { repliedTitle, sinceTitle } from '../turn-view'
import { turnsOf, unansweredBy, untilText, whoCancels, type Thread } from '../vote-view'

import { AppointAuthor } from './BudgetActs'
import { changeAmountId } from './ChangeAmount'
import { useRound } from './round-context'
import { WAITING } from './WholeVote'

const articles = (threads: Thread[]) =>
  [...new Set(threads.map(({ item }) => `«${item.articleName}»`))].join(', ')

const articlesIn = (threads: Thread[]) => new Set(threads.map(({ item }) => item.lineId)).size

/** What holds while the author is silent; several objections may be against one article. */
function silenceHolds(reply: Thread[]): string {
  const what =
    reply.length === 1
      ? 'Пока возражение без ответа, статья не пройдёт'
      : articlesIn(reply) === 1
        ? 'Пока хотя бы одно возражение без ответа, статья не пройдёт'
        : 'Пока возражения без ответа, эти статьи не пройдут'
  return `${what}, даже когда срок голосования закончится.`
}

/** Until when the objector may reconsider; the articles may have different times (EARS-1027). */
function mayReconsider(read: Thread[]): string {
  const one = read.length === 1
  const timeOf = ({ vote }: Thread) => untilText(vote.objection!.reconsiderUntil!)
  const [time, ...others] = new Set(read.map(timeOf))
  const until =
    others.length === 0
      ? `Время подумать — ${time}, после этого`
      : `Время подумать: ${read
          .map((thread) => `«${thread.item.articleName}» ${timeOf(thread)}`)
          .join(', ')}. После этого`
  const act = one
    ? 'Если ответ вас убедил, снимите возражение или измените свой ответ.'
    : 'Если ответы вас убедили, снимите возражения или измените свои ответы.'
  const stays = one ? 'возражение останется' : 'возражения останутся'
  return `${act} ${until} ${stays}, но решать будет большинство.`
}

/**
 * What the author may do with an amount once the term is over: the server takes a new one only
 * while enough days are left in the period, and zero not always either (EARS-1022).
 */
function amountWays(articles: number, { newAmount, takesOut }: Ways): string {
  const one = articles === 1
  if (newAmount) {
    return one
      ? 'Можно изменить сумму, тогда по статье проголосуют заново.'
      : 'Можно изменить сумму любой из этих статей, тогда по ней проголосуют заново.'
  }
  const late = 'Менять сумму уже поздно: до конца периода бюджета слишком мало дней.'
  if (!takesOut) return late
  return `${late} Можно снять ${
    one ? 'статью с голосования' : 'с голосования любую из этих статей'
  }.`
}
type Ways = { newAmount: boolean; takesOut: boolean }

/**
 * What the vote waits for from this reader (EARS-1027, 1045): the author's reply, which has no
 * deadline, the objector's second look once there is one, the author's choice after a term
 * without a majority, and another author from an administrator. The first button is the
 * primary one, except beside a vote not given yet.
 */
export function YourTurn({
  appointees,
}: {
  /** The active members, for an administrator; null for everybody else. */
  appointees: { id: number; name: string }[] | null
}) {
  const { board, round, goTo } = useRound()
  const { rights } = board
  const { reply, read, since } = turnsOf(round)
  const stuck = round.turns.find(({ kind }) => kind === 'no_majority')
  const { newAmount } = rights
  const takesOut = stuck?.lineIds.some((id) => rights.takeOut.includes(id)) ?? false
  const authorLeft = round.turns.some(({ kind }) => kind === 'author_left')
  const votesFirst = rights.vote && unansweredBy(round, rights.memberId) > 0
  const [owed] = reply
  const [answered] = read
  const [raised] = since
  const { author } = board.budget
  return (
    <>
      {owed !== undefined && (
        <Turn
          title={`От вас ждут ответа на ${reply.length === 1 ? 'возражение' : 'возражения'}: ${articles(reply)}`}
          detail={silenceHolds(reply)}
          action={reply.length === 1 ? 'Ответить на возражение' : 'Ответить на возражения'}
          secondary={votesFirst}
          onClick={() => goTo(owed.vote.id, true)}
        />
      )}
      {answered !== undefined && (
        <Turn
          title={`${repliedTitle(read.length)}: ${articles(read)}`}
          detail={mayReconsider(read)}
          action={read.length === 1 ? 'Прочитать ответ' : 'Прочитать ответы'}
          secondary={votesFirst || owed !== undefined}
          onClick={() => goTo(answered.vote.id, false)}
        />
      )}
      {stuck !== undefined && (
        <Turn
          title={`Срок закончился, большинства нет: ${stuck.articles.map((name) => `«${name}»`).join(', ')}`}
          detail={`Можно ждать: голосовать можно и после срока. ${amountWays(
            stuck.articles.length,
            { newAmount, takesOut },
          )} А можно отменить голосование кнопкой вверху страницы.`}
          action={newAmount ? 'Перейти к сумме' : takesOut ? 'Перейти к статье' : undefined}
          secondary={votesFirst || owed !== undefined || answered !== undefined}
          onClick={() => {
            const act = document.getElementById(changeAmountId(stuck.lineIds[0]!))
            act?.scrollIntoView({ block: 'center' })
            act?.focus({ preventScroll: true })
          }}
        />
      )}
      {authorLeft && appointees !== null && (
        <AppointAuthor
          budget={board.budget}
          round={round}
          members={appointees}
          trigger={(open) => (
            <Turn
              title={`Автор бюджета больше не участник: ${author.name}`}
              detail="Ответить на возражения и изменить суммы может только автор. Назначьте другого: голосование продолжится, ответы и суммы останутся."
              action="Назначить автора"
              secondary={votesFirst}
              onClick={open}
            />
          )}
        />
      )}
      {raised !== undefined && (
        <Turn
          title={`${sinceTitle(since.length)}: ${articles(since)}`}
          detail={`Прочитайте ${since.length === 1 ? 'его' : 'их'}. ${
            articlesIn(since) === 1
              ? 'Пока статья открыта, свой ответ можно изменить.'
              : 'Пока статьи открыты, свои ответы можно изменить.'
          }`}
          action={since.length === 1 ? 'Прочитать возражение' : 'Прочитать возражения'}
          secondary
          onClick={() => goTo(raised.vote.id, false)}
        />
      )}
    </>
  )
}

/** The active voters alone are too few (EARS-1023): said once, to everybody, with the way out. */
export function TooFew() {
  const { board, round } = useRound()
  const { tooFew } = round
  if (tooFew === null) return null
  return (
    <section className="border-t border-line pt-3.5">
      <h2 className="text-14 font-semibold break-words text-warn">{tooFew.title}</h2>
      <p className="text-13 text-ink-2">
        {tooFew.detail}
        {!board.rights.withdraw && ` ${whoCancels(round, board.asOf)}`}
      </p>
    </section>
  )
}

/** The author left (EARS-1023): an administrator is asked for another, everybody else is told. */
export function AuthorLeft() {
  const { board, round } = useRound()
  if (!round.open || !board.budget.author.left || board.rights.appointAuthor) return null
  return (
    <p className="border-t border-line pt-3.5 text-14 font-semibold text-ink-1">
      Автор бюджета больше не участник, нового назначает администратор.
    </p>
  )
}

/** One thing the budget waits for from this reader, with the button that does it if there is one. */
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
  action?: string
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
      {action !== undefined && (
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
      )}
      {children}
    </section>
  )
}
