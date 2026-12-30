'use client'

import { PlusIcon, SearchIcon, SlidersHorizontalIcon, XIcon } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { toast } from 'sonner'

import {
  EMPTY_REGISTER_FILTERS,
  REGISTER_SIZES,
  serializeRegisterAddress,
  withRegisterFilters,
  withRegisterPanel,
  withRegisterView,
  type RegisterAddress,
  type RegisterEntryKind,
  type RegisterFilterName,
  type RegisterFilters,
  type RegisterGroup,
  type RegisterKind,
  type RegisterSize,
  type RegisterSort,
  type RegisterSource,
} from '@/lib/finance/register/address'
import type { FinanceOperationRights } from '@/lib/finance'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/ui/input-group'
import { KpiChip } from '@/ui/kpi-tile'
import { DataTablePagination } from '@/ui/refine-ui/data-table/data-table-pagination'
import { Skeleton } from '@/ui/skeleton'
import { Toaster } from '@/ui/sonner'
import { cn } from '@/ui/utils'

import { FinanceSheet, FinanceSheetBody, FinanceSheetHead, useLastShown } from '../FinanceSheet'
import { PageBody, PageHead } from '../PageHead'
import { SegmentedTabs } from '../SegmentedTabs'

import { ArticlePanel } from './ArticlePanel'
import type { CorrectionView, EntryOptions } from './entry-form-model'
import { filterClass, FilterPicker, type FilterOption } from './FilterPicker'
import { KindMark } from './KindMark'
import { useLeaveGuard } from './leave-guard'
import { OperationActs } from './OperationActs'
import { CardSteps, OperationCardBody } from './OperationCardBody'
import { OperationForm, type EnteredOperation } from './OperationForm'
import { actOn } from './operations-client'
import {
  ARTICLE_LINE_LABELS,
  KIND_FILTERS,
  moduleWords,
  plural,
  SOURCE_LABELS,
  type CardView,
  type RegisterView,
  type WaitingView,
} from './operations-view'
import { OperationsTable, Sums } from './OperationsTable'
import { PanelFrame } from './PanelFrame'
import { PeriodPicker } from './PeriodPicker'
import type { RefusalLinks } from './RefusalText'
import { WaitingList, type WaitingDone } from './WaitingList'

const GROUPS: readonly { value: RegisterGroup; label: string }[] = [
  { value: 'none', label: 'нет' },
  { value: 'month', label: 'по месяцам' },
  { value: 'article', label: 'по статьям' },
]
const KIND_OPTIONS = KIND_FILTERS.map((option) => ({
  ...option,
  icon: <KindMark kind={option.value} named />,
}))
const SOURCES: FilterOption[] = Object.entries(SOURCE_LABELS).map(([value, label]) => ({
  value,
  label,
}))

export type RegisterOptions = Record<
  'projects' | 'products' | 'accounts' | 'counterparties' | 'currencies',
  FilterOption[]
>

/** Room for the third column (EARS-919). Null on the server: the CSS decides there. */
const THREE_COLUMNS = '(min-width: 106.25rem)'
function useThreeColumns(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    (changed) => {
      const query = window.matchMedia(THREE_COLUMNS)
      query.addEventListener('change', changed)
      return () => query.removeEventListener('change', changed)
    },
    () => window.matchMedia(THREE_COLUMNS).matches,
    () => null,
  )
}

/**
 * The operations register (spec 736 §A, issue #737) as picked on 2026-12-14:
 * the articles, the table and the open card side by side
 * (`design-source/finance/operations/picked-register.png`). Its state is the address:
 * a control writes it, the server answers with the rows and the sums.
 */
