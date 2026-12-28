'use client'

import { CheckIcon } from 'lucide-react'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { FINANCE_PARTICIPATION_LABELS } from '@/lib/finance/participation/kinds'
import {
  PARTICIPATION_KINDS,
  type ParticipationPage,
} from '@/lib/finance/participation/page-contract'
import { Button } from '@/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/ui/command'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Textarea } from '@/ui/textarea'

import { refusalOf } from '../refusal'
import { RefusalAlert, type DialogProps } from './ChangeDialogs'
import { NO_ANSWER, sendChange } from './client'
import {
  addedText,
  dayProblem,
  DEFAULT_BASIS,
  memberMatches,
  votes,
  type ParticipationKind,
} from './participation-view'
import { Voters } from './Voters'

type Members = ParticipationPage['members']
type Entry = { member: string; role: ParticipationKind | ''; from: string; basis: string }
type Added = { key: number; text: string; repeated: boolean }

export function AddDialog({
  project,
  members,
  minVoters,
  day,
  onPage,
  onRefused,
  onClose,
}: DialogProps & { members: Members; minVoters: number; day: string }) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const [added, setAdded] = React.useState<readonly Added[]>([])
  const form = useForm<Entry>({
    defaultValues: { member: '', role: '', from: day, basis: DEFAULT_BASIS },
  })
  const { isSubmitting } = form.formState
  const unsaved = useWatch({ control: form.control, name: 'member' }) !== ''

  async function save({ member, role, from, basis }: Entry) {
    if (role === '') return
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
      // The next person usually comes with the same role, day and basis (EARS-1144).
      form.reset({ member: '', role, from, basis })
    } catch (error) {
      setRefusal(refusalOf(error, NO_ANSWER).text)
      onRefused()
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        // A stray click beside the form does not lose the person chosen.
        onInteractOutside={(event) => unsaved && event.preventDefault()}
      >
        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit(save)} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Добавить роль: {project.name}</DialogTitle>
              <DialogDescription>
                Можно добавить несколько человек подряд. Если у человека две роли, внесите каждую
                отдельно.
              </DialogDescription>
            </DialogHeader>
            <FormField
              control={form.control}
              name="member"
              rules={{ validate: (value) => value !== '' || 'Выберите человека.' }}
              render={({ field, fieldState }) => (
                <FormItem>
                  <p className="font-medium">Участник</p>
                  <MemberPicker
                    members={members}
                    value={field.value}
                    onChange={field.onChange}
                    inputRef={field.ref}
                    invalid={fieldState.invalid}
                    disabled={isSubmitting}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="role"
                rules={{ validate: (value) => value !== '' || 'Выберите роль.' }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Роль</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={isSubmitting}
                    >
                      <FormControl>
                        <SelectTrigger ref={field.ref} className="w-full">
                          <SelectValue placeholder="Выберите" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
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
                rules={{ validate: (value) => dayProblem(value) ?? true }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Первый день</FormLabel>
                    <FormControl>
                      <Input {...field} type="date" readOnly={isSubmitting} />
                    </FormControl>
                    <FormMessage />
                    <FormDescription>Можно указать прошедший день или будущий.</FormDescription>
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="basis"
              rules={{
                validate: (value) => value.trim() !== '' || 'Напишите, кто решил дать эту роль.',
              }}
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Основание</FormLabel>
                  <FormControl>
                    <Textarea {...field} rows={2} readOnly={isSubmitting} />
                  </FormControl>
                  <FormMessage />
                  <FormDescription>Кто решил и когда. Останется в записи.</FormDescription>
                </FormItem>
              )}
            />
            {/* Next to the button, so that a phone shows the answer to pressing it. */}
            <div role="status" className="grid gap-2">
              {added.length > 0 && (
                <div className="grid max-h-28 gap-1 overflow-y-auto">
                  {added.map(({ key, text, repeated }) => (
                    <p key={key} className="flex items-start gap-1.5">
                      <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
                      <span>
                        Добавлено: {text}
                        {repeated &&
                          ' Точно такая же запись уже была. Голос останется один, лишнюю можно отменить.'}
                      </span>
                    </p>
                  ))}
                </div>
              )}
              <Voters voters={project.voters} minVoters={minVoters} />
            </div>
            <RefusalAlert text={refusal} />
            <DialogFooter>
              <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
                {unsaved ? 'Закрыть, не добавляя' : added.length > 0 ? 'Готово' : 'Закрыть'}
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Добавляем…' : 'Добавить роль'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The list stands in the form itself: a list in a popover over a modal dialog does not scroll.
 * Two people may share a name, so the sign-in address is always shown (EARS-1144).
 */
function MemberPicker({
  members,
  value,
  onChange,
  inputRef,
  invalid,
  disabled,
}: {
  members: Members
  value: string
  onChange: (email: string) => void
  inputRef: React.Ref<HTMLInputElement>
  invalid: boolean
  disabled: boolean
}) {
  const chosen = members.find(({ email }) => email === value)
  if (chosen !== undefined) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
        <span className="min-w-0 break-words">
          {chosen.name}
          <span className="block text-xs text-muted-foreground">{chosen.email}</span>
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onChange('')}
        >
          Выбрать другого
        </Button>
      </div>
    )
  }
  return (
    <Command
      label="Участник"
      className="h-auto rounded-lg! border aria-invalid:border-destructive"
      aria-invalid={invalid}
      filter={(email, search) => {
        const member = members.find((one) => one.email === email)
        return member !== undefined && memberMatches(member, search) ? 1 : 0
      }}
    >
      <CommandInput ref={inputRef} placeholder="Имя или адрес входа" aria-invalid={invalid} />
      <CommandList className="max-h-40">
        <CommandEmpty>Среди действующих участников никого не нашлось.</CommandEmpty>
        <CommandGroup>
          {members.map(({ name, email }) => (
            <CommandItem key={email} value={email} onSelect={() => onChange(email)}>
              <span className="min-w-0 break-words">
                {name}
                <span className="block text-xs text-muted-foreground">{email}</span>
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}
