'use client'

import { ChevronDownIcon } from 'lucide-react'
import React from 'react'

import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/ui/collapsible'
import { KpiChip } from '@/ui/kpi-tile'
import { Panel } from '@/ui/panel'

import {
  ANSWER_WORDS,
  momentText,
  replacedOf,
  saidAfter,
  threadsOf,
  untilText,
  wishesOf,
  type ItemWire,
  type Said,
  type Thread,
  type VoteWire,
} from '../vote-view'

import { useRound, type Outcome } from './round-context'
import { TONE_CHIP } from './vote-cells'
import { WAITING } from './WholeVote'
import { WordsForm } from './WordsForm'

const TEXT = 'text-13 break-words whitespace-pre-line text-ink-1'

/** Objections with what was said after them, the wishes, and the answers since replaced. */
export function Objections() {
  const { round } = useRound()
  const threads = threadsOf(round)
  const wishes = wishesOf(round)
  const replaced = replacedOf(round)
  const over = round.stage === 'finished' || round.stage === 'withdrawn'
  return (
    <Panel
      title={
        <>
          Возражения и ответы{' '}
          {threads.length > 0 && <KpiChip tone="neutral">{threads.length}</KpiChip>}
        </>
      }
      titleId="budget-objections"
      bodyClassName="px-0 pb-0"
    >
      {threads.length === 0 ? (
        <p className="px-4 pb-4 text-13 text-ink-2">
          {over
            ? 'Возражений не было.'
            : 'Возражений пока нет. Когда кто-то возразит, здесь будут причина и ответ автора.'}
        </p>
      ) : (
        <ul className="flex flex-col">
          {threads.map((thread) => (
            <ObjectionThread key={thread.vote.id} {...thread} />
          ))}
        </ul>
      )}
      {wishes.length > 0 && (
        <section aria-labelledby="budget-wishes" className="border-t border-line px-4 pt-3 pb-4">
          <h3 id="budget-wishes" className="mb-2 text-13 font-semibold text-ink-1">
            Пожелания
          </h3>
          <Words of={wishes} />
        </section>
      )}
      {replaced.length > 0 && (
        <Collapsible className="border-t border-line px-4 py-2">
          <CollapsibleTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="group/earlier -ml-2.5 text-ink-2 max-md:h-11"
            >
              Прежние ответы: {replaced.length}
              <ChevronDownIcon
                aria-hidden
                className="transition-transform duration-200 group-data-[state=open]/earlier:rotate-180 motion-reduce:transition-none"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-1 pb-2">
            <Words of={replaced} answered />
          </CollapsibleContent>
        </Collapsible>
      )}
    </Panel>
  )
}

function Words({
  of,
  answered = false,
}: {
  of: { item: ItemWire; vote: VoteWire }[]
  answered?: boolean
}) {
  return (
    <ul className="flex flex-col gap-3">
      {of.map(({ item, vote }) => (
        <li key={vote.id}>
          <p className="flex flex-wrap justify-between gap-x-3 text-12 text-ink-3">
            <span>
              {vote.name}
              {answered && `, ${ANSWER_WORDS[vote.answer].toLowerCase()}`}
            </span>
            <span className="text-ink-2">{item.articleName}</span>
          </p>
          <p className={TEXT}>{vote.comment}</p>
        </li>
      ))}
    </ul>
  )
}

/** What can still be said about it and until when; the days come from the read (EARS-1028). */
function timeLeft({ item, vote }: Thread): string | null {
  const objection = vote.objection
  if (objection === null || !item.open) return null
  if (objection.status === 'replied' && objection.rejectUntil !== null) {
    return `${vote.name} может сказать, что ответ не снимает возражение, ${untilText(objection.rejectUntil)}`
  }
  if (objection.replyUntil === null) return null
  return objection.status === 'no_reply'
    ? `Автор может ответить ${untilText(objection.replyUntil)}`
    : objection.status === 'rejected'
      ? `Автор может дополнить ответ ${untilText(objection.replyUntil)}`
      : null
}

