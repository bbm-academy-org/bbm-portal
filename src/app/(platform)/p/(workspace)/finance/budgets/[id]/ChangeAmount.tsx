'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { shareText } from '@/lib/finance/approval/moves'
import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/ui/form'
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
import { dayText, freeOf, hasResult, openItems, type ItemWire } from '../vote-view'

import { useBoard } from './board-context'
import { ask, BUDGETS_API, type Answered } from './requests'
import { useRound } from './round-context'

const schema = z.object({
  amount: z.bigint(),
  reason: z.string().trim().min(1, 'Напишите, почему меняете сумму.'),
})
type Values = z.infer<typeof schema>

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
          <AmountForm item={item} kept={kept} onKeep={setKept} onDone={() => setOpen(false)} />
        )}
      </FinanceSheet>
    </>
  )
}

function AmountForm({
  item,
  kept,
  onKeep,
  onDone,
}: {
  item: ItemWire
  kept: Values | null
  onKeep: (values: Values | null) => void
  onDone: () => void
}) {
  const { round, act } = useRound()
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
  )
  const field = React.useRef<HTMLInputElement>(null)
  const refusalId = React.useId()

  const takesOut = shownAmount === 0n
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

  async function send(values: Values) {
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
      // The table of the result has no such act, and the sheet goes with it.
      (after) => !hasResult(after),
    )
    if (said === null) {
      onKeep(null)
      onDone()
    } else setRefusal(said ?? null)
  }

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => void form.handleSubmit(send)(event)}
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
          <div className="flex flex-col gap-2">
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
                describedBy={obstacles.length > 0 ? refusalId : undefined}
                onGiveUp={() => setNoAmount(null)}
                onCommit={(typed) => {
                  const asked = parseAmount(typed, money.precision)
                  if (asked === null) setNoAmount(typed)
                  else setAmount(asked)
                }}
                className="max-md:h-11"
              />
            </div>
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
              <dd className={cn('text-right font-medium', left < 0n ? 'text-neg' : 'text-ink-1')}>
                {money.text(left < 0n ? -left : left)}
              </dd>
            </dl>
          </div>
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
          <Button type="submit" variant={takesOut ? 'destructive' : 'default'} disabled={busy}>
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
function useCheck(path: string, lineId: number, amount: bigint, now: bigint) {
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
  React.useEffect(() => {
    // The amount nobody has touched yet is no mistake to be told of.
    timer.current = setTimeout(
      () => void look(amount === now ? null : amount),
      latest.current === 0 ? 0 : REST_MS,
    )
    return () => clearTimeout(timer.current)
  }, [look, amount, now])
  return { seen: answer?.of === `${lineId}/${amount}` ? answer.said : null, facts, look }
}