export function OperationsScreen({
  address: served,
  register,
  card,
  options,
  rights,
  entry,
  correction,
  waiting,
}: {
  address: RegisterAddress
  register: RegisterView
  /** The open operation; null where the address opens none or names one that is not there. */
  card: CardView | null
  options: RegisterOptions
  rights: FinanceOperationRights
  /** What a form chooses from; null for a reader who neither enters nor corrects. */
  entry: EntryOptions | null
  /** What `correct` of the address opened; null while no form of «Исправить» is served. */
  correction: CorrectionView | null
  /** Null for a reader without a finance role (EARS-925). */
  waiting: readonly WaitingView[] | null
}) {
  const router = useRouter()
  const pathname = usePathname()
  // The controls answer at once; the rows follow when the server does.
  const [address, setAddress] = useOptimistic(served)
  const wide = useThreeColumns()
  const busy = address !== served
  // A phone folds the filters and the long half of the totals; wider, both always stand.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [totalsOpen, setTotalsOpen] = useState(false)

  const go = useCallback(
    (next: RegisterAddress, step: 'push' | 'replace' = 'replace') => {
      startTransition(() => {
        setAddress(next)
        const query = serializeRegisterAddress(next).toString()
        router[step](query === '' ? pathname : `${pathname}?${query}`, { scroll: false })
      })
    },
    [pathname, router, setAddress],
  )
  const filter = useCallback(
    (patch: Partial<RegisterFilters>) => go(withRegisterFilters(address, patch)),
    [address, go],
  )
  const [dirty, setDirty] = useState(false)
  const { leave, release, question } = useLeaveGuard(dirty)
  // Closed, a card or a form goes back to one step of the history; from one to another adds none.
  const opened = address.op
  const panel = useCallback(
    (next: Parameters<typeof withRegisterPanel>[1]) => {
      const stands = address.op ?? address.new ?? address.correct ?? address.view
      go(withRegisterPanel(address, next), stands === null ? 'push' : 'replace')
    },
    [address, go],
  )
  const openCard = (id: number) => leave(() => panel({ op: id }))
  const closeCard = () => {
    const row = document.querySelector<HTMLElement>(`[data-op="${opened}"]`)
    panel({})
    row?.focus()
  }
  const enter = (kind: RegisterEntryKind) => panel({ new: kind })
  const closeForm = () =>
    leave(() => panel(address.correct === null ? {} : { op: address.correct }))

  const links: RefusalLinks = {
    words: moduleWords,
    accounts: rights.accounts,
    onOpen: openCard,
    onWaiting: () => leave(() => panel({ view: 'waiting' })),
    onCorrect: rights.post ? (id) => leave(() => panel({ correct: id })) : null,
  }
  /** The address changes and everything on the page is read again: the ledger has moved. */
  const recorded = (next: Parameters<typeof withRegisterPanel>[1]) => {
    release()
    panel(next)
    router.refresh()
  }
  const entered = ({ operationId, waitsFor, repeated, another }: EnteredOperation) => {
    const waits = waitsFor.includes('document') ? 'документа' : 'проведения'
    toast.success(
      repeated
        ? 'Эта операция уже была записана, вторая не создана'
        : operationId !== null
          ? `Операция № ${operationId} проведена`
          : `Операция сохранена и ждёт ${waits}`,
      { description: operationId === null ? 'Она в списке «Ждут проведения».' : undefined },
    )
    if (another) router.refresh()
    else recorded(operationId === null ? { view: 'waiting' } : { op: operationId })
  }
  const corrected = (from: number, replacement: number, stale: boolean) => {
    if (stale) {
      toast.warning(`Операция № ${from} была исправлена раньше`, {
        description: `Вместо неё проведена № ${replacement}. Последние изменения в неё не вошли: сверьте значения.`,
        duration: 15_000,
      })
    } else {
      toast.success(`Операция № ${from} исправлена`, {
        description: `Вместо неё проведена № ${replacement}.`,
      })
    }
    recorded({ op: replacement })
  }
  /** The acts whose answer was lost: what became of them is read before a retry is judged. */
  const lostActs = useRef(new Set<string>())
  const act = async (id: number, name: 'cancel' | 'close', reason: string) => {
    const key = `${name}/${id}`
    const answer = await actOn(id, { act: name, reason }, lostActs.current.has(key))
    if (!answer.ok) {
      if (answer.lost) lostActs.current.add(key)
      return answer
    }
    lostActs.current.delete(key)
    const { operationId } = answer.body
    if (operationId !== id) {
      toast.warning(`Операция № ${id} уже исправлена`, {
        description: `Вместо неё проведена № ${operationId}. Она не сторнирована.`,
      })
      recorded({ op: operationId })
      return answer
    }
    toast.success(
      name === 'cancel' ? `Операция № ${id} сторнирована` : `Запись операции № ${id} закрыта`,
    )
    router.refresh()
    return answer
  }
  const waitingDone = useCallback(
    (done: WaitingDone) => {
      const { who, amount } = done.row
      const said = {
        attach:
          done.act === 'attach' && done.count > 1 ? 'Документы приложены' : 'Документ приложен',
        approve: 'Запись согласована',
        refuse: 'Запись отклонена',
        post: 'Операция проведена',
      }[done.act]
      const id = done.act === 'post' ? done.operationId : null
      toast.success(said, {
        description: `${who}, ${amount}`,
        ...(id !== null && {
          action: { label: 'Открыть', onClick: () => panel({ op: id }) },
        }),
      })
      router.refresh()
    },
    [panel, router],
  )
  const clear = () =>
    go({
      ...address,
      filters: EMPTY_REGISTER_FILTERS,
      figure: null,
      cur: null,
      invalid: [],
      page: 1,
    })
  const valueOf = (name: RegisterFilterName): string | null =>
    address.filters[name]?.toString() ??
    address.invalid.find(({ param }) => param === name)?.value ??
    null
  const idOf = (value: string | null): number | null => (value === null ? null : Number(value))
  const idOrNone = (value: string | null) => (value === 'none' ? 'none' : idOf(value))

  const sort = useMemo(
    () => ({
      value: address.sort,
      amountBlocked: register.valuesAvailable
        ? null
        : 'Рублёвые значения не посчитаны, сортировать по сумме нельзя',
      onChange: (next: RegisterSort) => go(withRegisterView(address, { sort: next })),
    }),
    [address, go, register.valuesAvailable],
  )
  const figure = register.figure
  const labelOf = (list: readonly FilterOption[], value: string | null) =>
    list.find((option) => option.value === value)?.label
  // A line of a breakdown is one article, project or counterparty: the figure is named with it.
  const article = valueOf('article')
  const figureLine =
    address.figure !== 'expenses'
      ? undefined
      : (register.panel.articles.find((line) => line.value === article)?.name ??
        (article === 'none' ? ARTICLE_LINE_LABELS.none : undefined) ??
        labelOf(options.counterparties, valueOf('counterparty')) ??
        labelOf(options.projects, valueOf('project')))
  const product = valueOf('product')
  const filtered =
    address.figure !== null ||
    address.invalid.length > 0 ||
    Object.values(address.filters).some((value) => value !== null)

  // The search and the articles have controls of their own, in sight on a phone.
  const set = [
    valueOf('from') ?? valueOf('to'),
    ...(['kind', 'project', 'account', 'counterparty', 'currency', 'source'] as const).map(valueOf),
    product,
  ].filter((value) => value !== null).length

  const order = register.groups.flatMap((group) => group.rows.map((row) => row.id))
  const at = opened === null ? -1 : order.indexOf(opened)
  // While another card is on its way, the served one is not the one asked for.
  const loading = opened !== null && opened !== served.op
  const cardProps = {
    id: opened,
    card: loading ? null : card,
    loading,
    outside:
      card === null || loading || at >= 0
        ? null
        : outsideText(register.pages > 1, filtered, figure?.status === 'open'),
    previous: at > 0 ? order[at - 1]! : null,
    next: at >= 0 && at < order.length - 1 ? order[at + 1]! : null,
    onOpen: openCard,
    onCounterparty: (id: number) => filter({ ...EMPTY_REGISTER_FILTERS, counterparty: id }),
    foot:
      card === null || loading || !hasActs(card) ? null : (
        <OperationActs
          key={card.id}
          id={card.id}
          acts={card.acts}
          links={links}
          onCorrect={() => panel({ correct: card.id })}
          onCancel={(reason) => act(card.id, 'cancel', reason)}
          onClose={(reason) => act(card.id, 'close', reason)}
        />
      ),
  }

  // On the server the CSS decides: the column is drawn and hidden where it has no room.
  const forms = { wide: wide !== false, links, onDirty: setDirty, onClose: closeForm }
  const beside =
    entry === null ? null : address.new !== null ? (
      <OperationForm
        key="new"
        {...forms}
        options={entry}
        kind={address.new}
        posts={rights.post}
        onKind={enter}
        onEntered={entered}
      />
    ) : address.correct !== null ? (
      correction !== null && correction.operationId === address.correct ? (
        <OperationForm
          key={`correct-${correction.operationId}`}
          {...forms}
          options={entry}
          correction={correction}
          onCorrected={(id, stale) => corrected(correction.operationId, id, stale)}
        />
      ) : (
        <PanelFrame
          wide={wide !== false}
          busy
          label="Исправление операции"
          title={`Исправить операцию № ${address.correct}`}
          lead="Загружаем"
          onClose={closeForm}
          foot={null}
        >
          <CardMissing id={address.correct} loading />
        </PanelFrame>
      )
    ) : null
  const showsWaiting = address.view === 'waiting' && waiting !== null
  const showsPanel = opened !== null || beside !== null

  const head = (
    <PageHead
      title="Операции"
      titleId="operations-heading"
      sub={`все движения денег · на ${register.todayText}`}
      actions={
        waiting !== null && (
          <>
            {!showsWaiting && (
              <Button
                variant="ghost"
                className="max-md:h-11"
                onClick={() => leave(() => panel({ view: 'waiting' }))}
              >
                Ждут проведения
                {waiting.length > 0 && (
                  <>
                    <span aria-hidden>
                      <KpiChip tone="warn">{waiting.length}</KpiChip>
                    </span>
                    <span className="sr-only">
                      : {waiting.length} {plural(waiting.length, 'запись', 'записи', 'записей')}
                    </span>
                  </>
                )}
              </Button>
            )}
            {(showsWaiting || beside !== null) && (
              <Button
                variant="outline"
                className="max-md:h-11"
                onClick={() => leave(() => panel({}))}
              >
                К списку операций
              </Button>
            )}
            {rights.enter && beside === null && (
              <Button className="max-md:h-11" onClick={() => enter('expense')}>
                <PlusIcon aria-hidden />
                Новая операция
              </Button>
            )}
          </>
        )
      }
    />
  )
  const around = (body: React.ReactNode) => (
    <section aria-labelledby="operations-heading">
      {head}
      <PageBody>{body}</PageBody>
      {question}
      {/* Above, where it covers neither the acts of a form nor the end of the list. */}
      <Toaster position="top-center" richColors closeButton />
    </section>
  )
  if (showsWaiting) {
    return around(
      <WaitingList
        rows={waiting}
        links={links}
        onDone={waitingDone}
        onMoved={router.refresh}
        onEnter={rights.enter ? enter : null}
      />,
    )
  }

  return around(
    <div
      className={cn(
        'grid items-start gap-3 xl:grid-cols-[264px_minmax(0,1fr)]',
        !showsPanel
          ? 'min-[106.25rem]:grid-cols-[300px_minmax(0,1fr)]'
          : 'min-[106.25rem]:grid-cols-[300px_minmax(0,1fr)_440px] min-[137.5rem]:grid-cols-[300px_minmax(0,1fr)_480px]',
      )}
    >
      <ArticlePanel
        panel={register.panel}
        withheld={
          register.state === 'not-found'
            ? 'фильтр не найден'
            : register.valuesAvailable
              ? null
              : 'суммы не посчитаны'
        }
        value={article}
        onChange={(value) =>
          filter({
            article:
              value === 'none' || value === 'income' || value === 'internal' ? value : idOf(value),
          })
        }
      />

      <section
        aria-label="Список операций"
        aria-busy={busy}
        className="@container/ops min-w-0 rounded-lg border border-line bg-panel"
      >
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3 @min-[1240px]/ops:gap-1.5 @min-[1640px]/ops:gap-2">
          <SearchBox value={address.filters.q} onChange={(q) => filter({ q })} />
          <Button
            variant="outline"
            aria-expanded={filtersOpen}
            aria-label={set === 0 ? 'Фильтры' : `Фильтры: выбрано ${set}`}
            className={cn(filterClass(set > 0), 'shrink-0 @min-[640px]/ops:hidden')}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <SlidersHorizontalIcon aria-hidden className="text-ink-3" />
            Фильтры
            {set > 0 && <span className="font-semibold tabular-nums">{set}</span>}
          </Button>
          <div
            className={cn(
              'flex w-full flex-wrap gap-2 @min-[640px]/ops:contents',
              !filtersOpen && '@max-[639px]/ops:hidden',
            )}
          >
            {/* The marks of the kinds go before a filter would have to take a second line. */}
            <div className="hidden shrink-0 @min-[1240px]/ops:block @max-[1479px]/ops:[&_[data-tab-icon]]:hidden">
              <SegmentedTabs<RegisterKind | 'all'>
                label="Вид операции"
                value={address.filters.kind ?? 'all'}
                options={[{ value: 'all', label: 'Все' }, ...KIND_OPTIONS]}
                onChange={(kind) => filter({ kind: kind === 'all' ? null : kind })}
              />
            </div>
            <div className="@min-[1240px]/ops:hidden">
              <FilterPicker
                label="Вид"
                value={valueOf('kind')}
                options={KIND_OPTIONS}
                onChange={(kind) => filter({ kind: kind as RegisterKind | null })}
              />
            </div>
            <PeriodPicker
              period={address.filters}
              today={register.today}
              onChange={({ from, to }) => filter({ from, to })}
            />
            <FilterPicker
              label="Проект"
              value={valueOf('project')}
              options={[{ value: 'none', label: 'без проекта' }, ...options.projects]}
              onChange={(value) => filter({ project: idOrNone(value) })}
            />
            <FilterPicker
              label="Счёт"
              value={valueOf('account')}
              options={options.accounts}
              onChange={(value) => filter({ account: idOf(value) })}
            />
            <FilterPicker
              label="Контрагент"
              value={valueOf('counterparty')}
              options={[{ value: 'none', label: 'без контрагента' }, ...options.counterparties]}
              onChange={(value) => filter({ counterparty: idOrNone(value) })}
            />
            <FilterPicker
              label="Валюта"
              value={valueOf('currency')}
              options={options.currencies}
              onChange={(currency) => filter({ currency })}
            />
            <FilterPicker
              label="Источник"
              value={valueOf('source')}
              options={SOURCES}
              onChange={(value) => filter({ source: value as RegisterSource | null })}
            />
            {product !== null && (
              <Button
                variant="outline"
                className="h-[30px] min-w-0 shrink rounded-md border-brand bg-brand-soft px-2.5 text-13 font-normal dark:border-brand dark:bg-brand-soft"
                aria-label="Убрать фильтр по продукту"
                onClick={() => filter({ product: null })}
              >
                <span className="text-ink-3">Продукт</span>
                <span className="max-w-44 min-w-0 truncate">
                  {labelOf(options.products, product) ?? product}
                </span>
                <XIcon aria-hidden />
              </Button>
            )}
          </div>
        </div>

        {/* The sums flow round the grouping control: a withheld sum says why, and is long. */}
        <div className="flow-root px-4 pt-3 pb-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 sm:float-right sm:mb-0 sm:ml-6">
            {filtered && (
              <Button
                variant="ghost"
                className="h-[30px] px-2 text-13 font-normal text-ink-2 max-sm:order-last max-sm:ml-auto"
                onClick={clear}
              >
                Сбросить
              </Button>
            )}
            <span className="text-13 text-ink-3 @max-[639px]/ops:sr-only">Группировка</span>
            <SegmentedTabs
              label="Группировка"
              value={address.group}
              options={GROUPS}
              onChange={(group) => go(withRegisterView(address, { group }))}
            />
          </div>
          {register.state === 'rows' && (
            <div
              role="group"
              aria-label="Итоги"
              data-brief={!totalsOpen}
              className="group/totals text-13 leading-6 [&>span]:mr-5 [&>span]:inline-block max-sm:[&>span]:block"
            >
              <span className="font-semibold text-ink-1">
                {register.count}
                <Button
                  variant="link"
                  aria-expanded={totalsOpen}
                  className="float-right -mr-5 h-6 p-0 text-13 font-normal text-brand @min-[640px]/ops:hidden"
                  onClick={() => setTotalsOpen(!totalsOpen)}
                >
                  {totalsOpen ? 'Короче' : 'Подробнее'}
                </Button>
              </span>
              <Sums sums={register.sums} strong />
              {register.ahead !== null && <span className="text-warn">{register.ahead}</span>}
              {figure?.status !== 'open' && (
                <span
                  className={cn('text-12 text-ink-3', !totalsOpen && '@max-[639px]/ops:hidden!')}
                >
                  переводы, обмены и возвраты в итог не входят, только их комиссии
                </span>
              )}
              {register.account !== null && (
                <p className="text-ink-2 tabular-nums">
                  Счёт «{register.account.name}»: пришло {register.account.in}, ушло{' '}
                  {register.account.out}, движение{' '}
                  <b className="font-semibold text-ink-1">{register.account.net}</b>
                </p>
              )}
            </div>
          )}
        </div>

        {figure?.status === 'open' && (
          <Notice
            title={`Цифра бюджета: ${figure.name}${figureLine === undefined ? '' : ` «${figureLine}»`}`}
            action={
              <Button
                variant="outline"
                size="sm"
                // The line's article, project or counterparty goes with the figure.
                onClick={() =>
                  filter({
                    ...EMPTY_REGISTER_FILTERS,
                    from: address.filters.from,
                    to: address.filters.to,
                  })
                }
              >
                Показать все операции периода
              </Button>
            }
          >
            {figure.text ?? `— ${figure.reason}`}. Сторнированные операции и операции с будущей
            датой сюда не входят.
          </Notice>
        )}
        {figure?.status === 'unavailable' && (
          <Notice
            bad
            title={`Цифру «${figure.name}» открыть не удалось`}
            action={
              <Button variant="outline" size="sm" onClick={() => router.refresh()}>
                Попробовать снова
              </Button>
            }
          >
            Расчёт бюджета сейчас не выполняется. Ниже показаны все операции по фильтрам: это более
            широкий список, чем операции этой цифры, и их сумма с ней не совпадёт. Сортировка по
            сумме недоступна.
          </Notice>
        )}
        {!register.valuesAvailable && figure?.status !== 'unavailable' && (
          <Notice bad title="Рублёвые значения не посчитаны">
            Расчёт бюджета сейчас не выполняется. Операции, фильтры и суммы в валютах верны,
            сортировка по сумме недоступна.
          </Notice>
        )}

        {register.state === 'rows' ? (
          <div className={cn('transition-opacity', busy && 'opacity-60')}>
            <OperationsTable
              groups={register.groups}
              valueHead={
                figure?.status === 'open' ? `${figure.name}, ${figure.currency}` : 'В рублях'
              }
              figure={figure?.status === 'open' ? figure.name : null}
              sort={sort}
              open={opened ?? address.correct}
              onOpen={openCard}
            />
            <div className="border-t border-line px-2 py-2.5 [&_*]:text-13">
              <DataTablePagination
                currentPage={register.page}
                pageCount={register.pages}
                setCurrentPage={(page) => go({ ...address, page }, 'push')}
                pageSize={address.size}
                setPageSize={(size) =>
                  go(withRegisterView(address, { size: size as RegisterSize }))
                }
                total={register.operations}
                pageSizes={REGISTER_SIZES}
              />
            </div>
          </div>
        ) : (
          <ListState
            register={register}
            onDrop={(param) => filter(param in EMPTY_REGISTER_FILTERS ? { [param]: null } : {})}
            onClear={clear}
          />
        )}
      </section>

      {opened !== null && wide !== false && (
        <CardColumn {...cardProps} id={opened} onClose={closeCard} />
      )}
      {wide === false && beside === null && <CardSheet {...cardProps} onClose={() => panel({})} />}
      {beside}
    </div>,
  )
}