function ObjectionThread(thread: Thread) {
  const { item, vote, word, tone } = thread
  const { board, busy, act, typed, keepTyped } = useRound()
  const { reply, lift, reject } = board.rights
  const [replying, setReplying] = React.useState(false)
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const ref = React.useRef<HTMLLIElement>(null)
  const said = saidAfter(vote)
  const rejectable = vote.replies.filter(({ id }) => reject.includes(id)).at(-1)
  const field = `reply-${vote.id}`
  const left = timeLeft(thread)

  // Once drawn anew, the focus goes to the button of the act, or to what is left in the thread.
  const [done, setDone] = React.useState<{ action: string } | null>(null)
  React.useEffect(() => {
    if (done === null || document.activeElement !== document.body) return
    const its = ref.current?.querySelector<HTMLElement>(`[data-act=${done.action}]`)
    ;(its ?? ref.current?.querySelector<HTMLElement>('button') ?? ref.current)?.focus()
  }, [done])
  const run = async (action: string, path: string, words: string) => {
    setRefusal(null)
    const outcome: Outcome = await act('POST', path, undefined, words)
    setRefusal(outcome ?? null)
    setDone({ action })
  }
  const closeForm = () => {
    setReplying(false)
    setDone({ action: 'reply' })
  }
  const button = (action: string, words: string, onClick: () => void) => (
    <Button
      variant="outline"
      size="sm"
      data-act={action}
      aria-disabled={busy || undefined}
      className={`${WAITING} max-md:h-11`}
      onClick={() => {
        if (!busy) onClick()
      }}
    >
      {words}
    </Button>
  )
  const canReply = reply.includes(vote.id) && !replying
  const canLift = lift.includes(vote.id)
  return (
    <li
      ref={ref}
      tabIndex={-1}
      className="flex flex-col gap-2 border-t border-line px-4 py-3 outline-none first:border-t-0 first:pt-0 focus-visible:bg-raised"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="min-w-0 text-13 font-semibold break-words text-ink-1">{item.articleName}</h3>
        <KpiChip tone={TONE_CHIP[tone]}>{word}</KpiChip>
      </div>
      <div>
        <Who name={`${vote.name} возражает`} at={vote.votedAt} />
        <p className={TEXT}>{vote.comment}</p>
      </div>
      {said.length > 0 && (
        <ol className="flex flex-col gap-2 border-l border-line-strong pl-3">
          {said.map((one) => (
            <SaidLine key={`${one.kind}-${one.id}`} {...one} />
          ))}
        </ol>
      )}
      {left !== null && <p className="text-12 text-ink-2">{left}</p>}
      {(canReply || canLift || rejectable !== undefined) && (
        <div className="flex flex-wrap gap-2">
          {canReply &&
            button('reply', vote.replies.length === 0 ? 'Ответить' : 'Дополнить ответ', () => {
              setRefusal(null)
              setReplying(true)
            })}
          {rejectable !== undefined &&
            button(
              'reject',
              'Ответ не снимает возражение',
              () =>
                void run(
                  'reject',
                  `replies/${rejectable.id}/reject`,
                  `Записано: ответ по статье «${item.articleName}» не снимает возражение`,
                ),
            )}
          {canLift &&
            button(
              'lift',
              'Снимаю возражение',
              () =>
                void run(
                  'lift',
                  `objections/${vote.id}/lift`,
                  `Возражение по статье «${item.articleName}» снято`,
                ),
            )}
        </div>
      )}
      {refusal !== null && (
        <Alert variant="destructive">
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      )}
      {replying && (
        <WordsForm
          label={`Ответ на возражение: ${item.articleName}`}
          missing="Напишите ответ."
          submit="Отправить ответ"
          busyText="Отправляем…"
          first={typed.get(field)}
          keep={(text) => {
            keepTyped(field, text)
            if (text === null) closeForm()
          }}
          onSubmit={(body) =>
            act(
              'POST',
              `objections/${vote.id}/replies`,
              { body },
              `Ответ на возражение по статье «${item.articleName}» отправлен`,
            )
          }
          onCancel={closeForm}
        />
      )}
    </li>
  )
}

function Who({ name, at }: { name: string; at: string }) {
  return (
    <p className="flex flex-wrap justify-between gap-x-3 text-12 text-ink-3">
      <span>{name}</span>
      <time dateTime={at} className="tabular-nums">
        {momentText(at)}
      </time>
    </p>
  )
}

function SaidLine(one: Said) {
  return (
    <li>
      <Who
        name={
          one.kind === 'reply'
            ? `${one.name}, ответ автора`
            : `${one.name}: ${one.kind === 'reject' ? 'ответ не снимает возражение' : 'возражение снято'}`
        }
        at={one.at}
      />
      {one.kind === 'reply' && <p className={TEXT}>{one.body}</p>}
    </li>
  )
}
