'use client'

import { MessageSquarePlusIcon, Trash2Icon } from 'lucide-react'
import React from 'react'

import {
  reachOf,
  setLineAmount,
  shareText,
  shortageText,
  type LineId,
} from '@/lib/finance/approval/moves'
import { articleWarning } from '@/lib/finance/approval/warnings'
import { Amount } from '@/ui/amount'
import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { Slider, SliderInput, SliderReadout, type SliderHandle } from '@/ui/slider'
import { cn } from '@/ui/utils'

import {
  amountAt,
  askedOf,
  countedOf,
  spendingText,
  UNDISTRIBUTED,
  type ArticleMoneyView,
  type Refused,
} from '../board-view'

import { MONEY_SPACE } from '../../reports/budget/budget-view'

import { LiveText, useBoard, useBoardState, useLive, usePainter } from './board-context'

/** Quiet until its row is in hand; always there on a touch screen. */
const ON_ROW =
  '@min-[46rem]/articles:opacity-0 @min-[46rem]/articles:group-focus-within/line:opacity-100 @min-[46rem]/articles:group-hover/line:opacity-100'

// Each cell is remembered by its line and reads what it shows itself: a move renders the two
// rows whose money it moves, a new selection only the names, and a drag nothing at all.
export const ArticleCell = React.memo(function ArticleCell({ line }: { line: LineId }) {
  const selected = useBoardState((state) => state.selected === line)
  const saved = useBoardState(({ notes }) => notes[line])
  const { send, mayEdit, nameOf, numberOf, archived } = useBoard()
  const [editing, setEditing] = React.useState<string | null>(null)
  const noteButton = React.useRef<HTMLButtonElement>(null)
  const note = saved?.trim() ?? ''
  const name = nameOf(line)
  const close = (save: boolean) => {
    if (save && editing !== null) send({ type: 'note', line, note: editing })
    setEditing(null)
  }
  return (
    <div className="flex items-start gap-1">
      <span className="mt-1.5 mr-2 grid size-5 shrink-0 place-items-center rounded-sm bg-(--article-on) text-11 text-ink-1 tabular-nums">
        {numberOf(line)}
      </span>
      <div className="min-w-0 flex-1">
        <Button
          variant="link"
          data-article
          aria-pressed={selected}
          onClick={() => send({ type: 'select', place: line })}
          className="block h-auto max-w-full rounded-sm px-0 py-1.5 text-left text-13 leading-5 font-medium break-words whitespace-normal text-ink-1 active:text-brand max-md:text-14 @max-[46rem]/articles:text-14"
        >
          {name}
        </Button>
        {archived(line) && (
          <p className="pb-1 text-12 text-warn">
            Статья в архиве: {mayEdit && 'уберите её, иначе '}черновик не сохранится
          </p>
        )}
        {editing !== null ? (
          <Input
            autoFocus
            aria-label={`Примечание: ${name}`}
            value={editing}
            onChange={(event) => setEditing(event.target.value)}
            onBlur={() => close(true)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== 'Escape') return
              event.preventDefault()
              close(event.key === 'Enter')
              requestAnimationFrame(() => noteButton.current?.focus())
            }}
            className="mb-1 h-7 text-12 @max-[46rem]/articles:h-11"
          />
        ) : note === '' ? null : mayEdit ? (
          <Button
            ref={noteButton}
            variant="link"
            size="sm"
            aria-label={`Примечание: ${name}. ${note}`}
            onClick={() => setEditing(note)}
            className="-mt-1 block h-auto max-w-full p-0 text-left text-12 font-normal break-words whitespace-normal text-ink-3 hover:text-ink-1"
          >
            {note}
          </Button>
        ) : (
          <p className="-mt-1 text-12 break-words text-ink-3">{note}</p>
        )}
      </div>
      {mayEdit && note === '' && editing === null && (
        <Button
          ref={noteButton}
          variant="ghost"
          size="icon-sm"
          aria-label={`Добавить примечание: ${name}`}
          title="Добавить примечание"
          onClick={() => setEditing('')}
          className={cn(
            'mt-0.5 text-ink-3 hover:text-ink-1 @max-[46rem]/articles:-mt-1.5 @max-[46rem]/articles:size-11',
            ON_ROW,
          )}
        >
          <MessageSquarePlusIcon aria-hidden />
        </Button>
      )}
      {mayEdit && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Убрать статью «${name}», её деньги вернутся в «${UNDISTRIBUTED}»`}
          title={`Убрать, деньги вернутся в «${UNDISTRIBUTED}»`}
          onClick={() => {
            document.getElementById('add-line')?.focus()
            send({ type: 'remove', line })
          }}
          className={cn(
            'mt-0.5 text-ink-3 hover:text-neg @max-[46rem]/articles:-mt-1.5 @max-[46rem]/articles:size-11',
            ON_ROW,
          )}
        >
          <Trash2Icon aria-hidden />
        </Button>
      )}
    </div>
  )
})

/** On a thin bar the light fills of the areas would not be seen: it has the mark's colour. */
const BAR = '[--slider-fill:var(--article-mark)]'

export const SliderCell = React.memo(function SliderCell({ line }: { line: LineId }) {
  const { drag, drop, send, total, mayEdit, money, step, pointerStep, nameOf, spendingOf } =
    useBoard()
  const amount = useBoardState(({ board }) => amountAt(board, line))
  const reach = useBoardState(({ board, source }) => reachOf(board, line, source))
  const slider = React.useRef<SliderHandle>(null)
  usePainter((live) =>
    slider.current?.paint(
      live === null
        ? null
        : {
            value: amountAt(live.exact, line),
            reach: reachOf(live.exact, line, live.state.source),
          },
    ),
  )
  const spending = spendingOf(line)
  const counted = spending === null ? 0n : countedOf(spending)
  if (!mayEdit) {
    return (
      <div className={cn('flex h-8 items-center *:w-full @max-[46rem]/articles:h-3', BAR)}>
        <SliderReadout value={amount} max={total} />
      </div>
    )
  }
  return (
    <Slider
      ref={slider}
      label={nameOf(line)}
      valueText={`${money.text(amount)}, ${shareText(amount, total)} %`}
      value={amount}
      max={total}
      step={step}
      pointerStep={pointerStep}
      reach={reach}
      mark={
        counted > 0n
          ? { value: counted, title: `Потрачено и обещано: ${money.text(counted)}` }
          : undefined
      }
      onDrag={(value, exact) =>
        drag({ type: 'set', line, amount: value }, { type: 'set', line, amount: exact })
      }
      onDragCancel={drop}
      onValueChange={(value) => send({ type: 'set', line, amount: value })}
      className={cn(
        'h-8 @max-[46rem]/articles:h-9 @max-[46rem]/articles:[&_[data-slot=slider-thumb]]:size-6 @max-[46rem]/articles:[&_[data-slot=slider-track]]:mx-3',
        BAR,
      )}
    />
  )
})

export const FieldCell = React.memo(function FieldCell({
  line,
  kind,
}: {
  line: LineId
  kind: 'amount' | 'share'
}) {
  const { store, send, total, mayEdit, money, nameOf } = useBoard()
  const input = React.useRef<HTMLInputElement>(null)
  const entry = useBoardState(({ refused }) => refused[line])
  const own = entry?.field === kind ? entry : undefined
  const shown = useLive(
    ({ state }) => {
      const now = amountAt(state.board, line)
      return kind === 'amount' ? money.field(now) : shareText(now, total)
    },
    (next) => {
      // A refused text stays in its field until the drag that answers it is done.
      if (input.current !== null) input.current.value = own?.typed ?? next
    },
  )
  if (!mayEdit) {
    return kind === 'amount' ? (
      <Amount size="s" text={`${shown}${MONEY_SPACE}${money.symbol}`} className="leading-8" />
    ) : (
      <span className="leading-8 tabular-nums">{shown} %</span>
    )
  }
  const commit = (typed: string) => {
    const { board, source } = store.get()
    const entry: Refused = { field: kind, typed }
    const asked = askedOf(entry, board.total, money.precision)
    if (asked !== null && setLineAmount(board, line, asked, source).ok) {
      send({ type: 'set', line, amount: asked })
      send({ type: 'refuse', line, refused: null })
    } else {
      send({ type: 'refuse', line, refused: entry })
    }
  }
  return (
    <>
      <SliderInput
        inputRef={input}
        label={`${kind === 'amount' ? 'Сумма' : 'Процент'}: ${nameOf(line)}`}
        value={shown}
        refused={own?.typed}
        suffix={kind === 'amount' ? money.symbol : '%'}
        onCommit={commit}
        onGiveUp={() => send({ type: 'refuse', line, refused: null })}
        describedBy={own === undefined ? undefined : `refusal-${line}`}
      />
      {own !== undefined && <Refusal line={line} refused={own} />}
    </>
  )
})

/** EARS-1007, 1009: what is missing, and the offer to take what is there. */
function Refusal({ line, refused }: { line: LineId; refused: Refused }) {
  const { send, money, nameOf } = useBoard()
  const board = useBoardState((state) => state.board)
  const source = useBoardState((state) => state.source)
  const asked = askedOf(refused, board.total, money.precision)
  const result = asked === null ? null : setLineAmount(board, line, asked, source)
  let message = 'Введите число.'
  let offer: { label: string; take: () => void } | null = null
  if (result?.ok) message = 'Теперь денег хватает: нажмите Enter в поле.'
  else if (result) {
    const { shortage } = result
    const words = shortageText(shortage, { name: nameOf, money: money.text })
    message = words.message
    if (shortage.offer !== null && words.offer !== null) {
      const move = shortage.offer
      offer = {
        label: words.offer,
        take: () => {
          send({ type: 'move', move })
          send({ type: 'select', place: line })
        },
      }
    }
  }
  return (
    <div
      id={`refusal-${line}`}
      role="alert"
      className={cn(
        'mt-1 rounded-sm bg-panel px-1.5 py-1 text-12 text-neg',
        // The column of percentages is narrow: the words go left of it, under the amount.
        refused.field === 'share'
          ? 'relative float-right -ml-72 w-max max-w-72 text-right'
          : 'text-left',
      )}
    >
      {message}
      {offer !== null && (
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'mt-1 flex text-ink-1 @max-[46rem]/articles:h-11',
            refused.field === 'share' && 'ml-auto',
          )}
          onClick={({ currentTarget }) => {
            // The button goes away with the refusal: the focus returns to the field it was about.
            currentTarget.closest('td')?.querySelector('input')?.focus()
            offer.take()
          }}
        >
          {offer.label}
        </Button>
      )}
    </div>
  )
}

export const isUnspent = (spending: ArticleMoneyView | null): spending is null =>
  spending === null ||
  (countedOf(spending) === 0n &&
    spending.spent.status === 'known' &&
    spending.promised.status === 'known')

/** Spent and promised, and the warning that refuses nothing (EARS-1012). */
export const SpendingCell = React.memo(function SpendingCell({ line }: { line: LineId }) {
  const { money, spendingOf } = useBoard()
  const amount = useBoardState(({ board }) => amountAt(board, line))
  const spending = spendingOf(line)
  if (isUnspent(spending)) return <span className="text-12 leading-8 text-ink-3">трат нет</span>
  const warning = articleWarning(amount, spending)
  return (
    <div className="text-12 leading-4 text-ink-2 tabular-nums">
      <div>потрачено {spendingText(spending.spent, money)}</div>
      <div>обещано {spendingText(spending.promised, money)}</div>
      {warning !== null && (
        <div className="mt-0.5 font-medium text-warn">
          <LiveText
            read={({ state }) => {
              const now = articleWarning(amountAt(state.board, line), spending)
              return now === null
                ? ''
                : `Не хватает ${now.atLeast ? 'не меньше ' : ''}${money.text(now.excess)}`
            }}
          />
        </div>
      )}
    </div>
  )
})
