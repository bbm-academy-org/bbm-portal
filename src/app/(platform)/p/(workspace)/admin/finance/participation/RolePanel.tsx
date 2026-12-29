'use client'

import { XIcon } from 'lucide-react'
import React from 'react'
import { useFormState, type FieldValues, type UseFormReturn } from 'react-hook-form'

import type { ParticipationPage } from '@/lib/finance/participation/page-contract'
import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Form } from '@/ui/form'
import { SheetClose, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/ui/sheet'

import { FinanceSheet, FinanceSheetBody } from '../../../finance/FinanceSheet'

/** What the screen gives each of its three panels. */
export type PanelProps = {
  open: boolean
  /** Where the focus goes when the control that opened the panel is gone. */
  opener: React.RefObject<HTMLElement | null>
  onPage: (page: ParticipationPage) => void
  onRefused: () => void
  onClose: () => void
}

/**
 * The one shape of the acts of «Роли в проектах»: the side sheet of the budgets («Сменить
 * автора»). Its shell and body are that very component; the head and the foot repeat its layout
 * out of the kit, because `FinanceSheetHead` and `FinanceSheetFoot` are coloured by the finance
 * language, whose tokens do not exist in the administration section (`src/ui/theme.css`).
 */
export function RolePanel<Typed extends FieldValues, Checked>({
  open,
  opener,
  onClose,
  form,
  onSubmit,
  title,
  description,
  refusal,
  status,
  closing,
  submit,
  submitting,
  destructive = false,
  children,
}: Pick<PanelProps, 'open' | 'opener' | 'onClose'> & {
  form: UseFormReturn<Typed, unknown, Checked>
  onSubmit: (values: Checked) => Promise<void>
  title: string
  description: string
  refusal: string | null
  /** What the reader needs beside the button, whatever is scrolled above. */
  status?: React.ReactNode
  closing: string
  submit: string
  submitting: string
  destructive?: boolean
  children: React.ReactNode
}) {
  const { isDirty, isSubmitting } = useFormState({ control: form.control })
  return (
    <FinanceSheet
      open={open}
      onOpenChange={(next) => !next && !isSubmitting && onClose()}
      // A stray click beside the panel does not lose what was typed.
      onInteractOutside={(event) => isDirty && event.preventDefault()}
      width="form"
      opener={opener}
    >
      <Form {...form}>
        <form
          noValidate
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <SheetHeader className="relative border-b px-5 py-4 pr-15">
            <SheetTitle className="text-xl font-semibold tracking-tight break-words">
              {title}
            </SheetTitle>
            <SheetDescription className="text-xs break-words text-pretty">
              {description}
            </SheetDescription>
            <SheetClose asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute top-3.5 right-3.5"
              >
                <XIcon aria-hidden />
                <span className="sr-only">Закрыть панель</span>
              </Button>
            </SheetClose>
          </SheetHeader>
          <FinanceSheetBody className="flex flex-col gap-5">
            {refusal !== null && (
              <Alert variant="destructive">
                <AlertDescription>{refusal}</AlertDescription>
              </Alert>
            )}
            {children}
          </FinanceSheetBody>
          <SheetFooter className="border-t px-5 py-3">
            {status}
            <div className="flex flex-wrap-reverse gap-2 *:flex-1 sm:flex-wrap sm:justify-end sm:*:flex-none">
              <SheetClose asChild>
                <Button type="button" variant="outline" disabled={isSubmitting}>
                  {closing}
                </Button>
              </SheetClose>
              <Button
                type="submit"
                variant={destructive ? 'destructive' : 'default'}
                disabled={isSubmitting}
              >
                {isSubmitting ? submitting : submit}
              </Button>
            </div>
          </SheetFooter>
        </form>
      </Form>
    </FinanceSheet>
  )
}
