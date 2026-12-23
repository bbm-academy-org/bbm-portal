'use client'

import React from 'react'
import { toast } from 'sonner'

import type { LineId } from '@/lib/finance/approval/moves'

import type {
  BudgetBoardBody,
  BudgetPassCheckBody,
  BudgetVotesCheckBody,
} from '../../api/budgets/budget-contract'
import { refusalText } from '../board-view'
import {
  ANSWER_WORDS,
  lineOf,
  openItems,
  threadsOf,
  type Answer,
  type ItemWire,
  type RoundWire,
} from '../vote-view'

import { ConfirmDialog } from './ConfirmDialog'
import { ask, BUDGETS_API, readBoard } from './requests'

export type Ballot = {
  whole?: { answer: 'yes' | 'objection'; comment?: string }
  answers?: { lineId: number; answer: Answer; comment?: string }[]
}

/** The refusal in words, null when it was done, undefined when the person turned back. */
export type Outcome = string | null | undefined

/** Whether the place where a refusal would stand is still there on the board read after it. */
type HasPlace = (after: RoundWire, rights: BudgetBoardBody['rights']) => boolean

type RoundActs = {
  board: BudgetBoardBody
  round: RoundWire
  /** An act is on its way: another one waits for it. */
  busy: boolean
  /**
   * One act at an address of the budgets; `said` is what the screen announces after it, and
   * `hasPlace` tells whether the control that shows its refusal is still there.
   */
  act: (path: string, said: string, body?: object, hasPlace?: HasPlace) => Promise<Outcome>
  /**
   * The server refused even a question about an act. When the act itself is gone on the board
   * read now, that board is shown, and the refusal with it where its place is gone too.
   */
  refused: (
    message: string,
    isGone: (after: BudgetBoardBody) => boolean,
    hasPlace: HasPlace,
  ) => Promise<void>
  /** An answer: checked first, confirmed when it replaces others or makes an article pass. */
  vote: (ballot: Ballot, said: string) => Promise<Outcome>
  /** «Снимаю возражение», checked and confirmed the same way. */
  lift: (voteId: number, said: string) => Promise<Outcome>
  /** A reply to an objection, the same. */
  reply: (voteId: number, body: string, said: string) => Promise<Outcome>
  /** The objections with an open form of a reply. */
  replying: readonly number[]
  setReplying: (voteId: number, open: boolean) => void
  /** Takes the reader to an objection, with the form of the reply where they are to write one. */
  goTo: (voteId: number, reply: boolean) => void
  /** What was typed and not sent, by the name of its field: it outlives a closed form. */
  typed: ReadonlyMap<string, string>
  keepTyped: (field: string, text: string | null) => void
  /**
   * The articles with an open form of words: their column stays while there is one. `lineId` is
   * the amount the form was opened at: the article outlives it (EARS-1020, 1022).
   */
  writing: readonly { line: LineId; lineId: number; answer: Answer }[]
  setWriting: (item: ItemWire, answer: Answer | null) => void
}

const RoundContext = React.createContext<RoundActs | null>(null)

export function useRound(): RoundActs {
  const round = React.useContext(RoundContext)
  if (round === null) throw new Error('The parts of a vote need its context.')
  return round
}

type Question = {
  act: 'vote' | 'lift' | 'reply'
  replaces: BudgetVotesCheckBody['replaces']
  /** What the act makes pass at once, and what the server says about it (EARS-1029). */
  passes: BudgetPassCheckBody['passes']
  message: string
  answer: (agreed: boolean) => void
}

export const threadId = (voteId: number) => `objection-${voteId}`

