'use client'

import { ChevronDownIcon } from 'lucide-react'

import { Button } from '@/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/collapsible'
import { Panel } from '@/ui/panel'

import {
  currentVote,
  formerObjectionsOf,
  lineOf,
  MARKS,
  momentText,
  onVote,
  replacedOf,
  voterMarks,
  type ItemWire,
  type RoundWire,
} from '../vote-view'

import { useBoard } from './board-context'
import { Former, Replaced, SaidAfter } from './Said'
import { AmountBefore, ChangeNotes } from './vote-cells'

/** The votes cancelled before this proposal, as they were voted: collapsed (EARS-1004). */
export function EarlierVotes({
  rounds,
  reader,
}: {
  rounds: readonly RoundWire[]
  reader: number | null
}) {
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
                <EarlierVote round={round} reader={reader} />
              </CollapsibleContent>
            </Collapsible>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function EarlierVote({ round, reader }: { round: RoundWire; reader: number | null }) {
  const former = formerObjectionsOf(round)
  const replaced = replacedOf(round)
  return (
    <>
      <ul className="flex flex-col gap-3 text-13">
        {round.items.map((item) => (
          <EarlierItem key={lineOf(item)} item={item} voters={round.voters} reader={reader} />
        ))}
      </ul>
      {former.length > 0 && (
        <Former of={former} reader={reader} className="mt-3 border-t border-line pt-3" />
      )}
      {replaced.length > 0 && (
        <Replaced of={replaced} reader={reader} className="mt-3 border-t border-line pt-2" />
      )}
    </>
  )
}

/** When it was opened and what it was on, by the rule of the figure of a vote (EARS-1014). */
function earlierVoteLine(round: RoundWire, text: (amount: bigint) => string): string {
  const { sum, whole } = onVote(round)
  const budget = whole === null ? '' : `, весь бюджет ${text(whole)}`
  return `Открыто ${momentText(round.openedAt)}, ${text(sum)}${budget}`
}

function EarlierItem({
  item,
  voters,
  reader,
}: { item: ItemWire; reader: number | null } & Pick<RoundWire, 'voters'>) {
  const { money } = useBoard()
  return (
    <li>
      <div className="flex flex-wrap justify-between gap-x-4 text-ink-1">
        <p className="min-w-0 font-medium break-words">{item.articleName}</p>
        <div className="ml-auto text-right tabular-nums">
          <span className="font-medium">
            {item.status === 'removed' ? 'снята с голосования' : money.text(BigInt(item.amount))}
          </span>
          <AmountBefore item={item} />
        </div>
      </div>
      <ChangeNotes item={item} />
      {item.status !== 'removed' && (
        <ul className="text-12 text-ink-2">
          {voterMarks(item, voters).map(({ memberId, name, kind }) => {
            const vote = currentVote(item, memberId)
            return (
              <li key={memberId} className="break-words">
                {name}: {MARKS[kind].word}
                {vote !== null && vote.comment !== null && `. ${vote.comment}`}
                {vote !== null && <SaidAfter vote={vote} reader={reader} />}
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}