const hasActs = ({ acts }: CardView): boolean =>
  acts.correct || acts.cancel || acts.close || acts.unavailable !== null

/** The text filter writes the address once the typing pauses. */
function SearchBox({
  value,
  onChange,
}: {
  value: string | null
  onChange: (value: string | null) => void
}) {
  const given = value ?? ''
  const [text, setText] = useState(given)
  const [sent, setSent] = useState(given)
  const [seen, setSeen] = useState(given)
  if (given !== seen) {
    setSeen(given)
    // Changed elsewhere («Сбросить», the browser's way back), not by this box.
    if (given !== sent) {
      setText(given)
      setSent(given)
    }
  }
  const wanted = text.trim()
  useEffect(() => {
    if (wanted === sent) return
    const timer = setTimeout(() => {
      setSent(wanted)
      onChange(wanted === '' ? null : wanted)
    }, 350)
    return () => clearTimeout(timer)
  }, [wanted, sent, onChange])
  return (
    <InputGroup className="h-[30px] w-40 min-w-0 flex-1 rounded-md @min-[640px]/ops:w-64 @min-[640px]/ops:flex-none @min-[1240px]/ops:max-w-[260px] @min-[1240px]/ops:flex-[1_0_160px]">
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={text}
        aria-label="Поиск по операциям"
        placeholder="Кому, назначение, проект, номер"
        className="text-13 text-ellipsis md:text-13"
        onChange={(event) => setText(event.target.value)}
      />
    </InputGroup>
  )
}

