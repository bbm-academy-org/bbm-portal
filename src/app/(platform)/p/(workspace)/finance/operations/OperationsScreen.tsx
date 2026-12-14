'use client'

import { SearchIcon, XIcon } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useSyncExternalStore,
} from 'react'

import {
  EMPTY_REGISTER_FILTERS,
  REGISTER_SIZES,
  registerCardId,
  serializeRegisterAddress,
  withRegisterFilters,
  withRegisterView,
  type RegisterAddress,
  type RegisterFilterName,
  type RegisterFilters,
  type RegisterGroup,
  type RegisterKind,
  type RegisterSize,
  type RegisterSort,
  type RegisterSource,
} from '@/lib/finance/register/address'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/ui/input-group'
import { DataTablePagination } from '@/ui/refine-ui/data-table/data-table-pagination'
import { Skeleton } from '@/ui/skeleton'
import { cn } from '@/ui/utils'

import { FinanceSheet, FinanceSheetBody, FinanceSheetHead, useLastShown } from '../FinanceSheet'
import { SegmentedTabs } from '../SegmentedTabs'

import { ArticlePanel } from './ArticlePanel'
import { FilterPicker, type FilterOption } from './FilterPicker'
import { CardSteps, OperationCardBody } from './OperationCardBody'
import {
  ARTICLE_LINE_LABELS,
  KIND_FILTERS,
  SOURCE_LABELS,
  type CardView,
  type RegisterView,
} from './operations-view'
import { OperationsTable, Sums } from './OperationsTable'
import { PeriodPicker } from './PeriodPicker'

const GROUPS: readonly { value: RegisterGroup; label: string }[] = [
  { value: 'none', label: 'нет' },
  { value: 'month', label: 'по месяцам' },
  { value: 'article', label: 'по статьям' },
]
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
}: {
  address: RegisterAddress
  register: RegisterView
  /** The open operation; null where the address opens none or names one that is not there. */
  card: CardView | null
  options: RegisterOptions
}) {
  const router = useRouter()
  const pathname = usePathname()
  // The controls answer at once; the rows follow when the server does.
  const [address, setAddress] = useOptimistic(served)
  const wide = useThreeColumns()
  const busy = address !== served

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
  // Closed, the card goes back to one step of the history; from card to card adds none.
  const opened = registerCardId(address)
  const openCard = (id: number | null) =>
    go({ ...address, op: id, new: null, correct: null }, opened === null ? 'push' : 'replace')
  const closeCard = () => {
    const row = document.querySelector<HTMLElement>(`[data-op="${opened}"]`)
    openCard(null)
    row?.focus()
  }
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

  const order = register.groups.flatMap((group) => group.rows.map((row) => row.id))
  const at = opened === null ? -1 : order.indexOf(opened)
  // While another card is on its way, the served one is not the one asked for.
  const loading = opened !== null && opened !== registerCardId(served)
  const cardProps = {
    id: opened,
    card: loading ? null : card,
    loading,
    previous: at > 0 ? order[at - 1]! : null,
    next: at >= 0 && at < order.length - 1 ? order[at + 1]! : null,
    onOpen: openCard,
    onCounterparty: (id: number) => filter({ ...EMPTY_REGISTER_FILTERS, counterparty: id }),
  }

  return (
    <div
      className={cn(
        'grid items-start gap-3 xl:grid-cols-[264px_minmax(0,1fr)]',
        opened === null
          ? 'min-[106.25rem]:grid-cols-[300px_minmax(0,1fr)]'
          : 'min-[106.25rem]:grid-cols-[300px_minmax(0,1fr)_440px] min-[137.5rem]:grid-cols-[300px_minmax(0,1fr)_480px]',
      )}
    >
      <ArticlePanel
        panel={register.panel}
        valued={register.valuesAvailable}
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
          <div className="hidden shrink-0 @min-[1240px]/ops:block">
            <SegmentedTabs<RegisterKind | 'all'>
              label="Вид операции"
              value={address.filters.kind ?? 'all'}
              options={[{ value: 'all', label: 'Все' }, ...KIND_FILTERS]}
              onChange={(kind) => filter({ kind: kind === 'all' ? null : kind })}
            />
          </div>
          <div className="@min-[1240px]/ops:hidden">
            <FilterPicker
              label="Вид"
              value={valueOf('kind')}
              options={KIND_FILTERS}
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

        {/* The sums flow round the grouping control: a withheld sum says why, and is long. */}
        <div className="flow-root px-4 pt-3 pb-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 sm:float-right sm:mb-0 sm:ml-6">
            {filtered && (
              <Button
                variant="ghost"
                className="h-[30px] px-2 text-13 font-normal text-ink-2 max-sm:order-last max-sm:-ml-2"
                onClick={clear}
              >
                Сбросить
              </Button>
            )}
            <span className="text-13 text-ink-3">Группировка</span>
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
              className="text-13 leading-6 [&>span]:mr-5 [&>span]:inline-block max-sm:[&>span]:block"
            >
              <span className="font-semibold text-ink-1">{register.count}</span>
              <Sums sums={register.sums} strong />
              {register.ahead !== null && <span className="text-warn">{register.ahead}</span>}
              {figure?.status !== 'open' && (
                <span className="text-12 text-ink-3">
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
          >
            <p>
              {figure.text ?? `— ${figure.reason}`}. Сторнированные пары и операции с будущей датой
              сюда не входят.
            </p>
            <Button variant="outline" size="sm" onClick={() => filter({})}>
              Показать все операции периода
            </Button>
          </Notice>
        )}
        {figure?.status === 'unavailable' && (
          <Notice bad title={`Цифру «${figure.name}» открыть не удалось`}>
            <p>
              Расчёт бюджета сейчас не выполняется. Ниже показаны все операции по фильтрам: это
              более широкий список, чем операции этой цифры, и их сумма с ней не совпадёт.
            </p>
            <Button variant="outline" size="sm" onClick={() => router.refresh()}>
              Попробовать снова
            </Button>
          </Notice>
        )}
        {!register.valuesAvailable && figure?.status !== 'unavailable' && (
          <Notice bad title="Рублёвые значения не посчитаны">
            <p>
              Расчёт бюджета сейчас не выполняется. Операции, фильтры и суммы в валютах верны,
              сортировка по сумме недоступна.
            </p>
          </Notice>
        )}

        {register.state === 'rows' ? (
          <div className={cn('transition-opacity', busy && 'opacity-60')}>
            <OperationsTable
              groups={register.groups}
              valueHead={
                figure?.status === 'open' ? `${figure.name}, ${figure.currency}` : 'В рублях'
              }
              inFigure={figure?.status === 'open'}
              sort={sort}
              open={opened}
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
      {wide === false && <CardSheet {...cardProps} onClose={() => openCard(null)} />}
    </div>
  )
}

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
    <InputGroup className="h-[30px] w-full rounded-md @min-[640px]/ops:w-56 @min-[1240px]/ops:w-40 @min-[1240px]/ops:shrink-0">
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={text}
        aria-label="Поиск по операциям"
        placeholder="Найти операцию"
        className="text-13 md:text-13"
        onChange={(event) => setText(event.target.value)}
      />
    </InputGroup>
  )
}

