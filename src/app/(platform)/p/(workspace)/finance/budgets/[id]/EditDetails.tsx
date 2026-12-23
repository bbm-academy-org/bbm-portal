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
  /** There are amounts on the board that are not saved: reloading drops them too. */
  unsaved: boolean
  /** The saved draft instead of the one on the screen; null when it did not come. */
  onReload: () => Promise<BudgetWire | null>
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

const valuesOf = ({ name, project, startsOn, endsOn }: BudgetWire): Values => ({
  name,
  projectId: String(project.id),
  startsOn,
  endsOn,
})

function DetailsForm({
  budget,
  version,
  places: { projects, wholeId },
  unsaved,
  onReload,
  onSaved,
  onDone,
}: EditDetailsProps & { onDone: () => void }) {
  const [refusal, setRefusal] = React.useState<{ stale: boolean; message: string } | null>(null)
  const [loading, setLoading] = React.useState(false)
  const { project } = budget
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: valuesOf(budget),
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
    if (!answer.ok) {
      return setRefusal({ stale: answer.status === 409, message: answer.message })
    }
    await onSaved(answer.body.budget.draft?.version ?? version)
    toast.success('Изменения сохранены')
    onDone()
  }

  /** Only on the author's word: what was typed goes (EARS-1011). */
  async function reload() {
    setLoading(true)
    const saved = await onReload()
    setLoading(false)
    if (saved === null) return
    // First, while the button that was pressed still stands: with it gone the dialog would take
    // the focus to itself.
    form.setFocus('name')
    form.reset(valuesOf(saved))
    setRefusal(null)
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
              <AlertDescription>
                <p>{refusal.message}</p>
                {refusal.stale && (
                  <div className="mt-2 flex flex-col items-start gap-2 text-ink-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      // Not `disabled`: that would drop the focus of the keyboard.
                      aria-disabled={loading || undefined}
                      className="aria-disabled:opacity-50 max-md:h-11"
                      onClick={() => {
                        if (!loading) void reload()
                      }}
                    >
                      {loading ? 'Загружаем…' : 'Загрузить сохранённый черновик'}
                    </Button>
                    <span>
                      {unsaved
                        ? 'Введённое в этой форме и несохранённые суммы черновика пропадут.'
                        : 'То, что введено в этой форме, пропадёт.'}
                    </span>
                  </div>
                )}
              </AlertDescription>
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
          <Button type="submit" disabled={busy || loading}>
            {busy ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </FinanceSheetFoot>
      </form>
    </Form>
  )
}