/** As wide as what it says, with its act beside the text. */
function Notice({
  title,
  bad = false,
  action,
  children,
}: {
  title: string
  bad?: boolean
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="px-4 pb-3">
      <Alert
        role={bad ? 'alert' : 'status'}
        className={cn(
          'flex w-fit max-w-full flex-wrap items-center gap-x-6 gap-y-2 rounded-md',
          bad ? 'border-warn/40 bg-warn-bg' : 'border-brand/40 bg-brand-soft',
        )}
      >
        <div className="min-w-0">
          <AlertTitle className="text-13">{title}</AlertTitle>
          <AlertDescription className="max-w-[96ch] text-13 text-ink-2">
            {children}
          </AlertDescription>
        </div>
        {action}
      </Alert>
    </div>
  )
}

/** Why the open card has no row beside it. The page knows its own rows and no others. */
function outsideText(paged: boolean, filtered: boolean, inFigure: boolean): string {
  const unfit = inFigure ? 'не входит в открытую цифру' : 'не подходит под выбранные фильтры'
  if (!paged) return `Этой операции нет в списке: она ${unfit}.`
  return `Этой операции нет на этой странице списка: она на другой странице${filtered ? ` или ${unfit}` : ''}.`
}

/** The list with no rows: an empty ledger, a filter that names nothing, nothing found (EARS-914). */
function ListState({
  register,
  onDrop,
  onClear,
}: {
  register: RegisterView
  onDrop: (param: string) => void
  onClear: () => void
}) {
  if (register.state === 'empty-ledger') {
    return (
      <StateText title="Операций пока нет">
        Здесь появится каждое движение денег, как только его проведут.
      </StateText>
    )
  }
  if (register.state === 'not-found') {
    return (
      <StateText
        title={
          register.notFound.length === 1
            ? `Фильтр «${register.notFound[0]!.label}»: такого значения нет`
            : 'Некоторых значений фильтров нет'
        }
        actions={register.notFound.map(({ param, label }) => (
          <Button key={param} variant="outline" size="sm" onClick={() => onDrop(param)}>
            Убрать «{label}»
          </Button>
        ))}
      >
        {register.notFound.map(({ label, value }) => `${label}: «${value}»`).join(', ')}. Возможно,
        ссылка устарела или в ней ошибка. Чтобы увидеть операции, уберите{' '}
        {register.notFound.length === 1 ? 'этот фильтр' : 'эти фильтры'}.
      </StateText>
    )
  }
  return (
    <StateText
      title="Ничего не нашлось"
      actions={
        <Button variant="outline" size="sm" onClick={onClear}>
          Сбросить фильтры
        </Button>
      }
    >
      Под выбранные фильтры не подходит ни одна операция.
    </StateText>
  )
}

