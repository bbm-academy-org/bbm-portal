'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { shareText } from '@/lib/finance/approval/moves'
import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/ui/form'
import { SheetClose } from '@/ui/sheet'
import { Slider, SliderInput } from '@/ui/slider'
import { Textarea } from '@/ui/textarea'
import { cn } from '@/ui/utils'

import type { OpenAmountCheckBody } from '../../api/budgets/budget-contract'
import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
} from '../../FinanceSheet'
import { parseAmount, refusalText, UNDISTRIBUTED } from '../board-view'
import {
  dayText,
  freeOf,
  hasResult,
  lineOf,
  openItems,
  type ItemWire,
  type RoundWire,
} from '../vote-view'

import { useBoard } from './board-context'
import { ask, BUDGETS_API, type Answered } from './requests'
import { useRound } from './round-context'

const schema = z.object({
  amount: z.bigint(),
  reason: z.string().trim().min(1, 'Напишите, почему меняете сумму.'),
})
type Values = z.infer<typeof schema>

/** The table of the result has no such act, and the sheet goes with it. */
const hasSheet = (after: RoundWire) => !hasResult(after)

/** The act of one article, for whoever is taken to it. */
export const changeAmountId = (lineId: number) => `change-amount-${lineId}`

/** «Изменить сумму»: the author's act on one open article inside the vote (EARS-1022). */
export function ChangeAmount({ item }: { item: ItemWire }) {
  const { board, busy } = useRound()
  const [open, setOpen] = React.useState(false)
  // What was chosen and typed waits here while the sheet is closed.
  const [kept, setKept] = React.useState<Values | null>(null)
  const mayChange = board.rights.changeAmount.includes(item.lineId)
  return (
    <>
      {mayChange && (
        <Button
          id={changeAmountId(item.lineId)}
          variant="link"
          size="sm"
          aria-label={`Изменить сумму: ${item.articleName}`}
          aria-disabled={busy || undefined}
          className="h-auto px-0 py-0.5 text-12 font-normal text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-ink-1 hover:decoration-current aria-disabled:opacity-60 max-md:min-h-11"
          onClick={() => {
            if (!busy) setOpen(true)
          }}
        >
          Изменить сумму
        </Button>
      )}
      <FinanceSheet open={open} onOpenChange={setOpen} width="form">
        {open && (
          <AmountForm
            item={item}
            gone={!mayChange}
            kept={kept}
            onKeep={setKept}
            onDone={() => setOpen(false)}
          />
        )}
      </FinanceSheet>
    </>
  )
}

