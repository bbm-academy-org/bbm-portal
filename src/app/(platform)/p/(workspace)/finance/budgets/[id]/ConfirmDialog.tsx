'use client'

import React from 'react'

import { Alert, AlertDescription } from '@/ui/alert'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/ui/alert-dialog'
import { Button } from '@/ui/button'

import { useReturnFocus } from '../../FinanceSheet'

/**
 * An act that asks first. It stays open while the server answers and keeps its refusal:
 * `onConfirm` returns the refusal, null when it was done, undefined when it was done and
 * the page is being left, and false when it was refused at a field of `children`, which says why.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirm,
  busyText,
  cancel,
  destructive = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: React.ReactNode
  children?: React.ReactNode
  confirm: string
  busyText: string
  cancel: string
  destructive?: boolean
  onConfirm: () => Promise<React.ReactNode>
}) {
  const focus = useReturnFocus()
  const [busy, setBusy] = React.useState(false)
  const [refusal, setRefusal] = React.useState<React.ReactNode>(null)
  const show = (next: boolean) => {
    if (busy) return
    setRefusal(null)
    onOpenChange(next)
  }
  async function run() {
    setBusy(true)
    setRefusal(null)
    const said = await onConfirm()
    if (said === undefined) return
    setBusy(false)
    if (said === null) onOpenChange(false)
    else if (said !== false) setRefusal(said)
  }
  return (
    <AlertDialog open={open} onOpenChange={show}>
      <AlertDialogContent
        {...focus}
        className="gap-0 rounded-lg p-0 data-[size=default]:max-w-[calc(100%-2rem)] data-[size=default]:sm:max-w-[28rem]"
      >
        <AlertDialogHeader className="place-items-start gap-1 px-5 pt-4 pb-4 text-left">
          <AlertDialogTitle className="max-w-full text-16 font-semibold break-words text-ink-1">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-13 text-ink-2">
            {description}
          </AlertDialogDescription>
          {children}
          {refusal !== null && (
            <Alert variant="destructive" className="mt-2">
              <AlertDescription>{refusal}</AlertDescription>
            </Alert>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter className="m-0 rounded-b-lg border-line bg-transparent px-5 py-3">
          <AlertDialogCancel size="sm" className="max-md:h-11" disabled={busy}>
            {cancel}
          </AlertDialogCancel>
          {/* Not AlertDialogAction: that one closes the dialog before the server answers. */}
          <Button
            variant={destructive ? 'destructive' : 'default'}
            size="sm"
            className="max-md:h-11"
            disabled={busy}
            onClick={() => void run()}
          >
            {busy ? busyText : confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