function StateText({
  title,
  actions,
  children,
}: {
  title: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div
      role="status"
      className="flex flex-col items-center gap-2 border-t border-line px-6 py-16 text-center"
    >
      <p className="text-16 font-semibold break-words text-ink-1">{title}</p>
      <p className="max-w-[56ch] text-13 text-pretty break-words text-ink-2">{children}</p>
      {actions !== undefined && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>
      )}
    </div>
  )
}

// ── the card: a column beside the list, or a sheet over it ───────────────────

type CardProps = {
  id: number | null
  card: CardView | null
  loading: boolean
  /** What the card says when the list beside it has no such row; null where it has. */
  outside: string | null
  previous: number | null
  next: number | null
  onOpen: (id: number) => void
  onCounterparty: (id: number) => void
  onClose: () => void
  /** The acts of the operation, where this reader has any. */
  foot: React.ReactNode
}

/** The lead names the kind; with nobody to name, the title says what it was for. */
const titleOf = (card: CardView): string =>
  card.unnamed ? (card.purpose ?? `Операция № ${card.id}`) : card.who

function CardColumn({
  id,
  card,
  loading,
  outside,
  previous,
  next,
  onOpen,
  onCounterparty,
  onClose,
  foot,
}: CardProps) {
  return (
    <aside
      aria-label="Карточка операции"
      aria-busy={loading}
      className="sticky top-3 hidden max-h-[calc(100vh-24px)] flex-col rounded-lg border border-line bg-panel min-[106.25rem]:flex"
    >
      <div className="flex items-start gap-1 px-4 pt-3 pb-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-12 text-ink-3">
            {card !== null && <KindMark kind={card.kind} named />}
            {card?.lead ?? `Операция № ${id}`}
          </p>
          {card !== null && (
            <h2 className="text-16 font-semibold break-words text-ink-1">{titleOf(card)}</h2>
          )}
        </div>
        <CardSteps previous={previous} next={next} onOpen={onOpen} />
        <Button variant="ghost" size="icon-sm" aria-label="Закрыть карточку" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {card === null ? (
          <CardMissing id={id} loading={loading} />
        ) : (
          <OperationCardBody
            card={card}
            outside={outside}
            onOpen={onOpen}
            onCounterparty={onCounterparty}
          />
        )}
      </div>
      {foot !== null && <div className="border-t border-line px-4 py-3">{foot}</div>}
    </aside>
  )
}

