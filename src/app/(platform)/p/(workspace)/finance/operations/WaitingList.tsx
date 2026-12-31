'use client'

import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { FileTextIcon, PaperclipIcon } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

import type { RegisterEntryKind } from '@/lib/finance/register/address'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Amount } from '@/ui/amount'
import { Button } from '@/ui/button'
import { KpiChip } from '@/ui/kpi-tile'
import { DataTable } from '@/ui/refine-ui/data-table/data-table'
import { cn } from '@/ui/utils'

import type { RefusalBody, WaitingActBody } from '../api/operations/operation-contract'
import { ConfirmDialog } from '../budgets/[id]/ConfirmDialog'

import { defaultDocumentKind, DocumentsField, type FormDocument } from './DocumentsField'
import { KindMark } from './KindMark'
import { ReasonDialog } from './OperationActs'
import { actOnWaiting, attachToWaiting } from './operations-client'
import type { WaitingView } from './operations-view'
import { RefusalText, type RefusalLinks } from './RefusalText'

export type WaitingDone =
  | { act: 'approve' | 'refuse'; row: WaitingView }
  | { act: 'attach'; row: WaitingView; count: number }
  | { act: 'post'; row: WaitingView; operationId: number | null }

/** What a row's acts need of the screen; a context keeps the columns the same between acts. */
type RowActs = {
  busy: { itemId: number; act: string } | null
  attach: (row: WaitingView) => void
  run: (row: WaitingView, act: 'approve' | 'post') => void
  refuse: (row: WaitingView) => void
}
const RowActsContext = createContext<RowActs | null>(null)

/** The widths of the columns: every one from 1560 px, the acts in their own from 1000 px. */
const NARROW_ONLY = '@min-[1000px]/waiting:hidden'
const BELOW_WIDE = '@min-[1560px]/waiting:hidden'
const FROM_MID = 'hidden @min-[1000px]/waiting:table-cell'
const WIDE = 'hidden @min-[1560px]/waiting:table-cell'

function Acts({ row }: { row: WaitingView }) {
  const acts = useContext(RowActsContext)!
  const mine = acts.busy?.itemId === row.itemId ? acts.busy.act : null
  const off = acts.busy !== null
  const name = `${row.who}, ${row.amount}`
  const size = 'max-md:h-11'
  return (
    <span className="flex flex-wrap items-center gap-1.5 @min-[1000px]/waiting:justify-end">
      {row.acts.post && (
        <Button
          size="sm"
          className={size}
          disabled={off}
          aria-label={`Провести: ${name}`}
          onClick={() => acts.run(row, 'post')}
        >
          {mine === 'post' ? 'Проводим…' : 'Провести'}
        </Button>
      )}
      {row.acts.approve && (
        <Button
          size="sm"
          className={size}
          disabled={off}
          aria-label={`Согласовать: ${name}`}
          onClick={() => acts.run(row, 'approve')}
        >
          {mine === 'approve' ? 'Согласуем…' : 'Согласовать'}
        </Button>
      )}
      {row.acts.attach && (
        <Button
          variant={row.waits.includes('документа') && !row.acts.approve ? 'default' : 'outline'}
          size="sm"
          className={size}
          disabled={off}
          aria-label={`Приложить документ: ${name}`}
          onClick={() => acts.attach(row)}
        >
          <PaperclipIcon aria-hidden />
          {row.waits.includes('документа') ? 'Приложить документ' : 'Ещё документ'}
        </Button>
      )}
      {row.acts.refuse && (
        <Button
          variant="ghost"
          size="sm"
          className={size}
          disabled={off}
          aria-label={`Отклонить: ${name}`}
          onClick={() => acts.refuse(row)}
        >
          Отклонить
        </Button>
      )}
    </span>
  )
}

/** `said`: with no column head over it, the chip says what its word is about. */
function Waits({ row, said = false }: { row: WaitingView; said?: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      {row.waits.map((wait) => (
        <KpiChip key={wait} tone={wait === 'документа' ? 'warn' : 'neutral'}>
          {said ? `ждёт ${wait}` : wait}
        </KpiChip>
      ))}
    </span>
  )
}

