'use client'

import React from 'react'
import { toast } from 'sonner'
import { CircleAlertIcon } from 'lucide-react'

import { pointerStep, sliderStep, type LineId } from '@/lib/finance/approval/moves'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { KpiChip } from '@/ui/kpi-tile'
import { Toaster } from '@/ui/sonner'
import { cn } from '@/ui/utils'

import { PageBody, PageHead } from '../../PageHead'
import {
  draftBody,
  articleColours,
  figureOf,
  moneyOf,
  openBoard,
  periodText,
  refusalText,
  RESERVE,
  STATE_WORDS,
  undistributedOf,
  UNDISTRIBUTED,
  type ArticleMoneyView,
  type BoardState,
  type BudgetWire,
  type SpendingWire,
} from '../board-view'

import { ArticleTable } from './ArticleTable'
import {
  BoardContext,
  createBoardStore,
  useBoard,
  useBoardState,
  useStoreState,
  type Board,
} from './board-context'
import { AppointAuthor, DeleteDraft } from './BudgetActs'
import { KeyFigures } from './KeyFigures'
import { MoveForm } from './MoveForm'
import { OutsideSpending } from './OutsideSpending'
import { Ribbon } from './Ribbon'
import { Treemap } from './Treemap'

type BudgetBoardProps = {
  budget: BudgetWire
  spending: SpendingWire
  /** The articles of the directory that a line may name. */
  articles: { id: number; name: string }[]
  precision: number
  mayEdit: boolean
  /** The active members, for whoever may appoint another author; null for everyone else. */
  appointees: { id: number; name: string }[] | null
}

/** The draft board of a budget — spec 746 §A, `design-source/finance/budget-approval/`. */
export function BudgetBoard(props: BudgetBoardProps) {
  const { budget, appointees } = props
  const author = React.useRef(budget.author.id)
  React.useEffect(() => {
    if (author.current === budget.author.id) return
    author.current = budget.author.id
    // The new board has new buttons: the one the focus would return to is gone.
    const heading = document.getElementById('budget-heading')
    heading?.setAttribute('tabindex', '-1')
    heading?.focus()
  }, [budget.author.id])
  return (
    <>
      <Toaster position="bottom-right" richColors closeButton />
      {budget.draft !== null ? (
        // Another author is another board: what the former one has not saved goes with them.
        <DraftBoardScreen key={budget.author.id} {...props} draft={budget.draft} />
      ) : (
        <NoDraftScreen budget={budget} appointees={appointees} />
      )}
    </>
  )
}

function NoDraftScreen({ budget, appointees }: Pick<BudgetBoardProps, 'budget' | 'appointees'>) {
  return (
    <section aria-labelledby="budget-heading">
      <Head
        budget={budget}
        actions={
          appointees === null || budget.state === 'closed' ? undefined : (
            <AppointAuthor budget={budget} members={appointees} />
          )
        }
      />
      <PageBody>
        <p className="rounded-lg border border-line bg-panel px-5 py-4 text-13 text-ink-2">
          Черновика у этого бюджета нет: его уже выносили на голосование.
        </p>
      </PageBody>
    </section>
  )
}

function Head({ budget, actions }: { budget: BudgetWire; actions?: React.ReactNode }) {
  return (
    <PageHead
      title={budget.name}
      titleId="budget-heading"
      back={{ href: '/p/finance/budgets', label: 'Бюджеты' }}
      sub={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <KpiChip tone="neutral">{STATE_WORDS[budget.state]}</KpiChip>
          <span>
            {budget.project.isFund ? 'BBM в целом' : budget.project.name},{' '}
            {periodText(budget.startsOn, budget.endsOn)}, автор бюджета {budget.author.name}
          </span>
        </span>
      }
      actions={actions}
    />
  )
}

/** What to do with the ribbon now, in one line beside its title. */
function ribbonHint({ board }: Pick<BoardState, 'board'>, mayEdit: boolean): string {
  if (board.total === 0n) {
    return mayEdit
      ? 'Введите общую сумму, и она станет лентой, которую вы поделите между статьями'
      : 'Автор ещё не указал общую сумму'
  }
  if (!mayEdit) return 'Ширина показывает сумму'
  return undistributedOf(board) === board.total
    ? 'Пока всё не распределено. Добавьте статью и переместите в неё первую сумму'
    : 'Потяните границу: сколько прибавится одной статье, столько убавится у соседней'
}

/**
 * On a phone the line of the last move is far below the ribbon, so while an edge is in hand
 * both its sides stand here, in the two lines of the hint: nothing moves under the finger.
 */
