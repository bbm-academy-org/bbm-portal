'use client'

import { CheckIcon, PencilLineIcon } from 'lucide-react'
import React from 'react'

import { shareText } from '@/lib/finance/approval/moves'
import { LEFT, LEFT_MANY, markedName } from '@/lib/finance/approval/words'
import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { KpiChip } from '@/ui/kpi-tile'
import { cn } from '@/ui/utils'

import { refusalText } from '../board-view'
import {
  ANSWER_WORDS,
  ANSWERS,
  askedAgain,
  changeText,
  currentVote,
  dayText,
  daysLeftText,
  freeOf,
  isLifted,
  lineOf,
  MARKS,
  namedAtOnce,
  needsWords,
  ownTerm,
  silentNames,
  standingOf,
  voterMarks,
  type Answer,
  type ItemWire,
  type Tone,
} from '../vote-view'

import { ArticleCell, isUnspent, SpendingCell } from './article-cells'
import { useBoard } from './board-context'
import { ChangeAmount } from './ChangeAmount'
import { WORDS } from './ExceptSheet'
import { useRound } from './round-context'
import { WAITING } from './WholeVote'
import { WordsForm } from './WordsForm'

type Cell = { item: ItemWire }

export const TONE_CHIP = {
  pos: 'good',
  warn: 'warn',
  neg: 'bad',
  quiet: 'neutral',
} as const satisfies Record<Tone, React.ComponentProps<typeof KpiChip>['tone']>
export const TONE_TEXT: Record<Tone, string> = {
  pos: 'text-pos',
  warn: 'text-warn',
  neg: 'text-neg',
  quiet: 'text-ink-2',
}

/** What a column is called, where the narrow list has no heads. */
function CardLabel({ children }: { children: string }) {
  return (
    <span className="hidden text-12 font-normal text-ink-3 @max-[71.875rem]/votes:block">
      {children}
    </span>
  )
}

/** When, by whom and why the amount changed (EARS-1022). */
export function ChangeNote({ item }: Cell) {
  const change = changeText(item)
  return change === null ? null : <p className="text-12 break-words text-ink-2">{change}</p>
}

/** The change, and who had held an objection against the former amount. */
function ChangeNotes({ item }: Cell) {
  const { money } = useBoard()
  const former = new Map<string, string[]>()
  for (const { amount, ...objector } of item.earlierObjections) {
    former.set(amount, [...(former.get(amount) ?? []), markedName(objector)])
  }
  return (
    <>
      <ChangeNote item={item} />
      {[...former].map(([amount, names]) => (
        <p key={amount} className="mt-1 text-12 break-words text-ink-3">
          Против прежней суммы {money.text(BigInt(amount))}: {names.join(', ')}
        </p>
      ))}
    </>
  )
}

export function VoteArticleCell({ item }: Cell) {
  const { spendingOf } = useBoard()
  const line = lineOf(item)
  return (
    <>
      <ArticleCell line={line} />
      <div className="pl-8">
        <ChangeNotes item={item} />
      </div>
      {!isUnspent(spendingOf(line)) && (
        <div className="pl-8">
          <SpendingCell line={line} />
        </div>
      )}
    </>
  )
}

export function AmountCell({ item, project = false }: Cell & { project?: boolean }) {
  const { money, total } = useBoard()
  const { open } = useRound().round
  const amount = BigInt(item.amount)
  if (project) {
    return (
      <div className="leading-8 text-ink-2 tabular-nums @max-[71.875rem]/votes:py-1.5 @max-[71.875rem]/votes:leading-5">
        <CardLabel>Было в проекте</CardLabel>
        {money.text(amount)}
        <AmountBefore item={item} />
      </div>
    )
  }
  return (
    <div className="py-1.5 leading-5 tabular-nums">
      <span className="font-semibold whitespace-nowrap text-ink-1">{money.text(amount)}</span>{' '}
      <span className="block text-12 text-ink-3">{shareText(amount, total)} %</span>
      {/* Once the vote is over it has a column of its own. */}
      {open && item.status === 'accepted' && (
        <span className="block text-12 font-medium text-pos">в силе</span>
      )}
      <AmountBefore item={item} />
      <ChangeAmount item={item} />
    </div>
  )
}

/** What was voted on before the author changed it: muted, beside the amount that counts. */
export function AmountBefore({ item: { amountBefore } }: Cell) {
  const { money } = useBoard()
  return amountBefore === null ? null : (
    <span className="block text-12 leading-5 whitespace-nowrap text-ink-3">
      было {money.text(BigInt(amountBefore))}
    </span>
  )
}

