'use client'

import { changeTotal, shareText } from '@/lib/finance/approval/moves'
import { totalWarning } from '@/lib/finance/approval/warnings'
import { Amount } from '@/ui/amount'
import { SliderInput } from '@/ui/slider'
import { cn } from '@/ui/utils'

import { parseAmount, undistributedOf, UNDISTRIBUTED } from '../board-view'

import { useBoard } from './board-context'

function Figure({
  label,
  text,
  note,
  tone,
  big = false,
}: {
  label: string
  text: string
  note: string
  tone?: 'warn' | 'pos'
  big?: boolean
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-px', big && 'max-md:col-span-full')}>
      <span className="text-12 text-ink-2">{label}</span>
      <Amount
        size={big ? 'xl' : 'l'}
        text={text}
        className={cn(
          'leading-8',
          tone === 'warn' && 'text-warn [&_span]:text-warn',
          tone === 'pos' && 'text-pos [&_span]:text-pos',
        )}
      />
      <span className="text-12 text-ink-2">{note}</span>
    </div>
  )
}

/** The three figures of the draft and its total, which only the author's own act changes. */
export function KeyFigures({ overallRest }: { overallRest: string | null }) {
  const { state, send, mayEdit, money } = useBoard()
  const { board, askedTotal } = state
  const rest = undistributedOf(board)
  const free = overallRest === null ? null : BigInt(overallRest)
  const over = totalWarning(board.total, free)
  const commit = (typed: string): boolean => {
    const amount = parseAmount(typed, money.precision)
    if (amount !== null && changeTotal(board, amount).ok) {
      send({ type: 'total', amount })
      return true
    }
    send({ type: 'ask-total', asked: amount ?? 'unreadable' })
    return false
  }
  let says: string | null = null
  if (askedTotal === 'unreadable') says = 'Введите сумму числом, например 1 200 000.'
  else if (askedTotal !== null) {
    const result = changeTotal(board, askedTotal)
    says = result.ok
      ? 'Теперь эта сумма подходит: нажмите Enter в поле.'
      : `В статьях уже ${money.text(result.distributed)}. Сначала верните ${money.text(result.toReturn)} в «${UNDISTRIBUTED}».`
  }
  return (
    <div className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap md:gap-x-8 min-[106.25rem]:gap-x-12">
      <Figure
        big
        label={UNDISTRIBUTED}
        text={money.text(rest)}
        tone={board.total === 0n ? undefined : rest === 0n ? 'pos' : 'warn'}
        note={
          board.total === 0n
            ? 'Общая сумма не задана'
            : rest === 0n
              ? 'Все деньги разложены по статьям'
              : `Из общей суммы ${money.text(board.total)}`
        }
      />
      <Figure
        label="Распределено"
        text={money.text(board.total - rest)}
        note={`${shareText(board.total - rest, board.total)} % от общей суммы`}
      />
      <Figure
        label="Свободно в общем лимите"
        text={free === null ? 'нет лимита' : money.text(free)}
        tone={over === null ? undefined : 'warn'}
        note={
          free === null
            ? 'Сравнить не с чем'
            : over === null
              ? 'Бюджет помещается'
              : `Бюджет больше свободного на ${money.text(over)}`
        }
      />
      <div className="col-span-full flex flex-col gap-[5px] md:ml-auto md:w-[200px] min-[106.25rem]:w-[260px]">
        <span className="text-12 text-ink-2">Общая сумма</span>
        {mayEdit ? (
          <SliderInput
            label="Общая сумма"
            value={money.field(board.total)}
            suffix={money.symbol}
            onCommit={commit}
            onTyping={() => {
              if (askedTotal !== null) send({ type: 'ask-total', asked: null })
            }}
            describedBy={says === null ? undefined : 'refusal-total'}
            className="h-11 md:h-[38px] [&_input]:text-left [&_input]:text-20 [&_input]:font-medium"
          />
        ) : (
          <Amount size="l" text={money.text(board.total)} />
        )}
      </div>
      {says !== null && (
        <p
          id="refusal-total"
          role="alert"
          className="col-span-full text-13 text-neg md:w-full md:text-right"
        >
          {says}
        </p>
      )}
    </div>
  )
}
