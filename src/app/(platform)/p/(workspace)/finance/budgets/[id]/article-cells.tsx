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
import { Slider, SliderInput, SliderReadout } from '@/ui/slider'
import { cn } from '@/ui/utils'

import {
  amountAt,
  askedOf,
  countedOf,
  spendingText,
  UNDISTRIBUTED,
  type Refused,
} from '../board-view'

import { useBoard } from './board-context'

/** Quiet until its row is in hand; always there on a touch screen. */
const ON_ROW = 'md:opacity-0 md:group-focus-within/line:opacity-100 md:group-hover/line:opacity-100'

export function ArticleCell({ line }: { line: LineId }) {
  const { state, send, mayEdit, nameOf, numberOf, archived } = useBoard()
  const [editing, setEditing] = React.useState<string | null>(null)
  const noteButton = React.useRef<HTMLButtonElement>(null)
  const note = state.notes[line]?.trim() ?? ''
  const name = nameOf(line)
  const close = (save: boolean) => {
    if (save && editing !== null) send({ type: 'note', line, note: editing })
    setEditing(null)
  }
  return (
    <div className="flex items-start gap-1">
      <span className="mt-1.5 mr-2 grid size-5 shrink-0 place-items-center rounded-sm bg-(--article) text-11 text-ink-1 tabular-nums">
        {numberOf(line)}
      </span>
      <div className="min-w-0 flex-1">
        <Button
          variant="link"
          aria-pressed={state.selected === line}
          onClick={() => send({ type: 'select', place: line })}
          className="block h-auto max-w-full rounded-sm px-0 py-1.5 text-left text-13 leading-5 font-medium break-words whitespace-normal text-ink-1 active:text-brand max-md:text-14"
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
            className="mb-1 h-7 text-12 max-md:h-11"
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
          className={cn('mt-0.5 text-ink-3 hover:text-ink-1 max-md:-mt-1.5 max-md:size-11', ON_ROW)}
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
          className={cn('mt-0.5 text-ink-3 hover:text-neg max-md:-mt-1.5 max-md:size-11', ON_ROW)}
        >
          <Trash2Icon aria-hidden />
        </Button>
      )}
    </div>
  )
}

// Some of the fills are close to the panel: on a thin bar a darker edge of the same hue shows
// where the amount ends.
const FILL = cn(
  '[--slider-fill:var(--article)]',
  '[&_[data-slot=slider-range]]:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--article)_55%,var(--ink-1))]',
)

export function SliderCell({ line }: { line: LineId }) {
  const { state, send, mayEdit, money, step, nameOf, spendingOf } = useBoard()
  const { board, source } = state
  const amount = amountAt(board, line)
  const spending = spendingOf(line)
  const counted = spending === null ? 0n : countedOf(spending)
  if (!mayEdit) {
    return (
      <div className={cn('flex h-8 items-center *:w-full max-md:h-3', FILL)}>
        <SliderReadout value={amount} max={board.total} />
      </div>
    )
  }
  return (
    <Slider
      label={nameOf(line)}
      valueText={`${money.text(amount)}, ${shareText(amount, board.total)} %`}
      value={amount}
      max={board.total}
      step={step}
      reach={reachOf(board, line, source)}
      mark={
        counted > 0n
          ? { value: counted, title: `Потрачено и обещано: ${money.text(counted)}` }
          : undefined
      }
      onValueChange={(value) => send({ type: 'set', line, amount: value })}
      onValueCommit={() => send({ type: 'settle' })}
      className={cn(
        'h-8 max-md:h-9 max-md:[&_[data-slot=slider-thumb]]:size-6 max-md:[&_[data-slot=slider-track]]:mx-3',
        FILL,
      )}
    />
  )
}

export function FieldCell({ line, kind }: { line: LineId; kind: 'amount' | 'share' }) {
  const { state, send, mayEdit, money, nameOf } = useBoard()
  const { board, source } = state
  const amount = amountAt(board, line)
  const shown = kind === 'amount' ? money.field(amount) : shareText(amount, board.total)
  if (!mayEdit) {
    return kind === 'amount' ? (
      <Amount size="s" text={money.text(amount)} className="leading-8" />
    ) : (
      <span className="leading-8 tabular-nums">{shown} %</span>
    )
  }
  const commit = (typed: string) => {
    const entry: Refused = { field: kind, typed }
    const asked = askedOf(entry, board.total, money.precision)
    if (asked !== null && setLineAmount(board, line, asked, source).ok) {
      send({ type: 'set', line, amount: asked })
      send({ type: 'settle' })
      send({ type: 'refuse', line, refused: null })
    } else {
      send({ type: 'refuse', line, refused: entry })
    }
  }
  const entry = state.refused[line]
  const own = entry?.field === kind ? entry : undefined
  return (
    <>
      <SliderInput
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
}

/** EARS-1007, 1009: what is missing, and the offer to take what is there. */
function Refusal({ line, refused }: { line: LineId; refused: Refused }) {
  const { state, send, money, nameOf } = useBoard()
  const asked = askedOf(refused, state.board.total, money.precision)
  const result = asked === null ? null : setLineAmount(state.board, line, asked, state.source)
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
          className={cn('mt-1 flex text-ink-1 max-md:h-11', refused.field === 'share' && 'ml-auto')}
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

/** Spent and promised, and the warning that refuses nothing (EARS-1012). */
export function SpendingCell({ line }: { line: LineId }) {
  const { state, money, spendingOf } = useBoard()
  const spending = spendingOf(line)
  const nothing =
    spending === null ||
    (countedOf(spending) === 0n &&
      spending.spent.status === 'known' &&
      spending.promised.status === 'known')
  if (nothing) return <span className="text-12 leading-8 text-ink-3">трат нет</span>
  const warning = articleWarning(amountAt(state.board, line), spending)
  return (
    <div className="text-12 leading-4 text-ink-2 tabular-nums">
      <div>потрачено {spendingText(spending.spent, money)}</div>
      <div>обещано {spendingText(spending.promised, money)}</div>
      {warning !== null && (
        <div className="mt-0.5 font-medium text-warn">
          Не хватает {warning.atLeast ? 'не меньше ' : ''}
          {money.text(warning.excess)}
        </div>
      )}
    </div>
  )
}
