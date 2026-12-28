'use client'

import React from 'react'
import { toast } from 'sonner'
import { CircleAlertIcon } from 'lucide-react'

import type { LineId } from '@/lib/finance/approval/moves'
import { Alert, AlertDescription, AlertTitle } from '@/ui/alert'
import { Button } from '@/ui/button'
import { Toaster } from '@/ui/sonner'

import type { BudgetBoardBody } from '../../api/budgets/budget-contract'
import { PageBody } from '../../PageHead'
import {
  draftBody,
  openBoard,
  refusalText,
  undistributedOf,
  type BoardState,
  type BudgetWire,
} from '../board-view'
import { dayText, type PreviewWire } from '../vote-view'

import { ArticleTable } from './ArticleTable'
import { BeforeVote } from './BeforeVote'
import {
  BoardContext,
  boardOf,
  createBoardStore,
  useBoard,
  useBoardState,
  useLive,
  useStoreState,
  type Board,
} from './board-context'
import { AppointAuthor, DeleteDraft } from './BudgetActs'
import { BudgetHead, focusHeading } from './BudgetHead'
import { DaySheet } from './DaySheet'
import { EarlierVotes } from './EarlierVotes'
import { EditDetails } from './EditDetails'
import { KeyFigures } from './KeyFigures'
import { MoveForm } from './MoveForm'
import { MoveSideText } from './MoveLine'
import { OutsideSpending } from './OutsideSpending'
import { ask, BUDGETS_API, readBoard } from './requests'
import { Ribbon } from './Ribbon'
import { HistoryPanel } from './RoundPanels'
import { RoundScreen } from './RoundScreen'
import { Treemap } from './Treemap'

type BudgetBoardProps = {
  /** Everything the page shows, read at one moment. */
  board: BudgetBoardBody
  /** The articles of the directory that a line may name. */
  articles: { id: number; name: string }[]
  precision: number
  /** Whose money a budget can be, for the form of its details. */
  places: { projects: { id: number; name: string }[]; wholeId: number | null }
  /** The active members, for whoever may appoint another author; null for everyone else. */
  appointees: { id: number; name: string }[] | null
}

/** One budget: its draft, its vote or its result — spec 746, `design-source/finance/budget-approval/`. */
export function BudgetBoard({ board: read, ...props }: BudgetBoardProps) {
  // An act reads the board again by itself; what the page sends later replaces that.
  const [shown, setShown] = React.useState({ read, board: read })
  if (shown.read !== read) setShown({ read, board: read })
  const { board } = shown
  const onFresh = React.useCallback(
    (fresh: Partial<BudgetBoardBody>) =>
      setShown((now) => ({ ...now, board: { ...now.board, ...fresh } })),
    [],
  )
  const { budget, round } = board
  const screen = `${budget.author.id}/${budget.draft === null ? round?.id : 'draft'}`
  const last = React.useRef(screen)
  React.useEffect(() => {
    if (last.current === screen) return
    last.current = screen
    // The new board has new buttons: the one the focus would return to is gone.
    focusHeading()
  }, [screen])
  React.useEffect(() => {
    if (shown.board === shown.read) return
    // An act can also take away the control it was made with, once its dialog has closed.
    const timer = setTimeout(() => {
      if (document.activeElement === document.body) focusHeading()
    }, 350)
    return () => clearTimeout(timer)
  }, [shown])
  return (
    <>
      <Toaster position="bottom-right" richColors closeButton />
      {budget.draft !== null ? (
        // Another author is another board: what the former one has not saved goes with them.
        <DraftBoardScreen
          key={budget.author.id}
          {...props}
          board={board}
          draft={budget.draft}
          onFresh={onFresh}
        />
      ) : round !== null ? (
        <RoundScreen key={round.id} {...props} board={board} round={round} onFresh={onFresh} />
      ) : (
        <NoDraftScreen budget={budget} appointees={props.appointees} />
      )}
    </>
  )
}

function NoDraftScreen({
  budget,
  appointees,
}: { budget: BudgetWire } & Pick<BudgetBoardProps, 'appointees'>) {
  return (
    <section aria-labelledby="budget-heading">
      <BudgetHead
        budget={budget}
        actions={
          appointees === null ? undefined : <AppointAuthor budget={budget} members={appointees} />
        }
      />
      <PageBody>
        <p className="rounded-lg border border-line bg-panel px-5 py-4 text-13 text-ink-2">
          У этого бюджета нет ни черновика, ни голосования.
        </p>
      </PageBody>
    </section>
  )
}

