'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'
import type {
  ParticipationProject,
  ParticipationRecord,
} from '@/lib/finance/participation/page-contract'
import {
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
import {
  lastDayProblem,
  periodText,
  personText,
  whenProblem,
  type SharedNames,
} from './participation-view'
import { RolePanel, type PanelProps } from './RolePanel'

type ChangeOf = PanelProps & {
  project: ParticipationProject
  record: ParticipationRecord
  shared: SharedNames
  /** Closes the panel after the change. */
  onDone: () => void
}

export function EndPanel({ day, ...change }: ChangeOf & { day: string }) {
  const { id, startsOn } = change.record
  return (
    <ChangePanel
      {...change}
      title="Завершить роль"
      label="Последний день"
      hint="Роль действует и в этот день. Изменить его потом нельзя."
      initial={day < startsOn ? startsOn : day}
      problemOf={(value) => lastDayProblem(value, startsOn)}
      changeOf={(lastDay) => ({ act: 'end', number: id, lastDay })}
      closing="Отмена"
      done="Роль завершена"
      control={(field) => <Input {...field} type="date" />}
    />
  )
}

export function CancelPanel(change: ChangeOf) {
  return (
    <ChangePanel
      {...change}
      title="Отменить запись"
      label="Причина"
      hint="Отменяют то, что внесено по ошибке. Вернуть запись нельзя."
      initial=""
      problemOf={(value) => (value.trim() === '' ? 'Напишите, почему запись неверна.' : null)}
      changeOf={(reason) => ({ act: 'cancel', number: change.record.id, reason: reason.trim() })}
      // «Отмена» beside «Отменить запись» would read as the same act.
      closing="Не отменять"
      done="Запись отменена"
      destructive
      control={(field) => <Textarea {...field} rows={3} />}
    />
  )
}

type Field = Pick<React.ComponentProps<'input'>, 'name' | 'readOnly'> & {
  value: string
  onBlur: () => void
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  ref: React.Ref<never>
}

/** Ending and cancelling ask for one value each and differ in nothing else. */
function ChangePanel({
  project,
  record,
  shared,
  title,
  label,
  hint,
  initial,
  problemOf,
  changeOf,
  closing,
  done,
  destructive,
  control,
  onPage,
  onRefused,
  onDone,
  ...panel
}: ChangeOf & {
  title: string
  label: string
  hint: string
  initial: string
  problemOf: (value: string) => string | null
  changeOf: (value: string) => Change
  closing: string
  done: string
  destructive?: boolean
  control: (field: Field) => React.ReactElement
}) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const form = useForm({
    resolver: zodResolver(z.object({ value: z.string().superRefine(whenProblem(problemOf)) })),
    defaultValues: { value: initial },
  })
  const { isSubmitting } = form.formState
  const { from, to } = periodText(record)
  const role = FINANCE_PARTICIPATION_LABELS[record.kind].toLowerCase()

  async function save({ value }: { value: string }) {
    setRefusal(null)
    try {
      const { page } = await sendChange(changeOf(value))
      onPage(page)
      toast.success(done)
      onDone()
    } catch (error) {
      setRefusal(refusalOf(error, NO_ANSWER).text)
      onRefused()
    }
  }

  return (
    <RolePanel
      {...panel}
      form={form}
      onSubmit={save}
      title={title}
      description={`${personText(record.member, shared)}, ${role} в проекте «${project.name}» ${from}, ${to}`}
      refusal={refusal}
      closing={closing}
      submit={title}
      submitting="Сохраняем…"
      destructive={destructive}
    >
      <FormField
        control={form.control}
        name="value"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{label}</FormLabel>
            <FormControl>{control({ ...field, readOnly: isSubmitting })}</FormControl>
            <FormDescription className="text-xs">{hint}</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </RolePanel>
  )
}