function CardSheet(props: CardProps) {
  const { id, loading, outside, previous, next, onOpen, onCounterparty, onClose } = props
  const shownId = useLastShown(id)
  const lastCard = useLastShown(props.card)
  const card = id === null ? lastCard : props.card
  return (
    <FinanceSheet open={id !== null} onOpenChange={(open) => !open && onClose()} width="details">
      <FinanceSheetHead
        title={card === null ? `Операция № ${shownId}` : titleOf(card)}
        lead={
          <>
            <span className="flex items-center gap-1.5">
              {card !== null && <KindMark kind={card.kind} named />}
              {card?.lead ?? 'Карточка операции'}
            </span>
            <span className="ml-auto flex">
              <CardSteps previous={previous} next={next} onOpen={onOpen} />
            </span>
          </>
        }
      />
      <FinanceSheetBody>
        {card === null ? (
          <CardMissing id={shownId} loading={loading} />
        ) : (
          <OperationCardBody
            card={card}
            outside={outside}
            onOpen={onOpen}
            onCounterparty={onCounterparty}
          />
        )}
      </FinanceSheetBody>
      {props.foot !== null && <div className="border-t border-line px-5 py-3">{props.foot}</div>}
    </FinanceSheet>
  )
}

function CardMissing({ id, loading }: { id: number | null; loading: boolean }) {
  if (!loading) {
    return <p className="text-13 text-ink-2">Операция № {id} не найдена.</p>
  }
  return (
    <div role="status" aria-label="Загружаем операцию" className="space-y-3">
      <Skeleton className="h-8 w-40 bg-hover" />
      {['w-3/4', 'w-1/2', 'w-2/3', 'w-3/5', 'w-1/2'].map((width, index) => (
        <Skeleton key={index} className={cn('h-4 bg-hover', width)} />
      ))}
    </div>
  )
}
