'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useRouter } from 'next/navigation'
import React from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Amount } from '@/ui/amount'
import { Alert, AlertDescription } from '@/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { SheetClose } from '@/ui/sheet'
import { Toaster } from '@/ui/sonner'
import { cn } from '@/ui/utils'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
  useReturnFocus,
} from '../../FinanceSheet'

import { formatMoney, groupLimitText, limitText, longDate, parseLimitAmount } from './budget-view'

/**
 * The budget limit form of spec 584 §H (EARS-723…727): «Задать бюджет»,
 * «Изменить лимит», «Закрыть бюджет», shown only to a `finance-approve`
 * session. The whitelist's Form row in a Sheet; the outcome is its Feedback
 * row — a sonner toast — and the page re-reads every figure (EARS-727).
 */

export type BudgetLimitCurrent = {
  id: number
  name: string
  limitAmount: string
  currency: string
  startsOn: string
}

export type BudgetLimitActionsProps = {
  current: BudgetLimitCurrent | null
  currencies: { code: string; name: string; precision: number }[]
  /** EARS-724 — BBM's first operation, or today on an empty ledger. */
  defaultStartsOn: string
}

const schema = z.object({
  name: z.string().trim().min(1, 'Укажите название бюджета.'),
  limit: z.string().trim().min(1, 'Укажите лимит.'),
  currency: z.string().min(1, 'Укажите валюту бюджета.'),
  startsOn: z.iso.date({ error: 'Укажите дату начала бюджета.' }),
})
type Values = z.infer<typeof schema>

async function send(url: string, method: string, body?: unknown): Promise<string | null> {
  const response = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.ok) return null
  return (await response.text()) || 'Бюджет не записан.'
}

export function BudgetLimitActions({
  current,
  currencies,
  defaultStartsOn,
}: BudgetLimitActionsProps) {
  const [open, setOpen] = React.useState(false)
  const [confirming, setConfirming] = React.useState(false)
  const [retiring, setRetiring] = React.useState(false)
  const router = useRouter()
  const confirmFocus = useReturnFocus()

  async function retire() {
    if (current === null) return
    setRetiring(true)
    const refusal = await send(`/p/finance/api/budget/${current.id}/retire`, 'POST')
    setRetiring(false)
    setConfirming(false)
    if (refusal !== null) {
      toast.error(refusal)
      return
    }
    toast.success('Бюджет закрыт')
    router.refresh()
  }

  return (
    <div className="flex gap-2">
      <Toaster position="bottom-right" richColors closeButton />
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        {current === null ? 'Задать бюджет' : 'Изменить лимит'}
      </Button>
      {current !== null && (
        <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
          Закрыть бюджет
        </Button>
      )}
      <FinanceSheet open={open} onOpenChange={setOpen} width="form">
        {open && (
          <LimitForm
            current={current}
            currencies={currencies}
            defaultStartsOn={defaultStartsOn}
            onDone={() => {
              setOpen(false)
              router.refresh()
            }}
          />
        )}
      </FinanceSheet>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent
          {...confirmFocus}
          className="gap-0 rounded-lg p-0 data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-[28rem]"
        >
          <AlertDialogHeader className="place-items-start gap-1 px-5 pt-4 text-left">
            <AlertDialogTitle className="text-16 font-semibold text-ink-1">
              Закрыть бюджет?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-13 text-ink-2">
              Цифры дашборда исчезнут, пока бюджет не задан снова. Изменение останется в журнале
              аудита; бюджет не удаляется.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {current !== null && (
            <div className="mx-5 mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-md bg-raised px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-13 font-medium break-words text-ink-1">{current.name}</div>
                <div className="text-12 text-ink-3">с {longDate(current.startsOn)}</div>
              </div>
              <Amount
                text={formatMoney(
                  BigInt(current.limitAmount),
                  current.currency,
                  currencies.find((c) => c.code === current.currency)?.precision ?? 2,
                  { cents: true },
                )}
                size="l"
              />
            </div>
          )}
          <AlertDialogFooter className="mx-0 mt-4 mb-0 flex-row rounded-b-lg border-line bg-transparent px-5 py-3 *:flex-1 sm:*:flex-none">
            <AlertDialogCancel disabled={retiring}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={retiring}
              onClick={(event) => {
                event.preventDefault()
                void retire()
              }}
            >
              Закрыть бюджет
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function LimitForm({
  current,
  currencies,
  defaultStartsOn,
  onDone,
}: BudgetLimitActionsProps & { onDone: () => void }) {
  const precisionOf = (code: string) => currencies.find((c) => c.code === code)?.precision ?? 2
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues:
      current === null
        ? { name: '', limit: '', currency: 'RUB', startsOn: defaultStartsOn }
        : {
            name: current.name,
            limit: groupLimitText(
              limitText(BigInt(current.limitAmount), precisionOf(current.currency)),
            ),
            currency: current.currency,
            startsOn: current.startsOn,
          },
  })
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const pending = form.formState.isSubmitting
  const currency = useWatch({ control: form.control, name: 'currency' })

  async function submit(values: Values) {
    setRefusal(null)
    const limitAmount = parseLimitAmount(values.limit, precisionOf(values.currency))
    if (limitAmount === null) {
      form.setError('limit', {
        message: 'Лимит — положительная сумма, не точнее минимальной единицы валюты.',
      })
      return
    }
    const body = {
      name: values.name,
      limitAmount: limitAmount.toString(),
      currency: values.currency,
      startsOn: values.startsOn,
    }
    const result =
      current === null
        ? await send('/p/finance/api/budget', 'POST', body)
        : await send(`/p/finance/api/budget/${current.id}`, 'PATCH', body)
    if (result !== null) {
      setRefusal(result)
      return
    }
    toast.success(current === null ? 'Бюджет задан' : 'Бюджет изменён')
    onDone()
  }

  const ordered = [...currencies].sort((a, b) =>
    a.code === 'RUB' ? -1 : b.code === 'RUB' ? 1 : a.code.localeCompare(b.code),
  )
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
        <FinanceSheetHead
          title={current === null ? 'Задать бюджет' : 'Изменить лимит'}
          description="Лимит — план расходов BBM. Каждое изменение записывается в журнал аудита."
        />
        <FinanceSheetBody className="flex flex-col gap-5">
          {refusal !== null && (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Название</FormLabel>
                <FormControl>
                  <Input {...field} placeholder="Операционный бюджет" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="flex flex-col gap-2">
            <div className="grid items-start gap-x-3 gap-y-5 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="limit"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Лимит</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        inputMode="decimal"
                        placeholder="1 000 000"
                        className="tabular-nums"
                        onBlur={() => {
                          field.onChange(groupLimitText(field.value))
                          field.onBlur()
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Валюта бюджета</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent position="popper">
                        {ordered.map((option) => (
                          <SelectItem key={option.code} value={option.code}>
                            {option.code} — {option.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {current !== null && (
              <p
                className={cn(
                  'text-12 text-pretty',
                  currency === current.currency ? 'text-ink-3' : 'text-warn',
                )}
              >
                Смена валюты ничего не пересчитывает: лимит — введённая сумма в новой валюте.
              </p>
            )}
          </div>
          <FormField
            control={form.control}
            name="startsOn"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Начало бюджета</FormLabel>
                <FormControl>
                  <Input {...field} type="date" className="sm:w-[calc(50%-0.375rem)]" />
                </FormControl>
                <FormDescription className="text-12 text-ink-3">
                  По умолчанию — дата первой операции BBM. Более поздняя дата оставляет прежние
                  расходы вне стакана.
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
          <Button type="submit" disabled={pending}>
            {pending ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}
