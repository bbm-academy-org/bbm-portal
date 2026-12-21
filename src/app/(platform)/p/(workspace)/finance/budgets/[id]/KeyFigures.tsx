'use client'

import { TriangleAlertIcon } from 'lucide-react'
import React from 'react'

import { changeTotal, shareText } from '@/lib/finance/approval/moves'
import { totalWarning } from '@/lib/finance/approval/warnings'
import { Amount } from '@/ui/amount'
import { SliderInput } from '@/ui/slider'
import { cn } from '@/ui/utils'

import { parseAmount, undistributedOf, UNDISTRIBUTED } from '../board-view'

import { useBoard, useBoardState, useLive } from './board-context'

type FigureText = { text: string; note: React.ReactNode; tone?: 'warn' | 'pos' | 'neg' }

export function Figure({
  label,
  text,
  note,
  tone,
  big = false,
  words = false,
  ref,
}: FigureText & {
  label: string
  big?: boolean
  /** The text is no amount: «21 декабря» has no symbol to draw apart. */
  words?: boolean
  ref?: React.Ref<HTMLDivElement>
}) {
  return (
    <div
      ref={ref}
      data-tone={tone}
      className={cn('group/figure flex min-w-0 flex-col gap-px', big && 'max-md:col-span-full')}
    >
      <span className="text-12 text-ink-2">{label}</span>
      {words ? (
        <span className="h-8 text-20 leading-8 font-medium tracking-[-0.01em] whitespace-nowrap tabular-nums">
          {text}
        </span>
      ) : (
        <Amount
          size={big ? 'xl' : 'l'}
          text={text}
          className={cn(
            // 36 px and its line, as the accepted draft sets its first figure.
            big ? 'h-[42px] text-4xl leading-[42px]' : 'h-8 leading-8',
            'group-data-[tone=warn]/figure:text-warn group-data-[tone=warn]/figure:[&_span]:text-warn',
            'group-data-[tone=pos]/figure:text-pos group-data-[tone=pos]/figure:[&_span]:text-pos',
            'group-data-[tone=neg]/figure:text-neg group-data-[tone=neg]/figure:[&_span]:text-neg',
          )}
        />
      )}
      <span className="text-12 text-ink-2">{note}</span>
    </div>
  )
}

/** The row the figures of a draft, a vote and a result stand in. */
export const FIGURES =
  'grid grid-cols-2 items-start gap-3 md:flex md:flex-wrap md:items-end md:gap-x-8 min-[106.25rem]:gap-x-12'

/** One of the two figures that a move between the articles and «Не распределено» changes. */
function LiveFigure({
  label,
  big,
  of,
}: {
  label: string
  big?: boolean
  of: (rest: bigint) => FigureText & { note: string }
}) {
  const { money } = useBoard()
  const ref = React.useRef<HTMLDivElement>(null)
  const rest = useLive(
    ({ state }) => undistributedOf(state.board),
    (next) => {
      if (ref.current === null) return
      const { text, note, tone } = of(next)
      const [, amount, under] = ref.current.children
      // The amount stands before its symbol, which `Amount` draws apart.
      amount!.firstChild!.nodeValue = text.slice(0, -money.symbol.length).trimEnd()
      under!.textContent = note
      if (tone === undefined) delete ref.current.dataset.tone
      else ref.current.dataset.tone = tone
    },
  )
  return <Figure ref={ref} label={label} big={big} {...of(rest)} />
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
    <div className={FIGURES}>
      <LiveFigure
        big
        label={UNDISTRIBUTED}
        of={(rest) => ({
          text: money.text(rest),
          tone: total === 0n ? undefined : rest === 0n ? 'pos' : 'warn',
          note:
            total === 0n
              ? 'Общая сумма не задана'
              : rest === 0n
                ? 'Все деньги разложены по статьям'
                : `Из общей суммы ${money.text(total)}`,
        })}
      />
      <LiveFigure
        label="Распределено"
        of={(rest) => ({
          text: money.text(total - rest),
          note: `${shareText(total - rest, total)} % от общей суммы`,
        })}
      />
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