/** Nobody votes on an article that was taken out. A card leaves such a cell out (`VoteTable`). */
const NO_VOTES = (
  <span data-no-votes className="block py-1.5 text-ink-3">
    –
  </span>
)

export function InForceCell({ item }: Cell) {
  const { money } = useBoard()
  return (
    <div className="font-semibold text-ink-1 leading-8 tabular-nums @max-[71.875rem]/votes:flex @max-[71.875rem]/votes:items-center @max-[71.875rem]/votes:gap-2">
      <CardLabel>В силе</CardLabel>
      {money.text(item.status === 'accepted' ? BigInt(item.amount) : 0n)}
    </div>
  )
}

export function TotalCell({ of }: { of: 'total' | 'inForce' }) {
  const { money, total } = useBoard()
  const { board, round } = useRound()
  // The sum of its column: money of no article has a figure of its own above.
  const sum = of === 'total' ? total - freeOf(round) : BigInt(board.money?.inForce ?? '0')
  return (
    <span className="font-semibold text-ink-1 tabular-nums">
      {of === 'inForce' && <CardLabel>В силе</CardLabel>}
      {money.text(sum)}
    </span>
  )
}

/** While the vote runs: the money that is in force and the money still voted on (EARS-1035). */
export function RunningTotals({ of }: { of: 'names' | 'sums' }) {
  const { money } = useBoard()
  const { board } = useRound()
  const line = 'block leading-5'
  return of === 'names' ? (
    <>
      <span className={line}>В силе</span>
      <span className={line}>На голосовании</span>
    </>
  ) : (
    <span className="font-semibold whitespace-nowrap tabular-nums">
      <span className={cn(line, 'text-pos')}>
        {money.text(BigInt(board.money?.inForce ?? '0'))}
      </span>
      <span className={cn(line, 'text-ink-1')}>
        {money.text(BigInt(board.money?.inVote ?? '0'))}
      </span>
    </span>
  )
}

const RING = {
  pos: 'border-pos bg-good-bg text-pos',
  warn: 'border-warn bg-warn-bg text-warn',
  neg: 'border-neg bg-bad-bg text-neg',
  quiet: 'border-line-strong bg-raised text-ink-2',
} satisfies Record<Tone, string>

/** Every voter by initials, with the sign of the answer under them (EARS-1020). */
export function WhoCell({ item }: Cell) {
  const { round } = useRound()
  if (item.status === 'removed') return NO_VOTES
  const marks = voterMarks(item, round.voters)
  // Whoever left without an answer is named among the silent, in the state (EARS-1045).
  const silent = new Set(item.waiting?.silent.map(({ memberId }) => memberId))
  const gone = marks.filter(({ left, memberId }) => left && !silent.has(memberId))
  return (
    <>
      <ul aria-label="Кто как ответил" className="flex flex-wrap gap-x-1.5 gap-y-1 pt-[3px]">
        {marks.map(({ memberId, name, initials, kind }) => {
          const { sign, word, tone } = MARKS[kind]
          return (
            <li
              key={memberId}
              title={`${name}: ${word}`}
              className="flex w-[26px] flex-col items-center text-11"
            >
              <span className="sr-only">{`${name}: ${word}`}</span>
              <span
                aria-hidden
                className={cn(
                  'grid size-[26px] place-items-center rounded-full border font-medium',
                  kind === 'silent' ? 'border-dashed border-line-strong text-ink-2' : RING[tone],
                )}
              >
                {initials}
              </span>
              <span aria-hidden className={cn('leading-4 font-semibold', TONE_TEXT[tone])}>
                {sign}
              </span>
            </li>
          )
        })}
      </ul>
      {/* The marks above already say it to whoever hears the names. */}
      {gone.length > 0 && (
        <p aria-hidden className="mt-1 text-12 text-ink-2">
          {gone.map(({ initials }) => initials).join(', ')}: {gone.length === 1 ? LEFT : LEFT_MANY}
        </p>
      )}
    </>
  )
}

