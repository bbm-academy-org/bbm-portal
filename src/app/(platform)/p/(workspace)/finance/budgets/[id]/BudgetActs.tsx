'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/ui/form'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { SheetClose } from '@/ui/sheet'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
} from '../../FinanceSheet'
import type { BudgetWire } from '../board-view'

import { ConfirmDialog } from './ConfirmDialog'
import { ask, BUDGETS_API } from './requests'

/** «Удалить черновик»: its author only, and only before any round (EARS-1042). */
export function DeleteDraft({ budget }: { budget: BudgetWire }) {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-ink-2 hover:text-neg"
        onClick={() => setOpen(true)}
      >
        Удалить черновик
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Удалить черновик «${budget.name}»?`}
        description="Бюджет исчезнет вместе со всеми статьями и суммами, вернуть его будет нельзя."
        cancel="Оставить"
        confirm="Удалить"
        busyText="Удаляем…"
        destructive
        onConfirm={async () => {
          const answer = await ask(`${BUDGETS_API}/${budget.id}`, 'DELETE')
          if (!answer.ok) return answer.message
          // Busy stays on after a success: the page of the deleted budget is being left.
          router.replace('/p/finance/budgets')
        }}
      />
    </>
  )
}

const schema = z.object({ memberId: z.string().min(1, 'Выберите нового автора.') })
type Values = z.infer<typeof schema>

type AppointAuthorProps = {
  budget: BudgetWire
  /** The active members. */
  members: { id: number; name: string }[]
  /** The administrator is the author too and has typed something not yet saved. */
  unsaved?: boolean
  /** What opens the form instead of the button «Сменить автора». */
  trigger?: (open: () => void) => React.ReactNode
}

/** «Сменить автора»: `platform-admin` only (EARS-1042). */
export function AppointAuthor({ trigger, ...props }: AppointAuthorProps) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      {trigger?.(() => setOpen(true)) ?? (
        <Button variant="ghost" size="sm" className="text-ink-2" onClick={() => setOpen(true)}>
          Сменить автора
        </Button>
      )}
      <FinanceSheet open={open} onOpenChange={setOpen} width="form">
        {open && <AppointForm {...props} onDone={() => setOpen(false)} />}
      </FinanceSheet>
    </>
  )
}

function AppointForm({
  budget,
  members,
  unsaved = false,
  onDone,
}: Omit<AppointAuthorProps, 'trigger'> & { onDone: () => void }) {
  const router = useRouter()
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { memberId: '' } })
  const others = members.filter(({ id }) => id !== budget.author.id)

  async function submit({ memberId }: Values) {
    setRefusal(null)
    const answer = await ask(`${BUDGETS_API}/${budget.id}/author`, 'PUT', {
      memberId: Number(memberId),
    })
    if (!answer.ok) return setRefusal(answer.message)
    toast.success(`Новый автор: ${others.find(({ id }) => String(id) === memberId)?.name}`)
    onDone()
    router.refresh()
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
        <FinanceSheetHead
          title="Сменить автора бюджета"
          description={`«${budget.name}», сейчас автор ${budget.author.name}`}
        />
        <FinanceSheetBody className="flex flex-col gap-5">
          {refusal !== null && (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          <FormField
            control={form.control}
            name="memberId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Новый автор</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Выберите участника" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent position="popper">
                    {others.map((member) => (
                      <SelectItem key={member.id} value={String(member.id)}>
                        {member.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <p className="text-13 text-ink-2">
            {budget.draft === null
              ? 'Новый автор будет отвечать на возражения, сможет изменить суммы и отменить голосование. Ответы и суммы останутся как есть.'
              : 'Черновик перейдёт к новому автору, и менять его сможет только он. Суммы останутся как есть.'}
          </p>
          {unsaved && (
            <p className="text-13 text-warn">
              У вас есть несохранённые изменения, они пропадут. Сначала сохраните черновик, если они
              нужны.
            </p>
          )}
        </FinanceSheetBody>
        <FinanceSheetFoot>
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </SheetClose>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Назначаем…' : 'Назначить'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}