/** Why the vote cannot be opened, in a few words beside its button; the panel below has it all. */
function blockedBy(draft: {
  dirty: boolean
  refusedEntry: boolean
  obstacles: PreviewWire['obstacles']
}): string | null {
  if (draft.refusedEntry) return 'Чтобы открыть, исправьте отклонённый ввод'
  if (draft.dirty) return 'Чтобы открыть, сохраните черновик'
  const [first, ...more] = draft.obstacles
  if (first === undefined) return null
  const reason = refusalText(first.short)
  return more.length === 0 ? reason : `${reason}, и ещё причин: ${more.length}`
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
  const { mayEdit } = useBoard()
  const hint = useBoardState((state) => ribbonHint(state, mayEdit))
  const usual = React.useRef<HTMLSpanElement>(null)
  const sides = React.useRef<HTMLSpanElement>(null)
  useLive(
    ({ state, inHand }) => inHand && state.board.lastMove !== null,
    (inHand) => {
      usual.current?.classList.toggle('max-md:invisible', inHand)
      sides.current?.toggleAttribute('hidden', !inHand)
    },
  )
  return (
    <span className="relative text-13 text-ink-2 max-md:min-h-10 max-md:w-full">
      <span ref={usual}>{hint}</span>
      <span
        ref={sides}
        hidden
        aria-hidden
        data-in-hand
        className="absolute inset-x-0 top-0 flex flex-col text-ink-1 tabular-nums md:hidden [&[hidden]]:hidden"
      >
        <MoveSideText side="from" onlyInHand />
        <MoveSideText side="to" onlyInHand />
      </span>
    </span>
  )
}