function AmountForm({
  item,
  gone,
  kept,
  onKeep,
  onDone,
}: {
  item: ItemWire
  /** The act went away while the sheet was open: the vote is over, or this article is closed. */
  gone: boolean
  kept: Values | null
  onKeep: (values: Values | null) => void
  onDone: () => void
}) {
  const { board, round, act, refused } = useRound()
  const { money, step, pointerStep } = useBoard()
  const { lineId, articleName } = item
  const now = BigInt(item.amount)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: kept ?? { amount: now, reason: '' },
  })
  const busy = form.formState.isSubmitting
  const amount = useWatch({ control: form.control, name: 'amount' })
  const [refusal, setRefusal] = React.useState<string | null>(null)
  /** A text in the field that is no amount. */
  const [noAmount, setNoAmount] = React.useState<string | null>(null)
  // The field hands its amount over while the focus is leaving it. If parts of the sheet went away
  // in that same moment, the focus trap of the dialog would take the focus to itself, and the
  // field that was pressed or tabbed to would never get it. So they follow one render later.
  const shownAmount = React.useDeferredValue(amount)
  const shownNoAmount = React.useDeferredValue(noAmount)
  const shownRefusal = React.useDeferredValue(refusal)
  /** Where the thumb in hand stands. It is no amount yet: nothing is asked or decided by it. */
  const [inHand, setInHand] = React.useState<bigint | null>(null)
  const { seen, facts, look } = useCheck(
    `rounds/${round.id}/amounts/check`,
    lineId,
    shownAmount,
    now,
    gone,
    (message) =>
      refused(
        message,
        ({ round: after, rights }) =>
          !after?.items.some(
            (one) => lineOf(one) === lineOf(item) && rights.changeAmount.includes(one.lineId),
          ),
        hasSheet,
      ),
  )
  const field = React.useRef<HTMLInputElement>(null)
  const hintId = React.useId()
  const refusalId = React.useId()

  const takesOut = shownAmount === 0n
  /**
   * The press on the button that is under way, and what the button said when it began: `named` is
   * true for «Снять статью с голосования». It may never come to a click.
   */
  const press = React.useRef<{ by: 'pointer' | 'key'; named: boolean } | null>(null)
  /** What the click that sends the form was a press on. */
  const clicked = React.useRef<boolean | null>(null)
  const offersZero = !takesOut && board.rights.takeOut.includes(lineId)
  const undistributed = facts === null ? freeOf(round) : BigInt(facts.undistributed)
  const most = facts === null ? now + undistributed : BigInt(facts.most)
  const pointed = inHand ?? amount
  const left = undistributed + now - pointed
  const difference = pointed - now
  const obstacles =
    shownNoAmount !== null
      ? ['Введите сумму числом.']
      : seen?.ok === true
        ? seen.body.obstacles.map(({ text }) => refusalText(text))
        : []
  const setAmount = (next: bigint) => {
    setInHand(null)
    setNoAmount(null)
    setRefusal(null)
    form.setValue('amount', next)
    onKeep({ ...form.getValues(), amount: next })
  }

  async function send(values: Values, named: boolean) {
    // The press itself takes the amount out of the field and may turn the button into the other
    // act. Taking an article out is for good, so each act is sent only by the button that named it.
    if ((values.amount === 0n) !== named) return
    setRefusal(null)
    if (noAmount !== null) return field.current?.focus()
    const check = await look(values.amount)
    if (check.ok && check.body.obstacles.length > 0) return field.current?.focus()
    // A check without an answer stops nothing: the act says itself what is wrong.
    const said = await act(
      `rounds/${round.id}/amounts`,
      values.amount === 0n
        ? `Статья «${articleName}» снята с голосования`
        : `Новая сумма статьи «${articleName}»: ${money.text(values.amount)}. По ней голосуют заново`,
      { lineId, amount: values.amount.toString(), reason: values.reason },
      hasSheet,
    )
    if (said === null) {
      onKeep(null)
      onDone()
    } else setRefusal(said ?? null)
  }

  if (gone) {
    return (
      <Gone
        item={item}
        refusal={refusal ?? (seen?.ok === false ? seen.message : null)}
        entered={form.getValues()}
      />
    )
  }
  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => {
          const named = clicked.current ?? takesOut
          clicked.current = null
          void form.handleSubmit((values) => send(values, named))(event)
        }}
        className="flex min-h-0 flex-1 flex-col"
        aria-busy={busy}
      >
        <FinanceSheetHead
          title="Изменить сумму"
          description={`«${articleName}», сейчас ${money.text(now)}`}
        />
        <FinanceSheetBody className="flex flex-col gap-5">
          {shownRefusal !== null && (
            <Alert variant="destructive">
              <AlertDescription>{shownRefusal}</AlertDescription>
            </Alert>
          )}
          <FormField
            control={form.control}
            name="amount"
            render={() => (
              <FormItem className="flex flex-col gap-2">
                <p aria-hidden className="text-13 font-medium text-ink-1">
                  Новая сумма
                </p>
                <div className="grid grid-cols-[minmax(0,1fr)_172px] items-center gap-3">
                  <Slider
                    label={`Новая сумма на шкале: ${articleName}`}
                    valueText={`${money.text(amount)}, ${shareText(amount, most)} %`}
                    value={amount > most ? most : amount}
                    max={most}
                    step={step}
                    pointerStep={pointerStep}
                    reach={most}
                    onValueChange={setAmount}
                    onDrag={setInHand}
                    onDragCancel={() => setInHand(null)}
                    className="max-md:h-11"
                  />
                  <SliderInput
                    inputRef={field}
                    label="Новая сумма"
                    value={money.field(pointed)}
                    refused={inHand === null ? (noAmount ?? undefined) : undefined}
                    suffix={money.symbol}
                    describedBy={
                      [offersZero && hintId, obstacles.length > 0 && refusalId]
                        .filter(Boolean)
                        .join(' ') || undefined
                    }
                    onGiveUp={() => setNoAmount(null)}
                    onCommit={(typed) => {
                      const asked = parseAmount(typed, money.precision)
                      if (asked === null) setNoAmount(typed)
                      else setAmount(asked)
                    }}
                    className="max-md:h-11"
                  />
                </div>
                {offersZero && (
                  <FormDescription id={hintId} className="text-12 text-ink-3">
                    Чтобы снять статью с голосования, поставьте 0.
                  </FormDescription>
                )}
                {obstacles.length > 0 && (
                  <div id={refusalId} role="alert" className="flex flex-col gap-1 text-13 text-neg">
                    {obstacles.map((text) => (
                      <p key={text}>{text}</p>
                    ))}
                  </div>
                )}
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-13 tabular-nums">
                  <dt className="text-ink-2">Разница</dt>
                  <dd className="text-right font-medium text-ink-1">
                    {`${difference > 0n ? '+' : ''}${money.text(difference)}`}
                  </dd>
                  <dt className="text-ink-2">
                    {left < 0n ? 'Не хватает' : `Останется в «${UNDISTRIBUTED}»`}
                  </dt>
                  <dd
                    className={cn('text-right font-medium', left < 0n ? 'text-neg' : 'text-ink-1')}
                  >
                    {money.text(left < 0n ? -left : left)}
                  </dd>
                </dl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="reason"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Причина</FormLabel>
                <FormControl>
                  <Textarea
                    {...field}
                    readOnly={busy}
                    onChange={(event) => {
                      field.onChange(event)
                      onKeep(form.getValues())
                    }}
                    className="max-h-60"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div aria-live="polite" className="flex flex-col gap-3 text-13 text-ink-2">
            {takesOut ? (
              <TakesOut item={item} />
            ) : (
              <VotedAnew
                item={item}
                until={facts?.term?.endsOn ?? null}
                looking={seen === null && facts === null}
              />
            )}
            {/* Not while the act is under way: its refusal is the same one, and stands above. */}
            {!busy && seen?.ok === false && (seen.status === null || seen.message !== refusal) && (
              <Alert variant="destructive">
                <AlertDescription>
                  <p>{seen.message}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-2 text-ink-1 max-md:h-11"
                    onClick={() => void look(amount)}
                  >
                    Проверить ещё раз
                  </Button>
                </AlertDescription>
              </Alert>
            )}
          </div>
          {!takesOut && facts !== null && facts.lateTerm !== null && (
            <Alert>
              <TriangleAlertIcon aria-hidden className="text-warn!" />
              <AlertDescription className="text-ink-1">
                {refusalText(facts.lateTerm)} Изменить сумму можно и так.
              </AlertDescription>
            </Alert>
          )}
        </FinanceSheetBody>
        <FinanceSheetFoot>
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </SheetClose>
          <Button
            type="submit"
            variant={takesOut ? 'destructive' : 'default'}
            disabled={busy}
            onPointerDown={() => {
              press.current = { by: 'pointer', named: takesOut }
            }}
            // Not on `pointerleave`: a finger leaves before its click, and a mouse may come back.
            onPointerCancel={() => {
              press.current = null
            }}
            onKeyDown={({ key }) => {
              if (key === 'Enter' || key === ' ') press.current = { by: 'key', named: takesOut }
            }}
            onBlur={() => {
              if (press.current?.by === 'key') press.current = null
            }}
            onClick={(event) => {
              const begun = press.current
              press.current = null
              // The second half of a double click: its warning may have only just appeared.
              if (takesOut && event.detail > 1) return event.preventDefault()
              // A click of the keyboard or of an assistive tool counts no presses of a pointer,
              // so one that was left unfinished is not its beginning.
              const its = event.detail === 0 && begun?.by === 'pointer' ? null : begun
              clicked.current = its?.named ?? takesOut
            }}
          >
            {takesOut
              ? busy
                ? 'Снимаем…'
                : 'Снять статью с голосования'
              : busy
                ? 'Отправляем…'
                : 'Изменить сумму'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}

/**
 * Nothing can be sent any more, so nothing is said of what sending would do. What was entered
 * stays to be read and copied: a proposal drawn up anew may need it.
 */
function Gone({
  item,
  refusal,
  entered,
}: {
  item: ItemWire
  refusal: string | null
  entered: Values
}) {
  const { money } = useBoard()
  const now = BigInt(item.amount)
  const told = React.useRef<HTMLDivElement>(null)
  // The control that had the focus is gone; a button in its place could be pressed by accident.
  React.useEffect(() => told.current?.focus(), [])
  return (
    <>
      <FinanceSheetHead
        title="Изменить сумму"
        description={`«${item.articleName}», сейчас ${money.text(now)}`}
      />
      <FinanceSheetBody className="flex flex-col gap-5">
        <Alert ref={told} tabIndex={-1} variant="destructive" className="outline-none">
          <AlertDescription>{refusal ?? 'Изменить сумму этой статьи уже нельзя.'}</AlertDescription>
        </Alert>
        <dl className="flex flex-col gap-4 text-13">
          {entered.amount !== now && (
            <div>
              <dt className="text-ink-2">Новая сумма, не записана</dt>
              <dd className="font-medium text-ink-1 tabular-nums">{money.text(entered.amount)}</dd>
            </div>
          )}
          {entered.reason.trim() !== '' && (
            <div>
              <dt className="text-ink-2">Причина</dt>
              <dd className="break-words whitespace-pre-wrap text-ink-1">{entered.reason}</dd>
            </div>
          )}
        </dl>
      </FinanceSheetBody>
      <FinanceSheetFoot>
        <SheetClose asChild>
          <Button type="button" variant="outline">
            Закрыть
          </Button>
        </SheetClose>
      </FinanceSheetFoot>
    </>
  )
}

/** What a new amount does to the answers, and until when the article is voted on again. */
function VotedAnew({
  item,
  until,
  looking,
}: {
  item: ItemWire
  /** The last day of the new term; null while it is not known and when there can be none. */
  until: string | null
  looking: boolean
}) {
  const answers = item.votes.filter(({ current }) => current).length
  return (
    <p>
      {answers === 0
        ? 'По этой статье ещё никто не ответил. '
        : `Ответы по этой статье перестанут учитываться: ${answers}. Они останутся в истории. `}
      Голосование начнётся заново только по ней, по остальным статьям всё остаётся как есть.{' '}
      {looking ? 'Считаем новый срок…' : until !== null && `Новый срок — до ${dayText(until)}.`}
    </p>
  )
}

function TakesOut({ item }: { item: ItemWire }) {
  const { round, board } = useRound()
  const { money } = useBoard()
  // While nothing is in force the server refuses it, and says what to do instead.
  const last = openItems(round).length === 1 && board.rights.takeOut.includes(item.lineId)
  return (
    <p>
      Статья уйдёт из этого голосования насовсем: вернуть её сюда будет нельзя. Её деньги,{' '}
      {money.text(BigInt(item.amount))}, перейдут в «{UNDISTRIBUTED}», а ответы останутся в истории.
      {last && ' Это последняя открытая статья, поэтому голосование закончится.'}
    </p>
  )
}

/** How long a changed amount rests before it is asked about: a drag changes it at every step. */
const REST_MS = 200

/**
 * What the server says of the amount in the field (EARS-1022): the new term, the money there is
 * and why it would be refused. The latest question counts, whatever the order of the answers.
 */
function useCheck(
  path: string,
  lineId: number,
  amount: bigint,
  now: bigint,
  /** The act is gone, and there is nothing to ask about. */
  gone: boolean,
  /** The server gave no answer to the question itself: the act may be gone. */
  onRefused: (message: string) => void,
) {
  const [answer, setAnswer] = React.useState<{
    of: string
    said: Answered<OpenAmountCheckBody>
  } | null>(null)
  // The term and the money are the same for every amount but zero, so they stay on the screen.
  const [facts, setFacts] = React.useState<OpenAmountCheckBody | null>(null)
  const latest = React.useRef(0)
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
  const look = React.useCallback(
    async (asked: bigint | null) => {
      clearTimeout(timer.current)
      const turn = ++latest.current
      const said = await ask<OpenAmountCheckBody>(`${BUDGETS_API}/${path}`, 'POST', {
        lineId,
        ...(asked !== null && { amount: asked.toString() }),
      })
      if (turn === latest.current) {
        setAnswer({ of: `${lineId}/${asked ?? now}`, said })
        if (said.ok && !said.body.takesOut) setFacts(said.body)
      }
      return said
    },
    [path, lineId, now],
  )
  const tellRefused = React.useEffectEvent(onRefused)
  React.useEffect(() => {
    if (answer?.said.ok === false && answer.said.status !== null) tellRefused(answer.said.message)
  }, [answer])
  React.useEffect(() => {
    if (gone) return
    // The amount nobody has touched yet is no mistake to be told of.
    timer.current = setTimeout(
      () => void look(amount === now ? null : amount),
      latest.current === 0 ? 0 : REST_MS,
    )
    return () => clearTimeout(timer.current)
  }, [look, amount, now, gone])
  return { seen: answer?.of === `${lineId}/${amount}` ? answer.said : null, facts, look }
}
