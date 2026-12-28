'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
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
import { Input } from '@/ui/input'
import { SheetClose } from '@/ui/sheet'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
} from '../../FinanceSheet'
import { longDate } from '../../reports/budget/budget-view'
import { plural } from '../../operations/operations-view'
import { refusalText } from '../board-view'

type DayFormProps = {
  title: string
  description: string
  submit: string
  busyText: string
  /** The days the read offers; the server checks them again. */
  bounds: { earliest: string; latest: string }
  /** The longest term in days, by the settings in force (EARS-1017). */
  longest: number
  first: string
  /** Told for a day later than `after`; it stops nothing (EARS-1023). */
  late: { after: string; text: string } | null
  children?: React.ReactNode
  /** The refusal, or null when it was done. */
  onSubmit: (day: string) => Promise<string | null>
}

/** The term of a vote, chosen on opening it, with what opening means (EARS-1017). */
export function DaySheet({
  open,
  onOpenChange,
  ...form
}: DayFormProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <FinanceSheet open={open} onOpenChange={onOpenChange} width="form">
      {open && <DayForm {...form} onDone={() => onOpenChange(false)} />}
    </FinanceSheet>
  )
}

function DayForm({
  title,
  description,
  submit,
  busyText,
  bounds: { earliest, latest },
  longest,
  first,
  late,
  children,
  onSubmit,
  onDone,
}: DayFormProps & { onDone: () => void }) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const range =
    earliest === latest
      ? `Подходит только ${longDate(earliest)}.`
      : `От ${longDate(earliest)} до ${longDate(latest)}.`
  const [schema] = React.useState(() =>
    z.object({
      day: z.string().refine((day) => day >= earliest && day <= latest, `Выберите день. ${range}`),
    }),
  )
  const form = useForm<{ day: string }>({
    resolver: zodResolver(schema),
    defaultValues: { day: first },
  })
  const busy = form.formState.isSubmitting
  const day = useWatch({ control: form.control, name: 'day' })
  const isLate = late !== null && day > late.after && day <= latest

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(async ({ day }) => {
          setRefusal(null)
          const said = await onSubmit(day)
          if (said === null) onDone()
          else setRefusal(said)
        })}
        className="flex min-h-0 flex-1 flex-col"
      >
        <FinanceSheetHead title={title} description={description} />
        <FinanceSheetBody className="flex flex-col gap-5">
          {refusal !== null && (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          <FormField
            control={form.control}
            name="day"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Последний день срока</FormLabel>
                <FormControl>
                  <Input {...field} type="date" min={earliest} max={latest} />
                </FormControl>
                <FormDescription className="text-12">
                  {range} Срок не бывает дольше {longest} {plural(longest, 'дня', 'дней', 'дней')} и
                  позже последнего дня бюджета. Он закончится с концом этого дня по московскому
                  времени. Если решения по статье ещё не будет, голосование по ней продолжится.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          {isLate && (
            <Alert>
              <TriangleAlertIcon aria-hidden className="text-warn!" />
              <AlertDescription className="text-ink-1">
                {refusalText(late.text)} Открыть голосование можно и так.
              </AlertDescription>
            </Alert>
          )}
          {children}
        </FinanceSheetBody>
        <FinanceSheetFoot>
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </SheetClose>
          <Button type="submit" disabled={busy}>
            {busy ? busyText : submit}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}
