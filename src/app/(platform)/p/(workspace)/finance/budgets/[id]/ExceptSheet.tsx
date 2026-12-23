'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm, useWatch, type Control } from 'react-hook-form'
import { z } from 'zod'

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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { SheetClose } from '@/ui/sheet'
import { Textarea } from '@/ui/textarea'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
} from '../../FinanceSheet'
import {
  ANSWER_WORDS,
  ANSWERS,
  currentVote,
  isLifted,
  lineOf,
  needsWords,
  openItems,
  type Answer,
  type ItemWire,
} from '../vote-view'

import { useBoard } from './board-context'
import { useRound } from './round-context'

/** What the field of an answer with words is called, and what an empty one says. */
export const WORDS = {
  objection: {
    label: (article: string) => `Почему вы против? Статья «${article}»`,
    missing: 'Напишите причину.',
  },
  yes_with_wish: {
    label: (article: string) => `Пожелание к статье «${article}»`,
    missing: 'Напишите пожелание.',
  },
}

const schema = z.object({
  answers: z.array(
    z
      .object({
        line: z.union([z.number(), z.literal('reserve')]),
        /** The amount the answer was chosen for: a new one is another line. */
        lineId: z.number(),
        answer: z.enum(['yes', 'yes_with_wish', 'objection', 'abstention']),
        comment: z.string().trim(),
      })
      .superRefine(({ answer, comment }, context) => {
        if (!needsWords(answer) || comment !== '') return
        context.addIssue({ code: 'custom', path: ['comment'], message: WORDS[answer].missing })
      }),
  ),
})
type Values = z.infer<typeof schema>

/** A yes to the whole budget with another answer to the named articles (EARS-1019). */
export function ExceptSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // What was chosen and typed waits here while the sheet is closed.
  const [kept, setKept] = React.useState<Values | null>(null)
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const items = openItems(useRound().round)
  return (
    <FinanceSheet
      open={open}
      onOpenChange={(next) => {
        setRefusal(null)
        onOpenChange(next)
      }}
      width="form"
    >
      {open && (
        // An article that passes meanwhile leaves the form; the rest of it stays as it was.
        <ExceptForm
          key={items.map(lineOf).join()}
          items={items}
          kept={kept}
          onKeep={setKept}
          refusal={refusal}
          onRefusal={setRefusal}
          onDone={() => onOpenChange(false)}
        />
      )}
    </FinanceSheet>
  )
}

function ExceptForm({
  items,
  kept,
  onKeep,
  refusal,
  onRefusal: setRefusal,
  onDone,
}: {
  items: readonly ItemWire[]
  kept: Values | null
  onKeep: (values: Values | null) => void
  refusal: string | null
  onRefusal: (refusal: string | null) => void
  onDone: () => void
}) {
  const { board, vote } = useRound()
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    // It begins with the answers given so far: a yes in their place would go unseen.
    defaultValues: {
      answers: items.map((item) => {
        const about = { line: lineOf(item), lineId: item.lineId }
        const chosen = kept?.answers.find((one) => one.line === about.line)
        if (chosen !== undefined) return chosen
        const mine = currentVote(item, board.rights.memberId)
        if (mine === null) return { ...about, answer: 'yes', comment: '' }
        return isLifted(mine)
          ? { ...about, answer: 'abstention', comment: '' }
          : { ...about, answer: mine.answer, comment: mine.comment ?? '' }
      }),
    },
  })
  const busy = form.formState.isSubmitting
  const keep = () => onKeep(structuredClone(form.getValues()))

  async function send({ answers }: Values) {
    setRefusal(null)
    // The amount of now: an article that got a new one meanwhile keeps its answer in the form.
    const exceptions = items.flatMap((item) => {
      const { answer, comment } = answers.find(({ line }) => line === lineOf(item))!
      const { lineId } = item
      return answer === 'yes' ? [] : { lineId, answer, ...(needsWords(answer) && { comment }) }
    })
    if (exceptions.length === 0) {
      setRefusal(
        'Выберите другой ответ хотя бы для одной статьи. Если согласны со всеми, закройте это окно и нажмите «Согласен со всем бюджетом».',
      )
      return
    }
    const said = await vote(
      { whole: { answer: 'yes' }, answers: exceptions },
      'Ваши ответы по всему бюджету записаны',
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
        onChange={keep}
        onSubmit={form.handleSubmit(send)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <FinanceSheetHead
          title="Согласен, кроме…"
          description="Выберите статьи, по которым ответ другой. Со всеми остальными вы согласитесь."
        />
        <FinanceSheetBody className="flex flex-col divide-y divide-line py-1">
          {items.map((item, index) => (
            <ExceptRow
              key={lineOf(item)}
              item={item}
              index={index}
              control={form.control}
              onPick={() => {
                form.setValue(`answers.${index}.lineId`, item.lineId)
                keep()
              }}
            />
          ))}
        </FinanceSheetBody>
        {refusal !== null && (
          <Alert variant="destructive" className="mx-5 mb-3 w-auto">
            <AlertDescription>{refusal}</AlertDescription>
          </Alert>
        )}
        <FinanceSheetFoot>
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </SheetClose>
          <Button type="submit" disabled={busy}>
            {busy ? 'Отправляем…' : 'Отправить ответы'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}

function ExceptRow({
  item,
  index,
  control,
  onPick,
}: {
  item: ItemWire
  index: number
  control: Control<Values>
  onPick: () => void
}) {
  const { money } = useBoard()
  const answer = useWatch({ control, name: `answers.${index}.answer` })
  const lineId = useWatch({ control, name: `answers.${index}.lineId` })
  return (
    <div className="flex flex-col gap-2 py-3">
      <FormField
        control={control}
        name={`answers.${index}.answer`}
        render={({ field }) => (
          <FormItem className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <FormLabel className="block min-w-0 flex-1 basis-40 text-13 leading-5 break-words text-ink-1">
              {item.articleName}{' '}
              <span className="block text-12 font-normal text-ink-3 tabular-nums">
                {money.text(BigInt(item.amount))}
              </span>
            </FormLabel>
            <Select
              value={field.value}
              onValueChange={(next: Answer) => {
                field.onChange(next)
                onPick()
              }}
            >
              <FormControl>
                <SelectTrigger className="w-[236px] max-md:h-11! max-md:w-full">
                  <SelectValue />
                </SelectTrigger>
              </FormControl>
              <SelectContent position="popper">
                {ANSWERS.map((one) => (
                  <SelectItem key={one} value={one}>
                    {ANSWER_WORDS[one]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {lineId !== item.lineId && (
              <FormDescription className="basis-full text-12 text-ink-2">
                Пока вы выбирали ответ, сумма изменилась. Ответ запишется к новой сумме,{' '}
                {money.text(BigInt(item.amount))}, когда вы нажмёте «Отправить ответы».
              </FormDescription>
            )}
          </FormItem>
        )}
      />
      {needsWords(answer) && (
        <FormField
          control={control}
          name={`answers.${index}.comment`}
          render={({ field }) => (
            <FormItem className="gap-1.5">
              <FormLabel className="text-12 font-normal text-ink-2">
                {WORDS[answer].label(item.articleName)}
              </FormLabel>
              <FormControl>
                <Textarea {...field} className="max-h-60 text-13 text-ink-1 md:text-13" />
              </FormControl>
              <FormMessage className="text-12" />
            </FormItem>
          )}
        />
      )}
    </div>
  )
}
