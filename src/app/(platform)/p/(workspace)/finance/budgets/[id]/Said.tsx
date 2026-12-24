'use client'

import { ChevronDownIcon } from 'lucide-react'
import React from 'react'

import { markedName } from '@/lib/finance/approval/words'
import { Button } from '@/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/collapsible'

import {
  ANSWER_WORDS,
  momentText,
  saidAfter,
  type FormerObjection,
  type ItemWire,
  type Said,
  type VoteWire,
} from '../vote-view'

import { useBoard } from './board-context'

/**
 * What was said in a vote, for the vote on the screen and for the cancelled ones before it (spec
 * 746 EARS-1004, 1020, 1022). `reader` is whoever reads: their own words are told as theirs.
 */
type Reader = { reader: number | null }

export const TEXT = 'text-13 break-words whitespace-pre-line text-ink-1'

export function Words({
  of,
  reader,
  answered = false,
}: Reader & {
  of: { item: ItemWire; vote: VoteWire; amount?: string | null }[]
  answered?: boolean
}) {
  const { money } = useBoard()
  return (
    <ul className="flex flex-col gap-3">
      {of.map(({ item, vote, amount = null }) => (
        <li key={vote.id}>
          <p className="flex flex-wrap justify-between gap-x-3 text-12 text-ink-3">
            <span>
              {markedName(vote)}
              {answered && `, ${ANSWER_WORDS[vote.answer].toLowerCase()}`}
              {amount !== null && `, прежняя сумма ${money.text(BigInt(amount))}`}
            </span>
            <span className="text-ink-2">{item.articleName}</span>
          </p>
          {vote.comment !== null && <p className={TEXT}>{vote.comment}</p>}
          {answered && <SaidAfter vote={vote} reader={reader} />}
        </li>
      ))}
    </ul>
  )
}

/** The answers that count no more, one click away. */
export function Replaced({
  of,
  reader,
  className,
}: Reader & { of: React.ComponentProps<typeof Words>['of']; className?: string }) {
  return (
    <Collapsible className={className}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="group/replaced -ml-2.5 text-ink-2 max-md:h-11">
          Прежние ответы: {of.length}
          <ChevronDownIcon
            aria-hidden
            className="transition-transform duration-200 group-data-[state=open]/replaced:rotate-180 motion-reduce:transition-none"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-1 pb-2">
        <Words of={of} reader={reader} answered />
      </CollapsibleContent>
    </Collapsible>
  )
}

/** What was held against an amount that is no longer voted on: told by name, waiting for nobody. */
export function Former({
  of,
  reader,
  className,
}: Reader & { of: FormerObjection[]; className?: string }) {
  const { money } = useBoard()
  const headingId = React.useId()
  return (
    <section aria-labelledby={headingId} className={className}>
      <h3 id={headingId} className="text-13 font-semibold text-ink-1">
        Возражения против прежних сумм
      </h3>
      <p className="mb-2 text-12 text-ink-2">
        Сумма с тех пор изменилась, и они больше не учитываются.
      </p>
      <ul className="flex flex-col gap-3">
        {of.map(({ item, objection }) => (
          <li key={objection.voteId}>
            <p className="text-12 text-ink-2">
              {item.articleName}, прежняя сумма {money.text(BigInt(objection.amount))}
            </p>
            <Who name={markedName(objection)} at={objection.votedAt} />
            <p className="text-13 break-words whitespace-pre-line text-ink-2">
              {objection.comment}
            </p>
            <SaidAfter vote={{ ...objection, lifting: null }} reader={reader} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The replies to an objection and its lifting, in their order. */
export function SaidAfter({ vote, reader }: Reader & { vote: Parameters<typeof saidAfter>[0] }) {
  const said = saidAfter(vote)
  if (said.length === 0) return null
  return (
    <ol className="mt-1 flex flex-col gap-2 border-l border-line-strong pl-3">
      {said.map((one) => (
        <SaidLine key={`${one.kind}-${one.id}`} one={one} own={one.memberId === reader} />
      ))}
    </ol>
  )
}

export function Who({ name, at }: { name: string; at: string }) {
  return (
    <p className="flex flex-wrap justify-between gap-x-3 text-12 text-ink-3">
      <span>{name}</span>
      <time dateTime={at} className="tabular-nums">
        {momentText(at)}
      </time>
    </p>
  )
}

function SaidLine({ one, own }: { one: Said; own: boolean }) {
  return (
    <li>
      <Who
        name={
          one.kind === 'reply'
            ? own
              ? 'Ваш ответ'
              : `${one.name}, ответ автора`
            : `${own ? 'Вы' : one.name}: возражение снято`
        }
        at={one.at}
      />
      {one.kind === 'reply' && <p className={TEXT}>{one.body}</p>}
    </li>
  )
}