/** Who has not answered yet: a few names, and the rest of a long list on a press (EARS-1045). */
function Silent({ item }: Cell) {
  const { memberId } = useRound().board.rights
  const [all, setAll] = React.useState(false)
  const { active: names, gone } = silentNames(item, memberId)
  const few = namedAtOnce(names)
  const waited = names.length > 0 && (
    <p className="mt-1 text-12 break-words text-ink-2">
      Нет ответа: {names.slice(0, all ? names.length : few).join(', ')}
      {few < names.length && (
        <>
          {' '}
          <Button
            variant="link"
            size="sm"
            aria-expanded={all}
            aria-label={`${all ? 'Свернуть' : 'Показать всех'}, кто не ответил: ${item.articleName}`}
            className="relative inline h-auto px-0 py-0 text-12 font-normal text-ink-2 underline decoration-line-strong underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3.5 hover:text-ink-1 hover:decoration-current md:after:hidden"
            onClick={() => setAll(!all)}
          >
            {all ? 'свернуть' : `и ещё ${names.length - few}`}
          </Button>
        </>
      )}
    </p>
  )
  return (
    <>
      {waited}
      {gone.length > 0 && (
        <p className="mt-1 text-12 break-words text-ink-2">
          Нет ответа, {gone.length === 1 ? LEFT : LEFT_MANY}: {gone.join(', ')}
        </p>
      )}
    </>
  )
}

/** The votes for, on a bar with the mark of how many are needed (EARS-1025). */
export function CountCell({ item: { yes, voters, needed, status } }: Cell) {
  if (status === 'removed') return NO_VOTES
  const share = (votes: number) => `${voters === 0 ? 0 : (100 * votes) / voters}%`
  return (
    <div className="max-w-40 pt-1.5 pb-1 tabular-nums">
      <span className="text-ink-2">
        <span className="font-semibold text-ink-1">{yes}</span> из {voters} за
        <span className="sr-only">, нужно {needed}</span>
      </span>
      <div aria-hidden className="relative mt-1.5 h-1.5 rounded-full bg-line dark:bg-sunken">
        <div
          style={{ width: share(yes) }}
          className={cn(
            'h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none',
            // An article left out is no success, however many were for it.
            yes >= needed && status !== 'not_accepted' ? 'bg-pos' : 'bg-ink-3',
          )}
        />
        <div
          style={{ left: share(needed) }}
          className="absolute -inset-y-[3px] w-0.5 -translate-x-1/2 bg-ink-1"
        />
      </div>
    </div>
  )
}

export function StateCell({ item }: Cell) {
  const { word, tone } = standingOf(item)
  const { board, round } = useRound()
  const term = ownTerm(item, round)
  return (
    <div className="pt-1.5 pb-1">
      <KpiChip tone={TONE_CHIP[tone]}>{word}</KpiChip>
      <p className="mt-1 text-12 break-words text-ink-2">{refusalText(item.reason)}</p>
      <Silent item={item} />
      {/* The reason names a term that still runs itself. */}
      {term !== null && daysLeftText(board.asOf, term) === null && (
        <p className="mt-1 text-12 text-ink-2">Срок этой статьи был до {dayText(term)}.</p>
      )}
    </div>
  )
}

/** Short enough for four in a row; the full words are the name of the button. */
const SHORT: Partial<Record<Answer, string>> = { yes_with_wish: 'Есть пожелание' }

