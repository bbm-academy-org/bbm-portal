'use client'

import { ChevronDownIcon } from 'lucide-react'

import { Button } from '@/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/collapsible'
import { Panel } from '@/ui/panel'

import {
  currentVote,
  isLifted,
  lineOf,
  MARKS,
  momentText,
  onVote,
  voterMarks,
  type ItemWire,
  type RoundWire,
} from '../vote-view'

import { useBoard } from './board-context'

/** The votes cancelled before this proposal, as they were voted: collapsed (EARS-1004). */
export function EarlierVotes({ rounds }: { rounds: readonly RoundWire[] }) {
  const { money } = useBoard()
  if (rounds.length === 0) return null
  return (
    <Panel title="Отменённые голосования" titleId="budget-earlier-votes">
      <ul className="flex flex-col">
        {[...rounds].reverse().map((round) => (
          <li
            key={round.id}
            className="border-t border-line py-1 first:border-t-0 first:pt-0 last:pb-0"
          >
            <Collapsible>
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="group/earlier -ml-2.5 h-auto min-h-8 max-w-full justify-start py-1 text-left whitespace-normal text-ink-1 max-md:min-h-11"
                >
                  {earlierVoteLine(round, money.text)}
                  <ChevronDownIcon
                    aria-hidden
                    className="transition-transform duration-200 group-data-[state=open]/earlier:rotate-180 motion-reduce:transition-none"
                  />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-1 pb-2">
                <ul className="flex flex-col gap-3 text-13">
                  {round.items.map((item) => (
                    <EarlierItem key={lineOf(item)} item={item} round={round} />
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** When it was opened and what it was on, by the rule of the figure of a vote (EARS-1014). */
function earlierVoteLine(round: RoundWire, text: (amount: bigint) => string): string {
  const { sum, whole } = onVote(round)
  const budget = whole === null ? '' : `, весь бюджет ${text(whole)}`
  return `Открыто ${momentText(round.openedAt)}, ${text(sum)}${budget}`
}

function EarlierItem({ item, round }: { item: ItemWire; round: RoundWire }) {
  const { money } = useBoard()
  return (
    <li>
      <p className="flex flex-wrap justify-between gap-x-4 font-medium text-ink-1">
        <span className="min-w-0 break-words">{item.articleName}</span>
        <span className="tabular-nums">
          {item.status === 'removed' ? 'снята с голосования' : money.text(BigInt(item.amount))}
        </span>
      </p>
      {item.status !== 'removed' && (
        <ul className="text-12 text-ink-2">
          {voterMarks(item, round.voters).map(({ memberId, name, kind }) => {
            const vote = currentVote(item, memberId)
            const words = vote === null || isLifted(vote) ? null : vote.comment
            return (
              <li key={memberId} className="break-words">
                {name}: {MARKS[kind].word}
                {words !== null && `. ${words}`}
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}
