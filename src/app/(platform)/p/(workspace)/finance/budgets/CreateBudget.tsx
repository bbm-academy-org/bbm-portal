'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import React from 'react'
import { useForm } from 'react-hook-form'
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

import { FinanceSheet, FinanceSheetBody, FinanceSheetFoot, FinanceSheetHead } from '../FinanceSheet'

import { refusalText, type BudgetWire } from './board-view'
import { DAYS_IN_ORDER, DETAILS, DetailsFields } from './DetailsFields'

type Option = { id: number; name: string }

type CreateBudgetProps = {
  projects: Option[]
  /** BBM as a whole; null when the directory has no such row. */
  wholeId: number | null
  members: Option[]
  ownId: number | null
  /** The currency of the overall limit; null while no limit is in force (EARS-1003). */
  currency: string | null
}

const schema = z
  .object({ ...DETAILS, authorId: z.string().min(1, 'Выберите автора бюджета.') })
  .refine(...DAYS_IN_ORDER)
type Values = z.infer<typeof schema>

/** «Создать» — spec 746 EARS-1042: the name, whose money, the period and the author. */
export function CreateBudget(props: CreateBudgetProps) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Создать
      </Button>
      <FinanceSheet open={open} onOpenChange={setOpen} width="form">
        {open && <CreateForm {...props} />}
      </FinanceSheet>
    </>
  )
}

function CreateForm({ projects, wholeId, members, ownId, currency }: CreateBudgetProps) {
  const router = useRouter()
  const [refusal, setRefusal] = React.useState<string | null>(
    currency === null
      ? 'Общий лимит BBM не задан, а бюджет ведётся в его валюте. Сначала задайте лимит на странице «Бюджет».'
      : null,
  )
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      projectId: '',
      startsOn: '',
      endsOn: '',
      authorId: members.some(({ id }) => id === ownId) ? String(ownId) : '',
    },
  })
  const { isSubmitting, isSubmitSuccessful } = form.formState
  const pending = isSubmitting || (isSubmitSuccessful && refusal === null)

  async function submit(values: Values) {
    setRefusal(null)
    try {
      const response = await fetch('/p/finance/api/budgets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: values.name,
          projectId: Number(values.projectId),
          startsOn: values.startsOn,
          endsOn: values.endsOn,
          currency,
          authorMemberId: Number(values.authorId),
        }),
      })
      if (!response.ok) {
        setRefusal(refusalText(await response.text()) || 'Бюджет не создан. Повторите попытку.')
        return
      }
      const { budget } = (await response.json()) as { budget: BudgetWire }
      router.push(`/p/finance/budgets/${budget.id}`)
    } catch {
      setRefusal('Портал не ответил, бюджет не создан. Проверьте связь и повторите.')
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
        <FinanceSheetHead
          title="Новый бюджет"
          description="Откроется черновик: деньги по статьям распределяют уже в нём."
        />
        <FinanceSheetBody className="flex flex-col gap-5">
          {refusal !== null && (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          <DetailsFields projects={projects} wholeId={wholeId} />
          <FormField
            control={form.control}
            name="authorId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Автор бюджета</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Кто распределяет деньги" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent position="popper">
                    {members.map((member) => (
                      <SelectItem key={member.id} value={String(member.id)}>
                        {member.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormDescription className="text-12 text-ink-3">
                  Черновик меняет только автор, остальные его видят.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </FinanceSheetBody>
        <FinanceSheetFoot>
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </SheetClose>
          <Button type="submit" disabled={pending || currency === null}>
            {pending ? 'Создаём…' : 'Создать'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}
