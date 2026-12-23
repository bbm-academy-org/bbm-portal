'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Form } from '@/ui/form'
import { SheetClose } from '@/ui/sheet'

import {
  FinanceSheet,
  FinanceSheetBody,
  FinanceSheetFoot,
  FinanceSheetHead,
} from '../../FinanceSheet'
import type { BudgetWire } from '../board-view'
import { DAYS_IN_ORDER, DETAILS, DetailsFields } from '../DetailsFields'

import { ask, BUDGETS_API } from './requests'

const schema = z.object(DETAILS).refine(...DAYS_IN_ORDER)
type Values = z.infer<typeof schema>

type EditDetailsProps = {
  budget: BudgetWire
  /** The draft the author has on the screen: another one is not overwritten (EARS-1011). */
  version: string
  places: { projects: { id: number; name: string }[]; wholeId: number | null }
  /** Gets the version of the draft after the change. */
  onSaved: (version: string) => Promise<void>
}

/** «Название и период»: what the draft is about, its author only (EARS-1004). */
export function EditDetails(props: EditDetailsProps) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" className="text-ink-2" onClick={() => setOpen(true)}>
        Название и период
      </Button>
      <FinanceSheet open={open} onOpenChange={setOpen} width="form">
        {open && <DetailsForm {...props} onDone={() => setOpen(false)} />}
      </FinanceSheet>
    </>
  )
}

function DetailsForm({
  budget,
  version,
  places: { projects, wholeId },
  onSaved,
  onDone,
}: EditDetailsProps & { onDone: () => void }) {
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const { project } = budget
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: budget.name,
      projectId: String(project.id),
      startsOn: budget.startsOn,
      endsOn: budget.endsOn,
    },
  })
  const busy = form.formState.isSubmitting

  async function submit({ projectId, ...details }: Values) {
    setRefusal(null)
    const answer = await ask<{ budget: BudgetWire }>(`${BUDGETS_API}/${budget.id}/details`, 'PUT', {
      version,
      ...details,
      projectId: Number(projectId),
      // Always that of the overall limit, which does not change (EARS-1003).
      currency: budget.currency,
    })
    if (!answer.ok) return setRefusal(answer.message)
    await onSaved(answer.body.budget.draft?.version ?? version)
    toast.success('Изменения сохранены')
    onDone()
  }

  const known = project.isFund || projects.some(({ id }) => id === project.id)
  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(submit)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <FinanceSheetHead
          title="Название и период"
          description="Статьи и суммы черновика останутся как есть."
        />
        <FinanceSheetBody className="flex flex-col gap-5">
          {refusal !== null && (
            <Alert variant="destructive">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
          <DetailsFields
            projects={known ? projects : [{ id: project.id, name: project.name }, ...projects]}
            wholeId={wholeId}
          />
        </FinanceSheetBody>
        <FinanceSheetFoot>
          <SheetClose asChild>
            <Button type="button" variant="outline">
              Отмена
            </Button>
          </SheetClose>
          <Button type="submit" disabled={busy}>
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}
