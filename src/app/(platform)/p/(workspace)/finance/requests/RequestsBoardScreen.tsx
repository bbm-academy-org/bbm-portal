'use client'

import { useCustom, useCustomMutation, useInvalidate, type HttpError } from '@refinedev/core'
import React from 'react'
import { toast } from 'sonner'

import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { cn } from '@/ui/utils'

import { PageBody, PageHead } from '../PageHead'
import { SegmentedTabs } from '../SegmentedTabs'
import {
  DOCUMENTS_ENDPOINT,
  errorMessage,
  LIABILITIES_RESOURCE,
  REQUESTS_ENDPOINT,
  REQUESTS_RESOURCE,
} from './constants'
import { LiabilityPanel } from './LiabilityPanel'
import { RequestCard } from './RequestCard'
import { BulkMarkPaidSheet } from './BulkMarkPaidSheet'
import {
  RequestDetailsSheet,
  type ActReceipt,
  type RequestAct,
  type RequestActPayload,
  type SheetOpening,
} from './RequestDetailsSheet'
import { RequestFormSheet } from './RequestFormSheet'
import type { RequestBoardItem, RequestsSnapshot } from './request-board-contract'
import {
  BOARD_READ_QUERY_OPTIONS,
  canDragRequest,
  currencyPrecision,
  filedRequestNotification,
  groupRequestsByStatus,
  planRequestDrop,
  REQUEST_BOARD_COLUMNS,
  type FinanceRequestBoardStatus,
} from './request-board-model'
import { toRequestBody, type RequestFormValue } from './request-form-model'
import type { QueueAct } from './request-queue-model'
import {
  bulkResultMessage,
  linkedRequestId,
  linkedRequestNotice,
  receiptAfterActFailed,
  type BulkBody,
  type BulkGroup,
  type BulkPreview,
  type ReceiptAct,
} from './request-sheet-model'
import { DisplayCurrencySwitch, RequestsQueue } from './RequestsQueue'
import { RequestsSkeleton } from './RequestsSkeleton'
import {
  canToggleRequestsView,
  REQUESTS_VIEW_STORAGE_KEY,
  requestsLoadingView,
  resolveRequestsView,
} from './request-table-model'

type PageView = 'table' | 'board' | 'liabilities'

/** What this view shows, under the title — the board's sentence is not told to a reader of the queue. */
const VIEW_SUB: Record<PageView, string> = {
  table: 'что ждёт решения, что пора оплатить и кому вернуть деньги',
  board: 'от подачи до проводки; перенос карточки открывает акт и сам статус не меняет',
  liabilities: 'непогашенные траты участников со своих средств',
}

type SnapshotRecord = RequestsSnapshot & { id?: never }

/**
 * THE CHOSEN VIEW AS AN EXTERNAL STORE (decision 35).
 *
 * `localStorage` is exactly that — state that lives outside React, is absent on
 * the server, and can be changed by another tab. `useSyncExternalStore` is the
 * shape React has for it: no copy in component state, no effect to keep the
 * copy in step, and a declared server snapshot instead of a hydration guess.
 * The write notifies this tab (a `storage` event fires only in the OTHERS).
 */
const storedViewListeners = new Set<() => void>()

function readStoredView(): string | null {
  try {
    return window.localStorage.getItem(REQUESTS_VIEW_STORAGE_KEY)
  } catch {
    // A browser that refuses storage (private mode, blocked site data) gets the
    // default view, not a broken screen.
    return null
  }
}

/** The server has no browser storage, and says so rather than guessing. */
function serverStoredView(): string | null {
  return null
}

function writeStoredView(next: string): void {
  try {
    window.localStorage.setItem(REQUESTS_VIEW_STORAGE_KEY, next)
  } catch {
    // The choice still holds for this visit; only its memory is refused — and
    // the listeners below still fire, so the screen switches either way.
  }
  for (const listener of storedViewListeners) listener()
}

