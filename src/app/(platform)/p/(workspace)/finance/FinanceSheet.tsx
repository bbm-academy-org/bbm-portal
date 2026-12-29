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

/**
 * The record a sheet is about, kept while the sheet slides away: its screen drops the
 * selection at once, and without this the exit animation would show an empty panel.
 */
export function useLastShown<T>(value: T | null): T | null {
  const [shown, setShown] = React.useState(value)
  if (value !== null && value !== shown) setShown(value)
  return value ?? shown
}

// The kit's `data-[side=right]:sm:max-w-sm` outranks a bare `sm:max-w-*` (#702), so a
// width is set on the same variant.
const WIDTH = {
  /** A register: room for its amount columns, a step wider where the screen has it. */
  records: 'data-[side=right]:sm:max-w-[45rem] data-[side=right]:min-[120rem]:max-w-[52rem]',
  /** One record read in full: two facts abreast, a step wider on the 2560 px screen. */
  details: 'data-[side=right]:sm:max-w-[36rem] data-[side=right]:min-[120rem]:max-w-[44rem]',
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
  onInteractOutside,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** For a form that a click beside the sheet must not close: prevent the event. */
  onInteractOutside?: React.ComponentProps<typeof SheetContent>['onInteractOutside']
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
        onInteractOutside={onInteractOutside}
        showCloseButton={false}
        className={cn('gap-0 data-[side=right]:w-full', WIDTH[width])}
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}

/**
 * The title, one quiet line of what it counts, then (`children`) the sheet's own figure.
 * A sheet about ONE record names it above the title instead (`lead`: number and state),
 * and its title, the author's own words, steps down to body size. The head does not
 * scroll: a text of any length is shortened by the caller and read in full in the body.
 */
export function FinanceSheetHead({
  title,
  description,
  lead,
  children,
}: {
  title: React.ReactNode
  children?: React.ReactNode
} & (
  | { description: React.ReactNode; lead?: undefined }
  | { lead: React.ReactNode; description?: undefined }
)) {
  return (
    <div className="relative border-b border-line px-5 pt-4 pb-4">
      {lead === undefined ? null : (
        <SheetDescription className="mb-1.5 flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 pr-10 text-13 text-ink-2">
          {lead}
        </SheetDescription>
      )}
      <SheetTitle
        className={cn(
          'font-semibold break-words text-ink-1',
          lead === undefined ? 'pr-10 text-20 tracking-[-0.01em]' : 'text-16 text-pretty',
        )}
      >
        {title}
      </SheetTitle>
      {lead === undefined ? (
        <SheetDescription className="pr-10 text-12 text-pretty text-ink-3">
          {description}
        </SheetDescription>
      ) : null}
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

/**
 * The actions, the primary one last at the right edge; on a phone they share the width,
 * and where they do not fit one line the primary takes the top one. `note` says what
 * stands between the reader and the act, beside the button it explains.
 */
export function FinanceSheetFoot({
  note,
  children,
}: {
  note?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-x-6 gap-y-2 border-t border-line px-5 py-3 sm:flex-row sm:items-center">
      {note}
      <div className="flex flex-wrap-reverse gap-2 *:flex-1 sm:ml-auto sm:flex-wrap sm:justify-end sm:*:flex-none only:sm:ml-0 only:sm:flex-1">
        {children}
      </div>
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
