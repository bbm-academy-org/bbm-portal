'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Alert, AlertDescription } from '@/ui/alert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog'
import { Button } from '@/ui/button'
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/ui/form'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { SheetClose } from '@/ui/sheet'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
  useReturnFocus,
} from '../../FinanceSheet'
import { refusalText, type BudgetWire } from '../board-view'

const NO_ANSWER = 'Портал не ответил. Проверьте связь и повторите попытку.'

/** What the server refused in its own words, or null when it was done. */
async function send(url: string, method: string, body?: unknown): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method,
      ...(body !== undefined && {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    })
    return response.ok
      ? null
      : refusalText(await response.text()) || 'Не получилось. Повторите попытку.'
  } catch {
    return NO_ANSWER
  }
}

/** «Удалить черновик»: its author only, and only before any round (EARS-1042). */
export function DeleteDraft({ budget }: { budget: BudgetWire }) {
  const router = useRouter()
  const focus = useReturnFocus()
  const [open, setOpen] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [refusal, setRefusal] = React.useState<string | null>(null)

  async function remove() {
    setBusy(true)
    setRefusal(null)
    const said = await send(`/p/finance/api/budgets/${budget.id}`, 'DELETE')
    // Busy stays on after a success: the page of the deleted budget is being left.
    if (said === null) return router.replace('/p/finance/budgets')
    setRefusal(said)
    setBusy(false)
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-ink-2 hover:text-neg"
        onClick={() => {
          setRefusal(null)
          setOpen(true)
        }}
      >
        Удалить черновик
      </Button>
      <AlertDialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <AlertDialogContent
          {...focus}
          className="gap-0 rounded-lg p-0 data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-[28rem]"
        >
          <AlertDialogHeader className="place-items-start gap-1 px-5 pt-4 pb-4 text-left">
            <AlertDialogTitle className="max-w-full text-16 font-semibold break-words text-ink-1">
              Удалить черновик «{budget.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-13 text-ink-2">
              Бюджет исчезнет вместе со всеми статьями и суммами, вернуть его будет нельзя.
            </AlertDialogDescription>
            {refusal !== null && (
              <Alert variant="destructive" className="mt-2">
                <AlertDescription>{refusal}</AlertDescription>
              </Alert>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter className="m-0 rounded-b-lg border-line bg-transparent px-5 py-3">
            <AlertDialogCancel size="sm" disabled={busy}>
              Оставить
            </AlertDialogCancel>
            {/* Not AlertDialogAction: that one closes the dialog before the server answers. */}
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove()}>
              {busy ? 'Удаляем…' : 'Удалить'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
}

/** «Сменить автора»: `platform-admin` only (EARS-1042). */
export function AppointAuthor(props: AppointAuthorProps) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" className="text-ink-2" onClick={() => setOpen(true)}>
        Сменить автора
      </Button>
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
}: AppointAuthorProps & { onDone: () => void }) {
  const router = useRouter()
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { memberId: '' } })
  const others = members.filter(({ id }) => id !== budget.author.id)

  async function submit({ memberId }: Values) {
    setRefusal(null)
    const said = await send(`/p/finance/api/budgets/${budget.id}/author`, 'PUT', {
      memberId: Number(memberId),
    })
    if (said !== null) return setRefusal(said)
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
            Черновик перейдёт к новому автору, и менять его сможет только он. Суммы останутся как
            есть.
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
