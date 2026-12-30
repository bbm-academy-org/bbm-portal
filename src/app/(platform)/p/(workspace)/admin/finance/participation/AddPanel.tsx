'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { CheckIcon } from 'lucide-react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'
import {
  PARTICIPATION_KINDS,
  type ParticipationPage,
  type ParticipationProject,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Textarea } from '@/ui/textarea'

import { refusalOf } from '../refusal'
import { NO_ANSWER, sendChange } from './client'
import {
  addedText,
  dayProblem,
  DEFAULT_BASIS,
  personText,
  votes,
  whenProblem,
  type SharedNames,
} from './participation-view'
import { RolePanel, type PanelProps } from './RolePanel'
import { Voters } from './Voters'

const schema = z.object({
  member: z.string().min(1, 'Выберите участника.'),
  role: z.enum(['', ...PARTICIPATION_KINDS]).refine((role) => role !== '', 'Выберите роль.'),
  from: z.string().superRefine(whenProblem(dayProblem)),
  basis: z.string().refine((basis) => basis.trim() !== '', 'Напишите, кто решил дать эту роль.'),
})
type Added = { key: number; text: string; repeated: boolean }

/** Several people in a row: the panel stays, and only the person is emptied (EARS-1144). */
export function AddPanel({
  project,
  page: { members, minVoters, day },
  shared,
  onPage,
  onRefused,
  ...panel
}: PanelProps & { project: ParticipationProject; page: ParticipationPage; shared: SharedNames }) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const [added, setAdded] = React.useState<readonly Added[]>([])
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { member: '', role: '', from: day, basis: DEFAULT_BASIS },
  })
  const { isSubmitting } = form.formState
  const chosen = useWatch({ control: form.control, name: 'member' }) !== ''

  async function save({ member, role, from, basis }: z.output<typeof schema>) {
    setRefusal(null)
    try {
      const { page, repeated } = await sendChange({
        act: 'add',
        member,
        project: project.name,
        role,
        from,
        basis: basis.trim(),
      })
      onPage(page)
      const name = members.find(({ email }) => email === member)?.name ?? member
      setAdded((list) => [
        { key: list.length, text: addedText(name, role, from), repeated },
        ...list,
      ])
      form.reset({ member: '', role, from, basis })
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
      title="Добавить роль"
      description={`Проект «${project.name}». Можно добавить несколько человек подряд.`}
      refusal={refusal}
      closing={chosen ? 'Закрыть, не добавляя' : added.length > 0 ? 'Готово' : 'Закрыть'}
      submit="Добавить роль"
      submitting="Добавляем…"
      status={
        <div role="status" className="grid gap-1">
          {added.length > 0 && (
            <div className="grid max-h-28 gap-1 overflow-y-auto">
              {added.map(({ key, text, repeated }) => (
                <p key={key} className="flex items-start gap-1.5">
                  <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                  <span>
                    Добавлено: {text}
                    {repeated &&
                      ' Такая запись уже была. Голос останется один, лишнюю можно отменить.'}
                  </span>
                </p>
              ))}
            </div>
          )}
          <Voters voters={project.voters} minVoters={minVoters} />
        </div>
      }
    >
      <FormField
        control={form.control}
        name="member"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Участник</FormLabel>
            <Select value={field.value} onValueChange={field.onChange} disabled={isSubmitting}>
              <FormControl>
                {/* A long address stays inside the field and wraps in the list. */}
                <SelectTrigger ref={field.ref} className="w-full min-w-0">
                  <SelectValue placeholder="Выберите участника" />
                </SelectTrigger>
              </FormControl>
              <SelectContent
                position="popper"
                className="max-w-(--radix-select-trigger-width) wrap-anywhere"
              >
                {members.map((member) => (
                  <SelectItem key={member.email} value={member.email}>
                    {personText(member, shared)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="role"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Роль</FormLabel>
            <Select value={field.value} onValueChange={field.onChange} disabled={isSubmitting}>
              <FormControl>
                <SelectTrigger ref={field.ref} className="w-full">
                  <SelectValue placeholder="Выберите роль" />
                </SelectTrigger>
              </FormControl>
              <SelectContent position="popper">
                {PARTICIPATION_KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {FINANCE_PARTICIPATION_LABELS[kind]}
                    {votes(kind) ? ', голосует' : ', не голосует'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="from"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Первый день</FormLabel>
            <FormControl>
              <Input {...field} type="date" readOnly={isSubmitting} />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={form.control}
        name="basis"
        render={({ field }) => (
          <FormItem>
            <FormLabel>Основание</FormLabel>
            <FormControl>
              <Textarea {...field} rows={2} readOnly={isSubmitting} />
            </FormControl>
            <FormDescription className="text-xs">Кто решил дать роль и когда.</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </RolePanel>
  )
}
