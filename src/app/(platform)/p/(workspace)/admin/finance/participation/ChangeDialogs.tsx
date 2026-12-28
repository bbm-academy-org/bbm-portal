'use client'

import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'
import type {
  ParticipationPage,
  ParticipationProject,
  ParticipationRecord,
} from '@/lib/finance/participation/page-contract'
import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/ui/dialog'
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
import { Textarea } from '@/ui/textarea'

import { refusalOf } from '../refusal'
import { NO_ANSWER, sendChange, type Change } from './client'
import { lastDayProblem, periodText } from './participation-view'

export type DialogProps = {
  project: ParticipationProject
  onPage: (page: ParticipationPage) => void
  onRefused: () => void
  onClose: () => void
}

export function RefusalAlert({ text }: { text: string | null }) {
  if (text === null) return null
  return (
    <Alert variant="destructive">
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

export function EndDialog({ record, day, ...rest }: DialogProps & ChangeOf & { day: string }) {
  return (
    <ChangeDialog
      {...rest}
      record={record}
      title="Завершить роль"
      about="Запись останется в списке завершённых."
      label="Последний день"
      hint="В этот день роль ещё действует, со следующего нет. Последний день ставится один раз."
      initial={day < record.startsOn ? record.startsOn : day}
      problemOf={(value) => lastDayProblem(value, record.startsOn)}
      changeOf={(lastDay) => ({ act: 'end', number: record.id, lastDay })}
      submit="Завершить роль"
      done="Роль завершена"
      control={(field) => <Input {...field} type="date" className="max-w-44" />}
    />
  )
}

export function CancelDialog({ record, ...rest }: DialogProps & ChangeOf) {
  return (
    <ChangeDialog
      {...rest}
      record={record}
      title="Отменить запись"
      about="Отменяют то, что внесено по ошибке. Если роль просто закончилась, завершите её."
      label="Причина"
      hint="Вернуть отменённую запись нельзя. Она останется в списке отменённых вместе с причиной."
      initial=""
      problemOf={(value) => (value.trim() === '' ? 'Напишите, почему запись неверна.' : null)}
      changeOf={(reason) => ({ act: 'cancel', number: record.id, reason: reason.trim() })}
      submit="Отменить запись"
      done="Запись отменена"
      destructive
      control={(field) => <Textarea {...field} rows={3} />}
    />
  )
}

type ChangeOf = { record: ParticipationRecord }
type Field = Pick<React.ComponentProps<'input'>, 'name' | 'disabled' | 'readOnly'> & {
  value: string
  onBlur: () => void
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  ref: React.Ref<never>
}

/** Ending and cancelling ask for one value each and differ in nothing else. */
function ChangeDialog({
  project,
  record,
  title,
  about,
  label,
  hint,
  initial,
  problemOf,
  changeOf,
  submit,
  done,
  destructive = false,
  control,
  onPage,
  onRefused,
  onClose,
}: DialogProps &
  ChangeOf & {
    title: string
    about: string
    label: string
    hint: string
    initial: string
    problemOf: (value: string) => string | null
    changeOf: (value: string) => Change
    submit: string
    done: string
    destructive?: boolean
    control: (field: Field) => React.ReactElement
  }) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const form = useForm({ defaultValues: { value: initial } })
  const { isSubmitting } = form.formState
  const { from, to } = periodText(record)

  async function save({ value }: { value: string }) {
    setRefusal(null)
    try {
      const { page } = await sendChange(changeOf(value))
      onPage(page)
      toast.success(done)
      onClose()
    } catch (error) {
      setRefusal(refusalOf(error, NO_ANSWER).text)
      onRefused()
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent showCloseButton={false} className="sm:max-w-lg">
        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit(save)} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>
                {record.member.name}, {FINANCE_PARTICIPATION_LABELS[record.kind].toLowerCase()} в
                проекте «{project.name}» {from}, {to}. {about}
              </DialogDescription>
            </DialogHeader>
            <FormField
              control={form.control}
              name="value"
              rules={{ validate: (value) => problemOf(value) ?? true }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{label}</FormLabel>
                  <FormControl>{control({ ...field, readOnly: isSubmitting })}</FormControl>
                  <FormMessage />
                  <FormDescription>{hint}</FormDescription>
                </FormItem>
              )}
            />
            <RefusalAlert text={refusal} />
            <DialogFooter>
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
                Не менять
              </Button>
              <Button
                type="submit"
                variant={destructive ? 'destructive' : 'default'}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Сохраняем…' : submit}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
