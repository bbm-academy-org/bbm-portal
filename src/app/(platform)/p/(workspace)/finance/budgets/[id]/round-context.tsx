'use client'

import React from 'react'
import { toast } from 'sonner'

import type { BudgetBoardBody, BudgetVotesCheckBody } from '../../api/budgets/budget-contract'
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
  replaces: BudgetVotesCheckBody['replaces']
  /** What the server says about an answer that ends the round; null when it goes on. */
  ending: string | null
  answer: (agreed: boolean) => void
}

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

  const vote: RoundActs['vote'] = (ballot, said) => {
    const oneClick =
      ballot.whole === undefined && !ballot.answers?.some(({ comment }) => comment !== undefined)
    return run(
      said,
      async () => {
        const votes = `${BUDGETS_API}/rounds/${round.id}/votes`
        const check = await ask<BudgetVotesCheckBody>(`${votes}/check`, 'POST', ballot)
        if (!check.ok) return check.message
        const { replaces, endsRound, message } = check.body
        if (endsRound || replaces.length > 0) {
          const agreed = await confirm({ replaces, ending: endsRound ? (message ?? '') : null })
          if (!agreed) return undefined
        }
        const send = (endingAccepted: boolean) =>
          ask(votes, 'POST', { ...ballot, ...(endingAccepted && { endingAccepted }) })
        let answer = await send(endsRound)
        if (!answer.ok && answer.status === 409 && !endsRound) {
          // Another answer came in between, and now this one would end the round.
          if (!(await confirm({ replaces: [], ending: answer.message }))) return undefined
          answer = await send(true)
        }
        return answer.ok ? null : answer.message
      },
      oneClick,
    )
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
  return (
    <RoundContext.Provider
      value={{ board, round, busy, act, vote, typed, keepTyped, writing, setWriting }}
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

function BallotQuestion({
  question: { replaces, ending, answer },
  open,
  onOpenChange,
}: {
  question: Question
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={ending === null ? 'Заменить ваши ответы?' : 'Закончить голосование этим ответом?'}
      description={
        ending === null
          ? 'По этим статьям вы уже ответили иначе. Ответ на весь бюджет заменит ваши ответы.'
          : refusalText(ending)
      }
      confirm={ending === null ? 'Заменить' : 'Ответить и закончить'}
      busyText="Отправляем…"
      cancel="Не отвечать"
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
