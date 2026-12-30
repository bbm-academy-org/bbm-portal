'use client'

import { XIcon } from 'lucide-react'

import { Button } from '@/ui/button'

import { FinanceSheet, FinanceSheetBody, FinanceSheetHead } from '../FinanceSheet'

/**
 * What a form of the register stands in (spec 736 EARS-919): the right column beside the
 * list, or a sheet over it where there is no room for a third column. The acts stay in
 * sight under a long form in both.
 */
export function PanelFrame({
  wide,
  label,
  title,
  lead = null,
  busy = false,
  onClose,
  foot,
  children,
}: {
  wide: boolean
  label: string
  title: string
  lead?: string | null
  busy?: boolean
  onClose: () => void
  foot: React.ReactNode
  children: React.ReactNode
}) {
  if (!wide) {
    return (
      <FinanceSheet open onOpenChange={(open) => !open && onClose()} width="form">
        <FinanceSheetHead title={title} lead={lead ?? 'Операция без заявки'} />
        <FinanceSheetBody aria-busy={busy}>{children}</FinanceSheetBody>
        <div className="border-t border-line px-5 py-3">{foot}</div>
      </FinanceSheet>
    )
  }
  return (
    <aside
      aria-label={label}
      aria-busy={busy}
      className="sticky top-3 hidden max-h-[calc(100vh-24px)] flex-col rounded-lg border border-line bg-panel min-[106.25rem]:flex"
    >
      <div className="flex items-start gap-1 px-4 pt-3 pb-3">
        <div className="min-w-0 flex-1">
          {lead !== null && <p className="text-12 text-ink-3">{lead}</p>}
          <h2 className="text-16 font-semibold break-words text-ink-1">{title}</h2>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Закрыть форму" onClick={onClose}>
          <XIcon />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
      <div className="border-t border-line px-4 py-3">{foot}</div>
    </aside>
  )
}
