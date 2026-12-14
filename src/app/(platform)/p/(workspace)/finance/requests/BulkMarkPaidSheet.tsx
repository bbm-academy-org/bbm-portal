'use client'

import React from 'react'
import { useForm } from 'react-hook-form'

import { Alert, AlertDescription } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel } from '@/ui/form'
import { Input } from '@/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Amount } from '@/ui/amount'
import { FinanceSheet, FinanceSheetBody, FinanceSheetFoot, FinanceSheetHead } from '../FinanceSheet'
import { formatDate, ownerFacingText } from './constants'
import { useDisplayCurrency } from './display-currency-store'
import type {
  DisplayCurrencyCode,
  RequestBoardItem,
  RequestBoardReferences,
} from './request-board-contract'
import {
  formatDisplayMoney,
  missingRateNote,
  QUEUE_GROUPS,
  queuePayee,
  queueRowTitle,
  requestCountLabel,
  sumInDisplay,
} from './request-queue-model'
import {
  bulkConfirmLabel,
  bulkPlannedRows,
  bulkTitle,
  toBulkBody,
  type BulkBody,
  type BulkGroup,
  type BulkPreview,
} from './request-sheet-model'
import { useSheetOverlayMark } from './sheet-overlay'

type BulkValue = { accountId: string; occurredOn: string }

type PreviewState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; preview: BulkPreview }
  | { kind: 'failed'; message: string }

/**
 * «Отметить все N как оплаченные…» («…как возвращённые…» on «Вернуть
 * сотруднику») — the bulk retroactive act's confirmation (spec 339
 * EARS-547/548, #551).
 *
 * THE SCREEN'S ONE OVERLAY SHAPE. The issue says «dialog»; this screen runs
 * every act through a `Sheet` (`docs/design/ui-whitelist.md` → «One overlay
 * shape per screen»), so the confirmation is a sheet too — the same footer
 * grammar as the details sheet's acts.
 *
 * NOTHING POSTS UNTIL THE EXPLICIT CONFIRM. Choosing the account (and,
 * optionally, one date) asks the server for the PLAN — `preview: true` writes
 * nothing — and the sheet shows it: what will post, at which date, oldest
 * first, and every row left out with the posting gate's own reason. The
 * confirm sends the same explicit rows with the tokens the list showed; a row
 * changed since fails the whole batch (EARS-548), and the refusal is shown
 * here verbatim. Cancelling posts nothing.
 */
