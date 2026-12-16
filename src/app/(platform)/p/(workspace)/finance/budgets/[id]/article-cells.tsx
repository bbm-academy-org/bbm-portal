'use client'

import { Trash2Icon } from 'lucide-react'
import React from 'react'

import {
  amountOfPercentage,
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
import { Slider, SliderInput } from '@/ui/slider'
import { cn } from '@/ui/utils'

import {
  amountAt,
  countedOf,
  parseAmount,
  spendingText,
  UNDISTRIBUTED,
  widthOf,
  type Asked,
} from '../board-view'

import { useBoard } from './board-context'

/** Quiet until its row is in hand; always there on a touch screen. */
const ON_ROW = 'md:opacity-0 md:group-focus-within/line:opacity-100 md:group-hover/line:opacity-100'

export function ArticleCell({ line }: { line: LineId }) {
  const { state, send, mayEdit, nameOf, numberOf } = useBoard()
  const [editing, setEditing] = React.useState<string | null>(null)
  const noteButton = React.useRef<HTMLButtonElement>(null)
  const note = state.notes[line]?.trim() ?? ''
  const name = nameOf(line)
  const close = (save: boolean) => {
    if (save && editing !== null) send({ type: 'note', line, note: editing })
    setEditing(null)
  }
  return (
    <div className="flex items-start gap-3">
      <span className="w-4 shrink-0 text-ink-3 tabular-nums">{numberOf(line)}</span>
      <div className="min-w-0 flex-1">
        {/* primitives-first-ok: the name selects the article in all three views and reads as text */}
        <button
          type="button"
          aria-pressed={state.selected === line}
          onClick={() => send({ type: 'select', place: line })}
          className="block max-w-full rounded-sm text-left font-medium break-words text-ink-1 underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:text-brand max-md:text-14"
        >
          {name}
        </button>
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
            className="mt-0.5 h-7 text-12 max-md:h-11"
          />
        ) : mayEdit ? (
          <Button
            ref={noteButton}
            variant="link"
            size="sm"
            aria-label={
              note === '' ? `Добавить примечание: ${name}` : `Примечание: ${name}. ${note}`
            }
            onClick={() => setEditing(note)}
            className={cn(
              'block h-auto max-w-full p-0 text-left text-12 font-normal break-words whitespace-normal text-ink-3 hover:text-ink-1',
              note === '' && ON_ROW,
            )}
          >
            {note === '' ? 'Добавить примечание' : note}
          </Button>
        ) : (
          note !== '' && <p className="text-12 break-words text-ink-3">{note}</p>
        )}
      </div>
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
          className={cn('text-ink-3 hover:text-neg max-md:size-11', ON_ROW)}
        >
          <Trash2Icon aria-hidden />
        </Button>
      )}
    </div>
  )
}

export function SliderCell({ line }: { line: LineId }) {
  const { state, send, mayEdit, money, step, nameOf, spendingOf } = useBoard()
  const { board, source } = state
  const amount = amountAt(board, line)
  const spending = spendingOf(line)
  const counted = spending === null ? 0n : countedOf(spending)
  if (!mayEdit) {
    return (
      <div
        aria-hidden
        className="relative h-1.5 rounded-full bg-sunken ring-1 ring-line ring-inset"
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-series-1"
          style={{ width: `${widthOf(amount, board.total)}%` }}
        />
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
      className="max-md:h-9 max-md:[&_[data-slot=slider-thumb]]:size-6 max-md:[&_[data-slot=slider-track]]:mx-3"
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
      <Amount size="s" text={money.text(amount)} />
    ) : (
      <span className="tabular-nums">{shown} %</span>
    )
  }
  const commit = (typed: string): boolean => {
    const asked =
      kind === 'amount'
        ? parseAmount(typed, money.precision)
        : amountOfPercentage(board.total, typed)
    if (asked !== null && setLineAmount(board, line, asked, source).ok) {
      send({ type: 'set', line, amount: asked })
      send({ type: 'settle' })
      send({ type: 'ask', line, asked: null })
      return true
    }
    send({ type: 'ask', line, asked: asked ?? 'unreadable' })
    return false
  }
  const asked = state.asked[line]
  return (
    <>
      <SliderInput
        label={`${kind === 'amount' ? 'Сумма' : 'Процент'}: ${nameOf(line)}`}
        value={shown}
        suffix={kind === 'amount' ? money.symbol : '%'}
        onCommit={commit}
        onTyping={() => {
          if (asked !== undefined) send({ type: 'ask', line, asked: null })
        }}
        describedBy={asked === undefined ? undefined : `refusal-${line}`}
      />
      {kind === 'amount' && asked !== undefined && <Refusal line={line} asked={asked} />}
    </>
  )
}

/** EARS-1007, 1009: what is missing, and the offer to take what is there. */
function Refusal({ line, asked }: { line: LineId; asked: Asked }) {
  const { state, send, money, nameOf } = useBoard()
  const result =
    asked === 'unreadable' ? null : setLineAmount(state.board, line, asked, state.source)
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
      className="mt-1 rounded-sm bg-panel px-1.5 py-1 text-left text-12 text-neg"
    >
      {message}
      {offer !== null && (
        <Button
          variant="outline"
          size="sm"
          className="mt-1 flex text-ink-1 max-md:h-11"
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
  if (nothing) return <span className="text-12 text-ink-3">трат нет</span>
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