/** What went into force with an act or beside it, and whether that was the last of it. */
function cameOf(before: RoundWire, after: RoundWire | null): string {
  if (after === null) return ''
  const waited = new Set(openItems(before).map(lineOf))
  const passed = after.items.filter(
    (item) => item.status === 'accepted' && waited.has(lineOf(item)),
  )
  const inForce =
    passed.length === 0
      ? ''
      : passed.length === 1
        ? `. Вступила в силу статья «${passed[0]!.articleName}»`
        : `. Вступило в силу статей: ${passed.length}`
  const over = before.open && !after.open && after.withdrawnAt === null
  return `${inForce}${over ? '. Голосование закончилось' : ''}`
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
  const [replying, setReplies] = React.useState<readonly number[]>([])
  const [question, setQuestion] = React.useState<Question | null>(null)
  const [asking, setAsking] = React.useState(false)

  const confirm = (about: Omit<Question, 'answer'>) =>
    new Promise<boolean>((answer) => {
      setQuestion({ ...about, answer })
      setAsking(true)
    })

  /** A refusal is a toast where the control that would show it is no longer on the screen. */
  const tell = (refusal: string, fresh: BudgetBoardBody, hasPlace: HasPlace) => {
    const { budget, round: after, rights } = fresh
    // A draft or another vote is another screen, and nothing of this one is left on it.
    const sameScreen = budget.draft === null && after?.id === round.id
    if (!sameScreen || !hasPlace(after, rights)) toast.error(refusal, { duration: 10_000 })
  }

  /** One act at a time, and the board read after it whatever came of it: rights go with time. */
  async function run(
    said: string,
    send: () => Promise<Outcome>,
    hasPlace: HasPlace = () => true,
  ): Promise<Outcome> {
    if (running.current) return WAIT
    running.current = true
    setBusy(true)
    const outcome = await send()
    const fresh = await readBoard(board.budget.id)
    if (outcome === null) {
      toast.success(`${said}${fresh.ok ? cameOf(round, fresh.body.round) : ''}`)
      if (!fresh.ok) toast.error('Записано, но экран не обновился. Обновите страницу.')
    } else if (outcome !== undefined && fresh.ok) {
      tell(outcome, fresh.body, hasPlace)
    }
    if (fresh.ok) onFresh(fresh.body)
    running.current = false
    setBusy(false)
    return outcome
  }

  const refused: RoundActs['refused'] = async (message, isGone, hasPlace) => {
    const fresh = await readBoard(board.budget.id)
    // An act under way reads the board itself and tells its own refusal.
    if (running.current || !fresh.ok || !isGone(fresh.body)) return
    tell(message, fresh.body, hasPlace)
    onFresh(fresh.body)
  }

  const act: RoundActs['act'] = (path, said, body, hasPlace) =>
    run(
      said,
      async () => {
        const answer = await ask(`${BUDGETS_API}/${path}`, 'POST', body)
        return answer.ok ? null : answer.message
      },
      hasPlace,
    )

  /** Ask what the act would do, let the person confirm that, and only then do it. */
  async function confirmed(
    about: Question['act'],
    path: string,
    body: object | undefined,
  ): Promise<Outcome> {
    const address = `${BUDGETS_API}/${path}`
    // What a reply says changes nothing about what it makes pass, so its check takes no words.
    const check = () =>
      ask<BudgetPassCheckBody & Partial<BudgetVotesCheckBody>>(
        `${address}/check`,
        'POST',
        about === 'reply' ? undefined : body,
      )
    const send = (passes: Question['passes']) =>
      ask(
        address,
        'POST',
        passes.length === 0 ? body : { ...body, passAccepted: passes.map(({ lineId }) => lineId) },
      )

    const first = await check()
    if (!first.ok) return first.message
    const { passes, message, replaces = [] } = first.body
    if (passes.length > 0 || replaces.length > 0) {
      const agreed = await confirm({ act: about, replaces, passes, message: message ?? '' })
      if (!agreed) return undefined
    }
    const answer = await send(passes)
    if (answer.ok) return null
    if (answer.status !== 409) return answer.message

    // Another act came in between, and now this one makes something else pass.
    const again = await check()
    if (!again.ok) return again.message
    const known = new Set(passes.map(({ lineId }) => lineId))
    if (again.body.passes.every(({ lineId }) => known.has(lineId))) return answer.message
    const agreed = await confirm({
      act: about,
      replaces: [],
      passes: again.body.passes,
      message: again.body.message ?? answer.message,
    })
    if (!agreed) return undefined
    const second = await send(again.body.passes)
    return second.ok ? null : second.message
  }

  // With a new amount of its article an objection leaves the threads.
  const hasThread = (voteId: number) => (after: RoundWire) =>
    threadsOf(after).some(({ vote }) => vote.id === voteId)
  const lift: RoundActs['lift'] = (voteId, said) =>
    run(said, () => confirmed('lift', `objections/${voteId}/lift`, undefined), hasThread(voteId))
  const reply: RoundActs['reply'] = (voteId, body, said) =>
    run(said, () => confirmed('reply', `objections/${voteId}/replies`, { body }), hasThread(voteId))

  const vote: RoundActs['vote'] = ({ whole, answers }, said) => {
    const [only] = answers ?? []
    // The buttons leave an article that has passed, and the place of a refusal with them.
    const clicked =
      whole === undefined && only !== undefined && only.comment === undefined
        ? round.items.find(({ lineId }) => lineId === only.lineId)
        : undefined
    const hasButtons = (after: RoundWire) =>
      clicked === undefined || openItems(after).some((item) => lineOf(item) === lineOf(clicked))
    // An answer to the whole budget names the version it was read at (EARS-1020).
    const ballot = {
      ...(whole !== undefined && { whole: { ...whole, version: round.version } }),
      ...(answers !== undefined && { answers }),
    }
    return run(said, () => confirmed('vote', `rounds/${round.id}/votes`, ballot), hasButtons)
  }

  const keepTyped = (field: string, text: string | null) => {
    if (text === null) typed.delete(field)
    else typed.set(field, text)
  }
  const setWriting: RoundActs['setWriting'] = (item, answer) =>
    setForms((forms) => [
      ...forms.filter(({ line }) => line !== lineOf(item)),
      ...(answer === null ? [] : [{ line: lineOf(item), lineId: item.lineId, answer }]),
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
        refused,
        vote,
        lift,
        reply,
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
const PASSING_WORDS: Record<Question['act'], [title: string, confirm: string]> = {
  vote: ['Ответить и закончить голосование', 'Ответить'],
  lift: ['Снять возражение и закончить голосование', 'Снять возражение'],
  reply: ['Отправить ответ и закончить голосование', 'Отправить ответ'],
}

function BallotQuestion({
  question: { act, replaces, passes, message, answer },
  open,
  onOpenChange,
}: {
  question: Question
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const passing = passes.length > 0
  const [title, confirm] = passing ? PASSING_WORDS[act] : ['Заменить ваши ответы?', 'Заменить']
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={passing ? `${title} по ${passes.length === 1 ? 'статье' : 'статьям'}?` : title}
      description={
        passing
          ? refusalText(message)
          : 'По этим статьям вы уже ответили иначе. Ответ на весь бюджет заменит ваши ответы.'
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
          {passing && <p className="mb-1">Ответ на весь бюджет заменит и ваши прежние ответы:</p>}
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