export function BulkMarkPaidSheet({
  group,
  rows,
  references,
  pending,
  failure,
  onPreview,
  onConfirm,
  onClose,
}: {
  group: BulkGroup
  rows: RequestBoardItem[]
  references: RequestBoardReferences
  pending: boolean
  failure?: string
  onPreview: (body: BulkBody) => Promise<BulkPreview>
  onConfirm: (body: BulkBody) => void
  onClose: () => void
}) {
  useSheetOverlayMark()
  const currency = useDisplayCurrency()
  const form = useForm<BulkValue>({ defaultValues: { accountId: '', occurredOn: '' } })
  const [state, setState] = React.useState<PreviewState>({ kind: 'idle' })
  const asked = React.useRef(0)

  const preview = (value: BulkValue) => {
    if (value.accountId === '') return
    const ticket = ++asked.current
    setState({ kind: 'loading' })
    onPreview(
      toBulkBody(
        group,
        rows,
        { accountId: Number(value.accountId), occurredOn: value.occurredOn },
        true,
      ),
    )
      .then((answer) => {
        if (ticket === asked.current) setState({ kind: 'ready', preview: answer })
      })
      .catch((cause: unknown) => {
        if (ticket !== asked.current) return
        setState({
          kind: 'failed',
          message: cause instanceof Error ? cause.message : 'Не удалось получить план отметки.',
        })
      })
  }

  const planned = state.kind === 'ready' ? bulkPlannedRows(state.preview, rows) : []
  const excluded = state.kind === 'ready' ? state.preview.excluded : []
  const sum = sumInDisplay(
    planned.map((row) => row.request),
    currency,
  )
  const missing = missingRateNote(sum.missing)
  const byId = new Map(rows.map((row) => [row.id, row]))

  return (
    <FinanceSheet open onOpenChange={(open) => (open ? undefined : onClose())} width="details">
      <FinanceSheetHead
        title={bulkTitle(rows.length, group)}
        description={`«${QUEUE_GROUPS[group].title}»: одним актом, с одного счёта, без чеков — чеки прикладываются потом к каждой заявке.`}
      />
      <FinanceSheetBody className="flex flex-col gap-5">
        {failure === undefined ? null : (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        )}
        <Form {...form}>
          <div className="grid items-start gap-x-4 gap-y-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="accountId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Счёт пакета</FormLabel>
                  <Select
                    value={field.value === '' ? undefined : field.value}
                    disabled={pending}
                    onValueChange={(next) => {
                      field.onChange(next)
                      preview({ ...form.getValues(), accountId: next })
                    }}
                  >
                    <FormControl>
                      <SelectTrigger className="w-full min-w-0">
                        <SelectValue placeholder="Выберите счёт" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {references.accounts.map((account) => (
                        <SelectItem key={account.id} value={String(account.id)}>
                          {account.name} · {account.currency}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription className="text-12 text-pretty text-ink-3">
                    Заявки в другой валюте пакет не отметит — им нужна своя списанная сумма.
                  </FormDescription>
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="occurredOn"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Одна дата для всех (необязательно)</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="date"
                      disabled={pending}
                      onChange={(event) => {
                        field.onChange(event)
                        preview({ ...form.getValues(), occurredOn: event.target.value })
                      }}
                    />
                  </FormControl>
                  <FormDescription className="text-12 text-pretty text-ink-3">
                    Пусто — у каждой заявки своя: дата траты, иначе дата подачи.
                  </FormDescription>
                </FormItem>
              )}
            />
          </div>
        </Form>

        {state.kind === 'failed' ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}
        {state.kind === 'ready' ? (
          <>
            <section aria-label="Будет отмечено" className="flex flex-col">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-md bg-raised px-3 py-2.5">
                <h3 className="text-13 font-semibold text-ink-1">
                  Будет отмечено: {requestCountLabel(planned.length)}
                </h3>
                {planned.length === 0 ? null : (
                  <span className="text-right">
                    <Amount
                      text={sum.amount === null ? '—' : formatDisplayMoney(sum.amount, currency)}
                      size="xl"
                    />
                    {missing === null ? null : (
                      <span className="block text-12 text-ink-3">{missing}</span>
                    )}
                  </span>
                )}
              </div>
              {planned.length === 0 ? (
                <p className="pt-3 text-13 text-ink-3">Нечего отметить этим счётом.</p>
              ) : (
                <BatchRows
                  currency={currency}
                  rows={planned.map(({ request, occurredOn }) => ({
                    request,
                    detail: `${formatDate(occurredOn)} · ${queuePayee(request).name}`,
                  }))}
                />
              )}
            </section>
            {excluded.length === 0 ? null : (
              <section aria-label="Не войдут в пакет" className="flex flex-col">
                <h3 className="px-3 text-13 font-semibold text-ink-1">
                  Не войдут: {requestCountLabel(excluded.length)}
                </h3>
                <ul className="divide-y divide-line">
                  {excluded.map((row) => (
                    <li key={row.id} className="px-3 py-2">
                      <span className="block text-13 break-words text-ink-2">
                        №{row.id}
                        {byId.has(row.id) ? ` · ${queueRowTitle(byId.get(row.id)!).title}` : ''}
                      </span>
                      <span className="block text-12 text-pretty text-ink-3">
                        {ownerFacingText(row.reason)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          // Until the account is named there is no plan and no total to promise; what
          // was selected is already known, and the reader checks it here.
          <section aria-label="Выбранные заявки" className="flex flex-col">
            {state.kind === 'failed' ? null : (
              <p role="status" className="rounded-md bg-raised px-3 py-2.5 text-13 text-ink-2">
                {state.kind === 'loading'
                  ? 'Проверяем заявки…'
                  : 'Выберите счёт — покажем, что отметится и что останется.'}
              </p>
            )}
            <BatchRows
              currency={currency}
              rows={rows.map((request) => ({ request, detail: queuePayee(request).name }))}
            />
          </section>
        )}
      </FinanceSheetBody>

      <FinanceSheetFoot>
        <Button variant="outline" disabled={pending} onClick={onClose}>
          Отмена
        </Button>
        <Button
          disabled={pending || state.kind !== 'ready' || planned.length === 0}
          onClick={() => {
            const value = form.getValues()
            onConfirm(
              toBulkBody(
                group,
                rows,
                { accountId: Number(value.accountId), occurredOn: value.occurredOn },
                false,
              ),
            )
          }}
        >
          {pending
            ? 'Отмечаем…'
            : bulkConfirmLabel(state.kind === 'ready' ? planned.length : rows.length, group)}
        </Button>
      </FinanceSheetFoot>
    </FinanceSheet>
  )
}

/**
 * The batch as a list whose sums stand on one right edge. A row WRAPS rather than
 * truncates (review of #564, UX 3): on a phone «№16 · [see…» identifies nothing.
 */
function BatchRows({
  rows,
  currency,
}: {
  rows: { request: RequestBoardItem; detail: string }[]
  currency: DisplayCurrencyCode
}) {
  return (
    <ol className="divide-y divide-line">
      {rows.map(({ request, detail }) => {
        const shown = request.display[currency]
        return (
          <li key={request.id} className="flex items-baseline justify-between gap-4 px-3 py-2">
            <span className="min-w-0 break-words">
              <span className="block text-13 text-ink-1">
                №{request.id} · {queueRowTitle(request).title}
              </span>
              <span className="block text-12 text-ink-3 tabular-nums">{detail}</span>
            </span>
            {shown.kind === 'converted' ? (
              <Amount
                text={formatDisplayMoney(BigInt(shown.amount), currency)}
                size="s"
                className="font-medium"
              />
            ) : (
              <span className="text-12 whitespace-nowrap text-ink-3">нет курса</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
