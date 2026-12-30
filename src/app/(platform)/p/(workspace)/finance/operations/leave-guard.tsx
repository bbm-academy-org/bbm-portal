'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { ConfirmDialog } from '../budgets/[id]/ConfirmDialog'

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
  const here = useRef<{ state: unknown; url: string }>({ state: null, url: '' })

  // The entry of the history the form stands on, as the router last wrote it.
  useEffect(() => {
    here.current = { state: window.history.state, url: window.location.href }
  })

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
    const back = (event: PopStateEvent) => {
      if (released.current) return
      // Before the router hears of it: the address is put back, and the step is asked about.
      event.stopImmediatePropagation()
      window.history.pushState(here.current.state, '', here.current.url)
      setAsked({ act: () => window.history.back() })
    }
    window.addEventListener('beforeunload', unload)
    document.addEventListener('click', click, true)
    window.addEventListener('popstate', back, true)
    return () => {
      window.removeEventListener('beforeunload', unload)
      document.removeEventListener('click', click, true)
      window.removeEventListener('popstate', back, true)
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
