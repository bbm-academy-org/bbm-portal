'use client'

import { PencilIcon } from 'lucide-react'
import { useState } from 'react'

import type { OperationActs as Acts } from '@/lib/finance'
import { Button } from '@/ui/button'
import { Label } from '@/ui/label'
import { Textarea } from '@/ui/textarea'

import type { RefusalBody } from '../api/operations/operation-contract'
import { ConfirmDialog } from '../budgets/[id]/ConfirmDialog'

import type { Answered } from './operations-client'
import { RefusalText, type RefusalLinks } from './RefusalText'

/** An act that asks for its reason, and keeps it while the refusal is read (EARS-941). */
export function ReasonDialog({
  open,
  title,
  description,
  placeholder,
  confirm,
  busyText,
  keep = 'Отмена',
  links,
  onOpenChange,
  onConfirm,
  onDone,
}: {
  open: boolean
  title: string
  description: React.ReactNode
  placeholder: string
  confirm: string
  busyText: string
  /** The button that does nothing, where «Отмена» would read as the act. */
  keep?: string
  links: RefusalLinks
  onOpenChange: (open: boolean) => void
  onConfirm: (reason: string) => Promise<Answered<unknown>>
  onDone: () => void
}) {
  const [reason, setReason] = useState('')
  const [missing, setMissing] = useState<string | null>(null)
  const close = (next: boolean) => {
    if (!next) {
      setReason('')
      setMissing(null)
    }
    onOpenChange(next)
  }
  const away = (act: () => void) => () => {
    close(false)
    act()
  }
  const inside: RefusalLinks = {
    ...links,
    onOpen: (id) => away(() => links.onOpen(id))(),
    onWaiting: away(links.onWaiting),
    onCorrect: null,
  }
  const refused = (refusal: RefusalBody) => <RefusalText refusal={refusal} links={inside} />
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={close}
      title={title}
      description={description}
      confirm={confirm}
      busyText={busyText}
      cancel={keep}
      destructive
      onConfirm={async () => {
        setMissing(null)
        const answer = await onConfirm(reason)
        if (answer.ok) {
          onDone()
          return null
        }
        if (answer.refusal.field !== 'reason') return refused(answer.refusal)
        setMissing(links.words(answer.refusal.message))
        return false
      }}
    >
      <div className="mt-3 flex w-full flex-col gap-1.5">
        <Label htmlFor="act-reason" className="text-13 font-medium">
          Причина
        </Label>
        <Textarea
          id="act-reason"
          value={reason}
          rows={3}
          placeholder={placeholder}
          aria-invalid={missing !== null}
          aria-describedby={missing === null ? undefined : 'act-reason-missing'}
          className="min-h-20 rounded-md px-2.5 text-13 md:text-13"
          onChange={(event) => {
            setReason(event.target.value)
            setMissing(null)
          }}
        />
        {missing !== null && (
          <p id="act-reason-missing" role="alert" className="text-12 text-neg">
            {missing}
          </p>
        )}
      </div>
    </ConfirmDialog>
  )
}

/** What may be done with the open operation, under its card (EARS-941, 944, 956). */
export function OperationActs({
  id,
  acts,
  links,
  onCorrect,
  onCancel,
  onClose,
}: {
  id: number
  acts: Acts
  links: RefusalLinks
  onCorrect: () => void
  onCancel: (reason: string) => Promise<Answered<unknown>>
  /** The closing of an operation reversed before cancelling closed its record. */
  onClose: (reason: string) => Promise<Answered<unknown>>
}) {
  const [asking, setAsking] = useState<'cancel' | 'close' | null>(null)
  if (acts.unavailable !== null) return <p className="text-13 text-ink-2">{acts.unavailable}</p>
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {acts.correct && (
          <Button variant="outline" className="max-md:h-11" onClick={onCorrect}>
            <PencilIcon aria-hidden />
            Исправить
          </Button>
        )}
        {acts.cancel && (
          <Button
            variant={acts.correct ? 'ghost' : 'outline'}
            className="max-md:h-11"
            onClick={() => setAsking('cancel')}
          >
            Сторнировать
          </Button>
        )}
        {acts.close && (
          <>
            <p className="w-full text-13 text-pretty text-ink-2">
              Операция сторнирована раньше, а запись, по которой она проводилась, ещё числится
              проведённой.
            </p>
            <Button variant="outline" className="max-md:h-11" onClick={() => setAsking('close')}>
              Закрыть запись
            </Button>
          </>
        )}
        {acts.cancel && !acts.correct && (
          <p className="min-w-0 flex-1 text-12 text-pretty text-ink-3">
            Записана без карточки ввода: исправить её нельзя, только сторнировать и ввести заново.
          </p>
        )}
      </div>
      <ReasonDialog
        open={asking === 'cancel'}
        title={`Сторнировать операцию № ${id}?`}
        description={
          acts.correct
            ? 'Так отменяют то, чего не было или что введено дважды: операция и её сторно останутся в реестре, но не в итогах. Если деньги прошли, а записано неверно, нажмите «Исправить».'
            : 'Операция и её сторно останутся в реестре, но не в итогах.'
        }
        placeholder="Например: введена дважды"
        confirm="Сторнировать"
        busyText="Сторнируем…"
        keep="Не сторнировать"
        links={links}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={onCancel}
        onDone={() => undefined}
      />
      <ReasonDialog
        open={asking === 'close'}
        title={`Закрыть запись операции № ${id}?`}
        description="Суммы не изменятся: операция уже сторнирована. Запись получит отметку «закрыта после сторно» и причину."
        placeholder="Например: оплата не состоялась"
        confirm="Закрыть запись"
        busyText="Закрываем…"
        links={links}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={onClose}
        onDone={() => undefined}
      />
    </>
  )
}
