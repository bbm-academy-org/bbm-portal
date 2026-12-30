'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { ConfirmDialog } from '../budgets/[id]/ConfirmDialog'

/** The part of the Navigation API used here; TypeScript's DOM library does not have it yet. */
type HistoryStep = Event & { navigationType: string; destination: { key: string } }
type NavigationApi = EventTarget & { traverseTo: (key: string) => unknown }
const navigationOf = (): NavigationApi | undefined =>
  (window as unknown as { navigation?: NavigationApi }).navigation

/**
 * A form with something entered in it is never lost silently (spec 736 EARS-932). Every way
 * out asks first: a control of the page goes through `leave`; a link, the browser's way
 * back and the closing of the tab are caught here, since they ask nobody.
 */
export function useLeaveGuard(dirty: boolean) {
  const router = useRouter()
  const [asked, setAsked] = useState<{ act: () => void } | null>(null)
  /** The person has agreed to leave, or the form was sent: what follows is not caught. */
  const released = useRef(false)

  useEffect(() => {
    released.current = false
    if (!dirty) return
    const unload = (event: BeforeUnloadEvent) => {
      if (!released.current) event.preventDefault()
    }
    const click = (event: MouseEvent) => {
      if (released.current || event.defaultPrevented || event.button !== 0) return
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]')
      // A new tab or a file leaves the page where it is; another site is `unload`'s.
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return
      if (link.origin !== window.location.origin) return
      event.preventDefault()
      event.stopPropagation()
      setAsked({ act: () => router.push(link.href) })
    }
    // A step of the history is stopped before it is taken: once `popstate` is heard, the
    // router has already left the address of the form.
    const step = (event: Event) => {
      const { navigationType, destination, cancelable } = event as HistoryStep
      if (released.current || navigationType !== 'traverse' || !cancelable) return
      event.preventDefault()
      setAsked({ act: () => navigationOf()?.traverseTo(destination.key) })
    }
    const navigation = navigationOf()
    window.addEventListener('beforeunload', unload)
    document.addEventListener('click', click, true)
    navigation?.addEventListener('navigate', step)
    return () => {
      window.removeEventListener('beforeunload', unload)
      document.removeEventListener('click', click, true)
      navigation?.removeEventListener('navigate', step)
    }
  }, [dirty, router])

  /** Do it now, or once the person agrees to lose what is entered. */
  const leave = useCallback(
    (act: () => void) => {
      if (dirty && !released.current) setAsked({ act })
      else act()
    },
    [dirty],
  )
  const release = useCallback(() => {
    released.current = true
  }, [])

  const question = (
    <ConfirmDialog
      open={asked !== null}
      onOpenChange={(open) => !open && setAsked(null)}
      title="Закрыть форму без сохранения?"
      description="Введённое не сохранено и пропадёт."
      confirm="Закрыть без сохранения"
      busyText="Закрываем…"
      cancel="Продолжить ввод"
      destructive
      onConfirm={async () => {
        released.current = true
        asked?.act()
        return null
      }}
    />
  )
  return { leave, release, question }
}
