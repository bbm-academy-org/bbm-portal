'use client'

import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'

import { changeTotal, shareText } from '@/lib/finance/approval/moves'
import { totalWarning } from '@/lib/finance/approval/warnings'
import { Amount } from '@/ui/amount'
import { SliderInput } from '@/ui/slider'
import { cn } from '@/ui/utils'

import { parseAmount, undistributedOf, UNDISTRIBUTED } from '../board-view'

import { useBoard, useBoardState } from './board-context'

const Figure = React.memo(function Figure({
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
          // 36 px and its line, as the accepted draft sets its first figure.
          big ? 'h-[42px] text-4xl leading-[42px]' : 'h-8 leading-8',
          tone === 'warn' && 'text-warn [&_span]:text-warn',
          tone === 'pos' && 'text-pos [&_span]:text-pos',
        )}
      />
      <span className="text-12 text-ink-2">{note}</span>
    </div>
  )
})

/** The two figures that a move between the articles and «Не распределено» changes. */
function Distribution() {
  const { total, money } = useBoard()
  const rest = useBoardState(({ board }) => undistributedOf(board))
  return (
    <>
      <Figure
        big
        label={UNDISTRIBUTED}
        text={money.text(rest)}
        tone={total === 0n ? undefined : rest === 0n ? 'pos' : 'warn'}
        note={
          total === 0n
            ? 'Общая сумма не задана'
            : rest === 0n
              ? 'Все деньги разложены по статьям'
              : `Из общей суммы ${money.text(total)}`
        }
      />
      <Figure
        label="Распределено"
        text={money.text(total - rest)}
        note={`${shareText(total - rest, total)} % от общей суммы`}
      />
    </>
  )
}

/** The three figures of the draft and its total, which only the author's own act changes. */
export const KeyFigures = React.memo(function KeyFigures({
  overallRest,
}: {
  overallRest: string | null
}) {
  const { store, send, total, mayEdit, money } = useBoard()
  const refusedTotal = useBoardState((state) => state.refusedTotal)
  // Only a refusal is counted of the amounts; without one they are not even read.
  const refusedOf = useBoardState((state) => (state.refusedTotal === null ? null : state.board))
  const free = overallRest === null ? null : BigInt(overallRest)
  const over = totalWarning(total, free)
  const commit = (typed: string) => {
    const amount = parseAmount(typed, money.precision)
    if (amount !== null && changeTotal(store.get().board, amount).ok)
      send({ type: 'total', amount })
    else send({ type: 'refuse-total', typed })
  }
  let says: string | null = null
  const asked = refusedTotal === null ? null : parseAmount(refusedTotal, money.precision)
  if (refusedTotal !== null && asked === null) {
    says = 'Введите сумму числом, например 1 200 000.'
  } else if (asked !== null && refusedOf !== null) {
    const result = changeTotal(refusedOf, asked)
    says = result.ok
      ? 'Теперь эта сумма подходит: нажмите Enter в поле.'
      : `В статьях уже ${money.text(result.distributed)}. Сначала верните ${money.text(result.toReturn)} в «${UNDISTRIBUTED}».`
  }
  return (
    <div className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap md:gap-x-8 min-[106.25rem]:gap-x-12">
      <Distribution />
      <Figure
        label="Свободно в общем лимите"
        text={free === null ? 'нет лимита' : money.text(free)}
        note={
          free === null
            ? 'Сравнить не с чем'
            : over === null
              ? 'Бюджет помещается'
              : 'Бюджет не помещается'
        }
      />
      <div className="col-span-full flex flex-col gap-[5px] md:ml-auto md:w-[200px] min-[106.25rem]:w-[260px]">
        <span className="text-12 text-ink-2">Общая сумма</span>
        {mayEdit ? (
          <SliderInput
            label="Общая сумма"
            value={money.field(total)}
            suffix={money.symbol}
            onCommit={commit}
            refused={refusedTotal ?? undefined}
            onGiveUp={() => send({ type: 'refuse-total', typed: null })}
            describedBy={says === null ? undefined : 'refusal-total'}
            className="h-11 md:h-[38px] [&_input]:text-left [&_input]:text-20 [&_input]:font-medium"
          />
        ) : (
          <Amount size="l" text={money.text(total)} />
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
      {/* A filled line of its own: amber text alone is the everyday «Не распределено». */}
      <div role="status" className="contents">
        {over !== null && (
          <p className="col-span-full flex items-start gap-2.5 rounded-md border border-warn-line bg-warn-tint px-3 py-2 text-14 text-ink-1 md:w-full">
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />
            <span>
              <span className="font-semibold">
                Бюджет больше свободного в общем лимите на {money.text(over)}.
              </span>{' '}
              Черновик сохранить можно.
            </span>
          </p>
        )}
      </div>
    </div>
  )
})