function DraftBoardScreen({
  board: { budget, spending, preview, rights, round, earlierRounds, history },
  draft,
  articles,
  precision,
  places,
  appointees,
  onFresh,
}: BudgetBoardProps & {
  draft: NonNullable<BudgetWire['draft']>
  /** What was read again, or the part of it that an act has answered. */
  onFresh: (board: Partial<BudgetBoardBody>) => void
}) {
  const mayEdit = rights.editDraft
  const [store] = React.useState(() => createBoardStore(openBoard(draft)))
  const { send } = store
  const [version, setVersion] = React.useState(draft.version)
  const [saved, setSaved] = React.useState(() => JSON.stringify(draftBody(openBoard(draft))))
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
  const ready = rights.openRound && !dirty && !refusedEntry && busy === null
  const [opening, setOpening] = React.useState(false)
  const blocked = blockedBy({ dirty, refusedEntry, obstacles: preview?.obstacles ?? [] })

  React.useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  async function save() {
    setBusy('save')
    setRefusal(null)
    const sent = draftBody(store.get())
    const answer = await ask<{ budget: BudgetWire }>(`${BUDGETS_API}/${budget.id}`, 'PUT', {
      version,
      ...sent,
    })
    if (!answer.ok) {
      setRefusal({
        stale: answer.status === 409,
        message:
          answer.status === null
            ? 'Портал не ответил. Введённое осталось на экране, повторите попытку.'
            : answer.message,
      })
      return setBusy(null)
    }
    if (answer.body.budget.draft !== null) setVersion(answer.body.budget.draft.version)
    setSaved(JSON.stringify(sent))
    toast.success('Черновик сохранён')
    // What is left to do before the vote is counted of the saved draft.
    const fresh = await readBoard(budget.id)
    if (fresh.ok) onFresh(fresh.body)
    setBusy(null)
  }

  /** The saved draft instead of what is on the screen: only on the author's word (EARS-1011). */
  async function reload(): Promise<BudgetWire | null> {
    setBusy('reload')
    const answer = await readBoard(budget.id)
    setBusy(null)
    if (!answer.ok) {
      toast.error('Сохранённый черновик не загрузился. Повторите попытку.')
      return null
    }
    const next = answer.body.budget.draft
    if (next !== null) {
      const fresh = openBoard(next)
      send({ type: 'open', state: fresh })
      setOpened(({ count }) => ({ lines: next.lines, count: count + 1 }))
      setVersion(next.version)
      setSaved(JSON.stringify(draftBody(fresh)))
      setRefusal(null)
    }
    // Without a draft it was put to the vote meanwhile, and the page shows that.
    onFresh(answer.body)
    return answer.body.budget
  }

  async function openVote(deadlineOn: string): Promise<string | null> {
    const answer = await ask(`${BUDGETS_API}/${budget.id}/round`, 'POST', { version, deadlineOn })
    if (!answer.ok) return answer.message
    toast.success(`Голосование открыто до ${dayText(deadlineOn)}`)
    const fresh = await readBoard(budget.id)
    if (fresh.ok) onFresh(fresh.body)
    else window.location.reload()
    return null
  }

  const order = useStoreState(store, ({ board }) => board.lines.map(({ id }) => id).join())
  const total = useStoreState(store, ({ board }) => board.total)
  const lines = React.useMemo<LineId[]>(
    () => (order === '' ? [] : order.split(',').map((id) => (id === 'reserve' ? id : Number(id)))),
    [order],
  )
  const shared = React.useMemo<Board>(
    () =>
      boardOf({
        store,
        lines,
        total,
        mayEdit,
        currency: budget.currency,
        precision,
        named: [
          ...opened.lines.flatMap(({ categoryId, articleName }) =>
            categoryId === null || articleName === null
              ? []
              : [{ id: categoryId, name: articleName }],
          ),
          ...spending.articles.map(({ categoryId, articleName }) => ({
            id: categoryId,
            name: articleName,
          })),
          ...articles,
        ],
        archived: opened.lines.flatMap(({ archived, categoryId }) =>
          archived && categoryId !== null ? [categoryId] : [],
        ),
        spending,
      }),
    [store, lines, total, mayEdit, spending, articles, opened, budget.currency, precision],
  )
  const hasTotal = total > 0n

  return (
    <BoardContext.Provider value={shared}>
      <section aria-labelledby="budget-heading">
        <BudgetHead
          budget={budget}
          actions={
            <>
              {/* A budget that was voted on stays (EARS-1040). */}
              {mayEdit && round === null && <DeleteDraft budget={budget} />}
              {mayEdit && (
                <EditDetails
                  budget={budget}
                  version={version}
                  places={places}
                  unsaved={dirty || refusedEntry}
                  onReload={reload}
                  onSaved={async (next) => {
                    // Together, whether or not the board can be read again: old values under
                    // the new version would be saved back unnoticed (EARS-1011).
                    if (next.draft !== null) setVersion(next.draft.version)
                    onFresh({ budget: next })
                    const fresh = await readBoard(budget.id)
                    if (fresh.ok) onFresh(fresh.body)
                  }}
                />
              )}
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
                  id="save-draft"
                  ref={saveButton}
                  variant="outline"
                  aria-disabled={idle || undefined}
                  className="aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-background"
                  onClick={() => {
                    if (!idle) void save()
                  }}
                >
                  {busy === 'save' ? 'Сохраняем…' : 'Сохранить черновик'}
                </Button>
              )}
              {mayEdit && preview !== null && (
                // Its lines are kept on a phone, for the same reason as those of the status.
                <span id="vote-blocked" className="text-12 text-warn max-md:min-h-8 max-md:w-full">
                  {blocked}
                </span>
              )}
              {mayEdit && preview !== null && (
                // Pressed too early it leads to what is left to do instead of doing nothing.
                <Button
                  aria-describedby={ready ? undefined : 'vote-blocked'}
                  aria-disabled={!ready || undefined}
                  className="aria-disabled:opacity-50 aria-disabled:hover:bg-primary"
                  onClick={() => {
                    if (ready) return setOpening(true)
                    const todo = document.getElementById('before-vote')
                    todo?.scrollIntoView({ block: 'center' })
                    todo?.focus({ preventScroll: true })
                  }}
                >
                  Открыть голосование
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
                      onClick={async () => {
                        // The button that was pressed goes away with the refusal.
                        if ((await reload()) !== null) saveButton.current?.focus()
                      }}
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
            {round !== null && (
              <p className="text-13 text-ink-2">
                {mayEdit
                  ? 'Прошлое голосование отменено. Статьи и суммы взяты из него, всё можно изменить.'
                  : 'Прошлое голосование отменено. Автор готовит бюджет к новому.'}
              </p>
            )}
            <KeyFigures key={`figures-${opened.count}`} overallRest={spending.overallRest} />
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
              <OutsideSpending spending={spending} articles={articles} />
            </div>
          </div>
          {preview !== null && (
            <BeforeVote
              preview={preview}
              ofOneProject={!budget.project.isFund}
              unsaved={dirty || refusedEntry}
            />
          )}
          {round !== null && (
            <div className="grid items-start gap-3 min-[90rem]:grid-cols-2">
              <HistoryPanel history={history} />
              <EarlierVotes rounds={[...earlierRounds, round]} reader={rights.memberId} />
            </div>
          )}
        </PageBody>
        {preview !== null && preview.deadline !== null && (
          <DaySheet
            open={opening}
            onOpenChange={setOpening}
            title="Открыть голосование"
            description={`«${budget.name}», ${shared.money.text(total)}`}
            submit="Открыть голосование"
            busyText="Открываем…"
            bounds={preview.deadline}
            longest={preview.settings.maxVotingDays}
            first={preview.deadline.offered}
            late={preview.lateTerm}
            onSubmit={openVote}
          >
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-13 text-ink-2 marker:text-ink-3">
              <li>
                Голосуют: {preview.voters.map(({ name }) => name).join(', ')}. Этот список
                закрепится.
              </li>
              <li>
                Чтобы статья прошла, нужно {preview.needed} из {preview.voters.length} и ответ на
                каждое возражение.
              </li>
              <li>
                Сумму статьи, которая ещё не прошла, можно изменить: тогда по ней голосуют заново.
                Пока ничего не вступило в силу, голосование можно отменить, исправить бюджет и
                предложить его снова.
              </li>
              <li>Статьи без суммы на голосование не выносятся.</li>
            </ul>
          </DaySheet>
        )}
      </section>
    </BoardContext.Provider>
  )
}