function subscribeStoredView(listener: () => void): () => void {
  storedViewListeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    storedViewListeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/**
 * THE DEEP LINK `?request=<id>` (lead addition on #551 — the «Курс против рынка»
 * report links a payment to its request). The address is read as an external
 * store: it lives outside React and is absent on the server. Closing the sheet
 * drops the parameter, so a reload does not reopen what the reader closed.
 */
const linkListeners = new Set<() => void>()

function readSearch(): string {
  return window.location.search
}

function serverSearch(): string {
  return ''
}

function subscribeSearch(listener: () => void): () => void {
  linkListeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    linkListeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

function dropRequestLink(): void {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('request')) return
  url.searchParams.delete('request')
  window.history.replaceState(window.history.state, '', url)
  for (const listener of linkListeners) listener()
}

const ACT_DONE: Record<RequestAct, string> = {
  approve: 'Заявка одобрена.',
  confirm: 'Операция проведена.',
  refuse: 'Заявка отклонена.',
  submit: 'Заявка подана.',
  cancel: 'Заявка отменена.',
  'mark-paid': 'Оплата отмечена.',
  'mark-reimbursed': 'Возврат отмечен.',
}

const ACT_FAILED: Record<RequestAct, string> = {
  approve: 'Не удалось одобрить заявку.',
  confirm: 'Не удалось провести операцию.',
  refuse: 'Не удалось отклонить заявку.',
  submit: 'Не удалось подать заявку.',
  cancel: 'Не удалось отменить заявку.',
  'mark-paid': 'Оплата не отмечена.',
  'mark-reimbursed': 'Возврат не отмечен.',
}

/** The form a refused act was sent from — reopened when the re-read remounts the sheet. */
function openingOfAct(act: RequestAct): SheetOpening {
  if (act === 'mark-paid' || act === 'mark-reimbursed') return 'pay'
  return act === 'refuse' ? 'refuse' : null
}

/** What a board drop opens in the sheet — the drag initiates, it never decides. */
function openingOfDrop(act: 'approve' | 'confirm' | 'refuse'): SheetOpening {
  if (act === 'refuse') return 'refuse'
  return act === 'confirm' ? 'pay' : null
}

/**
 * `/p/finance/requests` — the approver board of spec 339 §C, layout D.
 *
 * COMPOSITION (#726, in the language of `design-source/finance/visual-language/`).
 * The page head carries what governs the whole page: ONE view switch (queue, board,
 * «Обязательства» EARS-527), the display currency and the one primary action. Below
 * it the chosen view has the full width. On the board the two live columns are
 * the work and the two terminal ones are quiet archives.
 *
 * DRAG INITIATES, NEVER DECIDES. `planRequestDrop` turns a drop into the ACT it
 * would open; the act itself happens in the details sheet, where the money, the
 * marking and the document are readable. An illegal drop moves nothing and says
 * so; a terminal card is not draggable in the first place. The server refuses
 * the same transitions regardless (EARS-524) — this is the affordance, not the
 * boundary.
 *
 * ONE READ, ONE MOMENT. The board, its reference tables, the reader's
 * permissions and the liability view arrive as ONE snapshot, so every part of
 * the screen shows the same instant of the ledger; each act re-reads it whole.
 */
export function RequestsBoardScreen() {
  const { query } = useCustom<SnapshotRecord, HttpError>({
    url: REQUESTS_ENDPOINT,
    method: 'get',
    // A READ THAT FAILS IS REPORTED, NOT RETRIED IN SILENCE (#473 item 2).
    // Why these numbers and not react-query's default backoff:
    // `BOARD_READ_QUERY_OPTIONS` in `request-board-model.ts`.
    queryOptions: BOARD_READ_QUERY_OPTIONS,
  })
  const { mutate, mutation } = useCustomMutation<
    Record<string, never>,
    HttpError,
    Record<string, unknown>
  >()
  /**
   * The register is a RESOURCE since #388: the table's rows arrive through
   * `useTable`, which caches per page, per order and per scope. Re-reading the
   * chrome's snapshot therefore no longer refreshes the rows — the act has to
   * say that the list is stale, and Refine's own invalidation is how.
   */
  const invalidate = useInvalidate()
  const refreshRegister = React.useCallback(
    () =>
      // BOTH registers, because an act moves both: the request leaves the queue
      // and the debt it created is settled. «Обязательства» has its own list
      // cache, and its rows are refreshed today only because Radix `Tabs`
      // unmounts inactive content — an accident of the container, not a refresh
      // this screen ever stated (#388 round 7).
      Promise.all(
        [REQUESTS_RESOURCE, LIABILITIES_RESOURCE].map((resource) =>
          invalidate({ resource, invalidates: ['list'] }),
        ),
      ),
    [invalidate],
  )

  const [showLiabilities, setShowLiabilities] = React.useState(false)
  // What opened the details sheet, across its re-keys and the edit form that replaces it.
  const opener = React.useRef<HTMLElement | null>(null)
  const [selectedId, setSelectedId] = React.useState<number | null>(null)
  const [opening, setOpening] = React.useState<SheetOpening>(null)
  const [actFailure, setActFailure] = React.useState<string | undefined>(undefined)
  /**
   * THE FORM A REFUSED ACT CAME FROM (review of #564, S1). The sheet is keyed
   * on the list row's snapshot token, so the re-read after a stale refusal
   * REMOUNTS it on the request as it now is; this tells the remount to open
   * the same form again — with fresh defaults and the fresh token — with the
   * refusal shown in it. A refusal that changed nothing keeps the key, so the
   * open form and what the owner typed stay as they are.
   */
  const [refusedForm, setRefusedForm] = React.useState<SheetOpening>(null)
  const [bulk, setBulk] = React.useState<{ group: BulkGroup; rows: RequestBoardItem[] } | null>(
    null,
  )
  const [bulkFailure, setBulkFailure] = React.useState<string | undefined>(undefined)
  const [formFor, setFormFor] = React.useState<'new' | number | null>(null)
  const [formFailure, setFormFailure] = React.useState<string | undefined>(undefined)
  const [uploading, setUploading] = React.useState(false)
  const [uploadFailure, setUploadFailure] = React.useState<string | undefined>(undefined)
  /**
   * WHICH COLUMN THE POINTER IS OVER, and nothing more. A native HTML5 drag
   * paints a ghost of the card and gives the TARGET no treatment at all, so a
   * drag that works is indistinguishable from one that does not — the owner
   * read exactly that as «drag does not work» (#388). This is feedback, never
   * a decision: the drop still only opens the act `planRequestDrop` names.
   */
  const [dragOver, setDragOver] = React.useState<FinanceRequestBoardStatus | null>(null)
  /**
   * WHICH VIEW THIS BROWSER LAST CHOSE (decision 35) — the raw stored string,
   * subscribed to rather than copied into state. The server has no
   * `localStorage`, so the server snapshot is `null` and the first painted
   * frame is the default table, which is what every reader without a stored
   * choice gets anyway; React then re-renders with the stored value after
   * hydration. Copying it in with `useState` + `useEffect` says the same thing
   * with a render nobody needs and a second source of truth to keep in step.
   */
  const storedView = React.useSyncExternalStore(
    subscribeStoredView,
    readStoredView,
    serverStoredView,
  )

  /**
   * READ THE QUERY, NOT `result`. `useCustom`'s `result.data` is
   * `queryResponse.data?.data || EMPTY_OBJECT` (@refinedev/core@5.0.12) — a
   * frozen, TRUTHY `{}` while the snapshot is loading and after it fails, so a
   * `?? null` on it can never be null and would make the skeleton and both
   * Alerts below dead code. `query.data` is the provider's own
   * `{ data: snapshot }` and stays `undefined` until the read actually
   * succeeds.
   */
  const search = React.useSyncExternalStore(subscribeSearch, readSearch, serverSearch)
  const linked = linkedRequestId(search)
  const snapshot = (query.data?.data ?? null) as RequestsSnapshot | null
  const refetch = query.refetch

  const closeSheets = React.useCallback(() => {
    setSelectedId(null)
    setOpening(null)
    setRefusedForm(null)
    setFormFor(null)
    setUploadFailure(undefined)
    setActFailure(undefined)
    setBulk(null)
    setBulkFailure(undefined)
  }, [])

  /**
   * Attaching the confirming document (EARS-506/511) — a multipart POST to the
   * document endpoint, through the SAME provider and therefore the same
   * notification channel as every act.
   *
   * POST-SUBMIT IS THE DECISION HERE: unlike an act, a successful upload does
   * NOT close the sheet. The board re-reads itself, the document appears in
   * the pane above the picker and a posted request loses its «без чека»
   * (EARS-545/546) on the screen the reader is looking at. It is also the
   * second step of a payment form that carried a receipt: the act posts, then
   * the receipt is attached to the posted request.
   */
  const attachDocument = React.useCallback(
    (request: RequestBoardItem, file: File, kind: string, after?: ReceiptAct) => {
      setUploadFailure(undefined)
      setUploading(true)
      const body = new FormData()
      body.append('file', file)
      body.append('kind', kind)
      body.append('intakeItemId', String(request.id))
      mutate(
        {
          url: DOCUMENTS_ENDPOINT,
          method: 'post',
          values: body as unknown as Record<string, unknown>,
          successNotification: {
            type: 'success',
            message: 'Документ приложен.',
            description: `Заявка №${request.id}`,
          },
          errorNotification: (error: unknown) =>
            after === undefined
              ? {
                  type: 'error' as const,
                  message: 'Не удалось приложить документ.',
                  description: errorMessage(error, `Заявка №${request.id}`),
                }
              : {
                  type: 'error' as const,
                  ...receiptAfterActFailed(after, request.id, errorMessage(error, '')),
                },
        },
        {
          onSuccess: () => {
            setUploading(false)
            void refetch()
            void refreshRegister()
          },
          onError: (error: unknown) => {
            setUploading(false)
            // After an act the sheet is already closed: the toast says it
            // all, and nothing is left to surface in the NEXT sheet opened.
            if (after !== undefined) return
            setUploadFailure(errorMessage(error, 'Не удалось приложить документ.'))
          },
        },
      )
    },
    [mutate, refetch, refreshRegister],
  )

  /**
   * An act from the sheet. Its refusal is kept where the reader is still
   * looking — the form that sent it — as well as in the toast (EARS-543/548
   * want the server's own words), and the board re-reads itself so a stale
   * snapshot is replaced by the request as it now is.
   *
   * A RECEIPT FOLLOWS THE ACT. The payment forms' optional receipt is uploaded
   * once the act has posted, linked to the now-posted request (EARS-545): a
   * refused act leaves no orphan file, and the act's token is the one the
   * owner saw.
   */
  const runAct = React.useCallback(
    (
      request: RequestBoardItem,
      act: RequestAct,
      payload?: RequestActPayload,
      receipt?: ActReceipt,
    ) => {
      setActFailure(undefined)
      setRefusedForm(null)
      mutate(
        {
          url: `${REQUESTS_ENDPOINT}/${request.id}/actions`,
          method: 'post',
          values: { act, ...(payload ?? {}) },
          successNotification: {
            type: 'success',
            message:
              act === 'mark-paid' && request.status === 'submitted'
                ? 'Заявка одобрена, оплата отмечена.'
                : ACT_DONE[act],
            description: `Заявка №${request.id}`,
          },
          errorNotification: (error: unknown) => ({
            type: 'error' as const,
            message: ACT_FAILED[act],
            description: errorMessage(error, `Заявка №${request.id}`),
          }),
        },
        {
          onSuccess: () => {
            closeSheets()
            dropRequestLink()
            if (receipt !== undefined && (act === 'mark-paid' || act === 'mark-reimbursed')) {
              attachDocument(request, receipt.file, receipt.kind, act)
            }
            void refetch()
            void refreshRegister()
          },
          onError: (error: unknown) => {
            setActFailure(errorMessage(error, ACT_FAILED[act]))
            setRefusedForm(openingOfAct(act))
            void refetch()
          },
        },
      )
    },
    [attachDocument, closeSheets, mutate, refetch, refreshRegister],
  )

  /** The bulk act's PLAN — `preview: true` writes nothing, so it raises no toast. */
  const previewBulk = React.useCallback(
    (body: BulkBody) =>
      new Promise<BulkPreview>((resolve, reject) => {
        mutate(
          {
            url: `${REQUESTS_ENDPOINT}/bulk-mark-paid`,
            method: 'post',
            values: body as unknown as Record<string, unknown>,
            successNotification: false,
            errorNotification: false,
          },
          {
            onSuccess: (response) => resolve((response as unknown as { data: BulkPreview }).data),
            onError: (error: unknown) =>
              reject(new Error(errorMessage(error, 'Не удалось получить план отметки.'))),
          },
        )
      }),
    [mutate],
  )

  /** The confirmed batch (EARS-547): all or nothing; the toast counts what posted and what did not. */
  const confirmBulk = React.useCallback(
    (body: BulkBody) => {
      setBulkFailure(undefined)
      mutate(
        {
          url: `${REQUESTS_ENDPOINT}/bulk-mark-paid`,
          method: 'post',
          values: body as unknown as Record<string, unknown>,
          successNotification: (response: unknown) => ({
            type: 'success' as const,
            message: bulkResultMessage(
              (response as { data: { posted: unknown[]; excluded: unknown[] } }).data,
              body.group,
            ),
            description: 'Пакетная отметка оплаты',
          }),
          errorNotification: (error: unknown) => ({
            type: 'error' as const,
            message: 'Пакет не отмечен.',
            description: errorMessage(error, 'Ничего не проведено.'),
          }),
        },
        {
          onSuccess: () => {
            closeSheets()
            dropRequestLink()
            void refetch()
            void refreshRegister()
          },
          onError: (error: unknown) => {
            setBulkFailure(errorMessage(error, 'Пакет не отмечен — ничего не проведено.'))
            void refetch()
          },
        },
      )
    },
    [closeSheets, mutate, refetch, refreshRegister],
  )

  const fileRequest = React.useCallback(
    (value: RequestFormValue) => {
      if (snapshot === null) return
      setFormFailure(undefined)
      // Editing an existing request is the same contract at a different address
      // (EARS-524: an edit in `approved` bounces the item back to `submitted`,
      // which the API decides — the form does not pretend to).
      const editingId = typeof formFor === 'number' ? formFor : null
      mutate(
        {
          url: editingId === null ? REQUESTS_ENDPOINT : `${REQUESTS_ENDPOINT}/${editingId}`,
          method: editingId === null ? 'post' : 'patch',
          values: toRequestBody(value, snapshot.references, {
            canNameCompanyAccount: snapshot.permissions.canEnter || snapshot.permissions.canApprove,
          }) as unknown as Record<string, unknown>,
          successNotification:
            editingId === null
              ? // The status the endpoint really kept, read back (EARS-509/526).
                (data: unknown) => ({ type: 'success' as const, ...filedRequestNotification(data) })
              : {
                  type: 'success',
                  message: 'Заявка сохранена.',
                  description: 'Изменения ушли в машину статусов.',
                },
          errorNotification: (error: unknown) => ({
            type: 'error' as const,
            message:
              editingId === null ? 'Не удалось подать заявку.' : 'Не удалось сохранить заявку.',
            description: errorMessage(error, 'Проверьте поля формы.'),
          }),
        },
        {
          onSuccess: () => {
            closeSheets()
            dropRequestLink()
            void refetch()
            void refreshRegister()
          },
          onError: (error: unknown) =>
            setFormFailure(errorMessage(error, 'Не удалось подать заявку.')),
        },
      )
    },
    [closeSheets, formFor, mutate, refetch, refreshRegister, snapshot],
  )

  if (query.isLoading && snapshot === null) {
    // THE SKELETON PROMISES THE VIEW THAT IS COMING (#388 defect C). The role
    // has not arrived yet, so the stored choice is taken at its word here;
    // `requestsLoadingView` says why that is the honest reading while loading.
    return <RequestsSkeleton view={requestsLoadingView(storedView)} />
  }

  if (snapshot === null) {
    const refused = (query.error as HttpError | null)?.statusCode === 403
    return (
      <section aria-labelledby="requests-heading">
        <PageHead title="Заявки" titleId="requests-heading" />
        <PageBody>
          <Alert variant="destructive" role="alert">
            <AlertTitle>{refused ? 'Заявки недоступны' : 'Доска не открылась'}</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{errorMessage(query.error, 'Не удалось прочитать доску заявок.')}</p>
              {refused ? null : (
                <Button variant="outline" size="sm" onClick={() => void refetch()}>
                  Попробовать снова
                </Button>
              )}
            </AlertDescription>
          </Alert>
        </PageBody>
      </section>
    )
  }

  const { permissions, references, requests, liabilities, fx } = snapshot
  const groups = groupRequestsByStatus(requests)
  const view = resolveRequestsView(storedView, permissions.canApprove)
  // A sheet the reader opened wins; otherwise the one the address names.
  const selected = requests.find((request) => request.id === (selectedId ?? linked)) ?? null
  const linkNotice = selectedId === null ? linkedRequestNotice(linked, requests) : null
  const editing = typeof formFor === 'number' ? requests.find((r) => r.id === formFor) : undefined

  /**
   * The views this reader has. Queue or board is remembered for THIS browser
   * (decision 35) and only the approve role has the choice; the debt register is
   * looked up, not lived in, so it is never the view the page reopens on.
   */
  const viewOptions: { value: PageView; label: string }[] = canToggleRequestsView(
    permissions.canApprove,
  )
    ? [
        { value: 'table', label: 'Очередь' },
        { value: 'board', label: 'Доска' },
        { value: 'liabilities', label: 'Обязательства' },
      ]
    : [
        { value: 'table', label: 'Заявки' },
        { value: 'liabilities', label: 'Обязательства' },
      ]
  const shown: PageView = showLiabilities ? 'liabilities' : view

  function chooseView(next: PageView) {
    setShowLiabilities(next === 'liabilities')
    if (next !== 'liabilities' && next !== view) writeStoredView(next)
  }

  /**
   * THE QUEUE ROW'S PRIMARY ACT (EARS-541). «Одобрить» is complete in itself —
   * approval never posts since #549 (EARS-510 revised) — and runs from the row.
   * «Отметить оплату» / «Отметить возврат» need the money facts and, since
   * #549, the EARS-548 snapshot token, which only the LIST row carries: they
   * open the details sheet ON THAT ROW (the very object the list answered
   * with), whose pay-mode form is #551's.
   */
  function runQueueAct(request: RequestBoardItem, act: QueueAct) {
    if (act === 'approve') {
      runAct(request, 'approve')
      return
    }
    setFormFor(null)
    openSheet(request.id, 'pay')
  }

  /**
   * Every way into the details sheet — a row, a card, a row act, a drop —
   * starts clean: no refusal, no upload failure and no remembered form from
   * the request opened before (review of #564, S2).
   */
  function openSheet(id: number, next: SheetOpening) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setActFailure(undefined)
    setUploadFailure(undefined)
    setRefusedForm(null)
    setOpening(next)
    setSelectedId(id)
  }

  function onDrop(status: FinanceRequestBoardStatus) {
    return (event: React.DragEvent<HTMLElement>) => {
      event.preventDefault()
      const id = Number(event.dataTransfer.getData('text/plain'))
      const request = requests.find((candidate) => candidate.id === id)
      if (request === undefined || !canDragRequest(request, permissions.canApprove)) return
      const plan = planRequestDrop(request.status, status)
      if (plan.type === 'refused') {
        toast.error('Перенос не выполнен.', { description: plan.message })
        return
      }
      openSheet(request.id, openingOfDrop(plan.act))
    }
  }

  return (
    <>
      <section aria-labelledby="requests-heading">
        <PageHead
          title="Заявки"
          titleId="requests-heading"
          sub={VIEW_SUB[shown]}
          actions={
            <>
              <SegmentedTabs
                label="Вид"
                value={shown}
                options={viewOptions}
                onChange={chooseView}
              />
              {shown === 'table' ? <DisplayCurrencySwitch /> : null}
              <Button
                size="sm"
                onClick={() => {
                  setFormFailure(undefined)
                  setFormFor('new')
                }}
              >
                Новая заявка
              </Button>
            </>
          }
        />
        <PageBody>
          {linkNotice === null ? null : (
            <p role="status" className="text-13 text-ink-3">
              {linkNotice}
            </p>
          )}
          {shown === 'liabilities' ? (
            <LiabilityPanel liabilities={liabilities} references={references} />
          ) : (
            <section aria-label="Список заявок" className="flex min-w-0 flex-col gap-3">
              {shown === 'table' ? (
                <RequestsQueue
                  requests={requests}
                  references={references}
                  canApprove={permissions.canApprove}
                  fx={fx}
                  onOpen={(request) => openSheet(request.id, null)}
                  onAct={runQueueAct}
                  onBulk={(group, rows) => {
                    setBulkFailure(undefined)
                    setBulk({ group, rows })
                  }}
                />
              ) : requests.length === 0 ? (
                <p className="rounded-md border border-dashed border-line-strong px-3.5 py-2.5 text-13 text-ink-3">
                  <span className="font-medium text-ink-1">Заявок пока нет</span> — первая появится
                  здесь, как только кто-нибудь её подаст.
                </p>
              ) : (
                // Below `lg` the columns are a snapping strip, the next one peeking in: stacked,
                // «Отклонены» sat thirty cards down a phone. `dragend` bubbles from the card, so
                // one handler here clears the treatment however the drag ended.
                <div
                  className="-mx-5 flex snap-x snap-mandatory scroll-px-5 items-start gap-3 overflow-x-auto px-5 lg:mx-0 lg:grid lg:grid-cols-4 lg:items-stretch lg:overflow-visible lg:px-0"
                  onDragEnd={() => setDragOver(null)}
                >
                  {REQUEST_BOARD_COLUMNS.map((column) => {
                    const cards = groups[column.status]
                    const archived = column.status === 'posted' || column.status === 'refused'
                    return (
                      <section
                        key={column.status}
                        aria-label={column.title}
                        // `preventDefault` on EVERY dragover is what makes the
                        // column a drop target at all — without it the browser
                        // never fires `drop`.
                        onDragOver={(event) => {
                          event.preventDefault()
                          if (dragOver !== column.status) setDragOver(column.status)
                        }}
                        onDragLeave={(event) => {
                          // `dragleave` also fires when the pointer crosses onto a
                          // CHILD of the column; only a leave that really lands
                          // outside it clears the treatment.
                          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                            setDragOver((current) => (current === column.status ? null : current))
                          }
                        }}
                        onDrop={(event) => {
                          setDragOver(null)
                          onDrop(column.status)(event)
                        }}
                        data-drag-over={dragOver === column.status ? 'true' : undefined}
                        className={cn(
                          'flex w-[84vw] max-w-sm shrink-0 snap-start flex-col rounded-lg border border-line bg-sunken p-3 transition-colors lg:w-auto lg:max-w-none lg:min-w-0',
                          dragOver === column.status ? 'border-ring bg-brand-soft' : undefined,
                        )}
                      >
                        <div className="flex items-baseline gap-2">
                          <h2
                            className={cn(
                              'text-13 font-semibold',
                              archived ? 'text-ink-2' : 'text-ink-1',
                            )}
                          >
                            {column.title}
                          </h2>
                          <span className="ml-auto text-13 text-ink-2 tabular-nums">
                            {cards.length}
                          </span>
                        </div>
                        <p className="text-12 text-pretty text-ink-3">{column.hint}</p>
                        {/* A column of a wide screen holds two cards abreast rather than one
                            stretched card per line. */}
                        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,14.5rem),1fr))] gap-2">
                          {cards.map((request) => (
                            <RequestCard
                              key={request.id}
                              request={request}
                              canApprove={permissions.canApprove}
                              precision={currencyPrecision(references.currencies, request.currency)}
                              onOpen={() => openSheet(request.id, null)}
                            />
                          ))}
                        </div>
                        {cards.length === 0 ? (
                          <p className="text-13 text-ink-3">Ничего нет</p>
                        ) : null}
                      </section>
                    )
                  })}
                </div>
              )}
            </section>
          )}
        </PageBody>
      </section>

      {formFor !== null ? (
        <RequestFormSheet
          references={references}
          request={editing}
          canNameCompanyAccount={permissions.canEnter || permissions.canApprove}
          pending={mutation.isPending}
          failure={formFailure}
          opener={editing === undefined ? undefined : opener}
          onSubmit={fileRequest}
          onClose={() => setFormFor(null)}
        />
      ) : null}

      {formFor === null && selected !== null ? (
        <RequestDetailsSheet
          // The document count is part of the identity: when an upload lands,
          // the re-read brings a request that carries it, and re-keying resets
          // the attach picker instead of leaving the just-sent file in it. So
          // is the list row's snapshot token (review of #564, S1): a request
          // that changed under an open form remounts it on what it now is —
          // fresh defaults, fresh token — never a stale form with a new token.
          contentKey={`${selected.id}-${opening ?? 'none'}-${selected.documents.length}-${selected.snapshot ?? ''}`}
          request={selected}
          references={references}
          canApprove={permissions.canApprove}
          canEnter={permissions.canEnter}
          today={fx.today}
          pending={mutation.isPending}
          opening={opening ?? refusedForm}
          opener={opener}
          actFailure={actFailure}
          uploading={uploading}
          uploadFailure={uploadFailure}
          onAct={(act, payload, receipt) => runAct(selected, act, payload, receipt)}
          onAttach={(file, kind) => attachDocument(selected, file, kind)}
          onEdit={() => setFormFor(selected.id)}
          onClose={() => {
            closeSheets()
            dropRequestLink()
          }}
        />
      ) : null}

      {bulk === null ? null : (
        <BulkMarkPaidSheet
          group={bulk.group}
          rows={bulk.rows}
          references={references}
          pending={mutation.isPending}
          failure={bulkFailure}
          onPreview={previewBulk}
          onConfirm={confirmBulk}
          onClose={() => {
            closeSheets()
            dropRequestLink()
          }}
        />
      )}
    </>
  )
}
