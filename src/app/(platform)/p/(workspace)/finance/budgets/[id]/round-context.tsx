'use client'

import React from 'react'
import { toast } from 'sonner'

import type {
  BudgetBoardBody,
  BudgetReactionCheckBody,
  BudgetVotesCheckBody,
} from '../../api/budgets/budget-contract'
import { refusalText } from '../board-view'
import { ANSWER_WORDS, type Answer, type RoundWire } from '../vote-view'

import { ConfirmDialog } from './ConfirmDialog'
import { ask, BUDGETS_API, readBoard } from './requests'

export type Ballot = {
  whole?: { answer: 'yes' | 'objection'; comment?: string }
  answers?: { lineId: number; answer: Answer; comment?: string }[]
}

/** The refusal in words, null when it was done, undefined when the person turned back. */
export type Outcome = string | null | undefined

type RoundActs = {
  board: BudgetBoardBody
  round: RoundWire
  /** An act is on its way: another one waits for it. */
  busy: boolean
  /** One act at an address of the budgets; `said` is what the screen announces after it. */
  act: (method: 'POST' | 'PUT', path: string, body: unknown, said: string) => Promise<Outcome>
  /** An answer: checked first, confirmed when it replaces others or ends the round. */
  vote: (ballot: Ballot, said: string) => Promise<Outcome>
  /** «Снимаю возражение», checked and confirmed the same way. */
  lift: (voteId: number, said: string) => Promise<Outcome>
  /** «Ответ не снимает возражение», the same. */
  reject: (replyId: number, said: string) => Promise<Outcome>
  /** The objections with an open form of a reply. */
  replying: readonly number[]
  setReplying: (voteId: number, open: boolean) => void
  /** Takes the reader to an objection, with the form of the reply where they are to write one. */
  goTo: (voteId: number, reply: boolean) => void
  /** What was typed and not sent, by the name of its field: it outlives a closed form. */
  typed: ReadonlyMap<string, string>
  keepTyped: (field: string, text: string | null) => void
  /** The articles with an open form of words: their column stays while there is one. */
  writing: readonly { lineId: number; answer: Answer }[]
  setWriting: (lineId: number, answer: Answer | null) => void
}

const RoundContext = React.createContext<RoundActs | null>(null)

export function useRound(): RoundActs {
  const round = React.useContext(RoundContext)
  if (round === null) throw new Error('The parts of a vote need its context.')
  return round
}

type Question = {
  act: 'vote' | 'lift' | 'reject'
  replaces: BudgetVotesCheckBody['replaces']
  /** What the server says about an answer that ends the round; null when it goes on. */
  ending: string | null
  answer: (agreed: boolean) => void
}

export const threadId = (voteId: number) => `objection-${voteId}`

const WAIT = 'Предыдущее действие ещё отправляется. Подождите и повторите.'

