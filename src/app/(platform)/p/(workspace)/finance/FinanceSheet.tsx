'use client'

import { XIcon } from 'lucide-react'
import React from 'react'

import { Button } from '@/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from '@/ui/sheet'
import { cn } from '@/ui/utils'

/**
 * Focus goes back to the control that opened the overlay. Radix only does so for
 * its own `Trigger`; the finance overlays open from state (a ranked bar, a table
 * row), and without this a keyboard reader lands on the top of the page. A sheet
 * that stands in for another one (details, then its edit form) opens from a control
 * that is already gone: its screen remembers the first opener and passes it in.
 */
export function useReturnFocus(first?: React.RefObject<HTMLElement | null>) {
  const opener = React.useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault()
      ;(first?.current ?? opener.current)?.focus()
    },
  }
}

// The kit's `data-[side=right]:sm:max-w-sm` outranks a bare `sm:max-w-*` (#702), so a
// width is set on the same variant.
const WIDTH = {
  /** A register: room for its amount columns, a step wider where the screen has it. */
  records: 'data-[side=right]:sm:max-w-[45rem] data-[side=right]:min-[120rem]:max-w-[52rem]',
  form: 'data-[side=right]:sm:max-w-[30rem]',
} as const

/**
 * The side sheet of the finance pages in the `/p` language (#728): a fixed head
 * and footer with the content scrolling between them, full width on a phone.
 * Compose it of `FinanceSheetHead`, `FinanceSheetBody` and `FinanceSheetFoot`.
 */
export function FinanceSheet({
  open,
  onOpenChange,
  width,
  opener,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  width: keyof typeof WIDTH
  /** The control the focus goes back to, when the sheet opened from another sheet. */
  opener?: React.RefObject<HTMLElement | null>
  children: React.ReactNode
}) {
  const focus = useReturnFocus(opener)
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        {...focus}
        showCloseButton={false}
        className={cn('gap-0 data-[side=right]:w-full', WIDTH[width])}
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}

/** The title, one quiet line of what it counts, then (`children`) the sheet's own figure. */
export function FinanceSheetHead({
  title,
  description,
  children,
}: {
  title: React.ReactNode
  description: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="relative border-b border-line px-5 pt-4 pb-4">
      <SheetTitle className="pr-10 text-20 font-semibold tracking-[-0.01em] break-words text-ink-1">
        {title}
      </SheetTitle>
      <SheetDescription className="pr-10 text-12 text-pretty text-ink-3">
        {description}
      </SheetDescription>
      {children}
      <SheetClose asChild>
        <Button variant="ghost" size="icon-sm" className="absolute top-3.5 right-3.5">
          <XIcon />
          <span className="sr-only">Закрыть</span>
        </Button>
      </SheetClose>
    </div>
  )
}

export function FinanceSheetBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-4', className)} {...props} />
}

/** The actions, the primary one last at the right edge; on a phone they share the width. */
export function FinanceSheetFoot({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex gap-2 border-t border-line px-5 py-3 *:flex-1 sm:justify-end sm:*:flex-none">
      {children}
    </div>
  )
}

/**
 * The List block (`DataTable`) set in the language: no frame of its own inside a
 * panel or a sheet, quiet 12 px heads, 13 px cells on the panel's own text edge.
 */
export const LEDGER_TABLE = cn(
  '[&>div>div]:rounded-none [&>div>div]:border-0 [&_table]:text-13',
  '[&_th]:h-8 [&_th]:text-12 [&_th]:font-normal [&_th]:text-ink-3',
  '[&_td]:py-2.5 [&_:is(th,td):first-child]:pl-0 [&_:is(th,td):last-child]:pr-0',
  '[&_tfoot]:border-line-strong [&_tfoot]:bg-transparent [&_tfoot_tr]:hover:bg-transparent',
)
