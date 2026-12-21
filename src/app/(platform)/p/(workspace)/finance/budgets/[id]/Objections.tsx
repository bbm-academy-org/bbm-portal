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
  isLifted,
  replacedOf,
  saidAfter,
  standingOf,
  threadsOf,
  wishesOf,
  type ItemWire,
  type Said,
  type Thread,
  type VoteWire,
} from '../vote-view'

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
          {answered && <SaidAfter vote={vote} />}
        </li>
      ))}
    </ul>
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

/** What the thread itself does not show: a reply that never came, or one to earlier words. */
function missingWord(thread: Thread, { memberId, isAuthor }: Reader): string | null {
  const { item, vote } = thread
  if (vote.replies.length > 0 || vote.objection === null) return null
  const earlier = earlierReply(thread)
  const answered =
    earlier !== undefined && earlier.author.id === memberId ? 'Вы отвечали' : 'Автор отвечал'
  if (vote.objection.status === 'rejected') {
    return `${answered} на прежние слова этого возражения, и ответ его не снял. Он ниже, в «Прежних ответах».`
  }
  if (earlier !== undefined) {
    return `${answered} на прежние слова этого возражения. Ответ ниже, в «Прежних ответах», а на новые слова ответа ${item.open ? 'ещё нет' : 'не было'}.`
  }
  if (item.open) return null
  return isAuthor ? 'Вы на это возражение не ответили.' : 'Автор на это возражение не ответил.'
}

type Reader = { memberId: number | null; isAuthor: boolean }

function ObjectionThread(thread: Thread) {
  const { item, vote } = thread
  const {
    board,
    round,
    busy,
    act,
    lift: liftIt,
    reject: rejectIt,
    typed,
    keepTyped,
    ...forms
  } = useRound()
  // The words of the table, so that one article does not read as two.
  const { word, tone } = standingOf(item, round.stage)
  const { reply, lift, reject } = board.rights
  const replying = forms.replying.includes(vote.id)
  const setReplying = (open: boolean) => forms.setReplying(vote.id, open)
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const ref = React.useRef<HTMLLIElement>(null)
  const rejectable = vote.replies.filter(({ id }) => reject.includes(id)).at(-1)
  const field = `reply-${vote.id}`
  const next = vote.objection?.next ?? null
  const { memberId } = board.rights
  const missing = missingWord(thread, {
    memberId,
    isAuthor: board.budget.author.id === memberId,
  })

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
      {next !== null && <p className="text-12 text-ink-2">{next}</p>}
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
                void run('reject', () =>
                  rejectIt(
                    rejectable.id,
                    `Записано: ответ по статье «${item.articleName}» не снимает возражение`,
                  ),
                ),
            )}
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

/** The replies to an objection and what the objector said to them, in their order. */
function SaidAfter({ vote }: Pick<Thread, 'vote'>) {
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
            : `${own ? 'Вы' : one.name}: ${one.kind === 'reject' ? 'ответ не снимает возражение' : 'возражение снято'}`
        }
        at={one.at}
      />
      {one.kind === 'reply' && <p className={TEXT}>{one.body}</p>}
    </li>
  )
}
