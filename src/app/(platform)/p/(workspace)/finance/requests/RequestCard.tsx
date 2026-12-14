'use client'

import React from 'react'

import { Amount } from '@/ui/amount'
import { KpiChip } from '@/ui/kpi-tile'
import { cn } from '@/ui/utils'

import { formatDate } from './constants'
import type { RequestBoardItem } from './request-board-contract'
import { canDragRequest, requestCardFlags, requestPurposeLabel } from './request-board-model'
import { formatOriginalMoney } from './request-queue-model'

/**
 * One intake item on the board.
 *
 * COMPOSITION. The design source puts the AMOUNT first and largest, and everything
 * else under it in one falling weight — that is the reading order of a person
 * deciding whether to open the card, and it is kept: money, what it is for,
 * who and where, then the flags that would change the decision.
 *
 * IT IS A CONTROL, so it carries a control's states — the kit's `cursor-pointer`
 * base rule reaches it through `data-bbm-ui`, and hover / focus-visible are
 * written here because a `<div role="button">` gets neither for free. Keyboard
 * opens it with Enter and Space, which is what makes the board usable without a
 * pointer at all: dragging is an ACCELERATOR here, never the only way to act
 * (every act also lives in the sheet).
 */
export function RequestCard({
  request,
  precision,
  canApprove,
  onOpen,
}: {
  request: RequestBoardItem
  precision: number
  canApprove: boolean
  onOpen: () => void
}) {
  const draggable = canDragRequest(request, canApprove)
  const flags = requestCardFlags(request)
  const archived = request.status === 'posted' || request.status === 'refused'
  const money = formatOriginalMoney(request.amount, request.currency, precision)

  return (
    // interaction-states-ok: the hover and focus-visible treatments are on this
    // element's own className below; it is a role="button" div because the whole
    // card is the target, and a kit Button cannot carry a four-line body.
    <div
      role="button"
      tabIndex={0}
      aria-label={`Заявка №${request.id} — ${money}`}
      draggable={draggable}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', String(request.id))
        event.dataTransfer.effectAllowed = 'move'
      }}
      className={cn(
        // `select-none` UNCONDITIONALLY: Chromium suppresses text selection
        // inside a `[draggable="true"]` subtree and nowhere else, so without
        // this a card the reader cannot drag answers a press-and-drag with a
        // selection of its own body — which is what the owner saw and read as
        // «drag does not work» (#388). A card is a control; its text is never
        // the thing being selected.
        'flex min-w-0 flex-col gap-1 rounded-md border border-line bg-panel px-3 py-2.5 text-left transition-colors select-none',
        'hover:border-line-strong hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:bg-hover',
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      )}
    >
      <span className="flex items-baseline justify-between gap-2">
        <Amount
          text={money}
          className={cn('text-16 font-semibold', archived ? 'text-ink-2' : 'text-ink-1')}
        />
        <span className="text-12 text-ink-3 tabular-nums">№{request.id}</span>
      </span>
      {request.note ? (
        <span
          title={request.note}
          className={cn('line-clamp-3 text-13 break-words', archived ? 'text-ink-2' : 'text-ink-1')}
        >
          {request.note}
        </span>
      ) : null}
      {/* A purpose that is only PROPOSED is named WITH its text (#480), the
          same line the row and the sheet read from `requestPurposeLabel`. */}
      {request.purpose === null && request.proposal ? (
        <span className="text-13 text-ink-2">{requestPurposeLabel(request)}</span>
      ) : null}
      <span className="text-12 text-ink-3">
        {[request.createdByName, request.project.name, request.product?.name]
          .filter(Boolean)
          .join(' · ')}
      </span>
      {/* A pre-spend request has no money date (EARS-533) and the card says so
          in words — printing «—» where a date belongs would read as a value. */}
      <span className="text-12 text-ink-3">
        {request.status === 'posted' && request.operation
          ? `операция в реестре · ${formatDate(request.operation.occurredOn)}`
          : request.occurredOn === null
            ? 'деньги ещё не двигались'
            : formatDate(request.occurredOn)}
      </span>
      {request.refusalReason ? (
        <span className="text-12 break-words text-ink-2">
          {request.decidedByName ? `${request.decidedByName}: ` : ''}«{request.refusalReason}»
        </span>
      ) : null}
      {flags.length > 0 ? (
        <span className="mt-auto flex flex-wrap gap-1 pt-1">
          {flags.map((flag) => (
            <KpiChip key={flag.id} tone={flag.tone === 'warning' && !archived ? 'warn' : 'neutral'}>
              {flag.label}
            </KpiChip>
          ))}
        </span>
      ) : null}
    </div>
  )
}