function RibbonHint() {
  const { mayEdit, money, nameOf } = useBoard()
  const hint = useBoardState((state) => ribbonHint(state, mayEdit))
  const sides = useBoardState(({ still, board }) =>
    still === null || board.lastMove === null ? null : board.lastMove.sides,
  )
  return (
    <span className="relative text-13 text-ink-2 max-md:min-h-10 max-md:w-full">
      <span className={cn(sides !== null && 'max-md:invisible')}>{hint}</span>
      {sides !== null && (
        <span
          aria-hidden
          data-in-hand
          className="absolute inset-x-0 top-0 flex flex-col text-ink-1 tabular-nums md:hidden"
        >
          {[sides.from, sides.to].map(({ place, before, after }) => (
            <span key={place} className="flex min-w-0">
              <span className="truncate">{nameOf(place)}</span>
              <span className="shrink-0 whitespace-pre">
                : {money.field(before)} → <span className="font-medium">{money.text(after)}</span>
              </span>
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

function DraftBoardScreen({
  budget,
  draft,
  spending,
  articles,
  precision,
  mayEdit,
  appointees,
}: BudgetBoardProps & { draft: NonNullable<BudgetWire['draft']> }) {
  const [store] = React.useState(() => createBoardStore(openBoard(draft)))
  const { send } = store
  const [version, setVersion] = React.useState(draft.version)
  const [saved, setSaved] = React.useState(() => JSON.stringify(draftBody(openBoard(draft))))
  const [taken, setTaken] = React.useState(spending)
  // The draft the board was opened from; another one gets fresh fields (`count`).
  const [opened, setOpened] = React.useState({ lines: draft.lines, count: 0 })
  const [busy, setBusy] = React.useState<'save' | 'reload' | null>(null)
  const [refusal, setRefusal] = React.useState<{ stale: boolean; message: string } | null>(null)
  const dirty = useStoreState(store, (state) => JSON.stringify(draftBody(state)) !== saved)
  // The form is a preview and no part of the draft, so only its refusal is known here.
  const [refusedMove, setRefusedMove] = React.useState(false)
  const refusedEntry =
    useStoreState(
      store,
      ({ refusedTotal, refused }) => refusedTotal !== null || Object.keys(refused).length > 0,
    ) || refusedMove
  const saveButton = React.useRef<HTMLButtonElement>(null)
  const idle = busy !== null || !dirty

  React.useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  // A drag may end where it began, and then the slider reports no end of it.
  const dragging = useStoreState(store, ({ still }) => still !== null)
  React.useEffect(() => {
    if (!dragging) return
    const settle = () => send({ type: 'settle' })
    window.addEventListener('pointerup', settle)
    window.addEventListener('pointercancel', settle)
    return () => {
      window.removeEventListener('pointerup', settle)
      window.removeEventListener('pointercancel', settle)
    }
  }, [dragging, send])

  async function save() {
    setBusy('save')
    setRefusal(null)
    const sent = draftBody(store.get())
    try {
      const response = await fetch(`/p/finance/api/budgets/${budget.id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ version, ...sent }),
      })
      if (!response.ok) {
        setRefusal({
          stale: response.status === 409,
          message: refusalText(await response.text()) || 'Повторите попытку.',
        })
        return
      }
      const answer = (await response.json()) as { budget: BudgetWire }
      if (answer.budget.draft !== null) setVersion(answer.budget.draft.version)
      setSaved(JSON.stringify(sent))
      toast.success('Черновик сохранён')
    } catch {
      setRefusal({
        stale: false,
        message: 'Портал не ответил. Введённое осталось на экране, повторите попытку.',
      })
    } finally {
      setBusy(null)
    }
  }

  /** The saved draft instead of what is on the screen: only on the author's word (EARS-1011). */
  async function reload() {
    setBusy('reload')
    try {
      const response = await fetch(`/p/finance/api/budgets/${budget.id}`, { cache: 'no-store' })
      if (!response.ok) throw new Error(await response.text())
      const answer = (await response.json()) as { budget: BudgetWire; spending: SpendingWire }
      // It was put to the vote meanwhile: there is no draft to show.
      if (answer.budget.draft === null) return window.location.reload()
      const fresh = openBoard(answer.budget.draft)
      const { lines } = answer.budget.draft
      send({ type: 'open', state: fresh })
      setOpened(({ count }) => ({ lines, count: count + 1 }))
      setVersion(answer.budget.draft.version)
      setSaved(JSON.stringify(draftBody(fresh)))
      setTaken(answer.spending)
      setRefusal(null)
      // The button that was pressed goes away with the refusal.
      saveButton.current?.focus()
    } catch {
      toast.error('Сохранённый черновик не загрузился. Повторите попытку.')
    } finally {
      setBusy(null)
    }
  }

  const order = useStoreState(store, ({ board }) => board.lines.map(({ id }) => id).join())
  const total = useStoreState(store, ({ board }) => board.total)
  const lines = React.useMemo<LineId[]>(
    () => (order === '' ? [] : order.split(',').map((id) => (id === 'reserve' ? id : Number(id)))),
    [order],
  )
  const shared = React.useMemo<Board>(() => {
    const names = new Map<LineId, string>([['reserve', RESERVE]])
    for (const { categoryId, articleName } of opened.lines) {
      if (categoryId !== null) names.set(categoryId, articleName ?? `Статья ${categoryId}`)
    }
    for (const { categoryId, articleName } of taken.articles) names.set(categoryId, articleName)
    for (const { id, name } of articles) names.set(id, name)
    const spent = new Map<LineId, ArticleMoneyView>(
      taken.articles.map((row) => [
        row.categoryId,
        { spent: figureOf(row.spent), promised: figureOf(row.promised) },
      ]),
    )
    const archived = new Set<LineId>(
      opened.lines.flatMap((line) =>
        line.archived && line.categoryId !== null ? [line.categoryId] : [],
      ),
    )
    const unit = 10n ** BigInt(precision)
    const colours = articleColours(lines)
    return {
      store,
      send: store.send,
      drag: store.drag,
      lines,
      total,
      mayEdit,
      money: moneyOf(budget.currency, precision),
      step: sliderStep(total, unit),
      pointerStep: (pixels) => pointerStep(total, pixels, unit),
      nameOf: (place) =>
        place === 'undistributed' ? UNDISTRIBUTED : (names.get(place) ?? `Статья ${place}`),
      numberOf: (place) => lines.indexOf(place as LineId) + 1 || null,
      colourOf: (line) => {
        const its = colours.get(line)
        return {
          '--article': `var(${its})`,
          '--article-on': `var(${its}-on)`,
          '--article-line': `var(${its}-line)`,
          '--article-mark': `var(${its}-mark)`,
        } as React.CSSProperties
      },
      archived: (line) => archived.has(line),
      spendingOf: (line) => spent.get(line) ?? null,
    }
  }, [store, lines, total, mayEdit, taken, articles, opened, budget.currency, precision])
  const hasTotal = total > 0n

  return (
    <BoardContext.Provider value={shared}>
      <section aria-labelledby="budget-heading">
        <Head
          budget={budget}
          actions={
            <>
              {mayEdit && budget.state === 'draft' && <DeleteDraft budget={budget} />}
              {appointees !== null && (
                <AppointAuthor budget={budget} members={appointees} unsaved={mayEdit && dirty} />
              )}
              {/* A line of its own on a phone: its words change under a drag, and a line that
                  wraps then would push the ribbon away from the finger. */}
              <span
                className="px-1 text-12 text-ink-3 max-md:w-full"
                role={mayEdit ? 'status' : undefined}
              >
                {!mayEdit
                  ? 'Черновик меняет только его автор'
                  : dirty
                    ? 'Есть несохранённые изменения'
                    : refusedEntry
                      ? 'Отклонённый ввод не сохранён'
                      : 'Всё сохранено'}
              </span>
              {mayEdit && (
                // Not `disabled`: after each save that would drop the focus of the keyboard.
                <Button
                  ref={saveButton}
                  aria-disabled={idle || undefined}
                  className="aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-primary"
                  onClick={() => {
                    if (!idle) void save()
                  }}
                >
                  {busy === 'save' ? 'Сохраняем…' : 'Сохранить черновик'}
                </Button>
              )}
            </>
          }
        />
        <PageBody>
          {refusal !== null && (
            <Alert
              variant="destructive"
              className="border-neg bg-[color-mix(in_srgb,var(--neg)_14%,var(--bg-panel))] px-3.5 py-3 text-14 text-ink-1"
            >
              <CircleAlertIcon aria-hidden className="text-neg!" />
              <AlertTitle className="font-semibold">Черновик не сохранён</AlertTitle>
              <AlertDescription className="text-14 text-ink-1!">
                <p>{refusal.message}</p>
                {refusal.stale && (
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-ink-1 max-md:h-11"
                      disabled={busy !== null}
                      onClick={() => void reload()}
                    >
                      {busy === 'reload' ? 'Загружаем…' : 'Загрузить сохранённый черновик'}
                    </Button>
                    <span>То, что введено на этом экране, пропадёт.</span>
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}
          <section
            aria-labelledby="budget-ribbon"
            className="flex flex-col gap-3.5 rounded-lg border border-line bg-panel px-3.5 pt-3.5 pb-4 md:px-5 md:pt-4 md:pb-5"
          >
            <KeyFigures key={`figures-${opened.count}`} overallRest={taken.overallRest} />
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 id="budget-ribbon" className="text-14 font-semibold text-ink-1">
                Весь бюджет
              </h2>
              <RibbonHint />
            </div>
            {hasTotal && <Ribbon />}
            {mayEdit && hasTotal && (
              <MoveForm key={`form-${opened.count}`} onRefused={setRefusedMove} />
            )}
          </section>
          <div className="grid items-start gap-3 [&_:is(input,button,[role=slider])]:scroll-my-36 lg:[&_:is(input,button,[role=slider])]:scroll-my-20 min-[90rem]:grid-cols-[minmax(0,1fr)_372px] min-[106.25rem]:grid-cols-[minmax(0,1fr)_560px]">
            <ArticleTable key={opened.count} articles={articles} />
            <div className="flex min-w-0 flex-col gap-3">
              <Treemap />
              <OutsideSpending spending={taken} articles={articles} />
            </div>
          </div>
        </PageBody>
      </section>
    </BoardContext.Provider>
  )
}
