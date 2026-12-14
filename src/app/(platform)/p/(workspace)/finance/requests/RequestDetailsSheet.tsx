'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import React from 'react'
import { useForm, useFormContext } from 'react-hook-form'
import { z } from 'zod'

import type { FinanceDocumentKind } from '@/lib/finance'
import { Alert, AlertDescription } from '@/ui/alert'
import { Amount } from '@/ui/amount'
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
import { KpiChip } from '@/ui/kpi-tile'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Textarea } from '@/ui/textarea'
import { cn } from '@/ui/utils'

import { FinanceSheet, FinanceSheetBody, FinanceSheetFoot, FinanceSheetHead } from '../FinanceSheet'
import { documentHref, DOCUMENT_KIND_LABELS, formatDate, isInlineReadable } from './constants'
import { useDisplayCurrency } from './display-currency-store'
import type { RequestBoardItem, RequestBoardReferences } from './request-board-contract'
import {
  currencyPrecision,
  DOCUMENT_UPLOAD_ACCEPT,
  documentUploadRefusal,
  emptyDocumentNote,
  requestPurposeLabel,
} from './request-board-model'
import {
  formatOriginalMoney,
  queuePayee,
  queueRowTitle,
  type QueueStage,
} from './request-queue-model'
import {
  createMarkPaidSchema,
  createReimburseSchema,
  debitedAmountMode,
  howToPay,
  initialSheetForm,
  lacksReceipt,
  markPaidDefaults,
  marketBlockView,
  mayAttachDocument,
  receiptRefusal,
  refundAccounts,
  refundAmountAfterSwitch,
  refundCrossesCurrency,
  refundCurrencyFixed,
  reimburseDefaults,
  sheetActs,
  sheetAmount,
  sheetFee,
  sheetFormOf,
  sheetMeta,
  sheetTimeline,
  toMarkPaidBody,
  toReimburseBody,
  type MarkPaidFormValue,
  type ReceiptFields,
  type ReimburseFormValue,
  type SheetAct,
  type SheetActButton,
  type SheetForm,
} from './request-sheet-model'
import { RequestSourceLink } from './RequestSourceLink'
import { useSheetOverlayMark } from './sheet-overlay'

/** The act names the endpoint takes (`POST …/requests/:id/actions`). */
export type RequestAct =
  'approve' | 'confirm' | 'refuse' | 'submit' | 'cancel' | 'mark-paid' | 'mark-reimbursed'

/** An act's own fields besides its name — the reason, or the money facts with the EARS-548 token. */
export type RequestActPayload = Record<string, unknown>

/** A receipt the payment forms carry (optional, EARS-543/544) — attached once the act has posted. */
export type ActReceipt = { file: File; kind: FinanceDocumentKind }

/**
 * Which form the sheet opens with: the queue row act and the board's drop
 * onto «Проведены» ask for `pay`, a drop onto «Отклонены» for `refuse`; the
 * sheet resolves either to its stage's own form (`initialSheetForm`).
 */
export type SheetOpening = 'pay' | 'refuse' | null

// ── small parts ─────────────────────────────────────────────────────────────

/**
 * The stage beside the number: what the reader owes the request in amber, a closed one
 * in its outcome, the rest neutral. The colour never speaks alone, the word is in it.
 */
const STAGE_TONE: Record<QueueStage, string> = {
  decide: 'bg-warn-bg text-warn',
  pay: 'bg-brand-soft text-brand',
  reimburse: 'bg-brand-soft text-brand',
  draft: 'bg-raised text-ink-2',
  paid: 'bg-good-bg text-pos',
  refused: 'bg-bad-bg text-neg',
  cancelled: 'bg-raised text-ink-2',
}

/** A section of the sheet: a small heading over its content, type and not a box. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h3 data-section-label="" className="text-13 font-semibold text-ink-1">
        {title}
      </h3>
      {children}
    </section>
  )
}

/** What the reader has to know before acting, on the quiet fill of the language. */
function Note({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex flex-col gap-0.5 rounded-md bg-raised px-3 py-2.5 text-13 text-pretty text-ink-1"
    >
      {children}
    </div>
  )
}

/**
 * «факт не внесён — укажите …» (§J, EARS-560/563): the state in the body
 * colour, then what to do about it (pre-acceptance UX pass, item 6). It asks
 * for an act, so it is not fine print.
 */
function MarketNote({ text }: { text: string }) {
  const [state, ...hint] = text.split(' — ')
  return (
    <p className="text-13 text-foreground">
      <span className="font-medium">{state}</span>
      {hint.length === 0 ? null : <span className="text-ink-3">{` — ${hint.join(' — ')}`}</span>}
    </p>
  )
}

/**
 * One fact of the request, its label over the value; two stand abreast. THE VALUE
 * WRAPS, IT NEVER TRUNCATES — a value carries the state, and a clipped state is a
 * half-said one (#388/#473). Text of any length takes the whole line (`wide`).
 */