export function RoundActsProvider({
  board,
  round,
  onFresh,
  children,
}: {
  board: BudgetBoardBody
  round: RoundWire
  onFresh: (board: BudgetBoardBody) => void
  children: React.ReactNode
}) {
  const [busy, setBusy] = React.useState(false)
  const running = React.useRef(false)
  const [typed] = React.useState(() => new Map<string, string>())
  const [writing, setForms] = React.useState<RoundActs['writing']>([])
  const [replying, setReplies] = React.useState<readonly number[]>([])
  const [question, setQuestion] = React.useState<Question | null>(null)
  const [asking, setAsking] = React.useState(false)

  const confirm = (about: Omit<Question, 'answer'>) =>
    new Promise<boolean>((answer) => {
      setQuestion({ ...about, answer })
      setAsking(true)
    })

  /** One act at a time, and the board read after it whatever came of it: rights go with time. */
  async function run(
    said: string,
    send: () => Promise<Outcome>,
    oneClick = false,
  ): Promise<Outcome> {
    if (running.current) return WAIT
    running.current = true
    setBusy(true)
    const outcome = await send()
    const fresh = await readBoard(board.budget.id)
    if (outcome === null) {
      const ended = fresh.ok && fresh.body.round?.stage === 'finished'
      toast.success(ended ? `${said}. Голосование закончилось, итог подведён` : said)
      if (!fresh.ok) toast.error('Записано, но экран не обновился. Обновите страницу.')
    } else if (outcome !== undefined && oneClick && fresh.ok && !fresh.body.rights.vote) {
      // The answers leave the table with the vote, and the place of this refusal with them.
      toast.error(outcome, { duration: 10_000 })
    }
    if (fresh.ok) onFresh(fresh.body)
    running.current = false
    setBusy(false)
    return outcome
  }

  const act: RoundActs['act'] = (method, path, body, said) =>
    run(said, async () => {
      const answer = await ask(`${BUDGETS_API}/${path}`, method, body)
      return answer.ok ? null : answer.message
    })

  /** Ask what the act would do, let the person confirm that, and only then do it. */
  async function confirmed(
    about: Question['act'],
    path: string,
    body: object | undefined,
  ): Promise<Outcome> {
    const address = `${BUDGETS_API}/${path}`
    const check = await ask<BudgetReactionCheckBody & Partial<BudgetVotesCheckBody>>(
      `${address}/check`,
      'POST',
      body,
    )
    if (!check.ok) return check.message
    const { replaces = [], endsRound, message } = check.body
    if (endsRound || replaces.length > 0) {
      const ending = endsRound ? (message ?? '') : null
      if (!(await confirm({ act: about, replaces, ending }))) return undefined
    }
    const send = (endingAccepted: boolean) =>
      ask(address, 'POST', endingAccepted ? { ...body, endingAccepted } : body)
    let answer = await send(endsRound)
    if (!answer.ok && answer.status === 409 && !endsRound) {
      // Another act came in between, and now this one would end the round.
      if (!(await confirm({ act: about, replaces: [], ending: answer.message }))) return undefined
      answer = await send(true)
    }
    return answer.ok ? null : answer.message
  }

  const lift: RoundActs['lift'] = (voteId, said) =>
    run(said, () => confirmed('lift', `objections/${voteId}/lift`, undefined))
  const reject: RoundActs['reject'] = (replyId, said) =>
    run(said, () => confirmed('reject', `replies/${replyId}/reject`, undefined))

  const vote: RoundActs['vote'] = (ballot, said) => {
    const oneClick =
      ballot.whole === undefined && !ballot.answers?.some(({ comment }) => comment !== undefined)
    return run(said, () => confirmed('vote', `rounds/${round.id}/votes`, ballot), oneClick)
  }

  const keepTyped = (field: string, text: string | null) => {
    if (text === null) typed.delete(field)
    else typed.set(field, text)
  }
  const setWriting: RoundActs['setWriting'] = (lineId, answer) =>
    setForms((forms) => [
      ...forms.filter((form) => form.lineId !== lineId),
      ...(answer === null ? [] : [{ lineId, answer }]),
    ])
  const setReplying: RoundActs['setReplying'] = (voteId, open) =>
    setReplies((all) => [...all.filter((id) => id !== voteId), ...(open ? [voteId] : [])])
  const goTo: RoundActs['goTo'] = (voteId, reply) => {
    if (reply) setReplying(voteId, true)
    // After the form is drawn: it takes the focus itself, and an open one gets it here.
    setTimeout(() => {
      const thread = document.getElementById(threadId(voteId))
      thread?.scrollIntoView({ block: 'center' })
      ;(thread?.querySelector('textarea') ?? thread)?.focus({ preventScroll: true })
    })
  }
  return (
    <RoundContext.Provider
      value={{
        board,
        round,
        busy,
        act,
        vote,
        lift,
        reject,
        replying,
        setReplying,
        goTo,
        typed,
        keepTyped,
        writing,
        setWriting,
      }}
    >
      {children}
      {question !== null && (
        <BallotQuestion
          question={question}
          open={asking}
          onOpenChange={(open) => {
            setAsking(open)
            // Closed without the button: a promise already answered does not change.
            if (!open) question.answer(false)
          }}
        />
      )}
    </RoundContext.Provider>
  )
}

/** What the dialog asks about each act, and its button. */
const ENDING_WORDS: Record<Question['act'], [title: string, confirm: string]> = {
  vote: ['Закончить голосование этим ответом?', 'Ответить и закончить'],
  lift: ['Снять возражение и закончить голосование?', 'Снять и закончить'],
  reject: ['Оставить возражение и закончить голосование?', 'Оставить и закончить'],
}

function BallotQuestion({
  question: { act, replaces, ending, answer },
  open,
  onOpenChange,
}: {
  question: Question
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [title, confirm] =
    ending === null ? ['Заменить ваши ответы?', 'Заменить'] : ENDING_WORDS[act]
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={
        ending === null
          ? 'По этим статьям вы уже ответили иначе. Ответ на весь бюджет заменит ваши ответы.'
          : refusalText(ending)
      }
      confirm={confirm}
      busyText="Отправляем…"
      cancel="Вернуться"
      onConfirm={async () => {
        answer(true)
        return null
      }}
    >
      {replaces.length > 0 && (
        <div className="mt-2 text-13 text-ink-1">
          {ending !== null && <p className="mb-1">Он заменит и ваши прежние ответы:</p>}
          <ul className="flex max-h-60 list-disc flex-col gap-1 overflow-y-auto pl-4 marker:text-ink-3">
            {replaces.map((one) => (
              <li key={one.lineId} className="break-words">
                {one.articleName}: сейчас «{ANSWER_WORDS[one.answer]}»
              </li>
            ))}
          </ul>
        </div>
      )}
    </ConfirmDialog>
  )
}
