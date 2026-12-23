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
  formerObjectionsOf,
  isLifted,
  momentText,
  objectionState,
  replacedOf,
  saidAfter,
  threadsOf,
  wishesOf,
  type FormerObjection,
  type ItemWire,
  type Said,
  type Thread,
  type VoteWire,
} from '../vote-view'

import { useBoard } from './board-context'
import { threadId, useRound, type Outcome } from './round-context'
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
  const former = formerObjectionsOf(round)
  const over = !round.open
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
          {former.length > 0
            ? 'Против нынешних сумм возражений нет.'
            : over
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
      {former.length > 0 && <Former of={former} />}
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
              {vote.name}
              {answered && `, ${ANSWER_WORDS[vote.answer].toLowerCase()}`}
              {amount !== null && `, прежняя сумма ${money.text(BigInt(amount))}`}
            </span>
            <span className="text-ink-2">{item.articleName}</span>
          </p>
          {vote.comment !== null && <p className={TEXT}>{vote.comment}</p>}
          {answered && <SaidAfter vote={vote} />}
        </li>
      ))}
    </ul>
  )
}

/** What was held against an amount that is no longer voted on: told by name, waiting for nobody. */
function Former({ of }: { of: FormerObjection[] }) {
  const { money } = useBoard()
  return (
    <section aria-labelledby="budget-former" className="border-t border-line px-4 pt-3 pb-4">
      <h3 id="budget-former" className="text-13 font-semibold text-ink-1">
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
            <Who name={objection.name} at={objection.votedAt} />
            <p className="text-13 break-words whitespace-pre-line text-ink-2">
              {objection.comment}
            </p>
            <SaidAfter vote={{ ...objection, lifting: null }} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The last reply to earlier words of the same objection: another answer in between ends it. */
function earlierReply({ item, vote }: Thread): VoteWire['replies'][number] | undefined {
  const own = item.votes.filter(({ memberId, id }) => memberId === vote.memberId && id !== vote.id)
  for (const one of own.reverse()) {
    if (one.answer !== 'objection' || isLifted(one)) return undefined
    if (one.replies.length > 0) return one.replies.at(-1)
  }
  return undefined
}

/** What the thread itself does not show: a reply to earlier words of this objection. */
function missingWord(thread: Thread, memberId: number | null): string | null {
  const { item, vote } = thread
  if (vote.replies.length > 0 || vote.objection === null) return null
  const open = item.status === 'open'
  const earlier = earlierReply(thread)
  const answered =
    earlier !== undefined && earlier.author.id === memberId ? 'Вы отвечали' : 'Автор отвечал'
  if (earlier !== undefined) {
    return `${answered} на прежние слова этого возражения. Ответ ниже, в «Прежних ответах», а на новые слова ответа ${open ? 'ещё нет' : 'не было'}.`
  }
  return null
}

function ObjectionThread(thread: Thread) {
  const { item, vote } = thread
  const { board, busy, reply: replyTo, lift: liftIt, typed, keepTyped, ...forms } = useRound()
  const { reply, lift } = board.rights
  const replying = forms.replying.includes(vote.id)
  const setReplying = (open: boolean) => forms.setReplying(vote.id, open)
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const ref = React.useRef<HTMLLIElement>(null)
  const field = `reply-${vote.id}`
  const { memberId } = board.rights
  const { word, tone, line } = objectionState(thread, memberId)
  const missing = missingWord(thread, memberId)

  // Once drawn anew, the focus goes to the button of the act, or to what is left in the thread.
  const [done, setDone] = React.useState<{ action: string } | null>(null)
  React.useEffect(() => {
    if (done === null || document.activeElement !== document.body) return
    const its = ref.current?.querySelector<HTMLElement>(`[data-act=${done.action}]`)
    ;(its ?? ref.current?.querySelector<HTMLElement>('button') ?? ref.current)?.focus()
  }, [done])
  const run = async (action: string, send: () => Promise<Outcome>) => {
    setRefusal(null)
    const outcome = await send()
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
      id={threadId(vote.id)}
      tabIndex={-1}
      className="flex flex-col gap-2 border-t border-line px-4 py-3 outline-none first:border-t-0 first:pt-0 focus-visible:bg-raised"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="min-w-0 text-13 font-semibold break-words text-ink-1">{item.articleName}</h3>
        <KpiChip tone={TONE_CHIP[tone]}>{word}</KpiChip>
      </div>
      <div>
        <Who
          name={vote.memberId === memberId ? 'Вы возражаете' : `${vote.name} возражает`}
          at={vote.votedAt}
        />
        <p className={TEXT}>{vote.comment}</p>
      </div>
      <SaidAfter vote={vote} />
      {missing !== null && <p className="text-12 text-ink-2">{missing}</p>}
      {line !== null && <p className="text-12 text-ink-2">{line}</p>}
      {(canReply || canLift) && (
        <div className="flex flex-wrap gap-2">
          {canReply &&
            button('reply', vote.replies.length === 0 ? 'Ответить' : 'Дополнить ответ', () => {
              setRefusal(null)
              setReplying(true)
            })}
          {canLift &&
            button(
              'lift',
              'Снимаю возражение',
              () =>
                void run('lift', () =>
                  liftIt(vote.id, `Возражение по статье «${item.articleName}» снято`),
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
            replyTo(vote.id, body, `Ответ на возражение по статье «${item.articleName}» отправлен`)
          }
          onCancel={closeForm}
        />
      )}
    </li>
  )
}

/** The replies to an objection and its lifting, in their order. */
function SaidAfter({ vote }: { vote: Parameters<typeof saidAfter>[0] }) {
  const said = saidAfter(vote)
  if (said.length === 0) return null
  return (
    <ol className="mt-1 flex flex-col gap-2 border-l border-line-strong pl-3">
      {said.map((one) => (
        <SaidLine key={`${one.kind}-${one.id}`} {...one} />
      ))}
    </ol>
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
  const own = one.memberId === useRound().board.rights.memberId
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