function Notice({
  title,
  bad = false,
  children,
}: {
  title: string
  bad?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="px-4 pb-3">
      <Alert
        role={bad ? 'alert' : 'status'}
        className={cn(
          'rounded-md',
          bad ? 'border-warn/40 bg-warn-bg' : 'border-brand/40 bg-brand-soft',
        )}
      >
        <AlertTitle className="text-13">{title}</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-13 text-ink-2 [&>p]:mb-0! [&>p]:min-w-0 [&>p]:flex-1 [&>p]:basis-72">
          {children}
        </AlertDescription>
      </Alert>
    </div>
  )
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
        {register.notFound.map(({ label, value }) => `${label}: «${value}»`).join(', ')}. Поэтому
        список пуст: без этого фильтра он был бы шире, чем просит ссылка.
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
  previous: number | null
  next: number | null
  onOpen: (id: number) => void
  onCounterparty: (id: number) => void
  onClose: () => void
}

/** The lead names the kind; with nobody to name, the title says what it was for. */
const titleOf = (card: CardView): string =>
  card.unnamed ? (card.purpose ?? `Операция № ${card.id}`) : card.who

function CardColumn({
  id,
  card,
  loading,
  previous,
  next,
  onOpen,
  onCounterparty,
  onClose,
}: CardProps) {
  return (
    <aside
      aria-label="Карточка операции"
      aria-busy={loading}
      className="sticky top-3 hidden max-h-[calc(100vh-24px)] overflow-y-auto rounded-lg border border-line bg-panel px-4 pt-3 pb-4 min-[106.25rem]:block"
    >
      <div className="mb-3 flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className="text-12 text-ink-3">{card?.lead ?? `Операция № ${id}`}</p>
          {card !== null && (
            <h2 className="text-16 font-semibold break-words text-ink-1">{titleOf(card)}</h2>
          )}
        </div>
        <CardSteps previous={previous} next={next} onOpen={onOpen} />
        <Button variant="ghost" size="icon-sm" aria-label="Закрыть карточку" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      {card === null ? (
        <CardMissing id={id} loading={loading} />
      ) : (
        <OperationCardBody card={card} onOpen={onOpen} onCounterparty={onCounterparty} />
      )}
    </aside>
  )
}

function CardSheet(props: CardProps) {
  const { id, loading, previous, next, onOpen, onCounterparty, onClose } = props
  const shownId = useLastShown(id)
  const lastCard = useLastShown(props.card)
  const card = id === null ? lastCard : props.card
  return (
    <FinanceSheet open={id !== null} onOpenChange={(open) => !open && onClose()} width="details">
      <FinanceSheetHead
        title={card === null ? `Операция № ${shownId}` : titleOf(card)}
        lead={
          <>
            <span>{card?.lead ?? 'Карточка операции'}</span>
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
          <OperationCardBody card={card} onOpen={onOpen} onCounterparty={onCounterparty} />
        )}
      </FinanceSheetBody>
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