function Fact({
  label,
  wide = false,
  children,
}: {
  label: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-12 text-ink-3">{label}</dt>
      <dd className="text-14 break-words whitespace-pre-wrap text-ink-1">{children}</dd>
    </div>
  )
}

/** «одобрена · 10.12.2026 17:07 · …»: each part moves to the next line whole, a unit with its number. */
function Parts({ text }: { text: string }) {
  return text.split(' · ').map((part, index, parts) => (
    <React.Fragment key={index}>
      {index === 0 ? null : ' '}
      <span className="inline-block max-w-full break-words">
        {index < parts.length - 1 ? `${part} ·` : part}
      </span>
    </React.Fragment>
  ))
}

/**
 * AN ACT OPENED FROM THIS SCREEN — a SECTION of the details sheet, never a
 * second overlay (owner go, Антон, 2026-09-15, #388; `docs/design/ui-whitelist.md`
 * → «One overlay shape per screen»). It leads the body, with the request it is about
 * (`children`) under it, and its buttons take the sheet's fixed foot: the act being
 * done is the one thing on the sheet that never has to be scrolled to.
 */
function ActSection({
  title,
  description,
  onSubmit,
  fields,
  foot,
  children,
}: {
  title: string
  description: string
  onSubmit: React.FormEventHandler<HTMLFormElement>
  fields: React.ReactNode
  foot: React.ReactNode
  children: React.ReactNode
}) {
  const ref = React.useRef<HTMLElement>(null)
  React.useEffect(() => {
    // The refusal's reason takes the focus itself.
    if (ref.current?.contains(document.activeElement)) return
    ref.current?.focus()
  }, [])
  return (
    <section
      ref={ref}
      aria-label={title}
      tabIndex={-1}
      className="flex min-h-0 flex-1 flex-col outline-none"
    >
      <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={onSubmit}>
        <FinanceSheetBody className="flex flex-col gap-5">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-0.5">
              <h3 className="text-16 font-semibold text-ink-1">{title}</h3>
              <p className="text-13 text-pretty text-ink-3">{description}</p>
            </div>
            {fields}
          </div>
          <div className="flex flex-col gap-5 border-t border-line pt-4">{children}</div>
        </FinanceSheetBody>
        {/* The submit stands where the button that opened the form stood: the second click
            of a double-click must not send the form nobody has read yet. */}
        <div
          className="contents"
          onClickCapture={(event) => {
            if (event.detail > 1) event.preventDefault()
          }}
        >
          <FinanceSheetFoot>{foot}</FinanceSheetFoot>
        </div>
      </form>
    </section>
  )
}

/** Two short fields abreast; a field with a long answer spans both. */
const FIELD_GRID = 'grid items-start gap-x-3 gap-y-4 sm:grid-cols-2'