/** The voter's own answer: one of four, two of them with words (EARS-1018, 1020). */
export function OwnAnswerCell({ item }: Cell) {
  const { board, busy, vote, typed, keepTyped, writing, setWriting } = useRound()
  const { money } = useBoard()
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const group = React.useRef<HTMLDivElement>(null)
  const noteId = React.useId()
  const { lineId, articleName } = item
  const mine = currentVote(item, board.rights.memberId)
  const lifted = mine !== null && isLifted(mine)
  const opened = writing.find(({ line }) => line === lineOf(item))
  const form = opened?.answer ?? null
  const before = askedAgain(item, board.rights.memberId)
  const buttonOf = (answer: Answer) =>
    group.current?.querySelector<HTMLButtonElement>(`[data-answer=${answer}]`)
  const send = (answer: Answer, comment?: string) =>
    vote(
      { answers: [{ lineId, answer, ...(comment !== undefined && { comment }) }] },
      `Ответ записан: ${articleName}, ${ANSWER_WORDS[answer].toLowerCase()}`,
    )
  const choose = async (answer: Answer) => {
    setRefusal(null)
    if (needsWords(answer)) return setWriting(item, answer)
    setWriting(item, null)
    if (mine?.answer !== answer) setRefusal((await send(answer)) ?? null)
  }
  const mayAnswer = board.rights.vote && item.status === 'open'
  // It passed while a text was being typed: the form stays, the choice does not.
  if (!mayAnswer && form === null) {
    return (
      <div className="py-1.5 text-13 text-ink-2">
        <CardLabel>Ваш ответ</CardLabel>
        {item.status === 'removed'
          ? 'Ответ не нужен'
          : mine === null
            ? 'Вы не ответили'
            : lifted
              ? 'Возражение снято'
              : ANSWER_WORDS[mine.answer]}
      </div>
    )
  }
  const close = (answer: Answer) => {
    setWriting(item, null)
    // Without the vote there is no such button any more: the name of the article is next to it.
    const name = group.current?.closest('tr')?.querySelector<HTMLButtonElement>('button')
    ;(buttonOf(answer) ?? name)?.focus()
  }
  const field = `${lineOf(item)}-${form}`
  const submit = form === 'objection' ? 'Возразить' : 'Отправить'
  return (
    <div className="@container/own flex flex-col gap-2 pt-0.5">
      <div
        ref={group}
        role="group"
        aria-label={`Ваш ответ: ${articleName}`}
        className="grid grid-cols-2 gap-1 @min-[25rem]/own:grid-cols-[repeat(4,auto)] @min-[25rem]/own:justify-start"
      >
        {mayAnswer &&
          ANSWERS.map((answer) => {
            const on = mine?.answer === answer && !lifted
            // Its form is open and nothing is recorded: marked, and not as an answer is.
            const choosing = form === answer && !on
            return (
              <Button
                key={answer}
                variant="outline"
                size="sm"
                data-answer={answer}
                aria-label={ANSWER_WORDS[answer]}
                aria-pressed={on}
                aria-expanded={needsWords(answer) ? form === answer : undefined}
                aria-describedby={form === answer ? noteId : undefined}
                data-choosing={choosing || undefined}
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (!busy) void choose(answer)
                }}
                className={cn(
                  WAITING,
                  'border-line-strong bg-panel px-2 font-normal text-ink-1 max-md:h-11 dark:border-line-strong dark:bg-panel',
                  on &&
                    'border-brand bg-brand-soft font-semibold hover:bg-brand-soft dark:border-brand dark:bg-brand-soft',
                  choosing && 'border-dashed border-ink-2 font-semibold dark:border-ink-2',
                )}
              >
                {on && <CheckIcon aria-hidden className="text-brand" />}
                {choosing && <PencilLineIcon aria-hidden className="text-ink-2" />}
                {SHORT[answer] ?? ANSWER_WORDS[answer]}
              </Button>
            )
          })}
      </div>
      {before !== null && (
        <p className="text-12 text-warn">
          Сумма изменилась, и ваш прежний ответ «
          {isLifted(before) ? 'Возражение снято' : ANSWER_WORDS[before.answer]}» больше не
          считается. Ответьте ещё раз.
        </p>
      )}
      {form === null && lifted && (
        <p className="text-12 text-ink-2">Возражение снято и считается как «Воздерживаюсь».</p>
      )}
      {form === null && !lifted && mine !== null && mine.comment !== null && (
        <p className="text-12 break-words whitespace-pre-line text-ink-2">{mine.comment}</p>
      )}
      {refusal !== null && (
        <Alert variant="destructive">
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      )}
      {form !== null && needsWords(form) && (
        <WordsForm
          key={field}
          label={WORDS[form].label(articleName)}
          missing={WORDS[form].missing}
          note={
            <span id={noteId}>
              {opened !== undefined && opened.lineId !== lineId
                ? `Пока вы писали, сумма изменилась. Ответ запишется к новой сумме, ${money.text(BigInt(item.amount))}, когда вы нажмёте «${submit}».`
                : mine === null || lifted
                  ? `Ответ ещё не записан. Он запишется, когда вы нажмёте «${submit}».`
                  : `Новый ответ ещё не записан. Он заменит прежний, когда вы нажмёте «${submit}».`}
            </span>
          }
          submit={submit}
          busyText="Отправляем…"
          first={typed.get(field) ?? (mine?.answer === form ? (mine.comment ?? '') : '')}
          keep={(text) => {
            keepTyped(field, text)
            if (text === null) close(form)
          }}
          onSubmit={(comment) => send(form, comment)}
          onCancel={() => close(form)}
        />
      )}
    </div>
  )
}