/** What the act is judged by, so it stands with the operation and not behind it (EARS-506). */
function Files({ row }: { row: WaitingView }) {
  if (row.documents.length === 0) return null
  return (
    <ul aria-label="Документы" className="mt-1 flex flex-col gap-0.5 max-md:gap-0">
      {row.documents.map((file) => (
        <li key={file.id} className="flex gap-1.5 text-12 text-ink-3">
          <FileTextIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 max-md:mt-3.5" />
          {/* The name opens the file, so it has the line; the kind goes under it where both do not fit. */}
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
            <Button
              asChild
              variant="link"
              className="h-auto max-w-full min-w-0 justify-start p-0 text-left text-12 max-md:min-h-11"
            >
              <a href={file.href} target="_blank" rel="noreferrer" title={file.name}>
                <span className="truncate">{file.name}</span>
              </a>
            </Button>
            <span className="shrink-0">{file.kind}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function Sum({ row }: { row: WaitingView }) {
  return (
    <span className="block whitespace-normal">
      <Amount text={row.amount} size="s" className="font-medium text-ink-1" />
      {row.amountTo !== null && (
        <span className="inline-block whitespace-nowrap">
          <span className="text-ink-3">&nbsp;→ </span>
          <Amount text={row.amountTo} size="s" className="font-medium text-ink-1" />
        </span>
      )}
      {row.fee !== null && <span className="block text-11 text-ink-3">{row.fee}</span>}
    </span>
  )
}

const COLUMNS: ColumnDef<WaitingView>[] = [
  {
    id: 'date',
    size: 112,
    meta: { className: cn(FROM_MID, 'w-[112px]! min-w-[112px]') },
    header: () => 'Дата денег',
    cell: ({ row: { original: row } }) => (
      <span className="whitespace-nowrap text-ink-2">{row.date}</span>
    ),
  },
  {
    id: 'who',
    size: 260,
    meta: { className: 'w-full! @min-[1000px]/waiting:w-auto!' },
    header: () => 'Кому / от кого',
    cell: ({ row: { original: row } }) => (
      <span className="flex items-start gap-2" data-waiting={row.itemId}>
        <span className="mt-0.5 flex">
          <KindMark kind={row.kind} />
        </span>
        <span className="min-w-0 flex-1 whitespace-normal">
          <span className="flex items-baseline gap-3 font-medium text-ink-1">
            <span className="min-w-0 flex-1 break-words">{row.who}</span>
            <span className={cn('max-w-1/2 text-right', NARROW_ONLY)}>
              <Sum row={row} />
            </span>
          </span>
          {row.purpose !== null && <span className="block text-12 text-ink-3">{row.purpose}</span>}
          {row.note !== null && (
            <span className="line-clamp-2 text-12 text-ink-3" title={row.note}>
              «{row.note}»
            </span>
          )}
          <Files row={row} />
          <span className={cn('block text-12 text-ink-3', BELOW_WIDE)}>
            <span className={NARROW_ONLY}>{row.date} · </span>
            {row.to === null ? row.from : `${row.from} → ${row.to}`} · {row.project}
            <span className="block">
              подал {row.filed.by}, {row.filed.at}
            </span>
          </span>
          <span className={cn('mt-1.5 flex flex-col gap-1.5', NARROW_ONLY)}>
            <Waits row={row} said />
            <Acts row={row} />
          </span>
        </span>
      </span>
    ),
  },
  {
    id: 'account',
    size: 230,
    meta: { className: WIDE },
    header: () => 'Счёт',
    cell: ({ row: { original: row } }) => (
      <span className="block break-words whitespace-normal">
        {row.from}
        {row.to !== null && <span className="text-ink-3"> → </span>}
        {row.to}
      </span>
    ),
  },
  {
    id: 'project',
    size: 170,
    meta: { className: WIDE },
    header: () => 'Проект',
    cell: ({ row: { original: row } }) => (
      <span className="block break-words whitespace-normal text-ink-2">{row.project}</span>
    ),
  },
  {
    id: 'amount',
    size: 170,
    meta: { className: cn(FROM_MID, 'text-right [&>div]:justify-end') },
    header: () => 'Сумма',
    cell: ({ row: { original: row } }) => <Sum row={row} />,
  },
  {
    id: 'filed',
    size: 170,
    meta: { className: WIDE },
    header: () => 'Подал',
    cell: ({ row: { original: row } }) => (
      <span className="block whitespace-normal">
        {row.filed.by}
        <span className="block text-12 text-ink-3">{row.filed.at}</span>
      </span>
    ),
  },
  {
    id: 'waits',
    size: 150,
    meta: { className: FROM_MID },
    header: () => 'Ждёт',
    cell: ({ row: { original: row } }) => <Waits row={row} />,
  },
  {
    id: 'acts',
    size: 370,
    meta: { className: FROM_MID },
    header: () => <span className="sr-only">Действия</span>,
    cell: ({ row: { original: row } }) => <Acts row={row} />,
  },
]

const WAITING_TABLE = cn(
  '[&>div>div]:rounded-none [&>div>div]:border-0 [&_table]:text-13',
  '[&_th]:h-8 [&_th]:text-12 [&_th]:font-normal [&_th]:text-ink-3 [&_td]:py-2 [&_td]:align-top',
  '[&_:is(th,td):first-child]:pl-4 [&_:is(th,td):last-child]:pr-4',
  '@max-[999px]/waiting:[&_:is(th,td):nth-child(2)]:px-4',
)

/**
 * «Ждут проведения» (spec 736 EARS-925, issue #389): what was entered and is not an
 * operation yet, what each waits for, and what this reader may do about it. The first is
 * the one that has waited longest.
 */
export function WaitingList({
  rows,
  links,
  onDone,
  onMoved,
  onEnter,
}: {
  rows: readonly WaitingView[]
  links: RefusalLinks
  onDone: (done: WaitingDone) => void
  /** An item is no longer what the list shows: the list is to be read again. */
  onMoved: () => void
  /** Opens the entry form; null for a reader who does not enter. */
  onEnter: ((kind: RegisterEntryKind) => void) | null
}) {
  const [busy, setBusy] = useState<RowActs['busy']>(null)
  const [refused, setRefused] = useState<{
    row: WaitingView
    refusal: RefusalBody
    unknown: boolean
  } | null>(null)
  const [asking, setAsking] = useState<WaitingView | null>(null)

  const [attaching, setAttaching] = useState<WaitingView | null>(null)
  /** The acts whose answer was lost: the item is read before a retry is judged. */
  const lostActs = useRef(new Set<string>())
  const actOnce = useCallback(
    async (row: WaitingView, body: WaitingActBody) => {
      const key = `${body.act}/${row.itemId}`
      const answer = await actOnWaiting(row.itemId, body, lostActs.current.has(key))
      if (answer.ok || answer.moved) lostActs.current.delete(key)
      else if (answer.lost) lostActs.current.add(key)
      if (!answer.ok && answer.moved) onMoved()
      return answer
    },
    [onMoved],
  )

  const context = useMemo<RowActs>(
    () => ({
      busy,
      attach: setAttaching,
      run: (row, name) => {
        const act = async () => {
          setBusy({ itemId: row.itemId, act: name })
          setRefused(null)
          const answer = await actOnce(row, { act: name })
          if (!answer.ok)
            setRefused({ row, refusal: answer.refusal, unknown: answer.unknown === true })
          else if (name === 'approve') onDone({ act: name, row })
          else onDone({ act: name, row, operationId: answer.body.operationId })
          setBusy(null)
        }
        void act()
      },
      refuse: setAsking,
    }),
    [actOnce, busy, onDone],
  )

  const data = useMemo(() => [...rows], [rows])
  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack's table is not memoizable, as in every register here
  const reactTable = useReactTable({
    data,
    columns: COLUMNS,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => String(row.itemId),
  })
  return (
    <section
      aria-label="Ждут проведения"
      aria-busy={busy !== null}
      className="@container/waiting min-w-0 rounded-lg border border-line bg-panel"
    >
      <div className="px-4 pt-3 pb-3">
        <h2 className="text-16 font-semibold text-ink-1">Ждут проведения</h2>
        <p className="max-w-[96ch] text-13 text-pretty text-ink-3">
          Введено, но ещё не операции: в реестре, остатках и тратах их нет.
          {rows.length > 1 && ' Сначала те, что ждут дольше.'}
        </p>
      </div>
      {refused !== null && (
        <div className="px-4 pb-3">
          <Alert variant="destructive" role="alert" className="max-w-[96ch]">
            <AlertTitle className="text-13">
              {refused.unknown ? 'Пока не видно, сделано ли это' : 'Не получилось'}:{' '}
              {refused.row.who}, {refused.row.amount}
            </AlertTitle>
            <AlertDescription className="text-13">
              <RefusalText refusal={refused.refusal} links={links} />
            </AlertDescription>
          </Alert>
        </div>
      )}
      {rows.length === 0 ? (
        <div
          role="status"
          className="flex flex-col items-center gap-2 border-t border-line px-6 py-16 text-center"
        >
          <p className="text-16 font-semibold text-ink-1">Ничего не ждёт проведения</p>
          <p className="max-w-[56ch] text-13 text-pretty text-ink-2">
            Здесь появится операция, введённая без документа, и та, которую ещё должен провести
            согласующий.
          </p>
          {onEnter !== null && (
            <Button variant="outline" size="sm" className="mt-2" onClick={() => onEnter('expense')}>
              Новая операция
            </Button>
          )}
        </div>
      ) : (
        <div className={cn('border-t border-line', WAITING_TABLE)}>
          <RowActsContext value={context}>
            <DataTable
              paginated={false}
              table={{
                reactTable,
                refineCore: {
                  tableQuery: { isLoading: false, data: { data, total: data.length } },
                  currentPage: 1,
                  setCurrentPage: () => undefined,
                  pageCount: 1,
                  pageSize: data.length,
                  setPageSize: () => undefined,
                },
              }}
              rowProps={() => ({ className: 'border-line hover:bg-raised' })}
            />
          </RowActsContext>
        </div>
      )}
      {attaching !== null && (
        <AttachDialog
          key={attaching.itemId}
          row={attaching}
          links={links}
          onClose={() => setAttaching(null)}
          onDone={onDone}
        />
      )}
      <ReasonDialog
        open={asking !== null}
        title="Отклонить запись?"
        description={
          asking === null
            ? ''
            : `${asking.who}, ${asking.amount}, ${asking.date}. Проведена она не будет; запись и её документы останутся в архиве с причиной.`
        }
        placeholder="Например: введена дважды"
        confirm="Отклонить"
        busyText="Отклоняем…"
        links={links}
        onOpenChange={(open) => !open && setAsking(null)}
        onConfirm={(reason) => actOnce(asking!, { act: 'refuse', reason })}
        onDone={() => asking !== null && onDone({ act: 'refuse', row: asking })}
      />
    </section>
  )
}

/** The file and what it is, seen together before anything is sent (EARS-515). */
function AttachDialog({
  row,
  links,
  onClose,
  onDone,
}: {
  row: WaitingView
  links: RefusalLinks
  onClose: () => void
  onDone: (done: WaitingDone) => void
}) {
  const [documents, setDocuments] = useState<FormDocument[]>([])
  const [fault, setFault] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const known = useRef(row.documents.map(({ id }) => id))
  const send = async () => {
    if (documents.length === 0) {
      setFault('Выберите файл.')
      return false
    }
    setFault(null)
    setBusy(true)
    let count = 0
    let refused = false
    for (const document of documents) {
      const answer = await attachToWaiting(row.itemId, document, known.current)
      if (!answer.ok) {
        setFault(`«${document.file.name}»: ${links.words(answer.refusal.message)}`)
        refused = true
        break
      }
      known.current.push(answer.body.id)
      count += 1
      // Attached, it stands in the list; what is left here is what is still to be sent.
      setDocuments((all) => all.filter(({ key }) => key !== document.key))
    }
    setBusy(false)
    if (count > 0) onDone({ act: 'attach', row, count })
    return refused ? false : null
  }
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Приложить документ"
      description={`${row.who}, ${row.amount}, ${row.date}. Документ сам операцию не проводит: она будет ждать, пока её не проведут.`}
      confirm="Приложить"
      busyText="Загружаем…"
      cancel="Отмена"
      onConfirm={send}
    >
      <div className="mt-3 w-full min-w-0">
        <DocumentsField
          documents={documents}
          defaultKind={defaultDocumentKind(row.kind)}
          hint="PDF или изображение до 25 МБ. Проверьте вид документа: он указан у файла."
          error={fault}
          disabled={busy}
          onChange={(next) => {
            setFault(null)
            setDocuments(next)
          }}
          onRefused={(message) => setFault(links.words(message))}
        />
      </div>
    </ConfirmDialog>
  )
}