/** What the server answered, verbatim, where the reader is still looking (EARS-543/548). */
function ActFailure({ message }: { message?: string }) {
  if (message === undefined) return null
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

function KindSelect({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <FormControl>
        <SelectTrigger className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
      </FormControl>
      <SelectContent>
        {Object.entries(DOCUMENT_KIND_LABELS).map(([kind, label]) => (
          <SelectItem key={kind} value={kind}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function AccountSelect({
  accounts,
  value,
  onChange,
  disabled,
}: {
  accounts: RequestBoardReferences['accounts']
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  return (
    <Select value={value === '' ? undefined : value} onValueChange={onChange} disabled={disabled}>
      <FormControl>
        <SelectTrigger className="w-full min-w-0">
          <SelectValue placeholder="Выберите счёт" />
        </SelectTrigger>
      </FormControl>
      <SelectContent>
        {accounts.map((account) => (
          <SelectItem key={account.id} value={String(account.id)}>
            {account.name} · {account.currency}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// ── the receipt field the payment forms share ───────────────────────────────

/**
 * The optional receipt of «Отметить оплату» / «Отметить возврат» (EARS-543/544).
 * It is attached AFTER the act posts, to the posted request (EARS-545) — so a
 * refused act leaves no orphan document, and the act's snapshot is the one the
 * owner saw.
 */
function ReceiptField({ pending }: { pending: boolean }) {
  // The two payment forms share these two fields; their other fields differ,
  // so the field reads the enclosing form through its context.
  const form = useFormContext<ReceiptFields>()
  return (
    <div className={FIELD_GRID}>
      <FormField
        control={form.control}
        name="receipt"
        render={({ field }) => (
          <FormItem className={form.watch('receipt')?.[0] ? undefined : 'sm:col-span-2'}>
            <FormLabel>Чек или скриншот оплаты</FormLabel>
            <FormControl>
              <Input
                type="file"
                accept={DOCUMENT_UPLOAD_ACCEPT}
                disabled={pending}
                className="h-auto cursor-pointer py-1.5 file:mr-2 file:cursor-pointer file:rounded-md file:bg-raised file:px-2 file:transition-colors hover:file:bg-sunken"
                onChange={(event) => {
                  form.clearErrors('receipt')
                  field.onChange(event.target.files)
                }}
              />
            </FormControl>
            <FormDescription className="text-12 text-ink-3">
              Необязательно — чек можно приложить и позже.
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
      {form.watch('receipt')?.[0] ? (
        <FormField
          control={form.control}
          name="receiptKind"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Вид документа</FormLabel>
              <KindSelect
                value={field.value ?? 'payment_order'}
                onChange={field.onChange}
                disabled={pending}
              />
            </FormItem>
          )}
        />
      ) : null}
    </div>
  )
}

/** The chosen receipt; `null` — refused (the message is set on its field); `undefined` — none. */
function takeReceipt(
  files: FileList | null,
  kind: string,
  refuse: (message: string) => void,
): ActReceipt | null | undefined {
  const file = files?.[0] ?? null
  if (file === null) return undefined
  const refusal = receiptRefusal(file)
  if (refusal !== null) {
    refuse(refusal)
    return null
  }
  return { file, kind: kind as FinanceDocumentKind }
}

// ── «Отметить оплату» (EARS-543) ────────────────────────────────────────────

function MarkPaidSection({
  request,
  references,
  today,
  approving,
  pending,
  failure,
  onConfirm,
  onCancel,
  children,
}: {
  request: RequestBoardItem
  references: RequestBoardReferences
  today: string
  approving: boolean
  pending: boolean
  failure?: string
  onConfirm: (payload: RequestActPayload, receipt?: ActReceipt) => void
  onCancel: () => void
  children: React.ReactNode
}) {
  const schema = React.useMemo(
    () => createMarkPaidSchema(request, references),
    [references, request],
  )
  const form = useForm<MarkPaidFormValue>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...markPaidDefaults(request, references, today),
      receipt: null,
      receiptKind: 'payment_order',
    },
  })
  const mode = debitedAmountMode(request, references, form.watch('accountId'))

  return (
    <Form {...form}>
      <ActSection
        title={approving ? 'Одобрить и отметить оплату' : 'Отметить оплату'}
        description={
          approving
            ? 'Одобрение и оплата одним актом: когда и с какого счёта ушли деньги.'
            : 'Когда и с какого счёта ушли деньги. Чек необязателен.'
        }
        onSubmit={form.handleSubmit((value) => {
          const receipt = takeReceipt(
            form.getValues('receipt') ?? null,
            form.getValues('receiptKind') ?? 'other',
            (message) => form.setError('receipt', { message }),
          )
          if (receipt === null) return
          onConfirm(toMarkPaidBody(value, request, references), receipt)
        })}
        fields={
          <>
            <div className={FIELD_GRID}>
              <FormField
                control={form.control}
                name="occurredOn"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Дата оплаты</FormLabel>
                    <FormControl>
                      <Input {...field} type="date" disabled={pending} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="accountId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Откуда</FormLabel>
                    <AccountSelect
                      accounts={references.accounts}
                      value={field.value}
                      onChange={field.onChange}
                      disabled={pending}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
              {mode.mode === 'same' ? (
                <FormItem className="sm:col-span-2">
                  <FormLabel>Списано фактически</FormLabel>
                  <Input value={mode.value} readOnly disabled aria-readonly />
                  <FormDescription className="text-12 text-ink-3">
                    Счёт в валюте заявки — списана её сумма.
                  </FormDescription>
                </FormItem>
              ) : mode.mode === 'asked' ? (
                <FormField
                  control={form.control}
                  name="paidAmount"
                  render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Списано фактически, {mode.currency}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          inputMode="decimal"
                          placeholder="0,00"
                          disabled={pending}
                        />
                      </FormControl>
                      <FormDescription className="text-12 text-ink-3">
                        Заявка в {request.currency}, счёт в {mode.currency}: сумма — факт со
                        списания, по курсу она не считается.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
            </div>
            <ReceiptField pending={pending} />
            <ActFailure message={failure} />
          </>
        }
        foot={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
              Отмена
            </Button>
            <Button
              type="submit"
              disabled={
                pending || (mode.mode === 'asked' && form.watch('paidAmount').trim() === '')
              }
            >
              {pending ? 'Отмечаем…' : 'Оплачено'}
            </Button>
          </>
        }
      >
        {children}
      </ActSection>
    </Form>
  )
}

// ── «Отметить возврат» (EARS-544) ───────────────────────────────────────────

function ReimburseSection({
  request,
  references,
  today,
  pending,
  failure,
  onConfirm,
  onCancel,
  children,
}: {
  request: RequestBoardItem
  references: RequestBoardReferences
  today: string
  pending: boolean
  failure?: string
  onConfirm: (payload: RequestActPayload, receipt?: ActReceipt) => void
  onCancel: () => void
  children: React.ReactNode
}) {
  const schema = React.useMemo(
    () => createReimburseSchema(request, references),
    [references, request],
  )
  const form = useForm<ReimburseFormValue>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...reimburseDefaults(request, references, today),
      receipt: null,
      receiptKind: 'payment_order',
    },
  })
  const accounts = refundAccounts(request, references)
  const fixed = refundCurrencyFixed(request)
  const accountId = form.watch('accountId')
  const account = accounts.find((row) => String(row.id) === accountId) ?? null
  const crosses = refundCrossesCurrency(request, references, accountId)

  return (
    <Form {...form}>
      <ActSection
        title="Отметить возврат"
        description={`Сколько, когда и с какого счёта вернули ${request.memberName ?? request.createdByName ?? 'сотруднику'}. Долг закрывается этим же актом.`}
        onSubmit={form.handleSubmit((value) => {
          const receipt = takeReceipt(
            form.getValues('receipt') ?? null,
            form.getValues('receiptKind') ?? 'other',
            (message) => form.setError('receipt', { message }),
          )
          if (receipt === null) return
          onConfirm(toReimburseBody(value, request, references), receipt)
        })}
        fields={
          <>
            <div className={FIELD_GRID}>
              <FormField
                control={form.control}
                name="occurredOn"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Дата возврата</FormLabel>
                    <FormControl>
                      <Input {...field} type="date" disabled={pending} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="accountId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Откуда</FormLabel>
                    <AccountSelect
                      accounts={accounts}
                      value={field.value}
                      onChange={(next) => {
                        const previous = field.value
                        field.onChange(next)
                        form.setValue(
                          'amount',
                          refundAmountAfterSwitch(
                            request,
                            references,
                            previous,
                            next,
                            form.getValues('amount'),
                          ),
                        )
                        if (!refundCrossesCurrency(request, references, next)) {
                          form.setValue('agentFee', '')
                          form.clearErrors('agentFee')
                        }
                      }}
                      disabled={pending || accounts.length === 0}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem className={crosses ? undefined : 'sm:col-span-2'}>
                    <FormLabel>
                      Сумма возврата{account === null ? '' : `, ${account.currency}`}
                    </FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="decimal" placeholder="0,00" disabled={pending} />
                    </FormControl>
                    <FormDescription className="text-12 text-ink-3">
                      {crosses && account !== null
                        ? `Долг в ${fixed}, возврат в ${account.currency}: всё, что ушло со счёта, с комиссией агента. Долг закроется целиком.`
                        : account !== null &&
                            account.currency !== request.currency &&
                            fixed === null
                          ? `Заявка в ${request.currency}, возврат в ${account.currency}: сумма — факт, столько ушло сотруднику.`
                          : 'Весь долг по заявке, с комиссией, если она записана.'}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {crosses && account !== null ? (
                <FormField
                  control={form.control}
                  name="agentFee"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Комиссия агента, {account.currency} — если есть</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value ?? ''}
                          inputMode="decimal"
                          placeholder="0,00"
                          disabled={pending}
                        />
                      </FormControl>
                      <FormDescription className="text-12 text-ink-3">
                        Если агент выделил комиссию в отчёте: она входит в сумму выше и запишется
                        отдельным расходом.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ) : null}
            </div>
            <ReceiptField pending={pending} />
            <ActFailure message={failure} />
          </>
        }
        foot={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
              Отмена
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Отмечаем…' : 'Возвращено'}
            </Button>
          </>
        }
      >
        {children}
      </ActSection>
    </Form>
  )
}

// ── «Отклонить» / «Отозвать» (EARS-512/542) ─────────────────────────────────

const reasonSchema = z.object({
  reason: z.string().trim().min(1, 'Укажите причину.'),
})

function ReasonSection({
  revoke,
  pending,
  failure,
  onConfirm,
  onCancel,
  children,
}: {
  revoke: boolean
  pending: boolean
  failure?: string
  onConfirm: (reason: string) => void
  onCancel: () => void
  children: React.ReactNode
}) {
  const form = useForm<z.infer<typeof reasonSchema>>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  })
  return (
    <Form {...form}>
      <ActSection
        title={revoke ? 'Отозвать одобрение' : 'Отклонить заявку'}
        description={
          revoke
            ? 'Одобрение снимается, заявка закрывается как отклонённая. Причина обязательна — её видит подавший.'
            : 'Причина обязательна: она остаётся у заявки и её видит подавший.'
        }
        onSubmit={form.handleSubmit((value) => onConfirm(value.reason.trim()))}
        fields={
          <>
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Причина</FormLabel>
                  <FormControl>
                    <Textarea {...field} autoFocus disabled={pending} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <ActFailure message={failure} />
          </>
        }
        foot={
          <>
            <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
              Отмена
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {revoke ? 'Отозвать' : 'Отклонить'}
            </Button>
          </>
        }
      >
        {children}
      </ActSection>
    </Form>
  )
}

// ── attaching a document (EARS-511/545) ─────────────────────────────────────

type AttachValue = { kind: FinanceDocumentKind; file: FileList | null }

/**
 * CHOOSING IS ATTACHING — there is no second control (#388 defect G): the
 * file input's `change` uploads at once. The picker is PUT AWAY until the
 * reader asks for it with «Прикрепить файл» (pre-acceptance UX pass, item 4):
 * the block above already lists the files or says «Нет файлов.», and an open
 * dropzone under it read as a step still missing. On a posted request with no
 * receipt the button wears the primary fill and carries the reason it is
 * there, because attaching is what that state waits for (EARS-545/546).
 */
function AttachDocumentForm({
  pending,
  failure,
  attached,
  emphasis,
  onAttach,
}: {
  pending: boolean
  failure?: string
  attached: number
  emphasis: boolean
  onAttach: (file: File, kind: FinanceDocumentKind) => void
}) {
  const form = useForm<AttachValue>({ defaultValues: { file: null, kind: 'fiscal_receipt' } })
  const [uploadingName, setUploadingName] = React.useState<string | null>(null)
  // Initialised, not synchronised: the sheet is re-keyed on the document
  // count, so a landed upload mounts the put-away state (#473 item 6).
  const [adding, setAdding] = React.useState(false)

  const choose = (files: FileList | null) => {
    form.clearErrors('file')
    const file = files?.[0] ?? null
    if (file === null) return
    const refusal = documentUploadRefusal(file)
    if (refusal !== null) {
      form.setError('file', { message: refusal })
      return
    }
    setUploadingName(file.name)
    onAttach(file, form.getValues('kind'))
  }

  if (!adding) {
    return (
      <div data-emphasis={emphasis ? 'primary' : 'default'} className="space-y-2">
        {emphasis ? (
          <p className="text-13 text-ink-1">
            Оплата отмечена без чека. Приложите чек — отметка «без чека» уйдёт.
          </p>
        ) : null}
        <Button
          type="button"
          variant={emphasis ? 'default' : 'outline'}
          size="sm"
          onClick={() => setAdding(true)}
        >
          {attached === 0 ? 'Прикрепить файл' : 'Прикрепить ещё файл'}
        </Button>
      </div>
    )
  }

  return (
    <Form {...form}>
      <div data-emphasis={emphasis ? 'primary' : 'default'} className={FIELD_GRID}>
        <FormField
          control={form.control}
          name="kind"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Вид документа</FormLabel>
              <KindSelect value={field.value} onChange={field.onChange} disabled={pending} />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="file"
          render={() => (
            <FormItem>
              <FormLabel>{emphasis ? 'Прикрепить чек' : 'Подтверждающий документ'}</FormLabel>
              <FormControl>
                <Input
                  type="file"
                  accept={DOCUMENT_UPLOAD_ACCEPT}
                  disabled={pending}
                  className="h-auto cursor-pointer py-1.5 file:mr-2 file:cursor-pointer file:rounded-md file:bg-raised file:px-2 file:transition-colors hover:file:bg-sunken"
                  onChange={(event) => choose(event.target.files)}
                />
              </FormControl>
              <FormDescription className="text-12 text-ink-3">
                {attached === 0
                  ? 'Файл прикладывается сразу после выбора.'
                  : 'Файл прикладывается сразу после выбора и добавится к уже приложенным.'}
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        {pending && uploadingName !== null ? (
          <p className="text-13 text-ink-3" role="status">
            Загружаем «{uploadingName}»…
          </p>
        ) : null}
        {failure ? (
          <p className="text-13 text-neg" role="alert">
            {failure}
          </p>
        ) : null}
        <div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => setAdding(false)}
          >
            Не прикреплять
          </Button>
        </div>
      </div>
    </Form>
  )
}

// ── the sheet ───────────────────────────────────────────────────────────────

/**
 * THE DETAILS SHEET of the owner's payment queue (spec 339 §I EARS-542…546,
 * §J EARS-563; issue #551).
 *
 * LAYOUT is the owner-approved prototype `design-source/finance/RequestPaymentQueue.html`
 * (`fidelity: wireframe`, «Го» on BBMP-281, Антон, 2026-11-17): the request's
 * number and stage, what it is, the amount large with the original and the
 * rate under it, the facts as label / value pairs, «Как оплатить», the files,
 * the timeline, and the acts of its stage. The LOOK is the `/p` visual language
 * (#703, #726): the stage, the sum and the next act stay on screen in the fixed
 * head and foot, the facts scroll between them, the history is the quietest part.
 * Additions the prototype does not draw, recorded in the PR's UX-record: the §J
 * «Курс против рынка» block (EARS-563), «без чека», the reimburse form and the
 * posted operation.
 *
 * EVERY DECISION IS THE MODEL'S (`request-sheet-model.ts`), read off the
 * request's EARS-535 stage — the same one the queue groups by. The sheet
 * computes no money: the amounts, the rates and the §J figures come from the
 * server (EARS-553/563).
 *
 * THE TOKEN. Every money act carries the EARS-548 snapshot token of the LIST
 * row this sheet was opened on (lead note on #551) — the single-request read
 * does not carry one, and a request changed since is refused, verbatim, in the
 * form that sent it.
 */
type RequestDetailsProps = {
  request: RequestBoardItem
  references: RequestBoardReferences
  canApprove: boolean
  canEnter: boolean
  /** Today in Moscow — the default date of a payment form. */
  today: string
  pending: boolean
  opening: SheetOpening
  /** The last act's refusal, verbatim — shown in the form that sent it. */
  actFailure?: string
  uploading: boolean
  uploadFailure?: string
  onAct: (act: RequestAct, payload?: RequestActPayload, receipt?: ActReceipt) => void
  onAttach: (file: File, kind: FinanceDocumentKind) => void
  onEdit: () => void
}

/**
 * The overlay outlives what it shows: the content is keyed (`contentKey`), so a request
 * re-read under an open sheet starts its forms afresh without the sheet sliding in again.
 */
export function RequestDetailsSheet({
  request,
  contentKey,
  opener,
  onClose,
  ...details
}: Omit<RequestDetailsProps, 'request'> & {
  request: RequestBoardItem | null
  contentKey?: string
  /** The control that opened it: the focus goes back there, the edit form in between included. */
  opener: React.RefObject<HTMLElement | null>
  onClose: () => void
}) {
  useSheetOverlayMark()
  if (request === null) return null
  return (
    <FinanceSheet
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      width="details"
      opener={opener}
    >
      <RequestDetails key={contentKey} request={request} {...details} />
    </FinanceSheet>
  )
}

function RequestDetails({
  request,
  references,
  canApprove,
  canEnter,
  today,
  pending,
  opening,
  actFailure,
  uploading,
  uploadFailure,
  onAct,
  onAttach,
  onEdit,
}: RequestDetailsProps) {
  const currency = useDisplayCurrency()
  // Initialised, not synchronised: the screen re-keys this component on the
  // request and its opening, so a row act MOUNTS the sheet with its form open.
  const [form, setForm] = React.useState<SheetForm | null>(() =>
    initialSheetForm(request, opening, { canApprove }),
  )
  const [approving, setApproving] = React.useState(
    () => opening === 'pay' && request.stage === 'decide',
  )

  const permissions = { canApprove, canEnter }
  const acts = sheetActs(request, { canApprove })
  const meta = sheetMeta(request)
  const amount = sheetAmount(request, currency, references)
  const fee = sheetFee(request, references)
  const how = howToPay(request, references)
  const market = marketBlockView(request, currency, references)
  const timeline = sheetTimeline(request)
  const payee = queuePayee(request)
  // The SAME identifying line as the queue row (review of #564, UX 4): what the
  // author wrote — the note's first line — else the purpose. The purpose is then a
  // fact of its own, and «Комментарий» carries on from the heading: nothing the author
  // wrote is dropped, and nothing is printed twice.
  const heading = queueRowTitle(request)
  const purpose = requestPurposeLabel(request)
  const words = request.note?.trim() ?? ''
  const note = words.startsWith(heading.title) ? words.slice(heading.title.length).trim() : words
  const noReceipt = lacksReceipt(request)
  const mayAttach = mayAttachDocument(request, permissions)

  const money = (value: { amount: string; currency: string }) =>
    formatOriginalMoney(
      value.amount,
      value.currency,
      currencyPrecision(references.currencies, value.currency),
    )
  // While a payment form is open its own «Чек или скриншот оплаты» is the one
  // upload control (review of #564, UX 2): two pickers at once leave the
  // owner guessing which one counts.
  const paymentFormOpen = form === 'mark-paid' || form === 'mark-reimbursed'

  const start = (act: SheetAct) => {
    const next = sheetFormOf(act)
    if (next !== null) {
      setApproving(act === 'approve-and-pay')
      setForm(next)
      return
    }
    if (act === 'edit') onEdit()
    else if (act === 'approve' || act === 'submit' || act === 'cancel') onAct(act)
  }

  const facts = (
    <>
      {request.refusalReason ? (
        <div className="rounded-md bg-bad-bg px-3 py-2.5">
          <p className="text-12 text-neg">Причина отказа</p>
          <p className="text-14 break-words whitespace-pre-wrap text-ink-1">
            {request.refusalReason}
          </p>
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:gap-x-6">
        <Fact label="От кого">{request.createdByName ?? '—'}</Fact>
        <Fact label="Кому платим">
          {payee.name}
          {payee.paidSelf ? (
            <span className="block text-12 text-ink-3">заплатил(а) сам(а)</span>
          ) : null}
        </Fact>
        <Fact label="Проект">
          {request.project.name}
          {request.product === null ? '' : ` · ${request.product.name}`}
        </Fact>
        {heading.title === purpose || purpose === '—' ? null : (
          <Fact label="Назначение">{purpose}</Fact>
        )}
        {request.sourceRef === null ? null : (
          <Fact label="Источник">
            <RequestSourceLink request={request} />
          </Fact>
        )}
        {note === '' ? null : (
          <Fact label="Комментарий" wide>
            {note}
          </Fact>
        )}
      </dl>

      {how === null ? null : (
        <Section title="Как оплатить">
          {how.kind === 'reimburse' ? (
            <Note>
              <p>
                {how.member} заплатил(а)
                {how.paidOn === null ? '' : ` ${formatDate(how.paidOn)}`} из своих денег.{' '}
                {how.refund.kind === 'fixed'
                  ? `${how.booked ? 'Долг записан, вернуть' : 'Вернуть'}: ${money(how.refund.due)}.`
                  : how.refund.same === null
                    ? 'Вернуть: сумму, фактически списанную с карты, — в валюте счёта возврата.'
                    : `Вернуть: ${money(how.refund.same)} со счёта в ${how.refund.same.currency}; со счёта в другой валюте — сумму, фактически списанную с карты.`}
              </p>
              {how.refund.original === null ||
              (how.refund.kind === 'by-account' && how.refund.same !== null) ? null : (
                <p className="text-12 text-ink-3">заявлено {money(how.refund.original)}</p>
              )}
            </Note>
          ) : how.kind === 'paid' ? (
            <Note>
              <p>
                Уже оплачено{how.paidOn === null ? '' : ` ${formatDate(how.paidOn)}`} — осталось
                отметить оплату.
              </p>
            </Note>
          ) : how.kind === 'details' ? (
            <Note>
              <p>
                {how.source === 'note'
                  ? 'Реквизиты есть в комментарии к заявке.'
                  : 'Реквизиты — в приложенном документе.'}
              </p>
            </Note>
          ) : (
            // A quiet inline note, not an error box louder than the acts
            // (pre-acceptance UX pass, item 5). The ask goes where the
            // request was filed — its thread — when there is one.
            <p role="status" className="text-13 text-ink-3">
              <span className="text-ink-1">Реквизитов или ссылки на оплату нет</span>
              {' · '}
              {request.sourceUrl === null ? (
                <span>Запросить у автора — {request.createdByName ?? 'подавшего заявку'}</span>
              ) : (
                <>
                  <Button asChild variant="link" className="h-auto p-0 align-baseline text-13">
                    <a href={request.sourceUrl} target="_blank" rel="noopener noreferrer">
                      Запросить у автора
                    </a>
                  </Button>
                  {request.createdByName ? ` — ${request.createdByName}` : null}
                </>
              )}
            </p>
          )}
        </Section>
      )}

      {market === null ? null : (
        <Section title="Курс против рынка">
          {market.kind === 'note' ? (
            <MarketNote text={market.text} />
          ) : (
            <>
              <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-3">
                {market.lines.map((line) => (
                  <div key={line.label} className="min-w-0">
                    <dt className="text-12 text-ink-3">{line.label}</dt>
                    <dd>
                      <Amount
                        text={line.value}
                        size="m"
                        tone={
                          line.label !== 'Переплата'
                            ? undefined
                            : line.value.startsWith('+')
                              ? 'neg'
                              : line.value.startsWith('−')
                                ? 'pos'
                                : undefined
                        }
                      />
                      {line.note === '' ? null : (
                        <span className="block text-12 text-pretty text-ink-3">
                          <Parts text={line.note} />
                        </span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              {market.pending === null ? null : (
                <p className="text-12 text-ink-3">{market.pending}</p>
              )}
            </>
          )}
        </Section>
      )}

      <Section title="Файлы">
        {request.documents.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {request.documents.map((document) => (
              <li key={document.id} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-4">
                  <p className="min-w-0 text-13 text-ink-1">
                    <span className="break-all">{document.filename}</span>
                    <span className="text-ink-3">
                      {` · ${DOCUMENT_KIND_LABELS[document.kind] ?? 'Документ'}`}
                    </span>
                  </p>
                  <Button asChild variant="link" size="sm" className="h-auto shrink-0 p-0 text-13">
                    <a
                      href={documentHref(document.id, false)}
                      aria-label={`Скачать ${document.filename}`}
                    >
                      Скачать
                    </a>
                  </Button>
                </div>
                {isInlineReadable(document.mime) ? (
                  <object
                    data={documentHref(document.id, true)}
                    type={document.mime}
                    title={document.filename}
                    className="h-72 w-full rounded-md border border-line bg-sunken"
                  >
                    <p className="p-3 text-13 text-ink-3">
                      Просмотр в этом браузере недоступен — скачайте файл.
                    </p>
                  </object>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-13 text-ink-3">
            {request.hasDocument
              ? 'Документ виден подавшему заявку и финансовой роли.'
              : emptyDocumentNote(request, canEnter, canApprove)}
          </p>
        )}
        {mayAttach && !paymentFormOpen ? (
          <AttachDocumentForm
            key={request.documents.length}
            pending={uploading}
            failure={uploadFailure}
            attached={request.documents.length}
            emphasis={noReceipt}
            onAttach={onAttach}
          />
        ) : null}
      </Section>

      <Section title="Ход заявки">
        <ol className="grid gap-x-4 gap-y-2 text-12 sm:grid-cols-3">
          {timeline.map((step) => (
            <li key={step.label} className="flex min-w-0 gap-2">
              <span
                aria-hidden
                className={cn(
                  'mt-[5px] size-2 shrink-0 rounded-full border',
                  step.done ? 'border-ink-2 bg-ink-2' : 'border-line-strong',
                )}
              />
              <span className="min-w-0 text-pretty text-ink-3">
                <span className={cn('block', step.done && 'text-ink-1')}>{step.label}</span>
                <Parts text={step.detail} />
                <span className="sr-only">{step.done ? ' (сделано)' : ' (впереди)'}</span>
              </span>
            </li>
          ))}
        </ol>
      </Section>

      {request.status === 'posted' && request.operation ? (
        <Section
          title={`Проводка №${request.operation.id} · ${formatDate(request.operation.occurredOn)}`}
        >
          <ul className="flex flex-col text-12 text-ink-3">
            {request.operation.postings.map((posting, index) => (
              <li
                key={index}
                className="flex items-baseline justify-between gap-4 border-b border-line py-1.5 first:pt-0 last:border-0"
              >
                <span className="min-w-0 break-words">{posting.accountName}</span>
                <span className="whitespace-nowrap text-ink-2 tabular-nums">{money(posting)}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  )

  return (
    <>
      <FinanceSheetHead
        lead={
          <>
            <span>{meta.number}</span>
            <span className="sr-only"> · </span>
            <span
              className={cn(
                'rounded-full px-2 text-12 leading-5 font-medium whitespace-nowrap',
                STAGE_TONE[request.stage],
              )}
            >
              {meta.stage}
            </span>
            {noReceipt ? <KpiChip tone="warn">без чека</KpiChip> : null}
            {request.purpose === null && request.proposal ? (
              <KpiChip tone="bad">назначение ждёт админа</KpiChip>
            ) : null}
          </>
        }
        title={heading.title}
      >
        <div className="mt-2">
          <Amount text={amount.main} size="xl" />
          {amount.note === null && fee === null ? null : (
            <p className="text-12 text-pretty text-ink-3">
              {[amount.note, fee].filter((part) => part !== null).join(' · ')}
            </p>
          )}
        </div>
      </FinanceSheetHead>

      {form === 'mark-paid' ? (
        <MarkPaidSection
          request={request}
          references={references}
          today={today}
          approving={approving}
          pending={pending}
          failure={actFailure}
          onConfirm={(payload, receipt) => onAct('mark-paid', payload, receipt)}
          onCancel={() => setForm(null)}
        >
          {facts}
        </MarkPaidSection>
      ) : form === 'mark-reimbursed' ? (
        <ReimburseSection
          request={request}
          references={references}
          today={today}
          pending={pending}
          failure={actFailure}
          onConfirm={(payload, receipt) => onAct('mark-reimbursed', payload, receipt)}
          onCancel={() => setForm(null)}
        >
          {facts}
        </ReimburseSection>
      ) : form === 'refuse' || form === 'revoke' ? (
        <ReasonSection
          revoke={form === 'revoke'}
          pending={pending}
          failure={actFailure}
          onConfirm={(reason) => onAct('refuse', { reason })}
          onCancel={() => setForm(null)}
        >
          {facts}
        </ReasonSection>
      ) : (
        <>
          <FinanceSheetBody className="flex flex-col gap-5">
            <ActFailure message={actFailure} />
            {facts}
          </FinanceSheetBody>
          {acts.length === 0 ? null : (
            <FinanceSheetFoot>
              {footGroups(acts).map((group, index, groups) => (
                <div
                  key={index}
                  className={cn(
                    'flex gap-2 *:flex-1 sm:*:flex-none',
                    index === 0 && 'flex-wrap',
                    index < groups.length - 1 && 'sm:mr-auto',
                  )}
                >
                  {group.map((button) => (
                    <Button
                      key={button.act}
                      variant={button.variant}
                      disabled={pending}
                      onClick={() => start(button.act)}
                    >
                      {button.label}
                    </Button>
                  ))}
                </div>
              ))}
            </FinanceSheetFoot>
          )}
        </>
      )}
    </>
  )
}

/** What moves the request on stands at the right, its primary act last; the ways out of it at the left. */
function footGroups(acts: readonly SheetActButton[]): SheetActButton[][] {
  const onward = (button: SheetActButton) =>
    button.variant === 'default' || button.act === 'approve-and-pay'
  return [acts.filter((button) => !onward(button)), acts.filter(onward).reverse()].filter(
    (group) => group.length > 0,
  )
}
